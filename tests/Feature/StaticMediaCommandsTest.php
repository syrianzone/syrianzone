<?php

use App\Console\Commands\UploadStaticMedia;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use League\Flysystem\FileAttributes;
use Mockery\MockInterface;

/**
 * `media:upload-static` copies the static media under `public/` to R2 at
 * `static/{module}/...` and lists it in `static/manifest.json`. `media:pull`
 * downloads from that list into `public/media-local/` without credentials.
 */
const STATIC_MEDIA_HOST = 'https://media.test';

beforeEach(function () {
    // A scratch public/, so no test reads or writes the real one.
    $this->publicDir = sys_get_temp_dir().'/static-media-test-'.getmypid();
    File::ensureDirectoryExists($this->publicDir);
    $this->app->usePublicPath($this->publicDir);
    config(['filesystems.disks.r2.bucket' => 'test-bucket', 'filesystems.disks.r2.key' => 'test-key', 'filesystems.disks.r2.url' => STATIC_MEDIA_HOST]);
});

afterEach(fn () => File::deleteDirectory($this->publicDir));

function staticMediaFile(string $path, string $bytes): void
{
    File::ensureDirectoryExists(dirname(public_path($path)));
    File::put(public_path($path), $bytes);
}

/**
 * An R2 disk whose listing holds the given objects. Unlike the fake disk it
 * gives an ETag, as R2 does, and it fails the test on a `put` nobody expects.
 *
 * @param  array<string, string>  $objects  key => bytes
 */
function staticMediaDisk(array $objects = []): MockInterface
{
    $disk = Mockery::mock(FilesystemAdapter::class);
    $disk->shouldReceive('listContents')->with('static', true)->andReturn(array_map(
        fn (string $key, string $bytes) => new FileAttributes($key, strlen($bytes), extraMetadata: ['ETag' => '"'.md5($bytes).'"']),
        array_keys($objects),
        $objects,
    ));
    Storage::set('r2', $disk);

    return $disk;
}

/**
 * The media host as `media:pull` sees it: the files, and a manifest that
 * lists them (or the given one).
 *
 * @param  array<string, string>  $files  key => bytes
 * @param  array<string, mixed>|null  $manifest
 */
function fakeStaticMediaHost(array $files, ?array $manifest = null): void
{
    $routes = [STATIC_MEDIA_HOST.'/'.UploadStaticMedia::MANIFEST => Http::response($manifest ?? array_map('strlen', $files))];
    foreach ($files as $key => $bytes) {
        $routes[STATIC_MEDIA_HOST.'/'.$key] = Http::response($bytes);
    }
    Http::fake($routes + ['*' => Http::response('', 404)]);
}

// ***** media:upload-static *****

test('each media file is stored at static/{module}/{path}, and code and data files stay behind', function () {
    Storage::fake('r2');
    staticMediaFile('images/ramadan/day-1.webp', 'one');
    staticMediaFile('images/ramadan/thumbs/day-1.webp', 'thumb');
    staticMediaFile('syid-assets/script.JS', 'code');
    staticMediaFile('images/compass/figures/credits.json', '[]');

    $this->artisan('media:upload-static')->assertSuccessful();

    expect(Storage::disk('r2')->allFiles())->toBe([
        'static/manifest.json',
        'static/ramadan/day-1.webp',
        'static/ramadan/thumbs/day-1.webp',
    ]);
});

test('a file whose name media:pull refuses is not uploaded and fails the run', function () {
    Storage::fake('r2');
    staticMediaFile('images/ramadan/guide.php.webp', 'one');

    $this->artisan('media:upload-static')
        ->expectsOutputToContain('public/images/ramadan/guide.php.webp has a name that media:pull refuses')
        ->assertFailed();

    expect(Storage::disk('r2')->allFiles())->toBe(['static/manifest.json']);
});

test('the manifest maps every key under static/ to its size, in key order, also for files this checkout no longer has', function () {
    Storage::fake('r2')->put('static/shawarma/left-git.webp', '12345');
    staticMediaFile('images/ramadan/day-1.webp', 'one');

    $this->artisan('media:upload-static')->assertSuccessful();

    expect(json_decode(Storage::disk('r2')->get(UploadStaticMedia::MANIFEST), true))->toBe([
        'static/ramadan/day-1.webp' => 3,
        'static/shawarma/left-git.webp' => 5,
    ]);
});

test('a second run uploads nothing and does not list the manifest in itself', function () {
    Storage::fake('r2');
    staticMediaFile('images/ramadan/day-1.webp', 'one');
    $this->artisan('media:upload-static')->assertSuccessful();

    $this->artisan('media:upload-static')
        ->expectsOutputToContain('Uploaded 0 files. static/ now holds 1 files.')
        ->assertSuccessful();

    expect(json_decode(Storage::disk('r2')->get(UploadStaticMedia::MANIFEST), true))->toBe(['static/ramadan/day-1.webp' => 3]);
});

test('a file whose size differs from its R2 copy fails the run and is not overwritten', function (string $flag) {
    Storage::fake('r2')->put('static/ramadan/day-1.webp', 'old');
    staticMediaFile('images/ramadan/day-1.webp', 'edited');

    $this->artisan('media:upload-static'.$flag)
        ->expectsOutputToContain('static/ramadan/day-1.webp differs from the copy on R2')
        ->assertFailed();

    expect(Storage::disk('r2')->get('static/ramadan/day-1.webp'))->toBe('old');
})->with(['', ' --dry-run']);

test('a file edited without a change of size fails the run, by the MD5 that R2 lists', function () {
    $disk = staticMediaDisk(['static/ramadan/day-1.webp' => 'old']);
    $disk->shouldReceive('put')->once()->with(UploadStaticMedia::MANIFEST, Mockery::any(), Mockery::any())->andReturn(true);
    staticMediaFile('images/ramadan/day-1.webp', 'new');

    $this->artisan('media:upload-static')
        ->expectsOutputToContain('static/ramadan/day-1.webp differs from the copy on R2')
        ->assertFailed();
});

test('a file that is the same as its R2 copy is not uploaded again', function () {
    $disk = staticMediaDisk(['static/ramadan/day-1.webp' => 'one']);
    $disk->shouldReceive('put')->once()->with(UploadStaticMedia::MANIFEST, Mockery::any(), Mockery::any())->andReturn(true);
    staticMediaFile('images/ramadan/day-1.webp', 'one');

    $this->artisan('media:upload-static')->assertSuccessful();
});

test('an ETag that is not an MD5 is ignored, and the size decides', function () {
    $disk = Mockery::mock(FilesystemAdapter::class);
    $disk->shouldReceive('listContents')->andReturn([
        new FileAttributes('static/ramadan/day-1.webp', 3, extraMetadata: ['ETag' => '"0123456789abcdef0123456789abcdef-2"']),
    ]);
    $disk->shouldReceive('put')->once()->with(UploadStaticMedia::MANIFEST, Mockery::any(), Mockery::any())->andReturn(true);
    Storage::set('r2', $disk);
    staticMediaFile('images/ramadan/day-1.webp', 'one');

    $this->artisan('media:upload-static')->assertSuccessful();
});

test('media is stored immutable and the manifest is stored no-cache', function () {
    $disk = staticMediaDisk();
    $disk->shouldReceive('put')->once()
        ->with('static/ramadan/day-1.webp', Mockery::any(), ['visibility' => 'public', 'CacheControl' => 'public, max-age=31536000, immutable'])
        ->andReturn(true);
    $disk->shouldReceive('put')->once()
        ->with(UploadStaticMedia::MANIFEST, Mockery::any(), ['visibility' => 'public', 'CacheControl' => 'no-cache', 'ContentType' => 'application/json'])
        ->andReturn(true);
    staticMediaFile('images/ramadan/day-1.webp', 'one');

    $this->artisan('media:upload-static')->assertSuccessful();
});

test('a rejected upload fails the run and stays out of the manifest', function () {
    $manifest = null;
    $disk = staticMediaDisk();
    $disk->shouldReceive('put')->with('static/ramadan/day-1.webp', Mockery::any(), Mockery::any())->andReturn(false);
    $disk->shouldReceive('put')->with(UploadStaticMedia::MANIFEST, Mockery::capture($manifest), Mockery::any())->andReturn(true);
    staticMediaFile('images/ramadan/day-1.webp', 'one');

    $this->artisan('media:upload-static')
        ->expectsOutputToContain('Could not upload static/ramadan/day-1.webp')
        ->assertFailed();

    expect($manifest)->toBe("{}\n");
});

test('a rejected manifest write fails the run', function () {
    $disk = staticMediaDisk();
    $disk->shouldReceive('put')->with(UploadStaticMedia::MANIFEST, Mockery::any(), Mockery::any())->andReturn(false);

    $this->artisan('media:upload-static')
        ->expectsOutputToContain('Could not write static/manifest.json')
        ->assertFailed();
});

test('a run that starts while another run holds the lock fails and uploads nothing', function () {
    Storage::fake('r2');
    staticMediaFile('images/ramadan/day-1.webp', 'one');
    Cache::lock('media:upload-static', 600)->get();

    $this->artisan('media:upload-static')
        ->expectsOutputToContain('Another media:upload-static run is in progress')
        ->assertFailed();

    expect(Storage::disk('r2')->allFiles())->toBe([]);
});

test('--dry-run does not need the lock', function () {
    Storage::fake('r2');
    staticMediaFile('images/ramadan/day-1.webp', 'one');
    Cache::lock('media:upload-static', 600)->get();

    $this->artisan('media:upload-static --dry-run')->assertSuccessful();
});

test('--dry-run lists the files, uploads nothing and writes no manifest', function () {
    Storage::fake('r2');
    staticMediaFile('images/ramadan/day-1.webp', 'one');

    $this->artisan('media:upload-static --dry-run')
        ->expectsOutputToContain('static/ramadan/day-1.webp')
        ->assertSuccessful();

    expect(Storage::disk('r2')->allFiles())->toBe([]);
});

test('--module uploads that module only', function () {
    Storage::fake('r2');
    staticMediaFile('images/ramadan/day-1.webp', 'one');
    staticMediaFile('assets/justice/tree/a.webp', 'two');

    $this->artisan('media:upload-static --module=justice')->assertSuccessful();

    Storage::disk('r2')->assertExists('static/justice/tree/a.webp');
    Storage::disk('r2')->assertMissing('static/ramadan/day-1.webp');
});

test('an unknown --module fails and names the known modules', function () {
    Storage::fake('r2');

    $this->artisan('media:upload-static --module=nope')
        ->expectsOutputToContain('Known modules: syid, justice, ramadan')
        ->assertFailed();
});

test('the upload fails when R2 is not configured', function (string $blank) {
    config(["filesystems.disks.r2.{$blank}" => null]);

    $this->artisan('media:upload-static')
        ->expectsOutputToContain('is not configured')
        ->assertFailed();
})->with(['bucket', 'key']);

test('--dry-run needs no R2 credentials', function () {
    config(['filesystems.disks.r2.key' => null]);
    staticMediaFile('images/ramadan/day-1.webp', 'one');

    $this->artisan('media:upload-static --dry-run')
        ->expectsOutputToContain('Dry run: 1 files to upload.')
        ->assertSuccessful();
});

test('the upload runs after each deploy, from post-boot', function () {
    expect(file_get_contents(base_path('docker/s6/post-boot-run')))->toContain('php artisan media:upload-static ||');
});

// ***** media:pull *****

test('media:pull downloads every file in the manifest into public/media-local', function () {
    fakeStaticMediaHost(['static/ramadan/day-1.webp' => 'one', 'static/justice/tree/a.webp' => 'three']);

    $this->artisan('media:pull')->assertSuccessful();

    expect(File::get(public_path('media-local/static/ramadan/day-1.webp')))->toBe('one')
        ->and(File::get(public_path('media-local/static/justice/tree/a.webp')))->toBe('three');
});

test('a key with URL characters is requested percent-encoded and saved under its own name', function () {
    Http::fake([
        STATIC_MEDIA_HOST.'/'.UploadStaticMedia::MANIFEST => Http::response(['static/ramadan/day #1?.webp' => 3]),
        STATIC_MEDIA_HOST.'/static/ramadan/day%20%231%3F.webp' => Http::response('one'),
        '*' => Http::response('', 404),
    ]);

    $this->artisan('media:pull')->assertSuccessful();

    expect(File::get(public_path('media-local/static/ramadan/day #1?.webp')))->toBe('one');
});

test('a file that is already complete is not downloaded again', function () {
    fakeStaticMediaHost(['static/ramadan/day-1.webp' => 'one']);
    staticMediaFile('media-local/static/ramadan/day-1.webp', 'one');

    $this->artisan('media:pull')->assertSuccessful();

    Http::assertSentCount(1);
});

test('--module pulls that module only', function () {
    fakeStaticMediaHost(['static/ramadan/day-1.webp' => 'one', 'static/justice/tree/a.webp' => 'three']);

    $this->artisan('media:pull --module=ramadan')->assertSuccessful();

    expect(File::exists(public_path('media-local/static/ramadan/day-1.webp')))->toBeTrue()
        ->and(File::exists(public_path('media-local/static/justice')))->toBeFalse();
});

test('the pull fails when the media host has no manifest', function () {
    Http::fake(['*' => Http::response('', 404)]);

    $this->artisan('media:pull')
        ->expectsOutputToContain('Could not read '.STATIC_MEDIA_HOST.'/static/manifest.json (404)')
        ->assertFailed();
});

test('a manifest entry that is not a media file below static/ is refused, and nothing is fetched or written', function (string $key, mixed $size) {
    fakeStaticMediaHost([], [$key => $size]);

    $this->artisan('media:pull')
        ->expectsOutputToContain('Refused the manifest key')
        ->assertFailed();

    expect(File::allFiles($this->publicDir, true))->toBe([]);
    Http::assertSentCount(1);
})->with([
    'a path that climbs out' => ['static/../../escaped.webp', 3],
    'a key outside static/' => ['uploads/static/a.webp', 3],
    'a backslash in a name' => ['static/ramadan\\a.webp', 3],
    'a folder' => ['static/ramadan/', 3],
    'a dot file' => ['static/ramadan/.htaccess', 3],
    'a script for the dev server' => ['static/ramadan/shell.PHP', 3],
    'a script name as a folder' => ['static/shell.php/a.webp', 3],
    'a line break after the name' => ["static/ramadan/a.webp\n", 3],
    'a control character in a name' => ["static/ramadan/a\tb.webp", 3],
    'a size that is not a number' => ['static/ramadan/day-1.webp', ['3']],
]);

test('a download shorter than the manifest size fails the run and writes no file', function () {
    fakeStaticMediaHost(['static/ramadan/day-1.webp' => 'cut'], ['static/ramadan/day-1.webp' => 9000]);

    $this->artisan('media:pull')
        ->expectsOutputToContain('3 of 9000 bytes')
        ->assertFailed();

    expect(File::exists(public_path('media-local/static/ramadan/day-1.webp')))->toBeFalse();
});
