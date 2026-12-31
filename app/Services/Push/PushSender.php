<?php

namespace App\Services\Push;

use App\Models\PushSubscription;
use GuzzleHttp\Client;
use GuzzleHttp\Psr7\HttpFactory;
use Http\Adapter\Guzzle7\Client as GuzzleAdapter;
use Http\Client\HttpAsyncClient;
use Illuminate\Support\Collection;
use Minishlink\WebPush\ContentEncoding;
use Minishlink\WebPush\MessageSentReport;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;
use Throwable;

/**
 * Sends one message to every browser that follows a topic, and deletes the
 * subscriptions the push service reports as gone.
 */
final class PushSender
{
    /** Requests in flight at once. */
    private const BATCH = 100;

    public function __construct(private readonly ?HttpAsyncClient $http = null) {}

    public static function isConfigured(): bool
    {
        return filled(config('services.web_push.public_key')) && filled(config('services.web_push.private_key'));
    }

    /**
     * Returns how many browsers the push services accepted the message for. The
     * ids limit the send to one share of the followers (SendPush).
     */
    public function send(string $topic, PushMessage $message, ?string $governorate = null, int $afterId = 0, ?int $upToId = null): int
    {
        $ttl = $message->expiresAt - now()->getTimestamp();
        if (! self::isConfigured() || $ttl <= 0) {
            return 0;
        }

        $push = $this->webPush($ttl, $message->urgent);
        $payload = json_encode([
            'title' => $message->title,
            'body' => $message->body,
            'url' => $message->url,
            // A newer message of the topic replaces the one still on the screen.
            'tag' => $topic,
        ], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $sent = 0;

        PushSubscription::query()
            ->following($topic, $governorate)
            ->where('id', '>', $afterId)
            ->when($upToId !== null, fn ($query) => $query->where('id', '<=', $upToId))
            ->chunkById(self::BATCH, function (Collection $subscriptions) use ($push, $payload, &$sent): void {
                foreach ($subscriptions as $row) {
                    $push->queueNotification(
                        new Subscription($row->endpoint, $row->public_key, $row->auth_token, ContentEncoding::aes128gcm),
                        $payload,
                    );
                }

                $gone = [];
                try {
                    $push->flushPooled(function (MessageSentReport $report) use (&$sent, &$gone): void {
                        if ($report->isSuccess()) {
                            $sent++;
                        } elseif ($report->isSubscriptionExpired()) {
                            $gone[] = PushSubscription::hashOf($report->getEndpoint());
                        }
                    });
                } catch (Throwable $e) {
                    // The library builds a batch whole, so one bad row loses it. The rest still go.
                    report($e);
                }
                PushSubscription::query()->whereIn('endpoint_hash', $gone)->delete();
            });

        return $sent;
    }

    private function webPush(int $ttl, bool $urgent): WebPush
    {
        $http = $this->http ?? new GuzzleAdapter(new Client([
            'connect_timeout' => 5,
            'timeout' => 10,
            'allow_redirects' => false,
        ]));
        $factory = new HttpFactory;

        $push = new WebPush(
            ['VAPID' => [
                'subject' => config('app.url'),
                'publicKey' => config('services.web_push.public_key'),
                'privateKey' => config('services.web_push.private_key'),
            ]],
            ['TTL' => $ttl, 'urgency' => $urgent ? 'high' : 'normal', 'batchSize' => self::BATCH],
            new GuzzleAdapter,
            $factory,
            $factory,
            $http,
        );

        return $push->setReuseVAPIDHeaders(true);
    }
}
