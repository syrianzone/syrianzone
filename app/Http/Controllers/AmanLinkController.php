<?php

namespace App\Http\Controllers;

use App\Services\Aman\AmanLinkCheck;
use App\Services\Aman\AmanLinkModeration;
use App\Services\Aman\AmanLinkRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

final class AmanLinkController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Aman/Links');
    }

    public function qr(): Response
    {
        return Inertia::render('Aman/Qr');
    }

    /**
     * Check published sources and known warnings for a submitted link.
     *
     * @response array{data: array{host: string, government_namespace: bool, matches: list<array{source: string, name: string, href: string, kind: string, match: 'exact'|'host'}>, warning: array{scope: string, category: string, note: ?string, reviewed_at: ?string}|null}}
     */
    public function check(Request $request, AmanLinkCheck $checker, AmanLinkModeration $moderation): JsonResponse
    {
        $validated = $request->validate(AmanLinkRules::check());

        return response()->json(['data' => $checker->check($moderation->parsePublicLink($validated['url']))])
            ->header('Cache-Control', 'private, no-store');
    }

    /**
     * Queue a link for review without publishing a warning.
     *
     * @response array{data: array{received: bool}}
     */
    public function report(Request $request, AmanLinkModeration $moderation): JsonResponse
    {
        $validated = $request->validate(AmanLinkRules::report());
        $moderation->queueReport($moderation->parsePublicLink($validated['url']), $validated['note'] ?? null);

        return response()->json(['data' => ['received' => true]], 202)
            ->header('Cache-Control', 'private, no-store');
    }
}
