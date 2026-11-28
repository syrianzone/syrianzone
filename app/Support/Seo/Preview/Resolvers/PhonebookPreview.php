<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * Enriches `/phonebook` with verified national emergency `ContactPoint` entries
 * and `FAQPage` structured data, while deriving all page tags from `seo.json`.
 */
final class PhonebookPreview implements PreviewResolver
{
    /**
     * Verified official Syrian national 3-digit emergency and service shortcodes.
     *
     * @var list<array{number: string, name_ar: string, contact_type: string}>
     */
    private const NATIONAL_SHORTCODES = [
        [
            'number' => '110',
            'name_ar' => 'الإسعاف السريع والطوارئ الصحية',
            'contact_type' => 'emergency',
        ],
        [
            'number' => '112',
            'name_ar' => 'شرطة النجدة',
            'contact_type' => 'emergency',
        ],
        [
            'number' => '113',
            'name_ar' => 'الإطفاء والدفاع المدني',
            'contact_type' => 'emergency',
        ],
        [
            'number' => '115',
            'name_ar' => 'شرطة المرور وحوادث السير',
            'contact_type' => 'emergency',
        ],
        [
            'number' => '130',
            'name_ar' => 'عمليات الأمن الداخلي للبلاغات الأمنية',
            'contact_type' => 'emergency',
        ],
        [
            'number' => '133',
            'name_ar' => 'الهلال الأحمر العربي السوري',
            'contact_type' => 'emergency',
        ],
        [
            'number' => '188',
            'name_ar' => 'الإبلاغ عن حرائق الغابات والأحراج (مجاني)',
            'contact_type' => 'emergency',
        ],
        [
            'number' => '119',
            'name_ar' => 'شكاوى التموين وحماية المستهلك (مجاني)',
            'contact_type' => 'customer service',
        ],
    ];

    public function resolve(Request $request, string $path): ?Preview
    {
        if ($path !== '/phonebook') {
            return null;
        }

        $fixed = SeoMeta::fixedPage('/phonebook');
        if ($fixed === null) {
            return null;
        }

        $base = rtrim((string) config('seo.base_url'), '/');
        $canonicalUrl = $base.'/phonebook';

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
            extraGraph: [
                $this->emergencyContactsEntity($canonicalUrl),
                $this->faqEntity($canonicalUrl),
            ],
            breadcrumbLabel: $fixed->breadcrumbLabel,
            parents: $fixed->parents,
        );
    }

    /**
     * Build a Schema.org `GovernmentOrganization` node carrying the verified
     * Syrian national 3-digit emergency and service `ContactPoint` entries.
     *
     * @return array<string, mixed>
     */
    private function emergencyContactsEntity(string $canonicalUrl): array
    {
        $contactPoints = array_map(
            static fn (array $item): array => [
                '@type' => 'ContactPoint',
                'contactType' => $item['contact_type'],
                'name' => $item['name_ar'],
                'telephone' => $item['number'],
                'areaServed' => 'SY',
                'availableLanguage' => ['ar'],
            ],
            self::NATIONAL_SHORTCODES,
        );

        return [
            '@type' => 'GovernmentOrganization',
            '@id' => $canonicalUrl.'#emergency-contacts',
            'name' => 'أرقام الطوارئ والشكاوى الموحّدة في سوريا',
            'url' => $canonicalUrl,
            'areaServed' => [
                '@type' => 'Country',
                'name' => 'الجمهورية العربية السورية',
                'alternateName' => 'Syria',
            ],
            'contactPoint' => $contactPoints,
        ];
    }

    /**
     * Build a Schema.org `FAQPage` node answering top emergency shortcode queries.
     *
     * @return array<string, mixed>
     */
    private function faqEntity(string $canonicalUrl): array
    {
        $items = [
            [
                'q' => 'ما هو رقم الشرطة في سوريا؟',
                'a' => 'رقم شرطة النجدة في سوريا هو 112، ورقم شرطة المرور وحوادث السير هو 115، ورقم عمليات الأمن الداخلي للبلاغات الأمنية هو 130. تعمل هذه الأرقام على مدار الساعة في جميع المحافظات السورية.',
            ],
            [
                'q' => 'ما هو رقم الإسعاف والطوارئ في سوريا؟',
                'a' => 'رقم الإسعاف السريع والطوارئ الصحية في سوريا هو 110، ورقم الهلال الأحمر العربي السوري هو 133. كما يمكن التواصل مع شرطة النجدة على الرقم 112 والإطفاء والدفاع المدني على الرقم 113.',
            ],
            [
                'q' => 'ما هو رقم الدفاع المدني والإطفاء في سوريا؟',
                'a' => 'رقم الإطفاء والدفاع المدني الموحّد في سوريا هو 113 على مدار الساعة للحرائق وحالات الإنقاذ والطوارئ، وللإبلاغ عن حرائق الغابات والأحراج يُخصَّص الرقم المجاني 188.',
            ],
            [
                'q' => 'ما هو رقم شكاوى التموين وحماية المستهلك وحرائق الغابات؟',
                'a' => 'الرقم المجاني الموحّد لشكاوى التموين وحماية المستهلك في سوريا هو 119، والرقم المجاني للإبلاغ عن حرائق الغابات والأحراج هو 188، إضافة إلى أرقام الجهات الخدمية وخطوط الواتساب الرسمية في المحافظات داخل الدليل.',
            ],
        ];

        $questions = array_map(
            static fn (array $item): array => [
                '@type' => 'Question',
                'name' => $item['q'],
                'acceptedAnswer' => [
                    '@type' => 'Answer',
                    'text' => $item['a'],
                ],
            ],
            $items,
        );

        return [
            '@type' => 'FAQPage',
            '@id' => $canonicalUrl.'#faq',
            'mainEntity' => $questions,
        ];
    }
}
