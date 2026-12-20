<?php

namespace App\Http\Controllers;

use App\Services\GovApps\GovAppPresenter;
use App\Services\GovApps\GovAppService;
use App\Support\Seo\Preview\Resolvers\GovAppPreview;
use App\Support\Seo\SeoMeta;
use Database\Seeders\GovAppsSeeder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Inertia\Inertia;

class GovAppController extends Controller
{
    public function index(GovAppPresenter $presenter, GovAppService $service)
    {
        $apps = Cache::flexible(GovAppService::APPS_CACHE_KEY, [600, 1200], function () use ($presenter, $service) {
            if ($service->isEmpty()) {
                try {
                    (new GovAppsSeeder)->run();
                } catch (\Exception $e) {
                }
            }

            return $presenter->publicItems($service->activeApps());
        });

        return Inertia::render('GovApps/Index', [
            'initialData' => $apps,
            'faqs' => GovAppPreview::hubFaqs(),
        ]);
    }

    public function show(Request $request, string $id, GovAppPresenter $presenter, GovAppService $service)
    {
        $app = $service->activeAppOrFail($id);

        SeoMeta::remember($request, 'govapp', $app);

        $related = $service->relatedApps($app);

        return Inertia::render('GovApps/Show', [
            'app' => $presenter->publicDetail($app),
            'relatedApps' => $presenter->publicItems($related),
            'govWeb' => $service->govWebSummary($app),
        ]);
    }
}
