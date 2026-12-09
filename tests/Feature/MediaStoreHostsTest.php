<?php

use App\Support\Facts;
use App\Support\MediaStore;

/*
|--------------------------------------------------------------------------
| MediaStore::hosts() names every host that serves the media store
|--------------------------------------------------------------------------
|
| Share cards and the poll tools use the list to tell an own URL from a
| foreign one. The public base can move (R2_URL on the server, public_base
| in media.json), and a stored row keeps the URL it was written with, so a
| host stays in the list for as long as a row can point at it.
|
*/

test('the hosts are those of R2_URL, of media.json and of every base in filesystems.media_bases', function () {
    config([
        'filesystems.disks.r2.url' => 'https://Media.Example.test/',
        'filesystems.media_bases' => ['https://old.example.test', 'https://older.example.test/path'],
    ]);

    expect(MediaStore::hosts())->toEqualCanonicalizing([
        'media.example.test',
        parse_url(Facts::media()['public_base'], PHP_URL_HOST),
        'old.example.test',
        'older.example.test',
    ]);
});

test('a blank R2_URL, a repeated host and a value that is not a URL add nothing', function () {
    config([
        'filesystems.disks.r2.url' => null,
        'filesystems.media_bases' => [Facts::media()['public_base'], 'not a url', ''],
    ]);

    expect(MediaStore::hosts())->toBe([parse_url(Facts::media()['public_base'], PHP_URL_HOST)]);
});

test('the committed list holds the r2.dev base that stored rows use, and the base that media.json ships', function () {
    // A release that moves public_base must add the new base here too. If it
    // does not, a later move makes the rows of that time foreign again.
    expect(config('filesystems.media_bases'))
        ->toContain('https://pub-1d51b625c56e4fd085c58a79672e1b15.r2.dev')
        ->toContain(Facts::media()['public_base']);
});

test('each base in the committed list is an https URL that gives a host', function () {
    foreach (config('filesystems.media_bases') as $base) {
        expect(parse_url($base, PHP_URL_SCHEME))->toBe('https')
            ->and(MediaStore::hosts())->toContain(strtolower((string) parse_url($base, PHP_URL_HOST)));
    }
});
