<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Artisan;
use RuntimeException;

/**
 * A full atlas from the committed snapshots (storage/app/seed_data/atlas/),
 * through the same importer production runs.
 */
class AtlasSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(AtlasIndicatorSeeder::class);

        if (Artisan::call('atlas:import', ['source' => 'all']) !== 0) {
            throw new RuntimeException('atlas:import all failed: '.trim(Artisan::output()));
        }

        $this->command?->info(trim(Artisan::output()));
    }
}
