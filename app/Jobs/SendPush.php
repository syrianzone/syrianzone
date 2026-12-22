<?php

namespace App\Jobs;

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

    public function __construct(
        public readonly string $topic,
        public readonly PushMessage $message,
        public readonly ?string $governorate = null,
    ) {}

    public function handle(PushSender $sender): void
    {
        $sent = $sender->send($this->topic, $this->message, $this->governorate);
        Log::info('push sent', ['topic' => $this->topic, 'governorate' => $this->governorate, 'browsers' => $sent]);
    }
}
