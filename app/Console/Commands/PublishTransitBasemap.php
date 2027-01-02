<?php

namespace App\Console\Commands;

use App\Models\City;
use App\Services\Transit\TransitCities;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Storage;

/**
 * Cuts the transit basemap out of the daily Protomaps planet and puts it on R2.
 *
 * Two kinds of file: one of the whole country, read tile by tile over range
 * requests, and one small file per map, which a visitor may keep on the device.
 * Each run writes a new folder, named by build and time, so a map open on the old one keeps
 * working; `basemap_archive` in resources/data/transit.json then names the
 * folder the site reads.
 *
 * Needs the `pmtiles` program (github.com/protomaps/go-pmtiles) on the machine
 * that runs it. The planet stays remote: only Syria's tiles are downloaded.
 */
class PublishTransitBasemap extends Command
{
    protected $signature = 'transit:basemap
        {--build= : Protomaps build date, YYYYMMDD. Yesterday by default}
        {--bin=pmtiles : The pmtiles program}
        {--dry-run : Report the sizes, download and upload nothing}';

    protected $description = 'Build the transit basemap files and upload them to R2';

    /** Syria with enough of its neighbours that no map edge shows. */
    private const SYRIA = [35.4, 32.2, 42.5, 37.5];

    private const COUNTRY_ZOOM = 15;

    /** A saved city stops one level earlier: half the size, and the map scales it up. */
    private const CITY_ZOOM = 14;

    /** Room around a city's bounds, as a share of them. */
    private const MARGIN = 0.1;

    public function handle(TransitCities $cities): int
    {
        $build = (string) ($this->option('build') ?: now('UTC')->subDay()->format('Ymd'));
        if (preg_match('/^\d{8}$/', $build) !== 1) {
            $this->error('The build is a date: YYYYMMDD.');

            return self::FAILURE;
        }

        $planet = "https://build.protomaps.com/{$build}.pmtiles";
        if (! Http::timeout(30)->head($planet)->successful()) {
            $this->error("Protomaps has no build {$build}. Only recent ones are kept: https://maps.protomaps.com/builds/");

            return self::FAILURE;
        }

        $files = ['syria.pmtiles' => [self::SYRIA, self::COUNTRY_ZOOM]];
        foreach ($this->maps($cities->forPage()) as $id => $box) {
            $files["cities/{$id}.pmtiles"] = [$box, self::CITY_ZOOM];
        }

        // The files are cached for a year, so a second run of the same build
        // must not write over the first: its city boxes may differ.
        $folder = "maps/transit/{$build}-".now('UTC')->format('His');
        $local = storage_path("app/basemap/{$build}");
        File::ensureDirectoryExists("{$local}/cities");

        foreach ($files as $name => [$box, $zoom]) {
            $path = "{$local}/{$name}";
            // The country is downloaded once; every city is cut from that copy.
            $source = $name === 'syria.pmtiles' || $this->option('dry-run') ? $planet : "{$local}/syria.pmtiles";
            $result = Process::timeout(3600)->run(array_filter([
                (string) $this->option('bin'), 'extract', $source, $path,
                '--bbox='.implode(',', $box), "--maxzoom={$zoom}",
                $this->option('dry-run') ? '--dry-run' : null,
            ]));
            if ($result->failed()) {
                $this->error("{$name}: ".trim($result->errorOutput() ?: $result->output()));

                return self::FAILURE;
            }

            if ($this->option('dry-run')) {
                preg_match('/archive size of (.+)$/m', $result->errorOutput().$result->output(), $size);
                $this->line("{$name}: ".($size[1] ?? 'size unknown'));

                continue;
            }

            $stream = fopen($path, 'r');
            $uploaded = $stream !== false && Storage::disk('r2')->writeStream("{$folder}/{$name}", $stream, [
                'ContentType' => 'application/vnd.pmtiles',
                'CacheControl' => 'public, max-age=31536000, immutable',
            ]);
            if (is_resource($stream)) {
                fclose($stream);
            }
            if (! $uploaded) {
                $this->error("{$name}: the upload to R2 failed.");

                return self::FAILURE;
            }
            $this->line("{$name}: ".round(filesize($path) / 1_000_000, 1).' MB uploaded');
        }

        if (! $this->option('dry-run')) {
            File::deleteDirectory($local);
            $this->info("Done. Set \"basemap_archive\": \"{$folder}/syria.pmtiles\" in resources/data/transit.json and deploy.");
        }

        return self::SUCCESS;
    }

    /**
     * One box per map: cities that share a map share its file, under the name
     * of the group's first city.
     *
     * @param  array<int, array<string, mixed>>  $cities
     * @return array<string, list<float>>
     */
    private function maps(array $cities): array
    {
        $boxes = [];
        foreach ($cities as $city) {
            if ($city['bounds'] === null) {
                continue;
            }
            [[$west, $south], [$east, $north]] = $city['bounds'];
            $id = City::mapGroup($city['id'])[0];
            $box = $boxes[$id] ?? [INF, INF, -INF, -INF];
            $boxes[$id] = [min($box[0], $west), min($box[1], $south), max($box[2], $east), max($box[3], $north)];
        }

        return array_map(function (array $box): array {
            [$west, $south, $east, $north] = $box;
            $x = ($east - $west) * self::MARGIN;
            $y = ($north - $south) * self::MARGIN;

            return array_map(fn (float $v) => round($v, 4), [$west - $x, $south - $y, $east + $x, $north + $y]);
        }, $boxes);
    }
}
