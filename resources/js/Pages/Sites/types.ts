export type WebsiteSource = 'site' | 'official_entity' | 'gov_app';

export interface Website {
    id: string;
    name: string;
    url: string;
    type: string;
    description: string;
    tags?: string[];
    icon_url?: string | null;
    source?: WebsiteSource;
    source_id?: string;
}
