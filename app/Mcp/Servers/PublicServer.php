<?php

namespace App\Mcp\Servers;

use App\Mcp\Resources\CivicModulesCatalogResource;
use App\Mcp\Tools\Public\GetAnswersTool;
use App\Mcp\Tools\Public\GetAtlasTool;
use App\Mcp\Tools\Public\GetPrayerTimesTool;
use App\Mcp\Tools\Public\GetRecipePublicTool;
use App\Mcp\Tools\Public\GlobalSearchTool;
use App\Mcp\Tools\Public\ListAbroadResourcesTool;
use App\Mcp\Tools\Public\ListCrossingsTool;
use App\Mcp\Tools\Public\ListGovAppsTool;
use App\Mcp\Tools\Public\ListGovernoratesTool;
use App\Mcp\Tools\Public\ListGovWebSitesTool;
use App\Mcp\Tools\Public\ListHouseMembersTool;
use App\Mcp\Tools\Public\ListJobsTool;
use App\Mcp\Tools\Public\ListJusticeTool;
use App\Mcp\Tools\Public\ListMinistriesTool;
use App\Mcp\Tools\Public\ListPollsTool;
use App\Mcp\Tools\Public\ListPrioritiesTool;
use App\Mcp\Tools\Public\ListPromisesTool;
use App\Mcp\Tools\Public\ListRecipesPublicTool;
use App\Mcp\Tools\Public\ListSyrianSitesTool;
use App\Mcp\Tools\Public\ListTransitTool;
use App\Mcp\Tools\Public\ListWildlifeTool;
use App\Mcp\Tools\Public\RandomRecipePublicTool;
use App\Mcp\Tools\Public\SearchOfficialAccountsTool;
use App\Mcp\Tools\Public\SearchOfficialsTool;
use App\Mcp\Tools\Public\SearchPhonebookTool;
use App\Mcp\Tools\Public\SearchPlacesTool;
use Laravel\Mcp\Server;
use Laravel\Mcp\Server\Attributes\Instructions;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Version;
use Laravel\Mcp\Server\Prompt;
use Laravel\Mcp\Server\Tool;

/**
 * Unauthenticated, strictly read-only public civic MCP server (`/mcp/public`).
 *
 * Exposes verified public Syrian civic datasets only — zero PII, zero mutations.
 */
#[Name('Syrian Zone Public Civic Data')]
#[Version('1.0.0')]
#[Instructions(<<<'MARKDOWN'
Read-only public civic data from Syrian Zone (syrian.zone). All tools return
publicly published, non-personal Syrian civic information:
- `search-phonebook`: emergency, service, and WhatsApp directory numbers (filter by category_id, governorate_id, q).
- `search-official-accounts`: verified Syrian official entity accounts (SyOfficial).
- `list-ministries`: current cabinet, historical ministries, and sovereign bodies.
- `search-officials`: published Syrian government officials, single-official full profiles (`slug`), and office movements (`movements=true`).
- `list-promises`: published public promises, verification statuses, and single-promise details (`number`).
- `list-wildlife`: documented Syrian wildlife species guide.
- `list-governorates`: the 14 Syrian governorates and their key civic metadata.
- `list-crossings`: active Syrian border crossings & ports, operating hours, contact info, and single-crossing detail (`slug`).
- `list-abroad-resources`: verified sources for Syrians living abroad, per host country or global.
- `list-jobs`: open job listings in Syria and for Syrians (public sector, NGOs, UN, and remote roles) from /jobs.
- `list-recipes`: published Syrian recipes from Wasfatna (/recipes) with city, tag, difficulty, and ingredient filters.
- `get-recipe`: full details, ingredients, and steps for a published recipe by slug.
- `random-recipe`: random published recipe picker ("شو نطبخ اليوم؟") with optional filters.
- `list-gov-apps`: active Syrian government apps and full rich guides (`id`).
- `list-gov-web-sites`: Government Website Observatory (/gov-web) NANS compliance scores and site audit reports (`slug`).
- `list-syrian-sites`: active Syrian websites directory (/sites) and single-site detail (`slug`).
- `list-house-members`: People's Assembly (2026) members and single-member detail (`member_number`).
- `search-places`: approved community-submitted Syrian places on Mishwar (/mishwar) and single-place detail (`id`).
- `list-transit`: public transit cities, city routes (`city_id`), and route/stop search (`q`).
- `get-atlas`: Syrian Atlas demographic/geographic indicators summary, single unit (`unit`), and DTM history (`include_history`).
- `list-polls`: active public polls/tierlists and public leaderboard rankings & scores (`slug`).
- `global-search`: cross-module search across Syrian Zone public datasets.
- `get-prayer-times`: daily Islamic prayer times for any Syrian governorate or custom coordinates.
- `list-priorities`: reconstruction priorities simulator dataset (/priorities).
- `list-justice`: transitional justice detainees & former regime chain of command dataset (/justice).
- `get-answers`: newest questions from the Syrian Zone Q&A community (answers.syrian.zone).

Read `syrianzone://catalog/modules` for an overview of all public modules.
MARKDOWN)]
class PublicServer extends Server
{
    /**
     * @var array<int|string, Tool|class-string<Tool>|array<int, Tool|class-string<Tool>>>
     */
    protected array $tools = [
        SearchPhonebookTool::class,
        SearchOfficialAccountsTool::class,
        ListMinistriesTool::class,
        SearchOfficialsTool::class,
        ListPromisesTool::class,
        ListWildlifeTool::class,
        ListGovernoratesTool::class,
        ListCrossingsTool::class,
        ListAbroadResourcesTool::class,
        ListJobsTool::class,
        ListRecipesPublicTool::class,
        GetRecipePublicTool::class,
        RandomRecipePublicTool::class,
        ListGovAppsTool::class,
        ListGovWebSitesTool::class,
        ListSyrianSitesTool::class,
        ListHouseMembersTool::class,
        SearchPlacesTool::class,
        ListTransitTool::class,
        GetAtlasTool::class,
        ListPollsTool::class,
        GlobalSearchTool::class,
        GetPrayerTimesTool::class,
        ListPrioritiesTool::class,
        ListJusticeTool::class,
        GetAnswersTool::class,
    ];

    /**
     * @var array<int, class-string<Server\Resource>>
     */
    protected array $resources = [
        CivicModulesCatalogResource::class,
    ];

    /**
     * @var array<int, class-string<Prompt>>
     */
    protected array $prompts = [];
}
