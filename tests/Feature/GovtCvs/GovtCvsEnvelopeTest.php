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
| put counts in `meta`. The old keys (success, official, tenure, ...) were
| kept for one release and are gone now (expand, then contract).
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
        ->and($res->json())->not->toHaveKey('officials')
        ->and($res->json())->not->toHaveKey('stats');
});

it('wraps the editor options', function () {
    $res = $this->actingAs($this->admin)->getJson("{$this->base}/options")->assertOk();

    expect($res->json('data'))->toBeArray()->not->toBeEmpty()
        ->and($res->json())->not->toHaveKey('tiers');
});

it('returns an official as data on every official endpoint', function (string $method, string $path, array $body, int $status) {
    $url = $this->base.str_replace('{id}', $this->official->id, $path);
    $res = $this->actingAs($this->admin)->json($method, $url, $body)->assertStatus($status);

    expect($res->json('data.id'))->not->toBeNull()
        ->and($res->json())->not->toHaveKey('success')
        ->and($res->json())->not->toHaveKey('official')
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
        ->and($res->json())->not->toHaveKey('url');
});

it('stores an uploaded portrait as a re-encoded webp, never the file as sent', function () {
    Storage::fake('public');
    Storage::fake('r2');

    $img = imagecreatetruecolor(300, 400);
    ob_start();
    imagejpeg($img);
    $jpeg = (string) ob_get_clean();
    $exif = "Exif\x00\x00".'II'.pack('v', 42).pack('V', 8).pack('v', 1)
        .pack('v', 0x0112).pack('v', 3).pack('V', 1).pack('v', 1).pack('v', 0).pack('V', 0);
    $path = tempnam(sys_get_temp_dir(), 'upl');
    file_put_contents($path, substr($jpeg, 0, 2)."\xFF\xE1".pack('n', strlen($exif) + 2).$exif.substr($jpeg, 2).'<script>alert(1)</script>');

    $res = $this->actingAs($this->admin)
        ->post("{$this->base}/officials/{$this->official->id}/portrait", [
            'image' => new UploadedFile($path, 'portrait.html', null, null, true),
        ], ['Accept' => 'application/json'])
        ->assertOk();

    $url = $res->json('data.portrait_url');
    $disk = config('filesystems.media_disk', 'public') === 'r2' && ! empty(config('filesystems.disks.r2.bucket')) ? 'r2' : 'public';
    $files = Storage::disk($disk)->allFiles();
    $stored = Storage::disk($disk)->get($files[0]);

    expect($files)->toHaveCount(1)
        ->and($url)->toEndWith('.webp')->toContain('govtcvs/portraits/envelope-official-')
        ->and(getimagesizefromstring($stored)[2])->toBe(IMAGETYPE_WEBP)
        ->and($stored)->not->toContain('Exif')->not->toContain('<script>');
});

it('returns the written record as data and the official in included', function (string $path, array $body, string $legacyKey) {
    $res = $this->actingAs($this->admin)
        ->postJson($this->base.str_replace('{id}', $this->official->id, $path), $body)
        ->assertCreated();

    expect($res->json('data.id'))->not->toBeNull()
        ->and($res->json('included.official.id'))->toBe($this->official->id)
        ->and($res->json())->not->toHaveKey($legacyKey)
        ->and($res->json())->not->toHaveKey('official')
        ->and($res->json())->not->toHaveKey('success');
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
        ->and($res->json())->not->toHaveKey('success');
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
        ->and($res->json())->not->toHaveKey('tenure')
        ->and($res->json())->not->toHaveKey('official');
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
        ->and($updated->json())->not->toHaveKey('cv_entry');

    $deleted = $this->actingAs($this->admin)->deleteJson("{$this->base}/cv-entries/{$id}")->assertOk();

    expect($deleted->json('data'))->toBeNull()
        ->and(collect($deleted->json('included.official.cv_entries'))->pluck('id'))->not->toContain($id)
        ->and($deleted->json())->not->toHaveKey('official');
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
        ->and($res->json())->not->toHaveKey('official');
});

it('returns an updated slot as data', function () {
    $id = $this->actingAs($this->admin)
        ->postJson("{$this->base}/slots", ['title_ar' => 'وزير المالية', 'tier' => 'minister'])
        ->json('data.id');

    $res = $this->actingAs($this->admin)->putJson("{$this->base}/slots/{$id}", ['title_ar' => 'وزير المالية والاقتصاد'])->assertOk();

    expect($res->json('data.title_ar'))->toBe('وزير المالية والاقتصاد')
        ->and($res->json())->not->toHaveKey('slot');
});

it('wraps office slots', function () {
    $created = $this->actingAs($this->admin)
        ->postJson("{$this->base}/slots", ['title_ar' => 'وزير المالية', 'tier' => 'minister'])
        ->assertCreated();

    expect($created->json('data.id'))->not->toBeNull()
        ->and($created->json())->not->toHaveKey('slot');

    $list = $this->actingAs($this->admin)->getJson("{$this->base}/slots")->assertOk();
    expect($list->json('data'))->toHaveCount(1)
        ->and($list->json())->not->toHaveKey('slots');

    $deleted = $this->actingAs($this->admin)->deleteJson("{$this->base}/slots/{$created->json('data.id')}")->assertOk();
    expect($deleted->json())->toHaveKey('data')
        ->and($deleted->json('data'))->toBeNull()
        ->and($deleted->json())->not->toHaveKey('success');
});

it('returns null data when an official is deleted', function () {
    $res = $this->actingAs($this->admin)->deleteJson("{$this->base}/officials/{$this->official->id}")->assertOk();

    expect($res->json())->toHaveKey('data')
        ->and($res->json('data'))->toBeNull()
        ->and($res->json())->not->toHaveKey('success');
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
            ->and($res->json())->not->toHaveKey('officials');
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
            ->and($res->json())->not->toHaveKey('movements')
            ->and($res->json('included'))->toHaveKey('institutions')
            ->and($res->json('meta.stats'))->toHaveKey('total');
    });

    it('returns one official as data', function () {
        $res = $this->getJson('/api/v1/govtcvs/envelope-official')->assertOk();

        expect($res->json('data.slug'))->toBe('envelope-official')
            ->and($res->json())->not->toHaveKey('official');
    });

    it('wraps the filter options', function () {
        $res = $this->getJson('/api/v1/govtcvs/options')->assertOk();

        expect($res->json('data'))->toBeArray()->not->toBeEmpty()
            ->and($res->json())->not->toHaveKey('tiers');
    });
});
