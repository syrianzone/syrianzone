<?php

namespace App\Console\Commands;

use App\Models\GovtOfficial;
use App\Models\OfficialEntity;
use App\Services\Promises\SpeakerDirectory;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class MigrateSyOfficialPeopleCommand extends Command
{
    protected $signature = 'syofficial:migrate-people-to-govtcvs
        {--apply : Copy socials/category to linked GovtOfficial and deactivate legacy official_entities people rows (default is dry-run)}';

    protected $description = 'Migrate active people rows in official_entities (ministers, governors, public_figures) into GovtOfficial and deactivate legacy duplicates.';

    public function handle(): int
    {
        $apply = (bool) $this->option('apply');

        $entities = OfficialEntity::query()
            ->where('is_active', true)
            ->whereIn('category_id', SpeakerDirectory::PEOPLE_CATEGORIES)
            ->orderBy('category_id')
            ->orderBy('order_column')
            ->orderBy('id')
            ->get();

        if ($entities->isEmpty()) {
            $this->info('No active legacy people rows found in official_entities.');

            return self::SUCCESS;
        }

        $linkedOfficials = GovtOfficial::query()
            ->whereIn('official_entity_id', $entities->pluck('id')->all())
            ->get()
            ->keyBy('official_entity_id');

        $rows = [];
        $linkedReady = 0;
        $unlinkedNeedsCv = 0;
        $migrated = 0;

        foreach ($entities as $entity) {
            /** @var GovtOfficial|null $official */
            $official = $linkedOfficials->get($entity->id);

            if ($official === null) {
                $unlinkedNeedsCv++;
                $rows[] = [
                    (string) $entity->id,
                    (string) $entity->category_id,
                    (string) ($entity->name_ar ?: $entity->name),
                    'unlinked_needs_cv',
                    '-',
                ];

                continue;
            }

            $linkedReady++;
            $rows[] = [
                (string) $entity->id,
                (string) $entity->category_id,
                (string) ($entity->name_ar ?: $entity->name),
                'linked_ready',
                (string) $official->slug,
            ];

            if (! $apply) {
                continue;
            }

            DB::transaction(function () use ($entity, $official): void {
                $mergedSocials = is_array($official->socials) ? $official->socials : [];
                $entitySocials = is_array($entity->socials) ? $entity->socials : [];

                foreach ($entitySocials as $platform => $url) {
                    $key = is_string($platform) ? trim($platform) : '';
                    $val = is_string($url) ? trim($url) : '';
                    if ($key === '' || $val === '' || (! str_starts_with($val, 'http://') && ! str_starts_with($val, 'https://'))) {
                        continue;
                    }
                    if (! isset($mergedSocials[$key]) || trim((string) $mergedSocials[$key]) === '') {
                        $mergedSocials[$key] = $val;
                    }
                }

                $updates = [];
                if ($mergedSocials !== [] && $mergedSocials !== ($official->socials ?? [])) {
                    $updates['socials'] = $mergedSocials;
                }
                if (blank($official->syofficial_category_id)) {
                    $updates['syofficial_category_id'] = (string) $entity->category_id;
                }
                if ($updates !== []) {
                    $official->update($updates);
                }

                $entity->is_active = false;
                $entity->save();
            });

            $migrated++;
        }

        $this->table(
            ['entity_id', 'category_id', 'name_ar', 'status', 'govt_official_slug'],
            $rows,
        );

        if ($apply) {
            if ($migrated > 0) {
                Cache::forget(SyOfficialDirectoryService::ENTITIES_CACHE_KEY);
            }
            $this->info(sprintf(
                'Applied migration: %d legacy people row(s) migrated and deactivated, %d unlinked row(s) left active (unlinked_needs_cv).',
                $migrated,
                $unlinkedNeedsCv,
            ));
        } else {
            $this->comment(sprintf(
                'Dry-run complete: %d linked_ready, %d unlinked_needs_cv. Re-run with --apply to migrate linked rows.',
                $linkedReady,
                $unlinkedNeedsCv,
            ));
        }

        return self::SUCCESS;
    }
}
