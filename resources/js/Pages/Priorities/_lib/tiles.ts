/** The glaze of each file: a `--tile-*` token of resources/css/app.css. */
const TOPIC_TILES: Record<string, string> = {
  economy: 'saffron',
  justice: 'indigo',
  housing: 'brick',
  security: 'olive',
  politics: 'aubergine',
  digital: 'turquoise',
};

export const tileToken = (topicId: string): string => `--tile-${TOPIC_TILES[topicId] ?? 'saffron'}`;

export const tileColor = (topicId: string): string => `hsl(var(${tileToken(topicId)}))`;
