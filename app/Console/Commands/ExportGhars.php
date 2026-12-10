<?php

namespace App\Console\Commands;

use App\Services\Ghars\GharsImporter;
use Illuminate\Console\Command;

/**
 * Writes the published Ghars plants back to resources/data/ghars.json.
 * Commit the updated file after data changes and run scripts/ghars/verify.py.
 */
class ExportGhars extends Command
{
    protected $signature = 'ghars:export {--stdout : Print the file instead of writing it}';

    protected $description = 'Write the published Ghars plants to resources/data/ghars.json';

    public function handle(GharsImporter $importer): int
    {
        $json = $importer->exportJson();

        if ($this->option('stdout')) {
            $this->output->write($json);

            return self::SUCCESS;
        }

        file_put_contents(resource_path('data/ghars.json'), $json);
        $this->info('Wrote resources/data/ghars.json.');

        return self::SUCCESS;
    }
}
