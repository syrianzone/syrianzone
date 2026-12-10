<?php

namespace Database\Seeders;

use App\Services\Atlas\AtlasIndicators;
use Illuminate\Database\Seeder;

/**
 * The atlas's measure definitions (labels, units, kinds, colour scales) from
 * AtlasIndicators. `atlas:import` writes the same rows before every import, so
 * production needs no seeding; the breaks are each import's.
 */
class AtlasIndicatorSeeder extends Seeder
{
    public function run(): void
    {
        AtlasIndicators::sync();
    }
}
