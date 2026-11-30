import raw from '../../../data/abroad-vocabulary.json';

/**
 * Labels of the Syrians-abroad directory, from `resources/data/abroad-vocabulary.json`
 * (the same file the server validates against): who runs a resource, what it
 * is about and which languages it is in. Kinds are listed in the order a
 * country page shows its sections.
 */
export interface AbroadKind {
    key: string;
    /** Section heading on a country page. */
    labelAr: string;
    /** The badge on one resource. */
    badgeAr: string;
}

export const ABROAD_KINDS: AbroadKind[] = raw.kinds.map((kind) => ({
    key: kind.key,
    labelAr: kind.label_ar,
    badgeAr: kind.badge_ar,
}));

export const ABROAD_TOPICS: { key: string; labelAr: string }[] = raw.topics.map((topic) => ({
    key: topic.key,
    labelAr: topic.label_ar,
}));

export const ABROAD_LANGUAGES: { key: string; labelAr: string }[] = raw.languages.map((language) => ({
    key: language.key,
    labelAr: language.label_ar,
}));

export const ABROAD_VERIFIED_VIA: { key: string; labelAr: string }[] = raw.verified_via.map((via) => ({
    key: via.key,
    labelAr: via.label_ar,
}));

export const ABROAD_CHANNELS: string[] = raw.channels.map(String);

const LANGUAGE_LABELS: Record<string, string> = Object.fromEntries(
    raw.languages.map((language) => [language.key, language.label_ar]),
);

const VERIFIED_VIA_LABELS: Record<string, string> = Object.fromEntries(
    raw.verified_via.map((via) => [via.key, via.label_ar]),
);

export function abroadKind(key: string): AbroadKind | undefined {
    return ABROAD_KINDS.find((kind) => kind.key === key);
}

export function abroadTopicLabel(key: string): string {
    return ABROAD_TOPICS.find((topic) => topic.key === key)?.labelAr ?? key;
}

export function abroadLanguageLabel(key: string): string {
    return LANGUAGE_LABELS[key] ?? key;
}

export function abroadVerifiedViaLabel(key: string): string {
    return VERIFIED_VIA_LABELS[key] ?? key;
}
