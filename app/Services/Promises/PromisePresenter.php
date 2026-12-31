<?php

namespace App\Services\Promises;

use App\Models\GovtOfficial;
use App\Models\Promise;
use App\Models\PromiseReport;
use App\Models\PromiseSector;
use App\Models\PromiseSource;
use App\Models\PromiseSpeaker;
use App\Models\PromiseUpdate;
use App\Support\ArabicSearch;
use App\Support\Facts;
use App\Support\Governorates;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Shapes promises for the public pages and the admin.
 *
 * Countdown numbers are computed here, per request, in Syrian time, so the
 * server-rendered page and the hydrated client agree on whole days. Nothing
 * here reads vote identities: only the aggregate tally is ever exposed.
 */
class PromisePresenter
{
    public function __construct(private readonly PromiseVoteService $votes) {}

    /** Relations every public payload needs. */
    public const PUBLIC_WITH = [
        'speaker.govtOfficial.officialEntity', 'speaker.govtOfficial.candidate',
        'speaker.candidate', 'speaker.officialEntity', 'speaker.houseMember',
        'coSpeakerRows.speaker.govtOfficial.officialEntity', 'coSpeakerRows.speaker.govtOfficial.candidate',
        'coSpeakerRows.speaker.candidate', 'coSpeakerRows.speaker.officialEntity', 'coSpeakerRows.speaker.houseMember',
        'institution', 'sector', 'governorateRows', 'tagRows',
    ];

    /**
     * Everything the /promises page needs. The list is small enough (hundreds,
     * not thousands) to ship whole and filter on the client, which keeps the
     * filter chips instant and the server-rendered page complete for search
     * engines.
     *
     * @return array{promises: list<array{id: string, number: int|null, title: string, speaker: array{id: string, name: string, title: string|null, image: string|null}, coSpeakers: list<array{id: string, name: string, title: string|null, image: string|null}>, institution: array{id: string, name: string}|null, sector: array{id: string, label: string, icon: string|null}|null, isNational: bool, governorates: list<string>, tags: list<string>, statementDate: string, deadlineDate: string|null, deadlineWording: string|null, originalDeadlineDate: string|null, originalDeadlineWording: string|null, postponedCount: int, status: string, state: string, daysLeft: int|null, daysSince: int, counter: array{mode: 'since'|'left'|'today'|'overdue'|'closed'|'took'|'early'|'ontime'|'late', value: int|null}, keptLate: bool, resolvedAt: string|null, target: array{value: float, unit: string|null, baseline: float|null, baselineNote: string|null, current: float|null, currentOn: string|null, percent: int|null}|null, votingOpen: bool, votes: array{yes: int, no: int}}>, stats: array{total: int, fulfilled: int, keptLate: int, partiallyFulfilled: int, broken: int, overdue: int, open: int, postponed: int, retracted: int}, filters: array{sectors: list<array{id: string, label: string, icon: string|null}>, governorates: list<array{id: string, label: string}>, institutions: list<array{id: string, name: string}>, speakers: list<array{id: string, name: string}>, tags: list<string>}, dueSoonDays: int}
     */
    public function index(): array
    {
        $today = Promise::today();

        $index = PromiseIndexCache::remember($today, fn () => $this->buildIndex($today));

        // Tallies change far more often than the tracker, so they are merged
        // in per request instead of living in (and flushing) the index cache.
        $tallies = $this->votes->tallies();
        $promises = [];
        foreach ($index['promises'] as $card) {
            $promises[] = [...$card, 'votes' => $tallies[$card['id']] ?? ['yes' => 0, 'no' => 0]];
        }
        $index['promises'] = $promises;

        return $index;
    }

    /**
     * The cached part of the index: the cards without their vote tallies.
     *
     * @return array{promises: list<array{id: string, number: int|null, title: string, speaker: array{id: string, name: string, title: string|null, image: string|null}, coSpeakers: list<array{id: string, name: string, title: string|null, image: string|null}>, institution: array{id: string, name: string}|null, sector: array{id: string, label: string, icon: string|null}|null, isNational: bool, governorates: list<string>, tags: list<string>, statementDate: string, deadlineDate: string|null, deadlineWording: string|null, originalDeadlineDate: string|null, originalDeadlineWording: string|null, postponedCount: int, status: string, state: string, daysLeft: int|null, daysSince: int, counter: array{mode: 'since'|'left'|'today'|'overdue'|'closed'|'took'|'early'|'ontime'|'late', value: int|null}, keptLate: bool, resolvedAt: string|null, target: array{value: float, unit: string|null, baseline: float|null, baselineNote: string|null, current: float|null, currentOn: string|null, percent: int|null}|null, votingOpen: bool}>, stats: array{total: int, fulfilled: int, keptLate: int, partiallyFulfilled: int, broken: int, overdue: int, open: int, postponed: int, retracted: int}, filters: array{sectors: list<array{id: string, label: string, icon: string|null}>, governorates: list<array{id: string, label: string}>, institutions: list<array{id: string, name: string}>, speakers: list<array{id: string, name: string}>, tags: list<string>}, dueSoonDays: int}
     */
    private function buildIndex(CarbonImmutable $today): array
    {
        $promises = Promise::published()
            ->with([...self::PUBLIC_WITH, 'updates' => fn ($q) => $q->where('type', 'progress')])
            ->get();

        $cards = $promises
            ->map(fn (Promise $p) => $this->card($p, $today))
            ->sort(fn (array $a, array $b) => $this->urgency($a) <=> $this->urgency($b))
            ->values();

        return [
            'promises' => $cards->all(),
            'stats' => $this->stats($cards),
            'filters' => [
                'sectors' => PromiseSector::active()->orderBy('order_column')->get()->map->toOption()->all(),
                'governorates' => Governorates::options(),
                'institutions' => $cards->pluck('institution')->filter()->unique('id')->sortBy('name')->values()->all(),
                'speakers' => $cards->flatMap(fn ($c) => [
                    ['id' => $c['speaker']['id'], 'name' => $c['speaker']['name']],
                    ...collect($c['coSpeakers'] ?? [])->map(fn ($cs) => ['id' => $cs['id'], 'name' => $cs['name']])->all(),
                ])->filter(fn ($s) => filled($s['id']))->unique('id')->sortBy('name')->values()->all(),
                'tags' => $cards->pluck('tags')->flatten()->unique()->sort()->values()->all(),
            ],
            'dueSoonDays' => Promise::DUE_SOON_DAYS,
        ];
    }

    /**
     * @return array{id: string, number: int|null, title: string, speaker: array{id: string, name: string, title: string|null, image: string|null}, coSpeakers: list<array{id: string, name: string, title: string|null, image: string|null}>, institution: array{id: string, name: string}|null, sector: array{id: string, label: string, icon: string|null}|null, isNational: bool, governorates: list<string>, tags: list<string>, statementDate: string, deadlineDate: string|null, deadlineWording: string|null, originalDeadlineDate: string|null, originalDeadlineWording: string|null, postponedCount: int, status: string, state: string, daysLeft: int|null, daysSince: int, counter: array{mode: 'since'|'left'|'today'|'overdue'|'closed'|'took'|'early'|'ontime'|'late', value: int|null}, keptLate: bool, resolvedAt: string|null, target: array{value: float, unit: string|null, baseline: float|null, baselineNote: string|null, current: float|null, currentOn: string|null, percent: int|null}|null, votingOpen: bool}
     */
    public function card(Promise $promise, ?CarbonImmutable $today = null): array
    {
        $today ??= Promise::today();
        $speaker = $promise->speaker;
        $coSpeakers = $promise->relationLoaded('coSpeakerRows')
            ? $promise->coSpeakerRows
                ->map(fn ($row) => [
                    'id' => $row->speaker?->id,
                    'name' => $row->speaker?->name,
                    'title' => $row->speaker_title ?: $row->speaker?->title,
                    'image' => $row->speaker?->resolvedImage(),
                ])
                ->filter(fn (array $s) => $s['id'] !== null)
                ->values()
                ->all()
            : [];

        return [
            'id' => $promise->id,
            'number' => $promise->number,
            'title' => $promise->title,
            'speaker' => [
                'id' => $speaker?->id,
                'name' => $speaker?->name,
                'title' => $promise->speaker_title ?: $speaker?->title,
                'image' => $speaker?->resolvedImage(),
            ],
            'coSpeakers' => $coSpeakers,
            'institution' => $promise->institution ? [
                'id' => $promise->institution->id,
                'name' => $promise->institution->name_ar ?: $promise->institution->name,
            ] : null,
            'sector' => $promise->sector?->toOption(),
            'isNational' => (bool) $promise->is_national,
            'governorates' => $promise->governorates(),
            'tags' => $promise->tags(),
            'statementDate' => $promise->statement_date?->format('Y-m-d'),
            'deadlineDate' => $promise->deadline_date?->format('Y-m-d'),
            'deadlineWording' => $promise->deadline_wording,
            'originalDeadlineDate' => $promise->original_deadline_date?->format('Y-m-d'),
            'originalDeadlineWording' => $promise->original_deadline_wording,
            'postponedCount' => (int) ($promise->postponed_count ?? 0),
            'status' => $promise->status,
            'state' => $promise->displayState($today),
            'daysLeft' => $promise->daysUntilDeadline($today),
            'daysSince' => $promise->daysSinceStatement($today),
            'counter' => $promise->counter($today),
            'keptLate' => $promise->wasKeptLate(),
            'resolvedAt' => $promise->resolved_at?->format('Y-m-d'),
            'target' => $this->target($promise),
            'votingOpen' => $promise->isOpen(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function detail(Promise $promise): array
    {
        $promise->loadMissing([...self::PUBLIC_WITH, 'sources', 'updates', 'restates', 'restatedBy']);
        $today = Promise::today();

        $related = fn (?Promise $p) => ($p && $p->review_status === 'published')
            ? ['number' => $p->number, 'title' => $p->title, 'state' => $p->displayState($today)]
            : null;

        $card = $this->card($promise, $today);
        $speakers = collect([$promise->speaker, ...$promise->coSpeakerRows->pluck('speaker')->all()])
            ->filter(fn ($s) => $s instanceof PromiseSpeaker)
            ->values();
        $officialSlugs = $this->resolveOfficialSlugsForSpeakers($speakers);

        if ($card['speaker']['id'] !== null) {
            $card['speaker']['officialSlug'] = $officialSlugs[$card['speaker']['id']] ?? null;
        }
        if ($card['institution'] !== null) {
            $card['institution']['ministrySlug'] = $this->ministrySlugForEntityId((string) $card['institution']['id']);
        }

        $card['coSpeakers'] = $promise->coSpeakerRows
            ->map(fn ($row) => [
                'id' => $row->speaker?->id,
                'name' => $row->speaker?->name,
                'title' => $row->speaker_title ?: $row->speaker?->title,
                'image' => $row->speaker?->resolvedImage(),
                'xHandle' => $row->speaker?->resolvedXHandle(),
                'officialSlug' => $row->speaker?->id ? ($officialSlugs[$row->speaker->id] ?? null) : null,
            ])
            ->filter(fn (array $s) => $s['id'] !== null)
            ->values()
            ->all();

        return [
            ...$card,
            'summary' => $promise->summary,
            'quote' => $promise->quote,
            'quoteIsVerbatim' => (bool) $promise->quote_is_verbatim,
            'statementVenue' => $promise->statement_venue,
            'deadlineReasoning' => $promise->deadline_reasoning,
            'governorateNames' => $this->governorateNames($promise),
            'speakerXHandle' => $promise->speaker?->resolvedXHandle(),
            'sources' => $promise->sources->map(fn (PromiseSource $source) => $source->toPayload())->all(),
            'updates' => $promise->updates->map(fn (PromiseUpdate $update) => $update->toPayload())->all(),
            'restates' => $related($promise->restates),
            'restatedBy' => $related($promise->restatedBy),
            'relatedPromises' => $promise->relatedPublishedPromises()->map(fn (Promise $p) => [
                'number' => $p->number,
                'title' => $p->title,
                'state' => $p->displayState($today),
                'speakerName' => $p->speaker?->name,
                'statementDate' => $p->statement_date?->format('Y-m-d'),
                'deadlineDate' => $p->deadline_date?->format('Y-m-d'),
            ])->values()->all(),
            'votes' => $this->votes->tally($promise),
            'publishedAt' => $promise->published_at?->toIso8601String(),
            'updatedAt' => $promise->updated_at?->toIso8601String(),
        ];
    }

    /**
     * Scoreboard counts over a set of cards.
     *
     * @param  Collection<int, array<string, mixed>>  $cards
     * @return array{total: int, fulfilled: int, keptLate: int, partiallyFulfilled: int, broken: int, overdue: int, open: int, postponed: int, retracted: int}
     */
    public function stats(Collection $cards): array
    {
        $count = fn (string $state) => $cards->where('state', $state)->count();

        return [
            'total' => $cards->count(),
            'fulfilled' => $count('fulfilled'),
            'keptLate' => $cards->where('keptLate', true)->count(),
            'partiallyFulfilled' => $count('partially_fulfilled'),
            'broken' => $count('broken'),
            'overdue' => $count('overdue'),
            'open' => $cards->whereIn('state', Promise::openStatuses())->count(),
            'postponed' => $count('postponed'),
            'retracted' => $count('retracted'),
        ];
    }

    /**
     * Admin list row.
     *
     * @return array<string, mixed>
     */
    public function adminRow(Promise $promise): array
    {
        $coNames = $promise->relationLoaded('coSpeakerRows')
            ? $promise->coSpeakerRows->map(fn ($r) => $r->speaker?->name)->filter()->all()
            : [];
        $allNames = array_values(array_filter([$promise->speaker?->name, ...$coNames]));
        $coPending = $promise->relationLoaded('coSpeakerRows')
            && $promise->coSpeakerRows->contains(fn ($r) => $r->speaker?->status === 'pending');

        return [
            'id' => $promise->id,
            'number' => $promise->number,
            'title' => $promise->title,
            'speakerName' => $allNames !== [] ? implode(' و', $allNames) : null,
            'speakerPending' => $promise->speaker?->status === 'pending' || $coPending,
            'status' => $promise->status,
            'state' => $promise->displayState(),
            'reviewStatus' => $promise->review_status,
            'origin' => $promise->origin,
            'statementDate' => $promise->statement_date?->format('Y-m-d'),
            'deadlineDate' => $promise->deadline_date?->format('Y-m-d'),
            'sourcesCount' => (int) ($promise->sources_count ?? 0),
            'pendingReportsCount' => (int) ($promise->pending_reports_count ?? 0),
            'submitterName' => $promise->submitter?->name,
            'submitterNote' => $promise->submitter_note,
            'rejectionReason' => $promise->rejection_reason,
            'updatedAt' => $promise->updated_at?->toIso8601String(),
        ];
    }

    /**
     * Everything the admin editor needs to edit a promise in place.
     *
     * @return array<string, mixed>
     */
    public function adminDetail(Promise $promise): array
    {
        $promise->loadMissing([
            'speaker.govtOfficial.officialEntity', 'speaker.govtOfficial.candidate',
            'speaker.candidate', 'speaker.officialEntity',
            'coSpeakerRows.speaker.govtOfficial.officialEntity', 'coSpeakerRows.speaker.govtOfficial.candidate',
            'coSpeakerRows.speaker.candidate', 'coSpeakerRows.speaker.officialEntity',
            'sources', 'updates',
            'governorateRows', 'tagRows', 'restates', 'submitter',
        ]);

        return [
            'id' => $promise->id,
            'number' => $promise->number,
            'title' => $promise->title,
            'summary' => $promise->summary,
            'quote' => $promise->quote,
            'quoteIsVerbatim' => (bool) $promise->quote_is_verbatim,
            'speaker' => $promise->speaker ? [
                'ref' => $promise->speaker->ref(),
                'name' => $promise->speaker->name,
                'title' => $promise->speaker->title,
                'image' => $promise->speaker->resolvedImage(),
                'source' => 'speaker',
                'pending' => $promise->speaker->status === 'pending',
            ] : null,
            'speakerTitle' => $promise->speaker_title,
            'coSpeakers' => $promise->coSpeakerRows
                ->filter(fn ($row) => $row->speaker !== null)
                ->map(fn ($row) => [
                    'speaker' => [
                        'ref' => $row->speaker->ref(),
                        'name' => $row->speaker->name,
                        'title' => $row->speaker->title,
                        'image' => $row->speaker->resolvedImage(),
                        'source' => 'speaker',
                        'pending' => $row->speaker->status === 'pending',
                    ],
                    'speakerTitle' => $row->speaker_title,
                ])
                ->values()
                ->all(),
            'institutionId' => $promise->institution_id,
            'sectorId' => $promise->sector_id,
            'isNational' => (bool) $promise->is_national,
            'governorates' => $promise->governorates(),
            'tags' => $promise->tags(),
            'statementDate' => $promise->statement_date?->format('Y-m-d'),
            'statementVenue' => $promise->statement_venue,
            'deadlineWording' => $promise->deadline_wording,
            'deadlineDate' => $promise->deadline_date?->format('Y-m-d'),
            'deadlineReasoning' => $promise->deadline_reasoning,
            'originalDeadlineDate' => $promise->original_deadline_date?->format('Y-m-d'),
            'originalDeadlineWording' => $promise->original_deadline_wording,
            'postponedCount' => (int) ($promise->postponed_count ?? 0),
            'relatedPromiseIds' => $promise->relatedPromiseIds(),
            'targetValue' => $promise->target_value,
            'targetUnit' => $promise->target_unit,
            'baselineValue' => $promise->baseline_value,
            'baselineNote' => $promise->baseline_note,
            'restatesPromiseId' => $promise->restates_promise_id,
            'restates' => $promise->restates ? [
                'id' => $promise->restates->id,
                'number' => $promise->restates->number,
                'title' => $promise->restates->title,
            ] : null,
            'status' => $promise->status,
            'state' => $promise->displayState(),
            'resolvedAt' => $promise->resolved_at?->format('Y-m-d'),
            'reviewStatus' => $promise->review_status,
            'publishedAt' => $promise->published_at?->toIso8601String(),
            'origin' => $promise->origin,
            'submitterName' => $promise->submitter?->name,
            'submitterNote' => $promise->submitter_note,
            'rejectionReason' => $promise->rejection_reason,
            'sources' => $promise->sources->map->toPayload()->all(),
            'updates' => $promise->updates->map->toPayload()->all(),
            'version' => (int) $promise->version,
        ];
    }

    /**
     * Everything waiting for a reviewer, oldest first: unpublished promises,
     * people proposed by the public, and reports on promises that still exist.
     *
     * @return array{promises: array<int, array<string, mixed>>, speakers: array<int, array<string, mixed>>, reports: array<int, array<string, mixed>>}
     */
    public function reviewQueue(): array
    {
        $promises = Promise::query()
            ->inReviewQueue()
            ->with(['speaker', 'submitter'])
            ->withCount('sources')
            ->orderBy('created_at')
            ->get();

        $speakers = PromiseSpeaker::query()
            ->inReviewQueue()
            ->withCount('promises')
            ->orderBy('created_at')
            ->get();

        $reports = PromiseReport::query()
            ->inReviewQueue()
            ->with(['promise:id,number,title', 'user:id,name'])
            ->orderBy('created_at')
            ->get();

        return [
            'promises' => $promises->map(fn (Promise $p) => $this->adminRow($p))->all(),
            'speakers' => $speakers->map->toAdminPayload()->all(),
            'reports' => $reports->map(fn (PromiseReport $r) => $this->adminReport($r))->all(),
        ];
    }

    /**
     * A visitor's progress update or error report, for the review queue.
     *
     * @return array<string, mixed>
     */
    public function adminReport(PromiseReport $report): array
    {
        return [
            'id' => $report->id,
            'kind' => $report->kind,
            'body' => $report->body,
            'sourceUrl' => $report->source_url,
            'createdOn' => $report->created_at?->timezone(Promise::timezone())->format('Y-m-d'),
            'userName' => $report->user?->name,
            'promise' => [
                'id' => $report->promise->id,
                'number' => $report->promise->number,
                'title' => $report->promise->title,
            ],
        ];
    }

    /**
     * A sector with what the admin list shows beside it.
     *
     * @return array{id: string, label: string, icon: string|null, isActive: bool, promisesCount: int}
     */
    public function adminSector(PromiseSector $sector): array
    {
        return $sector->toOption() + [
            'isActive' => (bool) $sector->is_active,
            'promisesCount' => (int) ($sector->promises_count ?? 0),
        ];
    }

    /**
     * A person as the review and people lists show them, with how many
     * promises they have (counted here when the caller did not).
     *
     * @return array{id: string, name: string, title: string|null, image: string|null, xHandle: string|null, imageUrl: string|null, institutionId: string|null, institutionName: string|null, status: string, link: 'govt_official'|'candidate'|'official'|'house'|null, govtOfficialId: string|null, candidateId: string|null, officialEntityId: string|null, houseMemberId: int|null, promisesCount: int, rejectionReason: string|null}
     */
    public function adminSpeaker(PromiseSpeaker $speaker): array
    {
        if (! array_key_exists('promises_count', $speaker->getAttributes())) {
            $speaker->loadCount('promises');
        }

        return $speaker->toAdminPayload();
    }

    /**
     * The Arabic names of the promise's governorates, skipping unknown slugs.
     *
     * @return list<string>
     */
    private function governorateNames(Promise $promise): array
    {
        $names = [];
        foreach ($promise->governorates() as $slug) {
            $label = Governorates::label($slug);
            if ($label !== null && $label !== '') {
                $names[] = $label;
            }
        }

        return $names;
    }

    /**
     * The listed promises that match every given filter; a blank filter is
     * ignored. `state` matches the displayed state or the stored status,
     * `speakerId` the speaker or a co-speaker, and `q` (folded for Arabic
     * spelling variants) the number, title, speaker, institution, sector and tags.
     *
     * @param  list<array{id: string, number: int|null, title: string, speaker: array{id: string, name: string, title: string|null, image: string|null}, coSpeakers: list<array{id: string, name: string, title: string|null, image: string|null}>, institution: array{id: string, name: string}|null, sector: array{id: string, label: string, icon: string|null}|null, isNational: bool, governorates: list<string>, tags: list<string>, statementDate: string, deadlineDate: string|null, deadlineWording: string|null, originalDeadlineDate: string|null, originalDeadlineWording: string|null, postponedCount: int, status: string, state: string, daysLeft: int|null, daysSince: int, counter: array{mode: 'since'|'left'|'today'|'overdue'|'closed'|'took'|'early'|'ontime'|'late', value: int|null}, keptLate: bool, resolvedAt: string|null, target: array{value: float, unit: string|null, baseline: float|null, baselineNote: string|null, current: float|null, currentOn: string|null, percent: int|null}|null, votingOpen: bool, votes: array{yes: int, no: int}}>  $promises
     * @return list<array{id: string, number: int|null, title: string, speaker: array{id: string, name: string, title: string|null, image: string|null}, coSpeakers: list<array{id: string, name: string, title: string|null, image: string|null}>, institution: array{id: string, name: string}|null, sector: array{id: string, label: string, icon: string|null}|null, isNational: bool, governorates: list<string>, tags: list<string>, statementDate: string, deadlineDate: string|null, deadlineWording: string|null, originalDeadlineDate: string|null, originalDeadlineWording: string|null, postponedCount: int, status: string, state: string, daysLeft: int|null, daysSince: int, counter: array{mode: 'since'|'left'|'today'|'overdue'|'closed'|'took'|'early'|'ontime'|'late', value: int|null}, keptLate: bool, resolvedAt: string|null, target: array{value: float, unit: string|null, baseline: float|null, baselineNote: string|null, current: float|null, currentOn: string|null, percent: int|null}|null, votingOpen: bool, votes: array{yes: int, no: int}}>
     */
    public function filter(array $promises, string $q, string $state, string $sector, string $governorate, string $speakerId, string $institutionId): array
    {
        $folded = ArabicSearch::fold($q);
        $matches = [];
        foreach ($promises as $p) {
            if ($state !== '' && $p['state'] !== $state && $p['status'] !== $state) {
                continue;
            }
            if ($sector !== '' && ($p['sector']['id'] ?? null) !== $sector) {
                continue;
            }
            if ($governorate !== '' && ! in_array($governorate, $p['governorates'], true)) {
                continue;
            }
            if ($speakerId !== '' && $p['speaker']['id'] !== $speakerId
                && ! in_array($speakerId, array_column($p['coSpeakers'], 'id'), true)) {
                continue;
            }
            if ($institutionId !== '' && ($p['institution']['id'] ?? null) !== $institutionId) {
                continue;
            }
            if ($folded !== '' && ! str_contains(ArabicSearch::fold(implode(' ', [
                (string) $p['number'],
                $p['title'],
                $p['speaker']['name'],
                $p['institution']['name'] ?? '',
                $p['sector']['label'] ?? '',
                implode(' ', $p['tags']),
            ])), $folded)) {
                continue;
            }
            $matches[] = $p;
        }

        return $matches;
    }

    /**
     * Target and progress, or null when the promise has no measurable target.
     *
     * @return array{value: float, unit: string|null, baseline: float|null, baselineNote: string|null, current: float|null, currentOn: string|null, percent: int|null}|null
     */
    private function target(Promise $promise): ?array
    {
        if ($promise->target_value === null) {
            return null;
        }

        /** @var PromiseUpdate|null $latest */
        $latest = $promise->updates
            ->where('type', 'progress')
            ->whereNotNull('value')
            ->sortBy([['happened_on', 'asc'], ['id', 'asc']])
            ->last();

        $current = $latest?->value;
        $baseline = $promise->baseline_value;
        $target = $promise->target_value;

        // Progress runs from the baseline towards the target in either direction
        // (more hours, or fewer camps). With no distance between the two there
        // is nothing to measure, so no percentage is shown.
        $percent = null;
        $span = $target - ($baseline ?? 0);
        if ($current !== null && $span != 0.0) {
            $percent = (int) round(max(0, min(100, (($current - ($baseline ?? 0)) / $span) * 100)));
        }

        return [
            'value' => $target,
            'unit' => $promise->target_unit,
            'baseline' => $baseline,
            'baselineNote' => $promise->baseline_note,
            'current' => $current,
            'currentOn' => $latest?->happened_on?->format('Y-m-d'),
            'percent' => $percent,
        ];
    }

    /**
     * Sort key for the default "most urgent first" order: overdue (most late
     * first), then open with a deadline (soonest first), then open count-ups
     * (oldest first), then resolved (most recent first).
     *
     * @param  array<string, mixed>  $card
     * @return array<int, int|string>
     */
    private function urgency(array $card): array
    {
        $days = $card['daysLeft'];

        return match (true) {
            $card['state'] === 'overdue' => [0, $days],
            in_array($card['state'], Promise::openStatuses(), true) && $days !== null => [1, $days],
            in_array($card['state'], Promise::openStatuses(), true) => [2, -$card['daysSince']],
            default => [3, -strtotime((string) ($card['resolvedAt'] ?? $card['statementDate']))],
        };
    }

    /**
     * Resolve published GovtOfficial slugs for a collection of PromiseSpeakers in one query.
     *
     * @param  Collection<int, PromiseSpeaker>  $speakers
     * @return array<string, string> speaker_id => govt_official.slug
     */
    private function resolveOfficialSlugsForSpeakers(Collection $speakers): array
    {
        if ($speakers->isEmpty()) {
            return [];
        }

        $speakerIds = $speakers->pluck('id')->filter()->values()->all();
        $entityIds = $speakers->pluck('official_entity_id')->filter()->unique()->values()->all();
        $candidateIds = $speakers->pluck('candidate_id')->filter()->unique()->values()->all();
        $houseMemberIds = $speakers->pluck('house_member_id')->filter()->unique()->values()->all();

        try {
            $officials = GovtOfficial::published()
                ->where(function ($q) use ($speakerIds, $entityIds, $candidateIds, $houseMemberIds): void {
                    $q->whereIn('promise_speaker_id', $speakerIds);
                    if ($entityIds !== []) {
                        $q->orWhereIn('official_entity_id', $entityIds);
                    }
                    if ($candidateIds !== []) {
                        $q->orWhereIn('candidate_id', $candidateIds);
                    }
                    if ($houseMemberIds !== []) {
                        $q->orWhereIn('house_member_id', $houseMemberIds);
                    }
                })
                ->get(['slug', 'promise_speaker_id', 'official_entity_id', 'candidate_id', 'house_member_id']);
        } catch (\Throwable) {
            return [];
        }

        $bySpeakerId = [];
        $byEntityId = [];
        $byCandidateId = [];
        $byHouseMemberId = [];

        foreach ($officials as $official) {
            if ($official->promise_speaker_id) {
                $bySpeakerId[$official->promise_speaker_id] ??= $official->slug;
            }
            if ($official->official_entity_id) {
                $byEntityId[$official->official_entity_id] ??= $official->slug;
            }
            if ($official->candidate_id) {
                $byCandidateId[$official->candidate_id] ??= $official->slug;
            }
            if ($official->house_member_id) {
                $byHouseMemberId[$official->house_member_id] ??= $official->slug;
            }
        }

        $resolved = [];
        foreach ($speakers as $speaker) {
            $slug = $bySpeakerId[$speaker->id]
                ?? ($speaker->official_entity_id ? ($byEntityId[$speaker->official_entity_id] ?? null) : null)
                ?? ($speaker->candidate_id ? ($byCandidateId[$speaker->candidate_id] ?? null) : null)
                ?? ($speaker->house_member_id ? ($byHouseMemberId[$speaker->house_member_id] ?? null) : null);

            if ($slug !== null) {
                $resolved[$speaker->id] = $slug;
            }
        }

        return $resolved;
    }

    /**
     * Map an OfficialEntity id to its canonical `/ministries/{slug}` slug,
     * preferring current ministries when an entity id is shared with a historical one.
     */
    private function ministrySlugForEntityId(string $entityId): ?string
    {
        $fallback = null;
        foreach (Facts::ministries()['ministries'] as $ministry) {
            if (($ministry['official_entity_id'] ?? null) !== $entityId) {
                continue;
            }
            $slug = $ministry['slug'] ?? null;
            if (! is_string($slug) || $slug === '') {
                continue;
            }
            if (($ministry['status'] ?? null) === 'current') {
                return $slug;
            }
            $fallback ??= $slug;
        }

        return $fallback;
    }
}
