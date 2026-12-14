<?php

use App\Support\Seo\Og\CardImages;
use App\Support\Seo\Og\NodeCardRenderer;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Process;

test('NodeCardRenderer uses the persistent worker endpoint without spawning a process when healthy', function () {
    config(['seo.cards.worker_url' => 'http://127.0.0.1:13715/render']);

    Http::fake([
        'http://127.0.0.1:13715/render' => Http::response("\x89PNG\r\n\x1a\nworker-bytes", 200, [
            'Content-Type' => 'image/png',
        ]),
    ]);
    Process::fake();

    $renderer = new NodeCardRenderer(app(CardImages::class));
    $drawn = $renderer->render(['kind' => 'promise', 'title' => 'وعد تجريبي'], 'png');

    expect($drawn->bytes)->toBe("\x89PNG\r\n\x1a\nworker-bytes")
        ->and($drawn->complete)->toBeTrue();

    Http::assertSentCount(1);
    Process::assertNothingRan();
});

test('NodeCardRenderer falls back to spawning node when the persistent worker returns an error', function () {
    config(['seo.cards.worker_url' => 'http://127.0.0.1:13715/render']);

    Http::fake([
        'http://127.0.0.1:13715/render' => Http::response('worker busy', 503),
    ]);

    Process::fake(function ($process) {
        $command = $process->command;
        $outIdx = array_search('--out', $command, true);
        if ($outIdx !== false && isset($command[$outIdx + 1])) {
            file_put_contents($command[$outIdx + 1], "\x89PNG\r\n\x1a\nfallback-bytes");
        }

        return Process::result(output: 'ok', exitCode: 0);
    });

    $renderer = new NodeCardRenderer(app(CardImages::class));
    $drawn = $renderer->render(['kind' => 'promise', 'title' => 'وعد تجريبي'], 'png');

    expect($drawn->bytes)->toBe("\x89PNG\r\n\x1a\nfallback-bytes")
        ->and($drawn->complete)->toBeTrue();

    Http::assertSentCount(1);
    Process::assertRan(fn ($process) => in_array('scripts/og/render.mjs', $process->command, true));
});
