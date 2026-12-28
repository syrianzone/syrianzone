<?php

use App\Models\NewsChannel;
use App\Models\NewsStory;
use App\Services\NewsMap\ChannelPage;
use App\Services\NewsMap\JardSync;
use App\Services\NewsMap\NewsStories;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Sleep;

/** The channel's own words begin with a slogan: our reader alone leaves this out. */
const LIGHT_IS_BACK = "من العتمة إلى النور.. الحياة تعود إلى حي السكري بعد سنوات من الانقطاع\n\n#محافظة_حلب";

/** @param list<array<string, mixed>> $posts */
function jardAnswers(array $posts, bool $more = false): array
{
    return ['data' => $posts, 'meta' => ['has_more' => $more]];
}

/** @param array<string, mixed> $with @return array<string, mixed> */
function jardPost(array $with = []): array
{
    return [
        'id' => 501, 'telegram_url' => 'https://t.me/AleppoGov1/13765', 'timestamp' => '25.08.2026 19:02:48 UTC+03:00', 'title' => 'إعادة تأهيل الشبكة الكهربائية وعودة النور إلى حي السكري في حلب',
        'content' => '**'.LIGHT_IS_BACK.'**', 'category' => '04', 'governorates' => ['aleppo'], 'cities_and_zones' => ['حي السكري', 'حلب', 'جسر الحج'], ...$with,
    ];
}

/** @param list<array{id: int, told_at: CarbonImmutable, text: string, address: null}>|RuntimeException $answer */
function aleppoSays(array|RuntimeException $answer): void
{
    $page = Mockery::mock(ChannelPage::class);
    $page->shouldReceive('after')->with('AleppoGov1', 13764)->andReturnUsing(fn (): array => $answer instanceof RuntimeException ? throw $answer : $answer);
    $page->shouldReceive('after')->andReturn([]);
    app()->instance(ChannelPage::class, $page);
}

beforeEach(function () {
    Sleep::fake();
    config(['services.jard.key' => 'a-test-key']);
    NewsChannel::create(['name' => 'sana_gov', 'last_post' => 1]);
    NewsChannel::create(['name' => 'AleppoGov1', 'last_post' => 13700, 'read_at' => now()]);
    NewsChannel::create(['name' => 'jard', 'last_post' => 500, 'read_at' => now()->subMinutes(20)]);
    NewsChannel::query()->where('name', 'jard')->update(['updated_at' => now()->subMinutes(20)]);
    aleppoSays([['id' => 13765, 'told_at' => CarbonImmutable::parse('2026-08-25 22:02', 'Asia/Damascus'), 'text' => LIGHT_IS_BACK, 'address' => null]]);
});

test('a post Jard makes clear is told in the words and at the time of the official channel', function () {
    Http::fake(['jard.chat/*' => Http::sequence([Http::response(jardAnswers([jardPost()])), Http::response(jardAnswers([jardPost(['id' => 502])]))])]);

    $this->artisan('news-map:sync')->expectsOutputToContain('Jard: 1 posts, 1 stories')->assertSuccessful();

    $story = NewsStory::sole();
    expect($story->only(['link', 'thing', 'state']))->toBe(['link' => 'https://t.me/AleppoGov1/13765', 'thing' => 'light', 'state' => 'open'])
        ->and($story->title)->toStartWith('من العتمة إلى النور')
        ->and($story->told_at->toDateTimeString())->toBe('2026-08-25 19:02:00')
        ->and($story->details['places'][0]['governorate'])->toBe('aleppo')
        ->and(NewsChannel::firstWhere('name', 'jard')->last_post)->toBe(501);
    Http::assertSent(fn ($request): bool => $request->hasHeader('Authorization', 'Bearer a-test-key') && (int) $request['after_id'] === 500);

    // asked again a quarter of an hour later, and told once, also when the feed says it again
    $this->artisan('news-map:sync')->doesntExpectOutputToContain('Jard')->assertSuccessful();
    $this->travel(16)->minutes();
    $this->artisan('news-map:sync')->assertSuccessful();
    expect(NewsStory::count())->toBe(1)->and(NewsChannel::firstWhere('name', 'jard')->last_post)->toBe(502);
});

test('without a key nothing is asked', function () {
    config(['services.jard.key' => null]);
    Http::fake();
    $this->artisan('news-map:sync')->assertSuccessful();
    Http::assertNothingSent();
});

test('a post that was taken down, one of another channel and one about nothing here are left out', function () {
    aleppoSays([]);
    Http::fake(['jard.chat/*' => Http::response(jardAnswers([
        jardPost(), jardPost(['id' => 502, 'telegram_url' => 'https://t.me/Sy_Defense/9']), jardPost(['id' => 503, 'title' => 'حملة تبرع بالدم في حلب', 'content' => 'حملة تبرع بالدم في حلب لدعم بنوك الدم']), ['id' => 504, 'title' => null],
    ]))]);
    $this->artisan('news-map:sync')->assertSuccessful();

    expect(NewsStory::count())->toBe(0)->and(NewsChannel::firstWhere('name', 'jard')->last_post)->toBe(504);
});

test('when Jard or the channel is down the place is kept, and the page does not look fresher than it is', function () {
    NewsChannel::firstWhere('name', 'sana_gov')->update(['read_at' => '2026-08-25 05:00:00']);
    Http::fake(['jard.chat/*' => Http::sequence([Http::response('', 503), Http::response(jardAnswers([jardPost()])), Http::response(jardAnswers([jardPost()]))])]);
    $jard = fn (): NewsChannel => NewsChannel::firstWhere('name', 'jard');

    expect(app(JardSync::class)->run()['error'])->toBe('Jard: HTTP 503')->and($jard()->last_post)->toBe(500)
        ->and(app(JardSync::class)->run())->toBeNull();   // asked too often it would only refuse again

    $this->travel(16)->minutes();
    aleppoSays(new RuntimeException('HTTP 502'));
    expect(app(JardSync::class)->run()['error'])->toBe('HTTP 502')->and($jard()->only(['last_post', 'error']))->toBe(['last_post' => 500, 'error' => 'HTTP 502']);

    // a channel that has not answered us for a day holds up nothing
    $this->travel(16)->minutes();
    NewsChannel::firstWhere('name', 'AleppoGov1')->update(['read_at' => now()->subDays(2)]);
    expect(app(JardSync::class)->run()['error'])->toBeNull()->and($jard()->last_post)->toBe(501)
        ->and(app(NewsStories::class)->readAt())->toStartWith(now('Asia/Damascus')->subDays(2)->toDateString());
});

test('a post nobody can read holds up nothing', function () {
    aleppoSays([['id' => 13765, 'told_at' => CarbonImmutable::parse('2026-08-25 22:02', 'Asia/Damascus'), 'text' => "\xff", 'address' => null]]);
    Http::fake(['jard.chat/*' => Http::response(jardAnswers([jardPost()]))]);
    $this->artisan('news-map:sync')->assertSuccessful();

    expect(NewsStory::count())->toBe(0)->and(NewsChannel::firstWhere('name', 'jard')->only(['last_post', 'error']))->toBe(['last_post' => 501, 'error' => null]);
});

test('the first reading begins at the newest post', function () {
    NewsChannel::firstWhere('name', 'jard')->delete();
    Http::fake(['jard.chat/*' => Http::sequence([Http::response(jardAnswers([jardPost(['id' => 900])], more: true)), Http::response(jardAnswers([]))])]);
    $this->artisan('news-map:sync')->assertSuccessful();

    expect(NewsChannel::firstWhere('name', 'jard')->last_post)->toBe(900)->and(NewsStory::count())->toBe(0);
});
