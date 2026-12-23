<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Models\GovWebSite;
use App\Support\Seo\Og\StaticCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use Illuminate\Http\Request;

/**
 * `/gov-web/{slug}`: compliance report and uptime snapshot for one Syrian government website.
 */
final class GovWebSitePreview implements PreviewResolver
{
    private const HEALTH_LABELS = [
        'up' => 'يعمل',
        'degraded' => 'بمشاكل',
        'geo_blocked' => 'محجوب خارجياً',
        'soft_404' => 'صفحة خطأ أو فارغة',
        'down' => 'متوقف',
        'unchecked' => 'بانتظار الفحص',
    ];

    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/gov-web/([a-z0-9-]+)$#', $path, $m)) {
            return null;
        }

        $site = GovWebSite::query()
            ->where('slug', $m[1])
            ->where('is_active', true)
            ->first();

        if ($site === null) {
            return null;
        }

        $nameAr = trim((string) $site->name_ar);
        $ratingTitle = str_starts_with($nameAr, 'موقع ') ? 'تقييم '.$nameAr : 'تقييم موقع '.$nameAr;
        $host = trim((string) $site->canonical_host);
        $health = self::HEALTH_LABELS[(string) $site->latest_health_status] ?? 'بانتظار الفحص';
        $scoreText = match (true) {
            $site->latest_score !== null => 'درجة الامتثال '.$site->latest_score.'/100',
            $site->latest_checked_at !== null => 'غير مقيّم',
            default => 'بانتظار الفحص الدوري',
        };
        $canonicalPath = '/gov-web/'.$site->slug;
        $base = rtrim((string) config('seo.base_url'), '/');

        $title = $ratingTitle.' ('.$host.') — مرصد المواقع الحكومية';
        $description = $ratingTitle.' ('.$host.'): الحالة '.$health.'، '.$scoreText.' وفق دليل الإجراءات الاسترشادية للهيئة الوطنية لخدمات تقانة المعلومات (NAITS).';

        $mainEntity = array_filter([
            '@type' => 'WebSite',
            '@id' => $base.$canonicalPath.'#website',
            'name' => $nameAr,
            'alternateName' => $site->name_en ?: null,
            'url' => $site->url,
            'description' => $description,
        ], static fn (mixed $v): bool => $v !== null && $v !== '');

        return new Preview(
            title: $title,
            shareTitle: $ratingTitle,
            description: $description,
            canonicalPath: $canonicalPath,
            image: StaticCards::url('gov-web'),
            type: 'article',
            schema: 'WebPage',
            parent: ['/gov-web', 'مرصد المواقع الحكومية'],
            modified: $site->latest_checked_at ?? $site->updated_at,
            mainEntity: $mainEntity,
            breadcrumbLabel: $ratingTitle,
        );
    }
}
