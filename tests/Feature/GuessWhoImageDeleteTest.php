<?php

use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use Illuminate\Support\Facades\Storage;

/*
| GuessWhoCharacter::deleteStoredImage() removes the image of a deleted or
| replaced character. A row can hold an absolute URL, and it keeps the host it
| was written with, so every host of the media store counts as ours. Two rows
| can therefore name one file in two forms (its key, or a URL on any of the
| hosts), and the file must stay while a row names it in any form.
*/

/** A character whose image_path is the given string. */
function guessWhoCharacterWith(string $imagePath): GuessWhoCharacter
{
    $category = GuessWhoCategory::firstOrCreate(['slug' => 'artists'], ['name_ar' => 'فنانون', 'name_en' => 'Artists', 'is_active' => true]);

    return GuessWhoCharacter::create([
        'category_id' => $category->id, 'name_ar' => 'شخصية', 'name_en' => 'Someone', 'image_path' => $imagePath, 'is_active' => true,
    ]);
}

beforeEach(function () {
    Storage::fake('r2')->put('guesswho/characters/a.webp', 'image');
    Storage::fake('r2-legacy')->put('guesswho/characters/a.webp', 'image');
    config([
        'filesystems.media_disk' => 'r2',
        'filesystems.legacy_media_disk' => 'r2-legacy',
        'filesystems.disks.r2.bucket' => 'test-bucket',
        'filesystems.disks.r2.url' => 'https://new-media.example.test',
        'filesystems.media_bases' => ['https://old-media.example.test'],
    ]);
});

test('an image is deleted by its key, and by its URL on any host of the media store', function (string $path) {
    GuessWhoCharacter::deleteStoredImage($path);

    Storage::disk('r2')->assertMissing('guesswho/characters/a.webp');
    Storage::disk('r2-legacy')->assertMissing('guesswho/characters/a.webp');
})->with([
    'the key' => 'guesswho/characters/a.webp',
    'a URL on the host of R2_URL' => 'https://new-media.example.test/guesswho/characters/a.webp',
    'a URL on an earlier host, with a cache-busting query' => 'https://old-media.example.test/guesswho/characters/a.webp?v=3',
]);

test('a URL on another host, or outside guesswho/, deletes nothing', function (string $path) {
    Storage::disk('r2')->put('avatars/7/a.webp', 'image');

    GuessWhoCharacter::deleteStoredImage($path);

    Storage::disk('r2')->assertExists(['guesswho/characters/a.webp', 'avatars/7/a.webp']);
    Storage::disk('r2-legacy')->assertExists('guesswho/characters/a.webp');
})->with([
    'a foreign host' => 'https://attacker.example.net/guesswho/characters/a.webp',
    'a host that ends with an own host' => 'https://attacker-new-media.example.test/guesswho/characters/a.webp',
    'another folder of the store' => 'https://new-media.example.test/avatars/7/a.webp',
]);

test('deleting a character keeps an image that another character names, in the same or another form', function (string $deleted, string $kept) {
    $character = guessWhoCharacterWith($deleted);
    guessWhoCharacterWith($kept);

    $this->actingAs(capabilityUser('guesswho.manage'))
        ->deleteJson("/api/v1/admin/guesswho/characters/{$character->id}")
        ->assertOk();

    Storage::disk('r2')->assertExists('guesswho/characters/a.webp');
    Storage::disk('r2-legacy')->assertExists('guesswho/characters/a.webp');
})->with([
    'a URL on an earlier host, and the key' => ['https://old-media.example.test/guesswho/characters/a.webp', 'guesswho/characters/a.webp'],
    'the key, and a URL on the host of R2_URL' => ['guesswho/characters/a.webp', 'https://new-media.example.test/guesswho/characters/a.webp'],
    'URLs on two hosts of the store' => ['https://new-media.example.test/guesswho/characters/a.webp', 'https://old-media.example.test/guesswho/characters/a.webp'],
    'the same key' => ['guesswho/characters/a.webp', 'guesswho/characters/a.webp'],
]);

test('deleting the last character that names an image deletes the image', function (string $path) {
    $character = guessWhoCharacterWith($path);
    guessWhoCharacterWith('guesswho/characters/another.webp');

    $this->actingAs(capabilityUser('guesswho.manage'))
        ->deleteJson("/api/v1/admin/guesswho/characters/{$character->id}")
        ->assertOk();

    Storage::disk('r2')->assertMissing('guesswho/characters/a.webp');
    Storage::disk('r2-legacy')->assertMissing('guesswho/characters/a.webp');
})->with([
    'the key' => 'guesswho/characters/a.webp',
    'a URL on an earlier host' => 'https://old-media.example.test/guesswho/characters/a.webp',
]);

test('a file with the same key on the other disk is another file', function () {
    Storage::fake('public')->put('guesswho/characters/a.webp', 'image');
    $character = guessWhoCharacterWith('/storage/guesswho/characters/a.webp');
    guessWhoCharacterWith('guesswho/characters/a.webp');

    $this->actingAs(capabilityUser('guesswho.manage'))
        ->deleteJson("/api/v1/admin/guesswho/characters/{$character->id}")
        ->assertOk();

    Storage::disk('public')->assertMissing('guesswho/characters/a.webp');
    Storage::disk('r2')->assertExists('guesswho/characters/a.webp');
    Storage::disk('r2-legacy')->assertExists('guesswho/characters/a.webp');
});
