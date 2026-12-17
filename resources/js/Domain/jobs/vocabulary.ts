import raw from '../../../data/jobs-vocabulary.json';

/**
 * Labels of the jobs section, from `resources/data/jobs-vocabulary.json` (the
 * same file the server sorts and validates against).
 */
export interface JobTerm {
    key: string;
    labelAr: string;
}

const terms = (list: readonly { key: string; label_ar: string }[]): JobTerm[] =>
    list.map((term) => ({ key: term.key, labelAr: term.label_ar }));

const label = (list: readonly JobTerm[], key: string): string =>
    list.find((term) => term.key === key)?.labelAr ?? key;

export const JOB_ORG_TYPES = terms(raw.org_types);
export const JOB_FIELDS = terms(raw.fields);
export const JOB_EMPLOYMENT_TYPES = terms(raw.employment_types);

/** Plural headings of the organisation types, for lists of organisations. */
export const JOB_ORG_TYPE_PLURALS: Record<string, string> = Object.fromEntries(
    raw.org_types.map((type) => [type.key, type.plural_ar]),
);

export const jobOrgTypeLabel = (key: string) => label(JOB_ORG_TYPES, key);
export const jobFieldLabel = (key: string) => label(JOB_FIELDS, key);
export const jobEmploymentTypeLabel = (key: string) => label(JOB_EMPLOYMENT_TYPES, key);
