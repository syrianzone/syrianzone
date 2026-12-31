<?php

namespace App\Console\Commands;

use App\Services\Recipes\IngredientSyncService;
use App\Support\SearchFold;
use Illuminate\Console\Command;

/**
 * Re-fold the stored `*_fold` search columns.
 *
 * The columns are written when a row is saved, so this is only needed after the
 * fold rules themselves change (`ArabicSearch::fold()`): existing rows still
 * carry the fold the old rules produced. It is chunked and idempotent, so a
 * re-run writes nothing, and it never touches `updated_at`.
 *
 * A full run (no `--table`) also re-keys the recipe ingredient catalogue,
 * whose `normalized_name` is a fold too (`IngredientSyncService::reconcileKeys()`).
 */
class BackfillSearchFold extends Command
{
    protected $signature = 'search:backfill-fold {--table= : Only this table}';

    protected $description = 'Recompute the stored *_fold search columns';

    public function handle(IngredientSyncService $ingredients): int
    {
        $table = $this->option('table');

        if ($table !== null && SearchFold::columnsFor($table) === []) {
            $this->error(sprintf(
                'No folded columns for %s. Known tables: %s.',
                $table,
                implode(', ', array_keys(SearchFold::COLUMNS)),
            ));

            return self::FAILURE;
        }

        $written = SearchFold::backfill($table);

        $this->info(sprintf('%d row(s) re-folded.', $written));

        if ($table === null) {
            $keys = $ingredients->reconcileKeys();
            $this->info(sprintf('%d ingredient key(s) updated, %d duplicate(s) merged.', $keys['updated'], $keys['merged']));
        }

        return self::SUCCESS;
    }
}
