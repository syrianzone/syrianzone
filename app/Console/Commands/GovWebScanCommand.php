<?php

namespace App\Console\Commands;

use App\Models\GovWebSite;
use App\Services\GovWeb\GovWebService;
use App\Support\Auth\Actor;
use Illuminate\Console\Command;
use Symfony\Component\Process\Process;

class GovWebScanCommand extends Command
{
    protected $signature = 'gov-web:scan
        {--sync : Sync websites from SyOfficial and GovApps before scanning}
        {--slug= : Scan a single gov_web_sites slug}
        {--limit=0 : Limit number of sites scanned}
        {--no-browser : Skip Playwright/axe Layer B}
        {--dry-run : Print results without saving to DB}
        {--run-month= : Override YYYY-MM run month}';

    protected $description = 'Run the monthly two-layer scanner for tracked Syrian government websites (/gov-web).';

    public function handle(GovWebService $service): int
    {
        $actor = Actor::system();
        $dryRun = (bool) $this->option('dry-run');
        $sync = (bool) $this->option('sync');

        if ($dryRun && $sync) {
            $this->error('--sync cannot be combined with --dry-run because --dry-run must not write to the database.');

            return self::FAILURE;
        }

        if ($sync) {
            $syncStats = $service->syncFromDirectories($actor);
            $this->info(sprintf(
                'Directory sync complete: created=%d, updated=%d, skipped=%d, total=%d',
                $syncStats['created'],
                $syncStats['updated'],
                $syncStats['skipped'],
                $syncStats['total'],
            ));
        }

        $query = GovWebSite::query()->where('is_active', true)->orderBy('slug');

        $slugOption = trim((string) ($this->option('slug') ?? ''));
        if ($slugOption !== '') {
            $query->where('slug', $slugOption);
        }

        $limit = max(0, (int) $this->option('limit'));
        if ($limit > 0) {
            $query->limit($limit);
        }

        $sites = $query->get();
        if ($sites->isEmpty()) {
            $this->warn('No matching active gov_web_sites found to scan.');

            return self::SUCCESS;
        }

        $targets = $sites->map(static fn (GovWebSite $site): array => [
            'slug' => $site->slug,
            'url' => $site->url,
            'name_ar' => $site->name_ar,
        ])->values()->all();

        $inputFile = tempnam(sys_get_temp_dir(), 'govweb_in_');
        $outputFile = tempnam(sys_get_temp_dir(), 'govweb_out_');

        if ($inputFile === false || $outputFile === false) {
            $this->error('Failed to allocate temporary files for scanner.');

            return self::FAILURE;
        }

        try {
            file_put_contents($inputFile, json_encode($targets, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

            $cmd = [
                'python3',
                base_path('scripts/gov_web_scanner.py'),
                '--input',
                $inputFile,
                '--out',
                $outputFile,
            ];

            if ((bool) $this->option('no-browser')) {
                $cmd[] = '--no-browser';
            }

            $runMonth = trim((string) ($this->option('run-month') ?? ''));
            if ($runMonth !== '') {
                $cmd[] = '--run-month';
                $cmd[] = $runMonth;
            }

            $process = new Process($cmd, base_path());
            $process->setTimeout(null);
            $process->run();

            if (! $process->isSuccessful()) {
                $this->error('gov_web_scanner.py failed: '.trim($process->getErrorOutput() ?: $process->getOutput()));

                return self::FAILURE;
            }

            $raw = file_get_contents($outputFile);
            $decoded = is_string($raw) ? json_decode($raw, true) : null;
            if (! is_array($decoded)) {
                $this->error('Scanner output was not valid JSON.');

                return self::FAILURE;
            }

            if ((bool) $this->option('dry-run')) {
                $this->line((string) json_encode($decoded, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

                return self::SUCCESS;
            }

            $sitesBySlug = $sites->keyBy('slug');
            $saved = 0;

            foreach ($decoded as $row) {
                if (! is_array($row) || ! isset($row['slug'])) {
                    continue;
                }
                /** @var GovWebSite|null $site */
                $site = $sitesBySlug->get((string) $row['slug']);
                if ($site === null) {
                    continue;
                }

                $audit = $service->recordAuditIfUrlMatches($actor, $site, $row, $site->url);
                if ($audit === null) {
                    $this->warn(sprintf('[%s] Skipped stale scan result because target URL changed during scan.', $site->slug));

                    continue;
                }
                $saved++;
                $this->line(sprintf(
                    '[%s] %s -> %s (HTTP %s, score=%s)',
                    $site->slug,
                    $site->canonical_host,
                    $audit->health_status,
                    $audit->http_status !== null ? (string) $audit->http_status : '-',
                    $audit->openedSite() ? (string) $audit->overall_score : '-',
                ));
            }

            $this->info("Saved {$saved} gov-web audit snapshot(s).");

            return self::SUCCESS;
        } finally {
            @unlink($inputFile);
            @unlink($outputFile);
        }
    }
}
