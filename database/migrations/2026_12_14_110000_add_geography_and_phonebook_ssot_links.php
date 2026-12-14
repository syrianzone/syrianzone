<?php

use App\Support\Governorates;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** @var array<string, string> */
    private const LEGACY_ENTITY_GOVERNORATE_MAP = [
        'gov-lattakia' => 'latakia',
        'gov-latakia' => 'latakia',
        'gov-tartous' => 'tartus',
        'gov-tartus' => 'tartus',
        'gov-rural-damascus' => 'rural-damascus',
        'gov-rif-dimashq' => 'rural-damascus',
        'gov-damascus-countryside' => 'rural-damascus',
        'gov-dar-a' => 'daraa',
        'gov-deir-ezzor' => 'deir-ez-zor',
        'gov-al-hasakah' => 'hasakah',
        'gov-suwayda' => 'sweida',
        'gov-as-suwayda' => 'sweida',
        'gov-ar-raqqa' => 'raqqa',
    ];

    public function up(): void
    {
        if (Schema::hasTable('official_entities')) {
            if (! Schema::hasColumn('official_entities', 'governorate_id')) {
                Schema::table('official_entities', function (Blueprint $table): void {
                    $table->string('governorate_id', 32)->nullable()->index();
                });
            }

            if (Schema::hasColumn('official_entities', 'governorate_id')) {
                $validSlugs = array_flip(Governorates::slugs());

                $rows = DB::table('official_entities')
                    ->select(['id', 'name_ar'])
                    ->where('category_id', 'governorates')
                    ->whereNull('governorate_id')
                    ->get();

                foreach ($rows as $row) {
                    $resolved = $this->resolveEntityGovernorate(
                        (string) $row->id,
                        is_string($row->name_ar) ? $row->name_ar : '',
                        $validSlugs,
                    );

                    if ($resolved !== null) {
                        DB::table('official_entities')
                            ->where('id', $row->id)
                            ->update(['governorate_id' => $resolved]);
                    }
                }
            }
        }

        if (Schema::hasTable('phonebook_entries')) {
            $addGovernorateId = ! Schema::hasColumn('phonebook_entries', 'governorate_id');
            $addOfficialEntityId = ! Schema::hasColumn('phonebook_entries', 'official_entity_id');

            if ($addGovernorateId || $addOfficialEntityId) {
                Schema::table('phonebook_entries', function (Blueprint $table) use (
                    $addGovernorateId,
                    $addOfficialEntityId,
                ): void {
                    if ($addGovernorateId) {
                        $table->string('governorate_id', 32)->nullable()->index();
                    }

                    if ($addOfficialEntityId) {
                        $table->string('official_entity_id', 255)->nullable()->index();
                        $table->foreign('official_entity_id')
                            ->references('id')
                            ->on('official_entities')
                            ->nullOnDelete();
                    }
                });
            }
        }

        if (Schema::hasTable('house_members_2026')) {
            if (! Schema::hasColumn('house_members_2026', 'governorate_id')) {
                Schema::table('house_members_2026', function (Blueprint $table): void {
                    $table->string('governorate_id', 32)->nullable()->index();
                });
            }

            if (Schema::hasColumn('house_members_2026', 'governorate_id')) {
                DB::table('house_members_2026')
                    ->select(['id', 'governorate_ar'])
                    ->whereNull('governorate_id')
                    ->chunkById(200, function ($rows): void {
                        foreach ($rows as $row) {
                            $govAr = is_string($row->governorate_ar) ? trim($row->governorate_ar) : '';
                            if ($govAr === '') {
                                continue;
                            }

                            $resolved = Governorates::fromArabic($govAr);
                            if ($resolved !== null) {
                                DB::table('house_members_2026')
                                    ->where('id', $row->id)
                                    ->update(['governorate_id' => $resolved]);
                            }
                        }
                    });
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('house_members_2026') && Schema::hasColumn('house_members_2026', 'governorate_id')) {
            Schema::table('house_members_2026', function (Blueprint $table): void {
                $table->dropIndex(['governorate_id']);
                $table->dropColumn('governorate_id');
            });
        }

        if (Schema::hasTable('phonebook_entries')) {
            $dropOfficialEntityId = Schema::hasColumn('phonebook_entries', 'official_entity_id');
            $dropGovernorateId = Schema::hasColumn('phonebook_entries', 'governorate_id');

            if ($dropOfficialEntityId || $dropGovernorateId) {
                Schema::table('phonebook_entries', function (Blueprint $table) use (
                    $dropOfficialEntityId,
                    $dropGovernorateId,
                ): void {
                    if ($dropOfficialEntityId) {
                        $table->dropForeign(['official_entity_id']);
                        $table->dropIndex(['official_entity_id']);
                        $table->dropColumn('official_entity_id');
                    }

                    if ($dropGovernorateId) {
                        $table->dropIndex(['governorate_id']);
                        $table->dropColumn('governorate_id');
                    }
                });
            }
        }

        if (Schema::hasTable('official_entities') && Schema::hasColumn('official_entities', 'governorate_id')) {
            Schema::table('official_entities', function (Blueprint $table): void {
                $table->dropIndex(['governorate_id']);
                $table->dropColumn('governorate_id');
            });
        }
    }

    /**
     * @param  array<string, int>  $validSlugs
     */
    private function resolveEntityGovernorate(string $entityId, string $nameAr, array $validSlugs): ?string
    {
        $normalizedId = strtolower(trim($entityId));

        if (isset(self::LEGACY_ENTITY_GOVERNORATE_MAP[$normalizedId])) {
            return self::LEGACY_ENTITY_GOVERNORATE_MAP[$normalizedId];
        }

        if (str_starts_with($normalizedId, 'gov-')) {
            $stripped = substr($normalizedId, 4);
            if ($stripped !== '' && isset($validSlugs[$stripped])) {
                return $stripped;
            }
        }

        $trimmedName = trim($nameAr);
        if ($trimmedName !== '') {
            $resolved = Governorates::fromArabic($trimmedName);
            if ($resolved !== null) {
                return $resolved;
            }

            $withoutPrefix = trim((string) preg_replace('/^محافظة\s+/u', '', $trimmedName));
            if ($withoutPrefix !== '' && $withoutPrefix !== $trimmedName) {
                return Governorates::fromArabic($withoutPrefix);
            }
        }

        return null;
    }
};
