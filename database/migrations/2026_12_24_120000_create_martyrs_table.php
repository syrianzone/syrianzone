<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * People visitors add to the martyrs memorial (/martyrs) once an editor
 * accepts the suggestion. The curated records are in resources/data/martyrs.json.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('martyrs')) {
            Schema::create('martyrs', function (Blueprint $table) {
                $table->id();
                $table->string('slug', 64)->unique();
                $table->string('name', 200);
                $table->string('role', 200)->nullable();
                $table->string('governorate', 32)->nullable();
                // As the family states it: a day, a month or only a year.
                $table->string('died_on', 60)->nullable();
                $table->string('bio', 600)->nullable();
                $table->string('source_url', 2048)->nullable();
                $table->boolean('is_active')->default(true);
                $table->foreignId('suggestion_id')->nullable()->unique()
                    ->constrained('directory_suggestions')->nullOnDelete();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('martyrs');
    }
};
