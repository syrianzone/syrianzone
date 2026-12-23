<?php

use App\Mcp\Tools\Compass\CreateCompassPersonaTool;
use App\Mcp\Tools\Compass\DeleteCompassPersonaTool;
use App\Mcp\Tools\Compass\GetCompassStatsTool;
use App\Mcp\Tools\Compass\ToggleCompassPersonaTool;
use App\Mcp\Tools\Compass\UpdateCompassPersonaTool;
use App\Mcp\Tools\GovtCvs\DeleteGovtSlotTool;
use App\Mcp\Tools\GovtCvs\ReorderGovtCvEntriesTool;
use App\Mcp\Tools\GuessWho\CreateGuessWhoCategoryTool;
use App\Mcp\Tools\GuessWho\DeleteGuessWhoCategoryTool;
use App\Mcp\Tools\GuessWho\UpdateGuessWhoCategoryTool;
use App\Mcp\Tools\Phonebook\ReorderPhonebookCategoriesTool;
use App\Mcp\Tools\Phonebook\ReorderPhonebookEntriesTool;
use App\Mcp\Tools\Phonebook\TogglePhonebookEntryTool;
use App\Mcp\Tools\Polls\CreatePollGroupTool;
use App\Mcp\Tools\Polls\CreatePollTool;
use App\Mcp\Tools\Polls\DeletePollGroupTool;
use App\Mcp\Tools\Polls\DeletePollTool;
use App\Mcp\Tools\Polls\ReorderPollGroupsTool;
use App\Mcp\Tools\Polls\SetDefaultPollGroupTool;
use App\Mcp\Tools\Polls\UpdatePollGroupTool;
use App\Mcp\Tools\Polls\UpdatePollTool;
use App\Mcp\Tools\Recipes\DeleteRecipeCityTool;
use App\Mcp\Tools\Recipes\DeleteRecipeReportTool;
use App\Mcp\Tools\Recipes\DeleteRecipeTagTool;
use App\Mcp\Tools\Recipes\DeleteRecipeTool;
use App\Mcp\Tools\Recipes\ListRecipeCitiesAdminTool;
use App\Mcp\Tools\Recipes\ListRecipeTagsAdminTool;
use App\Mcp\Tools\Recipes\SaveRecipeCityTool;
use App\Mcp\Tools\Recipes\SaveRecipeTagTool;
use App\Models\CompassPersona;
use App\Models\GovtCvEntry;
use App\Models\GovtOfficeSlot;
use App\Models\GovtOfficial;
use App\Models\GuessWhoCategory;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\Poll;
use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeReport;
use App\Models\RecipeTag;
use App\Models\User;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('toggles phonebook entries and reorders phonebook categories and entries', function () {
    $catA = PhonebookCategory::create([
        'id' => 'cat-a',
        'label_ar' => 'فئة أ',
        'label_en' => 'Cat A',
        'order_column' => 1,
        'is_active' => true,
    ]);
    $catB = PhonebookCategory::create([
        'id' => 'cat-b',
        'label_ar' => 'فئة ب',
        'label_en' => 'Cat B',
        'order_column' => 2,
        'is_active' => true,
    ]);
    $entry1 = PhonebookEntry::create([
        'id' => 'e-1',
        'category_id' => $catA->id,
        'name_ar' => 'رقم ١',
        'number' => '111',
        'order_column' => 1,
        'is_active' => true,
    ]);
    $entry2 = PhonebookEntry::create([
        'id' => 'e-2',
        'category_id' => $catA->id,
        'name_ar' => 'رقم ٢',
        'number' => '222',
        'order_column' => 2,
        'is_active' => true,
    ]);

    $user = agentUser(['permissions' => [PermissionCatalogue::PHONEBOOK_TOGGLE, PermissionCatalogue::PHONEBOOK_REORDER]]);
    agentToken($user, [PermissionCatalogue::PHONEBOOK_TOGGLE, PermissionCatalogue::PHONEBOOK_REORDER]);

    $toggled = toolPayload(callTool(TogglePhonebookEntryTool::class, ['id' => 'e-1', 'is_active' => false]));
    expect($toggled['is_active'])->toBeFalse()
        ->and($entry1->fresh()->is_active)->toBeFalse();

    $reorderedCats = toolPayload(callTool(ReorderPhonebookCategoriesTool::class, [
        'orders' => [
            ['id' => 'cat-b', 'order_column' => 1],
            ['id' => 'cat-a', 'order_column' => 2],
        ],
    ]));
    expect($reorderedCats['reordered'])->toBeTrue()
        ->and($catB->fresh()->order_column)->toBe(1)
        ->and($catA->fresh()->order_column)->toBe(2);

    $reorderedEntries = toolPayload(callTool(ReorderPhonebookEntriesTool::class, [
        'orders' => [
            ['id' => 'e-2', 'order_column' => 1],
            ['id' => 'e-1', 'order_column' => 2],
        ],
    ]));
    expect($reorderedEntries['reordered'])->toBeTrue()
        ->and($entry2->fresh()->order_column)->toBe(1)
        ->and($entry1->fresh()->order_column)->toBe(2);
});

it('supports full Poll CRUD and CandidateGroup management via Admin MCP tools', function () {
    $user = agentUser(['permissions' => [
        PermissionCatalogue::POLLS_CREATE,
        PermissionCatalogue::POLLS_EDIT,
        PermissionCatalogue::POLLS_DELETE,
    ]]);
    agentToken($user, [
        PermissionCatalogue::POLLS_CREATE,
        PermissionCatalogue::POLLS_EDIT,
        PermissionCatalogue::POLLS_DELETE,
    ]);

    $created = toolPayload(callTool(CreatePollTool::class, [
        'title' => 'Test Poll',
        'slug' => 'test-mcp-poll',
    ]));
    expect($created['created'])->toBeTrue()
        ->and($created['poll']['slug'])->toBe('test-mcp-poll');

    $updated = toolPayload(callTool(UpdatePollTool::class, [
        'poll' => 'test-mcp-poll',
        'title' => 'Updated Test Poll',
    ]));
    expect($updated['updated'])->toBeTrue()
        ->and($updated['poll']['title'])->toBe('Updated Test Poll');

    $g1 = toolPayload(callTool(CreatePollGroupTool::class, ['poll' => 'test-mcp-poll', 'name' => 'Group A']));
    $g2 = toolPayload(callTool(CreatePollGroupTool::class, ['poll' => 'test-mcp-poll', 'name' => 'Group B']));
    $g1Id = $g1['group']['id'];
    $g2Id = $g2['group']['id'];

    $renamed = toolPayload(callTool(UpdatePollGroupTool::class, ['id' => $g1Id, 'name' => 'Group A Renamed']));
    expect($renamed['group']['name'])->toBe('Group A Renamed');

    $reordered = toolPayload(callTool(ReorderPollGroupsTool::class, [
        'groups' => [
            ['id' => $g2Id, 'sort_order' => 0],
            ['id' => $g1Id, 'sort_order' => 1],
        ],
    ]));
    expect($reordered['reordered'])->toBeTrue();

    $defaultSet = toolPayload(callTool(SetDefaultPollGroupTool::class, ['id' => $g2Id]));
    expect($defaultSet['default_set'])->toBeTrue()
        ->and($defaultSet['group']['is_default'])->toBeTrue();

    $deletedGroup = toolPayload(callTool(DeletePollGroupTool::class, ['id' => $g1Id, 'confirm' => true]));
    expect($deletedGroup['deleted'])->toBeTrue();

    // Unconfirmed delete returns warning error and does not delete
    expect(callTool(DeletePollTool::class, ['poll' => 'test-mcp-poll', 'confirm' => false])->isError())->toBeTrue()
        ->and(Poll::where('slug', 'test-mcp-poll')->exists())->toBeTrue();

    $deletedPoll = toolPayload(callTool(DeletePollTool::class, ['poll' => 'test-mcp-poll', 'confirm' => true]));
    expect($deletedPoll['deleted'])->toBeTrue()
        ->and(Poll::where('slug', 'test-mcp-poll')->exists())->toBeFalse();
});

it('manages compass personas and reads compass stats via Admin MCP tools', function () {
    $user = agentUser(['permissions' => [
        PermissionCatalogue::COMPASS_PERSONAS,
        PermissionCatalogue::COMPASS_STATS,
    ]]);
    agentToken($user, [
        PermissionCatalogue::COMPASS_PERSONAS,
        PermissionCatalogue::COMPASS_STATS,
    ]);

    $stats = toolPayload(callTool(GetCompassStatsTool::class));
    expect($stats)->toHaveKeys(['last7', 'last30', 'alignTotals', 'daily', 'recent']);

    $created = toolPayload(callTool(CreateCompassPersonaTool::class, [
        'name' => 'Reformist Centrist',
        'icon' => 'scale',
        'center' => ['econ' => 0.2, 'gov' => 0.5],
        'ranges' => ['econ' => ['min' => -0.2, 'max' => 0.6]],
    ]));
    $personaId = $created['persona']['id'];
    expect($created['created'])->toBeTrue()
        ->and($created['persona']['name'])->toBe('Reformist Centrist');

    $updated = toolPayload(callTool(UpdateCompassPersonaTool::class, [
        'id' => $personaId,
        'short' => 'Updated summary',
    ]));
    expect($updated['persona']['short'])->toBe('Updated summary');

    $toggled = toolPayload(callTool(ToggleCompassPersonaTool::class, [
        'id' => $personaId,
        'enabled' => false,
    ]));
    expect($toggled['enabled'])->toBeFalse();

    $deleted = toolPayload(callTool(DeleteCompassPersonaTool::class, [
        'id' => $personaId,
        'confirm' => true,
    ]));
    expect($deleted['deleted'])->toBeTrue()
        ->and(CompassPersona::find($personaId))->toBeNull();
});

it('creates, updates, and deletes Guess Who categories via Admin MCP tools', function () {
    $user = agentUser(['permissions' => [PermissionCatalogue::GUESSWHO_MANAGE]]);
    agentToken($user, [PermissionCatalogue::GUESSWHO_MANAGE]);

    $created = toolPayload(callTool(CreateGuessWhoCategoryTool::class, [
        'name_ar' => 'شخصيات تاريخية',
        'name_en' => 'Historical Figures',
        'slug' => 'historical-figures',
    ]));
    $catId = $created['category']['id'];
    expect($created['created'])->toBeTrue();

    $updated = toolPayload(callTool(UpdateGuessWhoCategoryTool::class, [
        'id' => $catId,
        'name_en' => 'Syrian Historical Figures',
        'is_active' => false,
    ]));
    expect($updated['category']['name_en'])->toBe('Syrian Historical Figures')
        ->and($updated['category']['is_active'])->toBeFalse();

    $deleted = toolPayload(callTool(DeleteGuessWhoCategoryTool::class, [
        'id' => $catId,
        'confirm' => true,
    ]));
    expect($deleted['deleted'])->toBeTrue()
        ->and(GuessWhoCategory::find($catId))->toBeNull();
});

it('reorders GovtCv entries and deletes unused Govt office slots via Admin MCP tools', function () {
    $official = GovtOfficial::create([
        'id' => (string) Str::uuid(),
        'slug' => 'reorder-cv-official',
        'full_name_ar' => 'مسؤول تجريبي',
        'display_name_ar' => 'مسؤول تجريبي',
        'publish_status' => 'draft',
    ]);
    $e1 = GovtCvEntry::create([
        'id' => (string) Str::uuid(),
        'official_id' => $official->id,
        'section' => 'education',
        'title_ar' => 'بكالوريوس',
        'sort_order' => 0,
    ]);
    $e2 = GovtCvEntry::create([
        'id' => (string) Str::uuid(),
        'official_id' => $official->id,
        'section' => 'education',
        'title_ar' => 'ماجستير',
        'sort_order' => 1,
    ]);
    $slot = GovtOfficeSlot::create([
        'id' => (string) Str::uuid(),
        'slug' => 'unused-test-slot',
        'title_ar' => 'منصب تجريبي',
        'tier' => 'minister',
        'status' => 'active',
    ]);

    $user = agentUser(['permissions' => [PermissionCatalogue::GOVTCVS_EDIT, PermissionCatalogue::GOVTCVS_SLOTS]]);
    agentToken($user, [PermissionCatalogue::GOVTCVS_EDIT, PermissionCatalogue::GOVTCVS_SLOTS]);

    $reordered = toolPayload(callTool(ReorderGovtCvEntriesTool::class, [
        'official_id' => $official->slug,
        'ids' => [$e2->id, $e1->id],
    ]));
    expect($reordered['reordered'])->toBeTrue()
        ->and($e2->fresh()->sort_order)->toBe(0)
        ->and($e1->fresh()->sort_order)->toBe(1);

    $deletedSlot = toolPayload(callTool(DeleteGovtSlotTool::class, [
        'slot_id' => $slot->id,
        'confirm' => true,
    ]));
    expect($deletedSlot['deleted'])->toBeTrue()
        ->and(GovtOfficeSlot::find($slot->id))->toBeNull();
});

it('manages recipe deletion, report deletion, and recipe cities/tags taxonomy via Admin MCP tools', function () {
    $author = User::factory()->create();
    $recipe = Recipe::create([
        'user_id' => $author->id,
        'name' => 'كبة مقلية',
        'slug' => 'kibbeh-test-mcp',
        'steps' => "1. اخلط المكونات.\n2. اقلِ الكبة.",
        'status' => 'pending',
    ]);
    $report = RecipeReport::create([
        'reportable_type' => RecipeReport::TARGET_RECIPE,
        'reportable_id' => $recipe->id,
        'user_id' => $author->id,
        'type' => RecipeReport::TYPE_CONTENT_ISSUE,
        'message' => 'Duplicate entry',
        'status' => RecipeReport::STATUS_PENDING,
    ]);

    $user = agentUser(['permissions' => [
        PermissionCatalogue::RECIPES_REVIEW,
        PermissionCatalogue::RECIPES_EDIT,
        PermissionCatalogue::RECIPES_DELETE,
    ]]);
    agentToken($user, [
        PermissionCatalogue::RECIPES_REVIEW,
        PermissionCatalogue::RECIPES_EDIT,
        PermissionCatalogue::RECIPES_DELETE,
    ]);

    $savedCity = toolPayload(callTool(SaveRecipeCityTool::class, [
        'name' => 'حلب التجريبية',
        'slug' => 'aleppo-mcp-test',
    ]));
    $cityId = $savedCity['city']['id'];
    expect($savedCity['created'])->toBeTrue();

    $updatedCity = toolPayload(callTool(SaveRecipeCityTool::class, [
        'city_id' => $cityId,
        'description' => 'مطبخ حلبي',
    ]));
    expect($updatedCity['updated'])->toBeTrue()
        ->and($updatedCity['city']['description'])->toBe('مطبخ حلبي');

    $citiesList = toolPayload(callTool(ListRecipeCitiesAdminTool::class));
    expect(collect($citiesList['cities'])->pluck('id')->all())->toContain($cityId);

    $deletedCity = toolPayload(callTool(DeleteRecipeCityTool::class, ['city_id' => $cityId, 'confirm' => true]));
    expect($deletedCity['deleted'])->toBeTrue()
        ->and(RecipeCity::find($cityId))->toBeNull();

    $savedTag = toolPayload(callTool(SaveRecipeTagTool::class, [
        'name' => 'نباتي تجريبي',
        'slug' => 'vegan-mcp-test',
    ]));
    $tagId = $savedTag['tag']['id'];
    expect($savedTag['created'])->toBeTrue();

    $tagsList = toolPayload(callTool(ListRecipeTagsAdminTool::class));
    expect(collect($tagsList['tags'])->pluck('id')->all())->toContain($tagId);

    $deletedTag = toolPayload(callTool(DeleteRecipeTagTool::class, ['tag_id' => $tagId, 'confirm' => true]));
    expect($deletedTag['deleted'])->toBeTrue()
        ->and(RecipeTag::find($tagId))->toBeNull();

    $deletedReport = toolPayload(callTool(DeleteRecipeReportTool::class, ['report_id' => $report->id, 'confirm' => true]));
    expect($deletedReport['deleted'])->toBeTrue()
        ->and(RecipeReport::find($report->id))->toBeNull();

    $deletedRecipe = toolPayload(callTool(DeleteRecipeTool::class, ['recipe_id' => $recipe->id, 'confirm' => true]));
    expect($deletedRecipe['deleted'])->toBeTrue()
        ->and(Recipe::find($recipe->id))->toBeNull();
});
