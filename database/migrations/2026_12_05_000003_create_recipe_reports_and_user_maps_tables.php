<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('recipe_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('reportable_type', 64);
            $table->unsignedBigInteger('reportable_id');
            $table->string('type', 32);
            $table->text('message');
            $table->string('status', 32)->default('pending');
            $table->text('admin_note')->nullable();
            $table->text('admin_reply')->nullable();
            $table->unsignedBigInteger('legacy_id')->nullable()->unique();
            $table->timestamps();

            $table->index(['reportable_type', 'reportable_id']);
            $table->index(['status', 'type', 'created_at']);
        });

        Schema::create('wasfatna_user_maps', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('legacy_user_id')->unique();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('matched_by', 32);
            $table->timestamps();

            $table->index('user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wasfatna_user_maps');
        Schema::dropIfExists('recipe_reports');
    }
};
