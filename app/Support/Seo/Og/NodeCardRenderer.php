<?php

namespace App\Support\Seo\Og;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Process;

/**
 * Draws cards with the same Node renderer that builds the fixed-page cards
 * (scripts/og/render.mjs), so every card comes from one set of templates.
 *
 * In production, requests go first to the persistent OG render endpoint hosted
 * inside the already-running Inertia SSR Node cluster (`config('seo.cards.worker_url')`),
 * where `@resvg/resvg-wasm` and the Arabic fonts stay warm in memory across
 * cards (~15-30ms instead of cold-booting Node + WASM + fonts per card).
 * Whenever that worker is unavailable or unconfigured (local dev, CLI commands
 * like `og:doctor`, or worker restarts), it transparently falls back to
 * spawning `node scripts/og/render.mjs`.
 */
final class NodeCardRenderer implements CardRenderer
{
    public function __construct(private readonly CardImages $images) {}

    public function render(array $model, string $format = 'png'): DrawnCard
    {
        [$model, $complete] = $this->images->embed($model);
        $timeout = (int) config('seo.cards.timeout', 10);

        $png = $this->renderViaWorker($model, $timeout) ?? $this->renderViaProcess($model, $timeout);

        return new DrawnCard($format === 'jpg' ? $this->toJpeg($png) : $png, $complete);
    }

    /**
     * Try the persistent Node worker inside the SSR cluster; returns null on
     * any transport/non-200 failure so the caller falls back to spawning Node.
     *
     * @param  array<string, mixed>  $model
     */
    private function renderViaWorker(array $model, int $timeout): ?string
    {
        $workerUrl = config('seo.cards.worker_url');
        if (! is_string($workerUrl) || $workerUrl === '') {
            return null;
        }

        try {
            $response = Http::timeout($timeout)
                ->connectTimeout(1)
                ->withHeaders(['Accept' => 'image/png'])
                ->post($workerUrl, $model);

            if ($response->successful() && str_starts_with($response->body(), "\x89PNG")) {
                return $response->body();
            }
        } catch (\Throwable) {
            // Worker unavailable (local dev, CLI, or restarting): fall back to process spawn.
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $model
     */
    private function renderViaProcess(array $model, int $timeout): string
    {
        $out = tempnam(sys_get_temp_dir(), 'og-card-');
        if ($out === false) {
            throw new CardRenderFailed('could not create a temporary file');
        }

        try {
            $result = Process::path(base_path())
                ->timeout($timeout)
                ->input((string) json_encode($model, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES))
                ->run([(string) config('seo.cards.node', 'node'), 'scripts/og/render.mjs', '--out', $out]);

            if ($result->failed()) {
                throw new CardRenderFailed(trim($result->errorOutput()) ?: 'the renderer exited with code '.$result->exitCode());
            }

            $png = (string) file_get_contents($out);
            if (! str_starts_with($png, "\x89PNG")) {
                throw new CardRenderFailed('the renderer did not write a PNG');
            }

            return $png;
        } catch (CardRenderFailed $e) {
            throw $e;
        } catch (\Throwable $e) {
            // A missing Node binary or a timeout surfaces here.
            throw new CardRenderFailed($e->getMessage(), previous: $e);
        } finally {
            @unlink($out);
        }
    }

    /** A photograph as PNG is ten times the size it needs to be. */
    private function toJpeg(string $png): string
    {
        $image = @imagecreatefromstring($png);
        if ($image === false) {
            throw new CardRenderFailed('could not re-encode the card as JPEG');
        }

        ob_start();
        imagejpeg($image, null, 84);

        return (string) ob_get_clean();
    }
}
