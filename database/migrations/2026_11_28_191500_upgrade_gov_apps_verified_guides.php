<?php

use App\Models\GovApp;
use Database\Seeders\GovAppsSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (
            ! Schema::hasTable('gov_apps')
            || ! Schema::hasColumn('gov_apps', 'overview_ar')
            || GovApp::withTrashed()->doesntExist()
        ) {
            return;
        }

        GovAppsSeeder::syncVerifiedGuides();
    }

    public function down(): void
    {
        // Safe no-op for zero-downtime blue/green deploys (ADR-0003): never
        // drop guide content or links that an overlapping release relies on.
    }
};
