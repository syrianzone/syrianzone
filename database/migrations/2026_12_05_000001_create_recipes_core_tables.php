<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('recipe_cities', function (Blueprint $table) {
            $table->id();
            $table->string('name')->unique();
            $table->string('name_fold')->nullable()->index();
            $table->string('slug')->unique();
            $table->string('governorate_id', 64)->nullable()->index();
            $table->text('description')->nullable();
            $table->string('image_path')->nullable();
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
        });

        Schema::create('recipe_anonymous_authors', function (Blueprint $table) {
            $table->id();
            $table->string('name')->index();
            $table->string('name_fold')->nullable()->index();
            $table->text('bio')->nullable();
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
        });

        Schema::create('recipe_ingredients_catalog', function (Blueprint $table) {
            $table->id();
            $table->string('name')->unique();
            $table->string('normalized_name')->unique();
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
        });

        Schema::create('recipe_tags', function (Blueprint $table) {
            $table->id();
            $table->string('name')->unique();
            $table->string('name_fold')->nullable()->index();
            $table->string('slug')->unique();
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
        });

        Schema::create('recipes', function (Blueprint $table) {
            $table->id();
            $table->string('name')->index();
            $table->string('name_fold')->nullable()->index();
            $table->string('description', 280)->nullable();
            $table->string('description_fold', 320)->nullable()->index();
            $table->string('slug')->unique();
            $table->string('image_path')->nullable();
            $table->string('image_thumb_path')->nullable();
            $table->string('legacy_image_path')->nullable()->index();
            $table->json('time_needed')->nullable();
            $table->string('servings')->nullable();
            $table->foreignId('recipe_city_id')->nullable()->constrained('recipe_cities')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('anonymous_author_id')->nullable()->constrained('recipe_anonymous_authors')->nullOnDelete();
            $table->boolean('is_anonymous')->default(false);
            $table->json('steps');
            $table->string('difficulty', 32)->default('متوسطة')->index();
            $table->string('status', 32)->default('draft')->index();
            $table->text('rejection_reason')->nullable();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->boolean('needs_reapproval')->default(false);
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();

            $table->index(['status', 'created_at']);
            $table->index(['status', 'needs_reapproval']);
            $table->index(['name_fold', 'status']);
        });

        Schema::create('recipe_ingredient_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('recipe_id')->constrained('recipes')->cascadeOnDelete();
            $table->foreignId('ingredient_id')->constrained('recipe_ingredients_catalog')->cascadeOnDelete();
            $table->string('amount')->nullable();
            $table->string('unit')->nullable();
            $table->string('ingredient_descriptor')->nullable();
            $table->string('group')->nullable();
            $table->unsignedInteger('sort_order')->default(0);

            $table->index(['recipe_id', 'sort_order']);
        });

        Schema::create('recipe_tag_assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('recipe_id')->constrained('recipes')->cascadeOnDelete();
            $table->foreignId('recipe_tag_id')->constrained('recipe_tags')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['recipe_id', 'recipe_tag_id']);
        });

        Schema::create('recipe_revisions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('recipe_id')->constrained('recipes')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->json('content');
            $table->string('change_summary')->nullable();
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recipe_revisions');
        Schema::dropIfExists('recipe_tag_assignments');
        Schema::dropIfExists('recipe_ingredient_items');
        Schema::dropIfExists('recipes');
        Schema::dropIfExists('recipe_tags');
        Schema::dropIfExists('recipe_ingredients_catalog');
        Schema::dropIfExists('recipe_anonymous_authors');
        Schema::dropIfExists('recipe_cities');
    }
};
