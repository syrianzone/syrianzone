<?php

use Aws\MockHandler;
use Aws\Result;
use Aws\S3\Exception\S3Exception;
use Aws\S3\S3Client;
use GuzzleHttp\Psr7\Response;
use Illuminate\Support\Facades\Cache;

/*
|--------------------------------------------------------------------------
| Asset list: a storage failure is not an "Invalid cursor"
|--------------------------------------------------------------------------
|
| Every exception while listing was answered 422 "Invalid cursor", including
| storage that is not configured or cannot be reached, so the asset manager
| blamed the caller for an outage. Only the storage's own 400 to a supplied
| cursor is a bad cursor; the rest is a 503 that says what failed.
|
*/

beforeEach(function () {
    Cache::flush();
    config(['filesystems.disks.r2' => [
        'driver' => 's3', 'key' => 'k', 'secret' => 's', 'region' => 'auto', 'bucket' => 'b',
        'endpoint' => 'https://r2.example', 'url' => 'https://cdn.example', 'use_path_style_endpoint' => true,
    ]]);

    $this->admin = capabilityUser('assets.manage');
    $this->storageAnswers = function (mixed ...$results): void {
        $this->app->instance(S3Client::class, new S3Client([
            'version' => 'latest', 'region' => 'auto', 'endpoint' => 'https://r2.example',
            'credentials' => ['key' => 'k', 'secret' => 's'],
            'handler' => new MockHandler($results),
        ]));
    };
    $this->refusal = fn (int $status, string $code) => fn ($command) => new S3Exception(
        $code, $command, ['code' => $code, 'response' => new Response($status)],
    );
});

it('lists the first page in its usual shape', function () {
    ($this->storageAnswers)(new Result(['Contents' => [['Key' => 'uploads/a.png', 'Size' => 10]], 'IsTruncated' => false]));

    $this->actingAs($this->admin)->getJson('/api/v1/admin/assets/list')
        ->assertOk()
        ->assertJsonPath('data.0.path', 'uploads/a.png')
        ->assertJsonPath('data.0.folder', 'uploads')
        ->assertJsonPath('meta', ['next_cursor' => null, 'has_more' => false, 'total_size' => 10])
        // The previous release's keys; removed with the previous-release keys.
        ->assertJsonPath('success', true)
        ->assertJsonPath('files.0.path', 'uploads/a.png')
        ->assertJsonStructure(['success', 'files', 'next_cursor', 'has_more', 'total_size']);
});

it('answers 422 Invalid cursor only when the storage refuses the cursor', function () {
    ($this->storageAnswers)(($this->refusal)(400, 'InvalidArgument'));

    $this->actingAs($this->admin)->getJson('/api/v1/admin/assets/list?cursor=tampered')
        ->assertStatus(422)
        ->assertJsonPath('message', 'Invalid cursor.');
});

it('answers 503 with a clear message when the storage fails', function (?string $cursor) {
    ($this->storageAnswers)(($this->refusal)(500, 'InternalError'), ($this->refusal)(500, 'InternalError'), ($this->refusal)(500, 'InternalError'), ($this->refusal)(500, 'InternalError'));

    $response = $this->actingAs($this->admin)->getJson('/api/v1/admin/assets/list'.($cursor ? "?cursor={$cursor}" : ''))
        ->assertStatus(503)
        ->assertJsonPath('success', false);

    expect($response->json('message'))->toContain('مخزن الملفات')->not->toContain('cursor');
})->with([null, 'abc']);

it('answers 503, not a bad cursor, when the credentials are refused on the first page', function () {
    ($this->storageAnswers)(($this->refusal)(403, 'AccessDenied'));

    $this->actingAs($this->admin)->getJson('/api/v1/admin/assets/list')->assertStatus(503);
});

it('answers 503 when the storage is not configured', function () {
    config(['filesystems.disks.r2.endpoint' => null]);

    $this->actingAs($this->admin)->getJson('/api/v1/admin/assets/list')
        ->assertStatus(503)
        ->assertJsonPath('success', false);
});
