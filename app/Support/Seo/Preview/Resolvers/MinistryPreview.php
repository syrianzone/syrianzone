<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Ministries\MinistryDirectoryService;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use Carbon\Carbon;
use Illuminate\Http\Request;

/**
 * `/ministries/{slug}`: one Syrian ministry (current or historical) or sovereign body.
 */
final class MinistryPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    private const STATUS_LABELS = [
        'current' => ['قائمة حالياً', 'primary', 'Landmark'],
        'merged' => ['مُدمجة', 'warning', 'CircleDashed'],
        'split' => ['مُقسّمة', 'warning', 'CalendarClock'],
        'abolished' => ['مُلغاة', 'muted', 'MinusCircle'],
    ];

    public function __construct(
        private readonly MinistryDirectoryService $directory,
    ) {}

    public static function cardType(): string
    {
        return 'ministry';
    }

    public static function fallbackCard(): string
    {
        return 'ministries';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/ministries/([a-z0-9-]+)$#', $path, $m)) {
            return null;
        }

        $context = $this->directory->seoContext($m[1]);
        if ($context === null) {
            return null;
        }

        $ministry = $context['ministry'];
        $raw = $this->directory->findRaw($m[1]) ?? [];
        $nameAr = (string) $ministry['name_ar'];
        $status = (string) $ministry['status'];
        $kind = (string) $ministry['kind'];
        $current = $ministry['current_holder'];
        $canonicalPath = '/ministries/'.$ministry['slug'];
        $base = rtrim((string) config('seo.base_url'), '/');
        $canonical = $base.$canonicalPath;

        $displayMinistryName = str_contains($nameAr, 'سوري') || str_contains($nameAr, 'السور')
            ? $nameAr
            : ($kind === 'ministry' ? $nameAr.' السورية' : $nameAr);

        $holderName = is_array($current) && ! empty($current['name']) ? trim((string) $current['name']) : null;
        $isFemaleMinister = is_array($current) && str_starts_with(trim((string) ($current['title'] ?? '')), 'وزيرة');

        if ($status !== 'current') {
            $title = $displayMinistryName.': تاريخ الوزراء ومسار الدمج والفصل';
        } elseif ($kind === 'sovereign') {
            $title = $holderName !== null && mb_strlen($holderName) <= 36
                ? $displayMinistryName.': القيادة الحالية ('.$holderName.') والحسابات الرسمية'
                : $displayMinistryName.': المهام وتاريخ القيادة والحسابات الرسمية';
        } else {
            $ministerLabel = $isFemaleMinister ? 'الوزيرة الحالية' : 'الوزير الحالي';
            $title = $holderName !== null && mb_strlen($holderName) <= 36
                ? $displayMinistryName.': '.$ministerLabel.' ('.$holderName.') والحسابات الرسمية'
                : $displayMinistryName.': المهام وتاريخ الوزراء والحسابات الرسمية';
        }

        $description = $this->buildDescription($ministry, $raw, $status, $kind, $current, $isFemaleMinister);

        $orgId = $canonical.'#organization';
        $leaderId = $canonical.'#leader';

        $orgNode = array_filter([
            '@type' => 'GovernmentOrganization',
            '@id' => $orgId,
            'name' => $nameAr,
            'alternateName' => ! empty($ministry['name_en']) ? $ministry['name_en'] : null,
            'url' => $context['website'] ?: $canonical,
            'sameAs' => $context['same_as'] !== [] ? $context['same_as'] : null,
            'description' => $description,
            'member' => is_array($current) ? ['@id' => $leaderId] : null,
        ], fn (mixed $v): bool => $v !== null && $v !== '' && $v !== []);

        $extraGraph = [];
        if (is_array($current)) {
            $personNode = array_filter([
                '@type' => 'Person',
                '@id' => $leaderId,
                'name' => $current['name'],
                'jobTitle' => $current['title'],
                'worksFor' => ['@id' => $orgId],
                'url' => ! empty($current['govtcvs_url']) ? $base.$current['govtcvs_url'] : null,
                'image' => ! empty($current['portrait_url']) ? $current['portrait_url'] : null,
            ], fn (mixed $v): bool => $v !== null && $v !== '');
            $extraGraph[] = $personNode;
        }

        return new Preview(
            title: $title.' | وزارات سوريا',
            shareTitle: $nameAr,
            description: $description,
            canonicalPath: $canonicalPath,
            image: $this->describe($ministry)->url(),
            parent: ['/ministries', 'وزارات سوريا'],
            mainEntity: $orgNode,
            extraGraph: $extraGraph,
        );
    }

    public function card(string $key): ?RecordCard
    {
        if ($key === '' || ! preg_match('/^[a-z0-9-]+$/', $key)) {
            return null;
        }

        $context = $this->directory->seoContext($key);

        return $context === null ? null : $this->describe($context['ministry']);
    }

    /**
     * @param  array<string, mixed>  $ministry
     * @param  array<string, mixed>  $raw
     * @param  array<string, mixed>|null  $current
     */
    private function buildDescription(
        array $ministry,
        array $raw,
        string $status,
        string $kind,
        ?array $current,
        bool $isFemaleMinister,
    ): string {
        $summaryAr = trim((string) ($raw['summary_ar'] ?? $ministry['summary_ar'] ?? ''));
        $lineageSummaryAr = trim((string) ($ministry['lineage_summary_ar'] ?? $raw['lineage_summary_ar'] ?? ''));
        $tail = 'التسلسل الزمني للوزراء (2024–2026) والمراسيم والحسابات الرسمية الموثّقة.';

        $parts = [];
        if ($status === 'current' && is_array($current) && ! empty($current['name'])) {
            $since = '';
            if (! empty($current['start_date'])) {
                try {
                    $since = ' منذ '.Arabic::date(Carbon::parse((string) $current['start_date']));
                } catch (\Throwable) {
                    $since = ' منذ '.$current['start_date'];
                }
            }

            if ($kind === 'sovereign') {
                $roleLabel = match ($ministry['slug'] ?? '') {
                    'presidency' => 'الرئيس',
                    'central-bank' => 'الحاكم',
                    'general-secretariat-of-the-presidency' => 'الأمين العام',
                    default => 'الرئيس',
                };
            } else {
                $roleLabel = $isFemaleMinister ? 'الوزيرة' : 'الوزير';
            }

            $parts[] = $roleLabel.': '.$current['name'].$since.'.';

            $verifiedSummary = $summaryAr !== '' ? $summaryAr : $lineageSummaryAr;
            if ($verifiedSummary !== '') {
                $parts[] = $verifiedSummary;
            }
        } else {
            $verifiedSummary = $lineageSummaryAr !== '' ? $lineageSummaryAr : $summaryAr;
            if ($verifiedSummary !== '') {
                $parts[] = $verifiedSummary;
            }
        }

        $parts[] = $tail;

        return Arabic::excerpt(implode(' ', $parts), 160);
    }

    /**
     * @param  array<string, mixed>  $ministry
     */
    private function describe(array $ministry): RecordCard
    {
        $status = (string) ($ministry['status'] ?? 'current');
        [$statusLabel, $tone, $glyph] = self::STATUS_LABELS[$status] ?? self::STATUS_LABELS['current'];
        $kindLabel = ($ministry['kind'] ?? 'ministry') === 'sovereign' ? 'هيئة سيادية' : 'وزارة سورية';

        $pills = [
            ['label' => $statusLabel, 'tone' => $tone, 'glyph' => $glyph],
            ['label' => $kindLabel],
        ];

        $current = $ministry['current_holder'] ?? null;
        $model = [
            'kind' => 'split',
            'url' => $this->address('/ministries/'.$ministry['slug']),
            'kicker' => ['icon' => 'ministries', 'label' => 'وزارات سوريا'],
            'pills' => $pills,
            'title' => (string) $ministry['name_ar'],
        ];

        if (is_array($current)) {
            $model['person'] = array_filter([
                'name' => $current['name'],
                'role' => $current['title'],
                'image' => $current['portrait_url'] ?? null,
            ]);
        } else {
            $model['art'] = ['type' => 'icon', 'icon' => 'ministries'];
        }

        return new RecordCard(self::cardType(), (string) $ministry['slug'], $model);
    }
}
