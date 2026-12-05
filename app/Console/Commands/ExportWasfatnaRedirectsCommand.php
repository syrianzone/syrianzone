<?php

namespace App\Console\Commands;

use App\Support\Recipes\WasfatnaRedirectGenerator;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;

/**
 * Exports Caddy 301 redirect rules for public Wasfatna recipe authors.
 */
class ExportWasfatnaRedirectsCommand extends Command
{
    protected $signature = 'recipes:export-redirects {--output= : Write Caddy redirect snippet to this path instead of stdout}';

    protected $description = 'Export Caddy 301 redirect lines for mapped public Wasfatna authors';

    public function handle(WasfatnaRedirectGenerator $generator): int
    {
        $snippet = $generator->renderUserRedirectsSnippet();
        $outputPath = $this->option('output');

        if (is_string($outputPath) && trim($outputPath) !== '') {
            $path = trim($outputPath);
            File::ensureDirectoryExists(dirname($path));
            File::put($path, $snippet);
            $this->info("Wrote Wasfatna author redirects to {$path}");

            return self::SUCCESS;
        }

        $this->output->write($snippet);

        return self::SUCCESS;
    }
}
