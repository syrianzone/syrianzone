<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Online «الأربعة تربح» players: the public handle a signed-in account plays
 * under, its Elo rating and its record. One row per account, created when the
 * account picks a handle.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('arbaa_players', function (Blueprint $table) {
            $table->foreignId('user_id')->primary()->constrained('users')->cascadeOnDelete();
            $table->string('handle', 20);
            // The handle lowercased: handles are unique case-insensitively.
            $table->string('handle_key', 20)->unique();
            $table->integer('rating')->default(1200);
            $table->unsignedInteger('wins')->default(0);
            $table->unsignedInteger('losses')->default(0);
            $table->unsignedInteger('draws')->default(0);
            $table->unsignedInteger('games')->default(0);
            $table->timestamps();

            $table->index(['rating', 'wins']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('arbaa_players');
    }
};
