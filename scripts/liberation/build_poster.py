#!/usr/bin/env python3
"""The first picture of /liberation, shown while the scene loads.

The scene is photographed as it opens, on nothing, so one picture serves every
light theme and one every dark theme. `liberation.css` puts it exactly where the
scene will draw the same thing. Run it again when the opening view, the land or
its colours change, with the site built and running:

    pip install playwright pillow
    python3 scripts/liberation/build_poster.py --base http://127.0.0.1:8000 [--channel chrome]

Writes public/assets/liberation/opening-light.webp and opening-dark.webp.
"""
import argparse
import io
import pathlib

from PIL import Image
from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).resolve().parents[2] / 'public/assets/liberation'
SIDE = 1200
ALONE = """
html, body, main, main *, .liberation-stage { background: transparent !important; }
body > *, .liberation-stage > :not(canvas) { visibility: hidden !important; }
.liberation-stage { --opening-x: 0 !important; --opening-y: 0 !important; position: fixed !important; inset: 0; z-index: 9999; height: 100vh !important; visibility: visible !important; }
.liberation-land { visibility: visible !important; opacity: 1 !important; transition: none !important; }
"""


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--base', default='http://127.0.0.1:8000')
    args.add_argument('--channel', default=None)
    args = args.parse_args()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=args.channel, args=['--ignore-gpu-blocklist'])
        for scheme, theme in (('light', 'limestone'), ('dark', 'dark')):
            # Reduced motion holds the scene at its first moment.
            page = browser.new_page(viewport={'width': SIDE, 'height': SIDE}, reduced_motion='reduce')
            page.add_init_script(f"localStorage.setItem('sz-theme', '{theme}')")
            page.goto(f'{args.base}/liberation')
            page.wait_for_selector('.liberation-stage[data-waiting="false"]', timeout=60000)
            page.add_style_tag(content=ALONE)
            page.wait_for_timeout(1200)
            shot = Image.open(io.BytesIO(page.screenshot(omit_background=True)))
            shot.save(OUT / f'opening-{scheme}.webp', quality=70, alpha_quality=80, method=6)
            print(scheme, shot.getpixel((5, 5)), shot.getbbox(), (OUT / f'opening-{scheme}.webp').stat().st_size)
            page.close()
        browser.close()


if __name__ == '__main__':
    main()
