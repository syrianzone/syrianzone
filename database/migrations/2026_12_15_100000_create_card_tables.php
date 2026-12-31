<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Online «طرنيب» and «تركس» (App\Services\Cards\CardTables).
 *
 * card_tables: one four-seat table. `seat_0`..`seat_3` are the accounts in each
 * seat; once the table starts, an empty seat is a computer player. `state` is
 * the whole game as JSON, every hand included, so it is never sent as is:
 * App\Services\Cards\CardPresenter cuts out each viewer's own hand. `away`
 * holds, per seat, when its player ran out of time (epoch ms), so the
 * computer plays that seat until the player comes back. `due_at_ms` is when
 * the table acts by itself next (a computer's card, a timed-out turn, the next
 * deal); `due_at` is the same to the second, for the sweep's query.
 *
 * card_players: one rating and record per account and game. The public
 * handle is the account's games handle in arbaa_players.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('card_tables', function (Blueprint $table) {
            $table->id();
            $table->string('code', 8)->unique();
            $table->string('game', 16);
            $table->string('status', 16);
            $table->foreignId('creator_id')->nullable()->constrained('users')->nullOnDelete();
            foreach ([0, 1, 2, 3] as $seat) {
                $table->foreignId("seat_{$seat}")->nullable()->constrained('users')->nullOnDelete();
            }
            $table->json('options');
            $table->json('away');
            $table->longText('state')->nullable();
            $table->unsignedInteger('step')->default(0);
            $table->unsignedBigInteger('due_at_ms')->nullable();
            $table->timestamp('due_at')->nullable()->index();
            $table->boolean('rated')->default(false);
            $table->json('result')->nullable();
            $table->json('rating_changes')->nullable();
            $table->string('end_reason', 24)->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamp('started_at')->nullable();
            $table->timestamp('finished_at')->nullable();
            $table->timestamps();

            $table->index(['game', 'status', 'created_at']);
            $table->index(['creator_id', 'status']);
            foreach ([0, 1, 2, 3] as $seat) {
                $table->index(["seat_{$seat}", 'status']);
            }
        });

        Schema::create('card_players', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('game', 16);
            $table->integer('rating')->default(1200);
            $table->unsignedInteger('wins')->default(0);
            $table->unsignedInteger('losses')->default(0);
            $table->unsignedInteger('draws')->default(0);
            $table->unsignedInteger('games')->default(0);
            $table->timestamps();

            $table->unique(['user_id', 'game']);
            $table->index(['game', 'rating', 'wins']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('card_players');
        Schema::dropIfExists('card_tables');
    }
};
