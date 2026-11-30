export interface Website {
    id: string;
    name: string;
    url: string;
    type: string;
    description: string;
    tags?: string[];
    icon_url?: string | null;
}
