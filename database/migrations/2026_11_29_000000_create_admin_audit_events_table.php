<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Append-only trail of every successful write to the admin JSON API.
     *
     * The agent trail (mcp_tool_calls) already answers "who changed this, and
     * with what credential" for MCP; this answers it for the browser admin
     * pages and first-party Bearer clients. Like that table, user_id and
     * token_id are nullable and unconstrained so a row outlives the user or
     * token it names.
     *
     * Additive only, so the previous release keeps running during a blue/green
     * switch (ADR-0003).
     */
    public function up(): void
    {
        Schema::create('admin_audit_events', function (Blueprint $table) {
            $table->id();

            $table->foreignId('user_id')->nullable()->index();
            $table->string('channel', 16);
            $table->foreignId('token_id')->nullable()->index();

            $table->string('action')->index();
            $table->string('method', 8);
            $table->string('path');
            $table->json('route_parameters')->nullable();
            $table->json('input')->nullable();
            $table->unsignedSmallInteger('status');

            $table->string('ip', 45)->nullable();
            $table->string('user_agent')->nullable();

            $table->timestamp('created_at')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('admin_audit_events');
    }
};
