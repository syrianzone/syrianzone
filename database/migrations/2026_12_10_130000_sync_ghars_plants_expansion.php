<?php

use App\Services\Ghars\GharsImporter;
use Illuminate\Database\Migrations\Migration;

/**
 * Adds newly curated plants from resources/data/ghars.json to existing
 * databases without touching rows that are already present.
 */
return new class extends Migration
{
    public function up(): void
    {
        app(GharsImporter::class)->syncNewFromSeed();
    }

    public function down(): void
    {
        // Preserves published rows.
    }
};
