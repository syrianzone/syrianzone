<?php

namespace App\Services\Aman;

use App\Models\AmanLinkCase;
use App\Support\CanonicalHost;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Persistence and moderation workflows for Aman link reports and published warnings.
 */
final class AmanLinkModeration
{
    private const HOST_RESOLVED_REFERENCE = 'تمت المعالجة ضمن تحذير النطاق.';

    public function parsePublicLink(string $input): AmanLink
    {
        return AmanLink::parse($input) ?? throw ValidationException::withMessages([
            'url' => 'أدخل رابط موقع عاماً أو اسم نطاق صالحاً.',
        ]);
    }

    public function queueReport(AmanLink $link, ?string $rawNote): void
    {
        $note = $rawNote !== null && trim($rawNote) !== '' ? trim($rawNote) : null;

        // If an active published warning already covers this URL or its host,
        // accept quietly without adding duplicate noise to the review queue.
        $alreadyWarned = AmanLinkCase::query()
            ->where('status', 'published')
            ->where(function ($query) use ($link): void {
                $query->where(fn ($exact) => $exact->where('scope', 'url')->whereIn('digest', $link->urlWarningDigests()))
                    ->orWhere(fn ($host) => $host->where('scope', 'host')->whereIn('digest', $link->hostWarningDigests()));
            })
            ->exists();

        if ($alreadyWarned) {
            return;
        }

        $canonicalHost = CanonicalHost::extract($link->host, stripWww: true);
        $digest = $link->digest();

        try {
            DB::transaction(function () use ($link, $digest, $canonicalHost, $note): void {
                $existing = AmanLinkCase::query()
                    ->where('scope', 'url')
                    ->where('digest', $digest)
                    ->lockForUpdate()
                    ->first();

                if ($existing === null) {
                    AmanLinkCase::query()->create([
                        'scope' => 'url',
                        'digest' => $digest,
                        'host' => $canonicalHost !== '' ? $canonicalHost : null,
                        'target' => $link->url,
                        'status' => 'pending',
                        'report_count' => 1,
                        'report_note' => $note,
                    ]);

                    return;
                }

                if ($existing->status === 'pending') {
                    $updates = ['report_count' => ((int) $existing->report_count) + 1];
                    if ($existing->host === null && $canonicalHost !== '') {
                        $updates['host'] = $canonicalHost;
                    }
                    if ($existing->report_note === null && $note !== null) {
                        $updates['report_note'] = $note;
                    }
                    $existing->update($updates);
                }
            });
        } catch (UniqueConstraintViolationException) {
            // Concurrent duplicate submission: increment safely without letting a
            // QueryException (whose message carries SQL bindings) reach error logs.
            AmanLinkCase::query()
                ->where('scope', 'url')
                ->where('digest', $digest)
                ->where('status', 'pending')
                ->increment('report_count');
        }
    }

    /**
     * @return array{data: list<array<string, mixed>>, meta: array{has_more: bool}}
     */
    public function listCases(string $status): array
    {
        $page = AmanLinkCase::query()
            ->where('status', $status)
            ->orderByDesc('id')
            ->simplePaginate(25);

        $items = collect($page->items());
        $hosts = $items
            ->map(static fn (AmanLinkCase $case): string => $case->host ?: CanonicalHost::extract($case->target, stripWww: true))
            ->filter()
            ->unique()
            ->values();

        $pendingCounts = [];
        if ($status === 'pending' && $hosts->isNotEmpty()) {
            $pendingCounts = AmanLinkCase::query()
                ->where('status', 'pending')
                ->whereIn('host', $hosts)
                ->selectRaw('host, COUNT(*) as aggregate')
                ->groupBy('host')
                ->pluck('aggregate', 'host')
                ->map(static fn ($count): int => (int) $count)
                ->all();
        }

        $data = $items->map(static function (AmanLinkCase $case) use ($pendingCounts): array {
            $host = $case->host ?: CanonicalHost::extract($case->target, stripWww: true);

            return [
                ...$case->toArray(),
                'host' => $host,
                'report_count' => (int) ($case->report_count ?? 1),
                'host_pending_count' => $pendingCounts[$host] ?? 0,
            ];
        })->all();

        return ['data' => $data, 'meta' => ['has_more' => $page->hasMorePages()]];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array{id: int, resolved_count: int}
     */
    public function publishWarning(array $validated): array
    {
        $link = AmanLink::parse((string) $validated['link_url']);
        $scope = (string) $validated['scope'];
        if ($link === null || ($scope === 'host' && ! $link->isHomepage)) {
            throw ValidationException::withMessages(['link_url' => 'أدخل رابطاً عاماً، أو اسم النطاق وحده لتحذير يشمل الموقع.']);
        }

        $canonicalHost = CanonicalHost::extract($link->host, stripWww: true);
        $target = $scope === 'host' ? $canonicalHost : $link->url;
        $digest = hash('sha256', $target);

        [$caseId, $resolvedCount] = DB::transaction(function () use ($scope, $digest, $canonicalHost, $target, $validated): array {
            $case = AmanLinkCase::query()->updateOrCreate(
                ['scope' => $scope, 'digest' => $digest],
                [
                    'host' => $canonicalHost !== '' ? $canonicalHost : null,
                    'target' => $target,
                    'status' => 'published',
                    'category' => $validated['category'],
                    'report_note' => null,
                    'public_note' => $validated['public_note'],
                    'review_reference' => $validated['review_reference'] ?? null,
                    'reviewed_at' => now(),
                ],
            );

            $resolved = 1;
            if ($scope === 'host' && $canonicalHost !== '') {
                $resolved += $this->resolvePendingForHost($canonicalHost, $case->id, self::HOST_RESOLVED_REFERENCE);
            }

            return [$case->id, $resolved];
        });

        return ['id' => $caseId, 'resolved_count' => $resolvedCount];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array{id: int, resolved_count: int}
     */
    public function reviewCase(int $caseId, array $validated): array
    {
        [$resultId, $resolvedCount] = DB::transaction(function () use ($caseId, $validated): array {
            $case = AmanLinkCase::query()->lockForUpdate()->findOrFail($caseId);
            $canonicalHost = $case->host ?: CanonicalHost::extract($case->target, stripWww: true);
            $targetScope = $validated['scope'] ?? $case->scope;
            $applyToHost = (bool) ($validated['apply_to_host'] ?? false);

            // Promoting a URL report to a host-wide warning publishes one canonical
            // host warning and resolves every pending report under that domain.
            if ($validated['status'] === 'published' && $targetScope === 'host' && $case->scope === 'url' && $canonicalHost !== '') {
                $hostCase = AmanLinkCase::query()->updateOrCreate(
                    ['scope' => 'host', 'digest' => hash('sha256', $canonicalHost)],
                    [
                        'host' => $canonicalHost,
                        'target' => $canonicalHost,
                        'status' => 'published',
                        'category' => $validated['category'],
                        'report_note' => null,
                        'public_note' => $validated['public_note'],
                        'review_reference' => $validated['review_reference'] ?? null,
                        'reviewed_at' => now(),
                    ],
                );

                $resolved = $this->resolvePendingForHost($canonicalHost, $hostCase->id, self::HOST_RESOLVED_REFERENCE);
                if ($case->status !== 'pending' && $case->status !== 'dismissed') {
                    $case->update([
                        'host' => $canonicalHost,
                        'status' => 'dismissed',
                        'report_note' => null,
                        'review_reference' => self::HOST_RESOLVED_REFERENCE,
                        'reviewed_at' => now(),
                    ]);
                    $resolved++;
                }

                return [$hostCase->id, max($resolved, 1)];
            }

            if ($validated['status'] === 'dismissed' && $applyToHost && $canonicalHost !== '') {
                $resolved = $this->resolvePendingForHost($canonicalHost, null, null);
                if ($case->status !== 'pending' && $case->status !== 'dismissed') {
                    $case->update([
                        'host' => $canonicalHost,
                        'status' => 'dismissed',
                        'report_note' => null,
                        'reviewed_at' => now(),
                    ]);
                    $resolved++;
                }

                return [$case->id, max($resolved, 1)];
            }

            // Scrub raw reporter text once a moderator has reviewed the case.
            $case->update([
                'host' => $canonicalHost !== '' ? $canonicalHost : $case->host,
                'status' => $validated['status'],
                'category' => $validated['category'] ?? $case->category,
                'public_note' => $validated['public_note'] ?? $case->public_note,
                'review_reference' => array_key_exists('review_reference', $validated)
                    ? $validated['review_reference']
                    : $case->review_reference,
                'report_note' => null,
                'reviewed_at' => now(),
            ]);

            $resolved = 1;
            if ($validated['status'] === 'published' && ($case->scope === 'host' || $applyToHost) && $canonicalHost !== '') {
                $resolved += $this->resolvePendingForHost($canonicalHost, $case->id, self::HOST_RESOLVED_REFERENCE);
            }

            return [$case->id, $resolved];
        });

        return ['id' => $resultId, 'resolved_count' => $resolvedCount];
    }

    public function deleteCase(int $caseId): void
    {
        DB::transaction(function () use ($caseId): void {
            AmanLinkCase::query()->lockForUpdate()->findOrFail($caseId)->delete();
        });
    }

    private function resolvePendingForHost(string $canonicalHost, ?int $exceptId, ?string $reference): int
    {
        $query = AmanLinkCase::query()
            ->where('status', 'pending')
            ->where('host', $canonicalHost);

        if ($exceptId !== null) {
            $query->where('id', '!=', $exceptId);
        }

        $updates = [
            'status' => 'dismissed',
            'report_note' => null,
            'reviewed_at' => now(),
        ];
        if ($reference !== null) {
            $updates['review_reference'] = $reference;
        }

        return $query->update($updates);
    }
}
