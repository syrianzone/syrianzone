<?php

namespace App\Jobs;

use App\Models\PushSubscription;
use App\Services\Push\PushMessage;
use App\Services\Push\PushSender;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

final class SendPush implements ShouldQueue
{
    use Queueable;

    /** Once only: a retry would send the message again to phones that have it. */
    public int $tries = 1;

    public int $timeout = 280;

    /** Followers one job sends to, far fewer than it has time for. */
    public const SHARE = 1000;

    public function __construct(
        public readonly string $topic,
        public readonly PushMessage $message,
        public readonly ?string $governorate = null,
        public readonly int $afterId = 0,
    ) {}

    public function handle(PushSender $sender): void
    {
        $upToId = PushSubscription::query()
            ->following($this->topic, $this->governorate)
            ->where('id', '>', $this->afterId)
            ->orderBy('id')
            ->skip(self::SHARE - 1)
            ->value('id');
        // Queued before this share goes out: a job that dies loses only its own share.
        if ($upToId !== null) {
            self::dispatch($this->topic, $this->message, $this->governorate, $upToId);
        }

        $sent = $sender->send($this->topic, $this->message, $this->governorate, $this->afterId, $upToId);
        Log::info('push sent', ['topic' => $this->topic, 'governorate' => $this->governorate, 'browsers' => $sent]);
    }
}
