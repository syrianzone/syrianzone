<?php

use App\Mcp\Tools\AuditedTool;
use App\Mcp\Tools\Jobs\CreateJobTool;
use App\Mcp\Tools\Jobs\ListJobsAdminTool;
use App\Mcp\Tools\Jobs\ToggleJobTool;
use App\Mcp\Tools\Jobs\UpdateJobTool;
use App\Mcp\Tools\Phonebook\ListPhonebookCategoriesTool;
use App\Mcp\Tools\Phonebook\ListPhonebookEntriesTool;
use App\Mcp\Tools\Places\ApprovePlaceEditSuggestionTool;
use App\Mcp\Tools\Places\ListPlaceEditSuggestionsTool;
use App\Mcp\Tools\Places\RejectPlaceEditSuggestionTool;
use App\Mcp\Tools\Places\ResolvePlaceReportTool;
use App\Mcp\Tools\Places\RotatePlacePhotoTool;
use App\Mcp\Tools\Promises\ReschedulePromiseTool;
use App\Mcp\Tools\Public\ListAbroadResourcesTool;
use App\Mcp\Tools\Public\ListCrossingsTool;
use App\Mcp\Tools\Public\ListJobsTool;
use App\Models\JobListing;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\Place;
use App\Models\PlaceEditSuggestion;
use App\Models\PlaceReport;
use App\Models\User;
use App\Services\Jobs\JobDirectory;
use App\Support\Agents\AgentContext;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

uses(RefreshDatabase::class);

it('gives $permissions precedence over $anyPermissions in AuditedTool', function () {
    $tool = new class extends AuditedTool
    {
        protected array $permissions = [PermissionCatalogue::PLACES_APPROVE];

        protected array $anyPermissions = [PermissionCatalogue::PLACES_REVIEW];

        protected function run(Request $request, AgentContext $context): Response|ResponseFactory
        {
            return Response::structured(['ok' => true]);
        }
    };

    $reviewer = agentUser(['permissions' => [PermissionCatalogue::PLACES_REVIEW]]);
    agentToken($reviewer, [PermissionCatalogue::PLACES_REVIEW]);

    expect($tool->shouldRegister(app(AgentContext::class)))->toBeFalse();
    $denied = $tool->handle(new Request([]));
    expect($denied->isError())->toBeTrue();

    $approver = agentUser(['permissions' => [PermissionCatalogue::PLACES_APPROVE]]);
    agentToken($approver, [PermissionCatalogue::PLACES_APPROVE]);

    expect($tool->shouldRegister(app(AgentContext::class)))->toBeTrue();
    $allowed = $tool->handle(new Request([]));
    expect(toolPayload($allowed))->toBe(['ok' => true]);
});

it('does not mark non-idempotent tools as IsIdempotent', function () {
    expect((new ReflectionClass(RotatePlacePhotoTool::class))->getAttributes(IsIdempotent::class))->toBe([])
        ->and((new ReflectionClass(ReschedulePromiseTool::class))->getAttributes(IsIdempotent::class))->toBe([]);
});

it('supports full Jobs CRUD on AdminServer and bounded public list-jobs on PublicServer', function () {
    JobDirectory::forgetCache();

    $editor = agentUser([
        'permissions' => [
            PermissionCatalogue::JOBS_CREATE,
            PermissionCatalogue::JOBS_EDIT,
            PermissionCatalogue::JOBS_TOGGLE,
        ],
    ]);
    agentToken($editor, [
        PermissionCatalogue::JOBS_CREATE,
        PermissionCatalogue::JOBS_EDIT,
        PermissionCatalogue::JOBS_TOGGLE,
    ]);

    $created = toolPayload(callTool(CreateJobTool::class, [
        'title' => 'مهندس برمجيات أول',
        'organization' => 'هيئة التحول الرقمي',
        'org_type' => 'government',
        'field' => 'it',
        'governorate' => 'damascus',
        'url' => 'https://example.gov.sy/jobs/1',
        'deadline' => now()->addDays(15)->toDateString(),
    ]));

    expect($created['created'])->toBeTrue()
        ->and($created['job']['title'])->toBe('مهندس برمجيات أول')
        ->and($created['job']['is_active'])->toBeTrue();

    $slug = $created['job']['slug'];

    // Public list-jobs sees the newly created open active job.
    $publicPayload = toolPayload(callTool(ListJobsTool::class, ['governorate' => 'damascus', 'limit' => 10]));

    expect($publicPayload['total'])->toBe(1)
        ->and($publicPayload['count'])->toBe(1)
        ->and($publicPayload['truncated'])->toBeFalse()
        ->and($publicPayload['jobs'][0]['slug'])->toBe($slug);

    // Admin update-job edits the title.
    $updated = toolPayload(callTool(UpdateJobTool::class, [
        'slug' => $slug,
        'title' => 'مهندس نظم معلومات',
    ]));
    expect($updated['updated'])->toBeTrue()
        ->and($updated['job']['title'])->toBe('مهندس نظم معلومات');

    // Admin toggle-job hides the job from public list-jobs.
    $toggled = toolPayload(callTool(ToggleJobTool::class, [
        'slug' => $slug,
        'is_active' => false,
    ]));
    expect($toggled['is_active'])->toBeFalse();

    $publicAfterHide = toolPayload(callTool(ListJobsTool::class, []));
    expect($publicAfterHide['total'])->toBe(0);

    // Admin list-jobs-admin still sees it (including hidden) and respects limit.
    JobListing::create([
        'slug' => 'manual-extra-1',
        'origin' => JobListing::ORIGIN_MANUAL,
        'title' => 'محلل بيانات',
        'organization' => 'مؤسسة عامة',
        'org_type' => 'government',
        'field' => 'it',
        'governorate' => 'aleppo',
        'is_remote' => false,
        'url' => 'https://example.gov.sy/jobs/2',
        'status' => JobListing::OPEN,
        'is_active' => true,
    ]);

    $adminList = toolPayload(callTool(ListJobsAdminTool::class, ['limit' => 1]));
    expect($adminList['total'])->toBe(2)
        ->and($adminList['count'])->toBe(1)
        ->and($adminList['truncated'])->toBeTrue();

    // Capability enforcement: create-only token cannot toggle.
    $creatorOnly = agentUser(['permissions' => [PermissionCatalogue::JOBS_CREATE]]);
    agentToken($creatorOnly, [PermissionCatalogue::JOBS_CREATE]);

    $deniedToggle = callTool(ToggleJobTool::class, ['slug' => $slug, 'is_active' => true]);
    expect($deniedToggle->isError())->toBeTrue();
});

it('resolves place reports via dismiss and unpublish with capability gating', function () {
    $owner = User::factory()->create();
    $reporter = User::factory()->create();

    $place1 = Place::factory()->approved()->create(['user_id' => $owner->id]);
    $place2 = Place::factory()->approved()->create(['user_id' => $owner->id]);

    $report1 = PlaceReport::create([
        'place_id' => $place1->id,
        'user_id' => $reporter->id,
        'reason' => 'wrong_location',
        'details' => 'test report 1',
        'status' => 'open',
    ]);
    $report2 = PlaceReport::create([
        'place_id' => $place2->id,
        'user_id' => $reporter->id,
        'reason' => 'spam',
        'details' => 'test report 2',
        'status' => 'open',
    ]);

    // Review-only token is refused.
    $reviewer = agentUser(['permissions' => [PermissionCatalogue::PLACES_REVIEW]]);
    agentToken($reviewer, [PermissionCatalogue::PLACES_REVIEW]);
    expect(callTool(ResolvePlaceReportTool::class, ['report_id' => $report1->id, 'action' => 'dismiss'])->isError())->toBeTrue();

    // Approver can dismiss (leaves place approved) and unpublish (takes place back to pending).
    $approver = agentUser(['permissions' => [PermissionCatalogue::PLACES_APPROVE]]);
    agentToken($approver, [PermissionCatalogue::PLACES_APPROVE]);

    $dismissed = toolPayload(callTool(ResolvePlaceReportTool::class, [
        'report_id' => $report1->id,
        'action' => 'dismiss',
    ]));
    expect($dismissed['status'])->toBe('dismissed')
        ->and($place1->fresh()->status)->toBe('approved');

    // Second call on already-handled report returns a clean error.
    expect(callTool(ResolvePlaceReportTool::class, [
        'report_id' => $report1->id,
        'action' => 'dismiss',
    ])->isError())->toBeTrue();

    $unpublished = toolPayload(callTool(ResolvePlaceReportTool::class, [
        'report_id' => $report2->id,
        'action' => 'unpublish',
    ]));
    expect($unpublished['status'])->toBe('resolved')
        ->and($place2->fresh()->status)->toBe('pending');
});

it('lists, approves, and rejects place edit suggestions with capability gating', function () {
    $owner = User::factory()->create();
    $suggester = User::factory()->create();
    $place = Place::factory()->approved()->create([
        'user_id' => $owner->id,
        'name' => 'مقهى قديم',
    ]);

    $s1 = PlaceEditSuggestion::create([
        'place_id' => $place->id,
        'user_id' => $suggester->id,
        'name' => 'مقهى الروضة الجديد',
        'note' => 'تم تغيير الاسم',
        'status' => 'pending',
    ]);
    $s2 = PlaceEditSuggestion::create([
        'place_id' => $place->id,
        'user_id' => $suggester->id,
        'name' => 'اسم غير صحيح',
        'status' => 'pending',
    ]);

    // Reviewer can list and reject, but cannot approve.
    $reviewer = agentUser(['permissions' => [PermissionCatalogue::PLACES_REVIEW]]);
    agentToken($reviewer, [PermissionCatalogue::PLACES_REVIEW]);

    $listed = toolPayload(callTool(ListPlaceEditSuggestionsTool::class, ['status' => 'pending', 'per_page' => 1]));
    expect($listed['total'])->toBe(2)
        ->and(count($listed['suggestions']))->toBe(1);

    expect(callTool(ApprovePlaceEditSuggestionTool::class, ['suggestion_id' => $s1->id])->isError())->toBeTrue();

    $rejected = toolPayload(callTool(RejectPlaceEditSuggestionTool::class, [
        'suggestion_id' => $s2->id,
        'resolution_note' => 'الاسم غير دقيق',
    ]));
    expect($rejected['rejected'])->toBeTrue()
        ->and($s2->fresh()->status)->toBe('rejected')
        ->and($place->fresh()->name)->toBe('مقهى قديم');

    // Editor can approve and apply the change to the place.
    $editor = agentUser(['permissions' => [PermissionCatalogue::PLACES_EDIT]]);
    agentToken($editor, [PermissionCatalogue::PLACES_EDIT]);

    $approved = toolPayload(callTool(ApprovePlaceEditSuggestionTool::class, [
        'suggestion_id' => $s1->id,
        'resolution_note' => 'تم التحقق',
    ]));
    expect($approved['approved'])->toBeTrue()
        ->and($s1->fresh()->status)->toBe('approved')
        ->and($place->fresh()->name)->toBe('مقهى الروضة الجديد');

    // Re-approving an already reviewed suggestion returns a clean error.
    expect(callTool(ApprovePlaceEditSuggestionTool::class, ['suggestion_id' => $s1->id])->isError())->toBeTrue();
});

it('bounds list tools with limit and rejects out-of-range limits', function () {
    for ($i = 1; $i <= 3; $i++) {
        PhonebookCategory::create([
            'id' => "cat-{$i}",
            'label_ar' => "تصنيف {$i}",
            'label_en' => "Category {$i}",
            'order_column' => $i,
            'is_active' => true,
        ]);
    }

    $user = agentUser(['permissions' => [PermissionCatalogue::PHONEBOOK_EDIT]]);
    agentToken($user, [PermissionCatalogue::PHONEBOOK_EDIT]);

    $bounded = toolPayload(callTool(ListPhonebookCategoriesTool::class, ['limit' => 2]));
    expect($bounded['total'])->toBe(3)
        ->and($bounded['count'])->toBe(2)
        ->and($bounded['truncated'])->toBeTrue()
        ->and(count($bounded['categories']))->toBe(2);

    expect(callTool(ListPhonebookCategoriesTool::class, ['limit' => 0])->isError())->toBeTrue();
    expect(callTool(ListPhonebookCategoriesTool::class, ['limit' => 201])->isError())->toBeTrue();

    // Public list-crossings and list-abroad-resources also enforce limit bounds.
    $crossings = toolPayload(callTool(ListCrossingsTool::class, ['limit' => 2]));
    expect($crossings['count'])->toBeLessThanOrEqual(2);
    expect(callTool(ListCrossingsTool::class, ['limit' => 201])->isError())->toBeTrue();

    $abroad = toolPayload(callTool(ListAbroadResourcesTool::class, ['limit' => 2]));
    expect($abroad['count'])->toBeLessThanOrEqual(2);
    expect(callTool(ListAbroadResourcesTool::class, ['limit' => 0])->isError())->toBeTrue();
});

it('paginates bounded MCP list tools beyond 200 rows via offset', function () {
    $category = PhonebookCategory::create([
        'id' => 'cat-bulk',
        'label_ar' => 'تصنيف كبير',
        'label_en' => 'Bulk Category',
        'order_column' => 1,
        'is_active' => true,
    ]);

    $rows = [];
    $now = now();
    for ($i = 1; $i <= 205; $i++) {
        $rows[] = [
            'id' => sprintf('entry-%03d', $i),
            'category_id' => $category->id,
            'name_ar' => "خدمة {$i}",
            'name_en' => "Service {$i}",
            'number' => sprintf('110%04d', $i),
            'is_whatsapp' => false,
            'order_column' => $i,
            'is_active' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ];
    }
    PhonebookEntry::insert($rows);

    $user = agentUser(['permissions' => [PermissionCatalogue::PHONEBOOK_EDIT]]);
    agentToken($user, [PermissionCatalogue::PHONEBOOK_EDIT]);

    $first = toolPayload(callTool(ListPhonebookEntriesTool::class, [
        'category_id' => $category->id,
        'limit' => 200,
        'offset' => 0,
    ]));
    expect($first['total'])->toBe(205)
        ->and($first['count'])->toBe(200)
        ->and($first['truncated'])->toBeTrue()
        ->and($first['entries'][0]['id'])->toBe('entry-001')
        ->and($first['entries'][199]['id'])->toBe('entry-200');

    $second = toolPayload(callTool(ListPhonebookEntriesTool::class, [
        'category_id' => $category->id,
        'limit' => 200,
        'offset' => 200,
    ]));
    expect($second['total'])->toBe(205)
        ->and($second['count'])->toBe(5)
        ->and($second['truncated'])->toBeFalse()
        ->and($second['entries'][0]['id'])->toBe('entry-201')
        ->and($second['entries'][4]['id'])->toBe('entry-205');

    expect(callTool(ListPhonebookEntriesTool::class, ['offset' => -1])->isError())->toBeTrue();
});
