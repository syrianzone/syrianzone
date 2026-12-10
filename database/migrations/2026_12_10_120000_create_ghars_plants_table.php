<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The Ghars Syrian plants & home-planting guide (docs/modules/ghars.md).
 * Each row stores the published record in the shape of resources/data/ghars.json,
 * plus an optional draft for future editorial/partner updates (e.g. florasyria.com).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ghars_plants', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 80)->unique();
            $table->unsignedInteger('position')->default(0)->index();
            $table->json('record')->nullable();
            $table->json('draft')->nullable();
            $table->boolean('is_hidden')->default(false);
            $table->unsignedInteger('version')->default(1);
            $table->foreignId('draft_updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('draft_updated_at')->nullable();
            $table->foreignId('published_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('published_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ghars_plants');
    }
};
