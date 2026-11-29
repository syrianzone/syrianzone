<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\Candidate;
use App\Services\Polls\PollEditor;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;

class CandidateController extends Controller
{
    public function __construct(private readonly PollEditor $editor) {}

    public function store(Request $request)
    {
        $data = $request->validate([
            'poll_id' => 'required|exists:polls,id',
            'candidate_group_id' => 'nullable|exists:candidate_groups,id',
            'name' => 'required|string|max:255',
            'title' => 'nullable|string|max:255',
            'x_handle' => ['nullable', 'string', 'regex:/^@?[A-Za-z0-9_]{1,15}$/'],
            'image_url' => 'nullable|string',
            'category' => 'nullable|string',
        ]);

        return Envelope::make($this->editor->createCandidate(Actor::fromRequest($request), $data), 201);
    }

    public function update(Request $request, $id)
    {
        $candidate = Candidate::findOrFail($id);
        $data = $request->validate([
            'candidate_group_id' => 'nullable|exists:candidate_groups,id',
            'name' => 'string|max:255',
            'title' => 'nullable|string|max:255',
            'x_handle' => ['nullable', 'string', 'regex:/^@?[A-Za-z0-9_]{1,15}$/'],
            'image_url' => 'nullable|string',
            'category' => 'nullable|string',
            'sort' => 'integer',
        ]);

        return Envelope::make($this->editor->updateCandidate(Actor::fromRequest($request), $candidate, $data));
    }

    public function destroy(Request $request, $id)
    {
        $this->editor->deleteCandidate(Actor::fromRequest($request), Candidate::findOrFail($id));

        return Envelope::make(null);
    }

    public function archive(Request $request, $id)
    {
        $candidate = Candidate::findOrFail($id);

        $data = $request->validate([
            'term_ended_at' => 'nullable|date',
            'archive_reason' => 'nullable|string|max:200',
            'successor_id' => 'nullable|exists:candidates,id|different:'.$id,
        ]);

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
        return Envelope::make($this->editor->restoreCandidate(Actor::fromRequest($request), Candidate::findOrFail($id)));
    }
}
