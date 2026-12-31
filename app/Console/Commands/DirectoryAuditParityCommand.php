<?php

namespace App\Console\Commands;

use App\Services\Directories\DirectoryParityService;
use Illuminate\Console\Command;

class DirectoryAuditParityCommand extends Command
{
    protected $signature = 'directory:audit-parity {--json : Output raw JSON report}';

    protected $description = 'Audit cross-directory parity and drift across SyOfficial, GovApps, Syrian Sites, GovWeb, and Syrians Abroad.';

    public function handle(DirectoryParityService $parity): int
    {
        $report = $parity->auditParity();

        if ((bool) $this->option('json')) {
            $encoded = json_encode($report, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            $this->line($encoded !== false ? $encoded : '{}');

            return self::SUCCESS;
        }

        $summary = $report['summary'];
        $totalFindings = array_sum($summary);

        $this->table(
            ['Check', 'Findings'],
            [
                ['Duplicate syrian_sites root hosts', (string) $summary['duplicate_syrian_site_hosts']],
                ['Missing gov_web from official_entities', (string) $summary['missing_gov_web_from_official']],
                ['Missing gov_web from gov_apps', (string) $summary['missing_gov_web_from_govapps']],
                ['Missing gov_web from tracked syrian_sites', (string) $summary['missing_gov_web_from_tracked_sites']],
                ['Unlinked abroad Syrian gov/mission resources', (string) $summary['unlinked_abroad_syrian_gov']],
                ['Orphaned gov_web links', (string) $summary['orphaned_gov_web_links']],
                ['Legacy SyOfficial people entities', (string) $summary['legacy_syofficial_people_entities']],
                ['Unlinked promise speakers matching GovtOfficial', (string) $summary['unlinked_promise_speakers']],
                ['Unlinked poll candidates matching GovtOfficial', (string) $summary['unlinked_candidates']],
            ],
        );

        if ($totalFindings === 0) {
            $this->info('All directories are in parity.');

            return self::SUCCESS;
        }

        if ($report['duplicate_syrian_site_hosts'] !== []) {
            $this->newLine();
            $this->warn('Duplicate syrian_sites root hosts:');
            $this->table(
                ['site_id', 'slug', 'url', 'matched_source'],
                array_map(static fn (array $r): array => [
                    (string) $r['syrian_site_id'],
                    $r['slug'],
                    $r['url'],
                    $r['matched_source'].':'.$r['matched_source_id'],
                ], $report['duplicate_syrian_site_hosts']),
            );
        }

        if ($report['missing_gov_web_from_official'] !== []) {
            $this->newLine();
            $this->warn('Missing gov_web_sites from official_entities:');
            $this->table(
                ['entity_id', 'category', 'host', 'url'],
                array_map(static fn (array $r): array => [
                    $r['official_entity_id'],
                    $r['category_id'],
                    $r['canonical_host'],
                    $r['url'],
                ], $report['missing_gov_web_from_official']),
            );
        }

        if ($report['missing_gov_web_from_govapps'] !== []) {
            $this->newLine();
            $this->warn('Missing gov_web_sites from gov_apps:');
            $this->table(
                ['gov_app_id', 'entity_id', 'host', 'url'],
                array_map(static fn (array $r): array => [
                    $r['gov_app_id'],
                    $r['official_entity_id'] ?? '-',
                    $r['canonical_host'],
                    $r['url'],
                ], $report['missing_gov_web_from_govapps']),
            );
        }

        if ($report['missing_gov_web_from_tracked_sites'] !== []) {
            $this->newLine();
            $this->warn('Missing gov_web_sites from tracked/.gov.sy syrian_sites:');
            $this->table(
                ['site_id', 'slug', 'host', 'track_flag', 'is_gov_sy'],
                array_map(static fn (array $r): array => [
                    (string) $r['syrian_site_id'],
                    $r['slug'],
                    $r['canonical_host'],
                    $r['track_in_gov_web'] ? 'yes' : 'no',
                    $r['is_gov_sy'] ? 'yes' : 'no',
                ], $report['missing_gov_web_from_tracked_sites']),
            );
        }

        if ($report['unlinked_abroad_syrian_gov'] !== []) {
            $this->newLine();
            $this->warn('Unlinked abroad Syrian government/mission resources:');
            $this->table(
                ['id', 'slug', 'kind', 'host', 'suggested_entity'],
                array_map(static fn (array $r): array => [
                    (string) $r['abroad_resource_id'],
                    $r['slug'],
                    $r['kind'],
                    $r['canonical_host'] ?: '-',
                    $r['suggested_official_entity_id'] ?? '-',
                ], $report['unlinked_abroad_syrian_gov']),
            );
        }

        if ($report['orphaned_gov_web_links'] !== []) {
            $this->newLine();
            $this->warn('Orphaned gov_web_sites links:');
            $this->table(
                ['slug', 'link_type', 'linked_id', 'reason'],
                array_map(static fn (array $r): array => [
                    $r['slug'],
                    $r['link_type'],
                    $r['linked_id'],
                    $r['reason'],
                ], $report['orphaned_gov_web_links']),
            );
        }

        if ($report['legacy_syofficial_people_entities'] !== []) {
            $this->newLine();
            $this->warn('Legacy active official_entities in people categories (migrate to /govtcvs):');
            $this->table(
                ['entity_id', 'category', 'name_ar', 'linked_official_slug'],
                array_map(static fn (array $r): array => [
                    $r['official_entity_id'],
                    $r['category_id'],
                    $r['name_ar'],
                    $r['linked_govt_official_slug'] ?? '-',
                ], $report['legacy_syofficial_people_entities']),
            );
        }

        if ($report['unlinked_promise_speakers'] !== []) {
            $this->newLine();
            $this->warn('Approved promise_speakers missing govt_official_id:');
            $this->table(
                ['speaker_id', 'name', 'suggested_official_slug'],
                array_map(static fn (array $r): array => [
                    $r['promise_speaker_id'],
                    $r['name'],
                    $r['suggested_govt_official_slug'],
                ], $report['unlinked_promise_speakers']),
            );
        }

        if ($report['unlinked_candidates'] !== []) {
            $this->newLine();
            $this->warn('Active candidates missing govt_official_id:');
            $this->table(
                ['candidate_id', 'poll_id', 'name', 'suggested_official_slug'],
                array_map(static fn (array $r): array => [
                    $r['candidate_id'],
                    $r['poll_id'],
                    $r['name'],
                    $r['suggested_govt_official_slug'],
                ], $report['unlinked_candidates']),
            );
        }

        $this->comment(sprintf('Found %d parity drift item(s) across directories.', $totalFindings));

        return self::SUCCESS;
    }
}
