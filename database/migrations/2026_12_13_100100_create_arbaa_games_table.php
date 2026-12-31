<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Online «الأربعة تربح» games. The whole board is `moves` (the columns
 * played, as the digits 1-7), the same string the offline share link carries.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('arbaa_games', function (Blueprint $table) {
            $table->id();
            $table->string('code', 8)->unique();
            $table->foreignId('player_one_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('player_two_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('status', 16)->index();
            $table->string('pace', 8);
            $table->unsignedInteger('turn_seconds');
            $table->string('moves', 42)->default('');
            $table->unsignedTinyInteger('turn')->default(1);
            $table->unsignedTinyInteger('winner')->nullable();
            $table->string('end_reason', 16)->nullable();
            $table->json('winning_line')->nullable();
            $table->boolean('rated')->default(false);
            $table->integer('rating_change_one')->nullable();
            $table->integer('rating_change_two')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamp('turn_deadline_at')->nullable()->index();
            $table->timestamp('finished_at')->nullable();
            $table->timestamps();

            $table->index(['player_one_id', 'status']);
            $table->index(['player_two_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('arbaa_games');
    }
};
