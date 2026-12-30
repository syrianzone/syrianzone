<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Models\EmergencyAlert;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use Illuminate\Http\Request;

/** /alerts/{slug}: one official CAP 1.2 emergency alert. */
final class EmergencyAlertPreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    private const SEVERITY_META = [
        EmergencyAlert::SEVERITY_EXTREME => ['بالغ الخطورة', 'late', 'ShieldAlert'],
        EmergencyAlert::SEVERITY_SEVERE => ['شديد الخطورة', 'late', 'AlertTriangle'],
        EmergencyAlert::SEVERITY_MODERATE => ['خطر متوسط', 'warning', 'AlertTriangle'],
        EmergencyAlert::SEVERITY_MINOR => ['تنبيه طفيف', 'progress', 'Info'],
        EmergencyAlert::SEVERITY_UNKNOWN => ['تنبيه رسمي', 'pending', 'Bell'],
    ];

    private const LIFECYCLE_LABELS = [
        EmergencyAlert::LIFECYCLE_ACTIVE => 'سارٍ الآن',
        EmergencyAlert::LIFECYCLE_UPCOMING => 'قادم',
        EmergencyAlert::LIFECYCLE_EXPIRED => 'منتهٍ',
        EmergencyAlert::LIFECYCLE_CANCELLED => 'ملغى',
        EmergencyAlert::LIFECYCLE_SUPERSEDED => 'محدّث',
    ];

    private const CATEGORY_LABELS = [
        'Geo' => 'جيولوجي',
        'Met' => 'تحذير جوي',
        'Safety' => 'سلامة عامة',
        'Security' => 'أمني',
        'Rescue' => 'إنقاذ',
        'Fire' => 'حرائق',
        'Health' => 'صحي',
        'Env' => 'بيئي',
        'Transport' => 'نقل وطرق',
        'Infra' => 'بنى تحتية ومياه',
        'CBRNE' => 'مخلفات حرب ومواد خطرة',
        'Other' => 'تحذير رسمي',
    ];

    public static function cardType(): string
    {
        return 'alert';
    }

    public static function fallbackCard(): string
    {
        return 'alerts';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        if (! preg_match('#^/alerts/([a-z0-9-]+)$#', $path, $m)) {
            return null;
        }

        $alert = $this->find($m[1]);
        if ($alert === null) {
            return null;
        }

        $summaryParts = array_filter([
            $alert->area_summary ? 'المنطقة: '.$alert->area_summary : null,
            $alert->description ?: $alert->instruction,
        ]);

        return new Preview(
            title: $alert->headline.' | الإنذار المبكر',
            shareTitle: $alert->headline,
            description: Arabic::excerpt(implode(' — ', $summaryParts) ?: $alert->headline),
            canonicalPath: '/alerts/'.$alert->slug,
            image: $this->describe($alert)->url(),
            type: 'article',
            schema: 'Article',
            parent: ['/alerts', 'الإنذار المبكر'],
            published: $alert->sent_at,
            modified: $alert->updated_at,
        );
    }

    public function card(string $key): ?RecordCard
    {
        if (! preg_match('/^[a-z0-9-]+$/', $key)) {
            return null;
        }

        $alert = $this->find($key);

        return $alert === null ? null : $this->describe($alert);
    }

    private function find(string $slug): ?EmergencyAlert
    {
        return EmergencyAlert::publicActual()
            ->where('slug', $slug)
            ->first();
    }

    private function describe(EmergencyAlert $alert): RecordCard
    {
        $now = now();
        $lifecycle = $alert->lifecycleStatus($now);
        [$sevLabel, $sevTone, $sevGlyph] = self::SEVERITY_META[$alert->severityAt($now, $lifecycle)]
            ?? self::SEVERITY_META[EmergencyAlert::SEVERITY_UNKNOWN];

        $lifecycleLabel = self::LIFECYCLE_LABELS[$lifecycle] ?? 'تحذير';
        $categoryLabel = self::CATEGORY_LABELS[$alert->category] ?? 'تحذير رسمي';

        $pills = [
            ['label' => $sevLabel, 'tone' => $sevTone, 'glyph' => $sevGlyph],
            ['label' => $lifecycleLabel],
            ['label' => $categoryLabel],
        ];

        $model = [
            'kind' => 'split',
            'url' => $this->address('/alerts/'.$alert->slug),
            'kicker' => ['icon' => 'alerts', 'label' => 'الإنذار المبكر'],
            'pills' => $pills,
            'title' => $alert->headline,
            'meta' => [
                'glyph' => 'Calendar',
                'label' => 'تاريخ الإصدار',
                'value' => Arabic::date($alert->sent_at->copy()->timezone('Asia/Damascus')),
            ],
        ];

        $govs = is_array($alert->governorates) ? array_values($alert->governorates) : [];
        if ($alert->centroid_lat !== null && $alert->centroid_lng !== null) {
            $art = [
                'type' => 'map',
                'point' => [(float) $alert->centroid_lat, (float) $alert->centroid_lng],
            ];
            if (count($govs) === 1) {
                $art['highlight'] = $govs[0];
            }
            $model['art'] = $art;
        } elseif (count($govs) === 1) {
            $model['art'] = ['type' => 'map', 'highlight' => $govs[0]];
        } else {
            $model['art'] = ['type' => 'icon', 'icon' => 'alerts'];
        }

        return new RecordCard(self::cardType(), $alert->slug, $model);
    }
}
