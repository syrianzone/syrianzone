<?php

namespace App\Console\Commands;

use App\Models\GovApp;
use App\Models\GovWebSite;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Services\GovWeb\GovWebAutoSync;
use App\Services\Promises\SpeakerDirectory;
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
            $siteId = (int) $entry['site']->id;
            $match = $entry['match'];

            $wasDeactivated = DB::transaction(function () use ($siteId, $match, $hasGovWeb, $govWebAutoSync): bool {
                /** @var SyrianSite|null $lockedSite */
                $lockedSite = SyrianSite::query()->whereKey($siteId)->lockForUpdate()->first();
                if ($lockedSite === null || ! (bool) $lockedSite->is_active) {
                    return false;
                }

                $authoritativeEntity = null;
                $authoritativeApp = null;
                $authoritativeUrl = null;

                if ($match['source'] === 'official_entity') {
                    $authoritativeEntity = OfficialEntity::with('category')->whereKey($match['source_id'])->first();
                    if (
                        $authoritativeEntity === null
                        || ! (bool) $authoritativeEntity->is_active
                        || $authoritativeEntity->category === null
                        || ! (bool) $authoritativeEntity->category->is_active
                        || in_array((string) $authoritativeEntity->category_id, SpeakerDirectory::PEOPLE_CATEGORIES, true)
                    ) {
                        return false;
                    }
                    $rawUrl = is_array($authoritativeEntity->socials) ? ($authoritativeEntity->socials['website'] ?? null) : null;
                    $authoritativeUrl = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                } else {
                    $authoritativeApp = GovApp::query()->whereKey($match['source_id'])->first();
                    if ($authoritativeApp === null || $authoritativeApp->trashed() || ! (bool) $authoritativeApp->is_active) {
                        return false;
                    }
                    $rawUrl = is_array($authoritativeApp->links) ? ($authoritativeApp->links['official'] ?? null) : null;
                    $authoritativeUrl = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                }

                if ($authoritativeUrl === null) {
                    return false;
                }

                $siteHost = $lockedSite->canonical_host ?: CanonicalHost::extract($lockedSite->url);
                $authHost = CanonicalHost::extract($authoritativeUrl);
                if (
                    $siteHost === ''
                    || $siteHost !== $authHost
                    || ! SyrianSitesDirectory::isDuplicateOfProjected($lockedSite->url, $authoritativeUrl)
                ) {
                    return false;
                }

                $lockedSite->is_active = false;
                $lockedSite->save();

                if ($hasGovWeb) {
                    $this->relinkGovWebRows($siteId, $match, $authoritativeEntity, $authoritativeApp, $govWebAutoSync);
                }

                return true;
            }, 5);

            if ($wasDeactivated) {
                $deactivated++;
            }
        }

        SyrianSite::forgetPublicCache();

        $this->info(sprintf('Deactivated %d redundant syrian_sites row(s) and cleared the public /sites cache.', $deactivated));

        return self::SUCCESS;
    }

    /**
     * Must be called inside the duplicate deactivation transaction so ownership
     * detachment and reconciliation commit or roll back atomically.
     *
     * @param  array{source: 'official_entity'|'gov_app', source_id: string, name: string, url: string}  $match
     */
    private function relinkGovWebRows(
        int $siteId,
        array $match,
        ?OfficialEntity $authoritativeEntity,
        ?GovApp $authoritativeApp,
        GovWebAutoSync $govWebAutoSync,
    ): void {
        $rows = GovWebSite::query()->where('syrian_site_id', $siteId)->lockForUpdate()->get();
        if ($rows->isEmpty()) {
            return;
        }

        $authoritativeHasOwnRow = $match['source'] === 'official_entity'
            ? GovWebSite::query()
                ->where('official_entity_id', $match['source_id'])
                ->where('is_active', true)
                ->whereNull('syrian_site_id')
                ->where(fn ($q) => $q->where('category', '!=', 'govapp')->orWhereNull('gov_app_id'))
                ->exists()
            : GovWebSite::query()
                ->where('gov_app_id', $match['source_id'])
                ->where('is_active', true)
                ->whereNull('syrian_site_id')
                ->exists();

        foreach ($rows as $locked) {
            $locked->syrian_site_id = null;

            if ($locked->official_entity_id === null && $locked->gov_app_id === null && $authoritativeHasOwnRow) {
                $locked->is_active = false;
            }

            $locked->save();
        }

        // If the authoritative owner didn't already have its own GovWebSite row,
        // let GovWebAutoSync claim the newly detached active row by canonical_host
        // so its audit history is preserved seamlessly.
        if (! $authoritativeHasOwnRow) {
            if ($match['source'] === 'official_entity' && $authoritativeEntity !== null) {
                $govWebAutoSync->syncOfficialEntity($authoritativeEntity);
            } elseif ($authoritativeApp !== null) {
                $govWebAutoSync->syncGovApp($authoritativeApp);
            }
        }
    }
}
