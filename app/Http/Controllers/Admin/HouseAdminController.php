<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class HouseAdminController extends Controller
{
    public function __construct(
        private readonly CivicDirectory $civic,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $members = $this->civic->searchHouseMembers(
            governorate: $request->filled('governorate') ? (string) $request->query('governorate') : null,
            status: $request->filled('status') ? (string) $request->query('status') : null,
            gender: $request->filled('gender') ? (string) $request->query('gender') : null,
            q: $request->filled('q') ? trim((string) $request->query('q')) : null,
        );

        return Envelope::make($members->values());
    }

    public function store(Request $request, CivicEditor $editor): JsonResponse
    {
        $data = $request->validate(CivicRules::houseMember());

        $member = $editor->createMember(Actor::fromRequest($request), $data);

        return Envelope::make($member, 201);
    }

    public function update(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $member = $this->civic->houseMemberOrFail($id);
        $data = $request->validate(CivicRules::houseMember($id, isUpdate: true));

        return Envelope::make($editor->updateMember(Actor::fromRequest($request), $member, $data));
    }

    public function destroy(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $editor->deleteMember(Actor::fromRequest($request), $this->civic->houseMemberOrFail($id));

        return Envelope::make(null);
    }
}
