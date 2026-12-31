<?php

namespace App\Support\Permissions;

/**
 * The single source of truth for capability ids.
 *
 * These ids are stored verbatim in `users.permissions` and, since the agent
 * API work, also in `personal_access_tokens.abilities`. Previously the list
 * lived only inside UserResource::permissionGroups(), which made it
 * unreachable from the token issuer and the MCP authorizer without importing a
 * Filament resource into non-UI code. It now lives here and UserResource
 * delegates to it, so there is exactly one list to update when a module gains a
 * capability.
 *
 * The same list is mirrored for TypeScript in `resources/data/capabilities.json`
 * so an id used in React is a compile error when it is not real here. The two
 * are kept equal by `tests/Unit/CapabilityCatalogueParityTest.php`; use the
 * named constants below rather than writing an id as a string literal, so a
 * rename stays a single edit.
 */
final class PermissionCatalogue
{
    /**
     * Wildcard accepted inside `users.permissions` to mean "everything".
     *
     * It is deliberately NOT valid as a token ability: see TokenIssuer, which
     * refuses to persist it so a token can never be minted that outlives a
     * permission revocation.
     */
    public const WILDCARD = '*';

    public const SYOFFICIAL_CREATE = 'syofficial.create';

    public const SYOFFICIAL_EDIT = 'syofficial.edit';

    public const SYOFFICIAL_TOGGLE = 'syofficial.toggle';

    public const SYOFFICIAL_DELETE = 'syofficial.delete';

    public const SYOFFICIAL_REORDER = 'syofficial.reorder';

    public const GOVAPPS_CREATE = 'govapps.create';

    public const GOVAPPS_EDIT = 'govapps.edit';

    public const GOVAPPS_TOGGLE = 'govapps.toggle';

    public const GOVAPPS_DELETE = 'govapps.delete';

    public const GOVAPPS_REORDER = 'govapps.reorder';

    public const GOVWEB_EDIT = 'govweb.edit';

    public const GOVWEB_SCAN = 'govweb.scan';

    public const ABROAD_CREATE = 'abroad.create';

    public const ABROAD_EDIT = 'abroad.edit';

    public const ABROAD_TOGGLE = 'abroad.toggle';

    public const JOBS_CREATE = 'jobs.create';

    public const JOBS_EDIT = 'jobs.edit';

    public const JOBS_TOGGLE = 'jobs.toggle';

    public const CODEX_CREATE = 'codex.create';

    public const CODEX_EDIT = 'codex.edit';

    public const CODEX_TOGGLE = 'codex.toggle';

    public const CODEX_DELETE = 'codex.delete';

    public const MARTYRS_EDIT = 'martyrs.edit';

    public const JUSTICE_EDIT = 'justice.edit';

    public const UNIVERSITIES_EDIT = 'universities.edit';

    public const TRANSIT_REVIEW_DRAFTS = 'transit.review_drafts';

    public const TRANSIT_APPROVE = 'transit.approve';

    public const TRANSIT_REJECT = 'transit.reject';

    public const TRANSIT_EDIT_ROUTES = 'transit.edit_routes';

    public const TRANSIT_DELETE_ROUTES = 'transit.delete_routes';

    public const PLACES_REVIEW = 'places.review';

    public const PLACES_APPROVE = 'places.approve';

    public const PLACES_EDIT = 'places.edit';

    public const PLACES_MODERATE_PHOTOS = 'places.moderate_photos';

    public const PLACES_DELETE = 'places.delete';

    public const PHONEBOOK_CREATE = 'phonebook.create';

    public const PHONEBOOK_EDIT = 'phonebook.edit';

    public const PHONEBOOK_TOGGLE = 'phonebook.toggle';

    public const PHONEBOOK_DELETE = 'phonebook.delete';

    public const PHONEBOOK_REORDER = 'phonebook.reorder';

    public const POLLS_CREATE = 'polls.create';

    public const POLLS_EDIT = 'polls.edit';

    public const POLLS_DELETE = 'polls.delete';

    public const COMPASS_STATS = 'compass.stats';

    public const COMPASS_FIGURES = 'compass.figures';

    public const COMPASS_PERSONAS = 'compass.personas';

    public const PROMISES_CREATE = 'promises.create';

    public const PROMISES_EDIT = 'promises.edit';

    public const PROMISES_RULE = 'promises.rule';

    public const PROMISES_REVIEW = 'promises.review';

    public const PROMISES_SPEAKERS = 'promises.speakers';

    public const PROMISES_DELETE = 'promises.delete';

    public const GOVTCVS_VIEW = 'govtcvs.view';

    public const GOVTCVS_CREATE = 'govtcvs.create';

    public const GOVTCVS_EDIT = 'govtcvs.edit';

    public const GOVTCVS_PUBLISH = 'govtcvs.publish';

    public const GOVTCVS_SLOTS = 'govtcvs.slots';

    public const GOVTCVS_DELETE = 'govtcvs.delete';

    public const WILDLIFE_EDIT = 'wildlife.edit';

    public const WILDLIFE_PUBLISH = 'wildlife.publish';

    public const WILDLIFE_DELETE = 'wildlife.delete';

    public const RECIPES_REVIEW = 'recipes.review';

    public const RECIPES_APPROVE = 'recipes.approve';

    public const RECIPES_EDIT = 'recipes.edit';

    public const RECIPES_DELETE = 'recipes.delete';

    public const RECIPES_AI = 'recipes.ai';

    public const RECIPES_IMPORT = 'recipes.import';

    public const USERS_BAN = 'users.ban';

    public const GUESSWHO_MANAGE = 'guesswho.manage';

    public const ASSETS_MANAGE = 'assets.manage';

    public const SITE_POPUP = 'site.popup';

    public const SITE_NAVIGATION = 'site.navigation';

    /*
     * The civic datasets stay superadmin-only on every transport. These ids
     * exist so an agent token has to name each dataset it may edit: they add
     * nothing for an account that is not a superadmin.
     */
    public const CIVIC_CROSSINGS = 'civic.crossings';

    public const CIVIC_SITES = 'civic.sites';

    public const CIVIC_HOUSE = 'civic.house';

    /**
     * Capability ids grouped by module, mapped to their Arabic label.
     *
     * @return array<string, array<string, string>>
     */
    public static function groups(): array
    {
        return [
            'syofficial' => [
                self::SYOFFICIAL_CREATE => 'إنشاء الجهات والتصنيفات',
                self::SYOFFICIAL_EDIT => 'تعديل بيانات الجهات وروابط التواصل',
                self::SYOFFICIAL_TOGGLE => 'إظهار الجهات والتصنيفات وإخفاؤها',
                self::SYOFFICIAL_DELETE => 'حذف الجهات والتصنيفات',
                self::SYOFFICIAL_REORDER => 'السحب والإفلات للترتيب',
            ],
            'govapps' => [
                self::GOVAPPS_CREATE => 'إضافة التطبيقات الحكومية',
                self::GOVAPPS_EDIT => 'تعديل تفاصيل التطبيقات وروابطها',
                self::GOVAPPS_TOGGLE => 'إظهار التطبيقات وإخفاؤها',
                self::GOVAPPS_DELETE => 'حذف التطبيقات',
                self::GOVAPPS_REORDER => 'السحب والإفلات للترتيب',
            ],
            'govweb' => [
                self::GOVWEB_EDIT => 'إدارة مواقع مرصد المواقع الحكومية والتحقق اليدوي من بنود الدليل',
                self::GOVWEB_SCAN => 'تسجيل فحوصات مرصد المواقع الحكومية ومزامنة الدليل',
            ],
            'abroad' => [
                self::ABROAD_CREATE => 'إضافة مصادر دليل السوريين في الخارج',
                self::ABROAD_EDIT => 'تعديل المصادر وتأكيد التحقق منها ومراجعة الاقتراحات',
                self::ABROAD_TOGGLE => 'إظهار المصادر وإخفاؤها',
            ],
            'jobs' => [
                self::JOBS_CREATE => 'إضافة فرص العمل',
                self::JOBS_EDIT => 'تعديل فرص العمل ومراجعة الاقتراحات',
                self::JOBS_TOGGLE => 'إظهار فرص العمل وإخفاؤها',
            ],
            'codex' => [
                self::CODEX_CREATE => 'إضافة مشاريع مفتوحة المصدر إلى دليل كوديكس',
                self::CODEX_EDIT => 'تعديل مشاريع كوديكس ومراجعة اقتراحات المجتمع',
                self::CODEX_TOGGLE => 'إظهار مشاريع كوديكس وإخفاؤها',
                self::CODEX_DELETE => 'حذف مشاريع كوديكس',
            ],
            'martyrs' => [
                self::MARTYRS_EDIT => 'مراجعة اقتراحات شهداء الثورة وتعديل من أضافهم الزوار',
            ],
            'universities' => [
                self::UNIVERSITIES_EDIT => 'مراجعة اقتراحات وتصحيحات دليل الجامعات السورية',
            ],
            'justice' => [
                self::JUSTICE_EDIT => 'مراجعة اقتراحات وبلاغات قسم العدالة الانتقالية',
            ],
            'transit' => [
                self::TRANSIT_REVIEW_DRAFTS => 'مراجعة المسارات المقترحة',
                self::TRANSIT_APPROVE => 'الموافقة على المسارات ونشرها',
                self::TRANSIT_REJECT => 'رفض مسودات المسارات',
                self::TRANSIT_EDIT_ROUTES => 'تعديل المسارات المنشورة والمواقف',
                self::TRANSIT_DELETE_ROUTES => 'حذف المسارات',
            ],
            'places' => [
                self::PLACES_REVIEW => 'مراجعة الأماكن قيد الانتظار',
                self::PLACES_APPROVE => 'الموافقة على الأماكن ونشرها',
                self::PLACES_EDIT => 'تعديل تفاصيل الأماكن',
                self::PLACES_MODERATE_PHOTOS => 'تدوير الصور وحذفها',
                self::PLACES_DELETE => 'حذف الأماكن',
            ],
            'phonebook' => [
                self::PHONEBOOK_CREATE => 'إنشاء الإدخالات والتصنيفات',
                self::PHONEBOOK_EDIT => 'تعديل الأرقام والأسماء والتفاصيل',
                self::PHONEBOOK_TOGGLE => 'إظهار الإدخالات وإخفاؤها',
                self::PHONEBOOK_DELETE => 'حذف الإدخالات والتصنيفات',
                self::PHONEBOOK_REORDER => 'السحب والإفلات للترتيب',
            ],
            'polls' => [
                self::POLLS_CREATE => 'إنشاء الاستبيانات',
                self::POLLS_EDIT => 'تعديل الاستبيانات والمرشحين',
                self::POLLS_DELETE => 'حذف الاستبيانات',
            ],
            'compass' => [
                self::COMPASS_STATS => 'عرض إحصاءات «بوصلة سوريا» المجهولة',
                self::COMPASS_FIGURES => 'إدارة شخصيات البوصلة (إضافة وتعديل وتفعيل)',
                self::COMPASS_PERSONAS => 'إدارة أنماط البوصلة ونطاقاتها ومحتواها',
            ],
            'promises' => [
                self::PROMISES_CREATE => 'إضافة الوعود',
                self::PROMISES_EDIT => 'تعديل الوعود ومصادرها وسجل تقدّمها',
                self::PROMISES_RULE => 'الحكم على الوعود وتغيير حالتها',
                self::PROMISES_REVIEW => 'مراجعة الاقتراحات والبلاغات ونشر الوعود',
                self::PROMISES_SPEAKERS => 'إدارة قائمة أصحاب التصريحات والقطاعات',
                self::PROMISES_DELETE => 'حذف الوعود',
            ],
            'govtcvs' => [
                self::GOVTCVS_VIEW => 'عرض لوحة السير الذاتية للمسؤولين ومسودّاتها',
                self::GOVTCVS_CREATE => 'إضافة مسؤولين جدد',
                self::GOVTCVS_EDIT => 'تعديل السير الذاتية والمناصب والمصادر ورفع الصور',
                self::GOVTCVS_PUBLISH => 'نشر ملفات المسؤولين وأرشفتها',
                self::GOVTCVS_SLOTS => 'إدارة المناصب والشواغر الحكومية',
                self::GOVTCVS_DELETE => 'حذف ملفات المسؤولين',
            ],
            'wildlife' => [
                self::WILDLIFE_EDIT => 'إضافة الأنواع إلى دليل الحياة البرية وكتابة مسودّات تعديلها',
                self::WILDLIFE_PUBLISH => 'مراجعة مسودّات الحياة البرية ونشرها أو إخفاؤها',
                self::WILDLIFE_DELETE => 'حذف الأنواع من دليل الحياة البرية',
            ],
            'recipes' => [
                self::RECIPES_REVIEW => 'مراجعة الوصفات والبلاغات والقوائم قيد الانتظار',
                self::RECIPES_APPROVE => 'الموافقة على الوصفات والقوائم ونشرها أو رفضها ومعالجة البلاغات',
                self::RECIPES_EDIT => 'تعديل الوصفات والمناطق والوسوم والمؤلفين المجهولين وخطط الوجبات',
                self::RECIPES_DELETE => 'حذف الوصفات والقوائم والبلاغات نهائياً',
                self::RECIPES_AI => 'استخدام مساعد الذكاء الاصطناعي لتنظيم الوصفات وتصنيفها وإعداد نماذجه',
                self::RECIPES_IMPORT => 'استيراد الوصفات الجماعي بصيغة JSON',
            ],
            'users' => [
                self::USERS_BAN => 'حظر المستخدمين ومنعهم من تقديم مسارات',
            ],
            'guesswho' => [
                self::GUESSWHO_MANAGE => 'إدارة شخصيات لعبة «مَنْ هُوَ؟» وتصنيفاتها',
            ],
            'assets' => [
                self::ASSETS_MANAGE => 'إدارة الملفات المرفوعة على الاستضافة',
            ],
            'site' => [
                self::SITE_POPUP => 'تعديل النافذة المنبثقة للصفحة الرئيسية',
                self::SITE_NAVIGATION => 'تعديل القوائم والأيقونات في الموقع',
            ],
            'civic' => [
                self::CIVIC_CROSSINGS => 'إدارة المعابر والمنافذ عبر رموز الوكلاء (للمشرف العام فقط)',
                self::CIVIC_SITES => 'إدارة دليل المواقع السورية عبر رموز الوكلاء (للمشرف العام فقط)',
                self::CIVIC_HOUSE => 'إدارة أعضاء مجلس الشعب عبر رموز الوكلاء (للمشرف العام فقط)',
            ],
        ];
    }

    /**
     * Display metadata per module group: heading label and project icon.
     *
     * @return array<string, array{label: string, icon: string}>
     */
    public static function groupMeta(): array
    {
        return [
            'syofficial' => ['label' => 'الحسابات الرسمية', 'icon' => 'syofficial'],
            'govapps' => ['label' => 'التطبيقات الحكومية', 'icon' => 'govapps'],
            'govweb' => ['label' => 'مرصد المواقع الحكومية', 'icon' => 'sites'],
            'abroad' => ['label' => 'السوريون في الخارج', 'icon' => 'abroad'],
            'jobs' => ['label' => 'فرص العمل', 'icon' => 'jobs'],
            'codex' => ['label' => 'مجتمع كوديكس', 'icon' => 'codex'],
            'martyrs' => ['label' => 'شهداء الثورة', 'icon' => 'martyrs'],
            'justice' => ['label' => 'العدالة الانتقالية', 'icon' => 'justice'],
            'universities' => ['label' => 'الجامعات السورية', 'icon' => 'universities'],
            'transit' => ['label' => 'ترانزيت', 'icon' => 'transit'],
            'places' => ['label' => 'مشوار', 'icon' => 'places'],
            'phonebook' => ['label' => 'دليل الهاتف', 'icon' => 'phonebook'],
            'polls' => ['label' => 'الاستبيانات', 'icon' => 'polls'],
            'compass' => ['label' => 'بوصلة سوريا', 'icon' => 'compass'],
            'promises' => ['label' => 'عداد الوعود', 'icon' => 'promises'],
            'govtcvs' => ['label' => 'السير الذاتية للمسؤولين', 'icon' => 'govtcvs'],
            'wildlife' => ['label' => 'الحياة البرية', 'icon' => 'wild'],
            'recipes' => ['label' => 'وصفاتنا', 'icon' => 'recipes'],
            'users' => ['label' => 'المستخدمون', 'icon' => 'users'],
            'guesswho' => ['label' => 'لعبة مَنْ هُوَ؟', 'icon' => 'games'],
            'assets' => ['label' => 'ملفات الاستضافة', 'icon' => 'assets'],
            'site' => ['label' => 'إعدادات الموقع', 'icon' => 'site'],
            'civic' => ['label' => 'السجلات المدنية', 'icon' => 'crossings'],
        ];
    }

    /**
     * Every known capability id, as a flat list of values.
     *
     * Values, not keys: callers (and isKnown) search this with in_array(), so
     * returning the id => label map would search Arabic labels instead.
     *
     * @return array<int, string>
     */
    public static function all(): array
    {
        return array_merge(...array_values(array_map('array_keys', self::groups())));
    }

    /**
     * @return array<int, string>
     */
    public static function forModule(string $module): array
    {
        return array_keys(self::groups()[$module] ?? []);
    }

    public static function isKnown(string $permission): bool
    {
        return in_array($permission, self::all(), true);
    }

    /**
     * The Arabic label for a capability, or the raw id when unknown.
     *
     * Used for audit rows and tool error messages so a human reading the audit
     * trail does not have to memorise the dotted ids.
     */
    public static function label(string $permission): string
    {
        foreach (self::groups() as $options) {
            if (isset($options[$permission])) {
                return $options[$permission];
            }
        }

        return $permission;
    }
}
