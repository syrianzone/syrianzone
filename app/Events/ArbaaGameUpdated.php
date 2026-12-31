<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * An online «الأربعة تربح» game changed. Broadcast on the game's public
 * channel (anyone may watch a game; nothing in it is secret) with the whole
 * ArbaaGame, so a client replaces what it shows. Clients drop a payload whose
 * `version` is older than the one they show.
 */
class ArbaaGameUpdated implements ShouldBroadcastNow
{
    use Dispatchable;

    /**
     * @param  array<string, mixed>  $game  ArbaaPresenter::game()
     */
    public function __construct(public string $code, public array $game) {}

    /**
     * @return list<Channel>
     */
    public function broadcastOn(): array
    {
        return [new Channel("arbaa.game.{$this->code}")];
    }

    public function broadcastAs(): string
    {
        return 'arbaa.state';
    }

    /**
     * @return array{game: array<string, mixed>}
     */
    public function broadcastWith(): array
    {
        return ['game' => $this->game];
    }
}
