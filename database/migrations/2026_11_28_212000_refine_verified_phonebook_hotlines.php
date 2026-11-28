<?php

use App\Models\PhonebookCategory;
use Database\Seeders\PhonebookSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (
            ! Schema::hasTable('phonebook_categories')
            || ! Schema::hasTable('phonebook_entries')
            || PhonebookCategory::query()->doesntExist()
        ) {
            return;
        }

        PhonebookSeeder::syncVerifiedPhonebook();
    }

    public function down(): void
    {
        // Safe no-op for zero-downtime blue/green deploys (ADR-0003).
    }
};
