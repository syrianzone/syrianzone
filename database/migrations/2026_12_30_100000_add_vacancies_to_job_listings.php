<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('job_listings', 'vacancies')) {
            Schema::table('job_listings', function (Blueprint $table) {
                // How many people the announcement asks for. Null: it does not say.
                $table->unsignedInteger('vacancies')->nullable();
            });
        }
    }

    public function down(): void
    {
        Schema::table('job_listings', function (Blueprint $table) {
            $table->dropColumn('vacancies');
        });
    }
};
