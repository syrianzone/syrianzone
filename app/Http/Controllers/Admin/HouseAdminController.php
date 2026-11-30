<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\HouseMember2026;
use App\Services\Civic\CivicEditor;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class HouseAdminController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = HouseMember2026::query()
            ->orderBy('governorate_ar')
            ->orderBy('name_ar');

        if ($request->filled('governorate')) {
            $query->where('governorate_ar', (string) $request->query('governorate'));
        }
        if ($request->filled('status')) {
            $query->where('status', (string) $request->query('status'));
        }
        if ($request->filled('gender')) {
            $query->where('gender', strtoupper((string) $request->query('gender')));
        }
        if ($request->filled('q')) {
            $q = '%'.trim((string) $request->query('q')).'%';
            $query->where(function ($sub) use ($q) {
                $sub->where('name_ar', 'like', $q)
                    ->orWhere('governorate_ar', 'like', $q)
                    ->orWhere('district', 'like', $q)
                    ->orWhere('town', 'like', $q)
                    ->orWhere('member_number', 'like', $q)
                    ->orWhere('management_position', 'like', $q);
            });
        }

        $members = $query->get();

        return response()->json([
            'success' => true,
            'members' => $members,
            'total' => $members->count(),
        ]);
    }

    public function store(Request $request, CivicEditor $editor): JsonResponse
    {
        $data = $request->validate($this->rules());

        $member = $editor->createMember(Actor::fromRequest($request), $data);

        return response()->json([
            'success' => true,
            'member' => $member,
        ], 201);
    }

    public function update(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $member = HouseMember2026::findOrFail($id);
        $data = $request->validate($this->rules($member, isUpdate: true));

        return response()->json([
            'success' => true,
            'member' => $editor->updateMember(Actor::fromRequest($request), $member, $data),
        ]);
    }

    public function destroy(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $editor->deleteMember(Actor::fromRequest($request), HouseMember2026::findOrFail($id));

        return response()->json(['success' => true]);
    }

    /**
     * @return array<string, mixed>
     */
    private function rules(?HouseMember2026 $member = null, bool $isUpdate = false): array
    {
        $required = $isUpdate ? 'sometimes' : 'required';

        return [
            'name_ar' => [$required, 'string', 'max:255'],
            'governorate_ar' => ['nullable', 'string', 'max:128'],
            'district' => ['nullable', 'string', 'max:128'],
            'town' => ['nullable', 'string', 'max:128'],
            'gender' => ['nullable', 'string', Rule::in(['M', 'F', 'm', 'f'])],
            'birth_year' => ['nullable', 'integer', 'between:1900,2025'],
            'age' => ['nullable', 'integer', 'between:18,120'],
            'selection_method' => ['nullable', 'string', 'max:128'],
            'category' => ['nullable', 'string', 'max:128'],
            'status' => ['sometimes', 'string', Rule::in(['active', 'resigned', 'dead', 'inactive'])],
            'member_number' => [
                'nullable',
                'string',
                'max:64',
                Rule::unique('house_members_2026', 'member_number')->ignore($member?->id),
            ],
            'management_position' => ['nullable', 'string', 'max:255'],
            'facebook_url' => ['nullable', 'string', 'max:2048', 'starts_with:http://,https://'],
            'twitter_url' => ['nullable', 'string', 'max:2048', 'starts_with:http://,https://'],
        ];
    }
}
