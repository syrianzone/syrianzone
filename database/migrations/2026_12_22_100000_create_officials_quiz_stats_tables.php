<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('officials_quiz_question_stats', function (Blueprint $table) {
            $table->string('mode', 20);
            $table->string('round', 20);
            $table->string('official_slug', 160);
            $table->unsignedBigInteger('correct_count')->default(0);
            $table->unsignedBigInteger('wrong_count')->default(0);

            $table->primary(['mode', 'round', 'official_slug'], 'officials_quiz_q_stats_pk');
            $table->index(['round', 'official_slug'], 'officials_quiz_q_stats_round_slug_idx');
        });

        Schema::create('officials_quiz_mode_stats', function (Blueprint $table) {
            $table->string('mode', 20)->primary();
            $table->unsignedBigInteger('runs_count')->default(0);
            $table->unsignedBigInteger('correct_sum')->default(0);
            $table->unsignedBigInteger('total_sum')->default(0);
            $table->unsignedBigInteger('percentage_sum')->default(0);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('officials_quiz_mode_stats');
        Schema::dropIfExists('officials_quiz_question_stats');
    }
};
