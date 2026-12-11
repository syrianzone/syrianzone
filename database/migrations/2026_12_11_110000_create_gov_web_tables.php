<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('gov_web_sites')) {
            Schema::create('gov_web_sites', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->string('slug', 160)->unique();
                $table->string('name_ar', 255);
                $table->string('name_en', 255)->nullable();
                $table->string('url', 2048);
                $table->string('canonical_host', 255)->index();
                $table->string('category', 40)->index();
                $table->string('official_entity_id', 255)->nullable()->index();
                $table->string('gov_app_id', 255)->nullable()->index();
                $table->string('ministry_slug', 100)->nullable()->index();
                $table->boolean('is_gov_sy')->default(false)->index();
                $table->boolean('is_active')->default(true)->index();
                $table->json('manual_checks')->nullable();
                $table->uuid('latest_audit_id')->nullable()->index();
                $table->unsignedTinyInteger('latest_score')->nullable()->index();
                $table->unsignedTinyInteger('latest_automated_score')->nullable();
                $table->string('latest_health_status', 32)->default('unchecked')->index();
                $table->unsignedSmallInteger('latest_http_status')->nullable();
                $table->unsignedInteger('latest_response_time_ms')->nullable();
                $table->timestamp('latest_checked_at')->nullable();
                $table->text('notes_ar')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('gov_web_audits')) {
            Schema::create('gov_web_audits', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('site_id')->index();
                $table->string('run_month', 7)->index();
                $table->timestamp('checked_at')->index();
                $table->string('vantage', 32)->default('external');
                $table->string('health_status', 32)->index();
                $table->unsignedSmallInteger('http_status')->nullable();
                $table->string('final_url', 2048)->nullable();
                $table->unsignedInteger('response_time_ms')->nullable();
                $table->boolean('tls_valid')->nullable();
                $table->date('tls_expires_at')->nullable();
                $table->unsignedTinyInteger('overall_score')->default(0);
                $table->unsignedTinyInteger('automated_score')->default(0);
                $table->json('axis_scores');
                $table->json('rule_results');
                $table->unsignedInteger('axe_violations_count')->nullable();
                $table->json('axe_summary')->nullable();
                $table->json('soft_404_flags')->nullable();
                $table->string('scanner_version', 40)->default('1.0.0');
                $table->text('notes_ar')->nullable();
                $table->timestamps();

                $table->foreign('site_id')
                    ->references('id')
                    ->on('gov_web_sites')
                    ->onDelete('cascade');

                $table->index(['site_id', 'checked_at']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('gov_web_audits');
        Schema::dropIfExists('gov_web_sites');
    }
};
