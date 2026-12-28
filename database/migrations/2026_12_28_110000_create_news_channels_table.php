<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** How far news-map:sync has read each official channel. */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('news_channels')) {
            Schema::create('news_channels', function (Blueprint $table) {
                $table->id();
                $table->string('name')->unique();
                $table->unsignedBigInteger('last_post')->nullable();
                // The last time it answered; an error since then is in `error`.
                $table->dateTime('read_at')->nullable();
                $table->string('error')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('news_channels');
    }
};
