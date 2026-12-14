<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** @var list<string> */
    private const SYOFFICIAL_PEOPLE_CATEGORIES = ['ministers', 'governors', 'public_figures'];

    public function up(): void
    {
        if (Schema::hasTable('govt_officials')) {
            $addSocials = ! Schema::hasColumn('govt_officials', 'socials');
            $addSyOfficialCategoryId = ! Schema::hasColumn('govt_officials', 'syofficial_category_id');

            if ($addSocials || $addSyOfficialCategoryId) {
                Schema::table('govt_officials', function (Blueprint $table) use (
                    $addSocials,
                    $addSyOfficialCategoryId,
                ): void {
                    if ($addSocials) {
                        $table->json('socials')->nullable();
                    }

                    if ($addSyOfficialCategoryId) {
                        $table->string('syofficial_category_id', 64)->nullable()->index();
                    }
                });
            }

            if (
                Schema::hasTable('official_entities')
                && Schema::hasColumn('govt_officials', 'official_entity_id')
                && Schema::hasColumn('govt_officials', 'socials')
                && Schema::hasColumn('govt_officials', 'syofficial_category_id')
            ) {
                DB::table('govt_officials')
                    ->select(['id', 'official_entity_id', 'socials', 'syofficial_category_id'])
                    ->whereNotNull('official_entity_id')
                    ->where(function ($query): void {
                        $query->whereNull('socials')
                            ->orWhereNull('syofficial_category_id');
                    })
                    ->orderBy('id')
                    ->chunkById(200, function ($rows): void {
                        $entityIds = $rows->pluck('official_entity_id')->filter()->unique()->values()->all();
                        if ($entityIds === []) {
                            return;
                        }

                        $entities = DB::table('official_entities')
                            ->select(['id', 'category_id', 'socials'])
                            ->whereIn('id', $entityIds)
                            ->get()
                            ->keyBy('id');

                        foreach ($rows as $row) {
                            $entity = $entities->get($row->official_entity_id);
                            if (! $entity) {
                                continue;
                            }

                            $updates = [];

                            if ($row->socials === null && $entity->socials !== null) {
                                $decoded = is_string($entity->socials)
                                    ? json_decode($entity->socials, true)
                                    : (is_array($entity->socials) ? $entity->socials : null);

                                if (is_array($decoded) && $decoded !== []) {
                                    $updates['socials'] = json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                                }
                            }

                            if (
                                $row->syofficial_category_id === null
                                && is_string($entity->category_id)
                                && in_array($entity->category_id, self::SYOFFICIAL_PEOPLE_CATEGORIES, true)
                            ) {
                                $updates['syofficial_category_id'] = $entity->category_id;
                            }

                            if ($updates !== []) {
                                DB::table('govt_officials')
                                    ->where('id', $row->id)
                                    ->update($updates);
                            }
                        }
                    }, 'id');
            }
        }

        $this->addGovtOfficialLink('promise_speakers', 'promise_speaker_id', unique: true);
        $this->addGovtOfficialLink('candidates', 'candidate_id');
        $this->addGovtOfficialLink('house_members_2026', 'house_member_id');
    }

    public function down(): void
    {
        $this->dropGovtOfficialLink('house_members_2026');
        $this->dropGovtOfficialLink('candidates');
        $this->dropGovtOfficialLink('promise_speakers', unique: true);

        if (Schema::hasTable('govt_officials')) {
            $dropSocials = Schema::hasColumn('govt_officials', 'socials');
            $dropSyOfficialCategoryId = Schema::hasColumn('govt_officials', 'syofficial_category_id');

            if ($dropSocials || $dropSyOfficialCategoryId) {
                Schema::table('govt_officials', function (Blueprint $table) use (
                    $dropSocials,
                    $dropSyOfficialCategoryId,
                ): void {
                    if ($dropSyOfficialCategoryId) {
                        $table->dropIndex(['syofficial_category_id']);
                        $table->dropColumn('syofficial_category_id');
                    }

                    if ($dropSocials) {
                        $table->dropColumn('socials');
                    }
                });
            }
        }
    }

    private function addGovtOfficialLink(string $tableName, string $sourceColumn, bool $unique = false): void
    {
        if (! Schema::hasTable($tableName) || ! Schema::hasTable('govt_officials')) {
            return;
        }

        if (! Schema::hasColumn($tableName, 'govt_official_id')) {
            Schema::table($tableName, function (Blueprint $table) use ($unique): void {
                $column = $table->uuid('govt_official_id')->nullable();
                if ($unique) {
                    $column->unique();
                } else {
                    $column->index();
                }
                $table->foreign('govt_official_id')
                    ->references('id')
                    ->on('govt_officials')
                    ->nullOnDelete();
            });
        }

        if (
            Schema::hasColumn('govt_officials', $sourceColumn)
            && Schema::hasColumn($tableName, 'govt_official_id')
        ) {
            DB::table('govt_officials')
                ->select(['id', $sourceColumn])
                ->whereNotNull($sourceColumn)
                ->orderBy('id')
                ->chunkById(200, function ($rows) use ($tableName, $sourceColumn): void {
                    foreach ($rows as $row) {
                        $targetId = $row->{$sourceColumn};
                        if ($targetId === null || $targetId === '') {
                            continue;
                        }

                        DB::table($tableName)
                            ->where('id', $targetId)
                            ->whereNull('govt_official_id')
                            ->update(['govt_official_id' => $row->id]);
                    }
                }, 'id');
        }
    }

    private function dropGovtOfficialLink(string $tableName, bool $unique = false): void
    {
        if (Schema::hasTable($tableName) && Schema::hasColumn($tableName, 'govt_official_id')) {
            Schema::table($tableName, function (Blueprint $table) use ($unique): void {
                $table->dropForeign(['govt_official_id']);
                if ($unique) {
                    $table->dropUnique(['govt_official_id']);
                } else {
                    $table->dropIndex(['govt_official_id']);
                }
                $table->dropColumn('govt_official_id');
            });
        }
    }
};
