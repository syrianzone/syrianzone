<?php

namespace App\Http\Controllers;

use App\Models\AmanLinkCase;
use App\Services\Aman\AmanLink;
use App\Services\Aman\AmanLinkCheck;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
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
    public function check(Request $request, AmanLinkCheck $checker): JsonResponse
    {
        $validated = $request->validate(['url' => ['required', 'string', 'max:32768']]);

        return response()->json(['data' => $checker->check($this->parse($validated['url']))])
            ->header('Cache-Control', 'private, no-store');
    }

    /**
     * Queue a link for review without publishing a warning.
     *
     * @response array{data: array{received: bool}}
     */
    public function report(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'url' => ['required', 'string', 'max:32768'],
            'note' => ['nullable', 'string', 'max:600'],
        ]);
        $link = $this->parse($validated['url']);

        AmanLinkCase::query()->firstOrCreate(
            ['scope' => 'url', 'digest' => $link->digest()],
            ['target' => $link->url, 'status' => 'pending', 'report_note' => $validated['note'] ?? null],
        );

        return response()->json(['data' => ['received' => true]], 202)->header('Cache-Control', 'private, no-store');
    }

    private function parse(string $input): AmanLink
    {
        return AmanLink::parse($input) ?? throw ValidationException::withMessages([
            'url' => 'أدخل رابط موقع عاماً أو اسم نطاق صالحاً.',
        ]);
    }
}
