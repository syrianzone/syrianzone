<?php

use Illuminate\Support\Facades\File;

/*
|--------------------------------------------------------------------------
| Atlas fixtures
|--------------------------------------------------------------------------
|
| Required from Pest.php. tests/Fixtures/atlas/ holds a tiny atlas: Aleppo
| with two districts and Damascus, a DTM round of five locations, and three
| dekads of rainfall. These helpers copy it and change the copy.
|
*/

const DATASET_FIXTURE = __DIR__.'/../Fixtures/atlas';

/** A throwaway copy of the fixture, changed by `$edit($dir)`. */
function datasetFixture(?callable $edit = null): string
{
    $dir = sys_get_temp_dir().'/atlas-datasets-'.bin2hex(random_bytes(4));
    File::copyDirectory(DATASET_FIXTURE, $dir);
    if ($edit !== null) {
        $edit($dir);
    }

    return $dir;
}

/** Rewrites one CSV of a fixture copy: `$edit` gets and returns the rows (header first). */
function editCsv(string $path, callable $edit): void
{
    $rows = array_map(fn (string $line) => str_getcsv($line, escape: ''), file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES));
    $handle = fopen($path, 'w');
    foreach ($edit($rows) as $row) {
        fputcsv($handle, $row, eol: "\n", escape: '');
    }
    fclose($handle);
}

/** Rewrites one JSON file of a fixture copy. */
function editJson(string $path, callable $edit): void
{
    file_put_contents($path, json_encode($edit(json_decode((string) file_get_contents($path), true)), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
}

/** A second DTM round: the first with every count scaled by `$factor` in the rows `$where` selects. */
function addDtmRound(string $dir, float $factor, callable $where): void
{
    File::copyDirectory("{$dir}/dtm/round-1", "{$dir}/dtm/round-2");
    rescaleDtm($dir, 'round-2', $factor, $where);
    editJson("{$dir}/dtm/round-2/provenance.json", fn (array $p) => ['version' => 'round-2', 'round' => 2, 'reference_period' => '2026-02'] + $p);
}

/** Scales every count of the rows `$where` selects in one DTM round, and its provenance totals. */
function rescaleDtm(string $dir, string $round, float $factor, callable $where): void
{
    $totals = [];
    editCsv("{$dir}/dtm/{$round}/locations.csv", function (array $rows) use ($factor, $where, &$totals) {
        $header = $rows[0];
        foreach (array_slice($rows, 1, null, true) as $i => $row) {
            $named = array_combine($header, $row);
            if ($where($named)) {
                foreach (['residents', 'idps', 'idp_returnees', 'arrivals_origin', 'arrivals_elsewhere', 'idp_returnees_year', 'arrivals_origin_year', 'arrivals_elsewhere_year'] as $column) {
                    $named[$column] = (string) (int) round((int) $named[$column] * $factor);
                }
                $named['total_population'] = (string) ((int) $named['residents'] + (int) $named['idps'] + (int) $named['idp_returnees'] + (int) $named['arrivals_origin'] + (int) $named['arrivals_elsewhere']);
            }
            foreach (array_slice($header, 11) as $column) {
                $totals[$column] = ($totals[$column] ?? 0) + (int) $named[$column];
            }
            $rows[$i] = array_values($named);
        }

        return $rows;
    });
    editJson("{$dir}/dtm/{$round}/provenance.json", fn (array $p) => ['totals' => $totals] + $p);
}
