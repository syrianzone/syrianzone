<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The jobs section (/jobs). `job_listings`, because Laravel's queue already
 * owns `jobs`. Rows come from official job pages (jobs:sync, origin `sync`) or
 * from an editor (origin `manual`); `job_listing_sources` remembers how the
 * last check of each source went. First rows come from resources/data/jobs.json
 * (datasets:seed-once jobs).
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('job_listings')) {
            Schema::create('job_listings', function (Blueprint $table) {
                $table->id();
                $table->string('slug', 96)->unique();
                $table->string('origin', 16)->default('manual');
                // Source and its own id for the job; both null on manual rows.
                $table->string('source_key', 32)->nullable();
                $table->string('external_id', 128)->nullable();
                $table->string('title');
                $table->string('organization');
                $table->string('org_type', 16)->index();
                // Department, embassy or directorate inside the organisation.
                $table->string('unit')->nullable();
                $table->string('field', 16)->index();
                $table->string('employment_type', 16)->nullable();
                // Where the work is: a governorate, a country outside Syria, or remote.
                $table->string('governorate', 32)->nullable()->index();
                $table->string('place')->nullable();
                $table->string('country', 64)->nullable();
                $table->boolean('is_remote')->default(false);
                $table->string('url', 2048);
                // Original Telegram/channel URL when `url` is an aggregator archive page (e.g. Jard).
                $table->string('official_url', 2048)->nullable();
                $table->date('posted_at')->nullable();
                // Last day to apply, Syria time. Null: open until filled.
                $table->date('deadline')->nullable()->index();
                $table->string('status', 16)->default('open')->index();
                $table->timestamp('closed_at')->nullable();
                $table->timestamp('last_seen_at')->nullable();
                // Editors hide a row with this; the sync never changes it.
                $table->boolean('is_active')->default(true)->index();
                $table->timestamps();
                $table->unique(['source_key', 'external_id']);
            });
        }

        if (! Schema::hasTable('job_listing_sources')) {
            Schema::create('job_listing_sources', function (Blueprint $table) {
                $table->id();
                $table->string('key', 32)->unique();
                $table->timestamp('checked_at')->nullable();
                $table->timestamp('succeeded_at')->nullable();
                // Set while a list that just became empty waits for a second check.
                $table->timestamp('emptied_at')->nullable();
                $table->unsignedInteger('open_count')->default(0);
                $table->string('error')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('job_listing_sources');
        Schema::dropIfExists('job_listings');
    }
};
