<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\SyrianSite;
use App\Services\Civic\CivicEditor;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SyrianSiteAdminController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = SyrianSite::query()->ordered();

        if ($request->filled('category')) {
            $query->where('category', (string) $request->query('category'));
        }
        if ($request->has('is_active') && $request->query('is_active') !== '') {
            $query->where('is_active', filter_var($request->query('is_active'), FILTER_VALIDATE_BOOLEAN));
        }
        if ($request->filled('q')) {
            $q = '%'.trim((string) $request->query('q')).'%';
            $query->where(function ($sub) use ($q) {
                $sub->where('name', 'like', $q)
                    ->orWhere('slug', 'like', $q)
                    ->orWhere('description', 'like', $q)
                    ->orWhere('url', 'like', $q)
                    ->orWhere('category', 'like', $q);
            });
        }

        $sites = $query->get();

        return response()->json([
            'success' => true,
            'sites' => $sites,
            'total' => $sites->count(),
        ]);
    }

    public function store(Request $request, CivicEditor $editor): JsonResponse
    {
        $data = $request->validate($this->rules());

        $site = $editor->createSite(Actor::fromRequest($request), $data);

        return response()->json([
            'success' => true,
            'site' => $site,
        ], 201);
    }

    public function update(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $site = SyrianSite::findOrFail($id);
        $data = $request->validate($this->rules($site, isUpdate: true));

        return response()->json([
            'success' => true,
            'site' => $editor->updateSite(Actor::fromRequest($request), $site, $data),
        ]);
    }

    public function destroy(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $editor->deleteSite(Actor::fromRequest($request), SyrianSite::findOrFail($id));

        return response()->json(['success' => true]);
    }

    /**
     * @return array<string, mixed>
     */
    private function rules(?SyrianSite $site = null, bool $isUpdate = false): array
    {
        $required = $isUpdate ? 'sometimes' : 'required';

        return [
            'slug' => [
                $isUpdate ? 'sometimes' : 'nullable',
                'string',
                'max:128',
                'regex:/^[a-z0-9-]+$/',
                Rule::unique('syrian_sites', 'slug')->ignore($site?->id),
            ],
            'name' => [$required, 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:5000'],
            'url' => [$required, 'string', 'max:2048', 'starts_with:http://,https://'],
            'category' => ['nullable', 'string', 'max:128'],
            'tags' => ['nullable', 'array', 'max:30'],
            'tags.*' => ['string', 'max:64'],
            'icon_url' => ['nullable', 'string', 'max:2048', 'starts_with:http://,https://'],
            'is_active' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
