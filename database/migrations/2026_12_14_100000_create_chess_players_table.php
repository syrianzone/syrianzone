<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Online «شطرنج» ratings: one row per account that played chess, with its Elo
 * rating and record. The public handle is the account's games handle, kept in
 * arbaa_players (one handle per account across the online games).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('chess_players', function (Blueprint $table) {
            $table->foreignId('user_id')->primary()->constrained('users')->cascadeOnDelete();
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
        Schema::dropIfExists('chess_players');
    }
};
