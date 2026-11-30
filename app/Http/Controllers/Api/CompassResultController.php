<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Compass\CompassRules;
use App\Services\Compass\CompassRuns;
use Dedoc\Scramble\Attributes\BodyParameter;
use Illuminate\Http\Request;

class CompassResultController extends Controller
{
    public function __construct(
        private readonly CompassRuns $runs,
        private readonly CompassRules $rules,
    ) {}

    public function index(Request $request)
    {
        $results = $this->runs->ownedBy($request->user()->id)->map(fn ($r) => $r->toPayload());

        return Envelope::make($results);
    }

    #[BodyParameter('answers', description: 'Answers keyed by statement (`auth_lib#0`, `align#3`), each -2..2.', type: 'array<string, int>')]
    #[BodyParameter('scores', description: 'Score per axis, -1..1, or null when the axis was not answered.', type: 'array<string, float|null>')]
    #[BodyParameter('align', description: 'Summed weight per foreign-alignment bloc.', type: 'array<string, float>')]
    public function store(Request $request)
    {
        $data = $request->validate($this->rules->savedRun());

        $result = $this->runs->save($request->user()->id, $data);

        return Envelope::make($result->toPayload(), 201);
    }

    public function destroy(Request $request, $id)
    {
        $deleted = $this->runs->deleteOwned($request->user()->id, $id);

        return Envelope::make(null, meta: ['deleted' => (int) $deleted]);
    }

    public function destroyAll(Request $request)
    {
        $count = $this->runs->deleteAllOwned($request->user()->id);

        return Envelope::make(null, meta: ['deleted' => (int) $count]);
    }
}
