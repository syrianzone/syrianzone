<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('codex_projects', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 120)->unique();
            $table->string('name', 160);
            $table->string('name_ar', 200);
            $table->string('tagline_ar', 320);
            $table->text('description_ar');
            $table->string('category', 40)->index();
            $table->string('status', 32)->default('active')->index();

            $table->string('github_repo', 180)->nullable()->unique();
            $table->string('github_url', 2048)->nullable();
            $table->string('homepage_url', 2048)->nullable();
            $table->string('docs_url', 2048)->nullable();
            $table->string('license', 64)->nullable();
            $table->string('primary_language', 64)->nullable()->index();
            $table->json('languages')->nullable();
            $table->json('topics')->nullable();
            $table->json('maintainers')->nullable();

            $table->unsignedInteger('stars_count')->default(0);
            $table->unsignedInteger('forks_count')->default(0);
            $table->unsignedInteger('open_issues_count')->default(0);
            $table->timestamp('repo_pushed_at')->nullable();
            $table->timestamp('github_synced_at')->nullable();

            $table->boolean('looking_for_contributors')->default(false)->index();
            $table->text('contribution_guide_ar')->nullable();

            $table->boolean('is_featured')->default(false)->index();
            $table->boolean('is_own_repo')->default(true);
            $table->boolean('is_hidden')->default(false)->index();
            $table->foreignId('owner_user_id')->nullable()->constrained('users')->nullOnDelete();

            $table->unsignedInteger('sort_order')->default(0)->index();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('codex_projects');
    }
};
