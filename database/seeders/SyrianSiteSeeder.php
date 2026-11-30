<?php

namespace Database\Seeders;

use App\Models\SyrianSite;
use App\Support\Facts;
use Illuminate\Database\Seeder;

class SyrianSiteSeeder extends Seeder
{
    public function run(): void
    {
        $rows = Facts::json('sites')['sites'] ?? [];

        foreach ($rows as $index => $row) {
            $slug = trim((string) ($row['slug'] ?? ''));
            $name = trim((string) ($row['name'] ?? ''));
            $url = trim((string) ($row['url'] ?? ''));
            if ($slug === '' || $name === '' || $url === '') {
                continue;
            }

            SyrianSite::updateOrCreate(
                ['slug' => $slug],
                [
                    'name' => $name,
                    'description' => ($row['description'] ?? null) !== null && trim((string) $row['description']) !== ''
                        ? trim((string) $row['description'])
                        : null,
                    'url' => $url,
                    'category' => ($row['category'] ?? null) !== null && trim((string) $row['category']) !== ''
                        ? trim((string) $row['category'])
                        : null,
                    'tags' => is_array($row['tags'] ?? null) ? array_values($row['tags']) : [],
                    'icon_url' => ($row['icon_url'] ?? null) !== null && trim((string) $row['icon_url']) !== ''
                        ? trim((string) $row['icon_url'])
                        : null,
                    'is_active' => (bool) ($row['is_active'] ?? true),
                    'sort_order' => (int) ($row['sort_order'] ?? ($index + 1)),
                ],
            );
        }

        SyrianSite::forgetPublicCache();
    }
}
