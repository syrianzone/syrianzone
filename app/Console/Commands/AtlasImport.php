<?php

namespace App\Console\Commands;

use App\Services\Atlas\Import\AdminDivisionsImporter;
use App\Services\Atlas\Import\AtlasImportException;
use Illuminate\Console\Command;

/**
 * Loads a committed atlas snapshot into the `atlas_*` tables. Reads only files
 * under storage/app/seed_data/atlas/ (the fetch scripts in scripts/atlas/
 * write them), so it runs offline: in tests, in CI, on a fresh database and on
 * production after a deploy. Each source is idempotent: a release already
 * imported is left alone unless --force.
 */
class AtlasImport extends Command
{
    /** Sources in import order; `all` runs every one. */
    public const SOURCES = ['admin-divisions'];

    protected $signature = 'atlas:import
        {source : admin-divisions, or all}
        {--force : Re-import a release that is already in the database}';

    protected $description = 'Import a committed atlas snapshot (storage/app/seed_data/atlas) into the database';

    public function handle(): int
    {
        $source = (string) $this->argument('source');
        $sources = $source === 'all' ? self::SOURCES : [$source];

        foreach ($sources as $name) {
            if (! in_array($name, self::SOURCES, true)) {
                $this->error("Unknown source {$name}. Expected one of: ".implode(', ', self::SOURCES).', all');

                return self::FAILURE;
            }

            try {
                $result = match ($name) {
                    'admin-divisions' => app(AdminDivisionsImporter::class)->import((bool) $this->option('force')),
                };
            } catch (AtlasImportException $e) {
                $this->error("{$name}: nothing imported. {$e->getMessage()}");

                return self::FAILURE;
            }

            $this->info(sprintf(
                '%s %s: %s (%d governorates, %d district units, %d OCHA sub-districts).',
                $name,
                $result['version'],
                $result['status'] === 'imported' ? 'imported' : 'already imported, unchanged (use --force to re-import)',
                $result['governorates'],
                $result['districts'],
                $result['admin3'],
            ));
        }

        return self::SUCCESS;
    }
}
