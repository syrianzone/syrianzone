<?php

use Inertia\Testing\AssertableInertia;

it('opens «كنوز سوريا» with its own title and share card', function () {
    $this->get('/museum')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->component('Museum/Index'))
        ->assertSee('كنوز سوريا', false)
        ->assertSee('/og/museum.png', false);
});

it('ships every picture its eras and pieces show', function () {
    ['eras' => $eras, 'pieces' => $pieces] = json_decode(file_get_contents(resource_path('data/museum.json')), true);

    $names = ['wall'];
    foreach ($eras as ['id' => $id]) {
        array_push($names, "place-{$id}", "place-{$id}-small", "band-{$id}");
    }
    foreach ($pieces as ['id' => $id, 'form' => $form]) {
        array_push($names, $id, "{$id}-large", ...($form === 'figure' ? ["{$id}-shape"] : []));
    }

    $shipped = array_map(fn (string $path) => basename($path, '.webp'), glob(public_path('assets/museum/*.webp')));
    expect($shipped)->toEqualCanonicalizing($names);

    $hall = array_map(fn (string $path) => basename($path, '.webp'), glob(public_path('assets/museum/hall/*.webp')));
    expect($hall)->toEqualCanonicalizing(['front-dark', 'front-dark-tall', 'front-light', 'front-light-tall', 'panel', 'plaster', 'slab']);
});
