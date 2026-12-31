<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Online «شطرنج» games. `moves` is the whole game as space-separated UCI
 * moves; `fen` is the position they reach (a cache: the moves are the truth).
 * Clocks are banks in milliseconds plus the moment the side to move started
 * thinking (`turn_started_ms`, epoch ms); `turn_deadline_at` is when that
 * side's time runs out, to the second, for the sweep's query.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('chess_games', function (Blueprint $table) {
            $table->id();
            $table->string('code', 8)->unique();
            $table->foreignId('creator_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('white_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('black_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('status', 16)->index();
            $table->string('pace', 8);
            $table->unsignedInteger('initial_seconds');
            $table->unsignedInteger('increment_seconds');
            $table->text('moves');
            $table->unsignedSmallInteger('ply')->default(0);
            $table->string('fen', 100);
            $table->unsignedBigInteger('white_ms');
            $table->unsignedBigInteger('black_ms');
            $table->unsignedBigInteger('turn_started_ms')->nullable();
            $table->char('draw_offer', 1)->nullable();
            $table->char('winner', 1)->nullable();
            $table->string('end_reason', 24)->nullable();
            $table->boolean('rated')->default(false);
            $table->integer('rating_change_white')->nullable();
            $table->integer('rating_change_black')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamp('turn_deadline_at')->nullable()->index();
            $table->timestamp('finished_at')->nullable();
            $table->timestamps();

            $table->index(['white_id', 'status']);
            $table->index(['black_id', 'status']);
            $table->index(['creator_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('chess_games');
    }
};
