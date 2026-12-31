<?php

use App\Jobs\SendPush;
use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\JobListing;
use App\Models\Promise;
use App\Models\PushSubscription;
use App\Services\Jobs\JobDirectory;
use App\Services\Push\DailyDigest;
use App\Services\Push\PrayerAlerts;
use App\Services\Push\PushMessage;
use App\Services\Push\PushSender;
use GuzzleHttp\Client;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Promise\Create;
use GuzzleHttp\Promise\PromiseInterface;
use GuzzleHttp\Psr7\Response;
use Http\Adapter\Guzzle7\Client as GuzzleAdapter;
use Http\Client\HttpAsyncClient;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schema;
use Minishlink\WebPush\VAPID;
use Psr\Http\Message\RequestInterface;

/** The push services behind the real HTTP client: 201, or the status given for an endpoint. */
class FakePushServices
{
    /** @var list<RequestInterface> */
    public array $requests = [];

    /** @param  array<string, int>  $statuses */
    public function __construct(private readonly array $statuses = []) {}

    public function __invoke(RequestInterface $request): PromiseInterface
    {
        $this->requests[] = $request;

        return Create::promiseFor(new Response($this->statuses[(string) $request->getUri()] ?? 201));
    }
}

function pushBody(array $extra = []): array
{
    return [
        'endpoint' => 'https://fcm.googleapis.com/fcm/send/'.fake()->uuid(),
        'keys' => [
            'p256dh' => VAPID::createVapidKeys()['publicKey'],
            'auth' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '='),
        ],
        'topics' => ['jobs'],
        ...$extra,
    ];
}

function pushFollower(array $extra = []): PushSubscription
{
    $body = pushBody($extra);
    test()->putJson('/api/v1/push-subscription', $body)->assertOk();

    return PushSubscription::query()->where('endpoint', $body['endpoint'])->firstOrFail();
}

function configurePush(): void
{
    $keys = VAPID::createVapidKeys();
    config(['services.web_push' => ['public_key' => $keys['publicKey'], 'private_key' => $keys['privateKey']]]);
}

function fakePushServices(array $statuses = []): FakePushServices
{
    configurePush();
    $services = new FakePushServices($statuses);
    app()->instance(HttpAsyncClient::class, new GuzzleAdapter(new Client(['handler' => HandlerStack::create($services)])));

    return $services;
}

// A developer's own .env can hold keys.
beforeEach(fn () => config(['services.web_push' => ['public_key' => null, 'private_key' => null]]));

describe('the subscription endpoint', function () {
    it('ends a subscription by its address alone, and starts none without keys', function () {
        $endpoint = pushFollower()->endpoint;

        $this->putJson('/api/v1/push-subscription', ['endpoint' => $endpoint, 'topics' => ['jobs']])->assertUnprocessable();
        $this->putJson('/api/v1/push-subscription', ['endpoint' => $endpoint, 'topics' => []])->assertOk();
        expect(PushSubscription::query()->count())->toBe(0);
    });

    it('replaces the topics of a browser it already knows', function () {
        $body = pushBody();
        $this->putJson('/api/v1/push-subscription', $body)->assertOk();
        $this->putJson('/api/v1/push-subscription', ['topics' => ['promises', 'prayer'], 'governorate' => 'homs'] + $body)
            ->assertOk()
            ->assertExactJson(['data' => ['topics' => ['promises', 'prayer'], 'governorate' => 'homs']]);

        expect(PushSubscription::query()->sole())->topics->toBe(['promises', 'prayer'])->governorate->toBe('homs');
    });

    it('deletes the row when no topic is left', function () {
        $body = pushBody();
        $this->putJson('/api/v1/push-subscription', $body)->assertOk();
        $this->putJson('/api/v1/push-subscription', ['topics' => []] + $body)->assertOk();

        expect(PushSubscription::query()->count())->toBe(0);
    });

    it('accepts the endpoints of the browsers\' own push services', function (string $endpoint) {
        $this->putJson('/api/v1/push-subscription', pushBody(['endpoint' => $endpoint]))->assertOk();
    })->with([
        'https://fcm.googleapis.com/fcm/send/abc',
        'https://updates.push.services.mozilla.com/wpush/v2/abc',
        'https://web.push.apple.com/abc',
        'https://wns2-par02p.notify.windows.com/w/?token=abc',
    ]);

    it('refuses any other address, because the server sends requests to it', function (string $endpoint) {
        $this->putJson('/api/v1/push-subscription', pushBody(['endpoint' => $endpoint]))->assertJsonValidationErrors('endpoint');
    })->with([
        'http://fcm.googleapis.com/fcm/send/abc',
        'https://fcm.googleapis.com.evil.test/abc',
        'https://evilpush.apple.com.test/abc',
        'https://notpush.apple.com@127.0.0.1/abc',
        'https://fcm.googleapis.com:8080/abc',
        'https://127.0.0.1/abc',
        'not a url',
        // These parse, but the sender cannot build a request for them unchanged.
        'https://a b.push.apple.com/abc',
        "https://a\nb.push.apple.com/abc",
        'https://web.push.apple.com/a bc',
    ]);

    it('refuses keys no message can be encrypted for', function () {
        $body = pushBody();
        $body['keys']['p256dh'] = str_repeat('A', 87);

        $this->putJson('/api/v1/push-subscription', $body)->assertJsonValidationErrors('keys');
    });

    it('refuses an unknown topic, and prayer times without a governorate', function () {
        $this->putJson('/api/v1/push-subscription', pushBody(['topics' => ['nope']]))->assertJsonValidationErrors('topics.0');
        $this->putJson('/api/v1/push-subscription', pushBody(['topics' => ['prayer']]))->assertJsonValidationErrors('governorate');
    });
});

describe('sending', function () {
    it('reaches only the followers of the topic', function () {
        $services = fakePushServices();
        $follower = pushFollower(['topics' => ['jobs', 'promises']]);
        pushFollower(['topics' => ['promises']]);

        expect(app(PushSender::class)->send('jobs', new PushMessage('عنوان', 'نص', '/jobs')))->toBe(1);
        expect(array_map(fn ($request) => (string) $request->getUri(), $services->requests))->toBe([$follower->endpoint]);
    });

    it('reaches only the governorate it names', function () {
        $services = fakePushServices();
        pushFollower(['topics' => ['prayer'], 'governorate' => 'aleppo']);
        $homs = pushFollower(['topics' => ['prayer'], 'governorate' => 'homs']);
        $this->freezeSecond();

        app(PushSender::class)->send('prayer', new PushMessage('عنوان', 'نص', '/muslim/prayer', 600, true), 'homs');

        expect($services->requests)->toHaveCount(1);
        expect((string) $services->requests[0]->getUri())->toBe($homs->endpoint);
        expect($services->requests[0])->getHeaderLine('TTL')->toBe('600')->getHeaderLine('Urgency')->toBe('high');
    });

    it('counts the time a message waited in the queue', function () {
        $services = fakePushServices();
        pushFollower();
        $this->freezeSecond();
        $message = new PushMessage('عنوان', 'نص', '/jobs', 600);

        $this->travel(599)->seconds();
        app(PushSender::class)->send('jobs', $message);
        expect($services->requests[0]->getHeaderLine('TTL'))->toBe('1');

        $this->travel(1)->seconds();
        expect(app(PushSender::class)->send('jobs', $message))->toBe(0);
        expect($services->requests)->toHaveCount(1);
    });

    it('forgets a browser that is gone and keeps one that failed for now', function () {
        $gone = pushFollower();
        $busy = pushFollower();
        fakePushServices([$gone->endpoint => 410, $busy->endpoint => 503]);

        expect(app(PushSender::class)->send('jobs', new PushMessage('عنوان', 'نص', '/jobs')))->toBe(0);
        expect(PushSubscription::query()->pluck('id')->all())->toBe([$busy->id]);
    });

    it('splits a large send into jobs that follow each other', function () {
        PushSubscription::query()->insert(array_map(fn (int $n): array => [
            'endpoint_hash' => (string) $n, 'endpoint' => 'x', 'public_key' => 'x', 'auth_token' => 'x', 'topics' => '["jobs"]',
        ], range(1, SendPush::SHARE + 1)));
        $lastOfFirst = PushSubscription::query()->orderBy('id')->skip(SendPush::SHARE - 1)->value('id');
        $message = new PushMessage('عنوان', 'نص', '/jobs');
        Queue::fake([SendPush::class]);

        (new SendPush('jobs', $message))->handle(app(PushSender::class));
        Queue::assertPushed(SendPush::class, fn (SendPush $job) => $job->afterId === $lastOfFirst);

        (new SendPush('jobs', $message, afterId: $lastOfFirst))->handle(app(PushSender::class));
        Queue::assertPushed(SendPush::class, 1);
    });

    it('sends a share to its own followers only', function () {
        $services = fakePushServices();
        [, $second] = [pushFollower(), pushFollower(), pushFollower()];

        app(PushSender::class)->send('jobs', new PushMessage('عنوان', 'نص', '/jobs'), null, $second->id - 1, $second->id);

        expect(array_map(fn ($request) => (string) $request->getUri(), $services->requests))->toBe([$second->endpoint]);
    });

    it('still reaches the next batch when one fails', function () {
        $services = fakePushServices();
        PushSubscription::query()->insert(array_map(fn (int $n): array => [
            'endpoint_hash' => (string) $n, 'endpoint' => 'https://a b/', 'public_key' => 'x', 'auth_token' => 'x', 'topics' => '["jobs"]',
        ], range(1, 100)));
        $last = pushFollower();

        expect(app(PushSender::class)->send('jobs', new PushMessage('عنوان', 'نص', '/jobs')))->toBe(1);
        expect((string) $services->requests[0]->getUri())->toBe($last->endpoint);
    });

    it('sends nothing without keys', function () {
        $services = fakePushServices();
        config(['services.web_push' => ['public_key' => null, 'private_key' => null]]);
        pushFollower();

        expect(app(PushSender::class)->send('jobs', new PushMessage('عنوان', 'نص', '/jobs')))->toBe(0);
        expect($services->requests)->toBe([]);
    });
});

describe('the daily digest', function () {
    function digestJob(string $title, array $extra = []): JobListing
    {
        $slug = 'job-'.fake()->unique()->numberBetween();
        $job = JobListing::create([
            'slug' => $slug, 'origin' => JobListing::ORIGIN_SYNC, 'source_key' => 'ssf', 'external_id' => $slug,
            'title' => $title, 'organization' => 'وزارة الصحة', 'org_type' => 'ministry', 'field' => 'health',
            'url' => 'https://example.test/'.$slug, 'status' => JobListing::OPEN, 'is_active' => true,
        ]);
        $job->forceFill($extra)->save();

        return $job;
    }

    function digestTenure(array $tenure = [], array $official = []): GovtTenure
    {
        $official = GovtOfficial::create([
            'slug' => 'official-'.fake()->unique()->numberBetween(), 'full_name_ar' => 'سامر الأحمد', 'display_name_ar' => 'سامر الأحمد',
            'office_status' => 'in_office', 'highest_tier' => 'minister', 'publish_status' => 'published', ...$official,
        ]);

        return $official->tenures()->create([
            'role_title_ar' => 'وزير النقل', 'tier' => 'minister', 'status' => 'current', 'started_at' => now()->subDay()->toDateString(), ...$tenure,
        ]);
    }

    it('says nothing when nothing is new', function () {
        digestJob('قديمة', ['created_at' => now()->subDays(3)]);

        expect(app(DailyDigest::class)->about('jobs', now()->subDay()))->toBeNull();
    });

    it('counts one opening in several governorates once', function () {
        digestJob('ممرض', ['governorate' => 'homs']);
        digestJob('ممرض', ['governorate' => 'hama']);
        digestJob('ممرض', ['unit' => 'مشفى حلب']);
        digestJob('طبيب');
        digestJob('مخفية', ['is_active' => false]);

        $message = app(DailyDigest::class)->about('jobs', now()->subDay());

        expect($message)->title->toBe('فرص عمل جديدة: 3')->url->toBe('/jobs');
        expect($message->body)->toContain('وزارة الصحة: ممرض')->not->toContain('مخفية');
    });

    it('reads past a cached copy of the directory', function () {
        app(JobDirectory::class)->jobs();
        digestJob('طبيب');

        expect(app(DailyDigest::class)->about('jobs', now()->subDay()))->not->toBeNull();
    });

    it('links a single promise to its own page', function () {
        $promise = Promise::factory()->create(['review_status' => 'published', 'number' => 7, 'title' => 'فتح الطريق', 'published_at' => now()]);
        Promise::factory()->create(['review_status' => 'pending', 'number' => null]);

        expect(app(DailyDigest::class)->about('promises', now()->subDay()))
            ->url->toBe("/promises/{$promise->number}")->body->toBe('وعد جديد: فتح الطريق');
    });

    it('announces a published promise whose status changed', function () {
        $promise = Promise::factory()->create(['review_status' => 'published', 'number' => 8, 'title' => 'فتح الطريق', 'published_at' => now()->subMonth()]);
        $promise->updates()->create(['type' => 'status_change', 'happened_on' => now(), 'status_from' => 'pending', 'status_to' => 'fulfilled']);

        expect(app(DailyDigest::class)->about('promises', now()->subDay())->body)->toBe('تغيّرت الحالة: فتح الطريق');
    });

    it('announces new appointments, not the history an editor fills in', function () {
        digestTenure();
        digestTenure(['started_at' => '2025-03-29']);
        digestTenure(official: ['publish_status' => 'draft']);

        expect(app(DailyDigest::class)->about('appointments', now()->subDay()))
            ->title->toBe('تعيين حكومي جديد')->body->toBe('سامر الأحمد: وزير النقل')->url->toStartWith('/govtcvs/official-');
    });

    it('does not take a late digest as a reason to announce older appointments', function () {
        digestTenure(['started_at' => now()->subDays(16)->toDateString()]);

        expect(app(DailyDigest::class)->about('appointments', now()->subDays(5)))->toBeNull();
    });

    it('announces an appointment when the official stops being a draft', function () {
        digestTenure(official: ['published_at' => now()])->forceFill(['created_at' => now()->subDays(3)])->save();

        expect(app(DailyDigest::class)->about('appointments', now()->subDay()))->not->toBeNull();
    });

    it('sends one digest a day', function () {
        Queue::fake([SendPush::class]);
        Carbon::setTestNow('2026-12-22 07:00');
        digestJob('طبيب');

        $this->artisan('push:digest --dry-run')->assertSuccessful();
        Queue::assertNothingPushed();

        $this->artisan('push:digest')->assertSuccessful();
        Carbon::setTestNow('2026-12-22 07:05');
        $this->artisan('push:digest')->assertSuccessful();
        Queue::assertPushed(SendPush::class, 1);
    });

    it('tries only the topic that failed again', function () {
        Queue::fake([SendPush::class]);
        digestJob('طبيب');
        digestTenure();
        Schema::rename('job_listings', 'unreadable');
        $this->artisan('push:digest')->assertFailed();
        Queue::assertPushed(SendPush::class, fn (SendPush $job) => $job->topic === 'appointments');

        Schema::rename('unreadable', 'job_listings');
        $this->artisan('push:digest')->assertSuccessful();
        Queue::assertPushed(SendPush::class, fn (SendPush $job) => $job->topic === 'jobs');
        Queue::assertPushed(SendPush::class, 2);
    });

    it('covers the time since the last digest after a missed day', function () {
        Queue::fake([SendPush::class]);
        Carbon::setTestNow('2026-12-20 07:00');
        $this->artisan('push:digest')->assertSuccessful();

        Carbon::setTestNow('2026-12-20 12:00');
        digestJob('طبيب');
        Carbon::setTestNow('2026-12-22 08:55');
        $this->artisan('push:digest')->assertSuccessful();

        Queue::assertPushed(SendPush::class, 1);
    });
});

describe('prayer alerts', function () {
    beforeEach(function () {
        Queue::fake([SendPush::class]);
        Http::fake(['*' => Http::response(['code' => 200, 'data' => [
            'timings' => ['Fajr' => '05:10', 'Sunrise' => '06:35', 'Dhuhr' => '11:35', 'Asr' => '14:15', 'Maghrib' => '16:31', 'Isha' => '17:50'],
            'date' => ['hijri' => null],
        ]])]);
        pushFollower(['topics' => ['prayer'], 'governorate' => 'homs']);
    });

    function alertsAt(string $time): int
    {
        Carbon::setTestNow(Carbon::parse("2026-12-22 {$time}", 'Asia/Damascus'));

        return app(PrayerAlerts::class)->queueDue();
    }

    it('announces a prayer once, also when the scheduler is late', function () {
        expect(alertsAt('16:30:59'))->toBe(0);
        expect(alertsAt('16:33:10'))->toBe(1);
        expect(alertsAt('16:34:10'))->toBe(0);

        Queue::assertPushed(SendPush::class, fn (SendPush $job) => $job->governorate === 'homs'
            && $job->message->title === 'حان وقت صلاة المغرب' && $job->message->body === 'حمص 16:31');
    });

    it('tries again when the queue refuses the alert', function () {
        $queue = Queue::getFacadeRoot();
        Queue::shouldReceive('connection')->once()->andThrow(new RuntimeException('down'));
        expect(fn () => alertsAt('16:31:10'))->toThrow('down');

        Queue::swap($queue);
        expect(alertsAt('16:32:10'))->toBe(1);
    });

    it('drops an alert that is too late to help', function () {
        expect(alertsAt('16:36:00'))->toBe(0);
    });

    it('does not announce sunrise', function () {
        expect(alertsAt('06:35:30'))->toBe(0);
    });
});

it('gives the page the public key only, and none when push is off', function () {
    $this->get('/notifications')->assertInertia(fn ($page) => $page->component('Notifications/Index', false)->where('publicKey', null)->where('pushEnabled', false));

    configurePush();
    $response = $this->get('/notifications');
    $response->assertInertia(fn ($page) => $page->where('publicKey', config('services.web_push.public_key'))->where('pushEnabled', true));
    expect($response->getContent())->not->toContain(config('services.web_push.private_key'));
});
