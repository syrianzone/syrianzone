<?php

namespace App\Services\GovtCvs;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\GovtCvActionException;
use App\Models\Candidate;
use App\Models\GovtCvEntry;
use App\Models\GovtEvidenceLink;
use App\Models\GovtOfficial;
use App\Models\GovtOfficialAlias;
use App\Models\HouseMember2026;
use App\Models\PromiseSpeaker;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Support\ArabicPersonName;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use App\Support\Images\ImageSanitizer;
use App\Support\Images\UnprocessableImage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Intervention\Image\Encoders\WebpEncoder;

/**
 * Writes to `GovtOfficial`, its aliases, CV entries, evidence links, and portrait uploads,
 * transport-free.
 */
final class GovtOfficialEditor
{
    /** Longest edge of a stored portrait; the pages show it far smaller. */
    private const PORTRAIT_EDGE = 1200;

    public function __construct(
        private readonly GovtTenureTracker $tracker,
        private readonly GovtCvPolicy $policy,
    ) {}

    /**
     * @throws GovtCvActionException<404> notFound
     */
    public function findOfficial(string $id): GovtOfficial
    {
        return GovtOfficial::find($id)
            ?? GovtOfficial::where('slug', $id)->first()
            ?? throw GovtCvActionException::notFound();
    }

    /**
     * @throws GovtCvActionException<404> notFound
     */
    public function findCvEntry(string $id, ?GovtOfficial $official = null): GovtCvEntry
    {
        $query = GovtCvEntry::query();
        if ($official !== null) {
            $query->where('official_id', $official->id);
        }

        return $query->find($id) ?? throw GovtCvActionException::notFound('بند السيرة الذاتية');
    }

    /**
     * @throws GovtCvActionException<404> notFound
     */
    public function findEvidenceLink(string $id, ?GovtOfficial $official = null): GovtEvidenceLink
    {
        $query = GovtEvidenceLink::query();
        if ($official !== null) {
            $query->where('official_id', $official->id);
        }

        return $query->find($id) ?? throw GovtCvActionException::notFound('الدليل');
    }

    /**
     * Create or update a `GovtOfficial` record.
     *
     * Enforces optimistic `version` locking on updates when `version` is provided
     * in `$data`, generates or validates unique slugs, syncs `aliases` when present,
     * and recomputes derived official summary fields.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403> missing
     * @throws GovtCvActionException<404> notFound
     * @throws GovtCvActionException<409> slugTaken, staleEdit
     */
    public function saveOfficial(Actor $actor, ?GovtOfficial $official, array $data): GovtOfficial
    {
        $this->policy->authorize($actor, $official === null ? GovtCvPolicy::CREATE : GovtCvPolicy::EDIT);

        return $this->persistOfficial($official, $data, $actor);
    }

    /**
     * Take an official back to draft. A publish-state change, so it needs the
     * publish capability like publish() and archive(), not the edit one.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws GovtCvActionException<404> notFound
     * @throws GovtCvActionException<409> slugTaken, staleEdit
     */
    public function unpublish(Actor $actor, GovtOfficial $official): GovtOfficial
    {
        $this->policy->authorize($actor, GovtCvPolicy::PUBLISH);

        return $this->persistOfficial($official, ['publish_status' => 'draft'], null);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function persistOfficial(?GovtOfficial $official, array $data, ?Actor $actor): GovtOfficial
    {
        return DB::transaction(function () use ($official, $data, $actor) {
            if ($official !== null) {
                $official = GovtOfficial::query()->lockForUpdate()->find($official->id)
                    ?? throw GovtCvActionException::notFound();

                if (isset($data['version']) && (int) $data['version'] !== (int) $official->version) {
                    throw GovtCvActionException::staleEdit((int) $official->version);
                }
            }

            // Changing the publish state is publishing, whichever endpoint
            // carries it. The editor form sends publish_status with every save,
            // so only a change (or creating anything but a draft) needs the
            // publish capability. Compared with the locked row, so a status
            // a publisher set after the caller read the official is never
            // silently undone by an editor's save. A null actor is a caller
            // that already authorized the change (unpublish()).
            $requested = $data['publish_status'] ?? null;
            if ($actor !== null && $requested !== null && $requested !== ($official?->publish_status ?? 'draft')) {
                $this->policy->authorize($actor, GovtCvPolicy::PUBLISH);
            }

            $fullNameAr = trim((string) ($data['full_name_ar'] ?? $official?->full_name_ar ?? ''));
            $displayNameAr = trim((string) ($data['display_name_ar'] ?? $official?->display_name_ar ?? ''));
            if ($displayNameAr === '') {
                $displayNameAr = ArabicPersonName::cleanName($fullNameAr) ?: $fullNameAr;
            }

            $honorificAr = array_key_exists('honorific_ar', $data)
                ? $data['honorific_ar']
                : ($official ? $official->honorific_ar : ArabicPersonName::extractHonorific($fullNameAr));

            $fullNameEn = array_key_exists('full_name_en', $data) ? $data['full_name_en'] : $official?->full_name_en;

            $rawSlug = trim((string) ($data['slug'] ?? $official?->slug ?? ''));
            $slug = $rawSlug !== ''
                ? $rawSlug
                : $this->uniqueSlug($fullNameEn ?: $displayNameAr ?: $fullNameAr, $official?->id);

            if (GovtOfficial::query()->where('slug', $slug)->when($official, fn ($q) => $q->whereKeyNot($official->id))->exists()) {
                throw GovtCvActionException::slugTaken($slug);
            }

            $publishStatus = (string) ($data['publish_status'] ?? $official?->publish_status ?? 'draft');
            $publishedAt = $official?->published_at;
            if ($publishStatus === 'published' && $publishedAt === null) {
                $publishedAt = now();
            }

            $oldCandidateId = $official?->candidate_id;
            $oldSpeakerId = $official?->promise_speaker_id;
            $oldHouseMemberId = $official?->house_member_id;

            $socials = array_key_exists('socials', $data)
                ? $this->normalizeSocialMap($data['socials'], explicitClearAsEmpty: $official !== null)
                : $official?->socials;

            $syofficialCategoryId = array_key_exists('syofficial_category_id', $data)
                ? (is_string($data['syofficial_category_id']) && trim($data['syofficial_category_id']) !== '' ? trim($data['syofficial_category_id']) : null)
                : $official?->syofficial_category_id;

            $candidateId = array_key_exists('candidate_id', $data)
                ? (is_string($data['candidate_id']) && trim($data['candidate_id']) !== '' ? trim($data['candidate_id']) : null)
                : $official?->candidate_id;
            $promiseSpeakerId = array_key_exists('promise_speaker_id', $data)
                ? (is_string($data['promise_speaker_id']) && trim($data['promise_speaker_id']) !== '' ? trim($data['promise_speaker_id']) : null)
                : $official?->promise_speaker_id;
            $officialEntityId = array_key_exists('official_entity_id', $data)
                ? (is_string($data['official_entity_id']) && trim($data['official_entity_id']) !== '' ? trim($data['official_entity_id']) : null)
                : $official?->official_entity_id;
            $houseMemberId = array_key_exists('house_member_id', $data)
                ? ($data['house_member_id'] !== null && $data['house_member_id'] !== '' ? (int) $data['house_member_id'] : null)
                : $official?->house_member_id;

            $attributes = [
                'slug' => $slug,
                'full_name_ar' => $fullNameAr,
                'display_name_ar' => $displayNameAr,
                'full_name_en' => $fullNameEn,
                'honorific_ar' => $honorificAr,
                'bio_summary_ar' => array_key_exists('bio_summary_ar', $data) ? $data['bio_summary_ar'] : $official?->bio_summary_ar,
                'office_status' => (string) ($data['office_status'] ?? $official?->office_status ?? 'in_office'),
                'highest_tier' => (string) ($data['highest_tier'] ?? $official?->highest_tier ?? 'minister'),
                'birth_year' => array_key_exists('birth_year', $data) ? $data['birth_year'] : $official?->birth_year,
                'birth_place_ar' => array_key_exists('birth_place_ar', $data) ? $data['birth_place_ar'] : $official?->birth_place_ar,
                'gender' => array_key_exists('gender', $data) ? $data['gender'] : $official?->gender,
                'languages' => array_key_exists('languages', $data) ? $data['languages'] : $official?->languages,
                'portrait_url' => array_key_exists('portrait_url', $data) ? $data['portrait_url'] : $official?->portrait_url,
                'socials' => $socials,
                'syofficial_category_id' => $syofficialCategoryId,
                'cv_completeness' => (string) ($data['cv_completeness'] ?? $official?->cv_completeness ?? 'positions_only'),
                'first_seen_in_office_at' => array_key_exists('first_seen_in_office_at', $data)
                    ? $data['first_seen_in_office_at']
                    : $official?->first_seen_in_office_at?->format('Y-m-d'),
                'last_seen_in_office_at' => array_key_exists('last_seen_in_office_at', $data)
                    ? $data['last_seen_in_office_at']
                    : $official?->last_seen_in_office_at?->format('Y-m-d'),
                'candidate_id' => $candidateId,
                'promise_speaker_id' => $promiseSpeakerId,
                'official_entity_id' => $officialEntityId,
                'house_member_id' => $houseMemberId,
                'publish_status' => $publishStatus,
                'verification_level' => (string) ($data['verification_level'] ?? $official?->verification_level ?? 'editorial'),
                'published_at' => $publishedAt,
            ];

            if ($official === null) {
                $official = GovtOfficial::create($attributes + ['version' => 1]);
            } else {
                $official->update($attributes);
                $official->increment('version');
            }

            $this->syncReciprocalLinks($official, $oldCandidateId, $oldSpeakerId, $oldHouseMemberId);

            if (array_key_exists('aliases', $data) && is_array($data['aliases'])) {
                $this->syncAliases($official, $data['aliases']);
            }

            $saved = $this->tracker->recomputeOfficialSummary($official->fresh());
            $this->forgetSyOfficialCache();

            return $saved;
        });
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function publish(Actor $actor, GovtOfficial $official): GovtOfficial
    {
        $this->policy->authorize($actor, GovtCvPolicy::PUBLISH);

        $official->update([
            'publish_status' => 'published',
            'published_at' => $official->published_at ?? now(),
            'version' => ((int) $official->version) + 1,
        ]);

        $this->forgetSyOfficialCache();

        return $official->fresh();
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function archive(Actor $actor, GovtOfficial $official): GovtOfficial
    {
        $this->policy->authorize($actor, GovtCvPolicy::PUBLISH);

        $official->update([
            'publish_status' => 'archived',
            'version' => ((int) $official->version) + 1,
        ]);

        $this->forgetSyOfficialCache();

        return $official->fresh();
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteOfficial(Actor $actor, GovtOfficial $official): void
    {
        $this->policy->authorize($actor, GovtCvPolicy::DELETE);

        $official->delete();
        $this->forgetSyOfficialCache();
    }

    /**
     * Upload a portrait photo for an official to R2 (or local public disk fallback)
     * under `govtcvs/portraits/`.
     *
     * The upload is never stored as sent: the public file is a WebP this app
     * encoded, so it carries no EXIF and no extension chosen by the client.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws ValidationException when the bytes cannot be decoded
     */
    public function uploadPortrait(Actor $actor, GovtOfficial $official, UploadedFile $file): GovtOfficial
    {
        return $this->uploadPortraitBytes($actor, $official, (string) file_get_contents($file->getRealPath()));
    }

    /**
     * Sanitize raw image bytes to WebP and store as an official's portrait on R2
     * (or local public disk fallback) under `govtcvs/portraits/`.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws ValidationException when the bytes cannot be decoded
     */
    public function uploadPortraitBytes(Actor $actor, GovtOfficial $official, string $binary): GovtOfficial
    {
        $this->policy->authorize($actor, GovtCvPolicy::EDIT);

        try {
            $webp = (string) ImageSanitizer::load($binary, self::PORTRAIT_EDGE)
                ->encode(new WebpEncoder(quality: 85));
        } catch (UnprocessableImage) {
            throw ValidationException::withMessages(['image' => ['تعذرت معالجة الصورة، جرّب صورة بأبعاد أصغر أو بصيغة JPG']]);
        }

        $filename = $official->slug.'-'.Str::lower(Str::random(6)).'.webp';

        if (config('filesystems.media_disk', 'public') === 'r2' && ! empty(config('filesystems.disks.r2.bucket'))) {
            $path = "govtcvs/portraits/{$filename}";
            $disk = Storage::disk('r2');
            if (! $disk->put($path, $webp, 'public')) {
                throw new \RuntimeException("Failed to write official portrait to R2 at {$path}.");
            }
            $url = $disk->url($path);
        } else {
            $rel = "images/govtcvs/portraits/{$filename}";
            if (! Storage::disk('public')->put($rel, $webp)) {
                throw new \RuntimeException("Failed to write official portrait to public disk at {$rel}.");
            }
            $url = '/storage/'.$rel;
        }

        return DB::transaction(function () use ($official, $url): GovtOfficial {
            $locked = GovtOfficial::query()->whereKey($official->id)->lockForUpdate()->first();

            if ($locked === null) {
                throw GovtCvActionException::notFound('المسؤول');
            }

            $locked->update([
                'portrait_url' => $url,
                'version' => ((int) $locked->version) + 1,
            ]);

            $this->forgetSyOfficialCache();

            return $locked->fresh();
        });
    }

    /**
     * Create or update a CV entry on an official.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function saveCvEntry(Actor $actor, GovtOfficial $official, ?GovtCvEntry $entry, array $data): GovtCvEntry
    {
        $this->policy->authorize($actor, GovtCvPolicy::EDIT);

        return DB::transaction(function () use ($official, $entry, $data) {
            $sortOrder = array_key_exists('sort_order', $data) && $data['sort_order'] !== null
                ? (int) $data['sort_order']
                : ($entry !== null ? (int) $entry->sort_order : ((int) ($official->cvEntries()->max('sort_order') ?? -1) + 1));

            $attributes = [
                'official_id' => $official->id,
                'section' => (string) ($data['section'] ?? $entry?->section ?? 'career_history'),
                'title_ar' => trim((string) ($data['title_ar'] ?? $entry?->title_ar ?? '')),
                'organization_ar' => array_key_exists('organization_ar', $data) ? $data['organization_ar'] : $entry?->organization_ar,
                'location_ar' => array_key_exists('location_ar', $data) ? $data['location_ar'] : $entry?->location_ar,
                'start_year' => array_key_exists('start_year', $data) ? $data['start_year'] : $entry?->start_year,
                'end_year' => array_key_exists('end_year', $data) ? $data['end_year'] : $entry?->end_year,
                'is_ongoing' => array_key_exists('is_ongoing', $data) ? (bool) $data['is_ongoing'] : (bool) ($entry?->is_ongoing ?? false),
                'details_ar' => array_key_exists('details_ar', $data) ? $data['details_ar'] : $entry?->details_ar,
                'sort_order' => $sortOrder,
            ];

            if ($entry === null) {
                $entry = GovtCvEntry::create($attributes);
            } else {
                $entry->update($attributes);
            }

            $this->tracker->recomputeOfficialSummary($official);

            return $entry->fresh();
        });
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteCvEntry(Actor $actor, GovtCvEntry $entry): void
    {
        $this->policy->authorize($actor, GovtCvPolicy::EDIT);

        DB::transaction(function () use ($entry) {
            $official = $entry->official;
            $entry->delete();

            if ($official) {
                $this->tracker->recomputeOfficialSummary($official);
            }
        });
    }

    /**
     * Reorder CV entries on an official according to the given ordered IDs.
     *
     * @param  array<int, string>  $orderedIds
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function reorderCvEntries(Actor $actor, GovtOfficial $official, array $orderedIds): void
    {
        $this->policy->authorize($actor, GovtCvPolicy::EDIT);

        DB::transaction(function () use ($official, $orderedIds) {
            foreach (array_values($orderedIds) as $index => $entryId) {
                GovtCvEntry::query()
                    ->where('official_id', $official->id)
                    ->where('id', $entryId)
                    ->update(['sort_order' => $index]);
            }
            $official->touch();
        });
    }

    /**
     * Create or update a sourced evidence link on an official.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function saveEvidenceLink(Actor $actor, GovtOfficial $official, ?GovtEvidenceLink $evidence, array $data): GovtEvidenceLink
    {
        $this->policy->authorize($actor, GovtCvPolicy::EDIT);

        return DB::transaction(function () use ($official, $evidence, $data) {
            $tenureId = array_key_exists('tenure_id', $data) ? $data['tenure_id'] : $evidence?->tenure_id;
            if ($tenureId !== null && ! $official->tenures()->whereKey($tenureId)->exists()) {
                $tenureId = null;
            }

            $attributes = [
                'official_id' => $official->id,
                'tenure_id' => $tenureId,
                'evidence_type' => (string) ($data['evidence_type'] ?? $evidence?->evidence_type ?? 'operational_mention'),
                'paperless_record_id' => array_key_exists('paperless_record_id', $data) ? $data['paperless_record_id'] : $evidence?->paperless_record_id,
                'paperless_channel_id' => array_key_exists('paperless_channel_id', $data) ? $data['paperless_channel_id'] : $evidence?->paperless_channel_id,
                'paperless_message_id' => array_key_exists('paperless_message_id', $data) ? $data['paperless_message_id'] : $evidence?->paperless_message_id,
                'chunk_type' => array_key_exists('chunk_type', $data) ? $data['chunk_type'] : $evidence?->chunk_type,
                'source_title_ar' => trim((string) ($data['source_title_ar'] ?? $evidence?->source_title_ar ?? '')),
                'source_channel_ar' => array_key_exists('source_channel_ar', $data) ? $data['source_channel_ar'] : $evidence?->source_channel_ar,
                'source_url' => array_key_exists('source_url', $data) ? $data['source_url'] : $evidence?->source_url,
                'published_date' => array_key_exists('published_date', $data)
                    ? $data['published_date']
                    : $evidence?->published_date?->format('Y-m-d'),
                'excerpt_ar' => array_key_exists('excerpt_ar', $data) ? $data['excerpt_ar'] : $evidence?->excerpt_ar,
            ];

            if ($evidence === null) {
                $evidence = GovtEvidenceLink::create($attributes);
            } else {
                $evidence->update($attributes);
            }

            $official->touch();

            return $evidence->fresh();
        });
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteEvidenceLink(Actor $actor, GovtEvidenceLink $evidence): void
    {
        $this->policy->authorize($actor, GovtCvPolicy::EDIT);

        $official = $evidence->official;
        $evidence->delete();
        $official?->touch();
    }

    /**
     * Replace the official's aliases, dropping duplicates by folded comparison key.
     *
     * @param  array<int, array<string, mixed>|string>  $aliases
     */
    private function syncAliases(GovtOfficial $official, array $aliases): void
    {
        $official->aliases()->delete();

        $seen = [];
        foreach ($aliases as $item) {
            $aliasAr = is_string($item) ? trim($item) : trim((string) ($item['alias_ar'] ?? ''));
            if ($aliasAr === '') {
                continue;
            }

            $fold = ArabicSearch::fold($aliasAr);
            if ($fold === '' || isset($seen[$fold])) {
                continue;
            }
            $seen[$fold] = true;

            $aliasType = is_array($item) && in_array($item['alias_type'] ?? '', GovtCvVocabulary::aliasTypes(), true)
                ? (string) $item['alias_type']
                : 'patronymic_short';

            GovtOfficialAlias::create([
                'official_id' => $official->id,
                'alias_ar' => $aliasAr,
                'alias_type' => $aliasType,
                'source_note' => is_array($item) ? ($item['source_note'] ?? null) : null,
            ]);
        }
    }

    /**
     * Normalize a platform-keyed socials map, stripping empty values and
     * refusing list-shaped arrays so platform keys are never flattened.
     *
     * Explicitly supplying `{}` / `[]` (or clearing socials on an update)
     * persists `[]` rather than `null` so `GovtOfficial::resolvedSocials()`
     * treats the official as authoritative and does not restore removed links
     * from legacy linked records.
     *
     * @return array<string, string>|null
     *
     * @throws ValidationException
     */
    private function normalizeSocialMap(mixed $raw, bool $explicitClearAsEmpty = false): ?array
    {
        if ($raw === null) {
            return $explicitClearAsEmpty ? [] : null;
        }

        if (! is_array($raw)) {
            throw ValidationException::withMessages([
                'socials' => 'يجب أن تكون روابط التواصل كائناً مُفهرَساً باسم المنصة.',
            ]);
        }

        if ($raw !== [] && array_is_list($raw)) {
            throw ValidationException::withMessages([
                'socials' => 'يجب أن تكون روابط التواصل كائناً مُفهرَساً باسم المنصة وليس قائمة.',
            ]);
        }

        $filtered = [];
        foreach ($raw as $platform => $url) {
            if (! is_string($platform) || trim($platform) === '' || ! is_string($url)) {
                continue;
            }

            $trimmed = trim($url);
            if ($trimmed === '' || (! str_starts_with($trimmed, 'http://') && ! str_starts_with($trimmed, 'https://'))) {
                continue;
            }

            $filtered[trim($platform)] = $trimmed;
        }

        return $filtered;
    }

    /**
     * Keep reciprocal `govt_official_id` columns on PromiseSpeaker, Candidate,
     * and HouseMember2026 synchronized with links stored on GovtOfficial.
     *
     * Clears any previous or drifted reciprocal pointers BEFORE writing the new
     * pointer so unique constraints (e.g. `promise_speakers.govt_official_id`)
     * never fail and both sides always agree.
     */
    private function syncReciprocalLinks(
        GovtOfficial $official,
        ?string $oldCandidateId,
        ?string $oldSpeakerId,
        ?int $oldHouseMemberId,
    ): void {
        PromiseSpeaker::query()
            ->where('govt_official_id', $official->id)
            ->when($official->promise_speaker_id !== null, fn ($q) => $q->whereKeyNot($official->promise_speaker_id))
            ->update(['govt_official_id' => null]);

        if ($oldSpeakerId !== null && $oldSpeakerId !== $official->promise_speaker_id) {
            PromiseSpeaker::query()
                ->whereKey($oldSpeakerId)
                ->where('govt_official_id', $official->id)
                ->update(['govt_official_id' => null]);
        }
        if ($official->promise_speaker_id !== null) {
            $previousOwnerId = PromiseSpeaker::query()
                ->whereKey($official->promise_speaker_id)
                ->value('govt_official_id');

            if ($previousOwnerId !== null && $previousOwnerId !== $official->id) {
                GovtOfficial::query()
                    ->whereKey($previousOwnerId)
                    ->where('promise_speaker_id', $official->promise_speaker_id)
                    ->update(['promise_speaker_id' => null]);
            }

            PromiseSpeaker::query()
                ->whereKey($official->promise_speaker_id)
                ->update(['govt_official_id' => $official->id]);
        }

        Candidate::query()
            ->where('govt_official_id', $official->id)
            ->when($official->candidate_id !== null, fn ($q) => $q->whereKeyNot($official->candidate_id))
            ->update(['govt_official_id' => null]);

        if ($oldCandidateId !== null && $oldCandidateId !== $official->candidate_id) {
            Candidate::query()
                ->whereKey($oldCandidateId)
                ->where('govt_official_id', $official->id)
                ->update(['govt_official_id' => null]);
        }
        if ($official->candidate_id !== null) {
            $previousOwnerId = Candidate::query()
                ->whereKey($official->candidate_id)
                ->value('govt_official_id');

            if ($previousOwnerId !== null && $previousOwnerId !== $official->id) {
                GovtOfficial::query()
                    ->whereKey($previousOwnerId)
                    ->where('candidate_id', $official->candidate_id)
                    ->update(['candidate_id' => null]);
            }

            Candidate::query()
                ->whereKey($official->candidate_id)
                ->update(['govt_official_id' => $official->id]);
        }

        HouseMember2026::query()
            ->where('govt_official_id', $official->id)
            ->when($official->house_member_id !== null, fn ($q) => $q->whereKeyNot($official->house_member_id))
            ->update(['govt_official_id' => null]);

        if ($oldHouseMemberId !== null && (int) $oldHouseMemberId !== (int) $official->house_member_id) {
            HouseMember2026::query()
                ->whereKey($oldHouseMemberId)
                ->where('govt_official_id', $official->id)
                ->update(['govt_official_id' => null]);
        }
        if ($official->house_member_id !== null) {
            $previousOwnerId = HouseMember2026::query()
                ->whereKey($official->house_member_id)
                ->value('govt_official_id');

            if ($previousOwnerId !== null && $previousOwnerId !== $official->id) {
                GovtOfficial::query()
                    ->whereKey($previousOwnerId)
                    ->where('house_member_id', $official->house_member_id)
                    ->update(['house_member_id' => null]);
            }

            HouseMember2026::query()
                ->whereKey($official->house_member_id)
                ->update(['govt_official_id' => $official->id]);
        }
    }

    private function forgetSyOfficialCache(): void
    {
        Cache::forget(SyOfficialDirectoryService::ENTITIES_CACHE_KEY);
    }

    private function uniqueSlug(string $sourceText, ?string $ignoreId = null): string
    {
        $base = ArabicPersonName::slug($sourceText, 'official');
        $slug = $base;
        $counter = 2;

        while (GovtOfficial::query()->where('slug', $slug)->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))->exists()) {
            $slug = $base.'-'.$counter++;
        }

        return $slug;
    }
}
