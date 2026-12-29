<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('aman_link_cases', function (Blueprint $table) {
            $table->id();
            $table->string('scope', 8);
            $table->char('digest', 64);
            $table->text('target');
            $table->string('status', 12)->index();
            $table->string('category', 16)->nullable();
            $table->text('report_note')->nullable();
            $table->text('public_note')->nullable();
            $table->text('review_reference')->nullable();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();
            $table->unique(['scope', 'digest']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('aman_link_cases');
    }
};
