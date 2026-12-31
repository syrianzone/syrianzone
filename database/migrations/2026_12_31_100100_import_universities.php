<?php

use App\Services\Universities\UniversityImporter;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        app(UniversityImporter::class)->importIfEmpty();
    }

    public function down(): void
    {
        // Seed import only; rows are dropped with the universities tables.
    }
};
