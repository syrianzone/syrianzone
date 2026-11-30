<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\CompassResult;
use App\Services\Compass\CompassRules;
use App\Services\Compass\CompassRuns;
use Dedoc\Scramble\Attributes\BodyParameter;
use Illuminate\Http\Request;

class CompassStatsController extends Controller
{
    public function __construct(
        private readonly CompassRuns $runs,
        private readonly CompassRules $rules,
    ) {}

    /** Anonymous stats submission: store a run detached from any account.
     *  Both logged-in and logged-out users may call this; consent is explicit. */
    #[BodyParameter('answers', description: 'Answers keyed by statement (`auth_lib#0`, `align#3`), each -2..2.', type: 'array<string, int>')]
    #[BodyParameter('scores', description: 'Score per axis, -1..1, or null when the axis was not answered. The whole map may be null.', type: 'array<string, float|null>|null')]
    #[BodyParameter('align', description: 'Summed weight per foreign-alignment bloc, or null.', type: 'array<string, float>|null')]
    public function store(Request $request)
    {
        $data = $request->validate($this->rules->anonymousRun());

        // Return an opaque delete token so the client can remove exactly this row
        // if the user opts back out (the client never sees the numeric id).
        $row = $this->runs->recordAnonymous($data);

        return Envelope::make(['token' => $this->tokenFor($row)]);
    }

    public function destroy(Request $request)
    {
        $data = $request->validate($this->rules->statsToken());
        $id = $this->idFromToken($data['token']);
        if ($id) {
            $this->runs->deleteAnonymous($id);
        }

        return Envelope::make(null);
    }

    private function tokenFor(CompassResult $row): string
    {
        $sig = hash_hmac('sha256', (string) $row->id, (string) config('app.key'));

        return $row->id.'.'.substr($sig, 0, 24);
    }

    private function idFromToken(string $token): ?int
    {
        $parts = explode('.', $token, 2);
        if (count($parts) !== 2) {
            return null;
        }
        [$id, $sig] = $parts;
        $expect = substr(hash_hmac('sha256', $id, (string) config('app.key')), 0, 24);

        return hash_equals($expect, $sig) ? (int) $id : null;
    }
}
