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
        Schema::table('aman_link_cases', function (Blueprint $table) {
            $table->string('host', 255)->nullable()->after('digest')->index();
            $table->unsignedInteger('report_count')->default(1)->after('category');
        });

        DB::table('aman_link_cases')->select(['id', 'target'])->orderBy('id')->chunkById(200, function ($rows): void {
            foreach ($rows as $row) {
                $host = CanonicalHost::extract((string) $row->target, stripWww: true);
                if ($host !== '') {
                    DB::table('aman_link_cases')->where('id', $row->id)->update(['host' => $host]);
                }
            }
        });
    }

    public function down(): void
    {
        Schema::table('aman_link_cases', function (Blueprint $table) {
            $table->dropIndex(['host']);
            $table->dropColumn(['host', 'report_count']);
        });
    }
};
