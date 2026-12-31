<?php

use App\Models\GuessWhoCategory;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| An uploaded image is stored under the extension of its content
|--------------------------------------------------------------------------
|
| The media store sets the Content-Type of an object from its key. The
| validation rules check the content of an upload, not its client file name,
| so a real image named `portrait.html` passes them. Stored under that name,
| it would be served as a page from the media host. Each upload is checked on
| both disks: production stores on R2, a local install on the public disk.
|
*/

beforeEach(function () {
    Storage::fake('public');
    Storage::fake('r2');
    config(['filesystems.disks.r2.bucket' => 'test-bucket']);
    $this->png = tempnam(sys_get_temp_dir(), 'upload-ext-');
    imagepng(imagecreatetruecolor(64, 64), $this->png);
});

afterEach(fn () => @unlink($this->png));

it('stores a Compass portrait as .png when a PNG is named portrait.html', function (string $disk, string $folder) {
    config(['filesystems.media_disk' => $disk]);

    $upload = $this->actingAs(capabilityUser(['compass.figures']))
        ->post('/api/v1/admin/compass/figures/upload-image', [
            'image' => new UploadedFile($this->png, 'portrait.html', null, null, true),
        ], ['Accept' => 'application/json'])
        ->assertOk();

    expect($upload->json('data.path'))->toStartWith($folder)->toEndWith('.png');
    Storage::disk($disk)->assertExists($upload->json('data.path'));
})->with([
    'on R2' => ['r2', 'compass/figures/'],
    'on the public disk' => ['public', 'images/compass/figures/'],
]);

it('stores a Guess Who image as .png when a PNG is named face.html', function (string $disk) {
    config(['filesystems.media_disk' => $disk]);
    $category = GuessWhoCategory::create(['name_ar' => 'فنانون', 'name_en' => 'Artists', 'slug' => 'artists', 'is_active' => true]);

    $created = $this->actingAs(capabilityUser(['guesswho.manage']))
        ->post('/api/v1/admin/guesswho/characters', [
            'category_id' => $category->id, 'name_ar' => 'شخصية', 'name_en' => 'Someone', 'is_active' => '1',
            'image_file' => new UploadedFile($this->png, 'face.html', null, null, true),
        ], ['Accept' => 'application/json'])
        ->assertCreated();

    expect($created->json('data.image_path'))->toStartWith('guesswho/characters/')->toEndWith('.png');
    Storage::disk($disk)->assertExists($created->json('data.image_path'));
})->with(['on R2' => 'r2', 'on the public disk' => 'public']);
