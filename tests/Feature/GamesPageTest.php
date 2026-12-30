<?php

use Inertia\Testing\AssertableInertia as Assert;

test('the games hub renders its inertia component', function () {
    $this->get('/games')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Games/Index'));
});

test('each game has its own public route', function (string $path, string $component) {
    $this->get($path)
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component($component));
})->with([
    ['/games/2048', 'Games/2048/Index'],
    ['/games/solitaire', 'Games/Solitare/Index'],
    ['/games/tarneeb', 'Games/Tarneeb/Index'],
    ['/games/trix', 'Games/Trix/Index'],
    ['/games/arbaa', 'Games/Arbaa/Index'],
    ['/games/chess', 'Games/Chess/Index'],
    ['/games/microbus', 'Games/Microbus/Index'],
    ['/games/tawla', 'Games/Tawla/Index'],
    ['/games/kahraba', 'Games/Kahraba/Index'],
    ['/games/siniyeh', 'Games/Siniyeh/Index'],
]);

test('an unknown game slug is not routed', function () {
    $this->get('/games/backgammon')->assertNotFound();
});
