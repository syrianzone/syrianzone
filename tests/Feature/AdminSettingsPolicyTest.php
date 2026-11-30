<?php

use App\Exceptions\ActionNotAllowed;
use App\Models\SiteSetting;
use App\Models\User;
use App\Services\Admin\AssetLibrary;
use App\Services\Admin\SiteSettingsService;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| Site settings and hosted files authorize inside their services
|--------------------------------------------------------------------------
|
| The admin routes check the capability too; these hold every other caller
| (a job, an agent, a future endpoint) to the same rule.
|
*/

/** A signed-in browser session holding exactly these capabilities. */
function sessionActorWith(array $permissions): Actor
{
    $user = User::factory()->create(['permissions' => $permissions]);
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

it('saves the popup only for site.popup, and the navigation only for site.navigation', function () {
    $popupEditor = sessionActorWith([PermissionCatalogue::SITE_POPUP]);
    $settings = app(SiteSettingsService::class);

    $settings->savePopup($popupEditor, ['enabled' => false]);
    expect(SiteSetting::where('key', SiteSetting::HOMEPAGE_POPUP_KEY)->value('updated_by'))->toBe($popupEditor->id());

    expect(fn () => $settings->resetNavigation($popupEditor))
        ->toThrow(ActionNotAllowed::class, ActionNotAllowed::missing(PermissionCatalogue::SITE_NAVIGATION)->getMessage());
});

it('uploads and deletes hosted files only for assets.manage', function () {
    Storage::fake('r2');
    $library = app(AssetLibrary::class);
    $file = UploadedFile::fake()->image('logo.png');

    $stranger = sessionActorWith([]);
    expect(fn () => $library->store($stranger, $file, 'uploads', 'logo.png'))->toThrow(ActionNotAllowed::class);
    Storage::disk('r2')->assertMissing('uploads/logo.png');

    $manager = sessionActorWith([PermissionCatalogue::ASSETS_MANAGE]);
    $library->store($manager, $file, 'uploads', 'logo.png');
    Storage::disk('r2')->assertExists('uploads/logo.png');

    expect($library->delete($manager, 'uploads/logo.png'))->toBeTrue()
        ->and($library->delete($manager, 'uploads/logo.png'))->toBeFalse();
});
