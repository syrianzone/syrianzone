<?php

use App\Models\GovApp;
use App\Services\GovApps\GovAppService;
use Database\Seeders\GovAppsSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Cache;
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

        GovAppsSeeder::applyGuides(createMissing: true);

        $guide = GovAppsSeeder::loadGuides()['istijaba'] ?? null;
        $istijaba = GovApp::find('istijaba');

        if (! is_array($guide) || $istijaba === null) {
            return;
        }

        $links = is_array($istijaba->links) ? $istijaba->links : [];
        if (blank($links['official'] ?? null) && filled($guide['links']['official'] ?? null)) {
            $links['official'] = trim((string) $guide['links']['official']);
            $istijaba->links = $links;
        }

        if (
            Schema::hasColumn('gov_apps', 'faqs')
            && is_array($guide['faqs'] ?? null)
            && count($istijaba->faqs ?? []) < count($guide['faqs'])
        ) {
            $istijaba->faqs = array_values($guide['faqs']);
        }

        if (
            Schema::hasColumn('gov_apps', 'requirements')
            && is_array($guide['requirements'] ?? null)
            && count($istijaba->requirements ?? []) < count($guide['requirements'])
        ) {
            $istijaba->requirements = array_values($guide['requirements']);
        }

        if (
            Schema::hasColumn('gov_apps', 'verified_at')
            && blank($istijaba->verified_at)
            && filled($guide['verified_at'] ?? null)
        ) {
            $istijaba->verified_at = (string) $guide['verified_at'];
        }

        if ($istijaba->isDirty()) {
            $istijaba->save();
            Cache::forget(GovAppService::APPS_CACHE_KEY);
        }
    }

    public function down(): void
    {
        // Safe no-op for zero-downtime blue/green deploys (ADR-0003): never
        // drop guide content or links that an overlapping release relies on.
    }
};
