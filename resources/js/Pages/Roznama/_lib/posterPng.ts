/**
 * The poster as a PNG. An SVG drawn into a canvas sees neither the page's
 * tokens nor its fonts, so both are written into it first.
 */
const WIDTH = 2400;
const HEIGHT = 3394;

const FONTS = [
  { family: 'IBM Plex Sans Arabic', weight: '400', url: '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-regular.woff2' },
  { family: 'IBM Plex Sans Arabic', weight: '700', url: '/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-bold.woff2' },
  { family: 'Beiruti', weight: '700 800', url: '/fonts/beiruti/Beiruti-VariableFont_wght.woff2' },
];

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('font'));
    reader.readAsDataURL(blob);
  });
}

let fontCss: Promise<string> | null = null;
function embeddedFonts(): Promise<string> {
  fontCss ??= Promise.all(
    FONTS.map(async ({ family, weight, url }) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`font ${response.status}`);
      return `@font-face{font-family:'${family}';font-weight:${weight};src:url(${await readAsDataUrl(await response.blob())}) format('woff2')}`;
    }),
  ).then((rules) => rules.join(''));
  // A failed load must not be remembered.
  fontCss.catch(() => { fontCss = null; });
  return fontCss;
}

/** `var(--x)` replaced by its value in one of the brand themes, whatever theme the page shows. */
function resolveTokens(markup: string, themeId: string): string {
  const probe = document.createElement('div');
  probe.className = 'yw';
  probe.dataset.theme = themeId;
  probe.dataset.scheme = themeId.endsWith('-night') ? 'dark' : 'light';
  probe.hidden = true;
  document.body.append(probe);
  const style = getComputedStyle(probe);
  // Replace CSS variables only inside SVG tags/attributes, never inside text nodes.
  const resolved = markup.replace(/<[^>]+>/g, (tag) =>
    tag.replace(/var\((--[\w-]+)\)/g, (_, token: string) => style.getPropertyValue(token).trim()),
  );
  probe.remove();
  return resolved;
}

export async function renderPosterPng(markup: string, themeId: string, filename: string): Promise<File> {
  const fonts = await embeddedFonts();
  const source = resolveTokens(markup, themeId)
    .replace(/^<svg /, `<svg width="${WIDTH}" height="${HEIGHT}" `)
    .replace(/^(<svg[^>]*>)/, (open) => `${open}<style>${fonts}</style>`);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  // Safari paints embedded fonts only on the second pass.
  context.drawImage(image, 0, 0, WIDTH, HEIGHT);
  await new Promise((resolve) => setTimeout(resolve, 150));
  context.drawImage(image, 0, 0, WIDTH, HEIGHT);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('canvas');
  return new File([blob], filename, { type: 'image/png' });
}
