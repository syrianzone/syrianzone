<?php

namespace App\Services\Games;

use App\Models\GovtTenure;
use App\Support\Facts;
use Illuminate\Support\Collection;

/**
 * The people of «وجوه الدولة» (/games/officials): every published, in-office
 * official whose current tenure is a cabinet minister, a governor or an
 * advisor to the presidency, read live from the Government CVs tracker
 * (`/govtcvs`), so a cabinet change there reaches the game with no edit here.
 *
 * Each person carries one kind and one answer:
 *  - minister: the portfolio without the «وزير / وزيرة» prefix, so a
 *    feminine title does not give the answer away («الطاقة»);
 *  - governor: the governorate's canonical Arabic name («دمشق»);
 *  - advisor: the role title as the decree words it.
 *
 * A person without a portrait is left out: the game is about faces.
 */
class OfficialsQuizPool
{
    public const KINDS = ['minister', 'governor', 'advisor'];

    /** Tenure tier for each kind, in the order a person with two roles is classed. */
    private const TIER_BY_KIND = [
        'minister' => 'minister',
        'governor' => 'governor',
        'advisor' => 'advisory',
    ];

    /**
     * @return array{
     *     officials: list<array{id: string, name: string, portrait: string, kind: string, answer: string}>,
     *     governorates: list<string>,
     *     counts: array<string, int>,
     * }
     */
    public function build(): array
    {
        $tenures = GovtTenure::query()
            ->where('status', 'current')
            ->whereNull('ended_at')
            ->whereIn('tier', array_values(self::TIER_BY_KIND))
            ->whereHas('official', fn ($q) => $q->published()->where('office_status', 'in_office'))
            ->with([
                'official.candidate',
                'official.promiseSpeaker.candidate',
                'official.promiseSpeaker.officialEntity',
                'official.officialEntity',
            ])
            ->orderByDesc('started_at')
            ->orderBy('id')
            ->get();

        /** @var array<string, array{id: string, name: string, portrait: string, kind: string, answer: string}> $byOfficial */
        $byOfficial = [];

        foreach (self::KINDS as $kind) {
            foreach ($tenures->where('tier', self::TIER_BY_KIND[$kind]) as $tenure) {
                /** @var GovtTenure $tenure */
                $official = $tenure->official;
                if ($official === null || isset($byOfficial[$official->id])) {
                    continue;
                }

                $answer = $this->answerFor($kind, $tenure);
                $portrait = $official->resolvedPortrait();
                $name = trim((string) ($official->display_name_ar ?: $official->full_name_ar));
                if ($answer === null || blank($portrait) || $name === '') {
                    continue;
                }

                $byOfficial[$official->id] = [
                    'id' => (string) $official->slug,
                    'name' => $name,
                    'portrait' => (string) $portrait,
                    'kind' => $kind,
                    'answer' => $answer,
                ];
            }
        }

        $officials = $this->dedupeAnswers(collect($byOfficial)->values())
            ->sortBy(fn (array $row) => array_search($row['kind'], self::KINDS, true).'|'.$row['answer'].'|'.$row['name'])
            ->values()
            ->all();

        $counts = array_fill_keys(self::KINDS, 0);
        foreach ($officials as $row) {
            $counts[$row['kind']]++;
        }

        $governorates = collect(Facts::governorates())
            ->sortBy('sort_order')
            ->pluck('name_ar')
            ->values()
            ->all();

        return [
            'officials' => $officials,
            'governorates' => $governorates,
            'counts' => $counts,
        ];
    }

    private function answerFor(string $kind, GovtTenure $tenure): ?string
    {
        $title = trim((string) $tenure->role_title_ar);

        return match ($kind) {
            'minister' => $this->portfolio($title),
            'governor' => $this->governorate($title, (string) $tenure->institution_name_ar),
            'advisor' => $this->isPresidential($tenure) && $title !== '' ? $title : null,
            default => null,
        };
    }

    /** «وزير الطاقة» → «الطاقة»; a deputy («نائب وزير…») is not a minister. */
    private function portfolio(string $title): ?string
    {
        if (! preg_match('/^وزير(?:ة)?\s+(.+)$/u', $title, $m)) {
            return null;
        }

        $portfolio = trim($m[1]);

        return $portfolio === '' ? null : $portfolio;
    }

    private function governorate(string $title, string $institution): ?string
    {
        foreach ([
            preg_replace('/^محافظ(?:ة)?\s+/u', '', $title),
            preg_replace('/^محافظة\s+/u', '', $institution),
        ] as $candidate) {
            $row = filled($candidate) ? Facts::governorateByAnyName((string) $candidate) : null;
            if ($row !== null) {
                return (string) $row['name_ar'];
            }
        }

        return null;
    }

    /** An advisor counts when the post sits in the presidency, not a ministry. */
    private function isPresidential(GovtTenure $tenure): bool
    {
        if ($tenure->institution_id === 'other-presidency') {
            return true;
        }

        $haystack = $tenure->role_title_ar.' '.$tenure->institution_name_ar;

        return str_contains($haystack, 'رئاسة الجمهورية') || str_contains($haystack, 'رئيس الجمهورية');
    }

    /**
     * Two current holders of one minister's portfolio or one governorate would
     * make a question with two right answers; keep the most recent appointment.
     * The tenures arrive newest first, so the first row seen wins.
     *
     * @param  Collection<int, array{id: string, name: string, portrait: string, kind: string, answer: string}>  $rows
     * @return Collection<int, array{id: string, name: string, portrait: string, kind: string, answer: string}>
     */
    private function dedupeAnswers(Collection $rows): Collection
    {
        $seen = [];

        return $rows->filter(function (array $row) use (&$seen): bool {
            if ($row['kind'] === 'advisor') {
                return true;
            }
            $key = $row['kind'].'|'.$row['answer'];
            if (isset($seen[$key])) {
                return false;
            }
            $seen[$key] = true;

            return true;
        });
    }
}
