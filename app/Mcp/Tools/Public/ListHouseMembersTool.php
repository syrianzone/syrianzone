<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Services\Civic\CivicDirectory;
use App\Support\ArabicSearch;
use App\Support\HouseMembers;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-house-members')]
#[Title('List Syrian People\'s Assembly Members')]
#[Description(
    'List members of the Syrian People\'s Assembly (2026) with governorate, district, selection method, '
    .'status, and public links. Filter optionally by governorate, status, gender, or q, or pass '
    .'member_number for a single member.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListHouseMembersTool extends PublicTool
{
    protected ?int $defaultLimit = 50;

    public function schema(JsonSchema $schema): array
    {
        return [
            'member_number' => $schema->string()
                ->description('Optional assembly member number to fetch a single member.'),

            'governorate' => $schema->string()
                ->description('Optional governorate slug or Arabic name filter.'),

            'status' => $schema->string()
                ->description('Optional member status filter (active, resigned, dead, inactive).'),

            'gender' => $schema->string()
                ->description('Optional gender filter (M or F).'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text (name, district, town, position, or number).'),

            'limit' => $this->limitField($schema, 'members'),
            'offset' => $this->offsetField($schema, 'members'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::houseMembers();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $members = app(CivicDirectory::class)->publicHouseMembers();

        $memberNumber = trim((string) ($validated['member_number'] ?? ''));
        if ($memberNumber !== '') {
            foreach ($members as $member) {
                if ((string) ($member['member_number'] ?? '') === $memberNumber) {
                    return Response::structured([
                        'source_url' => HouseMembers::sourceUrl(),
                        'member' => $member,
                    ]);
                }
            }

            return Response::error("House member '{$memberNumber}' was not found.");
        }

        $governorate = trim((string) ($validated['governorate'] ?? ''));
        $status = trim((string) ($validated['status'] ?? ''));
        $gender = trim((string) ($validated['gender'] ?? ''));
        $query = trim((string) ($validated['q'] ?? ''));

        if ($governorate !== '') {
            $govFold = ArabicSearch::fold($governorate);
            $members = array_values(array_filter($members, function (array $m) use ($govFold): bool {
                return ArabicSearch::fold((string) ($m['governorate_ar'] ?? '')) === $govFold
                    || ArabicSearch::fold((string) ($m['governorate_display_ar'] ?? '')) === $govFold
                    || ArabicSearch::fold((string) ($m['governorate_id'] ?? '')) === $govFold;
            }));
        }

        if ($status !== '') {
            $members = array_values(array_filter(
                $members,
                fn (array $m): bool => (string) ($m['status'] ?? '') === $status,
            ));
        }

        if ($gender !== '') {
            $genderUpper = strtoupper($gender);
            $members = array_values(array_filter(
                $members,
                fn (array $m): bool => strtoupper((string) ($m['gender'] ?? '')) === $genderUpper,
            ));
        }

        $folded = ArabicSearch::fold($query);
        if ($folded !== '') {
            $members = array_values(array_filter($members, function (array $m) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', array_filter([
                    (string) ($m['name_ar'] ?? ''),
                    (string) ($m['governorate_ar'] ?? ''),
                    (string) ($m['district'] ?? ''),
                    (string) ($m['town'] ?? ''),
                    (string) ($m['member_number'] ?? ''),
                    (string) ($m['management_position'] ?? ''),
                    (string) ($m['category'] ?? ''),
                ])));

                return str_contains($haystack, $folded);
            }));
        }

        [$sliced, $total, $truncated] = $this->sliceBounded($members, $request);

        return Response::structured([
            'source_url' => HouseMembers::sourceUrl(),
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'members' => $sliced,
        ]);
    }
}
