<?php

use App\Models\ChessGame;
use App\Models\User;

beforeEach(function () {
    $this->freezeSecond();
    $this->white = User::factory()->create();
    $this->black = User::factory()->create();
    $this->game = ChessGame::factory()->create([
        'creator_id' => $this->white->id,
        'white_id' => $this->white->id,
        'black_id' => $this->black->id,
        'status' => ChessGame::ACTIVE,
        'turn_started_ms' => now()->getTimestampMs(),
        'turn_deadline_at' => now()->addSeconds(ChessGame::FIRST_MOVE_SECONDS),
    ]);
    $this->path = "/api/v1/chess/games/{$this->game->code}/reactions";
});

it('allows only the two players to see or send reactions', function () {
    $this->getJson($this->path)->assertUnauthorized();
    $this->postJson($this->path, ['reaction' => 'nice'])->assertUnauthorized();

    $this->actingAs(User::factory()->create(), 'sanctum');
    $this->getJson($this->path)->assertForbidden();
    $this->postJson($this->path, ['reaction' => 'nice'])->assertForbidden();
    $this->getJson('/api/v1/chess/games/zzzzzzzz/reactions')->assertNotFound();
});

it('accepts only preset reactions and refuses extra fields', function () {
    $this->actingAs($this->white, 'sanctum');
    foreach ([null, '   ', 'كلمة', 'GG', 1, ['wow']] as $reaction) {
        $this->postJson($this->path, ['reaction' => $reaction])->assertUnprocessable()->assertJsonValidationErrors('reaction');
    }
    $this->postJson($this->path, ['reaction' => 'wow', 'text' => 'أهلاً'])->assertUnprocessable();
    $this->postJson($this->path, ['reaction' => 'wow', 'side' => 'b'])->assertUnprocessable();
    $this->getJson($this->path)->assertOk()->assertExactJson(['data' => []]);
});

it('assigns the authenticated side and keeps both reactions private to the match for five seconds', function () {
    $first = $this->actingAs($this->white, 'sanctum')->postJson($this->path, ['reaction' => 'good_luck'])
        ->assertCreated()->assertHeader('Cache-Control', 'no-store, private')->json('data');
    expect($first)->toBe([
        'id' => $first['id'],
        'side' => 'w',
        'reaction' => 'good_luck',
        'expires_at' => now()->addSeconds(5)->toISOString(),
    ])->and($first['id'])->toBeString()->not->toBeEmpty();

    $reply = $this->actingAs($this->black, 'sanctum')->postJson($this->path, ['reaction' => 'thanks'])
        ->assertCreated()->assertJsonPath('data.side', 'b')->json('data');
    $this->getJson($this->path)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertExactJson(['data' => [$first, $reply]]);

    $other = ChessGame::factory()->create(['black_id' => $this->black->id, 'status' => ChessGame::ACTIVE]);
    $this->getJson("/api/v1/chess/games/{$other->code}/reactions")->assertOk()->assertExactJson(['data' => []]);

    $this->actingAs(User::factory()->create(), 'sanctum')
        ->getJson("/api/v1/chess/games/{$this->game->code}")->assertOk()
        ->assertJsonMissingPath('data.reactions')->assertJsonMissing(['reaction' => 'thanks'])
        ->assertJsonPath('data.version', $this->game->version);
    $this->travel(5)->seconds();
    $this->actingAs($this->black, 'sanctum')->getJson($this->path)->assertOk()->assertExactJson(['data' => []]);
});

it('enforces a four second cooldown and keeps only the latest reaction per side', function () {
    $this->actingAs($this->white, 'sanctum')->postJson($this->path, ['reaction' => 'nice'])->assertCreated();
    $this->travel(3)->seconds();
    $this->postJson($this->path, ['reaction' => 'wow'])->assertTooManyRequests()->assertJsonPath('code', 'too_many_requests');
    $this->travel(1)->seconds();
    $this->postJson($this->path, ['reaction' => 'wow'])->assertCreated();
    $this->getJson($this->path)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.reaction', 'wow');
});

it('limits sending to twelve per minute independently of polling', function () {
    $this->actingAs($this->white, 'sanctum');
    foreach (range(1, 12) as $i) {
        $this->postJson($this->path, ['reaction' => 'thinking'])->assertCreated();
        $this->travel(4)->seconds();
    }
    $this->postJson($this->path, ['reaction' => 'thinking'])->assertTooManyRequests();
    $this->getJson($this->path)->assertOk();
});

it('allows a brief exchange after the match and then stops showing reactions', function () {
    $this->game->update(['status' => ChessGame::FINISHED, 'finished_at' => now()]);
    $this->travel(29)->seconds();
    $this->actingAs($this->white, 'sanctum')->postJson($this->path, ['reaction' => 'gg'])->assertCreated();
    $this->actingAs($this->black, 'sanctum')->getJson($this->path)->assertOk()->assertJsonPath('data.0.reaction', 'gg');
    $this->travel(1)->seconds();
    $this->postJson($this->path, ['reaction' => 'gg'])->assertConflict();
    $this->getJson($this->path)->assertOk()->assertExactJson(['data' => []]);
});

it('prevents reactions before the match begins', function (string $status) {
    $this->game->update(['status' => $status, 'black_id' => null]);
    $this->actingAs($this->white, 'sanctum')->getJson($this->path)->assertConflict();
    $this->postJson($this->path, ['reaction' => 'nice'])->assertConflict();
})->with([ChessGame::WAITING, ChessGame::CANCELLED]);
