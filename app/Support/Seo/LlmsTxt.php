<?php

namespace App\Support\Seo;

use App\Support\Facts;

/**
 * Builds /llms.txt: a short Markdown index of the site for language-model
 * tools, in the format proposed at https://llmstxt.org (a title, a one-line
 * summary, then sections of links with a note each).
 *
 * It is a curated guide, not a second sitemap: only fixed pages are listed,
 * and their names and notes are the ones SeoMeta::PAGES already holds, so the
 * file cannot drift from the pages' own metadata.
 */
class LlmsTxt
{
    /**
     * Section heading => the fixed pages under it, in reading order. "Optional"
     * is the heading the format reserves for links a reader short on context
     * may skip.
     */
    private const SECTIONS = [
        'بيانات وأدلة' => [
            '/promises', '/promises/suggest', '/govtcvs', '/govtcvs/movements', '/ministries', '/gov-web',
            '/syofficial', '/phonebook', '/govapps', '/sites', '/house', '/justice', '/on-this-day', '/liberation', '/crossings', '/news-map',
            '/atlas', '/atlas/telecom', '/atlas/nights', '/atlas/my-town', '/atlas/vegetation', '/governorates', '/wild', '/ghars', '/ghars/advisor', '/ghars/campaigns',
            '/universities', '/abroad', '/jobs', '/codex', '/codex/projects', '/codex/explore',
        ],
        'خدمات يومية' => [
            '/alerts', '/recipes', '/recipes/cities', '/recipes/lists', '/recipes/meal-plans', '/recipes/randomizer',
            '/transit', '/transit/studio', '/mishwar', '/currency', '/roznama', '/roznama/year',
            '/muslim', '/muslim/prayer', '/muslim/ramadan', '/muslim/qibla', '/muslim/adhkar', '/muslim/sham',
            '/aman', '/aman/reels', '/aman/simulator', '/aman/fakenews', '/aman/checklist',
        ],
        'رأي ومشاركة' => [
            '/tierlist', '/tierlist/leaderboard', '/polls', '/compass',
            '/compass/stats', '/alignment', '/priorities',
        ],
        'عن المنصة' => ['/about', '/notifications', '/changelog', '/stats', '/privacy', '/terms'],
        'Optional' => [
            '/syid', '/syid/logo', '/syid/flag', '/museum', '/muslim/quran', '/muslim/radio',
            '/recipes/about', '/shawarma', '/board', '/games',
        ],
    ];

    /**
     * Machine-readable endpoints and agent resources (not fixed Inertia pages).
     *
     * @var list<array{title: string, path: string, description: string}>
     */
    private const AGENT_LINKS = [
        [
            'title' => 'خادم MCP العام للقراءة فقط (Public Civic MCP)',
            'path' => '/mcp/public',
            'description' => 'نقطة اتصال Model Context Protocol بدون مصادقة للبيانات المدنية العامة فقط (صفر بيانات شخصية، للقراءة فقط). يوفر المورد syrianzone://catalog/modules لاستكشاف الوحدات العامة وأدوات البحث في دليل الهاتف والحسابات الرسمية والوزارات والمسؤولين والوعود والحياة البرية والمحافظات والمعابر ودليل الخارج ووصفات المطبخ السوري.',
        ],
        [
            'title' => 'واجهة بطاقات الإجابة (Answer Cards API)',
            'path' => '/api/v1/answers',
            'description' => 'واجهة JSON منظّمة لإجابات سريعة وموثّقة حول الخدمات والبيانات السورية (أرقام الطوارئ، العملة، المواقيت، وغيرها) مخصّصة للوكلاء ومحركات البحث.',
        ],
        [
            'title' => 'واجهة أطلس سوريا (Atlas API)',
            'path' => '/api/v1/atlas',
            'description' => 'بيانات JSON لأطلس سوريا: السكان والنزوح والهطول والتقسيمات الإدارية لكل محافظة ومنطقة مع مصادرها.',
        ],
        [
            'title' => 'واجهة فرص العمل (Jobs API)',
            'path' => '/api/v1/jobs',
            'description' => 'فرص العمل المفتوحة في سوريا (الوزارات والهيئات والمنظمات) مع آخر موعد للتقديم والمحافظة ورابط الإعلان الرسمي.',
        ],
        [
            'title' => 'واجهة مرصد المواقع الحكومية (Gov-Web API)',
            'path' => '/api/v1/gov-web',
            'description' => 'نتائج الرصد الشهري وتقارير المطابقة للمواقع الحكومية السورية ومعايير دليل الهيئة (NAITS)، وتتوفر القواعد عبر /api/v1/gov-web/rules وتقرير كل موقع عبر /api/v1/gov-web/{slug}.',
        ],
        [
            'title' => 'واجهة عداد الوعود (Promises API)',
            'path' => '/api/v1/promises',
            'description' => 'قائمة الوعود العلنية للمسؤولين السوريين مع حالة التحقق والمصادر، وتفصيل كل وعد عبر /api/v1/promises/{number}.',
        ],
        [
            'title' => 'واجهة الوزارات والمحافظات والأدلة الرسمية (Public Civic JSON)',
            'path' => '/api/v1/ministries',
            'description' => 'نقاط JSON عامة للقراءة فقط تشمل /api/v1/ministries و/api/v1/governorates و/api/v1/phonebook و/api/v1/syofficial و/api/v1/govapps و/api/v1/wildlife و/api/v1/abroad/countries.',
        ],
        [
            'title' => 'الدليل الكامل للوصفات السورية (Markdown)',
            'path' => '/recipes/llms-full.txt',
            'description' => 'ملف Markdown شامل يضم وصفات المطبخ السوري من وصفاتنا مع المكونات والخطوات.',
        ],
        [
            'title' => 'واجهة مجتمع كوديكس سوريا (Codex API)',
            'path' => '/api/v1/codex/projects',
            'description' => 'دليل المشاريع السورية مفتوحة المصدر (/api/v1/codex/projects) والدليل الموحّد للمطورين والمساهمين السوريين (/api/v1/codex/developers).',
        ],
        [
            'title' => 'واجهة الإنذار المبكر والتحذيرات الطارئة (Alerts API)',
            'path' => '/api/v1/alerts',
            'description' => 'التحذيرات الرسمية النشطة والمؤرشفة الصادرة عن وزارة الطوارئ وإدارة الكوارث (CAP 1.2 / ClimWeb) مع النطاقات الجغرافية GeoJSON وتعليمات السلامة وسجل التحديثات.',
        ],
        [
            'title' => 'خريطة الموقع (sitemap.xml)',
            'path' => '/sitemap.xml',
            'description' => 'القائمة الكاملة بالصفحات العامة المفهرسة على المنصة.',
        ],
    ];

    /**
     * Every page the file links to.
     *
     * @return list<string>
     */
    public static function paths(): array
    {
        return array_merge(...array_values(self::SECTIONS));
    }

    /**
     * Every machine-readable/agent endpoint linked in the file.
     *
     * @return list<string>
     */
    public static function agentPaths(): array
    {
        return array_column(self::AGENT_LINKS, 'path');
    }

    public function render(): string
    {
        $base = rtrim((string) config('seo.base_url'), '/');

        $lines = [
            '# '.config('seo.alternate_name').' ('.config('seo.site_name').')',
            '',
            '> '.config('seo.default_description'),
            '',
            'الموقع باللغة العربية. لكل مسؤول في السير الذاتية صفحة على '.$base.'/govtcvs/{slug}، '
                .'ولكل وزارة وهيئة سيادية صفحة على '.$base.'/ministries/{slug}، '
                .'ولكل موقع حكومي في مرصد المواقع الحكومية تقرير مطابقة على '.$base.'/gov-web/{slug}، '
                .'ولكل وعد في عداد الوعود صفحة على '.$base.'/promises/{number}، '
                .'ولكل تطبيق حكومي دليل رسمي على '.$base.'/govapps/{id}، '
                .'ولكل منفذ حدودي صفحة على '.$base.'/crossings/{slug}، '
                .'ولكل بلد إقامة في دليل السوريين في الخارج صفحة على '.$base.'/abroad/{country}، '
                .'ولكل نوع في دليل الحياة البرية صفحة على '.$base.'/wild/{slug}، '
                .'ولكل نبات في دليل غرس للزراعة المنزلية صفحة على '.$base.'/ghars/{slug}، '
                .'ولكل جامعة سورية في دليل الجامعات صفحة على '.$base.'/universities/{slug} وواجهة JSON على '.$base.'/api/v1/universities، '
                .'ولكل عضو في مجلس الشعب صفحة على '.$base.'/house/members/{member_number}، '
                .'ولكل محافظة سورية صفحة شاملة على '.$base.'/governorates/{id}، '
                .'ولأرقام أطلس سوريا (السكان والنزوح والهطول والتقسيمات الإدارية لكل محافظة ومنطقة، مع مصادرها) واجهة JSON على '.$base.'/api/v1/atlas، '
                .'ولفرص العمل المفتوحة في سوريا (الوزارات والهيئات والمنظمات، مع آخر موعد للتقديم والمحافظة ورابط الإعلان الرسمي) واجهة JSON على '.$base.'/api/v1/jobs، '
                .'وللإجابات السريعة المنظّمة (بطاقات الإجابة) واجهة JSON على '.$base.'/api/v1/answers، '
                .'وللوصول المباشر عبر بروتوكول MCP للقراءة فقط استخدم '.$base.'/mcp/public (المورد syrianzone://catalog/modules)، '
                .'وللأماكن السياحية في كل محافظة صفحة دليل على '.$base.'/mishwar/{governorate}، '
                .'ولمواقيت الصلاة لكل محافظة على '.$base.'/muslim/prayer/{city}، '
                .'ولإمساكية رمضان لكل محافظة على '.$base.'/muslim/ramadan/{city}، '
                .'ولكل مدينة في ترانزيت صفحة على '.$base.'/transit/city/{id}، '
                .'ولكل وصفة في دليل وصفاتنا للمطبخ السوري صفحة على '.$base.'/recipes/{slug} ونسخة Markdown على '.$base.'/recipes/{slug}.md، '
                .'ولكل مدينة في وصفاتنا صفحة على '.$base.'/recipes/cities/{slug}. '
                .'القائمة الكاملة بالصفحات في [sitemap.xml]('.$base.'/sitemap.xml)، '
                .'والدليل الكامل للوصفات السورية بصيغة Markdown في [recipes/llms-full.txt]('.$base.'/recipes/llms-full.txt).',
        ];

        foreach (self::SECTIONS as $heading => $paths) {
            if ($heading === 'Optional') {
                $lines[] = '';
                $lines[] = '## وصول آلي وواجهات برمجية';
                $lines[] = '';

                foreach (self::AGENT_LINKS as $link) {
                    $lines[] = '- ['.self::inline($link['title']).']('.$base.$link['path'].'): '
                        .self::inline($link['description']);
                }
            }

            $lines[] = '';
            $lines[] = '## '.$heading;
            $lines[] = '';

            foreach ($paths as $path) {
                $page = SeoMeta::fixedPage($path);
                if ($page === null) {
                    continue;
                }

                $lines[] = '- ['.self::inline($page->shareTitle ?? $page->title).']('.$base.$path.'): '
                    .self::inline($page->description);
            }
        }

        return implode("\n", $lines)."\n";
    }

    /**
     * Builds /llms-full.txt: a comprehensive site-wide Markdown index combining
     * every curated page, agent/API discovery endpoint, and core civic indexes.
     */
    public function renderFull(): string
    {
        $base = rtrim((string) config('seo.base_url'), '/');

        $lines = [
            rtrim($this->render()),
            '',
            '## اكتشاف الخادم والبيانات الآلية',
            '',
            '- [بيان MCP (/.well-known/mcp.json)]('.$base.'/.well-known/mcp.json): بيان تعريفي لنقطة اتصال MCP العامة للقراءة فقط (/mcp/public) والمورد syrianzone://catalog/modules وملفي llms.txt وllms-full.txt.',
            '- [الفهرس المختصر (llms.txt)]('.$base.'/llms.txt): نسخة مختصرة موجّهة لنماذج اللغة وفق معيار llmstxt.org.',
            '- [الفهرس الشامل (llms-full.txt)]('.$base.'/llms-full.txt): النسخة الشاملة من هذا الدليل متضمنة فهارس المحافظات والوزارات.',
        ];

        $governorates = Facts::governorates();
        if ($governorates !== []) {
            $lines[] = '';
            $lines[] = '## المحافظات السورية';
            $lines[] = '';

            foreach ($governorates as $gov) {
                $id = trim((string) ($gov['id'] ?? ''));
                $name = trim((string) ($gov['name_ar'] ?? $id));
                if ($id === '' || $name === '') {
                    continue;
                }
                $lines[] = '- ['.self::inline($name).']('.$base.'/governorates/'.$id.'): '
                    .'صفحة المحافظة مع مواقيت الصلاة ('.$base.'/muslim/prayer/'.$id.')، إمساكية رمضان ('.$base.'/muslim/ramadan/'.$id.')، والأماكن في مشوار ('.$base.'/mishwar/'.$id.').';
            }
        }

        $ministries = Facts::ministries()['ministries'] ?? [];
        if ($ministries !== []) {
            $lines[] = '';
            $lines[] = '## الوزارات والهيئات السيادية';
            $lines[] = '';

            foreach ($ministries as $ministry) {
                $slug = trim((string) ($ministry['slug'] ?? ''));
                $name = trim((string) ($ministry['name_ar'] ?? $slug));
                if ($slug === '' || $name === '') {
                    continue;
                }
                $status = ($ministry['status'] ?? 'current') === 'current' ? 'حالية' : 'سابقة';
                $lines[] = '- ['.self::inline($name).']('.$base.'/ministries/'.$slug.'): ملف الوزارة/الهيئة ('.$status.').';
            }
        }

        return implode("\n", $lines)."\n";
    }

    /** Keeps a name or note on one line and out of Markdown link syntax. */
    private static function inline(string $text): string
    {
        return str_replace(['[', ']'], ['(', ')'], trim((string) preg_replace('/\s+/u', ' ', $text)));
    }
}
