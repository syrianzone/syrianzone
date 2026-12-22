<?php

namespace App\Services\Push;

final readonly class PushMessage
{
    /**
     * @param  string  $url  the site path that opens on a tap
     * @param  int  $ttl  seconds the push service keeps it for a phone that is off
     */
    public function __construct(
        public string $title,
        public string $body,
        public string $url,
        public int $ttl = 43200,
        public bool $urgent = false,
    ) {}
}
