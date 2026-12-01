<?php

use App\Models\GuessWhoCharacter;
use Illuminate\Support\Facades\Storage;

/*
| GuessWhoCharacter::deleteStoredImage() removes the image of a deleted or
| replaced character. A row can hold an absolute URL, and it keeps the host it
| was written with, so every host of the media store counts as ours.
*/

beforeEach(function () {
    Storage::fake('r2')->put('guesswho/characters/a.webp', 'image');
    config([
        'filesystems.media_disk' => 'r2',
        'filesystems.disks.r2.bucket' => 'test-bucket',
        'filesystems.disks.r2.url' => 'https://new-media.example.test',
        'filesystems.media_bases' => ['https://old-media.example.test'],
    ]);
});

test('an image is deleted by its key, and by its URL on any host of the media store', function (string $path) {
    GuessWhoCharacter::deleteStoredImage($path);

    Storage::disk('r2')->assertMissing('guesswho/characters/a.webp');
})->with([
    'the key' => 'guesswho/characters/a.webp',
    'a URL on the host of R2_URL' => 'https://new-media.example.test/guesswho/characters/a.webp',
    'a URL on an earlier host, with a cache-busting query' => 'https://old-media.example.test/guesswho/characters/a.webp?v=3',
]);

test('a URL on another host, or outside guesswho/, deletes nothing', function (string $path) {
    Storage::disk('r2')->put('avatars/7/a.webp', 'image');

    GuessWhoCharacter::deleteStoredImage($path);

    Storage::disk('r2')->assertExists(['guesswho/characters/a.webp', 'avatars/7/a.webp']);
})->with([
    'a foreign host' => 'https://attacker.example.net/guesswho/characters/a.webp',
    'a host that ends with an own host' => 'https://attacker-new-media.example.test/guesswho/characters/a.webp',
    'another folder of the store' => 'https://new-media.example.test/avatars/7/a.webp',
]);
