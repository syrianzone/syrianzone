<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Models\HouseMember2026;
use App\Support\Facts;
use App\Support\HouseMembers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class HouseApiController extends Controller
{
    /**
     * Members of the People's Assembly (2026), filtered by the query.
     *
     * @response array{data: list<array{id: int|null, name_ar: string, governorate_ar: string|null, governorate_display_ar: string|null, governorate_id: string|null, district: string|null, town: string|null, gender: string|null, birth_year: int|null, age: int|null, selection_method: string|null, category: string|null, status: string, member_number: string|null, management_position: string|null, facebook_url: string|null, twitter_url: string|null}>, meta: array{total: int, source_url: string}}
     */
    public function index(Request $request): JsonResponse
    {
        $members = $this->loadMembers();

        $governorate = trim((string) $request->query('governorate', ''));
        $status = trim((string) $request->query('status', ''));
        $gender = trim((string) $request->query('gender', ''));
        $q = trim((string) $request->query('q', ''));

        if ($governorate !== '') {
            $govNeedle = mb_strtolower($governorate);
            $members = array_values(array_filter($members, function (array $m) use ($govNeedle): bool {
                return mb_strtolower((string) ($m['governorate_ar'] ?? '')) === $govNeedle
                    || mb_strtolower((string) ($m['governorate_display_ar'] ?? '')) === $govNeedle
                    || mb_strtolower((string) ($m['governorate_id'] ?? '')) === $govNeedle;
            }));
        }
        if ($status !== '') {
            $members = array_values(array_filter($members, fn (array $m) => ($m['status'] ?? null) === $status));
        }
        if ($gender !== '') {
            $genderUpper = strtoupper($gender);
            $members = array_values(array_filter($members, fn (array $m) => strtoupper((string) ($m['gender'] ?? '')) === $genderUpper));
        }
        if ($q !== '') {
            $needle = mb_strtolower($q);
            $members = array_values(array_filter($members, function (array $m) use ($needle): bool {
                $haystack = mb_strtolower(implode(' ', array_filter([
                    $m['name_ar'] ?? '',
                    $m['governorate_ar'] ?? '',
                    $m['district'] ?? '',
                    $m['town'] ?? '',
                    $m['member_number'] ?? '',
                    $m['management_position'] ?? '',
                    $m['category'] ?? '',
                ])));

                return str_contains($haystack, $needle);
            }));
        }

        return CachedJson::make($request, [
            'data' => array_map(self::present(...), $members),
            'meta' => ['total' => count($members), 'source_url' => HouseMembers::sourceUrl()],
        ]);
    }

    /**
     * One member by their assembly member number.
     *
     * @response array{data: array{id: int|null, name_ar: string, governorate_ar: string|null, governorate_display_ar: string|null, governorate_id: string|null, district: string|null, town: string|null, gender: string|null, birth_year: int|null, age: int|null, selection_method: string|null, category: string|null, status: string, member_number: string|null, management_position: string|null, facebook_url: string|null, twitter_url: string|null}, meta: array{source_url: string}}
     */
    public function show(Request $request, string $memberNumber): JsonResponse
    {
        foreach ($this->loadMembers() as $member) {
            if ((string) ($member['member_number'] ?? '') === $memberNumber) {
                return CachedJson::make($request, [
                    'data' => self::present($member),
                    'meta' => ['source_url' => HouseMembers::sourceUrl()],
                ]);
            }
        }

        abort(404);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function loadMembers(): array
    {
        $cached = Cache::get(HouseMember2026::CACHE_KEY);
        if (is_array($cached) && $cached !== []) {
            return array_map(fn (array $row) => $this->normalizeRow($row), $cached);
        }

        try {
            $rows = HouseMember2026::query()
                ->orderBy('governorate_ar')
                ->orderBy('name_ar')
                ->get()
                ->toArray();

            if ($rows !== []) {
                Cache::put(HouseMember2026::CACHE_KEY, $rows, 600);

                return array_map(fn (array $row) => $this->normalizeRow($row), $rows);
            }
        } catch (\Throwable $e) {
            Log::warning('house_members_2026 DB read failed, falling back to CSV snapshot', ['error' => $e->getMessage()]);
        }

        try {
            return HouseMembers::all();
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private function normalizeRow(array $row): array
    {
        $govRaw = trim((string) ($row['governorate_ar'] ?? ''));
        $gov = $govRaw !== '' ? Facts::governorateByAnyName($govRaw) : null;

        return array_merge($row, [
            'governorate_display_ar' => $gov !== null ? (string) $gov['name_ar'] : $govRaw,
            'governorate_id' => $gov !== null ? (string) $gov['id'] : null,
            'status' => ($row['status'] ?? 'active') ?: 'active',
        ]);
    }

    /**
     * A member as the API documents it, whichever store the row came from:
     * the table, or the CSV snapshot it falls back to, which writes every
     * field as a string and an empty one as "".
     *
     * @param  array<string, mixed>  $m
     * @return array<string, mixed>
     */
    private static function present(array $m): array
    {
        $string = fn (string $key): ?string => isset($m[$key]) && trim((string) $m[$key]) !== '' ? (string) $m[$key] : null;
        $int = fn (string $key): ?int => isset($m[$key]) && is_numeric($m[$key]) ? (int) $m[$key] : null;

        return [
            'id' => $int('id'),
            'name_ar' => (string) ($m['name_ar'] ?? ''),
            'governorate_ar' => $string('governorate_ar'),
            'governorate_display_ar' => $string('governorate_display_ar'),
            'governorate_id' => $string('governorate_id'),
            'district' => $string('district'),
            'town' => $string('town'),
            'gender' => $string('gender'),
            'birth_year' => $int('birth_year'),
            'age' => $int('age'),
            'selection_method' => $string('selection_method'),
            'category' => $string('category'),
            'status' => $string('status') ?? 'active',
            'member_number' => $string('member_number'),
            'management_position' => $string('management_position'),
            'facebook_url' => $string('facebook_url'),
            'twitter_url' => $string('twitter_url'),
        ];
    }
}
