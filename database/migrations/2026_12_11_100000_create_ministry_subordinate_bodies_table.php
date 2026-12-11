<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ministry_subordinate_bodies', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('ministry_slug', 100)->index();
            $table->string('slug', 160);
            $table->string('name_ar', 255);
            $table->string('name_en', 255)->nullable();
            $table->string('kind', 40)->default('directorate');
            $table->text('description_ar')->nullable();
            $table->string('official_entity_id', 255)->nullable()->index();
            $table->uuid('head_official_id')->nullable()->index();
            $table->string('head_name_ar', 255)->nullable();
            $table->string('head_title_ar', 255)->nullable();
            $table->string('source_url', 2048)->nullable();
            $table->date('first_seen_at')->nullable();
            $table->date('last_seen_at')->nullable();
            $table->unsignedInteger('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['ministry_slug', 'slug']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ministry_subordinate_bodies');
    }
};
