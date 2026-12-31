export interface PhonebookCategory {
    id: string;
    label_ar: string;
    label_en: string;
    icon?: string | null;
    order_column?: number;
    is_active?: boolean;
}

/**
 * A phonebook row. The public page receives the category flattened
 * (`category_ar`/`category_en`); the admin listing carries `category_id` and
 * the nested category it edits by.
 */
export interface PhonebookEntry {
    id: string;
    category_id?: string;
    category_ar?: string;
    category_en?: string;
    governorate_id?: string | null;
    official_entity_id?: string | null;
    name_ar: string;
    name_en?: string | null;
    number: string;
    is_whatsapp: boolean;
    source_url?: string | null;
    /** Admin listings only. */
    order_column?: number;
    is_active?: boolean;
    category?: PhonebookCategory | null;
}

export interface PhonebookEntryPayload {
    id?: string;
    category_id: string;
    governorate_id?: string | null;
    official_entity_id?: string | null;
    name_ar: string;
    name_en?: string | null;
    number: string;
    is_whatsapp?: boolean;
    source_url?: string | null;
    is_active?: boolean;
}
