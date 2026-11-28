<?php

use App\Models\Crossing;
use App\Models\SyrianSite;
use App\Models\User;

/*
| A second crossing or site with the same name used to generate the same slug
| and fail on the unique index with a 500. Generated slugs now get a numeric
| suffix; a slug the admin types is still validated and refused with a 422.
*/

beforeEach(function () {
    $this->admin = User::factory()->superadmin()->create();
});

it('gives a second crossing with the same name its own slug', function () {
    $payload = ['name_ar' => 'معبر نصيب', 'name_en' => 'Nasib', 'type' => 'crossing', 'status' => 'open'];

    foreach ([1, 2, 3] as $i) {
        $this->actingAs($this->admin)->postJson('/api/v1/admin/crossings', $payload)->assertCreated();
    }

    expect(Crossing::orderBy('id')->pluck('slug')->all())->toBe(['nasib', 'nasib-2', 'nasib-3']);
});

it('gives a duplicate site its own slug', function () {
    $payload = ['name' => 'Syrian Site', 'url' => 'https://example.org'];

    $this->actingAs($this->admin)->postJson('/api/v1/admin/sites', $payload)->assertCreated();
    $this->actingAs($this->admin)->postJson('/api/v1/admin/sites', $payload)->assertCreated();

    [$first, $second] = SyrianSite::orderBy('id')->pluck('slug')->all();
    expect($second)->toBe($first.'-2');
});

it('still refuses a typed slug that is taken', function () {
    Crossing::create(['slug' => 'nasib', 'name_ar' => 'معبر', 'type' => 'crossing', 'status' => 'open']);

    $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/crossings', ['name_ar' => 'معبر', 'slug' => 'nasib'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('slug');
});
