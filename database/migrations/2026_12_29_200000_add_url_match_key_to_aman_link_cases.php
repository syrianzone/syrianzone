<?php

use App\Services\Aman\AmanLink;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('aman_link_cases', function (Blueprint $table) {
            $table->char('url_match_key', 64)->nullable()->index();
        });

        DB::table('aman_link_cases')->where('scope', 'url')->select(['id', 'target'])
            ->chunkById(250, function ($cases): void {
                foreach ($cases as $case) {
                    $link = AmanLink::parse((string) $case->target);
                    if ($link !== null) {
                        DB::table('aman_link_cases')->where('id', $case->id)->whereNull('url_match_key')
                            ->update(['url_match_key' => $link->urlWarningKey()]);
                    }
                }
            });
    }

    public function down(): void
    {
        Schema::table('aman_link_cases', function (Blueprint $table) {
            $table->dropIndex(['url_match_key']);
            $table->dropColumn('url_match_key');
        });
    }
};
