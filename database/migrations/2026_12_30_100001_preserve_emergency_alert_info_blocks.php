<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('emergency_alerts', function (Blueprint $table): void {
            $table->json('info_blocks')->nullable();
        });

        if (! in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            return;
        }

        Schema::table('emergency_alerts', function (Blueprint $table): void {
            $table->string('identifier', 255)->collation('utf8mb4_bin')->change();
            $table->string('chain_key', 255)->collation('utf8mb4_bin')->change();
            $table->mediumText('event')->change();
            $table->mediumText('headline')->change();
            $table->mediumText('language')->change();
            foreach (['sender_name', 'references_raw', 'event_code', 'audience', 'description', 'instruction', 'contact', 'search_fold'] as $column) {
                $table->mediumText($column)->nullable()->change();
            }
        });
    }

    public function down(): void
    {
        Schema::table('emergency_alerts', function (Blueprint $table): void {
            $table->dropColumn('info_blocks');
        });

        // Keep accepted text and case-distinct CAP identities intact on a code rollback.
    }
};
