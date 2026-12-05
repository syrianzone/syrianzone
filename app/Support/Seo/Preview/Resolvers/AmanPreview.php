<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Support\Facts;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * Dynamic link previews, share cards, and Schema.org structured data for the
 * Aman digital safety section:
 * - `/aman/checklist?list={id}` → per-checklist OG card + `HowTo` JSON-LD
 * - `/aman/reels?reel={id}`     → per-reel family alert OG card
 * - `/aman/reels?track={id}`    → per-track OG card
 * - Base `/aman/checklist` and `/aman/reels` → `ItemList` / `HowTo` JSON-LD
 */
final class AmanPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    /**
     * Track metadata mirrored from `resources/js/Domain/aman/tracks.ts`.
     *
     * @var array<string, array{title: string, shortTitle: string, description: string}>
     */
    private const TRACKS = [
        'fintech' => [
            'title' => 'المال والمحافظ والبطاقات',
            'shortTitle' => 'المال والبطاقات',
            'description' => 'حماية شام كاش والمحافظ الرقمية والبطاقات البنكية الجديدة، وتجنّب مشاركة الشاشة وروابط الفيزا الوهمية.',
        ],
        'post_sanctions' => [
            'title' => 'تنظيف عادات ما بعد العقوبات',
            'shortTitle' => 'ما بعد العقوبات',
            'description' => 'الانتقال الآمن من النسخ المعدّلة وتطبيقات VPN المجانية إلى المتاجر الرسمية وحساباتك الشخصية.',
        ],
        'social' => [
            'title' => 'واتساب وفيسبوك والهندسة الاجتماعية',
            'shortTitle' => 'واتساب والاحتيال',
            'description' => 'كشف حيلة رمز الـ 6 أرقام، وانتحال الأقرباء، واستمارات المساعدات الوهمية، ومكالمات تخويف الأهل.',
        ],
        'privacy' => [
            'title' => 'كلمات المرور والخصوصية والابتزاز',
            'shortTitle' => 'الخصوصية والابتزاز',
            'description' => 'اختيار عبارات مرور قوية وفريدة، وحماية الهاتف عند الصيانة، والتعامل الواعي مع الابتزاز الإلكتروني.',
        ],
        'misinfo' => [
            'title' => 'الأخبار المزيّفة والذكاء الاصطناعي',
            'shortTitle' => 'الأخبار المزيّفة',
            'description' => 'تمييز المراسيم المفبركة، والمقاطع المعاد تدويرها، وسلاسل الإشاعات في مجموعات واتساب.',
        ],
        'first_aid' => [
            'title' => 'الاستجابة السريعة بعد الاختراق',
            'shortTitle' => 'الاستجابة السريعة',
            'description' => 'ما يجب فعله في الدقائق الأولى بعد مشاركة رمز OTP أو تثبيت تطبيق مشبوه.',
        ],
    ];

    public static function cardType(): string
    {
        return 'aman';
    }

    public static function fallbackCard(): string
    {
        return 'aman';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if ($path === '/aman/checklist') {
            return $this->resolveChecklist($request);
        }

        if ($path === '/aman/reels') {
            return $this->resolveReels($request);
        }

        return null;
    }

    public function card(string $key): ?RecordCard
    {
        if (str_starts_with($key, 'checklist-')) {
            $id = substr($key, strlen('checklist-'));
            $list = $this->findChecklist($id);

            return $list !== null ? $this->checklistCard($list) : null;
        }

        if (str_starts_with($key, 'reel-')) {
            $id = substr($key, strlen('reel-'));
            $reel = $this->findReel($id);

            return $reel !== null ? $this->reelCard($reel) : null;
        }

        if (str_starts_with($key, 'track-')) {
            $id = substr($key, strlen('track-'));
            $track = self::TRACKS[$id] ?? null;

            return $track !== null ? $this->trackCard($id, $track, $this->countTrackReels($id)) : null;
        }

        return null;
    }

    private function resolveChecklist(Request $request): ?Preview
    {
        $fixed = SeoMeta::fixedPage('/aman/checklist');
        if ($fixed === null) {
            return null;
        }

        $base = rtrim((string) config('seo.base_url'), '/');
        $listId = trim((string) $request->query('list', ''));
        $list = $listId !== '' ? $this->findChecklist($listId) : null;

        if ($list !== null) {
            $steps = is_array($list['items'] ?? null) ? $list['items'] : [];
            $stepCount = count($steps);
            $minutes = (int) ($list['estimatedMinutes'] ?? 3);
            $title = (string) $list['title'];
            $subtitle = (string) ($list['subtitle'] ?? $fixed->description);

            return new Preview(
                title: "{$title} | أمان",
                description: "{$subtitle} ({$stepCount} خطوات عملية في {$minutes} دقائق).",
                canonicalPath: '/aman/checklist',
                image: $this->checklistCard($list)->url(),
                type: $fixed->type,
                schema: $fixed->schema,
                parent: $fixed->parent,
                sharePath: '/aman/checklist?list='.$listId,
                shareTitle: "{$title} — فحص أمانك",
                extraGraph: [$this->howToNode($list, $base.'/aman/checklist?list='.$listId)],
                breadcrumbLabel: $fixed->breadcrumbLabel,
                parents: $fixed->parents,
            );
        }

        $checklists = $this->checklists();
        $extraGraph = [$this->checklistItemListNode($checklists, $base)];
        foreach ($checklists as $item) {
            $id = (string) ($item['id'] ?? '');
            if ($id !== '') {
                $extraGraph[] = $this->howToNode($item, $base.'/aman/checklist?list='.$id);
            }
        }

        return new Preview(
            title: $fixed->title,
            description: $fixed->description,
            canonicalPath: $fixed->canonicalPath,
            image: $fixed->image,
            type: $fixed->type,
            noindex: $fixed->noindex,
            schema: $fixed->schema,
            parent: $fixed->parent,
            sharePath: $fixed->sharePath,
            shareTitle: $fixed->shareTitle,
            published: $fixed->published,
            modified: $fixed->modified,
            mainEntity: $fixed->mainEntity,
            extraGraph: $extraGraph,
            breadcrumbLabel: $fixed->breadcrumbLabel,
            parents: $fixed->parents,
        );
    }

    private function resolveReels(Request $request): ?Preview
    {
        $fixed = SeoMeta::fixedPage('/aman/reels');
        if ($fixed === null) {
            return null;
        }

        $base = rtrim((string) config('seo.base_url'), '/');

        $reelId = trim((string) $request->query('reel', ''));
        if ($reelId !== '') {
            $reel = $this->findReel($reelId);
            if ($reel !== null) {
                $hookTitle = (string) $reel['hookTitle'];
                $shareBody = (string) ($reel['familyShareText'] ?? $reel['goldenRule'] ?? $fixed->description);

                return new Preview(
                    title: "{$hookTitle} | ريلز الأمان",
                    description: $shareBody,
                    canonicalPath: '/aman/reels',
                    image: $this->reelCard($reel)->url(),
                    type: 'article',
                    schema: $fixed->schema,
                    parent: $fixed->parent,
                    sharePath: '/aman/reels?reel='.$reelId,
                    shareTitle: $hookTitle,
                    breadcrumbLabel: $fixed->breadcrumbLabel,
                    parents: $fixed->parents,
                );
            }
        }

        $trackId = trim((string) $request->query('track', ''));
        if ($trackId !== '' && isset(self::TRACKS[$trackId])) {
            $track = self::TRACKS[$trackId];
            $count = $this->countTrackReels($trackId);

            return new Preview(
                title: "{$track['title']} | ريلز الأمان",
                description: $track['description'],
                canonicalPath: '/aman/reels',
                image: $this->trackCard($trackId, $track, $count)->url(),
                type: $fixed->type,
                schema: $fixed->schema,
                parent: $fixed->parent,
                sharePath: '/aman/reels?track='.$trackId,
                shareTitle: "{$track['title']} — ريلز الأمان",
                breadcrumbLabel: $fixed->breadcrumbLabel,
                parents: $fixed->parents,
            );
        }

        return new Preview(
            title: $fixed->title,
            description: $fixed->description,
            canonicalPath: $fixed->canonicalPath,
            image: $fixed->image,
            type: $fixed->type,
            noindex: $fixed->noindex,
            schema: $fixed->schema,
            parent: $fixed->parent,
            sharePath: $fixed->sharePath,
            shareTitle: $fixed->shareTitle,
            published: $fixed->published,
            modified: $fixed->modified,
            mainEntity: $fixed->mainEntity,
            extraGraph: [$this->reelsItemListNode($this->reels(), $base)],
            breadcrumbLabel: $fixed->breadcrumbLabel,
            parents: $fixed->parents,
        );
    }

    /**
     * @param  array<string, mixed>  $list
     */
    private function checklistCard(array $list): RecordCard
    {
        $id = (string) $list['id'];
        $steps = is_array($list['items'] ?? null) ? count($list['items']) : 0;
        $minutes = (int) ($list['estimatedMinutes'] ?? 3);

        $pills = [
            ['label' => 'فحص الأمان', 'tone' => 'primary'],
            ['label' => "{$steps} خطوات عملية"],
            ['label' => $minutes === 2 ? 'دقيقتان' : "{$minutes} دقائق"],
        ];

        return new RecordCard(
            type: self::cardType(),
            key: 'checklist-'.$id,
            model: [
                'kind' => 'split',
                'url' => $this->address('/aman/checklist'),
                'kicker' => ['label' => 'أمان'],
                'pills' => $pills,
                'title' => (string) $list['title'],
                'subtitle' => (string) ($list['subtitle'] ?? ''),
                'art' => ['type' => 'icon', 'icon' => 'aman_checklist'],
                'cta' => 'افتح القائمة',
            ],
        );
    }

    /**
     * @param  array<string, mixed>  $reel
     */
    private function reelCard(array $reel): RecordCard
    {
        $id = (string) $reel['id'];
        $trackId = (string) ($reel['track'] ?? '');
        $trackLabel = self::TRACKS[$trackId]['shortTitle'] ?? 'ريلز الأمان';
        $badge = trim((string) ($reel['suspiciousBadge'] ?? 'تنبيه للأهل'));

        $pills = [
            ['label' => $badge !== '' ? $badge : 'تنبيه للأهل', 'tone' => 'destructive'],
            ['label' => $trackLabel],
        ];

        return new RecordCard(
            type: self::cardType(),
            key: 'reel-'.$id,
            model: [
                'kind' => 'split',
                'url' => $this->address('/aman/reels'),
                'kicker' => ['label' => 'أمان · ريلز الأمان'],
                'pills' => $pills,
                'title' => (string) $reel['hookTitle'],
                'subtitle' => (string) ($reel['goldenRule'] ?? ''),
                'art' => ['type' => 'icon', 'icon' => 'aman_reels'],
                'cta' => 'اقرأ القاعدة الذهبية',
            ],
        );
    }

    /**
     * @param  array{title: string, shortTitle: string, description: string}  $track
     */
    private function trackCard(string $id, array $track, int $count): RecordCard
    {
        $countLabel = match (true) {
            $count === 1 => 'بطاقة واحدة',
            $count === 2 => 'بطاقتان',
            $count >= 3 && $count <= 10 => "{$count} بطاقات",
            default => "{$count} بطاقة",
        };

        return new RecordCard(
            type: self::cardType(),
            key: 'track-'.$id,
            model: [
                'kind' => 'split',
                'url' => $this->address('/aman/reels'),
                'kicker' => ['label' => 'أمان · ريلز الأمان'],
                'pills' => [
                    ['label' => 'مسار توعوي'],
                    ['label' => $countLabel],
                ],
                'title' => $track['title'],
                'subtitle' => $track['description'],
                'art' => ['type' => 'icon', 'icon' => 'aman_reels'],
                'cta' => 'تصفّح المسار',
            ],
        );
    }

    /**
     * @param  array<string, mixed>  $list
     * @return array<string, mixed>
     */
    private function howToNode(array $list, string $url): array
    {
        $minutes = (int) ($list['estimatedMinutes'] ?? 3);
        $items = is_array($list['items'] ?? null) ? $list['items'] : [];

        $steps = [];
        foreach (array_values($items) as $index => $item) {
            $steps[] = [
                '@type' => 'HowToStep',
                'position' => $index + 1,
                'name' => (string) ($item['title'] ?? ''),
                'text' => (string) ($item['howTo'] ?? ''),
            ];
        }

        return [
            '@type' => 'HowTo',
            '@id' => $url.'#howto',
            'name' => (string) ($list['title'] ?? ''),
            'description' => (string) ($list['subtitle'] ?? ''),
            'totalTime' => "PT{$minutes}M",
            'inLanguage' => 'ar',
            'step' => $steps,
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $checklists
     * @return array<string, mixed>
     */
    private function checklistItemListNode(array $checklists, string $base): array
    {
        $elements = [];
        foreach (array_values($checklists) as $index => $list) {
            $id = (string) ($list['id'] ?? '');
            $elements[] = [
                '@type' => 'ListItem',
                'position' => $index + 1,
                'name' => (string) ($list['title'] ?? ''),
                'url' => $base.'/aman/checklist?list='.$id,
            ];
        }

        return [
            '@type' => 'ItemList',
            '@id' => $base.'/aman/checklist#lists',
            'name' => 'قوائم فحص الأمان الرقمي في سوريا',
            'numberOfItems' => count($elements),
            'itemListElement' => $elements,
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $reels
     * @return array<string, mixed>
     */
    private function reelsItemListNode(array $reels, string $base): array
    {
        $elements = [];
        foreach (array_values($reels) as $index => $reel) {
            $id = (string) ($reel['id'] ?? '');
            $elements[] = [
                '@type' => 'ListItem',
                'position' => $index + 1,
                'name' => (string) ($reel['hookTitle'] ?? ''),
                'url' => $base.'/aman/reels?reel='.$id,
            ];
        }

        return [
            '@type' => 'ItemList',
            '@id' => $base.'/aman/reels#deck',
            'name' => 'بطاقات ريلز الأمان الرقمي في سوريا',
            'numberOfItems' => count($elements),
            'itemListElement' => $elements,
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function checklists(): array
    {
        /** @var list<array<string, mixed>> $rows */
        $rows = Facts::json('aman-checklist');

        return $rows;
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function reels(): array
    {
        /** @var list<array<string, mixed>> $rows */
        $rows = Facts::json('aman-reels');

        return $rows;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findChecklist(string $id): ?array
    {
        foreach ($this->checklists() as $list) {
            if (($list['id'] ?? null) === $id) {
                return $list;
            }
        }

        return null;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findReel(string $id): ?array
    {
        foreach ($this->reels() as $reel) {
            if (($reel['id'] ?? null) === $id) {
                return $reel;
            }
        }

        return null;
    }

    private function countTrackReels(string $trackId): int
    {
        $count = 0;
        foreach ($this->reels() as $reel) {
            if (($reel['track'] ?? null) === $trackId) {
                $count++;
            }
        }

        return $count;
    }
}
