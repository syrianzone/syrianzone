<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The Syrians-abroad directory (/abroad): host countries and the resources
 * listed for them. A resource with no country applies to Syrians anywhere.
 * First rows come from resources/data/abroad.json (datasets:seed-once abroad).
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('abroad_countries')) {
            Schema::create('abroad_countries', function (Blueprint $table) {
                $table->id();
                $table->string('slug', 64)->unique();
                $table->char('iso2', 2)->unique();
                $table->string('name_ar');
                $table->string('name_en');
                $table->unsignedInteger('sort_order')->default(0)->index();
                $table->boolean('is_active')->default(true)->index();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('abroad_resources')) {
            Schema::create('abroad_resources', function (Blueprint $table) {
                $table->id();
                $table->string('slug', 96)->unique();
                $table->foreignId('abroad_country_id')->nullable()->constrained('abroad_countries')->nullOnDelete();
                $table->string('kind', 32)->index();
                $table->string('name_ar');
                $table->string('name_original')->nullable();
                // BCP 47 language of name_original, so screen readers pronounce it right.
                $table->string('name_original_lang', 8)->nullable();
                $table->string('publisher')->nullable();
                $table->string('url', 2048);
                $table->json('languages');
                $table->json('topics');
                $table->text('description_ar');
                $table->json('channels')->nullable();
                $table->string('internal_path')->nullable();
                $table->boolean('sensitive')->default(false);
                $table->string('source_url', 2048);
                $table->date('verified_at');
                $table->string('verified_via', 16);
                // Monthly automated link check (abroad:check-links): ok, blocked,
                // broken or unreachable (see CheckAbroadLinks).
                $table->string('link_status', 16)->nullable()->index();
                $table->unsignedSmallInteger('link_http_status')->nullable();
                $table->timestamp('link_checked_at')->nullable();
                $table->unsignedInteger('sort_order')->default(0)->index();
                $table->boolean('is_active')->default(true)->index();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('abroad_resources');
        Schema::dropIfExists('abroad_countries');
    }
};
