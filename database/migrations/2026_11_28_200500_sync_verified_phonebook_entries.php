<?php

use App\Models\PhonebookCategory;
use Database\Seeders\PhonebookSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (
            ! Schema::hasTable('phonebook_categories')
            || ! Schema::hasTable('phonebook_entries')
        ) {
            return;
        }

        if (Schema::hasColumn('phonebook_entries', 'source_url')) {
            Schema::table('phonebook_entries', function (Blueprint $table) {
                $table->string('source_url', 500)->nullable()->change();
            });
        }

        if (PhonebookCategory::query()->doesntExist()) {
            return;
        }

        PhonebookSeeder::syncVerifiedPhonebook();
    }

    public function down(): void
    {
        // Safe no-op for zero-downtime blue/green deploys (ADR-0003): never
        // shrink source_url or drop phonebook rows that an overlapping release reads.
    }
};
