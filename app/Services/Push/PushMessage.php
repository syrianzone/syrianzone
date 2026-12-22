<?php

namespace App\Services\Push;

final readonly class PushMessage
{
    /** When it stops being news (epoch seconds), counted from now and not from when the queue gets to it. */
    public int $expiresAt;

    /**
     * @param  string  $url  the site path that opens on a tap
     * @param  int  $ttl  seconds it stays useful, also for a phone that is off
     */
    public function __construct(
        public string $title,
        public string $body,
        public string $url,
        int $ttl = 43200,
        public bool $urgent = false,
    ) {
        $this->expiresAt = now()->getTimestamp() + $ttl;
    }
}
