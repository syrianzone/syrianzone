<?php

namespace App\Services\Aman;

use App\Models\AmanLinkCase;
use App\Support\CanonicalHost;
use Closure;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Persistence and moderation workflows for Aman link reports and published warnings.
 */
final class AmanLinkModeration
{
    private const HOST_RESOLVED_REFERENCE = 'تمت المعالجة ضمن تحذير النطاق.';

    private const URL_RESOLVED_REFERENCE = 'تمت المعالجة ضمن تحذير الرابط.';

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
        if (AmanLinkCase::query()->publishedForLink($link)->exists()) {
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
                        'url_match_key' => $link->urlWarningKey(),
                        'host' => $canonicalHost !== '' ? $canonicalHost : null,
                        'target' => $link->url,
                        'status' => 'pending',
                        'report_count' => 1,
                        'last_reported_at' => now(),
                        'report_note' => $note,
                    ]);

                    return;
                }

                // A re-report of a dismissed URL reopens it for moderators instead of
                // being dropped silently while the reporter is told it was queued.
                if (in_array($existing->status, ['pending', 'dismissed'], true)) {
                    $updates = [
                        'report_count' => ((int) $existing->report_count) + 1,
                        'last_reported_at' => now(),
                        'url_match_key' => $link->urlWarningKey(),
                    ];
                    if ($existing->status === 'dismissed') {
                        $updates['status'] = 'pending';
                        $updates['review_reference'] = null;
                        $updates['reviewed_at'] = null;
                    }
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
            $this->privateTransaction('report', fn () => AmanLinkCase::query()
                ->where('scope', 'url')
                ->where('digest', $digest)
                ->where('status', 'pending')
                ->increment('report_count', 1, ['last_reported_at' => now(), 'url_match_key' => $link->urlWarningKey()]));
        } catch (QueryException $e) {
            $this->abortFailedWrite('report', $e);
        }
    }

    /**
     * @return array{data: list<array<string, mixed>>, meta: array{has_more: bool}}
     */
    public function listCases(string $status, ?string $search = null): array
    {
        $needle = $search !== null ? trim($search) : '';
        $page = AmanLinkCase::query()
            ->where('status', $status)
            ->when($needle !== '', function ($query) use ($needle): void {
                $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($needle)).'%';
                $query->where(function ($inner) use ($like): void {
                    foreach (['host', 'target', 'public_note', 'report_note', 'review_reference'] as $column) {
                        // `!` is a portable escape character (a backslash breaks MySQL string parsing).
                        $inner->orWhereRaw("LOWER({$column}) LIKE ? ESCAPE '!'", [$like]);
                    }
                });
            })
            ->orderByDesc('id')
            ->simplePaginate(25);

        $items = collect($page->items());
        $hosts = $items
            ->map(static fn (AmanLinkCase $case): string => $case->host ?: CanonicalHost::extract($case->target, stripWww: true))
            ->filter()
            ->unique()
            ->values();

        $pendingCounts = [];
        $reportTotals = [];
        $lastReportedDates = [];
        if ($status === 'pending' && $hosts->isNotEmpty()) {
            $rows = AmanLinkCase::query()
                ->where('status', 'pending')
                ->whereIn('host', $hosts)
                ->selectRaw('host, COUNT(*) as aggregate, SUM(COALESCE(report_count, 1)) as reports, MAX(COALESCE(last_reported_at, created_at)) as host_last_reported_at')
                ->groupBy('host')
                ->withCasts(['host_last_reported_at' => 'datetime'])
                ->get();
            foreach ($rows as $row) {
                $pendingCounts[$row->host] = (int) $row->aggregate;
                $reportTotals[$row->host] = (int) $row->reports;
                $lastReportedDates[$row->host] = $row->host_last_reported_at?->toISOString();
            }
        }

        $data = $items->map(static function (AmanLinkCase $case) use ($pendingCounts, $reportTotals, $lastReportedDates): array {
            $host = $case->host ?: CanonicalHost::extract($case->target, stripWww: true);

            return [
                ...$case->toArray(),
                'host' => $host,
                'report_count' => (int) ($case->report_count ?? 1),
                'host_pending_count' => $pendingCounts[$host] ?? 0,
                'host_report_total' => $reportTotals[$host] ?? 0,
                'host_last_reported_at' => $lastReportedDates[$host] ?? null,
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
        $target = $scope === 'host' ? $canonicalHost : $link->urlWarningTarget();
        $digest = hash('sha256', $target);
        $urlKey = $scope === 'url' ? $link->urlWarningKey() : null;

        [$caseId, $resolvedCount] = $this->privateTransaction('publish', function () use ($scope, $digest, $canonicalHost, $target, $urlKey, $validated): array {
            if ($urlKey !== null) {
                $existing = AmanLinkCase::query()
                    ->where('scope', 'url')->where('url_match_key', $urlKey)->where('status', 'published')
                    ->latest('reviewed_at')->orderByDesc('id')->lockForUpdate()->first();
                $digest = $existing?->digest ?? $digest;
                $target = $existing?->target ?? $target;
            }
            $original = AmanLinkCase::query()
                ->where('scope', $scope)->where('digest', $digest)->lockForUpdate()->first();
            $case = AmanLinkCase::query()->updateOrCreate(
                ['scope' => $scope, 'digest' => $digest],
                [
                    'host' => $canonicalHost !== '' ? $canonicalHost : null,
                    'url_match_key' => $urlKey,
                    'target' => $target,
                    'status' => 'published',
                    'category' => $validated['category'],
                    'report_note' => null,
                    'public_note' => $validated['public_note'],
                    'review_reference' => $validated['review_reference'] ?? null,
                    'reviewed_at' => now(),
                ],
            );

            $resolved = (int) ($original?->status === 'pending');
            if ($scope === 'host' && $canonicalHost !== '') {
                $resolved += $this->resolvePending('host', $canonicalHost, $case->id, self::HOST_RESOLVED_REFERENCE);
            } elseif ($urlKey !== null) {
                $this->retireEquivalentUrlWarnings($urlKey, $case->id);
                $resolved += $this->resolvePending('url_match_key', $urlKey, $case->id, self::URL_RESOLVED_REFERENCE);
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
        [$resultId, $resolvedCount] = $this->privateTransaction('review', function () use ($caseId, $validated): array {
            $case = AmanLinkCase::query()->lockForUpdate()->findOrFail($caseId);
            $wasPending = $case->status === 'pending';
            $publishing = $validated['status'] === 'published';
            $canonicalHost = $case->host ?: CanonicalHost::extract($case->target, stripWww: true);
            $targetScope = $validated['scope'] ?? $case->scope;
            $applyToHost = (bool) ($validated['apply_to_host'] ?? false);

            // Promoting a URL report to a host-wide warning publishes one canonical
            // host warning and resolves every pending report under that domain.
            if ($publishing && $targetScope === 'host' && $case->scope === 'url' && $canonicalHost !== '') {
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

                if ($case->status !== 'dismissed') {
                    $case->update([
                        'host' => $canonicalHost,
                        'status' => 'dismissed',
                        'report_note' => null,
                        'review_reference' => self::HOST_RESOLVED_REFERENCE,
                        'reviewed_at' => now(),
                    ]);
                }
                $resolved = $this->resolvePending('host', $canonicalHost, $case->id, self::HOST_RESOLVED_REFERENCE);

                return [$hostCase->id, $resolved + (int) $wasPending];
            }

            $urlKey = $case->scope === 'url' ? AmanLink::parse($case->target)?->urlWarningKey() : null;
            if ($urlKey !== null && ($publishing || $case->status === 'published')) {
                $this->retireEquivalentUrlWarnings($urlKey, $case->id);
            }

            if ($validated['status'] === 'dismissed' && $applyToHost && $canonicalHost !== '') {
                if ($case->status !== 'dismissed') {
                    $case->update([
                        'host' => $canonicalHost,
                        'status' => 'dismissed',
                        'report_note' => null,
                        'reviewed_at' => now(),
                    ]);
                }
                $resolved = $this->resolvePending('host', $canonicalHost, $case->id, null);

                return [$case->id, $resolved + (int) $wasPending];
            }

            // Scrub raw reporter text once a moderator has reviewed the case.
            $case->update([
                'host' => $canonicalHost !== '' ? $canonicalHost : $case->host,
                'url_match_key' => $urlKey,
                'status' => $validated['status'],
                'category' => $validated['category'] ?? $case->category,
                'public_note' => $validated['public_note'] ?? $case->public_note,
                'review_reference' => array_key_exists('review_reference', $validated)
                    ? $validated['review_reference']
                    : $case->review_reference,
                'report_note' => null,
                'reviewed_at' => now(),
            ]);

            $resolved = (int) $wasPending;
            if ($publishing) {
                if ($case->scope === 'host' && $canonicalHost !== '') {
                    $resolved += $this->resolvePending('host', $canonicalHost, $case->id, self::HOST_RESOLVED_REFERENCE);
                } elseif ($urlKey !== null) {
                    $resolved += $this->resolvePending('url_match_key', $urlKey, $case->id, self::URL_RESOLVED_REFERENCE);
                }
            }

            return [$case->id, $resolved];
        });

        return ['id' => $resultId, 'resolved_count' => $resolvedCount];
    }

    public function deleteCase(int $caseId): void
    {
        $this->privateTransaction('delete', function () use ($caseId): void {
            AmanLinkCase::query()->lockForUpdate()->findOrFail($caseId)->delete();
        });
    }

    private function retireEquivalentUrlWarnings(string $urlKey, int $exceptId): void
    {
        AmanLinkCase::query()
            ->where('scope', 'url')
            ->where('url_match_key', $urlKey)
            ->where('status', 'published')
            ->where('id', '!=', $exceptId)
            ->update(['status' => 'dismissed', 'report_note' => null, 'reviewed_at' => now()]);
    }

    private function resolvePending(string $column, string $value, int $exceptId, ?string $reference): int
    {
        $query = AmanLinkCase::query()
            ->where('status', 'pending')
            ->where($column, $value)
            ->where('id', '!=', $exceptId);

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

    /**
     * @template T
     *
     * @param  Closure(): T  $write
     * @return T
     */
    private function privateTransaction(string $operation, Closure $write): mixed
    {
        try {
            return DB::transaction($write);
        } catch (QueryException $e) {
            $this->abortFailedWrite($operation, $e);
        }
    }

    private function abortFailedWrite(string $operation, QueryException $e): never
    {
        // Laravel includes SQL bindings in exception messages, including private report data.
        Log::warning('aman.link_write_failed', ['operation' => $operation, 'sql_state' => $e->errorInfo[0] ?? null]);

        abort(503, $operation === 'report' ? 'تعذّر حفظ البلاغ حالياً. حاول لاحقاً.' : 'تعذّر حفظ التغيير حالياً. حاول لاحقاً.');
    }
}
