<?php

use App\Services\Codex\CodexImporter;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        app(CodexImporter::class)->importIfEmpty();
    }

    public function down(): void
    {
        // Seed import only; rows are dropped with the codex_projects table.
    }
};
