<?php

use App\Models\NewsChannel;
use App\Models\NewsStory;
use App\Services\NewsMap\ChannelPage;
use Carbon\CarbonImmutable;
use Illuminate\Support\Sleep;

/** Serves the posts a test gives it; an unknown channel is one that is down. */
class FakeChannels extends ChannelPage
{
    /** @var array<string, list<array{0: int, 1: string, 2: string, 3?: string}>> */
    public array $posts = [];

    public function after(string $channel, ?int $post): array
    {
        $posts = $this->posts[$channel] ?? throw new RuntimeException('HTTP 503');

        return array_map(fn (array $one): array => [
            'id' => $one[0], 'told_at' => CarbonImmutable::parse($one[1], 'Asia/Damascus'), 'text' => $one[2], 'address' => $one[3] ?? null,
        ], array_values(array_filter($posts, fn (array $one): bool => $one[0] > (int) $post)));
    }
}

const ROAD_BEGINS = 'باشرت مديرية الخدمات الفنية أعمال مد المجبول الإسفلتي على طريق الرستن - غرناطة الموازي للأوتوستراد، بهدف تحسين واقع الطريق وتسهيل حركة المرور بين مدينتي حمص والرستن.';
const ROAD_DONE = 'اكتمال أعمال تأهيل طريق الرستن – غرناطة في ريف حمص';

beforeEach(function () {
    Sleep::fake();
    $this->channels = new FakeChannels;
    $this->app->instance(ChannelPage::class, $this->channels);
    NewsChannel::create(['name' => 'sana_gov', 'last_post' => 0]);
});

/** @param list<string> $channels */
function syncNews(array $channels = ['sana_gov', 'HomsGov1']): void
{
    test()->artisan('news-map:sync', ['--channel' => $channels])->assertSuccessful();
}

test('posts about one road are one story, and reading again changes nothing', function () {
    $this->channels->posts = ['HomsGov1' => [[9167, '2026-12-23 13:15', ROAD_BEGINS]], 'sana_gov' => []];
    syncNews();

    $begun = NewsStory::sole();
    expect($begun->only(['link', 'thing', 'state', 'reach']))->toBe(['link' => 'https://t.me/HomsGov1/9167', 'thing' => 'road', 'state' => 'started', 'reach' => 'town'])
        ->and($begun->details['places'][0]['name'])->toBe('الرستن')
        ->and($begun->told_at->toDateTimeString())->toBe('2026-12-23 10:15:00');

    $this->channels->posts['sana_gov'] = [[196937, '2026-12-25 23:31', ROAD_DONE."\n\nالتفاصيل:", 'https://sana.sy/video/2675311/']];
    syncNews();
    syncNews();

    $done = NewsStory::sole();
    expect($done->id)->toBe($begun->id)
        ->and($done->only(['link', 'title', 'state']))->toBe(['link' => 'https://sana.sy/video/2675311/', 'title' => ROAD_DONE, 'state' => 'open'])
        ->and(array_column($done->details['steps'], 'state'))->toBe(['started', 'open'])
        ->and(NewsChannel::orderBy('name')->pluck('last_post', 'name')->all())->toBe(['HomsGov1' => 9167, 'sana_gov' => 196937]);

    $this->getJson('/api/v1/news-stories')->assertOk()->assertJsonPath('meta.total', 1)->assertJsonMissingPath('data.0.ends');
});

test('what an editor corrected or took off stays so', function () {
    $this->channels->posts = ['HomsGov1' => [[9167, '2026-12-23 13:15', ROAD_BEGINS]], 'sana_gov' => []];
    syncNews();
    NewsStory::sole()->update(['hidden_at' => now()]);

    $this->channels->posts['HomsGov1'][] = [9170, '2026-12-24 10:00', 'افتتاح مدرسة في بلدة تلبيسة بريف حمص بعد إعادة تأهيلها'];
    syncNews();
    $school = NewsStory::shown()->sole();
    expect($school->details['places'][0]['name'])->toBe('تلبيسة');
    $school->update(['details' => ['places' => [['name' => 'الغنطو', 'governorate' => 'homs', 'at' => [36.7, 34.8]]]]]);

    // the road is finished: still the story that was taken off
    $this->channels->posts['sana_gov'] = [[196937, '2026-12-25 23:31', ROAD_DONE]];
    syncNews();
    expect(NewsStory::whereNotNull('hidden_at')->sole()->title)->toBe(ROAD_DONE)
        ->and(NewsStory::shown()->sole()->details['places'][0]['name'])->toBe('الغنطو');
});

test('a channel that is down keeps its place, and the others are read', function () {
    NewsChannel::create(['name' => 'HomsGov1', 'last_post' => 9000]);
    $this->channels->posts = ['sana_gov' => [[196937, '2026-12-25 23:31', ROAD_DONE]]];

    $this->artisan('news-map:sync', ['--channel' => ['sana_gov', 'HomsGov1']])->expectsOutputToContain('HomsGov1: not read')->assertSuccessful();
    expect(NewsStory::count())->toBe(1)
        ->and(NewsChannel::firstWhere('name', 'HomsGov1')->only(['last_post', 'read_at', 'error']))->toBe(['last_post' => 9000, 'read_at' => null, 'error' => 'HTTP 503']);

    $this->artisan('news-map:sync', ['--channel' => ['HomsGov1']])->assertFailed();
});

test('days of killing stay empty, and talk is not news', function () {
    $this->channels->posts = ['sana_gov' => [
        [1, '2025-03-10 12:00', 'افتتاح سوق في مدينة جبلة بريف اللاذقية'],
        [2, '2025-06-10 12:00', 'وزير النقل يبحث مع محافظ حمص واقع الطرق في المحافظة'],
    ]];
    syncNews(['sana_gov']);

    expect(NewsStory::count())->toBe(0)->and(NewsChannel::sole()->last_post)->toBe(2);
});

test('a post that leads to an article told long ago stops nothing', function () {
    NewsStory::create(['link' => 'https://sana.sy/locals/1/', 'told_at' => '2026-01-01 09:00:00', 'title' => 'خبر قديم', 'reach' => 'town', 'thing' => 'road', 'state' => 'open', 'details' => ['places' => []]]);
    $this->channels->posts = ['sana_gov' => [[5, '2026-12-25 23:31', ROAD_DONE, 'https://sana.sy/locals/1/']]];
    syncNews(['sana_gov']);

    expect(NewsStory::sole()->title)->toBe('خبر قديم')->and(NewsChannel::sole()->last_post)->toBe(5);
});

test('two stories of one reading are linked: what happened next', function () {
    $this->channels->posts = ['sana_gov' => [
        [1, '2026-12-01 10:00', 'افتتاح مدرسة الأندلس في بلدة تلبيسة بريف حمص بعد إعادة تأهيلها'],
        [2, '2026-12-16 10:00', 'بدء أعمال صيانة مدرسة الأندلس في بلدة تلبيسة بريف حمص'],
    ]];
    syncNews(['sana_gov']);

    expect(NewsStory::count())->toBe(2)
        ->and(NewsStory::firstWhere('link', 'https://t.me/sana_gov/2')->details['follows'])->toBe('https://t.me/sana_gov/1');
});

test('one post nobody can read is passed over; a reader that fails keeps the place', function () {
    $broken = "\xff افتتاح";
    $this->channels->posts = ['sana_gov' => [[1, '2026-12-01 10:00', $broken], [2, '2026-12-25 23:31', ROAD_DONE]]];
    syncNews(['sana_gov']);
    expect(NewsStory::count())->toBe(1)->and(NewsChannel::sole()->last_post)->toBe(2);

    $this->channels->posts['sana_gov'] = [[3, '2026-12-26 10:00', $broken], [4, '2026-12-26 10:01', $broken], [5, '2026-12-26 10:02', $broken]];
    $this->artisan('news-map:sync', ['--channel' => ['sana_gov']])->assertFailed();
    expect(NewsChannel::sole()->last_post)->toBe(2)->and(NewsChannel::sole()->error)->toContain('3 posts');
});

test('one story that cannot be saved is passed over; many stop their own channel only', function () {
    NewsStory::creating(function (NewsStory $story): void {
        if (str_contains($story->link, 'HomsGov1')) {
            throw new RuntimeException('not saved');
        }
    });
    $school = fn (int $post, string $town): array => [$post, '2026-12-24 10:00', "افتتاح مدرسة في بلدة {$town} بريف حمص بعد إعادة تأهيلها"];
    $homs = fn (): array => NewsChannel::firstWhere('name', 'HomsGov1')->only(['last_post', 'error']);
    $this->channels->posts = ['HomsGov1' => [$school(9170, 'تلبيسة')], 'sana_gov' => [[5, '2026-12-25 23:31', ROAD_DONE]]];
    syncNews();

    expect(NewsStory::sole()->title)->toBe(ROAD_DONE)
        ->and(NewsChannel::firstWhere('name', 'sana_gov')->last_post)->toBe(5)
        ->and($homs())->toBe(['last_post' => 9170, 'error' => null]);

    $this->channels->posts['HomsGov1'] = [$school(9171, 'الرستن'), $school(9172, 'القصير'), $school(9173, 'تلدو')];
    syncNews();
    expect($homs())->toBe(['last_post' => 9170, 'error' => '3 stories could not be saved']);
    NewsStory::flushEventListeners();
});

test('nothing is read before the bundled stories are there', function () {
    NewsChannel::query()->delete();
    $this->channels->posts = ['sana_gov' => [[5, '2026-12-25 23:31', ROAD_DONE]]];

    $this->artisan('news-map:sync')->expectsOutputToContain('datasets:seed-once news')->assertFailed();
    expect(NewsStory::count())->toBe(0);
});
