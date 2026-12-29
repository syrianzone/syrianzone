<?php

namespace App\Providers;

use App\Exceptions\MediaWriterPaused;
use App\Models\City;
use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\HouseMember2026;
use App\Models\Place;
use App\Models\PlacePhoto;
use App\Models\Poll;
use App\Models\Promise;
use App\Models\PromiseSector;
use App\Models\PromiseSpeaker;
use App\Models\PromiseUpdate;
use App\Models\Route as TransitRoute;
use App\Observers\IndexNow\CityObserver;
use App\Observers\IndexNow\GovAppObserver;
use App\Observers\IndexNow\GovtOfficialObserver;
use App\Observers\IndexNow\GovtTenureObserver;
use App\Observers\IndexNow\PlaceObserver;
use App\Observers\IndexNow\PlacePhotoObserver;
use App\Observers\IndexNow\PollObserver;
use App\Observers\IndexNow\PromiseObserver;
use App\Observers\IndexNow\TransitRouteObserver;
use App\Services\Promises\PromiseIndexCache;
use App\Support\Agents\AgentAuthorizer;
use App\Support\Agents\AgentContext;
use App\Support\Agents\TokenAbilities;
use App\Support\MediaMutationJournal;
use App\Support\MediaWriterGate;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Events\CommandFinished;
use Illuminate\Console\Events\CommandStarting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // One authorizer for the whole agent surface, resolved per request. The
        // concrete AgentContext is bound by RequireApiToken middleware once a
        // real bearer token is confirmed; until then an anonymous context is
        // used, which denies every permission check.
        $this->app->singleton(AgentAuthorizer::class);

        $this->app->scoped(AgentContext::class, fn () => AgentContext::anonymous());

        // Share cards are drawn by the Node renderer; tests swap in a fake.
        $this->app->bind(\App\Support\Seo\Og\CardRenderer::class, \App\Support\Seo\Og\NodeCardRenderer::class);

        // Prometheus metrics share storage through the app's database
        // connection: an InMemory registry built per request would always render
        // empty metrics. Resolving it connects, so callers resolve it where they
        // can handle a connection failure.
        $this->app->bind(\Prometheus\CollectorRegistry::class, fn () => new \Prometheus\CollectorRegistry(
            new \Prometheus\Storage\PDO(\Illuminate\Support\Facades\DB::connection()->getPdo())
        ));
    }

    public function boot(): void
    {
        Storage::extend('guarded-media-s3', function ($app, array $config) {
            // S3's standard retry middleware can ignore a command's retry limit.
            $config['retries'] = 0;
            $disk = $app['filesystem']->createS3Driver($config);
            $journal = new MediaMutationJournal(config('filesystems.media_writer_gate').'/r2-mutations');
            $disk->getClient()->getHandlerList()->prependInit($journal, 'mediaMutationJournal');

            return $disk;
        });

        $mediaLocks = [];
        Event::listen(CommandStarting::class, function (CommandStarting $event) use (&$mediaLocks): void {
            $directory = config('filesystems.media_writer_gate');
            $datasets = $event->command === 'datasets:seed-once' && $event->input->hasArgument('dataset')
                ? (array) $event->input->getArgument('dataset')
                : [];
            $seeds = ($event->input->hasOption('seed') && $event->input->getOption('seed'))
                || ($event->input->hasOption('seeder') && $event->input->getOption('seeder'));
            if (! $directory || ! MediaWriterGate::guardsCommand($event->command, $datasets, $seeds)) {
                return;
            }
            $lock = MediaWriterGate::acquire($directory, waitSeconds: 90);
            if ($lock === false) {
                throw new MediaWriterPaused('Media writes are temporarily paused. Retry after the handover.');
            }
            $mediaLocks[spl_object_id($event->input)] = $lock;
        });
        Event::listen(CommandFinished::class, function (CommandFinished $event) use (&$mediaLocks): void {
            $id = spl_object_id($event->input);
            if (isset($mediaLocks[$id])) {
                fclose($mediaLocks[$id]);
                unset($mediaLocks[$id]);
            }
        });

        // Per-page SEO and share-preview metadata for the root view, which
        // prints it on every response so crawlers and link-preview scrapers
        // never depend on JavaScript or on SSR. See docs/guidelines/seo.md.
        View::composer('app', function ($view) {
            $view->with('meta', \App\Support\Seo\SeoMeta::resolve(request()));
        });

        // Which tokens may authenticate which requests: a banned owner's token
        // nowhere, an agent token only on the MCP endpoint. See TokenAbilities.
        Sanctum::authenticateAccessTokensUsing(
            fn (PersonalAccessToken $token, bool $isValid): bool => $isValid && TokenAbilities::authenticates($token, request())
        );

        // Any write to the tracker drops the cached /promises payload.
        foreach ([Promise::class, PromiseUpdate::class, PromiseSpeaker::class, PromiseSector::class] as $model) {
            $model::saved(fn () => PromiseIndexCache::flush());
            $model::deleted(fn () => PromiseIndexCache::flush());
        }

        // The cached /house roster follows edits made through the model.
        HouseMember2026::saved(fn () => HouseMember2026::forgetRosterCache());
        HouseMember2026::deleted(fn () => HouseMember2026::forgetRosterCache());

        // Queue public URLs for IndexNow on publish, update, or removal.
        Promise::observe(PromiseObserver::class);
        GovtOfficial::observe(GovtOfficialObserver::class);
        GovtTenure::observe(GovtTenureObserver::class);
        GovApp::observe(GovAppObserver::class);
        Poll::observe(PollObserver::class);
        City::observe(CityObserver::class);
        TransitRoute::observe(TransitRouteObserver::class);
        Place::observe(PlaceObserver::class);
        PlacePhoto::observe(PlacePhotoObserver::class);

        if (config('app.env') === 'production') {
            URL::forceScheme('https');

            $appUrl = config('app.url');
            if (is_string($appUrl) && $appUrl !== '') {
                URL::forceRootUrl($appUrl);
            }
        }

        RateLimiter::for('voting', fn (Request $request) => Limit::perMinute(10)->by($request->ip())
            ->response($this->throttled('لقد وصلت إلى حد التصويت المسموح. يرجى المحاولة بعد قليل.')));

        // "Will it be kept?" votes can be cast straight from the /promises
        // cards, so one visitor may answer many in a row; the tier-list limit
        // (10/min per IP) would cut off honest voters behind a shared address.
        // Signed-in voters are counted per account, guests per IP.
        RateLimiter::for('promise-voting', function (Request $request) {
            $limit = $request->user()
                ? Limit::perMinute(60)->by('user:'.$request->user()->id)
                : Limit::perMinute(30)->by('ip:'.$request->ip());

            return $limit->response($this->throttled('صوّتَ كثيراً في وقت قصير، انتظر دقيقة ثم حاول مجدداً'));
        });

        RateLimiter::for('public-api', fn (Request $request) => Limit::perMinute(60)->by($request->ip())
            ->response($this->throttled('تم تجاوز حد الطلبات المسموح. يرجى المحاولة بعد قليل.')));

        RateLimiter::for('aman-links', fn (Request $request) => Limit::perMinute(30)->by('ip:'.$request->ip())
            ->response($this->throttled('تم تجاوز حد فحص الروابط مؤقتاً، يرجى الانتظار قليلاً ثم إعادة المحاولة.')));

        // Anonymous link reports feed the human moderation queue: cap both
        // bursts per minute and daily volume per IP so one address cannot flood it.
        RateLimiter::for('aman-link-reports', function (Request $request) {
            $response = $this->throttled('تم تجاوز حد إرسال البلاغات المسموح، يرجى المحاولة لاحقاً.');

            return [
                Limit::perMinute(5)->by('aman-report-min:ip:'.$request->ip())->response($response),
                Limit::perDay(20)->by('aman-report-day:ip:'.$request->ip())->response($response),
            ];
        });

        RateLimiter::for('compass-stats', function (Request $request) {
            $response = $this->throttled('يمكنك إرسال نتيجة مجهولة واحدة كل عشر دقائق.');

            // Anonymous (guest) submissions: one per 10 minutes per IP.
            // Logged-in users: a bit more headroom, still capped.
            if ($request->user()) {
                return Limit::perMinutes(10, 5)->by('user:'.$request->user()->id)
                    ->response($response);
            }

            return Limit::perMinutes(10, 1)->by('ip:'.$request->ip())
                ->response($response);
        });

        RateLimiter::for('studio-submit', function (Request $request) {
            $response = $this->throttled('تم تجاوز حد المحاولات المسموح، يرجى الانتظار قليلاً قبل إعادة المحاولة.');

            if ($request->user()) {
                return Limit::perMinute(30)->by('user:'.$request->user()->id)
                    ->response($response);
            }

            // Anonymous drafts are stored and reviewed by people: a day's
            // ceiling per address, roomy enough for a shared NAT, keeps one
            // address from filling the review queue.
            return [
                Limit::perMinute(5)->by('ip:'.$request->ip())
                    ->response($response),
                Limit::perDay(100)->by('studio-day:ip:'.$request->ip())
                    ->response($response),
            ];
        });

        // Agent/MCP traffic. Keyed by API token so one runaway agent cannot
        // exhaust the budget of another token that happens to share an egress
        // IP; falls back to the user id, then the IP for unauthenticated hits
        // that still need a throttle slot.
        // Each new query can cost a paid Google call, so the geocoder gets a
        // far tighter limit than the reads around it. The search box debounces,
        // so a person typing stays well under it.
        RateLimiter::for('places-geocode', function (Request $request) {
            $limit = $request->user()
                ? Limit::perMinute(30)->by('user:'.$request->user()->id)
                : Limit::perMinute(12)->by('ip:'.$request->ip());

            return $limit->response($this->throttled('تم تجاوز حد طلبات البحث. يرجى المحاولة بعد قليل.'));
        });

        // A flood backstop, not a submission cap: a contributor adding places
        // one after another never reaches it, while a script is bounded per
        // minute and per hour (each submission can carry ten large photos).
        RateLimiter::for('places-submit', function (Request $request) {
            $key = 'user:'.($request->user()?->id ?? 'ip:'.$request->ip());
            $response = $this->throttled('أرسلت أماكن كثيرة في وقت قصير، يرجى المحاولة لاحقاً.');

            return [
                Limit::perMinute(10)->by('minute:'.$key)->response($response),
                Limit::perHour(60)->by('hour:'.$key)->response($response),
            ];
        });

        RateLimiter::for('mcp', function (Request $request) {
            $tokenKey = $request->user()?->currentAccessToken();

            $key = $tokenKey instanceof PersonalAccessToken
                ? 'token:'.$tokenKey->getKey()
                : 'user:'.($request->user()?->getAuthIdentifier() ?? 'ip:'.$request->ip());

            return Limit::perMinute(120)->by($key)
                ->response($this->throttled('تم تجاوز حد طلبات الوكيل. يرجى الانتظار قليلاً ثم إعادة المحاولة.'));
        });
    }

    /**
     * A limiter's 429 answer, produced in one place.
     *
     * The framework passes the rate-limit headers to this callback and attaches
     * only what the response carries; `Lib/api.ts` reads `Retry-After` to tell
     * the visitor how long to wait, so dropping them left the busiest limiters
     * with no wait time in the body either.
     */
    private function throttled(string $message): \Closure
    {
        return fn ($request, array $headers) => response()->json([
            'message' => $message,
        ], 429, $headers);
    }
}
