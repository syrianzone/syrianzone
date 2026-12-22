<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * One row per browser that asked for notifications (docs/modules/pwa.md). No
 * account is linked: most visitors have none.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('push_subscriptions', function (Blueprint $table) {
            $table->id();
            // sha256 of the endpoint, which is too long for a unique index.
            $table->char('endpoint_hash', 64)->unique();
            $table->text('endpoint');
            $table->string('public_key', 128);
            $table->string('auth_token', 64);
            // Ids from resources/data/push-topics.json.
            $table->json('topics');
            // Where to announce prayer times; null without that topic.
            $table->string('governorate', 32)->nullable()->index();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('push_subscriptions');
    }
};
