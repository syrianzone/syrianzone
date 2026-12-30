import { describe, expect, it } from 'vitest'
import { mapFiles, pageFiles } from './savedCity'

describe('the files a saved city needs', () => {
  it('reads the page\'s own code, styles and fonts, and nothing from another site', () => {
    const html = `
      <link rel="canonical" href="https://other.test/transit/city/homs">
      <link rel="modulepreload" as="script" href="https://site.test/build/assets/app-1.js" />
      <link rel="preload" as="font" href="/fonts/plex.woff2" crossorigin>
      <link rel="manifest" href="/manifest.json">
      <script async src="https://other.test/build/tag.js"></script>
      <script type="module" nonce="x" src="https://site.test/build/assets/app-1.js"></script>`
    expect(pageFiles(html, 'https://site.test')).toEqual(['/build/assets/app-1.js', '/fonts/plex.woff2'])
  })

  it('follows the map to everything it imports, once', () => {
    expect(
      mapFiles({
        'resources/js/Pages/Transit/_components/map/TransitMap.tsx': { file: 'assets/TransitMap-1.js', imports: ['_engine.js', '_shared.js'] },
        '_engine.js': { file: 'assets/engine-1.js', css: ['assets/engine-1.css'], imports: ['_shared.js'] },
        '_shared.js': { file: 'assets/shared-1.js', imports: ['_engine.js'] },
        'other.tsx': { file: 'assets/other-1.js' },
      }),
    ).toEqual(['/build/assets/TransitMap-1.js', '/build/assets/engine-1.js', '/build/assets/engine-1.css', '/build/assets/shared-1.js'])
  })
})
