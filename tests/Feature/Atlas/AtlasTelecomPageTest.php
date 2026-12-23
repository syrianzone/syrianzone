<?php

use Inertia\Testing\AssertableInertia as Assert;

test('the telecom map renders under the atlas without any stored data', function () {
    $this->get('/atlas/telecom')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Atlas/Telecom'));
});

test('the old telecom map address redirects for good', function () {
    $this->get('/telecom-map')->assertStatus(301)->assertRedirect('/atlas/telecom');
    $this->get('/telecom-map?gov=sweida')->assertStatus(301)->assertRedirect('/atlas/telecom?u=gov:sweida');
    $this->get('/telecom-map?gov=nowhere')->assertRedirect('/atlas/telecom');
    $this->get('/telecom-map?gov[]=sweida')->assertRedirect('/atlas/telecom');
});
