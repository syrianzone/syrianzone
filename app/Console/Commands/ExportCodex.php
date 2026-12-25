<?php

namespace App\Console\Commands;

use App\Services\Codex\CodexImporter;
use Illuminate\Console\Command;

/**
 * Writes the published Codex projects back to resources/data/codex-projects.json.
 * Commit the updated file after data changes and run scripts/codex/sync_github_meta.py --check.
 */
class ExportCodex extends Command
{
    protected $signature = 'codex:export {--stdout : Print the file instead of writing it}';

    protected $description = 'Write the published Codex open-source projects to resources/data/codex-projects.json';

    public function handle(CodexImporter $importer): int
    {
        $json = $importer->exportJson();

        if ($this->option('stdout')) {
            $this->output->write($json);

            return self::SUCCESS;
        }

        $target = resource_path('data/codex-projects.json');
        $tmp = tempnam(dirname($target), 'codex-projects.json.');
        if ($tmp === false) {
            $this->error('Could not create temporary file for resources/data/codex-projects.json.');

            return self::FAILURE;
        }

        $written = file_put_contents($tmp, $json, LOCK_EX);
        if ($written !== strlen($json) || ! rename($tmp, $target)) {
            @unlink($tmp);
            $this->error('Could not atomically write resources/data/codex-projects.json.');

            return self::FAILURE;
        }

        $this->info('Wrote resources/data/codex-projects.json.');

        return self::SUCCESS;
    }
}
