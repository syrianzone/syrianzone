<?php

use App\Support\GameApps;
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

/** What the page itself names: its manifest, and the icon an iPhone takes. */
function installLinks(string $html): array
{
    preg_match('/rel="manifest" href="([^"]+)"/', $html, $manifest);
    preg_match('/rel="apple-touch-icon" href="([^"]+)"/', $html, $apple);

    return [$manifest[1], $apple[1]];
}

/** @return array<string, array<string, mixed>> The manifest of the site and of each game, by the page that installs it. */
function everyManifest(): array
{
    $games = array_column(GameApps::all(), null, 'path');

    return ['/' => webAppManifest(), ...array_map(GameApps::manifest(...), $games)];
}

test('every manifest icon exists in the size it declares', function () {
    foreach (collect(everyManifest())->pluck('icons')->flatten(1) as $icon) {
        [$width, $height] = getimagesize(public_path(ltrim($icon['src'], '/')));

        expect("{$width}x{$height}")->toBe($icon['sizes'], $icon['src']);
    }
});

test('every manifest has the icon sizes browsers need to install the app', function () {
    foreach (everyManifest() as $manifest) {
        $icons = collect($manifest['icons'])->map(fn (array $icon) => ($icon['purpose'] ?? 'any').' '.$icon['sizes']);

        expect($icons)->toContain('any 192x192', 'any 512x512', 'maskable 192x192', 'maskable 512x512');
    }
});

test('home screen icons have no transparent corners', function () {
    foreach (everyManifest() as $page => $manifest) {
        $paths = collect($manifest['icons'])
            ->where('purpose', 'maskable')
            ->pluck('src')
            ->push(installLinks($this->get($page)->assertOk()->getContent())[1]);

        foreach ($paths as $path) {
            expect(isOpaquePng(public_path(ltrim($path, '/'))))->toBeTrue("{$path} has transparent corners.");
        }
    }
});

test('a game page installs the game, and any other page installs the site', function () {
    expect(installLinks($this->get('/games')->getContent())[0])->toBe('/manifest.json');

    foreach (GameApps::all() as $app) {
        [$manifest, $icon] = installLinks($this->get($app['path'])->getContent());

        expect($manifest)->toBe("{$app['path']}/manifest.json")
            ->and($icon)->toStartWith($app['art']);
        $this->get($manifest)->assertOk()
            ->assertHeader('Content-Type', 'application/manifest+json')
            ->assertJson([
                'name' => $app['title'],
                'start_url' => $app['path'],
                // Another scope would take links that are not this game's.
                'scope' => $app['path'],
            ]);
    }

    $this->get('/games/jisr/manifest.json')->assertNotFound();
});

test('a page under a game belongs to it, and a game with a longer name does not', function () {
    expect(GameApps::at('games/tarneeb/play/abcdefgh')['path'])->toBe('/games/tarneeb')
        ->and(GameApps::at('/games/tarneebs'))->toBeNull()
        ->and(GameApps::at('/'))->toBeNull();
});

test('the start page and every shortcut are registered pages', function () {
    $manifest = webAppManifest();
    $uris = collect(Route::getRoutes()->getRoutesByMethod()['GET'])->map->uri()->all();

    foreach ([$manifest['start_url'], ...array_column($manifest['shortcuts'], 'url')] as $url) {
        expect($uris)->toContain($url === '/' ? '/' : ltrim($url, '/'));
    }
});

test('the install dialog on Android can show the description and every screenshot', function () {
    foreach (everyManifest() as $manifest) {
        // Chrome cuts the text at 300 characters and shows 5 screenshots, all of one shape, no taller than 2.3 times the width.
        expect(mb_strlen($manifest['description']))->toBeBetween(1, 300);
        expect(count($manifest['screenshots']))->toBeBetween(1, 5);
        foreach ($manifest['screenshots'] as $screenshot) {
            [$width, $height] = $size = getimagesize(public_path(ltrim($screenshot['src'], '/')));

            expect("{$width}x{$height}")->toBe($screenshot['sizes'], $screenshot['src']);
            expect($size['mime'])->toBe($screenshot['type']);
            expect($height / $width)->toBeLessThanOrEqual(2.3);
        }
        expect(array_unique(array_column($manifest['screenshots'], 'sizes')))->toHaveCount(1);
    }
});

test('a game manifest starts no session, so a shared cache can keep it', function () {
    expect($this->get('/games/2048/manifest.json')->assertOk()->headers->getCookies())->toBe([]);
});
