<?php

namespace App\Console\Commands;

use App\Models\GovApp;
use App\Models\GovWebSite;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Services\GovWeb\GovWebAutoSync;
use App\Services\Sites\SyrianSitesDirectory;
use App\Support\CanonicalHost;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class DeduplicateProjectedSitesCommand extends Command
{
    protected $signature = 'sites:deduplicate-projected {--apply : Actually deactivate redundant syrian_sites rows (default is dry-run)}';

    protected $description = 'Find and optionally deactivate active syrian_sites rows already projected from official_entities or gov_apps.';

    public function handle(SyrianSitesDirectory $sitesDirectory, GovWebAutoSync $govWebAutoSync): int
    {
        $projectedHosts = $sitesDirectory->authoritativeProjectedHosts();

        /** @var list<array{site: SyrianSite, match: array{source: 'official_entity'|'gov_app', source_id: string, name: string, url: string}}> $duplicates */
        $duplicates = [];

        foreach (SyrianSite::active()->ordered()->get() as $site) {
            $host = $site->canonical_host ?: CanonicalHost::extract($site->url);
            if ($host === '' || ! isset($projectedHosts[$host])) {
                continue;
            }

            $match = $projectedHosts[$host];
            if (! SyrianSitesDirectory::isDuplicateOfProjected($site->url, $match['url'])) {
                continue;
            }

            $duplicates[] = [
                'site' => $site,
                'match' => $match,
            ];
        }

        if ($duplicates === []) {
            $this->info('No redundant active syrian_sites rows found.');

            return self::SUCCESS;
        }

        $this->table(
            ['syrian_sites.id', 'slug', 'url', 'matched_source'],
            array_map(static fn (array $row): array => [
                (string) $row['site']->id,
                (string) $row['site']->slug,
                (string) $row['site']->url,
                $row['match']['source'].':'.$row['match']['source_id'],
            ], $duplicates),
        );

        if (! (bool) $this->option('apply')) {
            $this->comment(sprintf(
                'Dry-run: found %d redundant active syrian_sites row(s). Re-run with --apply to deactivate them.',
                count($duplicates),
            ));

            return self::SUCCESS;
        }

        $deactivated = 0;
        $hasGovWeb = Schema::hasTable('gov_web_sites');

        foreach ($duplicates as $entry) {
            $site = $entry['site'];
            $match = $entry['match'];

            $site->is_active = false;
            $site->save();
            $deactivated++;

            if ($hasGovWeb) {
                $this->relinkGovWebRows((int) $site->id, $match, $govWebAutoSync);
            }
        }

        SyrianSite::forgetPublicCache();

        $this->info(sprintf('Deactivated %d redundant syrian_sites row(s) and cleared the public /sites cache.', $deactivated));

        return self::SUCCESS;
    }

    /**
     * @param  array{source: 'official_entity'|'gov_app', source_id: string, name: string, url: string}  $match
     */
    private function relinkGovWebRows(int $siteId, array $match, GovWebAutoSync $govWebAutoSync): void
    {
        $rows = GovWebSite::query()->where('syrian_site_id', $siteId)->get();
        if ($rows->isEmpty()) {
            return;
        }

        $authoritativeHasOwnRow = $match['source'] === 'official_entity'
            ? GovWebSite::query()
                ->where('official_entity_id', $match['source_id'])
                ->whereNull('syrian_site_id')
                ->where(fn ($q) => $q->where('category', '!=', 'govapp')->orWhereNull('gov_app_id'))
                ->exists()
            : GovWebSite::query()
                ->where('gov_app_id', $match['source_id'])
                ->whereNull('syrian_site_id')
                ->exists();

        foreach ($rows as $row) {
            DB::transaction(function () use ($row, $authoritativeHasOwnRow): void {
                /** @var GovWebSite|null $locked */
                $locked = GovWebSite::query()->whereKey($row->id)->lockForUpdate()->first();
                if ($locked === null) {
                    return;
                }

                $locked->syrian_site_id = null;

                if ($locked->official_entity_id === null && $locked->gov_app_id === null && $authoritativeHasOwnRow) {
                    $locked->is_active = false;
                }

                $locked->save();
            }, 5);
        }

        // If the authoritative owner didn't already have its own GovWebSite row,
        // let GovWebAutoSync claim the newly detached row by canonical_host so
        // its audit history is preserved seamlessly.
        if (! $authoritativeHasOwnRow) {
            if ($match['source'] === 'official_entity') {
                $entity = OfficialEntity::with('category')->find($match['source_id']);
                if ($entity !== null) {
                    $govWebAutoSync->syncOfficialEntity($entity);
                }
            } else {
                $app = GovApp::find($match['source_id']);
                if ($app !== null) {
                    $govWebAutoSync->syncGovApp($app);
                }
            }
        }
    }
}
