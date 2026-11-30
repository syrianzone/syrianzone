<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Compass\CompassRules;
use App\Services\Compass\CompassRuns;
use App\Support\JsonMap;
use Dedoc\Scramble\Attributes\BodyParameter;
use Illuminate\Http\Request;

class CompassShareController extends Controller
{
    public function __construct(
        private readonly CompassRuns $runs,
        private readonly CompassRules $rules,
    ) {}

    /** Create (or return) an account-independent share key for a result.
     *  Identical version + answers always hash to the same key, so different
     *  users with the same result get the exact same share link. */
    #[BodyParameter('answers', description: 'Answers keyed by statement (`auth_lib#0`, `align#3`), each -2..2.', type: 'array<string, int>')]
    public function store(Request $request)
    {
        $data = $request->validate($this->rules->share());

        // Idempotent: the same version and answers always get the same key.
        $shareId = $this->runs->share($data['version'], $data['answers']);

        return Envelope::make(['share_id' => $shareId]);
    }

    /**
     * A shared run: its quiz version and its answers, keyed by question id.
     *
     * @response array{data: array{version: 'short'|'standard'|'full', answers: array<string, float>}}
     */
    public function show($shareId)
    {
        $row = $this->runs->findShared($shareId);
        if (! $row) {
            abort(404, 'العنصر غير موجود.');
        }

        // The answers are keyed by question id: always a JSON object.
        return Envelope::make([
            'version' => $row->version,
            'answers' => JsonMap::of($row->answers ?? []),
        ]);
    }
}
