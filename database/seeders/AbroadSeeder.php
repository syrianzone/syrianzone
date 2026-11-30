<?php

namespace Database\Seeders;

use App\Models\AbroadCountry;
use App\Models\AbroadResource;
use App\Services\Abroad\AbroadDirectory;
use App\Support\Facts;
use Illuminate\Database\Seeder;

/**
 * Loads resources/data/abroad.json into the abroad tables. Writes are
 * updateOrCreate by slug, so running it again refreshes the seeded records
 * without duplicating them. datasets:seed-once runs it once per installation.
 */
class AbroadSeeder extends Seeder
{
    public function run(): void
    {
        $data = Facts::json('abroad');

        $countryIds = [];
        foreach ($data['countries'] ?? [] as $country) {
            $row = AbroadCountry::updateOrCreate(
                ['slug' => (string) $country['slug']],
                [
                    'iso2' => (string) $country['iso2'],
                    'name_ar' => (string) $country['name_ar'],
                    'name_en' => (string) $country['name_en'],
                    'sort_order' => (int) ($country['sort_order'] ?? 0),
                    'is_active' => true,
                ],
            );
            $countryIds[$row->slug] = $row->id;
        }

        foreach ($data['resources'] ?? [] as $resource) {
            $country = $resource['country'] ?? null;

            AbroadResource::updateOrCreate(
                ['slug' => (string) $resource['slug']],
                [
                    'abroad_country_id' => $country === null ? null : ($countryIds[$country] ?? null),
                    'kind' => (string) $resource['kind'],
                    'name_ar' => (string) $resource['name_ar'],
                    'name_original' => $resource['name_original'] ?? null,
                    'name_original_lang' => $resource['name_original_lang'] ?? null,
                    'publisher' => $resource['publisher'] ?? null,
                    'url' => (string) $resource['url'],
                    'languages' => array_values($resource['languages'] ?? []),
                    'topics' => array_values($resource['topics'] ?? []),
                    'description_ar' => (string) $resource['description_ar'],
                    'channels' => array_values($resource['channels'] ?? []),
                    'internal_path' => $resource['internal_path'] ?? null,
                    'sensitive' => (bool) ($resource['sensitive'] ?? false),
                    'source_url' => (string) $resource['source_url'],
                    'verified_at' => (string) $resource['verified_at'],
                    'verified_via' => (string) $resource['verified_via'],
                    'sort_order' => (int) ($resource['sort_order'] ?? 0),
                    'is_active' => true,
                ],
            );
        }

        AbroadDirectory::forgetCache();
    }
}
