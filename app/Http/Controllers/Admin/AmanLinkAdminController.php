<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Aman\AmanLinkModeration;
use App\Services\Aman\AmanLinkRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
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
     * @response array{data: list<array{id: int, scope: string, host: string, target: string, status: string, category: ?string, report_count: int, host_pending_count: int, host_report_total: int, host_last_reported_at: ?string, last_reported_at: ?string, report_note: ?string, public_note: ?string, review_reference: ?string, reviewed_at: ?string, created_at: string}>, meta: array{has_more: bool}}
     */
    public function cases(Request $request, AmanLinkModeration $moderation): JsonResponse
    {
        $validated = $request->validate(AmanLinkRules::cases());

        return response()->json($moderation->listCases($validated['status'] ?? 'pending', $validated['q'] ?? null));
    }

    /**
     * Publish a warning for a specific URL or hostname.
     *
     * @response array{data: array{id: int, resolved_count: int}}
     */
    public function store(Request $request, AmanLinkModeration $moderation): JsonResponse
    {
        $validated = $request->validate(AmanLinkRules::store());

        return response()->json(['data' => $moderation->publishWarning($validated)]);
    }

    /**
     * Review a report, revise a warning or withdraw it from public results.
     *
     * @response array{data: array{id: int, resolved_count: int}}
     */
    public function update(Request $request, int $caseId, AmanLinkModeration $moderation): JsonResponse
    {
        $validated = $request->validate(AmanLinkRules::update());

        return response()->json(['data' => $moderation->reviewCase($caseId, $validated)]);
    }

    /**
     * Permanently delete a link report or warning record.
     *
     * @response array{data: array{deleted: bool}}
     */
    public function destroy(int $caseId, AmanLinkModeration $moderation): JsonResponse
    {
        $moderation->deleteCase($caseId);

        return response()->json(['data' => ['deleted' => true]]);
    }
}
