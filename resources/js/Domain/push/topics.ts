import raw from '../../../data/push-topics.json';

export interface PushTopic {
    id: string;
    title: string;
    description: string;
    /** The section the topic is about. */
    href: string;
}

/** What a visitor can follow. `resources/data/push-topics.json`, which PHP validates against. */
export const PUSH_TOPICS: PushTopic[] = raw;
