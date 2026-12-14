<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * An online card table changed. Broadcast on the table's public channel with
 * its version only: a table holds four secret hands, so the socket carries no
 * state at all. A client whose version is older fetches the table, and the API
 * answers it with its own hand and nobody else's.
 */
class CardTableUpdated implements ShouldBroadcastNow
{
    use Dispatchable;

    public function __construct(public string $code, public int $version) {}

    /**
     * @return list<Channel>
     */
    public function broadcastOn(): array
    {
        return [new Channel("cards.table.{$this->code}")];
    }

    public function broadcastAs(): string
    {
        return 'cards.state';
    }

    /**
     * @return array{code: string, version: int}
     */
    public function broadcastWith(): array
    {
        return ['code' => $this->code, 'version' => $this->version];
    }
}
