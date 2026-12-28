<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What official channels announced that changes a place in Syria, one row per
 * story. Posts about the same thing are one story: `details.steps` holds them
 * in order. The first rows come from resources/data/news-stories.json.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('news_stories')) {
            Schema::create('news_stories', function (Blueprint $table) {
                $table->id();
                // The newest official post that tells the story.
                $table->string('link')->unique();
                $table->dateTime('told_at')->index();
                $table->text('title');
                $table->text('short')->nullable();
                $table->string('reach', 16);
                $table->string('thing', 16);
                $table->string('state', 16);
                $table->json('details');
                // Set by an editor who takes the story off the page.
                $table->dateTime('hidden_at')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('news_stories');
    }
};
