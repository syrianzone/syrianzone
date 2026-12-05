<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('aman_item_stats', function (Blueprint $table) {
            $table->string('item_id', 32)->primary();
            $table->unsignedBigInteger('safe_count')->default(0);
            $table->unsignedBigInteger('trapped_count')->default(0);
        });

        Schema::create('aman_simulator_score_stats', function (Blueprint $table) {
            $table->unsignedTinyInteger('score')->primary();
            $table->unsignedBigInteger('runs_count')->default(0);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('aman_simulator_score_stats');
        Schema::dropIfExists('aman_item_stats');
    }
};
