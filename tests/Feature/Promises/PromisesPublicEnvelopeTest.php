<?php

use App\Models\Promise;
use App\Models\PromiseSpeaker;
use App\Models\User;

/*
| Promises visitor endpoints in the envelope: the vote tally and speaker
| search are `data`, a submission's thank-you text is `meta.message`. For one
| release each response keeps its old key too.
*/

it('returns the vote tally as data', function () {
    $promise = Promise::factory()->published()->create();

    $res = $this->postJson("/api/v1/promises/{$promise->number}/vote", ['believes' => true, 'device_id' => 'dev-1'])->assertOk();

    expect($res->json('data'))->toBe(['yes' => 1, 'no' => 0])
        ->and($res->json('votes'))->toBe($res->json('data'));
});

it('returns speaker search results as data', function () {
    PromiseSpeaker::factory()->create(['name' => 'سامر المعتمد']);

    $res = $this->getJson('/api/v1/promises/speakers?'.http_build_query(['q' => 'سامر']))->assertOk();

    expect($res->json('data'))->not->toBeEmpty()
        ->and($res->json('speakers'))->toBe($res->json('data'));
});

it('answers a report with its thank-you message in meta', function () {
    $promise = Promise::factory()->published()->create();

    $res = $this->actingAs(User::factory()->create())
        ->postJson("/api/v1/promises/{$promise->number}/reports", [
            'kind' => 'progress', 'body' => 'بدأ العمل في المشروع', 'source_url' => 'https://example.com/n',
        ])
        ->assertCreated();

    expect($res->json())->toHaveKey('data')
        ->and($res->json('data'))->toBeNull()
        ->and($res->json('meta.message'))->not->toBeEmpty()
        ->and($res->json('message'))->toBe($res->json('meta.message'));
});

it('answers a suggestion with its thank-you message in meta', function () {
    $res = $this->actingAs(User::factory()->create())
        ->postJson('/api/v1/promises', [
            'speaker_name' => 'متحدث رسمي جديد',
            'title' => 'افتتاح الجسر قبل الشتاء',
            'quote' => 'سنفتتح الجسر قبل حلول الشتاء',
            'statement_date' => '2025-09-01',
            'source_urls' => ['https://example.com/news/1'],
        ])
        ->assertCreated();

    expect($res->json())->toHaveKey('data')
        ->and($res->json('data'))->toBeNull()
        ->and($res->json('meta.message'))->not->toBeEmpty()
        ->and($res->json('message'))->toBe($res->json('meta.message'));
});
