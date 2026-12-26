<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Codex\CodexData;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * Server-rendered meta, Open Graph cards, and JSON-LD for Codex:
 *  - `/codex` & `/codex/projects` (`ItemList`)
 *  - `/codex/projects/{slug}` (`SoftwareSourceCode`)
 */
final class CodexProjectPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    private const SECTION = 'مجتمع كوديكس سوريا';

    private const DESCRIPTION_MAX = 160;

    private const CATEGORY_LABELS = [
        'civic' => 'أدوات مدنية',
        'web-apps' => 'تطبيقات ويب',
        'mobile-apps' => 'تطبيقات هواتف',
        'desktop-apps' => 'تطبيقات سطح المكتب',
        'dev-tools' => 'أدوات مطوّرين',
        'libraries' => 'مكتبات وحزم',
        'ai-data' => 'ذكاء اصطناعي وبيانات',
        'bots-extensions' => 'بوتات وإضافات متصفح',
        'security-infra' => 'أمن سيبراني وبنية تحتية',
        'islamic' => 'مشاريع إسلامية وقرآنية',
        'education' => 'تعليم وتوثيق',
        'design-fonts' => 'تصميم ورسوميات وخطوط',
        'games' => 'ألعاب وتجارب تفاعلية',
        'other' => 'أخرى',
    ];

    public function __construct(
        private readonly CodexData $data,
    ) {}

    public static function cardType(): string
    {
        return 'codex';
    }

    public static function fallbackCard(): string
    {
        return 'codex';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if ($path === '/codex' || $path === '/codex/projects') {
            return $this->hub($path);
        }

        if (preg_match('#^/codex/projects/([a-z0-9-]+)$#', $path, $m)) {
            return $this->resolveProject($m[1]);
        }

        return null;
    }

    public function card(string $key): ?RecordCard
    {
        $project = $this->data->findProject($key);

        return $project === null ? null : $this->describe($project);
    }

    private function resolveProject(string $slug): ?Preview
    {
        $project = $this->data->findProject($slug);
        if ($project === null) {
            return null;
        }

        $canonicalPath = '/codex/projects/'.$project['slug'];
        $base = rtrim((string) config('seo.base_url'), '/');
        $category = self::CATEGORY_LABELS[$project['category']] ?? '';
        $description = $this->truncate((string) ($project['tagline_ar'] ?: $project['description_ar']));

        $modified = max(
            $this->parseDate($project['repo_pushed_at'] ?? null),
            $this->parseDate($project['updated_at'] ?? null),
        );

        return new Preview(
            title: $project['name_ar'].' | مجتمع كوديكس سوريا',
            shareTitle: (string) $project['name_ar'],
            description: $description,
            canonicalPath: $canonicalPath,
            image: $this->describe($project)->url(),
            type: 'article',
            schema: 'WebPage',
            parent: ['/codex/projects', 'دليل المشاريع'],
            parents: [
                ['/codex', 'مجتمع كوديكس'],
                ['/codex/projects', 'دليل المشاريع'],
            ],
            modified: $modified,
            mainEntity: array_filter([
                '@type' => 'SoftwareSourceCode',
                'name' => $project['name_ar'],
                'alternateName' => $project['name'] !== $project['name_ar'] ? $project['name'] : null,
                'description' => $description,
                'codeRepository' => $project['github_url'] ?? null,
                'url' => $base.$canonicalPath,
                'programmingLanguage' => $project['primary_language'] ?? null,
                'license' => is_string($project['license'] ?? null) && preg_match('/^[A-Za-z0-9.+-]+$/', $project['license']) === 1
                    ? 'https://spdx.org/licenses/'.$project['license'].'.html'
                    : null,
                'applicationCategory' => $category !== '' ? $category : null,
                'keywords' => ! empty($project['topics']) ? implode(', ', $project['topics']) : null,
            ], static fn (mixed $v): bool => $v !== null && $v !== ''),
        );
    }

    /**
     * @param  array<string, mixed>  $project
     */
    private function describe(array $project): RecordCard
    {
        $pills = [];
        $category = self::CATEGORY_LABELS[$project['category']] ?? '';
        if ($category !== '') {
            $pills[] = ['label' => $category, 'glyph' => 'FolderGit2'];
        }
        if (! empty($project['primary_language'])) {
            $pills[] = ['label' => (string) $project['primary_language'], 'glyph' => 'Code2'];
        }
        if (! empty($project['license'])) {
            $pills[] = ['label' => (string) $project['license'], 'glyph' => 'Scale'];
        }

        $model = [
            'kind' => 'split',
            'url' => $this->address('/codex/projects/'.$project['slug']),
            'kicker' => ['icon' => 'codex', 'label' => self::SECTION],
            'pills' => $pills,
            'title' => (string) $project['name_ar'],
            'subtitle' => $this->truncate((string) ($project['tagline_ar'] ?? ''), 120),
            'art' => ['type' => 'icon', 'icon' => 'codex'],
        ];

        return new RecordCard(self::cardType(), (string) $project['slug'], $model, 'png');
    }

    private function hub(string $path): ?Preview
    {
        $page = SeoMeta::fixedPage($path);
        if ($page === null) {
            return null;
        }

        $base = rtrim((string) config('seo.base_url'), '/');
        $items = [];
        foreach ($this->data->allProjects() as $index => $project) {
            $items[] = [
                '@type' => 'ListItem',
                'position' => $index + 1,
                'name' => (string) $project['name_ar'],
                'url' => $base.'/codex/projects/'.$project['slug'],
            ];
        }

        return new Preview(
            title: $page->title,
            description: $page->description,
            canonicalPath: $page->canonicalPath,
            image: $page->image,
            type: $page->type,
            noindex: $page->noindex,
            schema: $page->schema,
            parent: $page->parent,
            shareTitle: $page->shareTitle,
            published: $page->published,
            modified: $page->modified,
            mainEntity: [
                '@type' => 'ItemList',
                'name' => 'دليل المشاريع السورية مفتوحة المصدر',
                'numberOfItems' => count($items),
                'itemListElement' => $items,
            ],
            extraGraph: $page->extraGraph,
            breadcrumbLabel: $page->breadcrumbLabel,
            parents: $page->parents,
        );
    }

    private function parseDate(mixed $raw): ?\DateTimeImmutable
    {
        if (! is_string($raw) || $raw === '') {
            return null;
        }
        try {
            return new \DateTimeImmutable($raw);
        } catch (\Throwable) {
            return null;
        }
    }

    private function truncate(string $text, int $max = self::DESCRIPTION_MAX): string
    {
        $clean = trim((string) preg_replace('/\s+/u', ' ', $text));
        if (mb_strlen($clean) <= $max) {
            return $clean;
        }

        return rtrim(mb_substr($clean, 0, $max - 1)).'…';
    }
}
