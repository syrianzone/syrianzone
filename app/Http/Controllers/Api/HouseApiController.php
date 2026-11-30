<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicRules;
use App\Support\HouseMembers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class HouseApiController extends Controller
{
    public function __construct(
        private readonly CivicDirectory $civic,
    ) {}

    /**
     * Members of the People's Assembly (2026), filtered by the query.
     *
     * @response array{data: list<array{id: int|null, name_ar: string, governorate_ar: string|null, governorate_display_ar: string|null, governorate_id: string|null, district: string|null, town: string|null, gender: string|null, birth_year: int|null, age: int|null, selection_method: string|null, category: string|null, status: string, member_number: string|null, management_position: string|null, facebook_url: string|null, twitter_url: string|null}>, meta: array{total: int, source_url: string}}
     */
    public function index(Request $request): JsonResponse
    {
        $members = $this->civic->publicHouseMembers();

        $filters = $request->validate(CivicRules::publicHouseIndex());
        $governorate = trim((string) ($filters['governorate'] ?? ''));
        $status = trim((string) ($filters['status'] ?? ''));
        $gender = trim((string) ($filters['gender'] ?? ''));
        $q = trim((string) ($filters['q'] ?? ''));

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
        foreach ($this->civic->publicHouseMembers() as $member) {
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
