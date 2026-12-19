<?php

namespace App\Support\Seo;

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
            '/promises', '/govtcvs', '/ministries', '/syofficial', '/phonebook', '/govapps', '/sites',
            '/house', '/justice', '/crossings', '/atlas', '/governorates', '/wild', '/ghars', '/ghars/advisor', '/ghars/campaigns', '/ghars/vegetation', '/abroad', '/jobs',
        ],
        'خدمات يومية' => [
            '/recipes', '/transit', '/mishwar', '/currency', '/roznama', '/muslim/prayer', '/muslim/ramadan',
            '/aman', '/aman/reels', '/aman/simulator', '/aman/fakenews', '/aman/checklist',
        ],
        'رأي ومشاركة' => [
            '/tierlist', '/tierlist/leaderboard', '/polls', '/compass',
            '/compass/stats', '/priorities',
        ],
        'عن المنصة' => ['/about', '/privacy', '/terms'],
        'Optional' => [
            '/syid', '/syid/logo', '/syid/flag', '/syrian-contributors', '/muslim/quran', '/muslim/radio',
            '/board', '/games',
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
                .'ولكل وعد في عداد الوعود صفحة على '.$base.'/promises/{number}، '
                .'ولكل تطبيق حكومي دليل رسمي على '.$base.'/govapps/{id}، '
                .'ولكل منفذ حدودي صفحة على '.$base.'/crossings/{slug}، '
                .'ولكل بلد إقامة في دليل السوريين في الخارج صفحة على '.$base.'/abroad/{country}، '
                .'ولكل نوع في دليل الحياة البرية صفحة على '.$base.'/wild/{slug}، '
                .'ولكل نبات في دليل غرس للزراعة المنزلية صفحة على '.$base.'/ghars/{slug}، '
                .'ولكل عضو في مجلس الشعب صفحة على '.$base.'/house/members/{member_number}، '
                .'ولكل محافظة سورية صفحة شاملة على '.$base.'/governorates/{id}، '
                .'ولأرقام أطلس سوريا (السكان والنزوح والهطول والتقسيمات الإدارية لكل محافظة ومنطقة، مع مصادرها) واجهة JSON على '.$base.'/api/v1/atlas، '
                .'ولفرص العمل المفتوحة في سوريا (الوزارات والهيئات والمنظمات، مع آخر موعد للتقديم والمحافظة ورابط الإعلان الرسمي) واجهة JSON على '.$base.'/api/v1/jobs، '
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

    /** Keeps a name or note on one line and out of Markdown link syntax. */
    private static function inline(string $text): string
    {
        return str_replace(['[', ']'], ['(', ')'], trim((string) preg_replace('/\s+/u', ' ', $text)));
    }
}
