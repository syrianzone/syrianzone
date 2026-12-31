<?php

namespace App\Services\Ghars;

use App\Models\GharsPlant;
use App\Support\Facts;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Moves plants between resources/data/ghars.json and the `ghars_plants` table.
 * The table is the source of truth; the file is the seed a fresh database
 * starts from and a reviewable snapshot of what is published.
 */
final class GharsImporter
{
    public function __construct(
        private readonly GharsRules $rules,
        private readonly GharsData $data,
    ) {}

    /**
     * Load the seed file as published plants when the table is empty.
     * Refuses a seed that breaks the rules rather than publishing it.
     *
     * @return int how many plants were imported
     */
    public function importIfEmpty(): int
    {
        if (GharsPlant::query()->exists()) {
            return 0;
        }

        $plants = Facts::json('ghars')['plants'] ?? [];
        foreach ($plants as $record) {
            $errors = $this->rules->errors($record);
            if ($errors !== []) {
                throw new RuntimeException('resources/data/ghars.json: '.($record['slug'] ?? '?').': '.implode(' ', $errors));
            }
        }

        DB::transaction(function () use ($plants) {
            foreach (array_values($plants) as $position => $record) {
                GharsPlant::create([
                    'slug' => $record['slug'],
                    'position' => $position,
                    'record' => $record,
                    'is_hidden' => false,
                    'version' => 1,
                    'published_at' => now(),
                ]);
            }
        });
        $this->data->forget();

        return count($plants);
    }

    /**
     * Insert any plants present in resources/data/ghars.json that are not yet
     * in the `ghars_plants` table, leaving existing rows intact.
     *
     * @return int how many new plants were added
     */
    public function syncNewFromSeed(): int
    {
        $plants = Facts::json('ghars')['plants'] ?? [];
        foreach ($plants as $record) {
            $errors = $this->rules->errors($record);
            if ($errors !== []) {
                throw new RuntimeException('resources/data/ghars.json: '.($record['slug'] ?? '?').': '.implode(' ', $errors));
            }
        }

        $existing = GharsPlant::query()->pluck('slug')->all();
        $existingSet = array_flip($existing);
        $added = 0;

        DB::transaction(function () use ($plants, $existingSet, &$added) {
            foreach (array_values($plants) as $position => $record) {
                if (isset($existingSet[$record['slug']])) {
                    continue;
                }

                GharsPlant::create([
                    'slug' => $record['slug'],
                    'position' => $position,
                    'record' => $record,
                    'is_hidden' => false,
                    'version' => 1,
                    'published_at' => now(),
                ]);
                $added++;
            }
        });

        if ($added > 0) {
            $this->data->forget();
        }

        return $added;
    }

    /**
     * Rewrite the seed file with what is published now, preserving `meta`
     * (including open-data references and partner attributions).
     */
    public function exportJson(): string
    {
        $file = Facts::json('ghars');
        $file['plants'] = $this->data->all();

        return json_encode($file, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)."\n";
    }
}
