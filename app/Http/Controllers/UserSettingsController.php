<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Account\AccountRules;
use App\Support\UserSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * `POST|PATCH|PUT /api/user/settings` — the account half of the device
 * preferences.
 *
 * Only the keys listed in `AccountRules::settings()` reach `users.settings`; anything else in
 * the envelope is dropped by validation. The key list is the same one
 * `resources/js/Domain/settings/accountSettings.ts` declares as
 * `AccountSettingsPatch`, and `tests/Feature/UserSettingsTest.php` posts every
 * key of that contract so a half-finished addition fails the build instead of
 * silently losing a preference.
 */
class UserSettingsController extends Controller
{
    public function update(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.', 'error' => 'Unauthenticated'], 401);
        }

        $validated = $request->validate(AccountRules::settings($user));

        $newSettings = UserSettings::normalize($validated['settings'] ?? []);

        $user->settings = array_merge($user->settings ?? [], $newSettings);
        $user->save();

        $settings = $user->toAuthPayload()['settings'];

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($settings, previous: ['status' => 'ok', 'settings' => $settings]);
    }
}
