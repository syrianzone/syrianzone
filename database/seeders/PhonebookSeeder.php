<?php

namespace Database\Seeders;

use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Services\Phonebook\PhonebookCache;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Schema;

class PhonebookSeeder extends Seeder
{
    public const VERIFIED_PATH = 'data/phonebook_verified.json';

    public function run(): void
    {
        if (PhonebookCategory::count() > 0 && PhonebookEntry::count() > 0) {
            return;
        }

        if (! self::seedVerified()) {
            $this->seedDefault();
        }

        // A read before seeding cached the empty directory; drop it so the
        // page, the API and the MCP tools see the new rows straight away.
        PhonebookCache::forget();
    }

    /**
     * Load the forensically verified Syrian phonebook dataset from `resources/data/phonebook_verified.json`.
     *
     * @return array{
     *     categories?: list<array<string, mixed>>,
     *     entries?: list<array<string, mixed>>,
     *     deactivated_legacy_categories?: list<string>,
     *     deactivated_legacy_entries?: list<array{id: string, legacy_number: string}>
     * }
     */
    public static function loadVerifiedDataset(): array
    {
        $path = resource_path(self::VERIFIED_PATH);
        if (! is_file($path)) {
            return [];
        }

        $decoded = json_decode((string) file_get_contents($path), true);

        return is_array($decoded) ? $decoded : [];
    }

    /**
     * Seed an empty phonebook directly from the verified primary-source JSON dataset
     * without external network calls.
     */
    public static function seedVerified(): bool
    {
        if (! Schema::hasTable('phonebook_categories') || ! Schema::hasTable('phonebook_entries')) {
            return false;
        }

        $dataset = self::loadVerifiedDataset();
        $categories = $dataset['categories'] ?? [];
        $entries = $dataset['entries'] ?? [];

        if (! is_array($categories) || $categories === [] || ! is_array($entries) || $entries === []) {
            return false;
        }

        self::upsertVerifiedRows($categories, $entries);
        PhonebookCache::forget();

        return true;
    }

    /**
     * Synchronize an already-seeded phonebook with the verified dataset:
     * - Upserts verified categories and entries (fixing truncated/wrong numbers,
     *   missing area codes, mislabeled agencies, WhatsApp flags, and source URLs).
     * - Quarantines (`is_active = false`) known bogus, expired, duplicate, or fax-only
     *   legacy entries only when their phone number still matches the unverified legacy value,
     *   preserving any custom admin modifications.
     * - Deactivates legacy categories left with zero active entries.
     */
    public static function syncVerifiedPhonebook(): void
    {
        if (! Schema::hasTable('phonebook_categories') || ! Schema::hasTable('phonebook_entries')) {
            return;
        }

        $dataset = self::loadVerifiedDataset();
        $categories = $dataset['categories'] ?? [];
        $entries = $dataset['entries'] ?? [];

        if (! is_array($categories) || $categories === [] || ! is_array($entries) || $entries === []) {
            return;
        }

        self::upsertVerifiedRows($categories, $entries);

        foreach ($dataset['deactivated_legacy_entries'] ?? [] as $legacy) {
            if (! is_array($legacy)) {
                continue;
            }

            $legacyId = isset($legacy['id']) ? trim((string) $legacy['id']) : '';
            $legacyNumber = isset($legacy['legacy_number']) ? trim((string) $legacy['legacy_number']) : '';

            if ($legacyId === '' || $legacyNumber === '') {
                continue;
            }

            PhonebookEntry::query()
                ->where('id', $legacyId)
                ->where('number', $legacyNumber)
                ->where('is_active', true)
                ->update(['is_active' => false]);
        }

        foreach ($dataset['deactivated_legacy_categories'] ?? [] as $legacyCategoryId) {
            if (! is_string($legacyCategoryId) || trim($legacyCategoryId) === '') {
                continue;
            }

            PhonebookCategory::query()
                ->where('id', trim($legacyCategoryId))
                ->where('is_active', true)
                ->whereDoesntHave('entries', fn ($q) => $q->where('is_active', true))
                ->update(['is_active' => false]);
        }

        PhonebookCache::forget();
    }

    /**
     * @param  list<array<string, mixed>>  $categories
     * @param  list<array<string, mixed>>  $entries
     */
    private static function upsertVerifiedRows(array $categories, array $entries): void
    {
        foreach ($categories as $index => $cat) {
            if (! is_array($cat) || empty($cat['id']) || empty($cat['label_ar'])) {
                continue;
            }

            PhonebookCategory::updateOrCreate(
                ['id' => (string) $cat['id']],
                [
                    'label_ar' => trim((string) $cat['label_ar']),
                    'label_en' => trim((string) ($cat['label_en'] ?? $cat['label_ar'])),
                    'icon' => isset($cat['icon']) && is_string($cat['icon']) ? $cat['icon'] : null,
                    'order_column' => (int) ($cat['order_column'] ?? ($index + 1)),
                    'is_active' => (bool) ($cat['is_active'] ?? true),
                ],
            );
        }

        foreach ($entries as $index => $ent) {
            if (! is_array($ent) || empty($ent['id']) || empty($ent['category_id']) || empty($ent['number'])) {
                continue;
            }

            PhonebookEntry::updateOrCreate(
                ['id' => (string) $ent['id']],
                [
                    'category_id' => (string) $ent['category_id'],
                    'name_ar' => trim((string) $ent['name_ar']),
                    'name_en' => filled($ent['name_en'] ?? null) ? trim((string) $ent['name_en']) : null,
                    'number' => trim((string) $ent['number']),
                    'is_whatsapp' => (bool) ($ent['is_whatsapp'] ?? false),
                    'source_url' => filled($ent['source_url'] ?? null) ? trim((string) $ent['source_url']) : null,
                    'order_column' => (int) ($ent['order_column'] ?? ($index + 1)),
                    'is_active' => (bool) ($ent['is_active'] ?? true),
                ],
            );
        }
    }

    private function seedDefault(): void
    {
        $defaultCategories = [
            ['id' => 'three_digit_emergency', 'label_ar' => 'أرقام الطوارئ والشكاوى الموحّدة', 'label_en' => 'Unified Emergency & Hotline Shortcodes', 'order_column' => 1, 'is_active' => true],
            ['id' => 'services', 'label_ar' => 'الخدمات العامة والمدنية', 'label_en' => 'Civil & Public Services', 'order_column' => 2, 'is_active' => true],
            ['id' => 'governorates', 'label_ar' => 'المحافظات', 'label_en' => 'Governorates', 'order_column' => 3, 'is_active' => true],
        ];

        foreach ($defaultCategories as $cat) {
            PhonebookCategory::updateOrCreate(['id' => $cat['id']], $cat);
        }

        $defaultEntries = [
            ['id' => 'phone_ambulance', 'category_id' => 'three_digit_emergency', 'name_ar' => 'الإسعاف السريع والطوارئ الصحية', 'name_en' => 'Ambulance & Medical Emergency', 'number' => '110', 'is_whatsapp' => false, 'source_url' => 'https://t.me/SyrMOfH/15042', 'order_column' => 1, 'is_active' => true],
            ['id' => 'phone_police', 'category_id' => 'three_digit_emergency', 'name_ar' => 'شرطة النجدة', 'name_en' => 'Police Rescue', 'number' => '112', 'is_whatsapp' => false, 'source_url' => 'https://t.me/DamascusGov1/13843', 'order_column' => 2, 'is_active' => true],
            ['id' => 'phone_fire', 'category_id' => 'three_digit_emergency', 'name_ar' => 'الإطفاء والدفاع المدني', 'name_en' => 'Fire & Civil Defense', 'number' => '113', 'is_whatsapp' => false, 'source_url' => 'https://t.me/DamascusGov1/13843', 'order_column' => 3, 'is_active' => true],
            ['id' => 'phone_traffic', 'category_id' => 'three_digit_emergency', 'name_ar' => 'شرطة المرور وحوادث السير', 'name_en' => 'Traffic Police & Road Accidents', 'number' => '115', 'is_whatsapp' => false, 'source_url' => 'https://t.me/DamascusGov1/13843', 'order_column' => 4, 'is_active' => true],
            ['id' => 'phone_red_crescent', 'category_id' => 'three_digit_emergency', 'name_ar' => 'الهلال الأحمر العربي السوري', 'name_en' => 'Syrian Arab Red Crescent', 'number' => '133', 'is_whatsapp' => false, 'source_url' => 'https://t.me/HomsGov1/5459', 'order_column' => 5, 'is_active' => true],
        ];

        foreach ($defaultEntries as $ent) {
            PhonebookEntry::updateOrCreate(['id' => $ent['id']], $ent);
        }

        PhonebookCache::forget();
    }
}
