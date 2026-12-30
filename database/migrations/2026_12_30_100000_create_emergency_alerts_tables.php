<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('emergency_alert_sources', function (Blueprint $table) {
            $table->id();
            $table->string('source_key', 64)->unique();
            $table->string('name', 160);
            $table->string('portal_url', 500);
            $table->string('feed_url', 500);
            $table->timestamp('last_attempted_at')->nullable();
            $table->timestamp('last_succeeded_at')->nullable();
            $table->timestamp('last_failed_at')->nullable();
            $table->unsignedInteger('consecutive_failures')->default(0);
            $table->unsignedSmallInteger('last_http_status')->nullable();
            $table->string('last_etag', 255)->nullable();
            $table->string('last_modified_header', 255)->nullable();
            $table->text('last_error')->nullable();
            $table->unsignedInteger('last_items_seen')->default(0);
            $table->unsignedInteger('last_items_ingested')->default(0);
            $table->unsignedInteger('last_items_skipped')->default(0);
            $table->timestamps();
        });

        Schema::create('emergency_alerts', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 96)->unique();
            $table->string('identifier', 255)->unique();
            $table->string('source_key', 64)->default('climweb_syria')->index();
            $table->string('source_guid', 255)->nullable();
            $table->string('source_xml_url', 500)->nullable();
            $table->string('source_web_url', 1000)->nullable();
            $table->char('content_hash', 64)->nullable();

            // CAP update/cancel chain tracking (preserves full historical versions)
            $table->string('chain_key', 255)->index();
            $table->foreignId('superseded_by_id')->nullable()->constrained('emergency_alerts')->nullOnDelete();
            $table->foreignId('cancelled_by_id')->nullable()->constrained('emergency_alerts')->nullOnDelete();
            $table->boolean('is_latest_in_chain')->default(true)->index();

            // CAP 1.2 alert envelope
            $table->string('sender', 255);
            $table->string('sender_name', 255)->nullable();
            $table->timestamp('sent_at')->index();
            $table->string('status', 32)->default('Actual')->index();
            $table->string('msg_type', 32)->default('Alert')->index();
            $table->string('scope', 32)->default('Public')->index();
            $table->text('references_raw')->nullable();
            $table->json('referenced_identifiers')->nullable();

            // CAP 1.2 primary info block (Arabic preferred)
            $table->string('language', 32)->default('ar');
            $table->string('category', 32)->default('Other')->index();
            $table->json('categories')->nullable();
            $table->string('event', 255);
            $table->string('event_code', 64)->nullable();
            $table->json('response_types')->nullable();
            $table->string('urgency', 32)->default('Unknown')->index();
            $table->string('severity', 32)->default('Unknown')->index();
            $table->string('certainty', 32)->default('Unknown');
            $table->text('audience')->nullable();
            $table->string('headline', 500);
            $table->text('description')->nullable();
            $table->text('instruction')->nullable();
            $table->string('contact', 255)->nullable();

            // Timing window (stored in UTC, displayed in Asia/Damascus)
            $table->timestamp('effective_at')->nullable()->index();
            $table->timestamp('onset_at')->nullable()->index();
            $table->timestamp('expires_at')->nullable()->index();

            // Geography & geometry
            $table->json('areas')->nullable();
            $table->json('geojson')->nullable();
            $table->json('governorates')->nullable();
            $table->boolean('is_nationwide')->default(false)->index();
            $table->string('area_summary', 500)->nullable();
            $table->decimal('centroid_lat', 10, 6)->nullable();
            $table->decimal('centroid_lng', 10, 6)->nullable();
            $table->json('bbox')->nullable();

            // Archival & search support
            $table->longText('raw_xml')->nullable();
            $table->text('search_fold')->nullable();
            $table->timestamp('ingested_at')->nullable();
            $table->timestamps();

            $table->index(['is_latest_in_chain', 'expires_at', 'sent_at'], 'emergency_alerts_active_lookup_idx');
            $table->index(['chain_key', 'sent_at'], 'emergency_alerts_chain_timeline_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('emergency_alerts');
        Schema::dropIfExists('emergency_alert_sources');
    }
};
