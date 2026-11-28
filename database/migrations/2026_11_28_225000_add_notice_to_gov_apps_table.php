<?php

use App\Models\GovApp;
use App\Services\GovApps\GovAppService;
use Database\Seeders\GovAppsSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('gov_apps') && ! Schema::hasColumn('gov_apps', 'notice')) {
            Schema::table('gov_apps', function (Blueprint $table) {
                $table->json('notice')->nullable()->after('faqs');
            });
        }

        if (! Schema::hasTable('gov_apps') || ! Schema::hasColumn('gov_apps', 'notice')) {
            return;
        }

        $guides = GovAppsSeeder::loadGuides();
        $shamNotice = $guides['sham']['notice'] ?? null;
        if (! is_array($shamNotice)) {
            return;
        }

        $sham = GovApp::find('sham');
        if ($sham !== null && $sham->notice === null) {
            $sham->notice = $shamNotice;
            $sham->save();
            Cache::forget(GovAppService::APPS_CACHE_KEY);
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('gov_apps') && Schema::hasColumn('gov_apps', 'notice')) {
            Schema::table('gov_apps', function (Blueprint $table) {
                $table->dropColumn('notice');
            });
        }
    }
};
