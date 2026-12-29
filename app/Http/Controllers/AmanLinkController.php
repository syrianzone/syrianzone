<?php

namespace App\Http\Controllers;

use App\Models\AmanLinkCase;
use App\Services\Aman\AmanLink;
use App\Services\Aman\AmanLinkCheck;
use App\Support\CanonicalHost;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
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
        $note = isset($validated['note']) && trim($validated['note']) !== '' ? trim($validated['note']) : null;

        // If an active published warning already covers this URL or its host,
        // accept quietly without adding duplicate noise to the review queue.
        $alreadyWarned = AmanLinkCase::query()
            ->where('status', 'published')
            ->where(function ($query) use ($link): void {
                $query->where(fn ($exact) => $exact->where('scope', 'url')->whereIn('digest', $link->urlWarningDigests()))
                    ->orWhere(fn ($host) => $host->where('scope', 'host')->whereIn('digest', $link->hostWarningDigests()));
            })
            ->exists();

        if (! $alreadyWarned) {
            $canonicalHost = CanonicalHost::extract($link->host, stripWww: true);
            $this->recordPendingReport($link, $canonicalHost, $note);
        }

        return response()->json(['data' => ['received' => true]], 202)->header('Cache-Control', 'private, no-store');
    }

    private function recordPendingReport(AmanLink $link, string $canonicalHost, ?string $note): void
    {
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

    private function parse(string $input): AmanLink
    {
        return AmanLink::parse($input) ?? throw ValidationException::withMessages([
            'url' => 'أدخل رابط موقع عاماً أو اسم نطاق صالحاً.',
        ]);
    }
}
