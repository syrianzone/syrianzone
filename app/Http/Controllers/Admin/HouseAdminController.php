<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicPresenter;
use App\Services\Civic\CivicRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class HouseAdminController extends Controller
{
    public function __construct(
        private readonly CivicDirectory $civic,
        private readonly CivicPresenter $presenter,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $members = $this->civic->searchHouseMembers(
            governorate: $request->filled('governorate') ? (string) $request->query('governorate') : null,
            status: $request->filled('status') ? (string) $request->query('status') : null,
            gender: $request->filled('gender') ? (string) $request->query('gender') : null,
            q: $request->filled('q') ? trim((string) $request->query('q')) : null,
            governorateId: $request->filled('governorate_id') ? (string) $request->query('governorate_id') : null,
        );

        // The same shape the writes and the agent tools answer (CivicPresenter).
        return Envelope::make($this->presenter->houseMembers($members));
    }

    public function store(Request $request, CivicEditor $editor): JsonResponse
    {
        $data = $request->validate(CivicRules::houseMember());

        $member = $editor->createMember(Actor::fromRequest($request), $data);

        // fresh(): the row as stored, with the columns this request left to
        // their database defaults.
        return Envelope::make($this->presenter->houseMember($member->fresh() ?? $member), 201);
    }

    public function update(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $member = $this->civic->houseMemberOrFail($id);
        $data = $request->validate(CivicRules::houseMember($id, isUpdate: true));

        return Envelope::make($this->presenter->houseMember($editor->updateMember(Actor::fromRequest($request), $member, $data)));
    }

    public function destroy(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $editor->deleteMember(Actor::fromRequest($request), $this->civic->houseMemberOrFail($id));

        return Envelope::make(null);
    }
}
