<?php

use App\Models\NewsChannel;
use App\Models\NewsStory;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

function storyRow(int $post, string $title): NewsStory
{
    return NewsStory::create([
        'link' => "https://t.me/AleppoGov1/{$post}", 'told_at' => "2026-12-01 0{$post}:00:00", 'title' => $title, 'reach' => 'governorate', 'thing' => 'road', 'state' => 'open',
        'details' => ['places' => [['name' => 'حلب', 'governorate' => 'aleppo', 'at' => [37.15, 36.2]]]],
    ]);
}

beforeEach(function () {
    $this->road = storyRow(1, 'افتتاح طريق المطار');
    storyRow(2, 'افتتاح مدرسة في عفرين');
});

test('a superadmin finds a story by its words or its link, and sees which channels fail', function () {
    NewsChannel::create(['name' => 'AleppoGov1', 'last_post' => 2, 'error' => 'HTTP 502']);
    $this->actingAs(User::factory()->create(['role' => 'superadmin']));

    $this->get('/admin/news-map')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('Admin/NewsMap/Index')
        ->has('stories', 2)->where('stories.0.title', 'افتتاح مدرسة في عفرين')->where('failing.0', ['name' => 'AleppoGov1', 'error' => 'HTTP 502']));
    foreach (['المطار', 't.me/AleppoGov1/1'] as $words) {
        $this->get('/admin/news-map?'.http_build_query(['q' => $words]))->assertInertia(fn (AssertableInertia $page) => $page->has('stories', 1)->where('stories.0.id', $this->road->id));
    }
    $this->get('/admin/news-map?q=%25')->assertInertia(fn (AssertableInertia $page) => $page->has('stories', 0));
});

test('a story is found by the link of any post that told it', function () {
    $this->road->update(['details' => [...$this->road->details, 'steps' => [['link' => 'https://t.me/AleppoGov1/900', 'told_at' => '2026-11-30T10:00:00+03:00', 'state' => 'started', 'title' => 'بدء العمل']]]]);
    $this->actingAs(User::factory()->create(['role' => 'superadmin']))->get('/admin/news-map?'.http_build_query(['q' => 'https://t.me/AleppoGov1/900']))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('stories', 1)->where('stories.0.id', $this->road->id));
});

test('a hidden story leaves the public answer and comes back', function () {
    $this->actingAs(User::factory()->create(['role' => 'superadmin']));
    $titles = fn (): array => array_column($this->getJson('/api/v1/news-stories')->json('data'), 'title');

    $this->putJson("/api/v1/admin/news-stories/{$this->road->id}", ['hidden' => true])->assertOk()->assertJsonPath('data.hidden', true);
    expect($titles())->toBe(['افتتاح مدرسة في عفرين']);
    $this->get('/admin/news-map?hidden=1')->assertInertia(fn (AssertableInertia $page) => $page->has('stories', 1)->where('stories.0.hidden', true));

    $this->putJson("/api/v1/admin/news-stories/{$this->road->id}", ['hidden' => false])->assertOk();
    expect($titles())->toHaveCount(2);
    $this->putJson("/api/v1/admin/news-stories/{$this->road->id}", [])->assertUnprocessable();
});

test('nobody else reaches it', function () {
    $this->get('/admin/news-map')->assertRedirect();
    $this->actingAs(User::factory()->create(['role' => 'user']));
    $this->get('/admin/news-map')->assertForbidden();
    $this->putJson("/api/v1/admin/news-stories/{$this->road->id}", ['hidden' => true])->assertForbidden();
    expect($this->road->fresh()->hidden_at)->toBeNull();
});
