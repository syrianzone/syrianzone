<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\SiteSetting;
use App\Services\Admin\SiteSettingsRules;
use App\Services\Admin\SiteSettingsService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class SiteNavigationAdminController extends Controller
{
    public function renderIndex()
    {
        return inertia('Admin/Navigation/Index', [
            'navigation' => SiteSetting::getNavigation(),
            'defaults' => SiteSetting::navigationDefaults(),
        ]);
    }

    /**
     * The site navigation: the sections and tools, their order and grouping.
     *
     * @response array{navbarTopCount: int, useSeparateNavbarOrder: bool, navbarOrder: list<string>, groups: list<array{id: string, title: string}>, items: list<array{id: string, title: string, subtitle: string, text: string, href: string, type: string, target: string, iconKey: string|null, iconUrl: string|null, iconUrlDark: string|null, image: string|null, imageDark: string|null, group: string|null, groupOrder: int|null, isFlag: bool, external: bool, isInternal: bool, enabled: bool, showOnHome: bool, showInNavbar: bool, surfaces: list<string>, subCategories: list<array{id: string, title: string, subtitle: string, href: string, type: 'native'|'web'|'external', target: string, iconKey: string|null, iconUrl: string|null, iconUrlDark: string|null}>, sortOrder: int, isCustom: bool}>, version: int}
     */
    public function show(Request $request)
    {
        $navigation = SiteSetting::getNavigation();
        $surface = $request->query('surface');
        $includeDisabled = $request->boolean('include_disabled');

        $items = array_values(array_filter($navigation['items'], function (array $item) use ($surface, $includeDisabled): bool {
            if (! $includeDisabled && empty($item['enabled'])) {
                return false;
            }

            if (is_string($surface) && $surface !== '') {
                $surfaces = isset($item['surfaces']) && is_array($item['surfaces']) ? $item['surfaces'] : [];

                return in_array($surface, $surfaces, true);
            }

            return true;
        }));

        return response()->json([
            'navbarTopCount' => $navigation['navbarTopCount'],
            'useSeparateNavbarOrder' => $navigation['useSeparateNavbarOrder'],
            'navbarOrder' => $navigation['navbarOrder'],
            'groups' => $navigation['groups'] ?? [],
            'items' => $items,
            'version' => $navigation['version'],
        ]);
    }

    /**
     * Save the navigation (or restore the defaults with `reset` or an empty
     * `items`), answering with the saved navigation.
     *
     * @response array{data: array{navbarTopCount: int, useSeparateNavbarOrder: bool, navbarOrder: list<string>, groups: list<array{id: string, title: string}>, items: list<array{id: string, title: string, subtitle: string, text: string, href: string, type: string, target: string, iconKey: string|null, iconUrl: string|null, iconUrlDark: string|null, image: string|null, imageDark: string|null, group: string|null, groupOrder: int|null, isFlag: bool, external: bool, isInternal: bool, enabled: bool, showOnHome: bool, showInNavbar: bool, surfaces: list<string>, subCategories: list<array{id: string, title: string, subtitle: string, href: string, type: 'native'|'web'|'external', target: string, iconKey: string|null, iconUrl: string|null, iconUrlDark: string|null}>, sortOrder: int, isCustom: bool}>, version: int}, meta: array{message: string}}
     */
    public function update(Request $request, SiteSettingsService $settings): JsonResponse
    {
        $rawItems = $request->input('items');
        if ($request->boolean('reset') || ($request->has('items') && is_array($rawItems) && count($rawItems) === 0)) {
            $settings->resetNavigation(Actor::fromRequest($request));
            $fresh = SiteSetting::getNavigation();

            return $this->saved($fresh, 'تمت استعادة الترتيب الافتراضي للأقسام والقوائم');
        }

        $validated = $request->validate(SiteSettingsRules::navigation());

        foreach ($validated['items'] as $idx => $item) {
            $title = trim((string) ($item['title'] ?? $item['text'] ?? ''));
            if ($title === '') {
                throw ValidationException::withMessages([
                    "items.{$idx}.text" => 'الاسم مطلوب لكل عنصر.',
                ]);
            }

            $href = trim((string) ($item['href'] ?? $item['target'] ?? ''));
            if ($href !== '' && ! str_starts_with($href, '/') && ! str_starts_with($href, 'https://') && ! str_starts_with($href, 'http://') && ($item['type'] ?? '') !== 'native') {
                throw ValidationException::withMessages([
                    "items.{$idx}.href" => 'يجب أن يبدأ الرابط بـ / للروابط الداخلية أو https:// للروابط الخارجية.',
                ]);
            }
        }

        $settings->saveNavigation(Actor::fromRequest($request), $validated);

        $fresh = SiteSetting::getNavigation();

        return $this->saved($fresh, 'تم حفظ ترتيب وإعدادات الأقسام والقوائم بنجاح');
    }

    /**
     * The saved navigation as `data` and the confirmation as `meta.message`.
     *
     * @param  array<string, mixed>  $navigation
     */
    private function saved(array $navigation, string $message): JsonResponse
    {
        return Envelope::make($navigation, meta: ['message' => $message]);
    }
}
