//! The single source of truth for capability ids.
//!
//! These ids are stored verbatim in `users.permissions` and, since the agent
//! API work, also in `personal_access_tokens.abilities`. Previously the list
//! lived only inside UserResource::permissionGroups(), which made it
//! unreachable from the token issuer and the MCP authorizer without importing a
//! Filament resource into non-UI code. It now lives here and UserResource
//! delegates to it, so there is exactly one list to update when a module gains a
//! capability.
//!
//! The same list is mirrored for TypeScript in `resources/data/capabilities.json`
//! so an id used in React is a compile error when it is not real here. The two
//! are kept equal by `tests/Unit/CapabilityCatalogueParityTest.php`; use the
//! named constants below rather than writing an id as a string literal, so a
//! rename stays a single edit.

use indexmap::IndexMap;
use serde::Serialize;

/// Wildcard accepted inside `users.permissions` to mean "everything".
///
/// It is deliberately NOT valid as a token ability: see TokenIssuer, which
/// refuses to persist it so a token can never be minted that outlives a
/// permission revocation.
pub const WILDCARD: &str = "*";

pub const SYOFFICIAL_CREATE: &str = "syofficial.create";

pub const SYOFFICIAL_EDIT: &str = "syofficial.edit";

pub const SYOFFICIAL_TOGGLE: &str = "syofficial.toggle";

pub const SYOFFICIAL_DELETE: &str = "syofficial.delete";

pub const SYOFFICIAL_REORDER: &str = "syofficial.reorder";

pub const GOVAPPS_CREATE: &str = "govapps.create";

pub const GOVAPPS_EDIT: &str = "govapps.edit";

pub const GOVAPPS_TOGGLE: &str = "govapps.toggle";

pub const GOVAPPS_DELETE: &str = "govapps.delete";

pub const GOVAPPS_REORDER: &str = "govapps.reorder";

pub const ABROAD_CREATE: &str = "abroad.create";

pub const ABROAD_EDIT: &str = "abroad.edit";

pub const ABROAD_TOGGLE: &str = "abroad.toggle";

pub const TRANSIT_REVIEW_DRAFTS: &str = "transit.review_drafts";

pub const TRANSIT_APPROVE: &str = "transit.approve";

pub const TRANSIT_REJECT: &str = "transit.reject";

pub const TRANSIT_EDIT_ROUTES: &str = "transit.edit_routes";

pub const TRANSIT_DELETE_ROUTES: &str = "transit.delete_routes";

pub const PLACES_REVIEW: &str = "places.review";

pub const PLACES_APPROVE: &str = "places.approve";

pub const PLACES_EDIT: &str = "places.edit";

pub const PLACES_MODERATE_PHOTOS: &str = "places.moderate_photos";

pub const PLACES_DELETE: &str = "places.delete";

pub const PHONEBOOK_CREATE: &str = "phonebook.create";

pub const PHONEBOOK_EDIT: &str = "phonebook.edit";

pub const PHONEBOOK_TOGGLE: &str = "phonebook.toggle";

pub const PHONEBOOK_DELETE: &str = "phonebook.delete";

pub const PHONEBOOK_REORDER: &str = "phonebook.reorder";

pub const POLLS_CREATE: &str = "polls.create";

pub const POLLS_EDIT: &str = "polls.edit";

pub const POLLS_DELETE: &str = "polls.delete";

pub const COMPASS_STATS: &str = "compass.stats";

pub const COMPASS_FIGURES: &str = "compass.figures";

pub const COMPASS_PERSONAS: &str = "compass.personas";

pub const PROMISES_CREATE: &str = "promises.create";

pub const PROMISES_EDIT: &str = "promises.edit";

pub const PROMISES_RULE: &str = "promises.rule";

pub const PROMISES_REVIEW: &str = "promises.review";

pub const PROMISES_SPEAKERS: &str = "promises.speakers";

pub const PROMISES_DELETE: &str = "promises.delete";

pub const GOVTCVS_VIEW: &str = "govtcvs.view";

pub const GOVTCVS_CREATE: &str = "govtcvs.create";

pub const GOVTCVS_EDIT: &str = "govtcvs.edit";

pub const GOVTCVS_PUBLISH: &str = "govtcvs.publish";

pub const GOVTCVS_SLOTS: &str = "govtcvs.slots";

pub const GOVTCVS_DELETE: &str = "govtcvs.delete";

pub const WILDLIFE_EDIT: &str = "wildlife.edit";

pub const WILDLIFE_PUBLISH: &str = "wildlife.publish";

pub const WILDLIFE_DELETE: &str = "wildlife.delete";

pub const USERS_BAN: &str = "users.ban";

pub const GUESSWHO_MANAGE: &str = "guesswho.manage";

pub const ASSETS_MANAGE: &str = "assets.manage";

pub const SITE_POPUP: &str = "site.popup";

pub const SITE_NAVIGATION: &str = "site.navigation";

// The civic datasets stay superadmin-only on every transport. These ids
// exist so an agent token has to name each dataset it may edit: they add
// nothing for an account that is not a superadmin.
pub const CIVIC_CROSSINGS: &str = "civic.crossings";

pub const CIVIC_SITES: &str = "civic.sites";

pub const CIVIC_HOUSE: &str = "civic.house";

/// Display metadata of one module group.
///
/// PORT NOTE: the PHP value is the array `['label' => .., 'icon' => ..]`. The struct prints the same two keys.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct GroupMeta {
  pub label: &'static str,
  pub icon: &'static str,
}

/// Capability ids grouped by module, mapped to their Arabic label.
pub fn groups() -> IndexMap<&'static str, IndexMap<&'static str, &'static str>> {
  IndexMap::from([
    (
      "syofficial",
      IndexMap::from([
        (SYOFFICIAL_CREATE, "إنشاء الجهات والتصنيفات"),
        (SYOFFICIAL_EDIT, "تعديل بيانات الجهات وروابط التواصل"),
        (SYOFFICIAL_TOGGLE, "إظهار الجهات والتصنيفات وإخفاؤها"),
        (SYOFFICIAL_DELETE, "حذف الجهات والتصنيفات"),
        (SYOFFICIAL_REORDER, "السحب والإفلات للترتيب"),
      ]),
    ),
    (
      "govapps",
      IndexMap::from([
        (GOVAPPS_CREATE, "إضافة التطبيقات الحكومية"),
        (GOVAPPS_EDIT, "تعديل تفاصيل التطبيقات وروابطها"),
        (GOVAPPS_TOGGLE, "إظهار التطبيقات وإخفاؤها"),
        (GOVAPPS_DELETE, "حذف التطبيقات"),
        (GOVAPPS_REORDER, "السحب والإفلات للترتيب"),
      ]),
    ),
    (
      "abroad",
      IndexMap::from([
        (ABROAD_CREATE, "إضافة مصادر دليل السوريين في الخارج"),
        (ABROAD_EDIT, "تعديل المصادر وتأكيد التحقق منها ومراجعة الاقتراحات"),
        (ABROAD_TOGGLE, "إظهار المصادر وإخفاؤها"),
      ]),
    ),
    (
      "transit",
      IndexMap::from([
        (TRANSIT_REVIEW_DRAFTS, "مراجعة المسارات المقترحة"),
        (TRANSIT_APPROVE, "الموافقة على المسارات ونشرها"),
        (TRANSIT_REJECT, "رفض مسودات المسارات"),
        (TRANSIT_EDIT_ROUTES, "تعديل المسارات المنشورة والمواقف"),
        (TRANSIT_DELETE_ROUTES, "حذف المسارات"),
      ]),
    ),
    (
      "places",
      IndexMap::from([
        (PLACES_REVIEW, "مراجعة الأماكن قيد الانتظار"),
        (PLACES_APPROVE, "الموافقة على الأماكن ونشرها"),
        (PLACES_EDIT, "تعديل تفاصيل الأماكن"),
        (PLACES_MODERATE_PHOTOS, "تدوير الصور وحذفها"),
        (PLACES_DELETE, "حذف الأماكن"),
      ]),
    ),
    (
      "phonebook",
      IndexMap::from([
        (PHONEBOOK_CREATE, "إنشاء الإدخالات والتصنيفات"),
        (PHONEBOOK_EDIT, "تعديل الأرقام والأسماء والتفاصيل"),
        (PHONEBOOK_TOGGLE, "إظهار الإدخالات وإخفاؤها"),
        (PHONEBOOK_DELETE, "حذف الإدخالات والتصنيفات"),
        (PHONEBOOK_REORDER, "السحب والإفلات للترتيب"),
      ]),
    ),
    (
      "polls",
      IndexMap::from([
        (POLLS_CREATE, "إنشاء الاستبيانات"),
        (POLLS_EDIT, "تعديل الاستبيانات والمرشحين"),
        (POLLS_DELETE, "حذف الاستبيانات"),
      ]),
    ),
    (
      "compass",
      IndexMap::from([
        (COMPASS_STATS, "عرض إحصاءات «بوصلة سوريا» المجهولة"),
        (COMPASS_FIGURES, "إدارة شخصيات البوصلة (إضافة وتعديل وتفعيل)"),
        (COMPASS_PERSONAS, "إدارة أنماط البوصلة ونطاقاتها ومحتواها"),
      ]),
    ),
    (
      "promises",
      IndexMap::from([
        (PROMISES_CREATE, "إضافة الوعود"),
        (PROMISES_EDIT, "تعديل الوعود ومصادرها وسجل تقدّمها"),
        (PROMISES_RULE, "الحكم على الوعود وتغيير حالتها"),
        (PROMISES_REVIEW, "مراجعة الاقتراحات والبلاغات ونشر الوعود"),
        (PROMISES_SPEAKERS, "إدارة قائمة أصحاب التصريحات والقطاعات"),
        (PROMISES_DELETE, "حذف الوعود"),
      ]),
    ),
    (
      "govtcvs",
      IndexMap::from([
        (GOVTCVS_VIEW, "عرض لوحة السير الذاتية للمسؤولين ومسودّاتها"),
        (GOVTCVS_CREATE, "إضافة مسؤولين جدد"),
        (GOVTCVS_EDIT, "تعديل السير الذاتية والمناصب والمصادر ورفع الصور"),
        (GOVTCVS_PUBLISH, "نشر ملفات المسؤولين وأرشفتها"),
        (GOVTCVS_SLOTS, "إدارة المناصب والشواغر الحكومية"),
        (GOVTCVS_DELETE, "حذف ملفات المسؤولين"),
      ]),
    ),
    (
      "wildlife",
      IndexMap::from([
        (WILDLIFE_EDIT, "إضافة الأنواع إلى دليل الحياة البرية وكتابة مسودّات تعديلها"),
        (WILDLIFE_PUBLISH, "مراجعة مسودّات الحياة البرية ونشرها أو إخفاؤها"),
        (WILDLIFE_DELETE, "حذف الأنواع من دليل الحياة البرية"),
      ]),
    ),
    ("users", IndexMap::from([(USERS_BAN, "حظر المستخدمين ومنعهم من تقديم مسارات")])),
    ("guesswho", IndexMap::from([(GUESSWHO_MANAGE, "إدارة شخصيات لعبة «مَنْ هُوَ؟» وتصنيفاتها")])),
    ("assets", IndexMap::from([(ASSETS_MANAGE, "إدارة الملفات المرفوعة على الاستضافة")])),
    (
      "site",
      IndexMap::from([
        (SITE_POPUP, "تعديل النافذة المنبثقة للصفحة الرئيسية"),
        (SITE_NAVIGATION, "تعديل القوائم والأيقونات في الموقع"),
      ]),
    ),
    (
      "civic",
      IndexMap::from([
        (CIVIC_CROSSINGS, "إدارة المعابر والمنافذ عبر رموز الوكلاء (للمشرف العام فقط)"),
        (CIVIC_SITES, "إدارة دليل المواقع السورية عبر رموز الوكلاء (للمشرف العام فقط)"),
        (CIVIC_HOUSE, "إدارة أعضاء مجلس الشعب عبر رموز الوكلاء (للمشرف العام فقط)"),
      ]),
    ),
  ])
}

/// Display metadata per module group: heading label and project icon.
pub fn group_meta() -> IndexMap<&'static str, GroupMeta> {
  IndexMap::from([
    (
      "syofficial",
      GroupMeta {
        label: "الحسابات الرسمية",
        icon: "syofficial",
      },
    ),
    (
      "govapps",
      GroupMeta {
        label: "التطبيقات الحكومية",
        icon: "govapps",
      },
    ),
    (
      "abroad",
      GroupMeta {
        label: "السوريون في الخارج",
        icon: "abroad",
      },
    ),
    (
      "transit",
      GroupMeta {
        label: "ترانزيت",
        icon: "transit",
      },
    ),
    (
      "places",
      GroupMeta {
        label: "مشوار",
        icon: "places",
      },
    ),
    (
      "phonebook",
      GroupMeta {
        label: "دليل الهاتف",
        icon: "phonebook",
      },
    ),
    (
      "polls",
      GroupMeta {
        label: "الاستبيانات",
        icon: "polls",
      },
    ),
    (
      "compass",
      GroupMeta {
        label: "بوصلة سوريا",
        icon: "compass",
      },
    ),
    (
      "promises",
      GroupMeta {
        label: "عداد الوعود",
        icon: "promises",
      },
    ),
    (
      "govtcvs",
      GroupMeta {
        label: "السير الذاتية للمسؤولين",
        icon: "govtcvs",
      },
    ),
    (
      "wildlife",
      GroupMeta {
        label: "الحياة البرية",
        icon: "wild",
      },
    ),
    (
      "users",
      GroupMeta {
        label: "المستخدمون",
        icon: "users",
      },
    ),
    (
      "guesswho",
      GroupMeta {
        label: "لعبة مَنْ هُوَ؟",
        icon: "games",
      },
    ),
    (
      "assets",
      GroupMeta {
        label: "ملفات الاستضافة",
        icon: "assets",
      },
    ),
    (
      "site",
      GroupMeta {
        label: "إعدادات الموقع",
        icon: "site",
      },
    ),
    (
      "civic",
      GroupMeta {
        label: "السجلات المدنية",
        icon: "crossings",
      },
    ),
  ])
}

/// Every known capability id, as a flat list of values.
///
/// Values, not keys: callers (and is_known) search this list, so
/// returning the id => label map would search Arabic labels instead.
pub fn all() -> Vec<&'static str> {
  groups().into_values().flat_map(IndexMap::into_keys).collect()
}

pub fn for_module(module: &str) -> Vec<&'static str> {
  groups().get(module).map(|options| options.keys().copied().collect()).unwrap_or_default()
}

pub fn is_known(permission: &str) -> bool {
  all().iter().any(|known| *known == permission)
}

/// The Arabic label for a capability, or the raw id when unknown.
///
/// Used for audit rows and tool error messages so a human reading the audit
/// trail does not have to memorise the dotted ids.
pub fn label(permission: &str) -> String {
  for options in groups().values() {
    if let Some(label) = options.get(permission) {
      return (*label).to_owned();
    }
  }

  permission.to_owned()
}

// PORT STATUS
//   source:     app/Support/Permissions/PermissionCatalogue.php (321 lines)
//   confidence: high
//   todos:      0
//   notes:      a module of free functions; groups() and group_meta() are IndexMaps in the PHP key order (they serialize as objects), ids and labels are &'static str, label() returns a String
//   review:     0 fixed, 0 rejected
