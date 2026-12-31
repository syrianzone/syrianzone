<?php

use App\Services\Ghars\GharsImporter;
use Illuminate\Database\Migrations\Migration;

/**
 * Loads the plants in resources/data/ghars.json into the new table, once.
 * From then on the table is the source of truth and the file is the seed a
 * fresh database starts from (`php artisan ghars:export` refreshes it).
 */
return new class extends Migration
{
    public function up(): void
    {
        app(GharsImporter::class)->importIfEmpty();
    }

    public function down(): void
    {
        // Keeps whatever was edited after the import.
    }
};
