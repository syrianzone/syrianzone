<?php

namespace App\Console\Commands;

use App\Services\Cards\CardTables;
use Illuminate\Console\Command;

/**
 * Settle the online tables (cards, ludo, barsis) nobody is looking at: the computer's turns, timed-out
 * players, the next deal, abandoned games and expired invitations. Reads and
 * writes settle a table too; this catches the rest. Scheduled every minute.
 */
class SweepCardTables extends Command
{
    protected $signature = 'cards:sweep';

    protected $description = 'Settle due online tarneeb, trix, ludo and barsis tables';

    public function handle(CardTables $tables): int
    {
        $settled = $tables->sweep();
        $this->info("Settled {$settled} table(s).");

        return self::SUCCESS;
    }
}
