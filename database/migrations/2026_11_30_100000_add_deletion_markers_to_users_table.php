<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Who deleted an account decides what a later sign-in does, and when it is
     * erased. Both columns stay null on rows deleted before this release, which
     * keeps them out of the purge and on their old sign-in behaviour.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'deleted_by')) {
                // `self` or `admin`; deleted_at is when the grace period began.
                $table->string('deleted_by', 16)->nullable();
            }
            if (! Schema::hasColumn('users', 'purged_at')) {
                $table->timestamp('purged_at')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            foreach (['deleted_by', 'purged_at'] as $column) {
                if (Schema::hasColumn('users', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
