/** The glaze of each file: a `--tile-*` token of resources/css/app.css. */
const TOPIC_TILES: Record<string, TileName> = {
  economy: 'saffron',
  justice: 'indigo',
  housing: 'brick',
  security: 'olive',
  politics: 'aubergine',
  digital: 'turquoise',
};

type TileName = keyof typeof PICTURE_TILES;

/** The same tokens as hex, light then dark, for a saved picture, which is drawn from inline colours. */
const PICTURE_TILES = {
  saffron: ['#b57d08', '#c6911c'],
  indigo: ['#3d4db0', '#6474e8'],
  brick: ['#803734', '#d65856'],
  olive: ['#5c6e02', '#548300'],
  aubergine: ['#955896', '#ab52aa'],
  turquoise: ['#1e9e9d', '#2da8a9'],
} as const;

const tileName = (topicId: string): TileName => TOPIC_TILES[topicId] ?? 'saffron';

export const tileToken = (topicId: string): string => `--tile-${tileName(topicId)}`;

export const tileColor = (topicId: string): string => `hsl(var(${tileToken(topicId)}))`;

export const pictureTile = (topicId: string, isDark: boolean): string => PICTURE_TILES[tileName(topicId)][isDark ? 1 : 0];
