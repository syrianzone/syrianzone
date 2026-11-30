<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Polls\PollDirectory;
use App\Services\Polls\PollEditor;
use App\Services\Polls\PollRules;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;

class CandidateGroupController extends Controller
{
    public function __construct(
        private readonly PollEditor $editor,
        private readonly PollDirectory $polls,
        private readonly PollRules $rules,
    ) {}

    public function index(Request $request)
    {
        $request->validate($this->rules->groupList());

        return Envelope::make($this->polls->groupsOf($request->poll_id));
    }

    public function store(Request $request)
    {
        $data = $request->validate($this->rules->group());

        return Envelope::make($this->editor->createGroup(Actor::fromRequest($request), $data), 201);
    }

    public function show($id)
    {
        return Envelope::make($this->polls->findGroupOrFail($id));
    }

    /**
     * Rename, reorder, or enable/disable a category (see PollEditor::updateGroup).
     */
    public function update(Request $request, $id)
    {
        $group = $this->polls->findGroupOrFail($id);
        $data = $request->validate($this->rules->groupUpdate());

        return Envelope::make($this->editor->updateGroup(Actor::fromRequest($request), $group, $data));
    }

    public function destroy(Request $request, $id)
    {
        $this->editor->deleteGroup(Actor::fromRequest($request), $this->polls->findGroupOrFail($id));

        return Envelope::make(null, meta: ['message' => 'Group deleted']);
    }

    public function reorder(Request $request)
    {
        $data = $request->validate($this->rules->groupOrder());

        $this->editor->reorderGroups(Actor::fromRequest($request), array_map(
            fn (array $item) => ['id' => (string) $item['id'], 'sort_order' => (int) $item['sort_order']],
            array_values($data['groups']),
        ));

        return Envelope::make(null, meta: ['message' => 'Groups reordered']);
    }

    public function setDefault(Request $request, $id)
    {
        return Envelope::make($this->editor->setDefaultGroup(Actor::fromRequest($request), $this->polls->findGroupOrFail($id)));
    }
}
