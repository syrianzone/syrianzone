<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AmanLinkCase;
use App\Services\Aman\AmanLink;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

final class AmanLinkAdminController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Admin/AmanLinks/Index');
    }

    /**
     * Find link reports and published warnings by moderation status.
     *
     * @response array{data: list<array{id: int, scope: string, target: string, status: string, category: ?string, report_note: ?string, public_note: ?string, review_reference: ?string, reviewed_at: ?string, created_at: string}>, meta: array{has_more: bool}}
     */
    public function cases(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['sometimes', 'in:pending,published,dismissed'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000'],
        ]);
        $page = AmanLinkCase::query()->where('status', $validated['status'] ?? 'pending')
            ->orderByDesc('id')->simplePaginate(25);

        return response()->json(['data' => $page->items(), 'meta' => ['has_more' => $page->hasMorePages()]]);
    }

    /**
     * Publish a warning for a specific URL or hostname.
     *
     * @response array{data: array{id: int}}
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

        $case = AmanLinkCase::query()->updateOrCreate(
            ['scope' => $scope, 'digest' => $link->digest($scope)],
            [
                'target' => $scope === 'host' ? $link->host : $link->url,
                'status' => 'published',
                'category' => $validated['category'],
                'report_note' => null,
                'public_note' => $validated['public_note'],
                'review_reference' => $validated['review_reference'] ?? null,
                'reviewed_at' => now(),
            ],
        );

        return response()->json(['data' => ['id' => $case->id]]);
    }

    /**
     * Review a report, revise a warning or withdraw it from public results.
     *
     * @response array{data: array{id: int}}
     */
    public function update(Request $request, int $caseId): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'in:published,dismissed'],
            'category' => ['required_if:status,published', 'nullable', 'in:suspicious,phishing,scam,malware'],
            'public_note' => ['required_if:status,published', 'nullable', 'string', 'max:600'],
            'review_reference' => ['nullable', 'string', 'max:600'],
        ]);

        DB::transaction(function () use ($caseId, $validated): void {
            $case = AmanLinkCase::query()->lockForUpdate()->findOrFail($caseId);
            // Scrub raw reporter text once a moderator has reviewed the case.
            $case->update([...$validated, 'report_note' => null, 'reviewed_at' => now()]);
        });

        return response()->json(['data' => ['id' => $caseId]]);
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
}
