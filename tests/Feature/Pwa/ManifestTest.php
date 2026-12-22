<?php

use Illuminate\Support\Facades\Route;

/** @return array<string, mixed> */
function webAppManifest(): array
{
    return json_decode((string) file_get_contents(public_path('manifest.json')), true, flags: JSON_THROW_ON_ERROR);
}

/** Phones crop these icons to their own shape and paint any transparent pixel. */
function isOpaquePng(string $path): bool
{
    $image = imagecreatefrompng($path);
    imagepalettetotruecolor($image);
    $edge = imagesx($image) - 1;
    foreach ([[0, 0], [$edge, 0], [0, $edge], [$edge, $edge]] as [$x, $y]) {
        if ((imagecolorat($image, $x, $y) >> 24 & 0x7F) !== 0) {
            return false;
        }
    }

    return true;
}

test('every manifest icon exists in the size it declares', function () {
    foreach (webAppManifest()['icons'] as $icon) {
        [$width, $height] = getimagesize(public_path(ltrim($icon['src'], '/')));

        expect("{$width}x{$height}")->toBe($icon['sizes'], $icon['src']);
    }
});

test('the manifest has the icon sizes browsers need to install the site', function () {
    $icons = collect(webAppManifest()['icons'])->map(fn (array $icon) => ($icon['purpose'] ?? 'any').' '.$icon['sizes']);

    expect($icons)->toContain('any 192x192', 'any 512x512', 'maskable 192x192', 'maskable 512x512');
});

test('home screen icons have no transparent corners', function () {
    $paths = collect(webAppManifest()['icons'])
        ->where('purpose', 'maskable')
        ->pluck('src');

    preg_match('/rel="apple-touch-icon" href="([^"]+)"/', (string) file_get_contents(resource_path('views/app.blade.php')), $apple);
    $paths->push($apple[1]);

    foreach ($paths as $path) {
        expect(isOpaquePng(public_path(ltrim($path, '/'))))->toBeTrue("{$path} has transparent corners.");
    }
});

test('the start page and every shortcut are registered pages', function () {
    $manifest = webAppManifest();
    $uris = collect(Route::getRoutes()->getRoutesByMethod()['GET'])->map->uri()->all();

    foreach ([$manifest['start_url'], ...array_column($manifest['shortcuts'], 'url')] as $url) {
        expect($uris)->toContain($url === '/' ? '/' : ltrim($url, '/'));
    }
});
