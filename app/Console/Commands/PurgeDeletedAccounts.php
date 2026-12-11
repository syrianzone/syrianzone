<?php

namespace App\Console\Commands;

use App\Services\Account\AccountDeletion;
use Illuminate\Console\Command;

class PurgeDeletedAccounts extends Command
{
    protected $signature = 'accounts:purge-deleted {--dry-run : List the accounts that would be erased, and change nothing}';

    protected $description = 'Erase the personal data of accounts their owners deleted more than '.AccountDeletion::GRACE_DAYS.' days ago';

    public function handle(AccountDeletion $deletion): int
    {
        $due = $deletion->duePurge();
        $dryRun = (bool) $this->option('dry-run');

        if (! $dryRun) {
            $deletion->retryPendingAvatarErasures();
        }

        // Ids and dates only: the output lands in logs, which must not become
        // a second copy of the names and emails being erased.
        foreach ($due as $user) {
            $this->line(sprintf(
                '%s user #%d (deleted %s)',
                $dryRun ? 'Would erase' : 'Erasing',
                $user->id,
                $user->deleted_at?->toDateString(),
            ));

            if (! $dryRun) {
                $deletion->purge($user);
            }
        }

        $this->info(sprintf('%d account(s) %s.', $due->count(), $dryRun ? 'due' : 'erased'));

        return self::SUCCESS;
    }
}
