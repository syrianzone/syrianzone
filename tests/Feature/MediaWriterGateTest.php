<?php

use App\Models\User;
use Aws\CommandInterface;
use Aws\Exception\AwsException;
use Aws\MockHandler;
use Aws\Result;
use GuzzleHttp\Exception\RequestException;
use Illuminate\Console\Events\CommandStarting;
use Illuminate\Contracts\Console\Kernel as ConsoleKernel;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;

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

test('Artisan emits the full name for an abbreviated media command', function () {
    $kernel = app(ConsoleKernel::class)->rerouteSymfonyCommandEvents();
    $command = null;
    Event::listen(CommandStarting::class, function (CommandStarting $event) use (&$command) {
        $command = $event->command;
        throw new RuntimeException('Stop before executing the fixture command');
    });

    $status = $kernel->handle(new ArrayInput(['command' => 'accounts:purge']), new BufferedOutput);

    expect($status)->toBe(1)->and($command)->toBe('accounts:purge-deleted');
});

test('MediaWriterGate guards R2-writing mirror commands including ghars:mirror-images', function () {
    expect(App\Support\MediaWriterGate::guardsCommand('ghars:mirror-images'))->toBeTrue()
        ->and(App\Support\MediaWriterGate::guardsCommand('wildlife:mirror-images'))->toBeTrue()
        ->and(App\Support\MediaWriterGate::guardsCommand('media:upload-static'))->toBeTrue();
});

test('the guarded R2 disk persists an ambiguous mutation without retrying', function (string $retryMode) {
    $gate = sys_get_temp_dir().'/media-mutations-'.bin2hex(random_bytes(8));
    $journal = $gate.'/r2-mutations';
    mkdir($journal, 0700, recursive: true);
    $records = fn () => glob($journal.'/*.json');
    $handler = new MockHandler;
    $writeAttempts = 0;
    $handler->append(
        function () use ($records) {
            expect($records())->toBeEmpty();

            return new Result;
        },
        function () use ($records) {
            expect($records())->toHaveCount(1);
            $intent = json_decode(file_get_contents($records()[0]), true, flags: JSON_THROW_ON_ERROR);
            expect($intent['operation'])->toBe('PutObject')->and($intent['keys'])->toBe(['sample']);

            return new Result;
        },
        function (CommandInterface $command) use ($records) {
            expect($records())->toHaveCount(1);

            return new AwsException('Lost the delete response', $command);
        },
        function ($command, $request) use (&$writeAttempts) {
            $writeAttempts++;

            return new AwsException('Lost the PUT response', $command, previous: new RequestException('Socket timed out', $request));
        },
        function () use (&$writeAttempts) {
            $writeAttempts++;

            return new Result;
        },
    );
    config([
        'filesystems.media_writer_gate' => $gate,
        'filesystems.disks.r2' => [
            'driver' => 'guarded-media-s3',
            'region' => 'auto',
            'bucket' => 'fixture',
            'endpoint' => 'https://storage.example.invalid',
            'key' => 'fixture-key',
            'secret' => 'fixture-secret',
            'handler' => $handler,
            'retries' => ['mode' => $retryMode, 'max_attempts' => 3],
        ],
    ]);

    try {
        $disk = Storage::disk('r2');
        $disk->getClient()->listObjectsV2(['Bucket' => 'fixture']);
        expect($disk->put('sample', 'fixture data'))->toBeTrue()->and($records())->toBeEmpty();
        expect($disk->delete('sample'))->toBeFalse()->and($records())->toHaveCount(1);
        $intent = json_decode(file_get_contents($records()[0]), true, flags: JSON_THROW_ON_ERROR);
        expect($intent['operation'])->toBe('DeleteObject')->and($intent['keys'])->toBe(['sample']);
        unlink($records()[0]);

        expect($disk->put('pending-upload', 'fixture data'))->toBeFalse()
            ->and($writeAttempts)->toBe(1)
            ->and($records())->toHaveCount(1);
        $intent = json_decode(file_get_contents($records()[0]), true, flags: JSON_THROW_ON_ERROR);
        expect($intent['operation'])->toBe('PutObject')->and($intent['keys'])->toBe(['pending-upload']);
    } finally {
        foreach ($records() as $record) {
            unlink($record);
        }
        rmdir($journal);
        rmdir($gate);
    }
})->with(['legacy', 'standard', 'adaptive']);
