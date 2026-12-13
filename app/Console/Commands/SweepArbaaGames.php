<?php

namespace App\Console\Commands;

use App\Services\Arbaa\ArbaaGames;
use Illuminate\Console\Command;

/**
 * Settle the online «الأربعة تربح» games nobody is looking at: an active game
 * whose mover ran out of time is lost by that side, a waiting game nobody
 * joined in 24 hours expires. Reads and writes settle a game lazily too; this
 * is the same code path, for the games no request reaches.
 */
class SweepArbaaGames extends Command
{
    protected $signature = 'arbaa:sweep';

    protected $description = 'Finish timed-out «الأربعة تربح» games and expire unjoined ones';

    public function handle(ArbaaGames $games): int
    {
        $settled = $games->sweep();

        $this->info("Settled {$settled} arbaa games.");

        return self::SUCCESS;
    }
}
