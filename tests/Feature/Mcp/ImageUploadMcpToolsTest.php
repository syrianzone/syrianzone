<?php

use App\Mcp\Tools\GovtCvs\UploadGovtOfficialPortraitTool;
use App\Mcp\Tools\Promises\UploadPromiseSpeakerPhotoTool;
use App\Models\GovtOfficial;
use App\Models\McpToolCall;
use App\Models\PromiseSpeaker;
use App\Support\Permissions\PermissionCatalogue;
use App\Support\Security\SafeRemoteImageFetcher;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    config()->set('mcp.enabled', true);
    config()->set('filesystems.media_disk', 'public');
    Storage::fake('public');
});

function samplePngBytes(int $width = 16, int $height = 16): string
{
    $image = imagecreatetruecolor($width, $height);
    $color = imagecolorallocate($image, 22, 120, 88);
    imagefill($image, 0, 0, $color);

    ob_start();
    imagepng($image);
    $bytes = (string) ob_get_clean();
    imagedestroy($image);

    return $bytes;
}

it('uploads a base64 portrait for a govt official, sanitizes to WebP, and omits base64 from audit logs', function () {
    $official = GovtOfficial::create([
        'slug' => 'ahmad-test-official',
        'full_name_ar' => 'أحمد التجربة',
        'display_name_ar' => 'أحمد التجربة',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'publish_status' => 'draft',
        'version' => 1,
    ]);

    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_EDIT]), [PermissionCatalogue::GOVTCVS_EDIT]);

    $b64 = base64_encode(samplePngBytes());
    $dataUri = 'data:image/png;base64,'.$b64;

    $response = callTool(UploadGovtOfficialPortraitTool::class, [
        'id' => $official->slug,
        'image_base64' => $dataUri,
    ]);

    $payload = toolPayload($response);
    expect($payload['uploaded'])->toBeTrue()
        ->and($payload['portrait_url'])->toStartWith('/storage/images/govtcvs/portraits/ahmad-test-official-')
        ->and($payload['portrait_url'])->toEndWith('.webp');

    $relPath = ltrim(str_replace('/storage/', '', $payload['portrait_url']), '/');
    Storage::disk('public')->assertExists($relPath);

    $official->refresh();
    expect($official->portrait_url)->toBe($payload['portrait_url'])
        ->and($official->version)->toBe(2);

    $audit = McpToolCall::latest('id')->first();
    expect($audit)->not->toBeNull()
        ->and($audit->tool)->toBe('upload-govt-official-portrait')
        ->and($audit->arguments['image_base64'])->toBe(sprintf('[base64 omitted: %d chars]', strlen($dataUri)));
});

it('uploads a govt official portrait from a remote HTTPS URL to R2 when configured', function () {
    config()->set('filesystems.media_disk', 'r2');
    config()->set('filesystems.disks.r2.bucket', 'test-bucket');
    Storage::fake('r2');

    $official = GovtOfficial::create([
        'slug' => 'r2-portrait-official',
        'full_name_ar' => 'مسؤول اختبار',
        'display_name_ar' => 'مسؤول اختبار',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'publish_status' => 'draft',
        'version' => 1,
    ]);

    $mock = Mockery::mock(SafeRemoteImageFetcher::class);
    $mock->shouldReceive('fetch')
        ->once()
        ->with('https://example.org/official.png')
        ->andReturn(samplePngBytes(24, 24));
    app()->instance(SafeRemoteImageFetcher::class, $mock);

    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_EDIT]), [PermissionCatalogue::GOVTCVS_EDIT]);

    $response = callTool(UploadGovtOfficialPortraitTool::class, [
        'id' => $official->id,
        'image_url' => 'https://example.org/official.png',
    ]);

    $payload = toolPayload($response);
    expect($payload['uploaded'])->toBeTrue()
        ->and($payload['portrait_url'])->toContain('govtcvs/portraits/r2-portrait-official-')
        ->and($payload['portrait_url'])->toEndWith('.webp');

    $storedFiles = Storage::disk('r2')->files('govtcvs/portraits');
    expect($storedFiles)->toHaveCount(1);
});

it('uploads a base64 photo for a promise speaker while preserving existing speaker fields', function () {
    $speaker = PromiseSpeaker::create([
        'name' => 'وزير تجريبي',
        'title' => 'وزير الطاقة',
        'x_handle' => 'test_minister',
        'status' => 'approved',
    ]);

    agentToken(capabilityUser([PermissionCatalogue::PROMISES_SPEAKERS]), [PermissionCatalogue::PROMISES_SPEAKERS]);

    $b64 = base64_encode(samplePngBytes());
    $response = callTool(UploadPromiseSpeakerPhotoTool::class, [
        'speaker_id' => $speaker->id,
        'image_base64' => $b64,
    ]);

    $payload = toolPayload($response);
    expect($payload['uploaded'])->toBeTrue()
        ->and($payload['image_url'])->toStartWith('/storage/images/promises/speakers/')
        ->and($payload['image_url'])->toEndWith('.webp');

    $relPath = ltrim(str_replace('/storage/', '', $payload['image_url']), '/');
    Storage::disk('public')->assertExists($relPath);

    $speaker->refresh();
    expect($speaker->image_url)->toBe($payload['image_url'])
        ->and($speaker->name)->toBe('وزير تجريبي')
        ->and($speaker->title)->toBe('وزير الطاقة')
        ->and($speaker->x_handle)->toBe('test_minister');

    $audit = McpToolCall::latest('id')->first();
    expect($audit)->not->toBeNull()
        ->and($audit->tool)->toBe('upload-promise-speaker-photo')
        ->and($audit->arguments['image_base64'])->toBe(sprintf('[base64 omitted: %d chars]', strlen($b64)));
});

it('uploads a promise speaker photo from a remote HTTPS URL', function () {
    $speaker = PromiseSpeaker::create([
        'name' => 'متحدث عن بعد',
        'title' => 'محافظ',
        'status' => 'approved',
    ]);

    $mock = Mockery::mock(SafeRemoteImageFetcher::class);
    $mock->shouldReceive('fetch')
        ->once()
        ->with('https://example.org/speaker.png')
        ->andReturn(samplePngBytes(20, 20));
    app()->instance(SafeRemoteImageFetcher::class, $mock);

    agentToken(capabilityUser([PermissionCatalogue::PROMISES_SPEAKERS]), [PermissionCatalogue::PROMISES_SPEAKERS]);

    $response = callTool(UploadPromiseSpeakerPhotoTool::class, [
        'speaker_id' => $speaker->id,
        'image_url' => 'https://example.org/speaker.png',
    ]);

    $payload = toolPayload($response);
    expect($payload['uploaded'])->toBeTrue()
        ->and($payload['image_url'])->toEndWith('.webp');
});

it('rejects invalid payloads and enforces capabilities on MCP image upload tools', function () {
    $official = GovtOfficial::create([
        'slug' => 'validation-official',
        'full_name_ar' => 'مسؤول التحقق',
        'display_name_ar' => 'مسؤول التحقق',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'publish_status' => 'draft',
        'version' => 1,
    ]);

    $speaker = PromiseSpeaker::create([
        'name' => 'متحدث التحقق',
        'status' => 'approved',
    ]);

    // Missing capability is denied.
    agentToken(capabilityUser([]), []);
    expect(callTool(UploadGovtOfficialPortraitTool::class, [
        'id' => $official->id,
        'image_base64' => base64_encode(samplePngBytes()),
    ])->isError())->toBeTrue();

    expect(callTool(UploadPromiseSpeakerPhotoTool::class, [
        'speaker_id' => $speaker->id,
        'image_base64' => base64_encode(samplePngBytes()),
    ])->isError())->toBeTrue();

    // With capability: invalid base64, non-image bytes, both fields, and non-HTTPS URL all fail.
    agentToken(
        capabilityUser([PermissionCatalogue::GOVTCVS_EDIT, PermissionCatalogue::PROMISES_SPEAKERS]),
        [PermissionCatalogue::GOVTCVS_EDIT, PermissionCatalogue::PROMISES_SPEAKERS],
    );

    expect(callTool(UploadGovtOfficialPortraitTool::class, [
        'id' => $official->id,
        'image_base64' => 'not-valid-base64!!!',
    ])->isError())->toBeTrue();

    expect(callTool(UploadGovtOfficialPortraitTool::class, [
        'id' => $official->id,
        'image_base64' => base64_encode('plain text, not an image'),
    ])->isError())->toBeTrue();

    expect(callTool(UploadGovtOfficialPortraitTool::class, [
        'id' => $official->id,
        'image_base64' => base64_encode(samplePngBytes()),
        'image_url' => 'https://example.org/a.png',
    ])->isError())->toBeTrue();

    expect(callTool(UploadPromiseSpeakerPhotoTool::class, [
        'speaker_id' => $speaker->id,
        'image_url' => 'http://insecure.example.org/a.png',
    ])->isError())->toBeTrue();

    expect(callTool(UploadPromiseSpeakerPhotoTool::class, [
        'speaker_id' => $speaker->id,
    ])->isError())->toBeTrue();
});

it('rejects tiny base64 images whose dimensions exceed the safety bounds before decoding', function () {
    $official = GovtOfficial::create([
        'slug' => 'bomb-official',
        'full_name_ar' => 'مسؤول أبعاد',
        'display_name_ar' => 'مسؤول أبعاد',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'publish_status' => 'draft',
        'version' => 1,
    ]);

    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_EDIT]), [PermissionCatalogue::GOVTCVS_EDIT]);

    // Minimal PNG signature + 9000x9000 IHDR chunk (33 bytes total) — must fail before GD decode.
    $ihdrData = pack('NNCCCCC', 9000, 9000, 8, 2, 0, 0, 0);
    $fakeGiantPng = "\x89PNG\r\n\x1a\n".pack('N', 13).'IHDR'.$ihdrData.pack('N', crc32('IHDR'.$ihdrData));

    $response = callTool(UploadGovtOfficialPortraitTool::class, [
        'id' => $official->id,
        'image_base64' => base64_encode($fakeGiantPng),
    ]);

    expect($response->isError())->toBeTrue();
    expect($official->fresh()->portrait_url)->toBeNull();
});

it('leaves the existing saved photo unchanged when storage put returns false', function () {
    $speaker = PromiseSpeaker::create([
        'name' => 'متحدث مخزن',
        'image_url' => 'https://cdn.example.org/existing.webp',
        'status' => 'approved',
    ]);

    $failingDisk = Mockery::mock(Filesystem::class);
    $failingDisk->shouldReceive('put')->once()->andReturn(false);
    Storage::shouldReceive('disk')->with('public')->andReturn($failingDisk);

    agentToken(capabilityUser([PermissionCatalogue::PROMISES_SPEAKERS]), [PermissionCatalogue::PROMISES_SPEAKERS]);

    $response = callTool(UploadPromiseSpeakerPhotoTool::class, [
        'speaker_id' => $speaker->id,
        'image_base64' => base64_encode(samplePngBytes()),
    ]);

    expect($response->isError())->toBeTrue();
    expect($speaker->fresh()->image_url)->toBe('https://cdn.example.org/existing.webp');
});

it('advances official version from the fresh locked row if edited during remote image download', function () {
    $official = GovtOfficial::create([
        'slug' => 'concurrent-official',
        'full_name_ar' => 'مسؤول متزامن',
        'display_name_ar' => 'مسؤول متزامن',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'publish_status' => 'draft',
        'version' => 1,
    ]);

    $mock = Mockery::mock(SafeRemoteImageFetcher::class);
    $mock->shouldReceive('fetch')
        ->once()
        ->with('https://example.org/concurrent.png')
        ->andReturnUsing(function () use ($official) {
            // Simulate concurrent edits bumping version 1 -> 3 while the image downloads.
            GovtOfficial::whereKey($official->id)->update(['version' => 3]);

            return samplePngBytes(24, 24);
        });
    app()->instance(SafeRemoteImageFetcher::class, $mock);

    agentToken(capabilityUser([PermissionCatalogue::GOVTCVS_EDIT]), [PermissionCatalogue::GOVTCVS_EDIT]);

    $payload = toolPayload(callTool(UploadGovtOfficialPortraitTool::class, [
        'id' => $official->id,
        'image_url' => 'https://example.org/concurrent.png',
    ]));

    expect($payload['uploaded'])->toBeTrue()
        ->and($official->fresh()->version)->toBe(4);
});
