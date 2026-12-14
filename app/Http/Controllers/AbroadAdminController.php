<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Services\Abroad\AbroadPresenter;
use App\Services\Abroad\AbroadRules;
use App\Services\Abroad\AbroadService;
use App\Services\Directories\DirectorySuggestionService;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** /admin/abroad: editorial management and visitor suggestions review for the Syrians-abroad directory. */
class AbroadAdminController extends Controller
{
    use AnswersAdminWrites;

    public function __construct(
        private readonly AbroadService $service,
        private readonly AbroadPresenter $presenter,
        private readonly DirectorySuggestionService $suggestions,
    ) {}

    public function renderIndex(): Response
    {
        return Inertia::render('Admin/Abroad/Index', [
            'countries' => $this->service->countries()->map(fn ($c) => $this->presenter->country($c))->values()->all(),
            'resources' => $this->service->listResources()->map(fn ($r) => $this->presenter->resource($r))->values()->all(),
            'officialEntities' => SyOfficialDirectoryService::organizationOptions(withSocials: true),
            'pendingSuggestionsCount' => $this->suggestions->pendingCount('abroad'),
        ]);
    }

    public function storeCountry(Request $request): JsonResponse
    {
        $validated = $request->validate(AbroadRules::storeCountry());

        $country = $this->service->createCountry(Actor::fromRequest($request), $validated);

        return $this->done('تم إضافة البلد بنجاح', $this->presenter->country($country), 201);
    }

    public function storeResource(Request $request): JsonResponse
    {
        $validated = $request->validate(AbroadRules::storeResource());

        $resource = $this->service->createResource(Actor::fromRequest($request), $validated);

        return $this->done('تم إضافة المصدر بنجاح', $this->presenter->resource($resource), 201);
    }

    public function updateResource(Request $request, string $slug): JsonResponse
    {
        $validated = $request->validate(AbroadRules::updateResource());

        $resource = $this->service->updateResource(Actor::fromRequest($request), $slug, $validated);

        return $this->done('تم تحديث بيانات المصدر بنجاح', $this->presenter->resource($resource));
    }

    public function toggleResource(Request $request, string $slug): JsonResponse
    {
        $validated = $request->validate(AbroadRules::toggleResource());

        $isActive = array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : null;
        $resource = $this->service->setActive(Actor::fromRequest($request), $slug, $isActive);

        return $this->done(
            $resource->is_active ? 'تم إظهار المصدر بنجاح' : 'تم إخفاء المصدر بنجاح',
            $this->presenter->resource($resource),
        );
    }
}
