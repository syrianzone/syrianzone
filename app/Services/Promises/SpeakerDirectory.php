<?php

namespace App\Services\Promises;

use App\Exceptions\Promises\PromiseActionException;
use App\Models\Candidate;
use App\Models\GovtOfficial;
use App\Models\HouseMember2026;
use App\Models\OfficialEntity;
use App\Models\Poll;
use App\Models\PromiseSpeaker;
use App\Support\ArabicSearch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The people a promise can be attributed to.
 *
 * The site already knows most officials: tier-list candidates, people in the
 * officials directory (`ministers`, `public_figures`) and People's Assembly
 * members. Rather than copying them into a second list, the picker searches
 * those tables live and a `promise_speakers` row is created, linked, the first
 * time someone is picked. The unique link columns keep that idempotent.
 *
 * A picker option is addressed by a `ref`: `speaker:{uuid}`,
 * `candidate:{uuid}`, `official:{id}` or `house:{id}`.
 *
 * Visitors only ever reach approved speakers and people the site shows
 * publicly (the main tier-list poll, active directory entries). Staff
 * (`$forStaff`) also see pending speakers and hidden records.
 */
class SpeakerDirectory
{
    /** Officials-directory categories that hold people rather than bodies. */
    public const PEOPLE_CATEGORIES = ['ministers', 'governors', 'public_figures'];

    private const PER_SOURCE = 8;

    /** Normalised names shorter than this never match by containment. */
    private const MIN_MATCH_LENGTH = 6;

    /**
     * Search every source. Records already linked to a speaker are returned as
     * that speaker, so the same person never shows twice.
     *
     * @return list<array{ref: string, name: string, title: string|null, image: string|null, source: 'speaker'|'govt_official'|'candidate'|'official'|'house', pending: bool}>
     */
    public function search(string $query, bool $forStaff = false): array
    {
        $query = trim($query);
        $like = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\%', '\_'], $query).'%';
        $folded = ArabicSearch::fold($query);
        $likeFold = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\%', '\_'], $folded).'%';

        $speakers = PromiseSpeaker::query()
            ->with(['govtOfficial.officialEntity', 'govtOfficial.candidate', 'candidate', 'officialEntity'])
            ->when($forStaff, fn ($q) => $q->where('status', '!=', 'rejected'), fn ($q) => $q->approved())
            ->when($query !== '', fn ($q) => $q->where('name', 'like', $like))
            ->orderBy('name')
            ->limit($query === '' ? 30 : self::PER_SOURCE * 2)
            ->get();

        $options = $speakers->map(fn (PromiseSpeaker $s) => [
            'ref' => $s->ref(),
            'name' => $s->name,
            'title' => $s->title,
            'image' => $s->resolvedImage(),
            'source' => 'speaker',
            'pending' => $s->status === 'pending',
        ]);

        $linked = PromiseSpeaker::query()->get(['govt_official_id', 'candidate_id', 'official_entity_id', 'house_member_id']);

        $govtOfficials = Schema::hasTable('govt_officials')
            ? GovtOfficial::published()
                ->with(['currentTenures', 'officialEntity', 'candidate'])
                ->whereNull('promise_speaker_id')
                ->whereNotIn('id', $linked->pluck('govt_official_id')->filter()->all())
                ->when($query !== '', fn ($q) => $q->where(function ($sub) use ($like, $likeFold, $folded): void {
                    $sub->where('full_name_ar', 'like', $like)
                        ->orWhere('display_name_ar', 'like', $like)
                        ->orWhere('full_name_en', 'like', $like);
                    if ($folded !== '') {
                        $sub->orWhere('full_name_ar_fold', 'like', $likeFold)
                            ->orWhere('display_name_ar_fold', 'like', $likeFold);
                    }
                }))
                ->orderBy('display_name_ar')
                ->orderBy('full_name_ar')
                ->limit(self::PER_SOURCE)
                ->get()
                ->map(fn (GovtOfficial $o) => [
                    'ref' => 'govt_official:'.$o->id,
                    'name' => (string) ($o->display_name_ar ?: $o->full_name_ar),
                    'title' => $o->currentTenures->first()?->role_title_ar,
                    'image' => $o->resolvedPortrait(),
                    'source' => 'govt_official',
                    'pending' => false,
                ])
            : Collection::make();

        $candidates = $this->candidates($forStaff)
            ->with(Candidate::GOVT_OFFICIAL_MEDIA_RELATIONS)
            ->when($query !== '', fn ($q) => $q->where('name', 'like', $like))
            ->whereNotIn('id', $linked->pluck('candidate_id')->filter()->all())
            ->orderByRaw("CASE WHEN status = 'active' THEN 0 ELSE 1 END")
            ->orderBy('name')
            ->limit(self::PER_SOURCE)
            ->get(['id', 'govt_official_id', 'name', 'title', 'image_url', 'status'])
            ->map(fn (Candidate $c) => [
                'ref' => 'candidate:'.$c->id,
                'name' => $c->name,
                'title' => $c->title,
                'image' => $c->resolvedImageUrl(),
                'source' => 'candidate',
                'pending' => false,
            ]);

        $officials = $this->officials($forStaff)
            ->when($query !== '', fn ($q) => $q->where(fn ($sub) => $sub->where('name_ar', 'like', $like)->orWhere('name', 'like', $like)))
            ->whereNotIn('id', $linked->pluck('official_entity_id')->filter()->all())
            ->orderBy('order_column')
            ->limit(self::PER_SOURCE)
            ->get(['id', 'name', 'name_ar', 'description_ar', 'image'])
            ->map(fn (OfficialEntity $e) => [
                'ref' => 'official:'.$e->id,
                'name' => self::cleanName($e->name_ar ?: $e->name),
                'title' => $e->description_ar,
                'image' => $e->image,
                'source' => 'official',
                'pending' => false,
            ]);

        $house = HouseMember2026::query()
            ->when($query !== '', fn ($q) => $q->where('name_ar', 'like', $like))
            ->whereNotIn('id', $linked->pluck('house_member_id')->filter()->all())
            ->orderBy('name_ar')
            ->limit(self::PER_SOURCE)
            ->get(['id', 'name_ar', 'governorate_ar', 'management_position'])
            ->map(fn (HouseMember2026 $m) => [
                'ref' => 'house:'.$m->id,
                'name' => $m->name_ar,
                'title' => $this->houseTitle($m),
                'image' => null,
                'source' => 'house',
                'pending' => false,
            ]);

        $combined = Collection::make()
            ->concat($options)
            ->concat($govtOfficials)
            ->concat($candidates)
            ->concat($officials)
            ->concat($house);

        $deduped = [];
        foreach ($combined as $item) {
            $duplicate = false;
            foreach ($deduped as $existing) {
                if (self::namesMatch((string) $existing['name'], (string) $item['name'])) {
                    $duplicate = true;
                    break;
                }
            }
            if (! $duplicate) {
                $deduped[] = $item;
            }
        }

        return $deduped;
    }

    /**
     * Find the one known person a free-text name refers to, as a picker ref.
     *
     * Directory names carry titles and spelling variants ("وزير الطاقة محمد
     * البشير", "د. عبد القادر الحصرية", "عبدالسلام هيكل"), so names are
     * normalised and matched by priority pool (speaker -> candidate -> official
     * -> house). Only an unambiguous single match within the highest-priority
     * matching pool is returned; anything else is null so the caller proposes a
     * new speaker for review instead of guessing.
     */
    public function findExisting(string $name): ?string
    {
        $needle = self::normalizeName($name);
        if (mb_strlen($needle) < self::MIN_MATCH_LENGTH) {
            return null;
        }

        $pools = [
            'speaker' => PromiseSpeaker::query()->where('status', '!=', 'rejected')->pluck('name', 'id'),
            'govt_official' => Schema::hasTable('govt_officials')
                ? GovtOfficial::published()->pluck('display_name_ar', 'id')
                : Collection::make(),
            'candidate' => $this->candidates(true)->pluck('name', 'id'),
            'official' => $this->officials(true)->pluck('name_ar', 'id'),
            'house' => HouseMember2026::query()->pluck('name_ar', 'id'),
        ];

        $linked = PromiseSpeaker::query()->get(['id', 'govt_official_id', 'candidate_id', 'official_entity_id', 'house_member_id']);

        foreach ($pools as $kind => $names) {
            $exact = [];
            $fuzzy = [];

            foreach ($names as $id => $candidate) {
                $candidateStr = (string) $candidate;
                $hay = self::normalizeName($candidateStr);
                if (mb_strlen($hay) < self::MIN_MATCH_LENGTH) {
                    continue;
                }

                $owner = match ($kind) {
                    'govt_official' => $linked->firstWhere('govt_official_id', $id),
                    'candidate' => $linked->firstWhere('candidate_id', $id),
                    'official' => $linked->firstWhere('official_entity_id', $id),
                    'house' => $linked->firstWhere('house_member_id', (int) $id),
                    default => null,
                };
                $ref = $owner ? $owner->ref() : $kind.':'.$id;

                if ($hay === $needle) {
                    $exact[$ref] = true;
                } elseif (self::namesMatch($candidateStr, $name)) {
                    $fuzzy[$ref] = true;
                }
            }

            $matches = $exact !== [] ? $exact : $fuzzy;
            if (count($matches) === 1) {
                return array_key_first($matches);
            }
            if (count($matches) > 1) {
                return null;
            }
        }

        return null;
    }

    /**
     * Ensure every publicly listed Tierlist candidate and Officials-directory
     * person has a linked PromiseSpeaker row, and link any existing speaker
     * whose normalised name matches unambiguously.
     *
     * @throws PromiseActionException<422> badSpeakerRef
     */
    public function syncKnownPeople(): void
    {
        // 1. Link any unlinked existing speaker rows that match a known source.
        $unlinked = PromiseSpeaker::query()
            ->where('status', '!=', 'rejected')
            ->whereNull('candidate_id')
            ->whereNull('official_entity_id')
            ->whereNull('house_member_id')
            ->get();

        foreach ($unlinked as $speaker) {
            $this->attachSourceLinks($speaker);
        }

        // 2. Sync active candidates in the core tier-list poll.
        $candidates = $this->candidates(false)
            ->where('status', 'active')
            ->orderBy('name')
            ->get();

        foreach ($candidates as $candidate) {
            if (PromiseSpeaker::where('candidate_id', $candidate->id)->exists()) {
                continue;
            }

            $existing = $this->findMatchingSpeaker($candidate->name);
            if ($existing && $existing->candidate_id === null) {
                $existing->update([
                    'candidate_id' => $candidate->id,
                    'title' => $existing->title ?: $candidate->title,
                    'status' => 'approved',
                ]);
                $this->attachOfficialLink($existing);

                continue;
            }

            $speaker = $this->fromCandidate($candidate->id, true);
            $this->attachOfficialLink($speaker);
        }

        // 3. Sync active people in the officials directory (ministers, public_figures).
        $officials = $this->officials(false)
            ->orderBy('order_column')
            ->get();

        foreach ($officials as $entity) {
            if (PromiseSpeaker::where('official_entity_id', $entity->id)->exists()) {
                continue;
            }

            $name = self::cleanName($entity->name_ar ?: $entity->name);
            $existing = $this->findMatchingSpeaker($name);
            if ($existing) {
                if ($existing->official_entity_id === null) {
                    $existing->update([
                        'official_entity_id' => $entity->id,
                        'title' => $existing->title ?: $entity->description_ar,
                        'status' => 'approved',
                    ]);
                }

                continue;
            }

            $this->fromOfficial($entity->id, true);
        }
    }

    /** Strip parenthetical nicknames and common honorifics/titles for display. */
    public static function cleanName(string $name): string
    {
        $name = preg_replace('/\([^)]*\)/u', ' ', $name) ?? $name;
        $name = preg_replace('/(^|\s)(الأستاذ|الاستاذ|الدكتورة|الدكتور|دكتورة|دكتور|د\.|المهندسة|المهندس|م\.|اللواء|العقيد|العميد|المستشار|السيدة|السيد|وزير الطاقة)\s*/u', ' ', $name) ?? $name;

        return trim(preg_replace('/\s+/u', ' ', $name) ?? $name);
    }

    /** Strip honorifics, spaces and spelling variants so names compare. */
    public static function normalizeName(string $name): string
    {
        // The letter table is the shared Arabic fold; spaces and dots are
        // removed because a person's name is typed with either (a dash is
        // already a separator in the fold).
        return str_replace([' ', '.'], '', ArabicSearch::fold(self::cleanName($name)));
    }

    /**
     * Compare two Arabic person names, accounting for leading titles/prefixes
     * ("وزير الطاقة محمد البشير" vs "محمد البشير", "محمد يسر برنية" vs "يسر برنية")
     * and middle patronymics ("محمد عبد الرحمن تركو" vs "محمد تركو").
     */
    public static function namesMatch(string $a, string $b): bool
    {
        $normA = self::normalizeName($a);
        $normB = self::normalizeName($b);

        if (mb_strlen($normA) < self::MIN_MATCH_LENGTH || mb_strlen($normB) < self::MIN_MATCH_LENGTH) {
            return false;
        }

        if ($normA === $normB || str_ends_with($normA, $normB) || str_ends_with($normB, $normA)) {
            return true;
        }

        $shortA = self::firstAndLastNormalized($a);
        $shortB = self::firstAndLastNormalized($b);

        return $shortA !== null && $shortA === $shortB;
    }

    private static function firstAndLastNormalized(string $name): ?string
    {
        $rawWords = array_values(array_filter(preg_split('/[\s.\-]+/u', trim(self::cleanName($name))) ?: []));

        $compounds = ['عبد', 'ابو', 'ابي', 'نور', 'علاء', 'محي', 'تقي', 'بهاء', 'ضياء', 'سيف', 'صلاح', 'جمال', 'كمال', 'شمس', 'عز', 'سعد', 'فخر', 'زين'];
        $tokens = [];
        for ($i = 0; $i < count($rawWords); $i++) {
            $w = ArabicSearch::fold($rawWords[$i]);
            if (in_array($w, $compounds, true) && isset($rawWords[$i + 1])) {
                $tokens[] = $w.ArabicSearch::fold($rawWords[$i + 1]);
                $i++;
            } else {
                $tokens[] = $w;
            }
        }

        if (count($tokens) < 2) {
            return null;
        }

        $combined = $tokens[0].$tokens[count($tokens) - 1];

        return mb_strlen($combined) >= self::MIN_MATCH_LENGTH ? $combined : null;
    }

    /**
     * Turn a picker ref into a speaker row, creating the linked row on first
     * use. Visitors can only resolve people the site shows publicly.
     *
     * @throws PromiseActionException<422> badSpeakerRef
     */
    public function resolve(string $ref, bool $forStaff = false): PromiseSpeaker
    {
        [$kind, $id] = array_pad(explode(':', $ref, 2), 2, '');

        if ($id === '') {
            throw PromiseActionException::badSpeakerRef();
        }

        return match ($kind) {
            'speaker' => PromiseSpeaker::find($id) ?? throw PromiseActionException::badSpeakerRef(),
            'govt_official' => $this->fromGovtOfficial($id, $forStaff),
            'candidate' => $this->fromCandidate($id, $forStaff),
            'official' => $this->fromOfficial($id, $forStaff),
            'house' => $this->fromHouse($id),
            default => throw PromiseActionException::badSpeakerRef(),
        };
    }

    /**
     * Tier-list people. Visitors see the main poll's candidates in categories
     * that are switched on, the same set the public tier list shows.
     *
     * @return Builder<Candidate>
     */
    private function candidates(bool $forStaff): Builder
    {
        return Candidate::query()->when(! $forStaff, fn ($q) => $q
            ->whereHas('poll', fn ($p) => $p->where('slug', Poll::coreSlug()))
            ->where(fn ($g) => $g
                ->whereNull('candidate_group_id')
                ->orWhereHas('group', fn ($c) => $c->where('is_active', true))));
    }

    /**
     * Officials-directory people. Visitors see active entries in active
     * categories, as the directory page does.
     *
     * @return Builder<OfficialEntity>
     */
    private function officials(bool $forStaff): Builder
    {
        return OfficialEntity::query()
            ->whereIn('category_id', self::PEOPLE_CATEGORIES)
            ->when(! $forStaff, fn ($q) => $q
                ->where('is_active', true)
                ->whereHas('category', fn ($c) => $c->where('is_active', true)));
    }

    private function fromGovtOfficial(string $id, bool $forStaff): PromiseSpeaker
    {
        $official = GovtOfficial::query()
            ->with(['currentTenures'])
            ->when(! $forStaff, fn ($q) => $q->published())
            ->find($id) ?? throw PromiseActionException::badSpeakerRef();

        return $this->resolveForOfficial($official);
    }

    private function fromCandidate(string $id, bool $forStaff): PromiseSpeaker
    {
        $candidate = $this->candidates($forStaff)->find($id) ?? throw PromiseActionException::badSpeakerRef();

        if (Schema::hasTable('govt_officials')) {
            $official = $candidate->govt_official_id !== null
                ? GovtOfficial::query()->with(['currentTenures'])->find($candidate->govt_official_id)
                : GovtOfficial::query()->with(['currentTenures'])->where('candidate_id', $candidate->id)->first();

            if ($official !== null) {
                return $this->resolveForOfficial(
                    $official,
                    candidateId: $candidate->id,
                    fallbackName: $candidate->name,
                    fallbackTitle: $candidate->title,
                );
            }
        }

        return $this->firstOrCreateUnique(
            ['candidate_id' => $candidate->id],
            ['name' => $candidate->name, 'title' => $candidate->title, 'status' => 'approved'],
        );
    }

    private function fromOfficial(string $id, bool $forStaff): PromiseSpeaker
    {
        $entity = $this->officials($forStaff)->find($id) ?? throw PromiseActionException::badSpeakerRef();

        if (Schema::hasTable('govt_officials')) {
            $official = GovtOfficial::query()
                ->with(['currentTenures'])
                ->where('official_entity_id', $entity->id)
                ->first();

            if ($official !== null) {
                return $this->resolveForOfficial(
                    $official,
                    officialEntityId: $entity->id,
                    fallbackName: self::cleanName($entity->name_ar ?: $entity->name),
                    fallbackTitle: $entity->description_ar,
                );
            }
        }

        return $this->firstOrCreateUnique(
            ['official_entity_id' => $entity->id],
            ['name' => self::cleanName($entity->name_ar ?: $entity->name), 'title' => $entity->description_ar, 'status' => 'approved'],
        );
    }

    private function fromHouse(string $id): PromiseSpeaker
    {
        $member = HouseMember2026::find((int) $id) ?? throw PromiseActionException::badSpeakerRef();

        if (Schema::hasTable('govt_officials')) {
            $official = $member->govt_official_id !== null
                ? GovtOfficial::query()->with(['currentTenures'])->find($member->govt_official_id)
                : GovtOfficial::query()->with(['currentTenures'])->where('house_member_id', $member->id)->first();

            if ($official !== null) {
                return $this->resolveForOfficial(
                    $official,
                    houseMemberId: (int) $member->id,
                    fallbackName: $member->name_ar,
                    fallbackTitle: $this->houseTitle($member),
                );
            }
        }

        return $this->firstOrCreateUnique(
            ['house_member_id' => $member->id],
            ['name' => $member->name_ar, 'title' => $this->houseTitle($member), 'status' => 'approved'],
        );
    }

    /**
     * Resolve or create the single canonical PromiseSpeaker for a GovtOfficial,
     * reusing any existing speaker linked through `govt_official_id`,
     * `promise_speaker_id`, `candidate_id`, `official_entity_id`, or
     * `house_member_id`, and guarding against concurrent creation races.
     */
    private function resolveForOfficial(
        GovtOfficial $official,
        ?string $candidateId = null,
        ?string $officialEntityId = null,
        ?int $houseMemberId = null,
        ?string $fallbackName = null,
        ?string $fallbackTitle = null,
    ): PromiseSpeaker {
        $effectiveCandidateId = $candidateId
            ?? $official->candidate_id
            ?? Candidate::query()->where('govt_official_id', $official->id)->value('id');
        $effectiveEntityId = $officialEntityId ?? $official->official_entity_id;
        $effectiveHouseId = $houseMemberId
            ?? $official->house_member_id
            ?? ($this->houseMemberColumnExists()
                ? HouseMember2026::query()->where('govt_official_id', $official->id)->value('id')
                : null);

        $effectiveHouseId = $effectiveHouseId !== null ? (int) $effectiveHouseId : null;

        try {
            return DB::transaction(function () use (
                $official,
                $effectiveCandidateId,
                $effectiveEntityId,
                $effectiveHouseId,
                $fallbackName,
                $fallbackTitle,
            ): PromiseSpeaker {
                $existing = $this->findExistingSpeakerForOfficial(
                    $official,
                    $effectiveCandidateId,
                    $effectiveEntityId,
                    $effectiveHouseId,
                );

                if ($existing !== null) {
                    return $this->syncSpeakerWithOfficial(
                        $existing,
                        $official,
                        $effectiveCandidateId,
                        $effectiveEntityId,
                        $effectiveHouseId,
                    );
                }

                $activeTenure = $official->currentTenures->first();

                $attributes = [
                    'govt_official_id' => $official->id,
                    'name' => (string) ($official->display_name_ar ?: $official->full_name_ar ?: $fallbackName ?: ''),
                    'title' => $activeTenure?->role_title_ar ?? $fallbackTitle,
                    'institution_id' => $activeTenure?->institution_id,
                    'status' => 'approved',
                ];

                if ($effectiveCandidateId !== null && ! PromiseSpeaker::query()->where('candidate_id', $effectiveCandidateId)->exists()) {
                    $attributes['candidate_id'] = $effectiveCandidateId;
                }
                if ($effectiveEntityId !== null && ! PromiseSpeaker::query()->where('official_entity_id', $effectiveEntityId)->exists()) {
                    $attributes['official_entity_id'] = $effectiveEntityId;
                }
                if ($effectiveHouseId !== null && $this->houseMemberColumnExists() && ! PromiseSpeaker::query()->where('house_member_id', $effectiveHouseId)->exists()) {
                    $attributes['house_member_id'] = $effectiveHouseId;
                }

                $speaker = PromiseSpeaker::create($attributes);

                GovtOfficial::query()
                    ->whereKey($official->id)
                    ->whereNull('promise_speaker_id')
                    ->update(['promise_speaker_id' => $speaker->id]);

                return $speaker->fresh() ?? $speaker;
            });
        } catch (QueryException $e) {
            if (! $this->isUniqueConstraintViolation($e)) {
                throw $e;
            }

            $concurrent = $this->findExistingSpeakerForOfficial(
                $official->fresh() ?? $official,
                $effectiveCandidateId,
                $effectiveEntityId,
                $effectiveHouseId,
            );

            if ($concurrent === null) {
                throw $e;
            }

            return DB::transaction(fn (): PromiseSpeaker => $this->syncSpeakerWithOfficial(
                $concurrent,
                $official->fresh() ?? $official,
                $effectiveCandidateId,
                $effectiveEntityId,
                $effectiveHouseId,
            ));
        }
    }

    private function findExistingSpeakerForOfficial(
        GovtOfficial $official,
        ?string $candidateId,
        ?string $officialEntityId,
        ?int $houseMemberId,
    ): ?PromiseSpeaker {
        $byOfficial = PromiseSpeaker::query()->where('govt_official_id', $official->id)->first();
        if ($byOfficial !== null) {
            return $byOfficial;
        }

        if ($official->promise_speaker_id !== null) {
            $byPointer = PromiseSpeaker::find($official->promise_speaker_id);
            if ($byPointer !== null) {
                return $byPointer;
            }
        }

        if ($candidateId !== null) {
            $byCandidate = PromiseSpeaker::query()->where('candidate_id', $candidateId)->first();
            if ($byCandidate !== null) {
                return $byCandidate;
            }
        }

        if ($officialEntityId !== null) {
            $byEntity = PromiseSpeaker::query()->where('official_entity_id', $officialEntityId)->first();
            if ($byEntity !== null) {
                return $byEntity;
            }
        }

        if ($houseMemberId !== null && $this->houseMemberColumnExists()) {
            $byHouse = PromiseSpeaker::query()->where('house_member_id', $houseMemberId)->first();
            if ($byHouse !== null) {
                return $byHouse;
            }
        }

        return null;
    }

    private function syncSpeakerWithOfficial(
        PromiseSpeaker $speaker,
        GovtOfficial $official,
        ?string $candidateId,
        ?string $officialEntityId,
        ?int $houseMemberId,
    ): PromiseSpeaker {
        $updates = [];

        if ($speaker->govt_official_id === null) {
            $updates['govt_official_id'] = $official->id;
        }
        if ($candidateId !== null && $speaker->candidate_id === null && ! PromiseSpeaker::query()->where('candidate_id', $candidateId)->exists()) {
            $updates['candidate_id'] = $candidateId;
        }
        if ($officialEntityId !== null && $speaker->official_entity_id === null && ! PromiseSpeaker::query()->where('official_entity_id', $officialEntityId)->exists()) {
            $updates['official_entity_id'] = $officialEntityId;
        }
        if ($houseMemberId !== null && $this->houseMemberColumnExists() && $speaker->house_member_id === null && ! PromiseSpeaker::query()->where('house_member_id', $houseMemberId)->exists()) {
            $updates['house_member_id'] = $houseMemberId;
        }

        if ($updates !== []) {
            $speaker->update($updates);
        }

        if ($speaker->govt_official_id === $official->id && $official->promise_speaker_id !== $speaker->id) {
            GovtOfficial::query()
                ->where('promise_speaker_id', $speaker->id)
                ->whereKeyNot($official->id)
                ->update(['promise_speaker_id' => null]);

            GovtOfficial::query()
                ->whereKey($official->id)
                ->update(['promise_speaker_id' => $speaker->id]);
        }

        return $speaker->fresh() ?? $speaker;
    }

    /**
     * Concurrency-safe firstOrCreate on a unique link column.
     *
     * @param  array<string, mixed>  $lookup
     * @param  array<string, mixed>  $values
     */
    private function firstOrCreateUnique(array $lookup, array $values): PromiseSpeaker
    {
        try {
            return DB::transaction(fn (): PromiseSpeaker => PromiseSpeaker::firstOrCreate($lookup, $values));
        } catch (QueryException $e) {
            if (! $this->isUniqueConstraintViolation($e)) {
                throw $e;
            }

            $existing = PromiseSpeaker::query()->where($lookup)->first();
            if ($existing !== null) {
                return $existing;
            }

            throw $e;
        }
    }

    private function houseMemberColumnExists(): bool
    {
        return Schema::hasColumn('promise_speakers', 'house_member_id');
    }

    private function isUniqueConstraintViolation(QueryException $e): bool
    {
        $sqlState = (string) ($e->errorInfo[0] ?? $e->getCode());
        if (in_array($sqlState, ['23000', '23505'], true)) {
            return true;
        }

        $message = strtolower($e->getMessage());

        return str_contains($message, 'unique constraint') || str_contains($message, 'duplicate entry');
    }

    private function findMatchingSpeaker(string $name): ?PromiseSpeaker
    {
        $speakers = PromiseSpeaker::query()->where('status', '!=', 'rejected')->get();
        $matches = $speakers->filter(fn (PromiseSpeaker $s) => self::namesMatch($s->name, $name))->values();

        return $matches->count() === 1 ? $matches->first() : null;
    }

    private function attachSourceLinks(PromiseSpeaker $speaker): void
    {
        $candidates = $this->candidates(true)->get(['id', 'name', 'title']);
        $candMatches = $candidates->filter(fn (Candidate $c) => self::namesMatch($c->name, $speaker->name))->values();
        if ($candMatches->count() === 1) {
            $cand = $candMatches->first();
            if (! PromiseSpeaker::where('candidate_id', $cand->id)->exists()) {
                $speaker->update([
                    'candidate_id' => $cand->id,
                    'title' => $speaker->title ?: $cand->title,
                    'status' => 'approved',
                ]);
            }
        }

        $this->attachOfficialLink($speaker);
    }

    private function attachOfficialLink(PromiseSpeaker $speaker): void
    {
        if ($speaker->official_entity_id !== null) {
            return;
        }

        $officials = $this->officials(true)->get(['id', 'name', 'name_ar', 'description_ar']);
        $offMatches = $officials->filter(fn (OfficialEntity $e) => self::namesMatch($e->name_ar ?: $e->name, $speaker->name))->values();
        if ($offMatches->count() === 1) {
            $off = $offMatches->first();
            if (! PromiseSpeaker::where('official_entity_id', $off->id)->exists()) {
                $speaker->update([
                    'official_entity_id' => $off->id,
                    'title' => $speaker->title ?: $off->description_ar,
                    'status' => 'approved',
                ]);
            }
        }
    }

    private function houseTitle(HouseMember2026 $member): string
    {
        return $member->management_position
            ?: trim('عضو مجلس الشعب'.($member->governorate_ar ? ' عن '.$member->governorate_ar : ''));
    }
}
