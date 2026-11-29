<?php

use App\Models\GovtOfficial;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| GovtCvs API (admin and public): the {data, included, meta} envelope
|--------------------------------------------------------------------------
|
| `data` is the resource the URL names; a write to a record that belongs to
| an official returns the refreshed official in `included.official`; lists
| put counts in `meta`. For one release every response also keeps its old
| keys (success, official, tenure, ...) so a page running the previous
| release's JavaScript keeps working (expand, then contract).
|
*/

beforeEach(function () {
    $this->admin = User::factory()->superadmin()->create();
    $this->official = GovtOfficial::create([
        'slug' => 'envelope-official',
        'full_name_ar' => 'مسؤول',
        'display_name_ar' => 'مسؤول',
        'publish_status' => 'draft',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
    ]);
    $this->base = '/api/v1/admin/govtcvs';
});

it('wraps the officials list with its stats in meta', function () {
    $res = $this->actingAs($this->admin)->getJson("{$this->base}/officials")->assertOk();

    expect($res->json('data'))->toBeArray()->toHaveCount(1)
        ->and($res->json('data.0.id'))->toBe($this->official->id)
        ->and($res->json('meta.stats'))->toHaveKey('total')
        ->and($res->json('officials'))->toBe($res->json('data'))
        ->and($res->json('stats'))->toBe($res->json('meta.stats'));
});

it('wraps the editor options', function () {
    $res = $this->actingAs($this->admin)->getJson("{$this->base}/options")->assertOk();

    expect($res->json('data'))->toBeArray()->not->toBeEmpty()
        ->and($res->json('data.tiers'))->toBe($res->json('tiers'));
});

it('returns an official as data on every official endpoint', function (string $method, string $path, array $body, int $status) {
    $url = $this->base.str_replace('{id}', $this->official->id, $path);
    $res = $this->actingAs($this->admin)->json($method, $url, $body)->assertStatus($status);

    expect($res->json('data.id'))->not->toBeNull()
        ->and($res->json('success'))->toBeTrue()
        ->and($res->json('official'))->toBe($res->json('data'))
        ->and($res->json())->not->toHaveKey('included');
})->with([
    'show' => ['GET', '/officials/{id}', [], 200],
    'create' => ['POST', '/officials', ['full_name_ar' => 'مسؤول جديد'], 201],
    'update' => ['PUT', '/officials/{id}', ['full_name_ar' => 'اسم معدل'], 200],
    'publish' => ['PATCH', '/officials/{id}/publish', [], 200],
    'unpublish' => ['PATCH', '/officials/{id}/publish', ['publish_status' => 'draft'], 200],
    'archive' => ['PATCH', '/officials/{id}/archive', [], 200],
]);

it('returns the uploaded portrait inside the official', function () {
    Storage::fake('public');
    Storage::fake('r2');

    $res = $this->actingAs($this->admin)
        ->post("{$this->base}/officials/{$this->official->id}/portrait", [
            'image' => UploadedFile::fake()->image('portrait.jpg', 200, 200),
        ], ['Accept' => 'application/json'])
        ->assertOk();

    expect($res->json('data.portrait_url'))->not->toBeEmpty()
        ->and($res->json('url'))->toBe($res->json('data.portrait_url'));
});

it('returns the written record as data and the official in included', function (string $path, array $body, string $legacyKey) {
    $res = $this->actingAs($this->admin)
        ->postJson($this->base.str_replace('{id}', $this->official->id, $path), $body)
        ->assertCreated();

    expect($res->json('data.id'))->not->toBeNull()
        ->and($res->json('included.official.id'))->toBe($this->official->id)
        ->and($res->json($legacyKey))->toBe($res->json('data'))
        ->and($res->json('official'))->toBe($res->json('included.official'))
        ->and($res->json('success'))->toBeTrue();
})->with([
    'tenure' => ['/officials/{id}/tenures', ['role_title_ar' => 'وزير', 'tier' => 'minister'], 'tenure'],
    'CV entry' => ['/officials/{id}/cv-entries', ['section' => 'education', 'title_ar' => 'إجازة جامعية'], 'cv_entry'],
    'source' => ['/officials/{id}/evidence', ['evidence_type' => 'cv_card', 'source_title_ar' => 'بطاقة رسمية'], 'evidence'],
]);

it('returns null data and the refreshed official when a record is deleted', function () {
    $tenureId = $this->actingAs($this->admin)
        ->postJson("{$this->base}/officials/{$this->official->id}/tenures", ['role_title_ar' => 'وزير', 'tier' => 'minister'])
        ->json('data.id');

    $res = $this->actingAs($this->admin)->deleteJson("{$this->base}/tenures/{$tenureId}")->assertOk();

    expect($res->json())->toHaveKey('data')
        ->and($res->json('data'))->toBeNull()
        ->and($res->json('included.official.id'))->toBe($this->official->id)
        ->and($res->json('success'))->toBeTrue();
});

it('returns an updated tenure with the official carrying the change', function () {
    $id = $this->actingAs($this->admin)
        ->postJson("{$this->base}/officials/{$this->official->id}/tenures", ['role_title_ar' => 'وزير', 'tier' => 'minister'])
        ->json('data.id');

    $res = $this->actingAs($this->admin)
        ->putJson("{$this->base}/tenures/{$id}", ['role_title_ar' => 'وزير الاقتصاد'])
        ->assertOk();

    expect($res->json('data.id'))->toBe($id)
        ->and($res->json('data.role_title_ar'))->toBe('وزير الاقتصاد')
        ->and(collect($res->json('included.official.tenures'))->firstWhere('id', $id)['role_title_ar'])->toBe('وزير الاقتصاد')
        ->and($res->json('tenure'))->toBe($res->json('data'))
        ->and($res->json('official'))->toBe($res->json('included.official'));
});

it('returns an updated CV entry with the official carrying the change, then drops it on delete', function () {
    $id = $this->actingAs($this->admin)
        ->postJson("{$this->base}/officials/{$this->official->id}/cv-entries", ['section' => 'education', 'title_ar' => 'إجازة'])
        ->json('data.id');

    $updated = $this->actingAs($this->admin)
        ->putJson("{$this->base}/cv-entries/{$id}", ['title_ar' => 'ماجستير'])
        ->assertOk();

    expect($updated->json('data.title_ar'))->toBe('ماجستير')
        ->and(collect($updated->json('included.official.cv_entries'))->firstWhere('id', $id)['title_ar'])->toBe('ماجستير')
        ->and($updated->json('cv_entry'))->toBe($updated->json('data'));

    $deleted = $this->actingAs($this->admin)->deleteJson("{$this->base}/cv-entries/{$id}")->assertOk();

    expect($deleted->json('data'))->toBeNull()
        ->and(collect($deleted->json('included.official.cv_entries'))->pluck('id'))->not->toContain($id)
        ->and($deleted->json('official'))->toBe($deleted->json('included.official'));
});

it('drops a deleted source from the included official', function () {
    $id = $this->actingAs($this->admin)
        ->postJson("{$this->base}/officials/{$this->official->id}/evidence", ['evidence_type' => 'cv_card', 'source_title_ar' => 'بطاقة'])
        ->json('data.id');

    $res = $this->actingAs($this->admin)->deleteJson("{$this->base}/evidence/{$id}")->assertOk();

    expect($res->json('data'))->toBeNull()
        ->and(collect($res->json('included.official.evidence_links'))->pluck('id'))->not->toContain($id);
});

it('returns the reordered official as data, in the new order', function () {
    $ids = collect(['أ', 'ب'])->map(fn (string $t) => $this->actingAs($this->admin)
        ->postJson("{$this->base}/officials/{$this->official->id}/cv-entries", ['section' => 'education', 'title_ar' => $t])
        ->json('data.id'))->all();

    $res = $this->actingAs($this->admin)
        ->postJson("{$this->base}/officials/{$this->official->id}/cv-entries/reorder", ['ids' => array_reverse($ids)])
        ->assertOk();

    expect($res->json('data.id'))->toBe($this->official->id)
        ->and(collect($res->json('data.cv_entries'))->pluck('id')->all())->toBe(array_reverse($ids))
        ->and($res->json('official'))->toBe($res->json('data'));
});

it('returns an updated slot as data', function () {
    $id = $this->actingAs($this->admin)
        ->postJson("{$this->base}/slots", ['title_ar' => 'وزير المالية', 'tier' => 'minister'])
        ->json('data.id');

    $res = $this->actingAs($this->admin)->putJson("{$this->base}/slots/{$id}", ['title_ar' => 'وزير المالية والاقتصاد'])->assertOk();

    expect($res->json('data.title_ar'))->toBe('وزير المالية والاقتصاد')
        ->and($res->json('slot'))->toBe($res->json('data'));
});

it('wraps office slots', function () {
    $created = $this->actingAs($this->admin)
        ->postJson("{$this->base}/slots", ['title_ar' => 'وزير المالية', 'tier' => 'minister'])
        ->assertCreated();

    expect($created->json('data.id'))->not->toBeNull()
        ->and($created->json('slot'))->toBe($created->json('data'));

    $list = $this->actingAs($this->admin)->getJson("{$this->base}/slots")->assertOk();
    expect($list->json('data'))->toHaveCount(1)
        ->and($list->json('slots'))->toBe($list->json('data'));

    $deleted = $this->actingAs($this->admin)->deleteJson("{$this->base}/slots/{$created->json('data.id')}")->assertOk();
    expect($deleted->json())->toHaveKey('data')
        ->and($deleted->json('data'))->toBeNull()
        ->and($deleted->json('success'))->toBeTrue();
});

it('returns null data when an official is deleted', function () {
    $res = $this->actingAs($this->admin)->deleteJson("{$this->base}/officials/{$this->official->id}")->assertOk();

    expect($res->json())->toHaveKey('data')
        ->and($res->json('data'))->toBeNull()
        ->and($res->json('success'))->toBeTrue();
});

describe('public API', function () {
    beforeEach(function () {
        $this->official->update(['publish_status' => 'published']);
    });

    it('wraps the directory with institutions included and stats in meta', function () {
        $res = $this->getJson('/api/v1/govtcvs')->assertOk();

        expect($res->json('data'))->toHaveCount(1)
            ->and($res->json('data.0.slug'))->toBe('envelope-official')
            ->and($res->json('included'))->toHaveKey('institutions')
            ->and($res->json('meta.stats'))->toHaveKey('total')
            ->and($res->json('meta'))->toHaveKey('filters')
            ->and($res->json('officials'))->toBe($res->json('data'));
    });

    it('wraps movements the same way, with the dated tenure as an event', function () {
        $tenureId = $this->actingAs($this->admin)
            ->postJson("{$this->base}/officials/{$this->official->id}/tenures", [
                'role_title_ar' => 'وزير المالية',
                'tier' => 'minister',
                'started_at' => '2025-03-29',
            ])
            ->assertCreated()
            ->json('data.id');
        app('auth')->forgetGuards();

        $res = $this->getJson('/api/v1/govtcvs/movements')->assertOk();
        $event = collect($res->json('data'))->firstWhere('tenure_id', $tenureId);

        expect($event)->not->toBeNull()
            ->and($event['official_slug'])->toBe('envelope-official')
            ->and($event['role_title_ar'])->toBe('وزير المالية')
            ->and($res->json('data'))->toBe($res->json('movements'))
            ->and($res->json('included'))->toHaveKey('institutions')
            ->and($res->json('meta.stats'))->toHaveKey('total');
    });

    it('returns one official as data', function () {
        $res = $this->getJson('/api/v1/govtcvs/envelope-official')->assertOk();

        expect($res->json('data.slug'))->toBe('envelope-official')
            ->and($res->json('official'))->toBe($res->json('data'));
    });

    it('wraps the filter options', function () {
        $res = $this->getJson('/api/v1/govtcvs/options')->assertOk();

        expect($res->json('data'))->toBeArray()->not->toBeEmpty()
            ->and($res->json('data.tiers'))->toBe($res->json('tiers'));
    });
});
