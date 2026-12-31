<?php

namespace App\Services\Governorates;

use App\Http\Controllers\PrayerController;
use App\Models\City;
use App\Models\Crossing;
use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\GovWebSite;
use App\Models\PhonebookEntry;
use App\Models\Place;
use App\Services\Atlas\AtlasData;
use App\Services\Ghars\GharsData;
use App\Services\Places\PlaceGovernorates;
use App\Services\Places\PlaceUrls;
use App\Services\Universities\UniversityDirectory;
use App\Services\Wildlife\WildlifeData;
use App\Support\ArabicSearch;
use App\Support\Facts;
use App\Support\Seo\Preview\Arabic;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

/**
 * Assembles server-rendered data for `/governorates` and `/governorates/{id}`
 * purely from existing site data sources (never duplicating them) plus the
 * sourced governor fallback in `resources/data/governorates/governors.json`.
 */
final class GovernorateDataService
{
    /**
     * Administrative centre city (مركز المحافظة) for each of the 14 governorates.
     *
     * @var array<string, string>
     */
    private const CENTRES_AR = [
        'damascus' => 'دمشق',
        'rural-damascus' => 'دوما',
        'aleppo' => 'حلب',
        'homs' => 'حمص',
        'hama' => 'حماة',
        'latakia' => 'اللاذقية',
        'tartus' => 'طرطوس',
        'idlib' => 'إدلب',
        'deir-ez-zor' => 'دير الزور',
        'raqqa' => 'الرقة',
        'hasakah' => 'الحسكة',
        'daraa' => 'درعا',
        'sweida' => 'السويداء',
        'quneitra' => 'القنيطرة',
    ];

    /**
     * Governorate landmark icon filenames under `public/syid-assets/icons/governorates/{with-frame,no-frame}/`,
     * matching `/syid` (`SyidClient.tsx`).
     *
     * @var array<string, array{file: string, landmark_ar: string}>
     */
    private const ICON_ARTWORK = [
        'damascus' => ['file' => 'damascus-sword.svg', 'landmark_ar' => 'السيف الدمشقي'],
        'rural-damascus' => ['file' => 'rif-dimashq-ghouta.svg', 'landmark_ar' => 'غوطة ريف دمشق'],
        'aleppo' => ['file' => 'aleppo-citadel.svg', 'landmark_ar' => 'قلعة حلب'],
        'homs' => ['file' => 'homs-clock.svg', 'landmark_ar' => 'ساعة حمص'],
        'hama' => ['file' => 'hama-norias.svg', 'landmark_ar' => 'نواعير حماة'],
        'latakia' => ['file' => 'latakia-triumph-arch.svg', 'landmark_ar' => 'قوس النصر'],
        'tartus' => ['file' => 'tartous-arwad.svg', 'landmark_ar' => 'جزيرة أرواد'],
        'idlib' => ['file' => 'idlib-ruweiha.svg', 'landmark_ar' => 'رويحة إدلب'],
        'deir-ez-zor' => ['file' => 'deir-ez-zor-bridge.svg', 'landmark_ar' => 'الجسر المعلق'],
        'raqqa' => ['file' => 'raqqa-baghdad-gate.svg', 'landmark_ar' => 'بوابة بغداد'],
        'hasakah' => ['file' => 'hasakah-ain-diwar.svg', 'landmark_ar' => 'جسر عين ديوار'],
        'daraa' => ['file' => 'daraa-omari-mosque.svg', 'landmark_ar' => 'المسجد العمري'],
        'sweida' => ['file' => 'sweida-qanawat.svg', 'landmark_ar' => 'قنوات السويداء'],
        'quneitra' => ['file' => 'quneitra-beit-saida.svg', 'landmark_ar' => 'بيت صيدا'],
    ];

    /**
     * Designer attribution for the governorate icons (matching `/syid`).
     *
     * @var array{name_ar: string, x_url: string, instagram_url: string}
     */
    public const ICON_CREDIT = [
        'name_ar' => 'ولاء',
        'x_url' => 'https://x.com/walaa_akdesign',
        'instagram_url' => 'https://www.instagram.com/walaa_akdesign/',
    ];

    public const PLACES_CACHE_KEY = 'governorates:places-by-governorate:v1';

    /**
     * Verified official Syrian national 3-digit emergency shortcodes, used as a
     * fallback when the phonebook table has no active national emergency rows.
     *
     * @var list<array{id: string, name_ar: string, category_ar: string, number: string, is_whatsapp: bool, source_url: ?string}>
     */
    private const DEFAULT_NATIONAL_EMERGENCY = [
        [
            'id' => 'national-ambulance-110',
            'name_ar' => 'الإسعاف السريع والطوارئ الصحية',
            'category_ar' => 'أرقام الطوارئ والشكاوى الموحّدة',
            'number' => '110',
            'is_whatsapp' => false,
            'source_url' => 'https://t.me/SyrMOfH/15042',
        ],
        [
            'id' => 'national-police-112',
            'name_ar' => 'شرطة النجدة',
            'category_ar' => 'أرقام الطوارئ والشكاوى الموحّدة',
            'number' => '112',
            'is_whatsapp' => false,
            'source_url' => 'https://t.me/DamascusGov1/13843',
        ],
        [
            'id' => 'national-fire-113',
            'name_ar' => 'الإطفاء والدفاع المدني',
            'category_ar' => 'أرقام الطوارئ والشكاوى الموحّدة',
            'number' => '113',
            'is_whatsapp' => false,
            'source_url' => 'https://t.me/DamascusGov1/13843',
        ],
        [
            'id' => 'national-traffic-115',
            'name_ar' => 'شرطة المرور وحوادث السير',
            'category_ar' => 'أرقام الطوارئ والشكاوى الموحّدة',
            'number' => '115',
            'is_whatsapp' => false,
            'source_url' => 'https://t.me/DamascusGov1/13843',
        ],
        [
            'id' => 'national-security-130',
            'name_ar' => 'عمليات الأمن الداخلي للبلاغات الأمنية',
            'category_ar' => 'أرقام الطوارئ والشكاوى الموحّدة',
            'number' => '130',
            'is_whatsapp' => false,
            'source_url' => 'https://t.me/TartusGov1/24702',
        ],
        [
            'id' => 'national-red-crescent-133',
            'name_ar' => 'الهلال الأحمر العربي السوري',
            'category_ar' => 'أرقام الطوارئ والشكاوى الموحّدة',
            'number' => '133',
            'is_whatsapp' => false,
            'source_url' => 'https://t.me/HomsGov1/5459',
        ],
        [
            'id' => 'national-wildfire-188',
            'name_ar' => 'الإبلاغ عن حرائق الغابات والأحراج (مجاني)',
            'category_ar' => 'أرقام الطوارئ والشكاوى الموحّدة',
            'number' => '188',
            'is_whatsapp' => false,
            'source_url' => 'https://t.me/SyrMOfA/4966',
        ],
        [
            'id' => 'national-consumer-119',
            'name_ar' => 'شكاوى التموين وحماية المستهلك (مجاني)',
            'category_ar' => 'أرقام الطوارئ والشكاوى الموحّدة',
            'number' => '119',
            'is_whatsapp' => false,
            'source_url' => 'https://t.me/SyMOEAI/7362',
        ],
    ];

    /**
     * Major district cities and towns per governorate for matching localized
     * phonebook entries (e.g. security operations or civil defense branches)
     * without blurring دمشق and ريف دمشق.
     *
     * @var array<string, list<string>>
     */
    private const GOVERNORATE_DISTRICTS = [
        'damascus' => [],
        'rural-damascus' => [
            'دوما', 'جرمانا', 'داريا', 'التل', 'قطنا', 'النبك', 'يبرود', 'الزبداني', 'قدسيا',
            'حرستا', 'عربين', 'سقبا', 'صحنايا', 'الكسوة', 'معضمية الشام',
            'douma', 'jaramana', 'darayya', 'qatana', 'nabk', 'yabroud', 'zabadani', 'qudsaya',
        ],
        'aleppo' => [
            'منبج', 'عفرين', 'أعزاز', 'اعزاز', 'الباب', 'جرابلس', 'عين العرب', 'السفيرة', 'الأتارب',
            'manbij', 'afrin', 'azaz', 'al bab', 'jarablus', 'kobani',
        ],
        'homs' => [
            'تدمر', 'القصير', 'تلكلخ', 'الرستن', 'تلبيسة', 'المخرم',
            'palmyra', 'tadmur', 'qusayr', 'talkalakh', 'rastan',
        ],
        'hama' => [
            'سلمية', 'السلمية', 'مصياف', 'محردة', 'السقيلبية',
            'salamiyah', 'masyaf', 'mhardeh', 'suqaylabiyah',
        ],
        'latakia' => [
            'جبلة', 'القرداحة', 'الحفة',
            'jableh', 'qardaha', 'haffa',
        ],
        'tartus' => [
            'بانياس', 'صافيتا', 'الدريكيش', 'الشيخ بدر',
            'baniyas', 'safita', 'dreikish',
        ],
        'idlib' => [
            'معرة النعمان', 'جسر الشغور', 'أريحا', 'حارم', 'سرمدا', 'سراقب', 'خان شيخون', 'الدانا',
            'maarat al numan', 'jisr al shughur', 'ariha', 'harem', 'sarmada',
        ],
        'deir-ez-zor' => [
            'الميادين', 'البوكمال', 'بوكمال',
            'mayadin', 'albukamal', 'abu kamal',
        ],
        'raqqa' => [
            'الطبقة', 'تل أبيض',
            'tabqa', 'tal abyad',
        ],
        'hasakah' => [
            'القامشلي', 'رأس العين', 'المالكية', 'عامودا', 'الشدادي',
            'qamishli', 'ras al ain', 'malikiyah', 'amuda',
        ],
        'daraa' => [
            'نوى', 'إزرع', 'الصنمين', 'بصرى', 'بصرى الشام', 'جاسم', 'طفس',
            'nawa', 'izra', 'sanamayn', 'bosra',
        ],
        'sweida' => [
            'شهبا', 'صلخد', 'القريا',
            'shahba', 'salkhad',
        ],
        'quneitra' => [
            'خان أرنبة', 'مدينة السلام', 'الجولان',
            'khan arnabah', 'golan',
        ],
    ];

    /**
     * Multi-governorate regional descriptors used in official directories.
     * Matched to every member governorate when no subset of members is named explicitly.
     *
     * @var list<array{terms: list<string>, governorates: list<string>}>
     */
    private const REGIONAL_GROUPS = [
        [
            'terms' => ['المنطقة الجنوبية', 'جنوب سوريا'],
            'governorates' => ['daraa', 'quneitra', 'sweida'],
        ],
        [
            'terms' => ['الساحل', 'المنطقة الساحلية', 'الساحل السوري'],
            'governorates' => ['latakia', 'tartus'],
        ],
    ];

    public function __construct(
        private readonly GovernorateGeometry $geometry,
        private readonly PlaceGovernorates $placeGovernorates,
        private readonly WildlifeData $wildlife,
        private readonly AtlasData $atlas,
        private readonly GharsData $ghars,
        private readonly UniversityDirectory $universities,
    ) {}

    /**
     * Relative public path of a governorate's framed icon SVG, if the file exists.
     */
    public static function iconPath(string $governorateId, bool $framed = true): ?string
    {
        $art = self::ICON_ARTWORK[$governorateId] ?? null;
        if ($art === null) {
            return null;
        }

        $folder = $framed ? 'with-frame' : 'no-frame';
        $relative = "/syid-assets/icons/governorates/{$folder}/{$art['file']}";

        return is_file(public_path(ltrim($relative, '/'))) ? $relative : null;
    }

    /**
     * All 14 governorate icon entries for the image sitemap.
     *
     * @return array<string, string> governorate id => site-relative SVG path
     */
    public static function allIconPaths(): array
    {
        $paths = [];
        foreach (Facts::governorates() as $gov) {
            $id = (string) $gov['id'];
            $path = self::iconPath($id, true);
            if ($path !== null) {
                $paths[$id] = $path;
            }
        }

        return $paths;
    }

    public static function centreAr(string $governorateId): string
    {
        return self::CENTRES_AR[$governorateId] ?? (string) (Facts::governorate($governorateId)['name_ar'] ?? '');
    }

    /**
     * Payload for the `/governorates` hub page.
     *
     * @return array{
     *     governorates: list<array<string, mixed>>,
     *     populationMeta: ?array{year: ?string, as_of: ?string, period_ar: ?string, source_ar: ?string, source_url: ?string, note: ?string, total: int},
     *     svgMap: array<string, mixed>,
     *     iconCredit: array{name_ar: string, x_url: string, instagram_url: string}
     * }
     */
    public function forHub(): array
    {
        $populations = $this->populationsFromAtlas();
        $ordered = Facts::governorates();
        usort($ordered, fn (array $a, array $b) => ((int) $a['sort_order']) <=> ((int) $b['sort_order']));

        $items = [];

        foreach ($ordered as $gov) {
            $id = (string) $gov['id'];
            $pop = $populations[$id] ?? null;

            $items[] = [
                'id' => $id,
                'name_ar' => (string) $gov['name_ar'],
                'name_en' => (string) $gov['name_en'],
                'pcode' => (string) $gov['pcode'],
                'national_id_prefix' => (string) ($gov['national_id_prefix'] ?? preg_replace('/^SY/i', '', (string) $gov['pcode'])),
                'centre_ar' => self::centreAr($id),
                'area_sqkm' => $this->geometry->areaSqKm($id),
                'icon_path' => self::iconPath($id, true),
                'landmark_ar' => self::ICON_ARTWORK[$id]['landmark_ar'] ?? null,
                'population' => $pop,
            ];
        }

        return [
            'governorates' => $items,
            'populationMeta' => $this->populationSummary($populations, array_map(fn (array $gov) => (string) $gov['id'], $ordered)),
            'svgMap' => $this->geometry->svgMap(),
            'iconCredit' => self::ICON_CREDIT,
        ];
    }

    /**
     * The national population total, with the dataset's period and citation;
     * null when no governorate has a figure. Every governorate's figure comes
     * from the same release (the current DTM round), so the first one's
     * citation is the total's.
     *
     * Its own method with a complete shape so the API docs take the types from
     * here.
     *
     * @param  array<string, array{value: int, year: ?string, as_of: ?string, period_ar: ?string, source_ar: ?string, source_url: ?string, note: ?string}>  $populations
     * @param  list<string>  $orderedIds
     * @return ?array{year: ?string, as_of: ?string, period_ar: ?string, source_ar: ?string, source_url: ?string, note: ?string, total: int}
     */
    private function populationSummary(array $populations, array $orderedIds): ?array
    {
        $total = 0;
        $first = null;

        foreach ($orderedIds as $id) {
            $pop = $populations[$id] ?? null;
            if ($pop === null) {
                continue;
            }

            $total += $pop['value'];
            $first ??= $pop;
        }

        if ($first === null || $total <= 0) {
            return null;
        }

        return [
            'year' => $first['year'],
            'as_of' => $first['as_of'],
            'period_ar' => $first['period_ar'],
            'source_ar' => $first['source_ar'],
            'source_url' => $first['source_url'],
            'note' => $first['note'],
            'total' => $total,
        ];
    }

    /**
     * Payload for a single `/governorates/{id}` page, or null if unknown.
     *
     * @return array<string, mixed>|null
     */
    public function forGovernorate(string $id): ?array
    {
        $gov = Facts::governorate($id);
        if ($gov === null) {
            return null;
        }

        $canonicalId = (string) $gov['id'];
        $populations = $this->populationsFromAtlas();
        $officials = $this->officialsFor($canonicalId, (string) $gov['name_ar']);

        $otherGovernorates = [];
        $ordered = Facts::governorates();
        usort($ordered, fn (array $a, array $b) => ((int) $a['sort_order']) <=> ((int) $b['sort_order']));
        foreach ($ordered as $other) {
            if ((string) $other['id'] === $canonicalId) {
                continue;
            }
            $otherGovernorates[] = [
                'id' => (string) $other['id'],
                'name_ar' => (string) $other['name_ar'],
                'centre_ar' => self::centreAr((string) $other['id']),
                'icon_path' => self::iconPath((string) $other['id'], true),
            ];
        }

        $phonebookEntries = $this->activePhonebookEntries();

        return [
            'governorate' => [
                'id' => $canonicalId,
                'name_ar' => (string) $gov['name_ar'],
                'name_en' => (string) $gov['name_en'],
                'pcode' => (string) $gov['pcode'],
                'national_id_prefix' => (string) ($gov['national_id_prefix'] ?? preg_replace('/^SY/i', '', (string) $gov['pcode'])),
                'lat' => (float) $gov['lat'],
                'lng' => (float) $gov['lng'],
                'centre_ar' => self::centreAr($canonicalId),
                'area_sqkm' => $this->geometry->areaSqKm($canonicalId),
                'icon_path' => self::iconPath($canonicalId, true),
                'landmark_ar' => self::ICON_ARTWORK[$canonicalId]['landmark_ar'] ?? null,
            ],
            'population' => $populations[$canonicalId] ?? null,
            'officials' => $officials,
            'prayer' => $this->prayerFor($canonicalId),
            'transit' => $this->transitFor($canonicalId),
            'crossings' => $this->crossingsFor($canonicalId),
            'places' => $this->placesFor($canonicalId),
            'wildlife' => $this->wildlife->forGovernorate($canonicalId),
            'ghars' => $this->ghars->forGovernorate($canonicalId),
            'universities' => $this->universities->forGovernorate($canonicalId),
            'nationalEmergency' => $this->nationalEmergencyFor($phonebookEntries),
            'phonebook' => $this->phonebookFor($canonicalId, (string) $gov['name_ar'], $phonebookEntries),
            'govWeb' => $this->govWebFor($canonicalId),
            'otherGovernorates' => $otherGovernorates,
            'iconCredit' => self::ICON_CREDIT,
        ];
    }

    /**
     * The page's national and local phone numbers, only for the entries `$keep` accepts,
     * or null if the governorate is unknown. Unlike the page it has no fallback for a
     * failed read: a list saved to a phone must not lack the local numbers unnoticed.
     *
     * @param  callable(string $categoryId, string $nameAr): bool  $keep
     * @return array{name_ar: string, national: list<array<string, mixed>>, local: list<array<string, mixed>>}|null
     *
     * @throws QueryException when the phonebook cannot be read
     */
    public function phoneNumbersFor(string $id, callable $keep): ?array
    {
        $gov = Facts::governorate($id);
        if ($gov === null) {
            return null;
        }

        $nameAr = (string) $gov['name_ar'];
        $entries = $this->readActivePhonebookEntries()
            ->filter(fn (PhonebookEntry $entry) => $keep((string) $entry->category_id, (string) $entry->name_ar));

        return [
            'name_ar' => $nameAr,
            'national' => $this->nationalEmergencyFor($entries),
            'local' => $this->phonebookFor((string) $gov['id'], $nameAr, $entries),
        ];
    }

    /**
     * Resolve the governorate's official website compliance summary from `/gov-web`, if tracked.
     *
     * @return array{slug: string, url: string, score: int|null, health_status: string, gov_web_url: string}|null
     */
    private function govWebFor(string $canonicalId): ?array
    {
        $entityIds = match ($canonicalId) {
            'latakia' => ['gov-lattakia', 'gov-latakia'],
            'tartus' => ['gov-tartus', 'gov-tartous'],
            'rural-damascus' => ['gov-rural-damascus', 'gov-rif-dimashq', 'gov-damascus-countryside'],
            'daraa' => ['gov-daraa', 'gov-dar-a'],
            'deir-ez-zor' => ['gov-deir-ez-zor', 'gov-deir-ezzor'],
            'hasakah' => ['gov-hasakah', 'gov-al-hasakah'],
            'sweida' => ['gov-sweida', 'gov-suwayda', 'gov-as-suwayda'],
            'raqqa' => ['gov-raqqa', 'gov-ar-raqqa'],
            default => ['gov-'.$canonicalId],
        };

        try {
            $site = GovWebSite::query()
                ->where('is_active', true)
                ->where('category', 'governorate')
                ->whereHas('officialEntity', fn ($q) => $q->where('governorate_id', $canonicalId))
                ->first();

            if (! $site instanceof GovWebSite) {
                $site = GovWebSite::query()
                    ->where('is_active', true)
                    ->where('category', 'governorate')
                    ->whereIn('official_entity_id', $entityIds)
                    ->whereDoesntHave('officialEntity', fn ($q) => $q->whereNotNull('governorate_id'))
                    ->first();
            }
        } catch (\Throwable) {
            return null;
        }

        if (! $site instanceof GovWebSite) {
            return null;
        }

        return [
            'slug' => (string) $site->slug,
            'url' => (string) $site->url,
            'score' => $site->latest_score !== null ? (int) $site->latest_score : null,
            'health_status' => (string) $site->latest_health_status,
            'gov_web_url' => '/gov-web/'.$site->slug,
        ];
    }

    /**
     * Resolve the current governor summary for SEO JSON-LD (`Person` node).
     * Returns null unless the governor is well-sourced (published `GovtOfficial` or sourced `governors.json`).
     *
     * @return array{name_ar: string, title_ar: string, slug: ?string, portrait_url: ?string, source_url: ?string}|null
     */
    public function governorForSeo(string $id): ?array
    {
        $gov = Facts::governorate($id);
        if ($gov === null) {
            return null;
        }

        $officials = $this->officialsFor((string) $gov['id'], (string) $gov['name_ar']);
        $governor = $officials['governor'] ?? null;
        if ($governor === null) {
            return null;
        }

        if (empty($governor['slug']) && empty($governor['source_url'])) {
            return null;
        }

        return [
            'name_ar' => $governor['name_ar'],
            'title_ar' => $governor['title_ar'],
            'slug' => $governor['slug'],
            'portrait_url' => $governor['portrait_url'],
            'source_url' => $governor['source_url'],
        ];
    }

    /**
     * Lightweight verified context for SEO metadata, ContactPoint, and FAQPage JSON-LD
     * without triggering external prayer HTTP lookups or polygon scans.
     *
     * @return array{
     *     governor: ?array{name_ar: string, title_ar: string, slug: ?string, portrait_url: ?string, source_url: ?string},
     *     population: ?array{value: int, year: ?string, as_of: ?string, period_ar: ?string, source_ar: ?string, source_url: ?string, note: ?string},
     *     area_sqkm: ?int,
     *     national_emergency: list<array{id: string, name_ar: string, category_ar: string, number: string, is_whatsapp: bool, source_url: ?string}>,
     *     phonebook: list<array{id: string, name_ar: string, category_ar: string, number: string, is_whatsapp: bool, source_url: ?string}>,
     *     has_imsakiya: bool
     * }
     */
    public function seoContextFor(string $id): array
    {
        $gov = Facts::governorate($id);
        if ($gov === null) {
            return [
                'governor' => null,
                'population' => null,
                'area_sqkm' => null,
                'national_emergency' => self::DEFAULT_NATIONAL_EMERGENCY,
                'phonebook' => [],
                'has_imsakiya' => false,
            ];
        }

        $canonicalId = (string) $gov['id'];
        $nameAr = (string) $gov['name_ar'];
        $populations = $this->populationsFromAtlas();
        $entries = $this->activePhonebookEntries();

        $hasImsakiya = false;
        try {
            $imsakiya = Facts::imsakiya(1448);
            $hasImsakiya = is_array($imsakiya['governorates'][$canonicalId] ?? null)
                && $imsakiya['governorates'][$canonicalId] !== [];
        } catch (\Throwable) {
            $hasImsakiya = false;
        }

        return [
            'governor' => $this->governorForSeo($canonicalId),
            'population' => $populations[$canonicalId] ?? null,
            'area_sqkm' => $this->geometry->areaSqKm($canonicalId),
            'national_emergency' => $this->nationalEmergencyFor($entries),
            'phonebook' => $this->phonebookFor($canonicalId, $nameAr, $entries),
            'has_imsakiya' => $hasImsakiya,
        ];
    }

    /**
     * Each governorate's population from the atlas (`AtlasData`): the current
     * IOM DTM round, an estimate with its month and source. Empty when no
     * round is imported; the pages then show no population.
     *
     * @return array<string, array{value: int, year: ?string, as_of: ?string, period_ar: ?string, source_ar: ?string, source_url: ?string, note: ?string}>
     */
    private function populationsFromAtlas(): array
    {
        $map = [];
        foreach ($this->atlas->populations() as $id => $population) {
            $asOf = $population['as_of'];
            $dataset = $population['dataset'];
            $map[$id] = [
                'value' => $population['value'],
                'year' => $asOf === null ? null : substr($asOf, 0, 4),
                'as_of' => $asOf,
                'period_ar' => $asOf === null ? null : Arabic::yearMonth($asOf),
                'source_ar' => $dataset['publisher_ar'],
                'source_url' => $dataset['landing_url'],
                'note' => $dataset['caveat_ar'],
            ];
        }

        return $map;
    }

    /**
     * Resolve governor and deputies from `govt_officials`/`govt_tenures` first,
     * falling back to and supplementing with `resources/data/governorates/governors.json` (جَرد).
     *
     * @return array{
     *     governor: ?array{
     *         name_ar: string,
     *         title_ar: string,
     *         start_date: ?string,
     *         decree: ?string,
     *         notes_ar: ?string,
     *         slug: ?string,
     *         portrait_url: ?string,
     *         source_label_ar: string,
     *         source_url: ?string
     *     },
     *     deputies: list<array{
     *         name_ar: string,
     *         title_ar: string,
     *         role_kind: string,
     *         slug: ?string,
     *         portrait_url: ?string,
     *         source_label_ar: string,
     *         source_url: ?string
     *     }>,
     *     jard_credit: ?array{name_ar: string, url: string, as_of: string}
     * }
     */
    private function officialsFor(string $governorateId, string $governorateNameAr): array
    {
        $jardFile = Facts::governors();
        $jardMeta = $jardFile['meta'];
        $jardEntry = $jardFile['governorates'][$governorateId] ?? null;
        $usedJard = false;

        $dbGovernor = null;
        $dbDeputies = [];
        $dbByNameFold = [];

        try {
            $tenures = GovtTenure::query()
                ->where('status', 'current')
                ->where(function ($q) {
                    $q->where('tier', 'governor')
                        ->orWhere('role_title_ar', 'like', '%محافظ%');
                })
                ->whereHas('official', fn ($q) => $q->published())
                ->with(['official.officialEntity', 'official.candidate', 'official.promiseSpeaker', 'institution'])
                ->get();

            foreach ($tenures as $tenure) {
                $official = $tenure->official;
                if (! $official instanceof GovtOfficial) {
                    continue;
                }

                $institutionName = (string) ($tenure->institution?->name_ar
                    ?: $tenure->institution?->name
                    ?: $tenure->institution_name_ar
                    ?: '');
                $roleTitle = (string) $tenure->role_title_ar;

                if (! $this->matchesGovernorateText($roleTitle.' '.$institutionName, $governorateId, $governorateNameAr)) {
                    continue;
                }

                // Exclude military/security roles (e.g. قائد الأمن الداخلي في محافظة ...).
                $foldedRole = ArabicSearch::fold($roleTitle);
                $isDeputy = str_contains($foldedRole, ArabicSearch::fold('نائب محافظ'))
                    || str_contains($foldedRole, ArabicSearch::fold('معاون محافظ'));
                $isGovernor = ! $isDeputy && (
                    $tenure->tier === 'governor'
                    || str_starts_with($foldedRole, ArabicSearch::fold('محافظ'))
                );

                if (! $isGovernor && ! $isDeputy) {
                    continue;
                }

                $record = [
                    'name_ar' => (string) ($official->full_name_ar ?: $official->display_name_ar),
                    'title_ar' => $roleTitle !== '' ? $roleTitle : 'محافظ '.$governorateNameAr,
                    'start_date' => $tenure->started_at?->toDateString(),
                    'decree' => filled($tenure->start_decree_ref) ? (string) $tenure->start_decree_ref : null,
                    'notes_ar' => filled($tenure->notes_ar) ? (string) $tenure->notes_ar : null,
                    'slug' => (string) $official->slug,
                    'portrait_url' => $official->resolvedPortrait(),
                    'source_label_ar' => 'السير الذاتية للمسؤولين',
                    'source_url' => '/govtcvs/'.$official->slug,
                ];

                $dbByNameFold[ArabicSearch::fold($record['name_ar'])] = $record;
                if (filled($official->display_name_ar)) {
                    $dbByNameFold[ArabicSearch::fold((string) $official->display_name_ar)] = $record;
                }

                if ($isGovernor && $dbGovernor === null) {
                    $dbGovernor = $record;
                } elseif ($isDeputy) {
                    $dbDeputies[] = [
                        'name_ar' => $record['name_ar'],
                        'title_ar' => $record['title_ar'],
                        'role_kind' => str_contains($foldedRole, ArabicSearch::fold('معاون')) ? 'معاون' : 'نائب',
                        'slug' => $record['slug'],
                        'portrait_url' => $record['portrait_url'],
                        'source_label_ar' => $record['source_label_ar'],
                        'source_url' => $record['source_url'],
                    ];
                }
            }
        } catch (\Throwable) {
            // Fall through to sourced JSON when DB tables aren't available.
        }

        $governor = $dbGovernor;
        if ($governor === null && is_array($jardEntry['governor'] ?? null)) {
            $jg = $jardEntry['governor'];
            $usedJard = true;
            $governor = [
                'name_ar' => (string) $jg['name_ar'],
                'title_ar' => (string) $jg['title_ar'],
                'start_date' => $jg['start_date'] ?? null,
                'decree' => $jg['decree'] ?? null,
                'notes_ar' => $jg['notes_ar'] ?? null,
                'slug' => null,
                'portrait_url' => null,
                'source_label_ar' => (string) $jardMeta['source_short_ar'],
                'source_url' => (string) $jg['source_url'],
            ];
        } elseif ($governor !== null && is_array($jardEntry['governor'] ?? null)) {
            // Fill missing decree/start_date/notes from sourced jard entry if DB lacks them.
            $jg = $jardEntry['governor'];
            if ($governor['start_date'] === null && ! empty($jg['start_date'])) {
                $governor['start_date'] = (string) $jg['start_date'];
                $usedJard = true;
            }
            if ($governor['decree'] === null && ! empty($jg['decree'])) {
                $governor['decree'] = (string) $jg['decree'];
                $usedJard = true;
            }
            if ($governor['notes_ar'] === null && ! empty($jg['notes_ar'])) {
                $governor['notes_ar'] = (string) $jg['notes_ar'];
                $usedJard = true;
            }
        }

        $deputies = $dbDeputies;
        $seenDeputyNames = [];
        foreach ($deputies as $d) {
            $seenDeputyNames[ArabicSearch::fold($d['name_ar'])] = true;
        }

        foreach ($jardEntry['deputies'] ?? [] as $jd) {
            $folded = ArabicSearch::fold((string) $jd['name_ar']);
            if (isset($seenDeputyNames[$folded])) {
                continue;
            }
            $usedJard = true;
            $seenDeputyNames[$folded] = true;
            $matchedDb = $dbByNameFold[$folded] ?? null;
            $deputies[] = [
                'name_ar' => (string) $jd['name_ar'],
                'title_ar' => (string) $jd['title_ar'],
                'role_kind' => (string) $jd['role_kind'],
                'slug' => $matchedDb['slug'] ?? null,
                'portrait_url' => $matchedDb['portrait_url'] ?? null,
                'source_label_ar' => (string) $jardMeta['source_short_ar'],
                'source_url' => (string) $jd['source_url'],
            ];
        }

        return [
            'governor' => $governor,
            'deputies' => $deputies,
            'jard_credit' => $usedJard ? [
                'name_ar' => (string) $jardMeta['source_short_ar'],
                'url' => (string) $jardMeta['source_url'],
                'as_of' => (string) $jardMeta['as_of'],
            ] : null,
        ];
    }

    /**
     * Today's prayer times (cached via PrayerController) and imsakiya availability.
     *
     * @return array{
     *     timings: array<string, string>,
     *     hijri: ?array{day: string, month: string, year: string},
     *     today: array{iso: string, gregorian_ar: string},
     *     prayer_url: string,
     *     ramadan_url: ?string
     * }|null
     */
    private function prayerFor(string $governorateId): ?array
    {
        $timingsPayload = PrayerController::timingsForGovernorate($governorateId);
        if ($timingsPayload === null || empty($timingsPayload['timings'])) {
            return null;
        }

        $hasImsakiya = false;
        try {
            $imsakiya = Facts::imsakiya(1448);
            $hasImsakiya = is_array($imsakiya['governorates'][$governorateId] ?? null)
                && $imsakiya['governorates'][$governorateId] !== [];
        } catch (\Throwable) {
            $hasImsakiya = false;
        }

        return [
            'timings' => $timingsPayload['timings'],
            'hijri' => $timingsPayload['hijri'] ?? null,
            'today' => PrayerController::todaySyriaInfo(),
            'prayer_url' => '/muslim/prayer/'.$governorateId,
            'ramadan_url' => $hasImsakiya ? '/muslim/ramadan/'.$governorateId : null,
        ];
    }

    /**
     * Active transit city and its published routes for this governorate.
     * Returns null when the governorate has no active transit city with published routes.
     *
     * @return array{city_id: string, city_name_ar: string, routes_count: int, map_url: string, routes: list<array{id: string, name_ar: string, stops_count: ?int, price_new: ?int, url: string}>}|null
     */
    private function transitFor(string $governorateId): ?array
    {
        try {
            $cities = City::where('status', 'active')->get(['id', 'name_ar']);
        } catch (\Throwable) {
            return null;
        }

        $matchedCity = null;
        foreach ($cities as $city) {
            $gov = Facts::governorateByAnyName((string) $city->id)
                ?? Facts::governorateByAnyName((string) $city->name_ar);
            if ($gov !== null && (string) $gov['id'] === $governorateId) {
                $matchedCity = $city;
                break;
            }
        }

        if ($matchedCity === null) {
            return null;
        }

        $routes = $matchedCity->routes()
            ->where('status', 'published')
            ->orderBy('name_ar')
            ->get(['id', 'name_ar', 'price_new']);

        if ($routes->isEmpty()) {
            return null;
        }

        return [
            'city_id' => (string) $matchedCity->id,
            'city_name_ar' => (string) $matchedCity->name_ar,
            'routes_count' => $routes->count(),
            'map_url' => '/transit/city/'.$matchedCity->id,
            'routes' => $routes->take(12)->map(fn ($r) => [
                'id' => (string) $r->id,
                'name_ar' => (string) $r->name_ar,
                'stops_count' => null,
                'price_new' => $r->price_new !== null ? (int) $r->price_new : null,
                'url' => '/transit/city/'.$matchedCity->id.'?route='.$r->id,
            ])->values()->all(),
        ];
    }

    /**
     * Border crossings and maritime ports located in this governorate.
     *
     * @return list<array{n: int, slug: string, name: string, category: string, country: ?string, op_type: ?string, opening_soon: bool, url: string}>
     */
    private function crossingsFor(string $governorateId): array
    {
        $matched = [];

        foreach (Crossing::publicDataset()['crossings'] as $crossing) {
            if (! isset($crossing['lat'], $crossing['lon'], $crossing['slug'])) {
                continue;
            }

            $pointGov = $this->geometry->governorateIdForPoint((float) $crossing['lat'], (float) $crossing['lon']);
            if ($pointGov !== $governorateId) {
                continue;
            }

            $matched[] = [
                'n' => (int) $crossing['n'],
                'slug' => (string) $crossing['slug'],
                'name' => (string) $crossing['name'],
                'category' => (string) ($crossing['category'] ?? 'crossing'),
                'country' => $crossing['country'] ?? null,
                'op_type' => $crossing['opType'] ?? null,
                'opening_soon' => (bool) ($crossing['openingSoon'] ?? false),
                'url' => '/crossings/'.$crossing['slug'],
            ];
        }

        return $matched;
    }

    /**
     * Approved Mishwar places grouped by the governorate polygon they fall in,
     * most-saved first. The point-in-polygon pass covers every place, so it is
     * cached rather than repeated on each page view.
     *
     * @return array<string, list<array{id: int, name: string, category: string, description: ?string}>>
     */
    private function placesByGovernorate(): array
    {
        return Cache::remember(self::PLACES_CACHE_KEY, now()->addMinutes(30), function (): array {
            try {
                $govByPlace = $this->placeGovernorates->map();
                if ($govByPlace === []) {
                    return [];
                }

                $places = Place::query()
                    ->where('status', 'approved')
                    ->whereNotNull('lat')
                    ->whereNotNull('lng')
                    ->orderByDesc('saves_count')
                    ->orderBy('id')
                    ->get(['id', 'name', 'category', 'description']);
            } catch (\Throwable) {
                return [];
            }

            $grouped = [];
            foreach ($places as $place) {
                $governorateId = $govByPlace[(int) $place->id] ?? null;
                if ($governorateId === null) {
                    continue;
                }
                $grouped[$governorateId][] = [
                    'id' => (int) $place->id,
                    'name' => (string) $place->name,
                    'category' => (string) $place->category,
                    'description' => $place->description !== null ? (string) $place->description : null,
                ];
            }

            return $grouped;
        });
    }

    /**
     * Approved Mishwar places within this governorate's polygon: counts per category + notable places.
     * Returns null when the governorate has 0 approved places.
     *
     * @return array{total: int, hub_url: string, categories: list<array{key: string, label: string, count: int}>, notable: list<array{id: int, name: string, category: string, category_label: string, description: ?string, url: string}>}|null
     */
    private function placesFor(string $governorateId): ?array
    {
        $inGov = $this->placesByGovernorate()[$governorateId] ?? [];

        if ($inGov === []) {
            return null;
        }

        $categoryLabels = [];
        foreach (Facts::places()['categories'] as $cat) {
            $categoryLabels[(string) $cat['key']] = (string) $cat['label'];
        }

        $counts = [];
        foreach ($inGov as $place) {
            $key = (string) $place['category'];
            $counts[$key] = ($counts[$key] ?? 0) + 1;
        }
        arsort($counts);

        $categories = [];
        foreach ($counts as $key => $count) {
            $categories[] = [
                'key' => $key,
                'label' => $categoryLabels[$key] ?? $key,
                'count' => $count,
            ];
        }

        $notable = array_map(fn (array $p) => [
            'id' => $p['id'],
            'name' => $p['name'],
            'category' => $p['category'],
            'category_label' => $categoryLabels[$p['category']] ?? $p['category'],
            'description' => filled($p['description']) ? mb_strimwidth(trim((string) $p['description']), 0, 120, '…') : null,
            'url' => PlaceUrls::path($p['id'], $p['name']),
        ], array_slice($inGov, 0, 6));

        return [
            'total' => count($inGov),
            'hub_url' => '/mishwar/'.$governorateId,
            'categories' => $categories,
            'notable' => $notable,
        ];
    }

    /**
     * The active phonebook entries, or none when they cannot be read: the page then
     * shows its built-in national numbers.
     *
     * @return Collection<int, PhonebookEntry>
     */
    private function activePhonebookEntries(): Collection
    {
        try {
            return $this->readActivePhonebookEntries();
        } catch (\Throwable) {
            return collect();
        }
    }

    /**
     * Fetch all active phonebook entries joined with their active categories once per request.
     *
     * @return Collection<int, PhonebookEntry>
     *
     * @throws QueryException when the phonebook cannot be read
     */
    private function readActivePhonebookEntries(): Collection
    {
        return PhonebookEntry::query()
            ->with('officialEntity:id,governorate_id')
            ->where('phonebook_entries.is_active', true)
            ->join('phonebook_categories', 'phonebook_categories.id', '=', 'phonebook_entries.category_id')
            ->where('phonebook_categories.is_active', true)
            ->orderBy('phonebook_categories.order_column')
            ->orderBy('phonebook_entries.order_column')
            ->get([
                'phonebook_entries.id',
                'phonebook_entries.category_id',
                'phonebook_entries.governorate_id',
                'phonebook_entries.official_entity_id',
                'phonebook_entries.name_ar',
                'phonebook_entries.name_en',
                'phonebook_entries.number',
                'phonebook_entries.is_whatsapp',
                'phonebook_entries.source_url',
                'phonebook_categories.label_ar as category_ar',
            ]);
    }

    /**
     * National 3-digit emergency hotlines from active phonebook rows, falling back to
     * Syria's verified official shortcodes when none are seeded in the database.
     *
     * @param  Collection<int, PhonebookEntry>|null  $entries
     * @return list<array{id: string, name_ar: string, category_ar: string, number: string, is_whatsapp: bool, source_url: ?string}>
     */
    public function nationalEmergencyFor(?Collection $entries = null): array
    {
        $entries ??= $this->activePhonebookEntries();

        $matched = [];
        foreach ($entries as $entry) {
            if (! $this->isNationalEmergencyEntry($entry)) {
                continue;
            }

            $matched[] = $this->formatPhonebookEntry($entry);
        }

        return $matched !== [] ? $matched : self::DEFAULT_NATIONAL_EMERGENCY;
    }

    /**
     * Active phonebook entries belonging to this governorate (by category id, governorate name,
     * district town, or regional group).
     *
     * @param  Collection<int, PhonebookEntry>|null  $entries
     * @return list<array{id: string, name_ar: string, category_ar: string, number: string, is_whatsapp: bool, source_url: ?string}>
     */
    private function phonebookFor(string $governorateId, string $governorateNameAr, ?Collection $entries = null): array
    {
        $entries ??= $this->activePhonebookEntries();

        $matched = [];
        foreach ($entries as $entry) {
            if ($this->isNationalEmergencyEntry($entry)) {
                continue;
            }

            if ($entry->governorate_id !== null && trim((string) $entry->governorate_id) !== '') {
                if ((string) $entry->governorate_id === $governorateId) {
                    $matched[] = $this->formatPhonebookEntry($entry);
                }

                continue;
            }

            $entityGovernorateId = $entry->officialEntity?->governorate_id;
            if ($entityGovernorateId !== null && trim((string) $entityGovernorateId) !== '') {
                if ((string) $entityGovernorateId === $governorateId) {
                    $matched[] = $this->formatPhonebookEntry($entry);
                }

                continue;
            }

            $catId = (string) $entry->category_id;
            $directGovMatch = false;

            if (str_ends_with($catId, '_governorate')) {
                $catSlug = str_replace('_', '-', substr($catId, 0, -strlen('_governorate')));
                $catGov = Facts::governorateByAnyName($catSlug);
                if ($catGov !== null) {
                    if ((string) $catGov['id'] !== $governorateId) {
                        continue;
                    }
                    $directGovMatch = true;
                }
            }

            if (! $directGovMatch) {
                $haystack = trim((string) $entry->name_ar.' '.(string) $entry->name_en);
                if (! $this->matchesGovernorateText($haystack, $governorateId, $governorateNameAr, includeDistricts: true)) {
                    continue;
                }
            }

            $matched[] = $this->formatPhonebookEntry($entry);
        }

        return $matched;
    }

    /**
     * @return array{id: string, name_ar: string, category_ar: string, number: string, is_whatsapp: bool, source_url: ?string}
     */
    private function formatPhonebookEntry(PhonebookEntry $entry): array
    {
        return [
            'id' => (string) $entry->id,
            'name_ar' => (string) $entry->name_ar,
            'category_ar' => (string) $entry->category_ar,
            'number' => (string) $entry->number,
            'is_whatsapp' => (bool) $entry->is_whatsapp,
            'source_url' => filled($entry->source_url) ? (string) $entry->source_url : null,
        ];
    }

    private function isNationalEmergencyEntry(PhonebookEntry $entry): bool
    {
        if (filled($entry->governorate_id) || filled($entry->officialEntity?->governorate_id)) {
            return false;
        }

        $catId = (string) $entry->category_id;
        if (str_ends_with($catId, '_governorate')) {
            return false;
        }

        $digits = (string) preg_replace('/\D+/', '', (string) $entry->number);
        $isThreeDigit = strlen($digits) === 3;
        $isEmergencyCategory = $catId === 'three_digit_emergency' || $catId === 'emergency';

        if (! $isThreeDigit && ! $isEmergencyCategory) {
            return false;
        }

        $haystack = trim((string) $entry->name_ar.' '.(string) $entry->name_en);

        return ! $this->matchesAnyGovernorate($haystack);
    }

    private function matchesAnyGovernorate(string $text): bool
    {
        foreach (Facts::governorates() as $gov) {
            if ($this->matchesGovernorateText($text, (string) $gov['id'], (string) $gov['name_ar'], includeDistricts: true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Match Arabic/English text to a governorate without confusing دمشق and ريف دمشق.
     */
    private function matchesGovernorateText(
        string $text,
        string $governorateId,
        string $governorateNameAr,
        bool $includeDistricts = false,
    ): bool {
        $folded = ArabicSearch::fold($text);
        if ($folded === '') {
            return false;
        }

        if ($this->matchesGovernorateDirectly($folded, $governorateId, $governorateNameAr, $includeDistricts)) {
            return true;
        }

        if (! $includeDistricts) {
            return false;
        }

        foreach (self::REGIONAL_GROUPS as $group) {
            if (! in_array($governorateId, $group['governorates'], true)) {
                continue;
            }

            $regionMatched = false;
            foreach ($group['terms'] as $term) {
                if ($this->containsWholeTerm($folded, ArabicSearch::fold($term))) {
                    $regionMatched = true;
                    break;
                }
            }

            if (! $regionMatched) {
                continue;
            }

            // If another governorate in this region is explicitly named (e.g.
            // "المنطقة الجنوبية - درعا والقنيطرة"), only those named governorates match.
            $anotherMemberExplicit = false;
            foreach ($group['governorates'] as $memberId) {
                if ($memberId === $governorateId) {
                    continue;
                }
                $member = Facts::governorate($memberId);
                if ($member !== null && $this->matchesGovernorateDirectly($folded, $memberId, (string) $member['name_ar'], true)) {
                    $anotherMemberExplicit = true;
                    break;
                }
            }

            if (! $anotherMemberExplicit) {
                return true;
            }
        }

        return false;
    }

    private function matchesGovernorateDirectly(
        string $folded,
        string $governorateId,
        string $governorateNameAr,
        bool $includeDistricts,
    ): bool {
        $rifFolded = ArabicSearch::fold('ريف دمشق');
        $damascusAndRifFolded = ArabicSearch::fold('دمشق وريفها');

        if ($governorateId === 'rural-damascus') {
            if (
                str_contains($folded, $rifFolded)
                || str_contains($folded, $damascusAndRifFolded)
                || str_contains($folded, 'rif dimashq')
                || str_contains($folded, 'rural damascus')
            ) {
                return true;
            }

            return $includeDistricts && $this->matchesDistrictTerm($folded, 'rural-damascus');
        }

        if ($governorateId === 'damascus') {
            if (str_contains($folded, $damascusAndRifFolded)) {
                return true;
            }
            $withoutRif = str_replace([$rifFolded, 'rif dimashq', 'rural damascus'], '', $folded);

            return str_contains($withoutRif, ArabicSearch::fold('دمشق'))
                || str_contains($withoutRif, 'damascus');
        }

        $nameFolded = ArabicSearch::fold($governorateNameAr);
        if ($nameFolded !== '' && str_contains($folded, $nameFolded)) {
            return true;
        }

        $gov = Facts::governorate($governorateId);
        if ($gov !== null) {
            $nameEnFolded = ArabicSearch::fold((string) $gov['name_en']);
            if ($nameEnFolded !== '' && str_contains($folded, $nameEnFolded)) {
                return true;
            }
        }

        return $includeDistricts && $this->matchesDistrictTerm($folded, $governorateId);
    }

    private function matchesDistrictTerm(string $folded, string $governorateId): bool
    {
        foreach (self::GOVERNORATE_DISTRICTS[$governorateId] ?? [] as $district) {
            $districtFolded = ArabicSearch::fold($district);
            if ($districtFolded !== '' && $this->containsWholeTerm($folded, $districtFolded)) {
                return true;
            }
        }

        return false;
    }

    private function containsWholeTerm(string $foldedHaystack, string $foldedTerm): bool
    {
        if ($foldedTerm === '') {
            return false;
        }

        $pattern = '/(?:^|[^\p{L}\p{N}])(?:و|ب|ل)?'.preg_quote($foldedTerm, '/').'(?:$|[^\p{L}\p{N}])/u';

        return preg_match($pattern, $foldedHaystack) === 1;
    }
}
