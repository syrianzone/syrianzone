<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Http\Responses\Envelope;
use App\Models\SiteSetting;
use App\Services\Admin\SiteSettingsRules;
use App\Services\Admin\SiteSettingsService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SitePopupAdminController extends Controller
{
    use AnswersAdminWrites;

    public function renderIndex()
    {
        return inertia('Admin/SitePopup/Index', [
            'popup' => SiteSetting::getPopup(),
        ]);
    }

    public function show()
    {
        $popup = SiteSetting::getPopup();

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($popup, previous: $popup);
    }

    public function update(Request $request, SiteSettingsService $settings): JsonResponse
    {
        $validated = $request->validate(SiteSettingsRules::popup());

        $settings->savePopup(Actor::fromRequest($request), $validated);

        return $this->done('تم حفظ إعدادات النافذة المنبثقة', SiteSetting::getPopup());
    }
}
