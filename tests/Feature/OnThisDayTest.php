<?php

use App\Support\Facts;
use Illuminate\Support\Carbon;

test('every event has a real date, its text and an https source', function () {
    foreach (Facts::json('on-this-day') as $event) {
        expect(Carbon::canBeCreatedFromFormat($event['date'], 'Y-m-d'))->toBeTrue($event['date'])
            ->and($event['title'])->not->toBe('')
            ->and($event['body'])->not->toBe('')
            ->and($event['sources'])->not->toBeEmpty();

        foreach ($event['sources'] as $source) {
            expect($source['name'])->not->toBe('')
                ->and($source['url'])->toStartWith('https://');
        }
    }
});

test('the page carries every event, and its day changes at midnight in Syria', function (string $utcMoment, string $syrianDate) {
    $this->travelTo(Carbon::parse($utcMoment, 'UTC'));

    $this->get('/on-this-day')->assertOk()->assertInertia(fn ($page) => $page
        ->component('OnThisDay/Index')
        ->where('today', $syrianDate)
        ->has('events', count(Facts::json('on-this-day'))));
})->with([
    'before midnight' => ['2026-12-07 20:59', '2026-12-07'],
    'at midnight' => ['2026-12-07 21:00', '2026-12-08'],
]);
