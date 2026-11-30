<?php

use App\Models\OfficialCategory;
use App\Models\User;
use App\Services\GovApps\GovAppRules;
use App\Services\Phonebook\PhonebookRules;
use App\Services\SyOfficial\SyOfficialRules;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Validator;

/*
|--------------------------------------------------------------------------
| Directory writes are bounded
|--------------------------------------------------------------------------
|
| Descriptions had no length limit, and `orders`, `links` and `socials` no
| size limit: one request could store megabytes of text or run one `exists`
| query per reorder row without end. The Rules classes are shared by the
| dashboard and the MCP tools, so the caps hold on both.
|
*/

dataset('rule sets with a description', [
    'syofficial new entity (HTTP)' => [fn () => SyOfficialRules::storeEntity()],
    'syofficial entity edit (HTTP)' => [fn () => SyOfficialRules::updateEntity()],
    'syofficial new entity (MCP)' => [fn () => SyOfficialRules::newEntity()],
    'syofficial entity changes (MCP)' => [fn () => SyOfficialRules::entityChanges()],
    'govapps new app (HTTP)' => [fn () => GovAppRules::store()],
    'govapps app edit (HTTP)' => [fn () => GovAppRules::update()],
    'govapps new app (MCP)' => [fn () => GovAppRules::newApp()],
    'govapps app changes (MCP)' => [fn () => GovAppRules::changes()],
]);

it('caps both descriptions at 5000 characters', function (Closure $rules) {
    $only = fn (array $input) => Validator::make($input, array_intersect_key($rules(), $input));

    foreach (['description', 'description_ar'] as $field) {
        expect($only([$field => str_repeat('ع', 5000)])->passes())->toBeTrue()
            ->and($only([$field => str_repeat('ع', 5001)])->errors()->has($field))->toBeTrue();
    }
})->with('rule sets with a description');

it('caps the links of an app and the socials of an entity', function () {
    $links = array_fill(0, 21, 'https://example.org');
    $socials = [];
    foreach (range(1, 41) as $i) {
        $socials["platform_{$i}"] = 'https://example.org';
    }

    foreach ([GovAppRules::store(), GovAppRules::update(), GovAppRules::newApp(), GovAppRules::changes()] as $rules) {
        expect(Validator::make(['links' => $links], ['links' => $rules['links']])->fails())->toBeTrue()
            ->and(Validator::make(['links' => array_slice($links, 0, 20)], ['links' => $rules['links']])->passes())->toBeTrue();
    }
    foreach ([SyOfficialRules::storeEntity(), SyOfficialRules::updateEntity(), SyOfficialRules::newEntity(), SyOfficialRules::entityChanges()] as $rules) {
        expect(Validator::make(['socials' => $socials], ['socials' => $rules['socials']])->fails())->toBeTrue()
            ->and(Validator::make(['socials' => array_slice($socials, 0, 40)], ['socials' => $rules['socials']])->passes())->toBeTrue();
    }
});

it('caps a reorder at 1000 rows', function (Closure $rules) {
    $rows = array_fill(0, 1001, ['id' => 'x', 'order_column' => 1]);

    expect(Validator::make(['orders' => $rows], ['orders' => $rules()['orders']])->fails())->toBeTrue()
        ->and(Validator::make(['orders' => array_slice($rows, 0, 1000)], ['orders' => $rules()['orders']])->passes())->toBeTrue();
})->with([
    'syofficial categories' => [fn () => SyOfficialRules::reorderCategories()],
    'syofficial entities' => [fn () => SyOfficialRules::reorderEntities()],
    'syofficial entities (MCP)' => [fn () => SyOfficialRules::entityOrder()],
    'govapps' => [fn () => GovAppRules::reorder()],
    'phonebook categories' => [fn () => PhonebookRules::reorderCategories()],
    'phonebook entries' => [fn () => PhonebookRules::reorderEntries()],
]);

it('refuses an oversized reorder over HTTP before looking any row up', function () {
    $admin = User::factory()->create(['permissions' => PermissionCatalogue::forModule('syofficial')]);
    OfficialCategory::factory()->create(['id' => 'governorates']);

    $this->actingAs($admin)
        ->postJson('/api/v1/admin/syofficial/categories/reorder', ['orders' => array_fill(0, 1001, ['id' => 'governorates', 'order_column' => 1])])
        ->assertStatus(422)
        ->assertJsonValidationErrors('orders');

    $this->actingAs($admin)
        ->postJson('/api/v1/admin/syofficial/categories/reorder', ['orders' => [['id' => 'governorates', 'order_column' => 3]]])
        ->assertOk();
});

it('bounds the id in directory admin paths and the contributor id', function () {
    $pattern = fn (string $name, string $param) => Route::getRoutes()->getByName($name)->wheres[$param] ?? null;

    expect($pattern('api.v1.admin.syofficial.entities.update', 'id'))->toBe('[^/]{1,255}')
        ->and($pattern('api.v1.admin.syofficial.categories.destroy', 'id'))->toBe('[^/]{1,255}')
        ->and($pattern('api.v1.admin.govapps.update', 'id'))->toBe('[^/]{1,255}')
        ->and($pattern('api.v1.admin.phonebook.entries.update', 'id'))->toBe('[^/]{1,128}')
        // The numeric suggestion ids in the same groups keep their own pattern.
        ->and($pattern('api.v1.admin.syofficial.suggestions.accept', 'id'))->toBe('[0-9]+');

    $this->getJson('/api/v1/contributors/abc')->assertNotFound();
    $this->getJson('/api/v1/contributors/'.str_repeat('9', 30))->assertNotFound();
    $this->getJson('/api/v1/contributors/999999')->assertNotFound();

    $admin = User::factory()->create(['permissions' => PermissionCatalogue::forModule('syofficial')]);
    $this->actingAs($admin)->deleteJson('/api/v1/admin/syofficial/entities/'.str_repeat('a', 256))->assertNotFound();
    $this->actingAs($admin)->deleteJson('/api/v1/admin/syofficial/entities/'.urlencode('وزارة-1'))->assertNotFound()
        ->assertJsonMissingPath('exception');
});
