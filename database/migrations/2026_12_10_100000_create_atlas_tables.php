<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The atlas's data: governorates and official districts, the OCHA
 * sub-district crosswalk, one row per source release, the indicator
 * definitions, and every value. Additive only (blue/green safe): the old
 * `pop_*` tables keep serving /atlas until the new page ships.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('atlas_units')) {
            Schema::create('atlas_units', function (Blueprint $table) {
                $table->string('id', 96)->primary();
                $table->string('level', 16)->index();
                $table->string('governorate_id', 32)->index();
                $table->string('name_ar');
                $table->string('name_en');
                $table->string('status', 16)->nullable();
                $table->string('ocha_pcode', 16)->nullable();
                $table->json('carved_from')->nullable();
                $table->unsignedInteger('sort_order')->default(0);
                $table->decimal('area_km2', 10, 1)->nullable();
                $table->json('admin')->nullable();
                $table->date('admin_as_of')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('atlas_admin3')) {
            Schema::create('atlas_admin3', function (Blueprint $table) {
                $table->string('pcode', 16)->primary();
                $table->string('district_id', 96)->index();
                $table->boolean('split')->default(false);
                $table->json('split_with')->nullable();
                $table->foreign('district_id')->references('id')->on('atlas_units')->cascadeOnDelete();
            });
        }

        if (! Schema::hasTable('atlas_datasets')) {
            Schema::create('atlas_datasets', function (Blueprint $table) {
                $table->id();
                $table->string('source', 48)->index();
                $table->string('version', 48);
                $table->boolean('is_current')->default(false);
                $table->string('publisher_ar')->nullable();
                $table->string('publisher_en')->nullable();
                $table->string('title_ar')->nullable();
                $table->string('landing_url', 1000)->nullable();
                $table->string('download_url', 1000)->nullable();
                $table->string('licence', 96)->nullable();
                $table->string('reference_period', 48)->nullable();
                $table->date('published_at')->nullable();
                $table->date('retrieved_at')->nullable();
                $table->string('sha256', 64)->nullable();
                $table->text('method_ar')->nullable();
                $table->text('caveat_ar')->nullable();
                $table->timestamps();
                $table->unique(['source', 'version']);
            });
        }

        if (! Schema::hasTable('atlas_indicators')) {
            Schema::create('atlas_indicators', function (Blueprint $table) {
                $table->string('key', 64)->primary();
                $table->string('group', 32)->index();
                $table->string('source', 48);
                $table->string('label_ar');
                $table->string('unit_ar')->nullable();
                $table->string('kind', 32);
                $table->string('scale', 16)->default('none');
                $table->json('breaks')->nullable();
                $table->unsignedTinyInteger('decimals')->default(0);
                $table->unsignedInteger('sort_order')->default(0);
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('atlas_values')) {
            Schema::create('atlas_values', function (Blueprint $table) {
                $table->id();
                $table->foreignId('dataset_id')->constrained('atlas_datasets')->cascadeOnDelete();
                $table->string('indicator_key', 64);
                $table->string('unit_id', 96);
                $table->decimal('value', 18, 4);
                $table->string('estimated_from', 96)->nullable();
                $table->unique(['dataset_id', 'indicator_key', 'unit_id']);
                $table->index(['indicator_key', 'unit_id']);
                $table->foreign('indicator_key')->references('key')->on('atlas_indicators')->cascadeOnDelete();
                $table->foreign('unit_id')->references('id')->on('atlas_units')->cascadeOnDelete();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('atlas_values');
        Schema::dropIfExists('atlas_indicators');
        Schema::dropIfExists('atlas_datasets');
        Schema::dropIfExists('atlas_admin3');
        Schema::dropIfExists('atlas_units');
    }
};
