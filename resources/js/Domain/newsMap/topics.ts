import type { Mark, Story } from './types';
import { isAbroad, type PageLink } from './places';

/**
 * What a reader can care about. `things` are what a story is about, `ministries`
 * the pages of the site that belong to it.
 */
const TOPIC_LIST = [
  { id: 'edu', label: 'التعليم', icon: 'school', things: ['school', 'uni'], ministries: ['education', 'higher-education'] },
  { id: 'health', label: 'الصحة', icon: 'health', things: ['health'], ministries: ['health'] },
  { id: 'water', label: 'المياه', icon: 'water', things: ['water', 'sewage', 'river'], ministries: ['energy'] },
  { id: 'power', label: 'الكهرباء', icon: 'light', things: ['light'], ministries: ['energy'] },
  { id: 'net', label: 'الاتصالات', icon: 'phone', things: ['phone'], ministries: ['communications'] },
  { id: 'roads', label: 'النقل', icon: 'bus', things: ['road', 'bus', 'gate', 'cross', 'port'], ministries: ['transport', 'civil-aviation', 'land-and-sea-ports'] },
  { id: 'homes', label: 'السكن والعودة', icon: 'home', things: ['home', 'rubble', 'mine'], ministries: ['public-works-and-housing', 'emergency-and-disaster-management'] },
  { id: 'living', label: 'المعيشة', icon: 'market', things: ['bread', 'fuel', 'market', 'farm', 'work'], ministries: ['agriculture', 'economy-and-industry'] },
  { id: 'civic', label: 'البيئة والمعالم', icon: 'garden', things: ['garden', 'trees', 'weather'], ministries: ['local-administration', 'culture'] },
  { id: 'office', label: 'المعاملات', icon: 'office', things: ['office'], ministries: ['administrative-development'] },
  { id: 'abroad', label: 'المغتربون', icon: 'consul', things: ['consul'], ministries: ['foreign-affairs'] },
] as const;

export type TopicId = (typeof TOPIC_LIST)[number]['id'];

export interface Topic {
  id: TopicId;
  label: string;
  icon: string;
  things: readonly string[];
  ministries: readonly string[];
}

export const TOPICS: readonly Topic[] = TOPIC_LIST;
export const isTopic = (id: string): id is TopicId => TOPICS.some((topic) => topic.id === id);

/** A flight to Berlin is news of travel, and news for Syrians abroad. */
export const isAbout = (story: Story, topic: Topic) => topic.things.includes(story.thing) || (topic.id === 'abroad' && isAbroad(story));

export const topicsText = (chosen: readonly TopicId[]) =>
  chosen.length > 2 ? `${chosen.length} مجالات` : TOPICS.filter((topic) => chosen.includes(topic.id)).map((topic) => topic.label).join('، ');

export const MARKS: { id: Mark; label: string }[] = [
  { id: 'open', label: 'عاد أو اكتمل' },
  { id: 'started', label: 'بدأ العمل' },
  { id: 'announced', label: 'إعلان' },
  { id: 'stopped', label: 'توقّف أو تحذير' },
  { id: 'needed', label: 'أهالٍ يطالبون' },
];

export const markLabel = (mark: Mark) => MARKS.find((entry) => entry.id === mark)!.label;

/** The ministries with a page on the site, and how a headline names each. */
const MINISTRIES: Record<string, { label: string; said?: string }> = {
  education: { label: 'وزارة التربية والتعليم', said: 'التربية' },
  'higher-education': { label: 'وزارة التعليم العالي', said: 'التعليم العالي' },
  health: { label: 'وزارة الصحة', said: 'الصحة' },
  energy: { label: 'وزارة الطاقة', said: 'الطاقة' },
  communications: { label: 'وزارة الاتصالات', said: 'الاتصالات' },
  transport: { label: 'وزارة النقل', said: 'النقل' },
  'civil-aviation': { label: 'هيئة الطيران المدني' },
  'land-and-sea-ports': { label: 'هيئة المنافذ والجمارك' },
  'public-works-and-housing': { label: 'وزارة الأشغال والإسكان', said: 'الأشغال' },
  'emergency-and-disaster-management': { label: 'وزارة الطوارئ', said: 'الطوارئ' },
  agriculture: { label: 'وزارة الزراعة', said: 'الزراعة' },
  'economy-and-industry': { label: 'وزارة الاقتصاد والصناعة', said: 'الاقتصاد' },
  'local-administration': { label: 'وزارة الإدارة المحلية والبيئة', said: 'الإدارة المحلية' },
  'administrative-development': { label: 'وزارة التنمية الإدارية', said: 'التنمية الإدارية' },
  culture: { label: 'وزارة الثقافة', said: 'الثقافة' },
  awqaf: { label: 'وزارة الأوقاف', said: 'الأوقاف' },
  tourism: { label: 'وزارة السياحة', said: 'السياحة' },
  justice: { label: 'وزارة العدل', said: 'العدل' },
  'social-affairs': { label: 'وزارة الشؤون الاجتماعية', said: 'الشؤون الاجتماعية' },
  finance: { label: 'وزارة المالية', said: 'المالية' },
  'foreign-affairs': { label: 'وزارة الخارجية والمغتربين', said: 'الخارجية' },
  'sports-and-youth': { label: 'وزارة الرياضة والشباب', said: 'الرياضة' },
};

export const MINISTRY_IDS = Object.keys(MINISTRIES);
const ministryLink = (id: string): PageLink => ({ href: `/ministries/${id}`, label: MINISTRIES[id].label });

/** Another country's ministry has the same name: «وزارة الدفاع التركية» is not ours. */
const FOREIGN = '(?! (?:\\S+ ){0,2}(?:التركي|السعودي|القطري|الأردني|العراقي|اللبناني))';

/** The pages of the ministries a headline itself names. */
export function ministriesIn(story: Story): PageLink[] {
  return MINISTRY_IDS.filter((id) => {
    const { said } = MINISTRIES[id];
    return said !== undefined && new RegExp(`(?:وزارتا|وزارتي|وزارة|وزير|وزيرة) ${said}(?![\\u0621-\\u064A])${FOREIGN}`).test(story.title);
  }).map(ministryLink);
}

/** The pages of the ministries that belong to one or two chosen subjects. */
export function ministriesOf(chosen: readonly TopicId[]): PageLink[] {
  if (chosen.length > 2) return [];
  return [...new Set(TOPICS.filter((topic) => chosen.includes(topic.id)).flatMap((topic) => topic.ministries))].map(ministryLink);
}
