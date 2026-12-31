<?php

namespace App\Console\Commands;

use App\Services\Chess\ChessGames;
use Illuminate\Console\Command;

/**
 * Settle the online «شطرنج» games nobody is looking at: an active game whose
 * mover ran out of time is lost by that side (or drawn when the opponent
 * could never mate), a waiting game nobody joined in 24 hours expires. Reads
 * and writes settle a game lazily too; this is the same code path, for the
 * games no request reaches.
 */
class SweepChessGames extends Command
{
    protected $signature = 'chess:sweep';

    protected $description = 'Finish timed-out «شطرنج» games and expire unjoined ones';

    public function handle(ChessGames $games): int
    {
        $settled = $games->sweep();

        $this->info("Settled {$settled} chess games.");

        return self::SUCCESS;
    }
}
