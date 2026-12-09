<?php

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

test('a closed media gate leaves health up and rejects an upload before it changes files or the account', function () {
    $gate = sys_get_temp_dir().'/media-writer-'.bin2hex(random_bytes(8));
    mkdir($gate, 0700);
    touch($gate.'/writers.lock');
    touch($gate.'/closed');
    config(['filesystems.media_writer_gate' => $gate]);
    $disk = Storage::fake('public');
    $user = User::factory()->create(['avatar_url' => null]);

    try {
        $this->get('/healthcheck')->assertOk();
        $this->actingAs($user)->postJson('/api/v1/account/avatar', [
            'avatar' => UploadedFile::fake()->image('avatar.png', 300, 300),
        ])->assertStatus(503)->assertHeader('Retry-After', '5');

        expect($disk->allFiles())->toBeEmpty()
            ->and($user->fresh()->avatar_url)->toBeNull();

        unlink($gate.'/closed');
        $this->postJson('/api/v1/account/avatar', [
            'avatar' => UploadedFile::fake()->image('avatar.png', 300, 300),
        ])->assertOk();

        expect($disk->allFiles())->toHaveCount(1)
            ->and($user->fresh()->avatar_url)->toStartWith('/storage/avatars/');
    } finally {
        if (file_exists($gate.'/closed')) {
            unlink($gate.'/closed');
        }
        unlink($gate.'/writers.lock');
        rmdir($gate);
    }
});
