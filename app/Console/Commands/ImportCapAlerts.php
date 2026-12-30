<?php

namespace App\Console\Commands;

use App\Services\Alerts\CapParser;
use App\Services\Alerts\EmergencyAlertDirectory;
use App\Services\Alerts\EmergencyAlertSyncService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Backfills historical CAP 1.2 XML alert files (a single .xml file or a
 * directory of .xml files) into the permanent early warning archive.
 */
class ImportCapAlerts extends Command
{
    protected $signature = 'alerts:import-cap
        {path : Path to a CAP 1.2 XML file or a directory of XML files}';

    protected $description = 'Import historical CAP 1.2 XML alert files into the archive';

    public function handle(EmergencyAlertSyncService $sync): int
    {
        $path = (string) $this->argument('path');
        if (! file_exists($path)) {
            $this->error("Path not found: {$path}");

            return self::FAILURE;
        }

        $files = [];
        if (is_file($path)) {
            $files[] = $path;
        } elseif (is_dir($path)) {
            $iterator = new \RecursiveIteratorIterator(
                new \RecursiveDirectoryIterator($path, \FilesystemIterator::SKIP_DOTS),
            );
            foreach ($iterator as $file) {
                if ($file->isFile() && strtolower($file->getExtension()) === 'xml') {
                    $files[] = $file->getPathname();
                }
            }
            sort($files);
        }

        if ($files === []) {
            $this->warn('No .xml files found to import.');

            return self::SUCCESS;
        }

        $lock = Cache::lock(EmergencyAlertSyncService::WRITE_LOCK, 3600);
        if (! $lock->get()) {
            $this->error('Another alert sync or import is running.');

            return self::FAILURE;
        }

        try {
            [$created, $updated, $skipped, $rejected] = DB::transaction(function () use ($files, $sync): array {
                $created = 0;
                $updated = 0;
                $skipped = 0;
                $rejected = 0;

                foreach ($files as $file) {
                    try {
                        $content = file_get_contents($file, false, null, 0, CapParser::MAX_DOCUMENT_BYTES + 1);
                    } catch (\ErrorException) {
                        $content = false;
                    }
                    if (! is_string($content) || trim($content) === '') {
                        $rejected++;

                        continue;
                    }

                    $res = $sync->ingestCapXml($content);
                    match ($res['action']) {
                        'created' => $created++,
                        'updated' => $updated++,
                        'skipped' => $skipped++,
                        default => $rejected++,
                    };
                }

                if ($created + $updated > 0) {
                    $sync->reconcileChains();
                }

                return [$created, $updated, $skipped, $rejected];
            });
        } finally {
            $lock->release();
        }

        if ($created > 0 || $updated > 0) {
            EmergencyAlertDirectory::purgePublicCache();
        }

        $this->info(sprintf(
            'CAP import complete: %d files (%d created, %d updated, %d skipped, %d rejected).',
            count($files),
            $created,
            $updated,
            $skipped,
            $rejected,
        ));

        return self::SUCCESS;
    }
}
