<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Polls\PollDirectory;
use App\Services\Polls\PollEditor;
use App\Services\Polls\PollRules;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;

class CandidateController extends Controller
{
    public function __construct(
        private readonly PollEditor $editor,
        private readonly PollDirectory $polls,
        private readonly PollRules $rules,
    ) {}

    public function store(Request $request)
    {
        $data = $request->validate($this->rules->candidate());

        return Envelope::make($this->editor->createCandidate(Actor::fromRequest($request), $data), 201);
    }

    public function update(Request $request, $id)
    {
        $candidate = $this->polls->findCandidateOrFail($id);
        $data = $request->validate($this->rules->candidateUpdate());

        return Envelope::make($this->editor->updateCandidate(Actor::fromRequest($request), $candidate, $data));
    }

    public function destroy(Request $request, $id)
    {
        $this->editor->deleteCandidate(Actor::fromRequest($request), $this->polls->findCandidateOrFail($id));

        return Envelope::make(null);
    }

    public function archive(Request $request, string $id)
    {
        $candidate = $this->polls->findCandidateOrFail($id);

        $data = $request->validate($this->rules->candidateArchive($id));

        return Envelope::make($this->editor->archiveCandidate(
            Actor::fromRequest($request),
            $candidate,
            $data['term_ended_at'] ?? null,
            $data['archive_reason'] ?? null,
            $data['successor_id'] ?? null,
        ));
    }

    public function restore(Request $request, $id)
    {
        return Envelope::make($this->editor->restoreCandidate(Actor::fromRequest($request), $this->polls->findCandidateOrFail($id)));
    }
}
