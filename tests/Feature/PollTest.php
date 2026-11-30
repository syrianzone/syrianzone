<?php

use App\Models\Ballot;
use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\Poll;
use App\Models\User;
use App\Services\VotingService;
use Illuminate\Support\Str;

test('the json list is public: active polls only, whoever asks', function () {
    // /api/v1/polls is the public list. Editors see unlaunched polls on the
    // polls page instead (canViewInactive()), not in this JSON.
    Poll::factory()->create(['is_active' => true]);
    Poll::factory()->create(['is_active' => false]);

    $this->getJson('/api/v1/polls')->assertOk()->assertJsonCount(1, 'data');

    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['polls.edit']]);
    $this->actingAs($editor)->getJson('/api/v1/polls')->assertJsonCount(1, 'data');
});

test('the polls page shows unlaunched polls to a polls editor only', function () {
    // role pinned: the factory default is 'admin', which would make this vacuous.
    Poll::factory()->create(['is_active' => true]);
    Poll::factory()->create(['is_active' => false]);

    $reader = User::factory()->create(['role' => 'user', 'permissions' => []]);
    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['polls.edit']]);

    $this->actingAs($reader)->get('/polls')->assertInertia(
        fn ($page) => $page->component('Polls/Index')->count('polls', 1)
    );
    $this->actingAs($editor)->get('/polls')->assertInertia(
        fn ($page) => $page->component('Polls/Index')->count('polls', 2)
    );
});

test('can show poll by slug', function () {
    $poll = Poll::factory()->create(['slug' => 'test-poll']);

    $this->getJson('/api/v1/polls/test-poll')
        ->assertOk()
        ->assertJsonPath('data.slug', 'test-poll');
});

test('can show poll by id', function () {
    $poll = Poll::factory()->create();

    $this->getJson("/api/v1/polls/{$poll->id}")
        ->assertOk()
        ->assertJsonPath('data.id', $poll->id);
});

test('authenticated user can create poll', function () {
    // create poll is gated on polls.create by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.create'])->create())
        ->postJson('/api/v1/admin/polls', ['title' => 'New Poll', 'slug' => 'new-poll'])
        ->assertCreated()
        ->assertJsonPath('data.slug', 'new-poll');

    $this->assertDatabaseHas('polls', ['slug' => 'new-poll']);
});

test('unauthenticated user cannot create poll', function () {
    $this->postJson('/api/v1/admin/polls', ['title' => 'New Poll', 'slug' => 'new-poll'])
        ->assertUnauthorized();
});

test('authenticated user can update poll', function () {
    $poll = Poll::factory()->create();

    // update poll is gated on polls.edit by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.edit'])->create())
        ->putJson("/api/v1/admin/polls/{$poll->id}", ['title' => 'Updated'])
        ->assertOk()
        ->assertJsonPath('data.title', 'Updated');
});

test('authenticated user can delete poll', function () {
    $poll = Poll::factory()->create();

    // delete poll is gated on polls.delete by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.delete'])->create())
        ->deleteJson("/api/v1/admin/polls/{$poll->id}")
        ->assertOk()->assertJsonPath('data', null);

    $this->assertDatabaseMissing('polls', ['id' => $poll->id]);
});

test('can get leaderboard', function () {
    $poll = Poll::factory()->create(['slug' => 'test']);
    $group = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'key' => 'ministers']);
    Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $group->id]);

    $this->getJson('/api/v1/polls/test/leaderboard')
        ->assertOk()
        ->assertJsonPath('data.poll.slug', 'test');
});

test('can submit vote', function () {
    $poll = Poll::factory()->create(['slug' => 'test']);
    $candidate1 = Candidate::factory()->create(['poll_id' => $poll->id]);
    $candidate2 = Candidate::factory()->create(['poll_id' => $poll->id]);
    $candidate3 = Candidate::factory()->create(['poll_id' => $poll->id]);

    $this->postJson('/api/v1/polls/'.'test'.'/ballots', [
        'deviceId' => 'test-device-123',
        'tiers' => [
            'S' => [['candidateId' => $candidate1->id, 'pos' => 0]],
            'A' => [['candidateId' => $candidate2->id, 'pos' => 0]],
            'B' => [['candidateId' => $candidate3->id, 'pos' => 0]],
        ],
    ])->assertOk()->assertExactJson(['data' => null]);

    $this->assertDatabaseHas('ballots', ['poll_id' => $poll->id]);
});

test('vote requires minimum 3 selections', function () {
    $poll = Poll::factory()->create(['slug' => 'test']);
    $candidate = Candidate::factory()->create(['poll_id' => $poll->id]);

    $this->postJson('/api/v1/polls/'.'test'.'/ballots', [
        'deviceId' => 'test-device-123',
        'tiers' => ['S' => [['candidateId' => $candidate->id]]],
    ])->assertStatus(422)
        ->assertJsonPath('message', 'يجب اختيار 3 مرشحين على الأقل.');
});

test('voting is rate limited', function () {
    $poll = Poll::factory()->create(['slug' => 'test']);
    $candidate1 = Candidate::factory()->create(['poll_id' => $poll->id]);
    $candidate2 = Candidate::factory()->create(['poll_id' => $poll->id]);
    $candidate3 = Candidate::factory()->create(['poll_id' => $poll->id]);
    $payload = [
        'pollSlug' => 'test',
        'deviceId' => 'device',
        'tiers' => [
            'S' => [['candidateId' => $candidate1->id, 'pos' => 0]],
            'A' => [['candidateId' => $candidate2->id, 'pos' => 0]],
            'B' => [['candidateId' => $candidate3->id, 'pos' => 0]],
        ],
    ];

    for ($i = 0; $i < 11; $i++) {
        $payload['deviceId'] = "device-{$i}";
        $response = $this->postJson('/api/v1/polls/test/ballots', $payload);
    }

    $response->assertStatus(429)->assertJsonPath('message', 'لقد وصلت إلى حد التصويت المسموح. يرجى المحاولة بعد قليل.')->assertJsonMissingPath('error');
});

test('a ballot names its poll in the path, and the legacy poll routes are gone', function () {
    $poll = Poll::factory()->create(['slug' => 'path-poll']);
    [$one, $two, $three] = Candidate::factory()->count(3)->create(['poll_id' => $poll->id]);
    $ballot = ['deviceId' => 'device-path', 'tiers' => [
        'S' => [['candidateId' => $one->id, 'pos' => 0]],
        'A' => [['candidateId' => $two->id, 'pos' => 0]],
        'B' => [['candidateId' => $three->id, 'pos' => 0]],
    ]];

    $this->postJson('/api/v1/polls/path-poll/ballots', $ballot)->assertOk();

    // One path per poll endpoint: the unversioned and body-addressed copies are gone.
    $this->getJson('/api/polls')->assertNotFound();
    $this->getJson('/api/polls/path-poll')->assertNotFound();
    $this->getJson('/api/polls/path-poll/leaderboard')->assertNotFound();
    $this->postJson('/api/submit', ['pollSlug' => 'path-poll', ...$ballot])->assertNotFound();
    $this->postJson('/api/v1/polls/ballots', ['pollSlug' => 'path-poll', ...$ballot])->assertStatus(405);
});

test('the public poll hides disabled categories and archived candidates, an editor sees them', function () {
    $poll = Poll::factory()->create(['slug' => 'roster']);
    $hidden = CandidateGroup::create(['poll_id' => $poll->id, 'name' => 'مخفية', 'sort_order' => 1, 'is_active' => false]);
    Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $hidden->id]);
    Candidate::factory()->create(['poll_id' => $poll->id, 'status' => 'archived']);
    Candidate::factory()->create(['poll_id' => $poll->id]);

    $public = $this->getJson('/api/v1/polls/roster')->assertOk();
    expect($public->json('included.groups'))->toBe([])
        ->and($public->json('included.candidates'))->toHaveCount(1);

    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['polls.edit']]);
    $edited = $this->actingAs($editor)->getJson('/api/v1/polls/roster?include_archived=1')->assertOk();
    expect($edited->json('included.groups'))->toHaveCount(1)
        ->and($edited->json('included.candidates'))->toHaveCount(3);
});

test('a bearer polls editor gets the full roster, like a session', function () {
    $poll = Poll::factory()->create(['slug' => 'bearer-roster']);
    $hidden = CandidateGroup::create(['poll_id' => $poll->id, 'name' => 'مخفية', 'sort_order' => 1, 'is_active' => false]);
    Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $hidden->id]);

    $token = User::factory()->create(['role' => 'user', 'permissions' => ['polls.edit']])
        ->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)->getJson('/api/v1/polls/bearer-roster')
        ->assertOk()
        ->assertJsonCount(1, 'included.groups');
});

/**
 * A poll with three candidates, and a ballot ranking them.
 *
 * @return array{0: Poll, 1: array<string, mixed>}
 */
function pollWithBallot(array $pollAttributes = []): array
{
    $poll = Poll::factory()->create($pollAttributes);
    $ids = Candidate::factory()->count(3)->create(['poll_id' => $poll->id])->pluck('id');

    return [$poll, ['deviceId' => 'device-one', 'tiers' => [
        'S' => [['candidateId' => $ids[0], 'pos' => 0], ['candidateId' => $ids[1], 'pos' => 1]],
        'A' => [], 'B' => [['candidateId' => $ids[2], 'pos' => 0]], 'C' => [], 'D' => [], 'F' => [],
    ]]];
}

test('a poll that is not running takes no ballots', function () {
    [$poll, $ballot] = pollWithBallot(['slug' => 'closed', 'is_active' => false]);

    $this->postJson('/api/v1/polls/closed/ballots', $ballot)
        ->assertStatus(409)
        ->assertJsonPath('message', 'التصويت في هذا الاستطلاع مغلق حالياً.');

    $this->assertDatabaseCount('ballots', 0);
    $this->assertDatabaseCount('daily_scores', 0);
});

test('a malformed ballot is a validation error, never a server error', function (Closure $tiers) {
    [, $ballot] = pollWithBallot(['slug' => 'shape']);

    $this->postJson('/api/v1/polls/shape/ballots', ['deviceId' => 'device-one', 'tiers' => $tiers($ballot['tiers'])])
        ->assertStatus(422)
        ->assertJsonPath('errors', fn (array $errors) => str_starts_with((string) array_key_first($errors), 'tiers'));

    $this->assertDatabaseCount('ballots', 0);
})->with([
    'a tier that is text' => [fn (array $tiers) => [...$tiers, 'S' => 'abc']],
    'an item that is text' => [fn (array $tiers) => [...$tiers, 'S' => ['abc']]],
    'an item without a candidate' => [fn (array $tiers) => [...$tiers, 'A' => [['pos' => 0]]]],
    'a candidate id that is not a uuid' => [fn (array $tiers) => [...$tiers, 'A' => [['candidateId' => 'abc']]]],
    'a candidate id that is a list' => [fn (array $tiers) => [...$tiers, 'A' => [['candidateId' => ['x']]]]],
    'a position that is text' => [fn (array $tiers) => [...$tiers, 'S' => [['candidateId' => $tiers['S'][0]['candidateId'], 'pos' => 'first']]]],
    'a tier that does not exist' => [fn (array $tiers) => [...$tiers, 'Z' => []]],
    'a tier keyed like a map' => [fn (array $tiers) => [...$tiers, 'S' => ['x' => $tiers['S'][0]]]],
]);

test('a signed-in voter is counted by account, whatever device id is sent', function () {
    [$poll, $ballot] = pollWithBallot(['slug' => 'accounts']);
    $user = User::factory()->create();

    $this->actingAs($user)->postJson('/api/v1/polls/accounts/ballots', $ballot)->assertOk();
    $this->actingAs($user)->postJson('/api/v1/polls/accounts/ballots', [...$ballot, 'deviceId' => 'another-device'])
        ->assertStatus(422)
        ->assertJsonPath('message', 'لقد صوّتت اليوم بالفعل.');

    expect(Ballot::where('poll_id', $poll->id)->pluck('voter_key')->all())->toBe([accountVoterKey($user)]);
});

function accountVoterKey(User $user): string
{
    return hash_hmac('sha256', 'poll-voter:user:'.$user->id, (string) config('app.key'));
}

test('a guest cannot take an account\'s ballot for the day by naming it as the device', function () {
    [$poll, $ballot] = pollWithBallot(['slug' => 'forged']);
    // An id long enough that `user:<id>` passes the device id's length rule.
    $user = User::factory()->create(['id' => 1234567]);

    foreach (['user:'.$user->id, 'poll-voter:user:'.$user->id] as $forged) {
        $this->postJson('/api/v1/polls/forged/ballots', [...$ballot, 'deviceId' => $forged])->assertOk();
    }

    $this->actingAs($user)->postJson('/api/v1/polls/forged/ballots', $ballot)->assertOk();
    expect(Ballot::where('poll_id', $poll->id)->count())->toBe(3);
});

test('the tier list pages are not found while the core poll is not running, except by a polls editor', function () {
    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => false]);

    $this->get('/tierlist')->assertNotFound();
    $this->get('/tierlist/leaderboard')->assertNotFound();

    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['polls.edit']]);
    $this->actingAs($editor)->get('/tierlist')->assertOk();
    $this->actingAs($editor)->get('/tierlist/leaderboard')->assertOk();

    $poll->update(['is_active' => true]);
    $this->actingAs(User::factory()->create(['role' => 'user', 'permissions' => []]))->get('/tierlist')->assertOk();
});

test('a mobile token votes as its account', function () {
    [$poll, $ballot] = pollWithBallot(['slug' => 'tokens']);
    $user = User::factory()->create();

    $this->withToken($user->createToken('Phone', ['mobile'])->plainTextToken)
        ->postJson('/api/v1/polls/tokens/ballots', $ballot)->assertOk();

    expect(Ballot::where('poll_id', $poll->id)->value('voter_key'))->toBe(accountVoterKey($user));
});

test('one address is held to a daily number of guest ballots per poll, and an account still gets through', function () {
    [$poll, $ballot] = pollWithBallot(['slug' => 'address', 'timezone' => 'UTC']);
    [$otherPoll, $otherBallot] = pollWithBallot(['slug' => 'other-address', 'timezone' => 'UTC']);
    $address = hash('sha256', '127.0.0.1');
    $today = now('UTC')->startOfDay();

    $rows = [];
    foreach (range(1, VotingService::BALLOTS_PER_ADDRESS_PER_DAY) as $i) {
        $rows[] = ['id' => (string) Str::uuid(), 'poll_id' => $poll->id, 'vote_day' => $today, 'voter_key' => 'voter-'.$i, 'ip_hash' => $address];
    }
    // Yesterday's ballots from the address do not count toward today.
    $rows[] = ['id' => (string) Str::uuid(), 'poll_id' => $otherPoll->id, 'vote_day' => $today->copy()->subDay(), 'voter_key' => 'old', 'ip_hash' => $address];
    Ballot::insert($rows);

    $this->postJson('/api/v1/polls/address/ballots', $ballot)
        ->assertStatus(429)
        ->assertJsonPath('message', 'وصل عدد الأصوات من شبكتك إلى الحد اليومي. سجّل الدخول لتصوّت بحسابك، أو حاول غداً.');

    // The cap is per poll, and an account is not stopped by it.
    $this->postJson('/api/v1/polls/other-address/ballots', $otherBallot)->assertOk();
    $this->actingAs(User::factory()->create())->postJson('/api/v1/polls/address/ballots', $ballot)->assertOk();
});

test('a very long User-Agent is cut, not stored whole', function () {
    [$poll, $ballot] = pollWithBallot(['slug' => 'agent']);

    $this->withHeader('User-Agent', str_repeat('A', 5000))
        ->postJson('/api/v1/polls/agent/ballots', $ballot)->assertOk();

    expect(strlen(Ballot::where('poll_id', $poll->id)->value('user_agent')))->toBe(512);
});
