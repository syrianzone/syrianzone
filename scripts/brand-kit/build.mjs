// Generates the Syrian Zone («المدار») Brand Kit archive at:
//   public/downloads/syrianzone-brand-kit.zip
//
// Usage:
//   node scripts/brand-kit/build.mjs
//
// Single source of truth:
//   - Vector artwork paths are parsed from resources/js/Components/brand/Logo.tsx
//   - Colour tokens are parsed from resources/css/app.css + resources/data/themes.json
//   - PNGs are rasterised with @resvg/resvg-wasm (same engine as scripts/og/)

import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import JSZip from 'jszip'

const require = createRequire(import.meta.url)
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT_ZIP = join(ROOT, 'public', 'downloads', 'syrianzone-brand-kit.zip')

const MADAR_THEME_IDS = ['nili', 'nili-night', 'qashani', 'qashani-night', 'limestone', 'basalt']

const TOKEN_MAP = {
  '--background': 'background',
  '--foreground': 'foreground',
  '--card': 'card',
  '--muted': 'muted',
  '--muted-foreground': 'mutedForeground',
  '--secondary': 'secondary',
  '--border': 'border',
  '--primary': 'primary',
  '--primary-foreground': 'primaryForeground',
  '--sz-orbit': 'orbit',
  '--sz-bowl': 'bowl',
  '--sz-node': 'node',
  '--destructive': 'destructive',
  '--success': 'success',
  '--warning': 'warning',
  '--info': 'info',
}

function hslToRgb(h, s, l) {
  s /= 100
  l /= 100
  const k = (n) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const channel = (n) => Math.round((l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))) * 255)
  return [channel(0), channel(8), channel(4)]
}

function rgbToHex(r, g, b) {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

function parseHslToken(value) {
  const match = value.match(/^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/)
  if (!match) return null
  const h = Number(match[1])
  const s = Number(match[2])
  const l = Number(match[3])
  const [r, g, b] = hslToRgb(h, s, l)
  return {
    hex: rgbToHex(r, g, b),
    hsl: `${h} ${s}% ${l}%`,
    rgb: `rgb(${r}, ${g}, ${b})`,
  }
}

function declarations(css, selector) {
  const found = {}
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = rule[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((p) => p.trim()).join(',')
    if (sel !== selector) continue
    for (const decl of rule[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      found[decl[1]] = decl[2].trim()
    }
  }
  return found
}

function readMadarThemes() {
  const css = readFileSync(join(ROOT, 'resources', 'css', 'app.css'), 'utf8')
  const themesMeta = JSON.parse(readFileSync(join(ROOT, 'resources', 'data', 'themes.json'), 'utf8')).themes
  const metaById = new Map(themesMeta.map((t) => [t.id, t]))

  const root = declarations(css, ':root')
  const darkShared = declarations(css, '[data-scheme="dark"]')

  const result = {}
  for (const id of MADAR_THEME_IDS) {
    const meta = metaById.get(id)
    if (!meta) throw new Error(`Missing theme metadata for ${id}`)
    const block = declarations(css, `[data-theme="${id}"]`)
    const merged = meta.isDark ? { ...root, ...darkShared, ...block } : { ...root, ...block }
    const tokens = {}
    for (const [cssVar, key] of Object.entries(TOKEN_MAP)) {
      const parsed = merged[cssVar] ? parseHslToken(merged[cssVar]) : null
      if (!parsed) throw new Error(`Missing or invalid HSL token ${cssVar} in theme ${id}`)
      tokens[key] = parsed
    }
    result[id] = {
      id,
      nameAr: meta.nameAr,
      nameEn: meta.nameEn,
      isDark: meta.isDark,
      tokens,
    }
  }
  return result
}

function readLogoParts() {
  const src = readFileSync(join(ROOT, 'resources', 'js', 'Components', 'brand', 'Logo.tsx'), 'utf8')
  const extract = (key) => {
    const match = src.match(new RegExp(`${key}:\\s*"([^"]+)"`))
    if (!match) throw new Error(`Could not extract ${key} from Logo.tsx`)
    return match[1]
  }
  return {
    viewBox: extract('viewBox'),
    ink: extract('ink'),
    orbit: extract('orbit'),
    bowl: extract('bowl'),
    node: extract('node'),
  }
}

function buildLockupSvg(parts, colors, { width = 500, height = 181 } = {}) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${parts.viewBox}" width="${width}" height="${height}" role="img" aria-label="المساحة السورية — Syrian Zone">`,
    `  <path d="${parts.ink}" fill="${colors.ink}"/>`,
    `  <path d="${parts.orbit}" fill="${colors.orbit}"/>`,
    `  <path d="${parts.bowl}" fill="${colors.bowl}"/>`,
    `  <path d="${parts.node}" fill="${colors.node}"/>`,
    `</svg>`,
    '',
  ].join('\n')
}

// Mark bounding box in Logo.tsx is x: 324.8..499.9 (w=175.1, cx=412.35), y: 0..181.2 (h=181.2, cy=90.6).
// Square viewBox centered on (412.35, 90.6) with slight breathing room:
const MARK_VIEWBOX = '318.75 -3 187.2 187.2'

function buildMarkSvg(parts, colors, { size = 512 } = {}) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEWBOX}" width="${size}" height="${size}" role="img" aria-label="رمز المدار — المساحة السورية">`,
    `  <path d="${parts.orbit}" fill="${colors.orbit}"/>`,
    `  <path d="${parts.bowl}" fill="${colors.bowl}"/>`,
    `  <path d="${parts.node}" fill="${colors.node}"/>`,
    `</svg>`,
    '',
  ].join('\n')
}

function buildAvatarSvg(parts, { bg, orbit, bowl, node }) {
  // 1024x1024 canvas with the mark centered at ~62% height (635px)
  const scale = 635 / 187.2
  const tx = (1024 - 187.2 * scale) / 2 - 318.75 * scale
  const ty = (1024 - 187.2 * scale) / 2 - (-3) * scale
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">`,
    `  <rect width="1024" height="1024" fill="${bg}"/>`,
    `  <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(4)})">`,
    `    <path d="${parts.orbit}" fill="${orbit}"/>`,
    `    <path d="${parts.bowl}" fill="${bowl}"/>`,
    `    <path d="${parts.node}" fill="${node}"/>`,
    `  </g>`,
    `</svg>`,
  ].join('\n')
}

function buildBannerSvg(parts, { bg, border, ink, muted, orbit, bowl, node }) {
  // 1500x500 social header (X / GitHub / YouTube banner)
  const logoW = 680
  const scale = logoW / 499.9
  const logoH = 181.2 * scale
  const tx = (1500 - logoW) / 2
  const ty = (500 - logoH) / 2 - 18
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 500" width="1500" height="500">`,
    `  <rect width="1500" height="500" fill="${bg}"/>`,
    `  <rect x="28" y="28" width="1444" height="444" rx="20" fill="none" stroke="${border}" stroke-width="2"/>`,
    `  <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(4)})">`,
    `    <path d="${parts.ink}" fill="${ink}"/>`,
    `    <path d="${parts.orbit}" fill="${orbit}"/>`,
    `    <path d="${parts.bowl}" fill="${bowl}"/>`,
    `    <path d="${parts.node}" fill="${node}"/>`,
    `  </g>`,
    `  <text x="750" y="422" text-anchor="middle" font-family="IBM Plex Sans Arabic" font-size="24" font-weight="400" fill="${muted}" letter-spacing="1">syrian.zone</text>`,
    `</svg>`,
  ].join('\n')
}

function buildOgDefaultSvg(parts, { bg, border, ink, muted, orbit, bowl, node }) {
  // 1200x630 Open Graph default card
  const logoW = 640
  const scale = logoW / 499.9
  const logoH = 181.2 * scale
  const tx = (1200 - logoW) / 2
  const ty = 152
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">`,
    `  <rect width="1200" height="630" fill="${bg}"/>`,
    `  <rect x="32" y="32" width="1136" height="566" rx="24" fill="none" stroke="${border}" stroke-width="2"/>`,
    `  <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(4)})">`,
    `    <path d="${parts.ink}" fill="${ink}"/>`,
    `    <path d="${parts.orbit}" fill="${orbit}"/>`,
    `    <path d="${parts.bowl}" fill="${bowl}"/>`,
    `    <path d="${parts.node}" fill="${node}"/>`,
    `  </g>`,
    `  <text x="600" y="${Math.round(ty + logoH + 64)}" text-anchor="middle" font-family="IBM Plex Sans Arabic" font-size="30" font-weight="700" fill="${ink}">أدوات رقمية وبيانات مفتوحة للمجتمع السوري</text>`,
    `  <text x="600" y="${Math.round(ty + logoH + 110)}" text-anchor="middle" font-family="IBM Plex Sans Arabic" font-size="22" font-weight="400" fill="${muted}" letter-spacing="1">syrian.zone</text>`,
    `</svg>`,
  ].join('\n')
}

function buildBrandGuideMd(themes) {
  const nili = themes['nili'].tokens
  const niliNight = themes['nili-night'].tokens
  return `# المساحة السورية (Syrian Zone) — دليل الهوية البصرية «المدار»
# Syrian Zone ("Al-Madar") — Brand Kit & Usage Guide

> **ملاحظة مهمّة:** هذه الحزمة تخصّ **الهوية البصرية لمنصة المساحة السورية (Syrian Zone)** فقط، وهي منفصلة عن الهوية البصرية الوطنية للجمهورية العربية السورية المتاحة في [syrian.zone/syid](https://syrian.zone/syid).
>
> **Note:** This kit is for the **Syrian Zone platform ("Al-Madar")** identity, distinct from the official Syrian National Visual Identity at [syrian.zone/syid](https://syrian.zone/syid).

---

## 1. محتويات الحزمة · Package Contents

- \`logos/\` — الشعار الكامل (الكلمة + رمز المدار) بصيغتي SVG وPNG (عرض 1600px):
  - \`logo-lockup-light.{svg,png}\` — للخلفيات الفاتحة (نيلي)
  - \`logo-lockup-dark.{svg,png}\` — للخلفيات الداكنة (ليل نيلي)
  - \`logo-lockup-mono-dark.{svg,png}\` — أحادي اللون داكن
  - \`logo-lockup-mono-white.{svg,png}\` — أحادي اللون أبيض
- \`marks/\` — رمز «المدار» المستقل بصيغتي SVG وPNG (1024×1024):
  - \`mark-light.{svg,png}\`، \`mark-dark.{svg,png}\`، \`mark-mono-dark.{svg,png}\`، \`mark-mono-white.{svg,png}\`
- \`social/\` — قوالب جاهزة للمنصات الاجتماعية:
  - \`avatar-light-1024.png\` و \`avatar-dark-1024.png\` (1024×1024)
  - \`banner-light-1500x500.png\` و \`banner-dark-1500x500.png\` (1500×500)
  - \`og-default-1200x630.png\` (1200×630)
- \`tokens.json\` — جميع رموز الألوان (HEX / HSL / RGB) للوحات «المدار» الستّ ومواصفات الخطوط.

---

## 2. الألوان الأساسية · Primary Palette (Nili / Nili Night)

| الدور · Role | نيلي (فاتح) · Light | ليل نيلي (داكن) · Dark |
|---|---|---|
| الخلفية · Background | \`${nili.background.hex}\` | \`${niliNight.background.hex}\` |
| النص الأساسي · Foreground / Ink | \`${nili.foreground.hex}\` | \`${niliNight.foreground.hex}\` |
| الأساسي / المدار · Primary / Orbit | \`${nili.orbit.hex}\` | \`${niliNight.orbit.hex}\` |
| الوعاء الداخلي · Inner Bowl | \`${nili.bowl.hex}\` | \`${niliNight.bowl.hex}\` |
| العقد الذهبية · Saffron Nodes | \`${nili.node.hex}\` | \`${niliNight.node.hex}\` |

اللوحات الإضافية (قاشاني / قاشاني ليلي / حجر كلسي / بازلت) متوفرة كاملة في \`tokens.json\`.

---

## 3. الخطوط · Typography

- **العناوين والعرض (Display):** \`Beiruti\` (أوزان 700–800)
- **النصوص والواجهات (UI & Body):** \`IBM Plex Sans Arabic\` (أوزان 400، 500، 600، 700)
- **الأرقام:** الأرقام الغربية القياسية (\`0 1 2 3 4 5 6 7 8 9\`) في جميع الواجهات والبيانات.

---

## 4. إرشادات الاستخدام · Usage Guidelines

- **المساحة الآمنة (Clear Space):** اترك هامشاً خالياً حول الشعار لا يقل عن نصف ارتفاع رمز المدار (\`0.5×\`).
- **الحد الأدنى للحجم (Minimum Size):** لا يقل عرض الشعار الكامل عن \`96px\` رقمياً، ولا يقل الرمز المستقل عن \`20px\`.
- **التباين:** استعمل النسخة الفاتحة (\`*-light\`) على الخلفيات الفاتحة فقط، والداكنة (\`*-dark\`) على الخلفيات الداكنة، أو النسخ الأحادية (\`*-mono-*\`) عند الطباعة بلون واحد.
- **ممنوع:** لا تقم بتشويه أبعاد الشعار، أو تغيير ترتيب طبقات الرمز، أو إضافة ظلال وتدرجات غير معتمدة.

---

## 5. الترخيص · License

تُتاح هذه الملفات بموجب رخصة **MIT License** الخاصة بمشروع المساحة السورية ([github.com/syrianzone/syrianzone](https://github.com/syrianzone/syrianzone)).
`
}

async function main() {
  const parts = readLogoParts()
  const themes = readMadarThemes()

  const nili = themes['nili'].tokens
  const niliNight = themes['nili-night'].tokens

  await initWasm(readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')))
  const fontDir = join(ROOT, 'scripts', 'answers-card', 'fonts')
  const fontBuffers = [
    readFileSync(join(fontDir, 'IBMPlexSansArabic-Regular.ttf')),
    readFileSync(join(fontDir, 'IBMPlexSansArabic-Bold.ttf')),
  ]
  const resvgOpts = {
    font: {
      fontBuffers,
      loadSystemFonts: false,
      defaultFontFamily: 'IBM Plex Sans Arabic',
    },
  }

  const renderPng = (svg, fitTo) => {
    const resvg = new Resvg(svg, fitTo ? { ...resvgOpts, fitTo } : resvgOpts)
    try {
      return Buffer.from(resvg.render().asPng())
    } finally {
      resvg.free()
    }
  }

  const zip = new JSZip()
  const root = zip.folder('syrianzone-brand-kit')

  // 1. Lockups (SVG + 1600px wide PNG)
  const lockupVariants = [
    {
      name: 'logo-lockup-light',
      colors: { ink: nili.foreground.hex, orbit: nili.orbit.hex, bowl: nili.bowl.hex, node: nili.node.hex },
    },
    {
      name: 'logo-lockup-dark',
      colors: { ink: niliNight.foreground.hex, orbit: niliNight.orbit.hex, bowl: niliNight.bowl.hex, node: niliNight.node.hex },
    },
    {
      name: 'logo-lockup-mono-dark',
      colors: { ink: nili.foreground.hex, orbit: nili.foreground.hex, bowl: nili.foreground.hex, node: nili.foreground.hex },
    },
    {
      name: 'logo-lockup-mono-white',
      colors: { ink: '#FFFFFF', orbit: '#FFFFFF', bowl: '#FFFFFF', node: '#FFFFFF' },
    },
  ]

  for (const v of lockupVariants) {
    const svg = buildLockupSvg(parts, v.colors)
    root.file(`logos/${v.name}.svg`, svg)
    root.file(`logos/${v.name}.png`, renderPng(svg, { mode: 'width', value: 1600 }))
  }

  // 2. Marks (SVG + 1024x1024 PNG)
  const markVariants = [
    {
      name: 'mark-light',
      colors: { orbit: nili.orbit.hex, bowl: nili.bowl.hex, node: nili.node.hex },
    },
    {
      name: 'mark-dark',
      colors: { orbit: niliNight.orbit.hex, bowl: niliNight.bowl.hex, node: niliNight.node.hex },
    },
    {
      name: 'mark-mono-dark',
      colors: { orbit: nili.foreground.hex, bowl: nili.foreground.hex, node: nili.foreground.hex },
    },
    {
      name: 'mark-mono-white',
      colors: { orbit: '#FFFFFF', bowl: '#FFFFFF', node: '#FFFFFF' },
    },
  ]

  for (const v of markVariants) {
    const svg = buildMarkSvg(parts, v.colors)
    root.file(`marks/${v.name}.svg`, svg)
    root.file(`marks/${v.name}.png`, renderPng(svg, { mode: 'width', value: 1024 }))
  }

  // 3. Social & OG templates
  root.file(
    'social/avatar-light-1024.png',
    renderPng(buildAvatarSvg(parts, { bg: nili.background.hex, orbit: nili.orbit.hex, bowl: nili.bowl.hex, node: nili.node.hex })),
  )
  root.file(
    'social/avatar-dark-1024.png',
    renderPng(buildAvatarSvg(parts, { bg: niliNight.background.hex, orbit: niliNight.orbit.hex, bowl: niliNight.bowl.hex, node: niliNight.node.hex })),
  )
  root.file(
    'social/banner-light-1500x500.png',
    renderPng(buildBannerSvg(parts, {
      bg: nili.background.hex,
      border: nili.border.hex,
      ink: nili.foreground.hex,
      muted: nili.mutedForeground.hex,
      orbit: nili.orbit.hex,
      bowl: nili.bowl.hex,
      node: nili.node.hex,
    })),
  )
  root.file(
    'social/banner-dark-1500x500.png',
    renderPng(buildBannerSvg(parts, {
      bg: niliNight.background.hex,
      border: niliNight.border.hex,
      ink: niliNight.foreground.hex,
      muted: niliNight.mutedForeground.hex,
      orbit: niliNight.orbit.hex,
      bowl: niliNight.bowl.hex,
      node: niliNight.node.hex,
    })),
  )
  root.file(
    'social/og-default-1200x630.png',
    renderPng(buildOgDefaultSvg(parts, {
      bg: nili.background.hex,
      border: nili.border.hex,
      ink: nili.foreground.hex,
      muted: nili.mutedForeground.hex,
      orbit: nili.orbit.hex,
      bowl: nili.bowl.hex,
      node: nili.node.hex,
    })),
  )

  // 4. Design tokens JSON
  const tokensDoc = {
    brand: {
      nameAr: 'المساحة السورية',
      nameEn: 'Syrian Zone',
      identity: 'Al-Madar (المدار)',
      url: 'https://syrian.zone',
      license: 'MIT',
    },
    typography: {
      display: {
        family: 'Beiruti',
        weights: [700, 800],
      },
      body: {
        family: 'IBM Plex Sans Arabic',
        weights: [400, 500, 600, 700],
      },
      numerals: 'Western Latin (0123456789)',
    },
    themes,
  }
  root.file('tokens.json', `${JSON.stringify(tokensDoc, null, 2)}\n`)

  // 5. Bilingual brand guide
  root.file('BRAND-GUIDE.md', buildBrandGuideMd(themes))

  // Deterministic ZIP timestamps for clean git diffs
  const fixedDate = new Date('2026-01-01T00:00:00Z')
  zip.forEach((_relPath, file) => {
    file.date = fixedDate
  })

  mkdirSync(dirname(OUT_ZIP), { recursive: true })
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  })
  writeFileSync(OUT_ZIP, buffer)

  const kb = (statSync(OUT_ZIP).size / 1024).toFixed(1)
  console.log(`wrote ${OUT_ZIP} (${kb} KB)`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
