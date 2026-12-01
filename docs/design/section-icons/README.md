# Section icons

The final drawings of the section icons; the spec is [`ICONS.md`](../../../ICONS.md). Open `set.html` to see them in the home
tiles' markup, light and dark.

- `icons/`: one SVG per section, themed by `--sz-ic-1`, `--sz-ic-2` and `--sz-node`, plus `meta.json` (key, group, label, object).
- `scripts/icons.mjs`: the geometry of every icon and the group table.
- `scripts/build.mjs`: draws the SVGs from the geometry.
- `scripts/check.mjs`: prints each icon's bounds, ink and the clear space around its mark. `compass`, `priorities` and `tierlist`
  report a tight mark on purpose (the mark sits on the needle, the bullseye and the podium).
- `scripts/set.py`: builds `set.html`.
- `scripts/wire.py`: writes the icons into `resources/data/project-icons.json` and the paint token list.
- `scripts/trace-eagle.mjs` and `scripts/trace-map.mjs`: trace the identity eagle and Syria's outline into `eagle.json` and `map.json`.

## Changing an icon

The scripts need `paper` and `paperjs-offset` (`npm i --no-save paper paperjs-offset` in a scratch folder, or link one).

```sh
cd docs/design/section-icons/scripts
node build.mjs ../icons && node check.mjs
python3 set.py ../set.html ../icons
cd ../../../..
python3 docs/design/section-icons/scripts/wire.py . docs/design/section-icons/icons
node scripts/export-module-icons.mjs && npm run og:icons
```
