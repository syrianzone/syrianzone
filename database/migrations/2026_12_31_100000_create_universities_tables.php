<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('universities', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 120)->unique();
            $table->string('official_entity_id', 120)->nullable()->index();
            $table->string('sector', 32)->index(); // public | private | higher_institute | virtual
            $table->string('name_ar', 200);
            $table->string('name_en', 200);
            $table->string('short_name', 40)->nullable();
            $table->json('aliases')->nullable();
            $table->unsignedSmallInteger('founded_year')->nullable();
            $table->string('website_url', 500)->nullable();
            $table->text('briefing_ar');
            $table->text('briefing_en')->nullable();
            $table->json('highlights')->nullable();
            $table->string('fee_tier', 16)->index(); // free | low | medium | high
            $table->string('fees_summary_ar', 255);
            $table->string('fees_annual_range_syp', 255)->nullable();
            $table->string('fees_annual_range_usd', 255)->nullable();
            $table->text('fees_notes_ar')->nullable();
            $table->string('fees_academic_year', 32)->nullable();
            $table->string('fees_source_url', 500)->nullable();
            $table->json('languages')->nullable();
            $table->text('admission_note_ar')->nullable();
            $table->string('data_status', 32)->default('official-info');
            $table->unsignedInteger('order_column')->default(0)->index();
            $table->boolean('is_active')->default(true)->index();
            $table->string('name_fold', 255)->nullable()->index();
            $table->timestamps();
        });

        Schema::create('university_campuses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('university_id')->constrained('universities')->cascadeOnDelete();
            $table->string('slug', 140)->unique();
            $table->boolean('is_primary')->default(false);
            $table->string('campus_label_ar', 160)->nullable();
            $table->string('campus_label_en', 160)->nullable();
            $table->string('name_ar', 220);
            $table->string('name_en', 220);
            $table->string('governorate_id', 32)->index();
            $table->string('city_ar', 160);
            $table->string('city_en', 160)->nullable();
            $table->decimal('lat', 10, 7);
            $table->decimal('lng', 10, 7);
            $table->string('google_maps_query_ar', 255)->nullable();
            $table->string('address_ar', 255)->nullable();
            $table->json('phones')->nullable();
            $table->string('email', 160)->nullable();
            $table->text('briefing_ar')->nullable();
            $table->json('highlights')->nullable();
            $table->json('majors')->nullable();
            $table->json('facilities')->nullable();
            $table->text('fees_notes_ar')->nullable();
            $table->unsignedInteger('order_column')->default(0)->index();
            $table->boolean('is_active')->default(true)->index();
            $table->text('search_fold')->nullable();
            $table->timestamps();

            $table->index(['university_id', 'order_column']);
            $table->index(['governorate_id', 'is_active']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('university_campuses');
        Schema::dropIfExists('universities');
    }
};
