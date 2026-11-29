<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\CandidateGroup;
use App\Services\Polls\PollEditor;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;

class CandidateGroupController extends Controller
{
    public function __construct(private readonly PollEditor $editor) {}

    public function index(Request $request)
    {
        $request->validate(['poll_id' => 'required|exists:polls,id']);

        return Envelope::make(CandidateGroup::where('poll_id', $request->poll_id)->orderBy('sort_order')->get());
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'poll_id' => 'required|exists:polls,id',
            'name' => 'required|string|max:255',
        ]);

        return Envelope::make($this->editor->createGroup(Actor::fromRequest($request), $data), 201);
    }

    public function show($id)
    {
        return Envelope::make(CandidateGroup::findOrFail($id));
    }

    /**
     * Rename, reorder, or enable/disable a category (see PollEditor::updateGroup).
     */
    public function update(Request $request, $id)
    {
        $group = CandidateGroup::findOrFail($id);
        $data = $request->validate([
            'name' => 'sometimes|string|max:255',
            'sort_order' => 'sometimes|integer',
            'is_active' => 'sometimes|boolean',
        ]);

        return Envelope::make($this->editor->updateGroup(Actor::fromRequest($request), $group, $data));
    }

    public function destroy(Request $request, $id)
    {
        $this->editor->deleteGroup(Actor::fromRequest($request), CandidateGroup::findOrFail($id));

        return Envelope::make(null, meta: ['message' => 'Group deleted']);
    }

    public function reorder(Request $request)
    {
        $data = $request->validate([
            'groups' => 'required|array',
            'groups.*.id' => 'required|exists:candidate_groups,id',
            'groups.*.sort_order' => 'required|integer',
        ]);

        $this->editor->reorderGroups(Actor::fromRequest($request), array_map(
            fn (array $item) => ['id' => (string) $item['id'], 'sort_order' => (int) $item['sort_order']],
            array_values($data['groups']),
        ));

        return Envelope::make(null, meta: ['message' => 'Groups reordered']);
    }

    public function setDefault(Request $request, $id)
    {
        return Envelope::make($this->editor->setDefaultGroup(Actor::fromRequest($request), CandidateGroup::findOrFail($id)));
    }
}
