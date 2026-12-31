<?php

namespace App\Services\Universities;

use App\Models\University;
use App\Models\UniversityCampus;
use App\Support\Facts;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Seeds `universities` and `university_campuses` from `resources/data/universities.json`.
 * The database tables are the source of truth at runtime; the JSON file is the
 * reviewable seed snapshot adapted from EduSyria.
 */
final class UniversityImporter
{
    public function __construct(
        private readonly UniversityDirectory $directory,
    ) {}

    /**
     * Load the seed snapshot when the `universities` table is empty.
     *
     * @return int number of universities imported
     */
    public function importIfEmpty(): int
    {
        if (University::query()->exists()) {
            return 0;
        }

        $records = Facts::json('universities')['universities'] ?? [];
        if (! is_array($records) || $records === []) {
            return 0;
        }

        $validGovernorates = array_flip(array_column(Facts::governorates(), 'id'));

        foreach ($records as $record) {
            $slug = (string) ($record['slug'] ?? '');
            if ($slug === '' || ! in_array($record['sector'] ?? '', University::SECTORS, true)) {
                throw new RuntimeException("resources/data/universities.json: invalid university entry '{$slug}'.");
            }
            if (! in_array($record['fee_tier'] ?? '', University::FEE_TIERS, true)) {
                throw new RuntimeException("resources/data/universities.json: invalid fee_tier on '{$slug}'.");
            }
            foreach ((array) ($record['campuses'] ?? []) as $campus) {
                $gov = (string) ($campus['governorate_id'] ?? '');
                if (! isset($validGovernorates[$gov])) {
                    throw new RuntimeException("resources/data/universities.json: unknown governorate_id '{$gov}' on '{$slug}'.");
                }
            }
        }

        DB::transaction(function () use ($records): void {
            foreach (array_values($records) as $order => $record) {
                $university = University::create([
                    'slug' => (string) $record['slug'],
                    'official_entity_id' => $record['official_entity_id'] ?? null,
                    'sector' => (string) $record['sector'],
                    'name_ar' => (string) $record['name_ar'],
                    'name_en' => (string) $record['name_en'],
                    'short_name' => $record['short_name'] ?? null,
                    'aliases' => array_values((array) ($record['aliases'] ?? [])),
                    'founded_year' => isset($record['founded_year']) ? (int) $record['founded_year'] : null,
                    'website_url' => $record['website_url'] ?? null,
                    'briefing_ar' => (string) $record['briefing_ar'],
                    'briefing_en' => $record['briefing_en'] ?? null,
                    'highlights' => array_values((array) ($record['highlights'] ?? [])),
                    'fee_tier' => (string) $record['fee_tier'],
                    'fees_summary_ar' => (string) $record['fees_summary_ar'],
                    'fees_annual_range_syp' => $record['fees_annual_range_syp'] ?? null,
                    'fees_annual_range_usd' => $record['fees_annual_range_usd'] ?? null,
                    'fees_notes_ar' => $record['fees_notes_ar'] ?? null,
                    'fees_academic_year' => $record['fees_academic_year'] ?? null,
                    'fees_source_url' => $record['fees_source_url'] ?? null,
                    'languages' => array_values((array) ($record['languages'] ?? ['ar'])),
                    'admission_note_ar' => $record['admission_note_ar'] ?? null,
                    'data_status' => (string) ($record['data_status'] ?? 'official-info'),
                    'order_column' => (int) ($record['order_column'] ?? $order),
                    'is_active' => true,
                ]);

                foreach (array_values((array) ($record['campuses'] ?? [])) as $campusOrder => $campus) {
                    UniversityCampus::create([
                        'university_id' => $university->id,
                        'slug' => (string) $campus['slug'],
                        'is_primary' => (bool) ($campus['is_primary'] ?? ($campusOrder === 0)),
                        'campus_label_ar' => $campus['campus_label_ar'] ?? null,
                        'campus_label_en' => $campus['campus_label_en'] ?? null,
                        'name_ar' => (string) $campus['name_ar'],
                        'name_en' => (string) $campus['name_en'],
                        'governorate_id' => (string) $campus['governorate_id'],
                        'city_ar' => (string) $campus['city_ar'],
                        'city_en' => $campus['city_en'] ?? null,
                        'lat' => (float) $campus['lat'],
                        'lng' => (float) $campus['lng'],
                        'google_maps_query_ar' => $campus['google_maps_query_ar'] ?? null,
                        'address_ar' => $campus['address_ar'] ?? null,
                        'phones' => array_values((array) ($campus['phones'] ?? [])),
                        'email' => $campus['email'] ?? null,
                        'briefing_ar' => $campus['briefing_ar'] ?? null,
                        'highlights' => array_values((array) ($campus['highlights'] ?? [])),
                        'majors' => array_values((array) ($campus['majors'] ?? [])),
                        'facilities' => array_values((array) ($campus['facilities'] ?? [])),
                        'fees_notes_ar' => $campus['fees_notes_ar'] ?? null,
                        'order_column' => (int) ($campus['order_column'] ?? $campusOrder),
                        'is_active' => true,
                    ]);
                }
            }
        });

        $this->directory->forget();

        return count($records);
    }
}
