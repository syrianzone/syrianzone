//! Enriches `/phonebook` with verified national emergency `ContactPoint` entries
//! and `FAQPage` structured data, while deriving all page tags from `seo.json`.

use serde_json::{Value, json};

use crate::config::seo::Seo;
use crate::support::seo::preview::preview::Preview;
use crate::support::seo::seo_meta::{self, SeoRequest};

/// PORT NOTE: PHP `array{number: string, name_ar: string, contact_type: string}`.
struct NationalShortcode {
  number: &'static str,
  name_ar: &'static str,
  contact_type: &'static str,
}

/// Verified official Syrian national 3-digit emergency and service shortcodes.
const NATIONAL_SHORTCODES: &[NationalShortcode] = &[
  NationalShortcode {
    number: "110",
    name_ar: "الإسعاف السريع والطوارئ الصحية",
    contact_type: "emergency",
  },
  NationalShortcode {
    number: "112",
    name_ar: "شرطة النجدة",
    contact_type: "emergency",
  },
  NationalShortcode {
    number: "113",
    name_ar: "الإطفاء والدفاع المدني",
    contact_type: "emergency",
  },
  NationalShortcode {
    number: "115",
    name_ar: "شرطة المرور وحوادث السير",
    contact_type: "emergency",
  },
  NationalShortcode {
    number: "130",
    name_ar: "عمليات الأمن الداخلي للبلاغات الأمنية",
    contact_type: "emergency",
  },
  NationalShortcode {
    number: "133",
    name_ar: "الهلال الأحمر العربي السوري",
    contact_type: "emergency",
  },
  NationalShortcode {
    number: "188",
    name_ar: "الإبلاغ عن حرائق الغابات والأحراج (مجاني)",
    contact_type: "emergency",
  },
  NationalShortcode {
    number: "119",
    name_ar: "شكاوى التموين وحماية المستهلك (مجاني)",
    contact_type: "customer service",
  },
];

pub async fn resolve(_request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>> {
  if path != "/phonebook" {
    return Ok(None);
  }

  let Some(fixed) = seo_meta::fixed_page("/phonebook")? else {
    return Ok(None);
  };

  let base = {
    let config = laravel::config();
    let seo = config.section::<Seo>();

    seo.base_url.trim_end_matches('/').to_owned()
  };
  let canonical_url = format!("{base}/phonebook");

  Ok(Some(Preview {
    title: fixed.title,
    description: fixed.description,
    canonical_path: fixed.canonical_path,
    image: fixed.image,
    r#type: fixed.r#type,
    noindex: fixed.noindex,
    schema: fixed.schema,
    parent: fixed.parent,
    share_path: fixed.share_path,
    share_title: fixed.share_title,
    published: fixed.published,
    modified: fixed.modified,
    main_entity: fixed.main_entity,
    extra_graph: vec![emergency_contacts_entity(&canonical_url), faq_entity(&canonical_url)],
    breadcrumb_label: fixed.breadcrumb_label,
    parents: fixed.parents,
  }))
}

/// Build a Schema.org `GovernmentOrganization` node carrying the verified
/// Syrian national 3-digit emergency and service `ContactPoint` entries.
fn emergency_contacts_entity(canonical_url: &str) -> Value {
  let contact_points: Vec<Value> = NATIONAL_SHORTCODES
    .iter()
    .map(|item| {
      json!({
        "@type": "ContactPoint",
        "contactType": item.contact_type,
        "name": item.name_ar,
        "telephone": item.number,
        "areaServed": "SY",
        "availableLanguage": ["ar"],
      })
    })
    .collect();

  json!({
    "@type": "GovernmentOrganization",
    "@id": format!("{canonical_url}#emergency-contacts"),
    "name": "أرقام الطوارئ والشكاوى الموحّدة في سوريا",
    "url": canonical_url,
    "areaServed": {
      "@type": "Country",
      "name": "الجمهورية العربية السورية",
      "alternateName": "Syria",
    },
    "contactPoint": contact_points,
  })
}

/// Build a Schema.org `FAQPage` node answering top emergency shortcode queries.
fn faq_entity(canonical_url: &str) -> Value {
  // (q, a)
  let items: [(&str, &str); 4] = [
    (
      "ما هو رقم الشرطة في سوريا؟",
      "رقم شرطة النجدة في سوريا هو 112، ورقم شرطة المرور وحوادث السير هو 115، ورقم عمليات الأمن الداخلي للبلاغات الأمنية هو 130. تعمل هذه الأرقام على مدار الساعة في جميع المحافظات السورية.",
    ),
    (
      "ما هو رقم الإسعاف والطوارئ في سوريا؟",
      "رقم الإسعاف السريع والطوارئ الصحية في سوريا هو 110، ورقم الهلال الأحمر العربي السوري هو 133. كما يمكن التواصل مع شرطة النجدة على الرقم 112 والإطفاء والدفاع المدني على الرقم 113.",
    ),
    (
      "ما هو رقم الدفاع المدني والإطفاء في سوريا؟",
      "رقم الإطفاء والدفاع المدني الموحّد في سوريا هو 113 على مدار الساعة للحرائق وحالات الإنقاذ والطوارئ، وللإبلاغ عن حرائق الغابات والأحراج يُخصَّص الرقم المجاني 188.",
    ),
    (
      "ما هو رقم شكاوى التموين وحماية المستهلك وحرائق الغابات؟",
      "الرقم المجاني الموحّد لشكاوى التموين وحماية المستهلك في سوريا هو 119، والرقم المجاني للإبلاغ عن حرائق الغابات والأحراج هو 188، إضافة إلى أرقام الجهات الخدمية وخطوط الواتساب الرسمية في المحافظات داخل الدليل.",
    ),
  ];

  let questions: Vec<Value> = items
    .iter()
    .map(|(q, a)| {
      json!({
        "@type": "Question",
        "name": q,
        "acceptedAnswer": {
          "@type": "Answer",
          "text": a,
        },
      })
    })
    .collect();

  json!({
    "@type": "FAQPage",
    "@id": format!("{canonical_url}#faq"),
    "mainEntity": questions,
  })
}

// PORT STATUS
//   source:     app/Support/Seo/Preview/Resolvers/PhonebookPreview.php (179 lines)
//   confidence: high
//   todos:      0
//   notes:      module with the resolver contract of inertia.md section 6; seo_meta::fixed_page(path: &str) -> laravel::Result<Option<Preview>> is sync (seo_meta.rs of the same wave), so the call is seo_meta::fixed_page("/phonebook")? with no await; NATIONAL_SHORTCODES is a const slice of a private struct with the PHP keys; the PHP call named every Preview field, so every field but extra_graph comes from the fixed page, and extra_graph holds the two entities of this file
//   review:     1 fixed, 0 rejected
