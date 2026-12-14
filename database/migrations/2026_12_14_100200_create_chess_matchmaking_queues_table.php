<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The waiting games themselves live in chess_games. These stable rows
        // let two simultaneous searches lock the same queue even when empty.
        Schema::create('chess_matchmaking_queues', function (Blueprint $table) {
            $table->string('pace', 8)->primary();
        });
        DB::table('chess_matchmaking_queues')->insert([['pace' => 'blitz'], ['pace' => 'rapid']]);
    }

    public function down(): void
    {
        Schema::dropIfExists('chess_matchmaking_queues');
    }
};
