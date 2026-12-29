<?php

namespace App\Services\Aman;

use App\Models\Crossing;
use App\Models\GovWebSite;
use App\Services\Abroad\AbroadDirectory;
use App\Services\Codex\CodexData;
use App\Services\ExternalData\ExternalSheetCache;
use App\Services\GovApps\GovAppPresenter;
use App\Services\GovApps\GovAppService;
use App\Services\Jobs\JobDirectory;
use App\Services\Jobs\JobSources;
use App\Services\Phonebook\PhonebookCache;
use App\Services\Sites\SyrianSitesDirectory;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialPresenter;
use App\Support\CanonicalHost;
use App\Support\Facts;
use App\Support\Seo\Pages;
use Illuminate\Support\Facades\Cache;

/** Projects published links from the same records their source pages read. */
final class AmanLinkDirectory
{
    public function __construct(
        private readonly SyrianSitesDirectory $sites,
        private readonly AbroadDirectory $abroad,
        private readonly GovAppService $apps,
        private readonly GovAppPresenter $appPresenter,
        private readonly SyOfficialPresenter $officialPresenter,
        private readonly JobDirectory $jobs,
        private readonly CodexData $codex,
    ) {}

    /** @return list<array{source: string, name: string, href: string, kind: string, match: 'exact'|'host'}> */
    public function matches(AmanLink $link): array
    {
        $index = Cache::remember('aman:link-directory:v2', 60, fn () => $this->index());
        $hostKey = CanonicalHost::extract($link->host);
        $identity = self::publicIdentity($link->url);
        $site = $this->syrianZoneMatch($link);
        $matches = $site === null ? [] : ['syrian_zone' => $site];
        foreach ($index[$hostKey] ?? [] as $entry) {
            if ($entry['url'] === $link->url || ($identity !== null && $entry['identity'] === $identity)) {
                $match = 'exact';
            } elseif ($entry['covers_host'] && ($entry['host'] === $link->host || CanonicalHost::isGovSyHost($link->host))) {
                // Only treat www variants of governmental domains as a host
                // match. Never imply that another path or scheme was listed.
                $match = 'host';
            } else {
                continue;
            }

            unset($entry['url'], $entry['host'], $entry['covers_host'], $entry['identity']);
            $key = $entry['source']."\n".$entry['href']."\n".$entry['name'];
            if (! isset($matches[$key]) || $match === 'exact') {
                $matches[$key] = [...$entry, 'match' => $match];
            }
        }

        uasort($matches, fn ($a, $b) => ($b['match'] === 'exact') <=> ($a['match'] === 'exact'));

        return array_slice(array_values($matches), 0, 24);
    }

    /** @return array{source: string, name: string, href: string, kind: string, match: 'exact'|'host'}|null */
    private function syrianZoneMatch(AmanLink $link): ?array
    {
        $base = rtrim(Facts::site()['base_url'], '/');
        if ($link->host === CanonicalHost::extract($base, stripWww: false)) {
            $path = parse_url($link->url, PHP_URL_PATH) ?: '/';
            $page = Pages::get($path);

            return [
                'source' => 'syrian_zone',
                'name' => $page['title'] ?? config('seo.alternate_name'),
                'href' => $page['path'] ?? '/',
                'kind' => 'website',
                'match' => $page !== null && $link->url === $base.$page['path'] ? 'exact' : 'host',
            ];
        }

        if ($link->host === CanonicalHost::extract(Facts::media()['public_base'], stripWww: false)) {
            return ['source' => 'syrian_zone', 'name' => 'وسائط المساحة السورية', 'href' => '/', 'kind' => 'website', 'match' => 'host'];
        }

        return null;
    }

    private static function publicIdentity(string $url): ?string
    {
        // These services treat root identifiers as case-insensitive. Keep the
        // exception narrow: unrelated accounts and additional paths stay distinct.
        if (preg_match('#^https://github\.com/([a-z\d-]+/[a-z\d_.-]+?)(?:\.git)?/?$#iD', $url, $match)) {
            return 'github:'.strtolower($match[1]);
        }
        if (preg_match('#^https://x\.com/([a-z\d_]+)/?$#iD', $url, $match)) {
            return 'x:'.strtolower($match[1]);
        }

        return null;
    }

    private function index(): array
    {
        $index = [];
        $add = static function ($url, string $source, string $name, string $href, string $kind) use (&$index): void {
            $link = is_string($url) ? AmanLink::parse($url) : null;
            if ($link === null || $name === '') {
                return;
            }

            $index[CanonicalHost::extract($link->host)][] = [
                'url' => $link->url, 'host' => $link->host,
                'covers_host' => $link->isHomepage && in_array($kind, ['website', 'government'], true),
                'identity' => $source === 'syrian_zone' || $kind === 'project_repo' ? self::publicIdentity($link->url) : null,
                'source' => $source, 'name' => $name, 'href' => $href, 'kind' => $kind,
            ];
        };

        foreach (GovWebSite::query()->where('is_active', true)->get(['slug', 'url', 'name_ar']) as $site) {
            $add($site->url, 'gov_web', $site->name_ar, '/gov-web/'.$site->slug, 'government');
        }

        $ministries = [];
        foreach (Facts::ministries()['ministries'] as $ministry) {
            if (($ministry['status'] ?? null) === 'current' && ! empty($ministry['official_entity_id'])) {
                $ministries[$ministry['official_entity_id']] = $ministry['slug'];
            }
        }
        foreach (SyOfficialDirectoryService::publicEntities($this->officialPresenter) as $entity) {
            $name = $entity['name_ar'] ?: $entity['name'];
            foreach ((array) $entity['socials'] as $platform => $url) {
                $kind = $platform === 'website' ? 'government' : 'account';
                $add($url, 'syofficial', $name, '/syofficial?q='.rawurlencode($name), $kind);
                if (isset($ministries[$entity['id']])) {
                    $add($url, 'ministries', $name, '/ministries/'.$ministries[$entity['id']], $kind);
                }
            }
        }

        $sites = $this->sites->all(throwOnFailure: true);
        if ($sites === [] && ! $this->sites->hasAnyManagedRecords()) {
            [$cached] = ExternalSheetCache::read(ExternalSheetCache::SITES);
            $sites = $cached ?? [];
        }
        foreach ($sites as $site) {
            $name = $site['name'];
            $add($site['url'], 'sites', $name, '/sites?q='.rawurlencode($name), 'website');
        }

        foreach ($this->appPresenter->publicItems($this->apps->activeApps()) as $app) {
            foreach ($app['links'] as $channel => $url) {
                $add($url, 'govapps', $app['name'], '/govapps/'.$app['id'], $channel === 'official' ? 'website' : 'app');
            }
        }

        $crossings = Crossing::publicDataset()['meta'];
        $add($crossings['sourceUrl'] ?? null, 'crossings', $crossings['source'] ?? 'المنافذ الحدودية', '/crossings', 'government');

        foreach ($this->abroad->resources() as $resource) {
            $href = $resource['country'] ? '/abroad/'.$resource['country'] : '/abroad';
            $add($resource['url'], 'abroad', $resource['name_ar'], $href, 'resource');
            foreach ($resource['channels'] as $channel) {
                $add($channel['url'], 'abroad', $resource['name_ar'], $href, 'resource');
            }
        }

        foreach (PhonebookCache::entries() as $entry) {
            $add($entry['source_url'] ?? null, 'phonebook', $entry['name_ar'], '/phonebook?q='.rawurlencode($entry['name_ar']), 'reference');
        }

        $currency = Facts::currency();
        $add($currency['exchange_info']['portal_url'] ?? null, 'currency', 'منصة مصرف سورية المركزي لاستبدال العملة', '/currency', 'government');
        foreach ($currency['meta']['sources'] ?? [] as $source) {
            $add($source['url'], 'currency', $source['label_ar'], '/currency', 'reference');
        }

        foreach (JobSources::portals() as $portal) {
            $add($portal['url'], 'jobs', $portal['name'], '/jobs#jobs-portals', 'resource');
        }
        foreach ($this->jobs->jobs() as $job) {
            $name = $job['organization'].' · '.$job['title'];
            $add($job['official_url'], 'jobs', $name, '/jobs', 'resource');
            $add($job['url'], 'jobs', $name, '/jobs', 'resource');
        }

        // The identity page marks its original domain as historical.
        foreach (Facts::syid()['meta']['sources'] ?? [] as $source) {
            $add($source['url'], 'syid', $source['label_ar'], '/syid/logo', 'reference');
        }

        foreach (config('seo.same_as', []) as $profile) {
            $add($profile, 'syrian_zone', config('seo.alternate_name'), '/about', 'account');
        }

        $siteBase = rtrim(Facts::site()['base_url'], '/');
        foreach ($this->codex->allProjects() as $project) {
            $name = $project['name_ar'] ?: $project['name'];
            $href = '/codex/projects/'.$project['slug'];
            $repository = $project['github_url'] ?: ($project['github_repo'] ? 'https://github.com/'.$project['github_repo'] : null);
            $add($siteBase.$href, 'codex', $name, $href, 'resource');
            $add($repository, 'codex', $name, $href, 'project_repo');
            $add($project['homepage_url'], 'codex', $name, $href, 'project_site');
            $add($project['docs_url'] ?: ($repository ? rtrim($repository, '/').'#readme' : null), 'codex', $name, $href, 'project_docs');
        }

        return $index;
    }
}
