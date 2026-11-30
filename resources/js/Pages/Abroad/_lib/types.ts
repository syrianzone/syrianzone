/** Mirrors `App\Services\Abroad\AbroadDirectory` (the Inertia props and the public API). */
export interface AbroadCountry {
    slug: string;
    iso2: string;
    name_ar: string;
    name_en: string;
    resource_count: number;
    mission_count: number;
}

export interface AbroadChannel {
    platform: string;
    url: string;
}

export interface AbroadResource {
    slug: string;
    country: string | null;
    kind: string;
    name_ar: string;
    name_original: string | null;
    /** BCP 47 language of `name_original`. */
    name_original_lang: string | null;
    publisher: string | null;
    url: string;
    languages: string[];
    topics: string[];
    description_ar: string;
    channels: AbroadChannel[];
    internal_path: string | null;
    sensitive: boolean;
    source_url: string;
    /** YYYY-MM-DD */
    verified_at: string;
    verified_via: string;
}
