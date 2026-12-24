<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Support\Facts;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;

/**
 * /atlas/my-town?t=C3985: the link a town is shared with, previewed as the
 * town itself: its name, who came back, when its light did, and its place on
 * the map. The canonical stays /atlas/my-town, as the town is a view of it.
 *
 * Reads the files the page is built from (scripts/atlas/build-towns.mjs).
 *
 * @phpstan-type Town array{code: string, name: string, governorate: array<string, mixed>, returned: int, population: int, relit: string|null, dark_years: int, point: array{0: float, 1: float}}
 */
final class TownPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    private const PATH = '/atlas/my-town';

    private const PEOPLE = ['one' => 'شخص', 'two' => 'شخصان', 'few' => 'أشخاص', 'many' => 'شخصاً'];

    public static function cardType(): string
    {
        return 'town';
    }

    public static function fallbackCard(): string
    {
        return 'atlas-my-town';
    }

    public function card(string $key): ?RecordCard
    {
        $town = $this->town($key);

        return $town === null ? null : $this->describe($town);
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        $code = $path === self::PATH ? $request->query('t') : null;
        $town = is_string($code) ? $this->town($code) : null;
        $page = $town === null ? null : SeoMeta::fixedPage(self::PATH);
        if ($town === null || $page === null) {
            return null;
        }

        $sentences = array_filter([$this->returnedText($town), $this->lightText($town)]);
        $title = "{$town['name']} اليوم: من عاد وهل عاد الضوء";

        return new Preview(
            title: "{$title} | أطلس سوريا",
            description: Arabic::excerpt("{$town['name']}، محافظة {$town['governorate']['name_ar']}. ".implode('', array_map(fn (string $text) => "{$text}. ", $sentences)).'ابحث عن بلدتك.'),
            canonicalPath: $page->canonicalPath,
            image: $this->describe($town)->url(),
            type: $page->type,
            schema: $page->schema,
            parent: $page->parent,
            sharePath: self::PATH.'?t='.$town['code'],
            shareTitle: $title,
        );
    }

    /** @param  Town  $town */
    private function returnedText(array $town): ?string
    {
        if ($town['returned'] === 0) {
            return null;
        }

        return "عاد إليها {$this->people($town['returned'])} منذ ".Arabic::yearMonth(Facts::json('atlas-my-town')['since']);
    }

    /**
     * As `lightLine` on the page. A light is back only after two dark years or more.
     *
     * @param  Town  $town
     */
    private function lightText(array $town): ?string
    {
        if ($town['relit'] === null) {
            return null;
        }
        $years = match (true) {
            $town['dark_years'] === 2 => 'سنتين',
            $town['dark_years'] < 11 => "{$town['dark_years']} سنوات",
            default => "{$town['dark_years']} سنة",
        };

        return 'عاد الضوء في '.Arabic::yearMonth($town['relit'])." بعد {$years} من العتمة";
    }

    /** As `peopleText` on the page: the smallest counts stay vague. */
    private function people(int $count): string
    {
        return $count < 10 ? 'أقل من 10 أشخاص' : number_format($count).' '.Arabic::counted($count, self::PEOPLE);
    }

    /** @param  Town  $town */
    private function describe(array $town): RecordCard
    {
        $light = $this->lightText($town);

        return new RecordCard(self::cardType(), $town['code'], array_filter([
            'kind' => 'split',
            'url' => $this->address(self::PATH),
            'kicker' => ['icon' => 'atlas', 'label' => 'بلدتي اليوم'],
            'pills' => array_values(array_filter([
                ['label' => "محافظة {$town['governorate']['name_ar']}", 'glyph' => 'MapPin'],
                $light === null || $town['returned'] === 0 ? null : ['label' => "عاد إليها {$this->people($town['returned'])}"],
            ])),
            'title' => $town['name'],
            'subtitle' => $light ?? $this->returnedText($town),
            'meta' => $town['population'] < 10 ? null : [
                'glyph' => 'Users',
                'label' => 'السكان (تقدير '.Arabic::yearMonth(Facts::json('atlas-my-town')['reference_period']).')',
                'value' => number_format($town['population']),
            ],
            'art' => ['type' => 'map', 'highlight' => $town['governorate']['id'], 'point' => $town['point']],
        ], fn (mixed $value) => $value !== null));
    }

    /** @return Town|null */
    private function town(string $code): ?array
    {
        if (! preg_match('/^C\d{4}$/', $code)) {
            return null;
        }

        $file = Facts::json('atlas-towns');
        foreach ($file['towns'] as $row) {
            if ($row[0] === $code) {
                [, $name, , $district, $x, $y, $displaced, $abroad, $population] = $row;
                ['minLon' => $minLon, 'maxLat' => $maxLat, 'kx' => $kx, 'scale' => $scale] = Facts::json('atlas-map')['projection'];

                return [
                    'code' => $code,
                    'name' => $name,
                    'governorate' => Facts::governorate($file['districts'][$district][1]),
                    'returned' => $displaced + $abroad,
                    'population' => $population,
                    'relit' => isset($row[11]) ? CarbonImmutable::parse(Facts::json('atlas-my-town')['since'].'-01')->addMonths($row[11])->format('Y-m') : null,
                    'dark_years' => intdiv($row[12] ?? 0, 12),
                    'point' => [round($maxLat - $y / 10 / $scale, 4), round($minLon + $x / 10 / ($kx * $scale), 4)],
                ];
            }
        }

        return null;
    }
}
