<?php

use Inertia\Testing\AssertableInertia;

it('opens «هكذا تحررت» with its own title and share card', function () {
    $this->get('/liberation')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->component('Liberation/Index'))
        ->assertSee('هكذا تحررت', false)
        ->assertSee('/og/liberation.png', false);
});

it('ships every file its map loads', function () {
    foreach (['land.webp', 'hours.bin', 'opening-light.webp', 'opening-dark.webp'] as $file) {
        expect(public_path("assets/liberation/{$file}"))->toBeReadableFile();
    }
});
