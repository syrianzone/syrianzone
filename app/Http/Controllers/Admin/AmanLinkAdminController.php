<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AmanLinkCase;
use App\Services\Aman\AmanLink;
use App\Support\CanonicalHost;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

final class AmanLinkAdminController extends Controller
{
    private const HOST_RESOLVED_REFERENCE = 'تمت المعالجة ضمن تحذير النطاق.';

    public function index(): Response
    {
        return Inertia::render('Admin/AmanLinks/Index');
    }

    /**
     * Find link reports and published warnings by moderation status.
     *
     * @response array{data: list<array{id: int, scope: string, host: string, target: string, status: string, category: ?string, report_count: int, host_pending_count: int, report_note: ?string, public_note: ?string, review_reference: ?string, reviewed_at: ?string, created_at: string}>, meta: array{has_more: bool}}
     */
    public function cases(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['sometimes', 'in:pending,published,dismissed'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000'],
        ]);
        $status = $validated['status'] ?? 'pending';
        $page = AmanLinkCase::query()->where('status', $status)
            ->orderByDesc('id')->simplePaginate(25);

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

        return response()->json(['data' => $data, 'meta' => ['has_more' => $page->hasMorePages()]]);
    }

    /**
     * Publish a warning for a specific URL or hostname.
     *
     * @response array{data: array{id: int, resolved_count: int}}
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'link_url' => ['required', 'string', 'max:32768'],
            'scope' => ['required', 'in:url,host'],
            'category' => ['required', 'in:suspicious,phishing,scam,malware'],
            'public_note' => ['required', 'string', 'max:600'],
            'review_reference' => ['nullable', 'string', 'max:600'],
        ]);
        $link = AmanLink::parse($validated['link_url']);
        $scope = $validated['scope'];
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

        return response()->json(['data' => ['id' => $caseId, 'resolved_count' => $resolvedCount]]);
    }

    /**
     * Review a report, revise a warning or withdraw it from public results.
     *
     * @response array{data: array{id: int, resolved_count: int}}
     */
    public function update(Request $request, int $caseId): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'in:published,dismissed'],
            'scope' => ['sometimes', 'in:url,host'],
            'apply_to_host' => ['sometimes', 'boolean'],
            'category' => ['required_if:status,published', 'nullable', 'in:suspicious,phishing,scam,malware'],
            'public_note' => ['required_if:status,published', 'nullable', 'string', 'max:600'],
            'review_reference' => ['nullable', 'string', 'max:600'],
        ]);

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

        return response()->json(['data' => ['id' => $resultId, 'resolved_count' => $resolvedCount]]);
    }

    /**
     * Permanently delete a link report or warning record.
     *
     * @response array{data: array{deleted: bool}}
     */
    public function destroy(int $caseId): JsonResponse
    {
        DB::transaction(function () use ($caseId): void {
            AmanLinkCase::query()->lockForUpdate()->findOrFail($caseId)->delete();
        });

        return response()->json(['data' => ['deleted' => true]]);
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
