import type { ColorScheme } from '@/Lib/theme';
import type { Mark } from '@/Domain/newsMap/types';

/**
 * The colours of the map and its drawings, once for each of the two basemaps.
 * A canvas and a map style cannot read the page's tokens, and these belong to
 * the basemap (light or dark), not to one of the site's themes. A triple such as
 * `255,205,97` is used with several opacities.
 */
const night = {
  gold: '255,205,97', red: '255,122,110', ice: '206,216,255', tell: '112,222,200',
  /** Names: behind them, and from strong to quiet. */
  halo: 'rgba(8,8,22,.9)', text: '#fff', soft: 'rgb(206,212,244)', dim: 'rgb(186,194,234)', faint: 'rgb(150,160,206)', dot: 'rgb(150,160,212)', num: 'rgb(255,214,120)',
  /** On a filled mark; edges and fills of marks. */
  on: 'rgb(18,16,44)', edge: '166,176,232', begin: 'rgb(58,42,26)', need: 'rgb(24,28,66)',
  /** What the chosen governorate leaves out. */
  veil: 'rgba(9,9,20,.55)',
  bar: 'rgba(150,158,210,.42)', glow: 1,
  /** Inside a story's drawing. */
  hot: 'rgb(255,246,222)', spark: '255,246,222', bulb: '#fff6de', post: 'rgba(222,228,255,.85)', home: 'rgb(255,214,120)', homeNew: 'rgb(255,248,226)', shut: 'rgba(20,18,30,.9)',
  wave: '235,245,255', pool: '108,176,255', taxi: '150,170,255', dust: '150,150,168', soil: 'rgba(150,120,84,.55)', tree: ['rgb(142,204,150)', 'rgb(118,170,128)'], plane: '#fff',
  lit: ['rgb(112,78,42)', 'rgb(80,54,32)', 'rgb(166,124,68)', 'rgb(255,228,150)'], off: ['rgb(24,24,48)', 'rgb(17,17,37)', 'rgb(36,37,66)', 'rgba(120,128,176,.35)'], dark: 'rgba(10,10,22,.9)',
  /** Syria on the map; how strongly a governorate shows fresh news. */
  inside: '#262d5c', fresh: 0.12, ring: true,
  /** The picture to share. */
  page: '#0e1024', title: '#fff', sub: 'rgb(190,198,238)', quiet: 'rgb(160,168,212)', logo: '/assets/logo-darkmode-v2.svg',
  /** Names of the ground. */
  city: '#eef0ff', town: 'rgb(196,203,240)', quarter: 'rgb(206,212,246)', street: 'rgb(178,186,228)', river: 'rgb(126,180,240)', park: 'rgb(140,205,180)', health: 'rgb(240,176,204)', mark: 'rgb(190,190,250)',
  /** The ground itself: far away, then up close. */
  land: ['#080a17', '#1a1f42'], reserve: ['#090b1a', '#1c4044'], built: ['#0d1022', '#272d59'], water: ['#1b4a7e', '#215590'], stream: ['#2f6aa8', '#3f7fc4'], casing: ['#171a36', '#0f1230'], border: ['#1f2446', '#aab3ea'], raised: ['#3c447f', '#525b9c'],
  cover: '#090b1a', covers: { wood: '#173a37', grass: '#17353a', farmland: '#182b33', wetland: '#16354a', sand: '#2a2833', rock: '#242338', ice: '#3a4470' } as Record<string, string>,
  use: '#0a0c1c', uses: { learn: '#2b2a52', health: '#40284a', grave: '#1b3431', play: '#1c4340', industry: '#26223f', trade: '#272549' } as Record<string, string>,
  road: '#3a4070', roads: { mot: '#a3abdc', trunk: '#949dd2', pri: '#7f88c2', sec: '#646da6', minor: '#474f86', service: '#363d6c', path: '#3b4475' } as Record<string, string>,
  /** The thin edge of small roads, where the basemap would draw a second line. */
  thin: { sec: '#4a528c', minor: '#474f86', service: '#363d6c' } as Record<string, string>,
  air: '#5a639c', rail: '#4d5488',
};

export type Look = typeof night;

const day: Look = {
  gold: '208,122,0', red: '206,46,38', ice: '64,82,186', tell: '0,122,112',
  halo: 'rgba(255,255,255,.92)', text: 'rgb(20,24,58)', soft: 'rgb(46,52,98)', dim: 'rgb(72,80,130)', faint: 'rgb(96,104,150)', dot: 'rgb(96,104,150)', num: 'rgb(146,84,0)',
  on: '#fff', edge: '112,118,160', begin: 'rgb(255,246,226)', need: 'rgb(240,243,255)',
  veil: 'rgba(247,246,241,.72)',
  bar: 'rgba(96,104,150,.34)', glow: 0.62,
  hot: 'rgb(255,176,32)', spark: '255,190,70', bulb: 'rgb(208,122,0)', post: 'rgba(60,66,110,.85)', home: 'rgb(240,158,20)', homeNew: 'rgb(255,196,70)', shut: 'rgba(255,238,236,.95)',
  wave: '255,255,255', pool: '56,132,220', taxi: '88,104,190', dust: '120,120,140', soil: 'rgba(150,112,66,.45)', tree: ['rgb(62,142,78)', 'rgb(104,160,114)'], plane: 'rgb(30,36,84)',
  lit: ['rgb(238,186,104)', 'rgb(212,154,70)', 'rgb(252,216,150)', 'rgb(255,246,214)'], off: ['rgb(236,236,246)', 'rgb(216,218,234)', 'rgb(250,250,255)', 'rgba(112,120,170,.45)'], dark: 'rgba(96,84,110,.75)',
  inside: '#fffefb', fresh: 0.26, ring: false,
  page: '#f7f6f1', title: 'rgb(23,27,46)', sub: 'rgb(72,80,130)', quiet: 'rgb(88,94,132)', logo: '/assets/logo-lightmode-v2.svg',
  city: 'rgb(20,24,58)', town: 'rgb(60,66,110)', quarter: 'rgb(74,64,116)', street: 'rgb(84,88,116)', river: 'rgb(28,98,168)', park: 'rgb(30,112,70)', health: 'rgb(176,38,92)', mark: 'rgb(84,66,160)',
  land: ['#e6e4da', '#f6f5ef'], reserve: ['#e0e5d6', '#d3e8cb'], built: ['#dfddd8', '#e9e7ea'], water: ['#b9d3ea', '#a6caea'], stream: ['#a9c8e4', '#86b4de'], casing: ['#d9d9e2', '#b4b6ca'], border: ['#cfcfd8', '#8d90ac'], raised: ['#dcdae2', '#cfcedc'],
  cover: '#e4e4d9', covers: { wood: '#cbe3c6', grass: '#dbebcf', farmland: '#eceed6', wetland: '#d2e8e2', sand: '#f2e8cf', rock: '#e6e3de', ice: '#ffffff' },
  use: '#e4e4d9', uses: { learn: '#f0e4cc', health: '#f8dce2', grave: '#d2e0cc', play: '#c9e6d2', industry: '#e6e1ea', trade: '#f0e4ea' },
  road: '#c9cad6', roads: { mot: '#ffffff', trunk: '#ffffff', pri: '#ffffff', sec: '#ffffff', minor: '#ffffff', service: '#ffffff', path: '#cfcad8' },
  thin: { sec: '#c4c5d4', minor: '#d0d0dc', service: '#d8d8e2' },
  air: '#c8cbe0', rail: '#a9abc0',
};

export const LOOKS: Record<ColorScheme, Look> = { dark: night, light: day };

/** The colour of a mark, as a triple. */
export const toneOf = (look: Look, mark: Mark): string =>
  ({ open: look.gold, started: look.gold, stopped: look.red, needed: look.ice, announced: look.tell })[mark];
