<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('aman_link_cases', function (Blueprint $table) {
            $table->timestamp('last_reported_at')->nullable()->after('report_count');
        });

        // Best available history: the record was created by its first report.
        DB::table('aman_link_cases')->whereNull('last_reported_at')->update(['last_reported_at' => DB::raw('created_at')]);
    }

    public function down(): void
    {
        Schema::table('aman_link_cases', function (Blueprint $table) {
            $table->dropColumn('last_reported_at');
        });
    }
};
