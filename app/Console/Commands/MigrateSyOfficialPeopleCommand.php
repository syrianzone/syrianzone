<?php

namespace App\Console\Commands;

use App\Models\GovtOfficial;
use App\Models\OfficialCategory;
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

        $activePeopleCategorySet = OfficialCategory::query()
            ->where('is_active', true)
            ->whereIn('id', SpeakerDirectory::PEOPLE_CATEGORIES)
            ->pluck('id')
            ->map(static fn (mixed $id): string => (string) $id)
            ->flip()
            ->all();

        $linkedOfficials = GovtOfficial::query()
            ->with([
                'officialEntity',
                'houseMember',
                'candidate',
                'promiseSpeaker.candidate',
                'promiseSpeaker.officialEntity',
                'promiseSpeaker.houseMember',
            ])
            ->whereIn('official_entity_id', $entities->pluck('id')->all())
            ->get()
            ->keyBy('official_entity_id');

        $rows = [];
        $linkedReady = 0;
        $unlinkedNeedsCv = 0;
        $skippedNotPublic = 0;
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

            if ($official->publish_status !== 'published') {
                $skippedNotPublic++;
                $rows[] = [
                    (string) $entity->id,
                    (string) $entity->category_id,
                    (string) ($entity->name_ar ?: $entity->name),
                    'draft_or_archived',
                    (string) $official->slug,
                ];

                continue;
            }

            $updates = $this->plannedUpdates($official, $entity);

            $preview = clone $official;
            if (array_key_exists('socials', $updates)) {
                $preview->socials = $updates['socials'];
            }
            if (array_key_exists('syofficial_category_id', $updates)) {
                $preview->syofficial_category_id = $updates['syofficial_category_id'];
            }

            $projectedCategory = SyOfficialDirectoryService::resolveProjectedPeopleCategory($preview, $activePeopleCategorySet);
            if ($projectedCategory === null) {
                $skippedNotPublic++;
                $rows[] = [
                    (string) $entity->id,
                    (string) $entity->category_id,
                    (string) ($entity->name_ar ?: $entity->name),
                    'inactive_category',
                    (string) $official->slug,
                ];

                continue;
            }

            if ($preview->syOfficialSocials() === []) {
                $skippedNotPublic++;
                $rows[] = [
                    (string) $entity->id,
                    (string) $entity->category_id,
                    (string) ($entity->name_ar ?: $entity->name),
                    'no_public_socials',
                    (string) $official->slug,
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

            DB::transaction(function () use ($entity, $official, $updates): void {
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
                'Applied migration: %d legacy people row(s) migrated and deactivated, %d linked row(s) skipped (not publicly projectable), %d unlinked row(s) left active (unlinked_needs_cv).',
                $migrated,
                $skippedNotPublic,
                $unlinkedNeedsCv,
            ));
        } else {
            $this->comment(sprintf(
                'Dry-run complete: %d linked_ready, %d linked_not_public, %d unlinked_needs_cv. Re-run with --apply to migrate linked_ready rows.',
                $linkedReady,
                $skippedNotPublic,
                $unlinkedNeedsCv,
            ));
        }

        return self::SUCCESS;
    }

    /**
     * Compute the socials/category fields to copy onto the linked GovtOfficial.
     *
     * Respects an explicitly emptied `$official->socials === []` map so removed
     * links are never restored from legacy rows.
     *
     * @return array<string, mixed>
     */
    private function plannedUpdates(GovtOfficial $official, OfficialEntity $entity): array
    {
        $updates = [];

        if ($official->socials !== []) {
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

            if ($mergedSocials !== [] && $mergedSocials !== ($official->socials ?? [])) {
                $updates['socials'] = $mergedSocials;
            }
        }

        if (blank($official->syofficial_category_id)) {
            $updates['syofficial_category_id'] = (string) $entity->category_id;
        }

        return $updates;
    }
}
