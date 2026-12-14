<?php

use App\Support\CanonicalHost;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('syrian_sites')) {
            $addOfficialEntityId = ! Schema::hasColumn('syrian_sites', 'official_entity_id');
            $addTrackInGovWeb = ! Schema::hasColumn('syrian_sites', 'track_in_gov_web');
            $addCanonicalHost = ! Schema::hasColumn('syrian_sites', 'canonical_host');

            if ($addOfficialEntityId || $addTrackInGovWeb || $addCanonicalHost) {
                Schema::table('syrian_sites', function (Blueprint $table) use (
                    $addOfficialEntityId,
                    $addTrackInGovWeb,
                    $addCanonicalHost,
                ): void {
                    if ($addOfficialEntityId) {
                        $table->string('official_entity_id', 255)->nullable()->index();
                        $table->foreign('official_entity_id')
                            ->references('id')
                            ->on('official_entities')
                            ->nullOnDelete();
                    }

                    if ($addTrackInGovWeb) {
                        $table->boolean('track_in_gov_web')->default(false)->index();
                    }

                    if ($addCanonicalHost) {
                        $table->string('canonical_host', 255)->nullable()->index();
                    }
                });
            }

            if (Schema::hasColumn('syrian_sites', 'canonical_host')) {
                DB::table('syrian_sites')
                    ->select(['id', 'url'])
                    ->whereNull('canonical_host')
                    ->chunkById(200, function ($rows): void {
                        foreach ($rows as $row) {
                            $host = CanonicalHost::extract(is_string($row->url) ? $row->url : null);
                            if ($host !== '') {
                                DB::table('syrian_sites')
                                    ->where('id', $row->id)
                                    ->update(['canonical_host' => $host]);
                            }
                        }
                    });
            }
        }

        if (Schema::hasTable('gov_web_sites') && ! Schema::hasColumn('gov_web_sites', 'syrian_site_id')) {
            Schema::table('gov_web_sites', function (Blueprint $table): void {
                $table->unsignedBigInteger('syrian_site_id')->nullable()->index();
                $table->foreign('syrian_site_id')
                    ->references('id')
                    ->on('syrian_sites')
                    ->nullOnDelete();
            });
        }

        if (Schema::hasTable('abroad_resources') && ! Schema::hasColumn('abroad_resources', 'official_entity_id')) {
            Schema::table('abroad_resources', function (Blueprint $table): void {
                $table->string('official_entity_id', 255)->nullable()->index();
                $table->foreign('official_entity_id')
                    ->references('id')
                    ->on('official_entities')
                    ->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('gov_web_sites') && Schema::hasColumn('gov_web_sites', 'syrian_site_id')) {
            Schema::table('gov_web_sites', function (Blueprint $table): void {
                $table->dropForeign(['syrian_site_id']);
                $table->dropIndex(['syrian_site_id']);
                $table->dropColumn('syrian_site_id');
            });
        }

        if (Schema::hasTable('abroad_resources') && Schema::hasColumn('abroad_resources', 'official_entity_id')) {
            Schema::table('abroad_resources', function (Blueprint $table): void {
                $table->dropForeign(['official_entity_id']);
                $table->dropIndex(['official_entity_id']);
                $table->dropColumn('official_entity_id');
            });
        }

        if (Schema::hasTable('syrian_sites')) {
            $dropOfficialEntityId = Schema::hasColumn('syrian_sites', 'official_entity_id');
            $dropTrackInGovWeb = Schema::hasColumn('syrian_sites', 'track_in_gov_web');
            $dropCanonicalHost = Schema::hasColumn('syrian_sites', 'canonical_host');

            if ($dropOfficialEntityId || $dropTrackInGovWeb || $dropCanonicalHost) {
                Schema::table('syrian_sites', function (Blueprint $table) use (
                    $dropOfficialEntityId,
                    $dropTrackInGovWeb,
                    $dropCanonicalHost,
                ): void {
                    if ($dropOfficialEntityId) {
                        $table->dropForeign(['official_entity_id']);
                        $table->dropIndex(['official_entity_id']);
                        $table->dropColumn('official_entity_id');
                    }

                    if ($dropTrackInGovWeb) {
                        $table->dropIndex(['track_in_gov_web']);
                        $table->dropColumn('track_in_gov_web');
                    }

                    if ($dropCanonicalHost) {
                        $table->dropIndex(['canonical_host']);
                        $table->dropColumn('canonical_host');
                    }
                });
            }
        }
    }
};
