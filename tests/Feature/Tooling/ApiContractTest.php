<?php

use App\Models\GovtOfficial;
use App\Models\Promise;
use App\Models\PromiseSpeaker;
use App\Models\User;
use App\Services\Promises\PromiseEditor;
use App\Support\Auth\Actor;

/*
|--------------------------------------------------------------------------
| Real responses match the documented contract
|--------------------------------------------------------------------------
|
| Each public endpoint that answers in the {data, included?, meta?}
| envelope is called with realistic data, and its body is validated against
| the schema docs/reference/openapi.json documents for it (see
| tests/Support/Contract.php). A module joins this list in the PR that moves
| its public API to the envelope.
|
*/

describe('GovtCvs', function () {
    beforeEach(function () {
        $official = GovtOfficial::create([
            'slug' => 'contract-official', 'full_name_ar' => 'مسؤول', 'display_name_ar' => 'مسؤول',
            'publish_status' => 'published', 'office_status' => 'in_office', 'highest_tier' => 'minister',
        ]);

        $this->actingAs(User::factory()->superadmin()->create())
            ->postJson("/api/v1/admin/govtcvs/officials/{$official->id}/tenures", [
                'role_title_ar' => 'وزير المالية', 'tier' => 'minister', 'started_at' => '2025-03-29',
            ])
            ->assertCreated();
        app('auth')->forgetGuards();
    });

    it('documents each public response', function (string $url, string $path) {
        assertMatchesContract($this->getJson($url)->assertOk(), 'GET', $path);
    })->with([
        'directory' => ['/api/v1/govtcvs', '/v1/govtcvs'],
        'movements' => ['/api/v1/govtcvs/movements', '/v1/govtcvs/movements'],
        'options' => ['/api/v1/govtcvs/options', '/v1/govtcvs/options'],
        'official' => ['/api/v1/govtcvs/contract-official', '/v1/govtcvs/{slug}'],
    ]);
});

describe('Promises', function () {
    it('documents the public reads', function (string $url, string $path) {
        $promise = Promise::factory()->published()->create();
        // A sourced verdict and a note, so the detail's sources and update
        // log have rows for their item schemas to be checked against.
        $editor = app(PromiseEditor::class);
        $editor->changeStatus(Actor::system(), $promise, 'in_progress', ['happened_on' => now()->format('Y-m-d'), 'source_url' => 'https://example.com/v']);
        $editor->addUpdate(Actor::system(), $promise, ['type' => 'note', 'happened_on' => now()->format('Y-m-d'), 'body' => 'ملاحظة']);
        $url = str_replace('{number}', (string) $promise->number, $url);

        $res = $this->getJson($url)->assertOk();

        expect($res->json('data'))->not->toBeEmpty();
        if ($path === '/v1/promises/{number}') {
            expect($res->json('data.sources'))->not->toBeEmpty()->and($res->json('data.updates'))->toHaveCount(2);
        }
        assertMatchesContract($res, 'GET', $path);
    })->with([
        'list' => ['/api/v1/promises', '/v1/promises'],
        'options' => ['/api/v1/promises/options', '/v1/promises/options'],
        'one promise' => ['/api/v1/promises/{number}', '/v1/promises/{number}'],
    ]);

    it('documents the vote tally', function () {
        $promise = Promise::factory()->published()->create();
        $res = $this->postJson("/api/v1/promises/{$promise->number}/vote", ['believes' => true, 'device_id' => 'dev-1'])->assertOk();

        assertMatchesContract($res, 'POST', '/v1/promises/{number}/vote');
    });

    it('documents speaker search', function () {
        PromiseSpeaker::factory()->create(['name' => 'سامر المعتمد']);
        $res = $this->getJson('/api/v1/promises/speakers?q='.urlencode('سامر'))->assertOk();

        expect($res->json('data'))->not->toBeEmpty();
        assertMatchesContract($res, 'GET', '/v1/promises/speakers');
    });

    it('documents a report and a suggestion', function () {
        $promise = Promise::factory()->published()->create();
        $user = User::factory()->create();

        assertMatchesContract($this->actingAs($user)->postJson("/api/v1/promises/{$promise->number}/reports", [
            'kind' => 'progress', 'body' => 'بدأ العمل في المشروع', 'source_url' => 'https://example.com/n',
        ])->assertCreated(), 'POST', '/v1/promises/{number}/reports');

        assertMatchesContract($this->actingAs($user)->postJson('/api/v1/promises', [
            'speaker_name' => 'متحدث رسمي جديد', 'title' => 'افتتاح الجسر قبل الشتاء',
            'quote' => 'سنفتتح الجسر قبل حلول الشتاء', 'statement_date' => '2025-09-01',
            'source_urls' => ['https://example.com/news/1'],
        ])->assertCreated(), 'POST', '/v1/promises');
    });
});
