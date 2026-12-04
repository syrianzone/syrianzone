<?php

use App\Models\AdminAuditEvent;
use App\Models\MealPlanPreset;
use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RecipeTag;
use App\Models\User;
use App\Services\Recipes\RecipePolicy;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

beforeEach(function (): void {
    Cache::flush();
    config([
        'services.gemini.api_key' => 'synthetic-gemini-key-for-tests',
        'services.gemini.model' => 'gemini-2.5-flash',
        'services.gemini.base_url' => 'https://generativelanguage.googleapis.com/v1beta',
        'services.gemini.budget_per_minute' => 15,
        'services.gemini.budget_per_day' => 300,
    ]);
});

function auditTestRecipe(array $attributes = []): Recipe
{
    static $seq = 1;
    $n = $seq++;

    return Recipe::create(array_merge([
        'name' => "وصفة تدقيق {$n}",
        'description' => "وصف تدقيق {$n}",
        'slug' => "audit-recipe-{$n}",
        'difficulty' => 'متوسطة',
        'steps' => [['name' => null, 'items' => ['الخطوة الأولى']]],
        'status' => Recipe::STATUS_PENDING,
    ], $attributes));
}

function assertLastAuditEvent(
    User $actor,
    string $action,
    string $method,
    string $path,
    int $status,
    ?array $routeParameters = null,
): AdminAuditEvent {
    $event = AdminAuditEvent::query()->latest('id')->firstOrFail();

    expect($event->user_id)->toBe($actor->id)
        ->and($event->channel)->toBe(AdminAuditEvent::CHANNEL_SESSION)
        ->and($event->token_id)->toBeNull()
        ->and($event->action)->toBe($action)
        ->and($event->method)->toBe($method)
        ->and($event->path)->toBe($path)
        ->and($event->status)->toBe($status);

    if ($routeParameters !== null) {
        foreach ($routeParameters as $paramKey => $expectedValue) {
            expect($event->route_parameters)->toHaveKey($paramKey);
            $actual = $event->route_parameters[$paramKey];
            if (is_array($actual)) {
                expect($actual['id'] ?? null)->toBe((int) $expectedValue);
            } else {
                expect((string) $actual)->toBe((string) $expectedValue);
            }
        }
    }

    if ($status === 403) {
        expect($event->input)->toBeNull();
    }

    return $event;
}

describe('Admin Recipe API authentication, transport, and capability enforcement', function (): void {
    it('returns 401 for unauthenticated requests and records no audit events', function (): void {
        $recipe = auditTestRecipe();

        $this->getJson('/api/v1/admin/recipes')->assertUnauthorized();
        $this->postJson("/api/v1/admin/recipes/{$recipe->id}/approve")->assertUnauthorized();
        $this->deleteJson("/api/v1/admin/recipes/{$recipe->id}")->assertUnauthorized();
        $this->postJson('/api/v1/admin/recipes/bulk-import', ['recipes' => []])->assertUnauthorized();
        $this->getJson('/api/v1/admin/recipes/ai/models')->assertUnauthorized();

        expect(AdminAuditEvent::count())->toBe(0);
    });

    it('refuses Sanctum Bearer tokens via FirstPartyAdminTransport and records zero audit rows', function (): void {
        $superadmin = User::factory()->superadmin()->create([
            'email' => 'audit-superadmin@example.test.invalid',
        ]);
        $token = $superadmin->createToken('mobile-or-external', ['mobile'])->plainTextToken;
        $recipe = auditTestRecipe();

        $this->withToken($token)
            ->getJson('/api/v1/admin/recipes')
            ->assertForbidden();

        $this->withToken($token)
            ->postJson("/api/v1/admin/recipes/{$recipe->id}/approve")
            ->assertForbidden();

        $this->withToken($token)
            ->postJson('/api/v1/admin/recipes/cities', ['name' => 'مدينة مرفوضة'])
            ->assertForbidden();

        expect(AdminAuditEvent::count())->toBe(0);
    });

    it('enforces exact recipes.* capabilities and audits refused 403 writes without input', function (): void {
        $reviewOnly = capabilityUser([RecipePolicy::REVIEW]);
        $editOnly = capabilityUser([RecipePolicy::EDIT]);
        $approveOnly = capabilityUser([RecipePolicy::APPROVE]);

        $recipe = auditTestRecipe();
        $city = RecipeCity::create(['name' => 'درعا', 'slug' => 'daraa']);
        $tag = RecipeTag::create(['name' => 'تراث', 'slug' => 'heritage']);
        $preset = MealPlanPreset::create([
            'name' => 'قالب',
            'slug' => 'audit-preset',
            'start_date' => '2026-07-01',
            'end_date' => '2026-07-07',
            'type' => MealPlanPreset::TYPE_CUSTOM,
            'is_active' => true,
        ]);
        $list = RecipeList::create([
            'user_id' => $reviewOnly->id,
            'name' => 'قائمة قيد المراجعة',
            'slug' => 'review-list',
            'status' => RecipeList::STATUS_REVIEW,
        ]);
        $report = RecipeReport::create([
            'user_id' => $reviewOnly->id,
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $recipe->id,
            'type' => RecipeReport::TYPE_CONTENT_ISSUE,
            'message' => 'ملاحظة للمراجعة',
            'status' => RecipeReport::STATUS_PENDING,
        ]);

        // Plain user cannot read admin endpoints (no audit row for GET).
        $plainUser = User::factory()->create(['email' => 'plain-audit@example.test.invalid']);
        $this->actingAs($plainUser)->getJson('/api/v1/admin/recipes')->assertForbidden();
        expect(AdminAuditEvent::count())->toBe(0);

        // reviewOnly can read all review GET routes, but cannot perform approve/edit/delete/ai/import writes.
        $this->actingAs($reviewOnly)->getJson('/api/v1/admin/recipes')
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->actingAs($reviewOnly)->getJson("/api/v1/admin/recipes/{$recipe->id}")->assertOk();
        $this->actingAs($reviewOnly)->getJson('/api/v1/admin/recipes/reports')->assertOk();
        $this->actingAs($reviewOnly)->getJson('/api/v1/admin/recipes/lists')->assertOk();
        $this->actingAs($reviewOnly)->getJson('/api/v1/admin/recipes/cities')->assertOk();
        $this->actingAs($reviewOnly)->getJson('/api/v1/admin/recipes/tags')->assertOk();
        $this->actingAs($reviewOnly)->getJson('/api/v1/admin/recipes/anonymous-authors')->assertOk();
        $this->actingAs($reviewOnly)->getJson('/api/v1/admin/recipes/meal-plan-presets')->assertOk();
        $this->actingAs($reviewOnly)->getJson('/api/v1/admin/recipes/settings')->assertOk();
        expect(AdminAuditEvent::count())->toBe(0);

        // Refused writes record 403 audit events with null input.
        $this->actingAs($reviewOnly)->postJson("/api/v1/admin/recipes/{$recipe->id}/approve")
            ->assertForbidden();
        assertLastAuditEvent($reviewOnly, 'api.v1.admin.recipes.approve', 'POST', "/api/v1/admin/recipes/{$recipe->id}/approve", 403);

        $this->actingAs($reviewOnly)->postJson('/api/v1/admin/recipes/cities', ['name' => 'مدينة'])
            ->assertForbidden();
        assertLastAuditEvent($reviewOnly, 'api.v1.admin.recipes.cities.store', 'POST', '/api/v1/admin/recipes/cities', 403);

        $this->actingAs($reviewOnly)->deleteJson("/api/v1/admin/recipes/{$recipe->id}")
            ->assertForbidden();
        assertLastAuditEvent($reviewOnly, 'api.v1.admin.recipes.destroy', 'DELETE', "/api/v1/admin/recipes/{$recipe->id}", 403);

        // Cross-capability checks: editOnly cannot approve, delete, ai, or import; approveOnly cannot edit or delete.
        $this->actingAs($editOnly)->postJson("/api/v1/admin/recipes/{$recipe->id}/reject", ['reason' => 'سبب رفض'])
            ->assertForbidden();
        $this->actingAs($editOnly)->putJson("/api/v1/admin/recipes/reports/{$report->id}", ['status' => RecipeReport::STATUS_FIXED])
            ->assertForbidden();
        $this->actingAs($editOnly)->postJson("/api/v1/admin/recipes/lists/{$list->id}/approve")
            ->assertForbidden();
        $this->actingAs($editOnly)->getJson('/api/v1/admin/recipes/ai/models')
            ->assertForbidden();
        $this->actingAs($editOnly)->postJson('/api/v1/admin/recipes/ai/process', ['steps' => 'خطوة'])
            ->assertForbidden();
        $this->actingAs($editOnly)->postJson('/api/v1/admin/recipes/ai/bulk-tag', ['ids' => [$recipe->id]])
            ->assertForbidden();
        $this->actingAs($editOnly)->postJson('/api/v1/admin/recipes/bulk-import', ['recipes' => [['name' => 'وصفة']]])
            ->assertForbidden();

        $this->actingAs($approveOnly)->postJson('/api/v1/admin/recipes/tags', ['name' => 'وسم جديد'])
            ->assertForbidden();
        $this->actingAs($approveOnly)->putJson('/api/v1/admin/recipes/settings', ['gemini_model' => 'gemini-2.5-flash'])
            ->assertForbidden();
        $this->actingAs($approveOnly)->deleteJson("/api/v1/admin/recipes/cities/{$city->id}")
            ->assertForbidden();
        $this->actingAs($approveOnly)->deleteJson("/api/v1/admin/recipes/tags/{$tag->id}")
            ->assertForbidden();
        $this->actingAs($approveOnly)->deleteJson("/api/v1/admin/recipes/meal-plan-presets/{$preset->id}")
            ->assertForbidden();
        $this->actingAs($approveOnly)->deleteJson("/api/v1/admin/recipes/reports/{$report->id}")
            ->assertForbidden();
    });
});

describe('Admin Recipe API audit trail across all write routes', function (): void {
    it('audits recipe moderation writes: approve, reject, unpublish, bulk, and destroy', function (): void {
        $approver = capabilityUser([RecipePolicy::REVIEW, RecipePolicy::APPROVE]);
        $deleter = capabilityUser([RecipePolicy::DELETE]);

        $r1 = auditTestRecipe(['status' => Recipe::STATUS_PENDING]);
        $r2 = auditTestRecipe(['status' => Recipe::STATUS_PENDING]);

        $this->actingAs($approver)
            ->postJson("/api/v1/admin/recipes/{$r1->id}/approve")
            ->assertOk();
        assertLastAuditEvent($approver, 'api.v1.admin.recipes.approve', 'POST', "/api/v1/admin/recipes/{$r1->id}/approve", 200, ['recipe' => (string) $r1->id]);

        $this->actingAs($approver)
            ->postJson("/api/v1/admin/recipes/{$r1->id}/unpublish")
            ->assertOk();
        assertLastAuditEvent($approver, 'api.v1.admin.recipes.unpublish', 'POST', "/api/v1/admin/recipes/{$r1->id}/unpublish", 200, ['recipe' => (string) $r1->id]);

        $this->actingAs($approver)
            ->postJson("/api/v1/admin/recipes/{$r2->id}/reject", ['reason' => 'المكونات غير مكتملة'])
            ->assertOk();
        $rejectEvent = assertLastAuditEvent($approver, 'api.v1.admin.recipes.reject', 'POST', "/api/v1/admin/recipes/{$r2->id}/reject", 200, ['recipe' => (string) $r2->id]);
        expect($rejectEvent->input)->toBe(['reason' => 'المكونات غير مكتملة']);

        $this->actingAs($approver)
            ->postJson('/api/v1/admin/recipes/bulk', ['ids' => [$r1->id, $r2->id], 'action' => 'approve'])
            ->assertOk();
        $bulkEvent = assertLastAuditEvent($approver, 'api.v1.admin.recipes.bulk', 'POST', '/api/v1/admin/recipes/bulk', 200);
        expect($bulkEvent->input)->toBe(['ids' => [$r1->id, $r2->id], 'action' => 'approve']);

        $this->actingAs($deleter)
            ->deleteJson("/api/v1/admin/recipes/{$r1->id}")
            ->assertOk();
        assertLastAuditEvent($deleter, 'api.v1.admin.recipes.destroy', 'DELETE', "/api/v1/admin/recipes/{$r1->id}", 200, ['recipe' => (string) $r1->id]);
    });

    it('audits reports and recipe-lists moderation writes', function (): void {
        $reporter = User::factory()->create(['email' => 'reporter-audit@example.test.invalid']);
        $approver = capabilityUser([RecipePolicy::APPROVE]);
        $deleter = capabilityUser([RecipePolicy::DELETE]);

        $recipe = auditTestRecipe(['status' => Recipe::STATUS_APPROVED]);
        $rep1 = RecipeReport::create([
            'user_id' => $reporter->id,
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $recipe->id,
            'type' => RecipeReport::TYPE_CONTENT_ISSUE,
            'message' => 'بلاغ أول',
            'status' => RecipeReport::STATUS_PENDING,
        ]);
        $rep2 = RecipeReport::create([
            'user_id' => $reporter->id,
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $recipe->id,
            'type' => RecipeReport::TYPE_FEEDBACK,
            'message' => 'بلاغ ثانٍ',
            'status' => RecipeReport::STATUS_PENDING,
        ]);

        $this->actingAs($approver)
            ->putJson("/api/v1/admin/recipes/reports/{$rep1->id}", [
                'status' => RecipeReport::STATUS_FIXED,
                'admin_note' => 'تمت المراجعة',
                'admin_reply' => 'شكراً للملاحظة',
            ])
            ->assertOk();
        assertLastAuditEvent($approver, 'api.v1.admin.recipes.reports.update', 'PUT', "/api/v1/admin/recipes/reports/{$rep1->id}", 200, ['report' => (string) $rep1->id]);

        $this->actingAs($approver)
            ->postJson('/api/v1/admin/recipes/reports/bulk', ['ids' => [$rep2->id], 'action' => 'mark_rejected'])
            ->assertOk();
        assertLastAuditEvent($approver, 'api.v1.admin.recipes.reports.bulk', 'POST', '/api/v1/admin/recipes/reports/bulk', 200);

        $this->actingAs($deleter)
            ->deleteJson("/api/v1/admin/recipes/reports/{$rep2->id}")
            ->assertOk();
        assertLastAuditEvent($deleter, 'api.v1.admin.recipes.reports.destroy', 'DELETE', "/api/v1/admin/recipes/reports/{$rep2->id}", 200, ['report' => (string) $rep2->id]);

        $list1 = RecipeList::create([
            'user_id' => $reporter->id,
            'name' => 'قائمة أولى',
            'slug' => 'audit-list-1',
            'status' => RecipeList::STATUS_REVIEW,
        ]);
        $list2 = RecipeList::create([
            'user_id' => $reporter->id,
            'name' => 'قائمة ثانية',
            'slug' => 'audit-list-2',
            'status' => RecipeList::STATUS_REVIEW,
        ]);

        $this->actingAs($approver)
            ->postJson("/api/v1/admin/recipes/lists/{$list1->id}/approve")
            ->assertOk();
        assertLastAuditEvent($approver, 'api.v1.admin.recipes.lists.approve', 'POST', "/api/v1/admin/recipes/lists/{$list1->id}/approve", 200, ['recipeList' => (string) $list1->id]);

        $this->actingAs($approver)
            ->postJson("/api/v1/admin/recipes/lists/{$list2->id}/reject")
            ->assertOk();
        assertLastAuditEvent($approver, 'api.v1.admin.recipes.lists.reject', 'POST', "/api/v1/admin/recipes/lists/{$list2->id}/reject", 200, ['recipeList' => (string) $list2->id]);

        $this->actingAs($approver)
            ->postJson('/api/v1/admin/recipes/lists/bulk', ['ids' => [$list1->id, $list2->id], 'action' => 'approve'])
            ->assertOk();
        assertLastAuditEvent($approver, 'api.v1.admin.recipes.lists.bulk', 'POST', '/api/v1/admin/recipes/lists/bulk', 200);
    });

    it('audits cities, tags, anonymous authors, presets CRUD, and settings update', function (): void {
        $editor = capabilityUser([RecipePolicy::EDIT]);
        $deleter = capabilityUser([RecipePolicy::DELETE]);
        // RecipeAdminService::deleteCity/deleteTag authorize RecipePolicy::EDIT while the route requires recipes.delete.
        $cityTagDeleter = capabilityUser([RecipePolicy::EDIT, RecipePolicy::DELETE]);

        // Cities CRUD
        $cityId = $this->actingAs($editor)->postJson('/api/v1/admin/recipes/cities', [
            'name' => 'اللاذقية',
            'slug' => 'latakia',
            'governorate_id' => 'latakia',
        ])->assertCreated()->json('data.id');
        assertLastAuditEvent($editor, 'api.v1.admin.recipes.cities.store', 'POST', '/api/v1/admin/recipes/cities', 201);

        $this->actingAs($editor)->putJson("/api/v1/admin/recipes/cities/{$cityId}", [
            'name' => 'اللاذقية الساحلية',
            'slug' => 'latakia',
            'governorate_id' => 'latakia',
        ])->assertOk();
        assertLastAuditEvent($editor, 'api.v1.admin.recipes.cities.update', 'PUT', "/api/v1/admin/recipes/cities/{$cityId}", 200, ['city' => (string) $cityId]);

        $this->actingAs($cityTagDeleter)->deleteJson("/api/v1/admin/recipes/cities/{$cityId}")->assertOk();
        assertLastAuditEvent($cityTagDeleter, 'api.v1.admin.recipes.cities.destroy', 'DELETE', "/api/v1/admin/recipes/cities/{$cityId}", 200, ['city' => (string) $cityId]);

        // Tags CRUD
        $tagId = $this->actingAs($editor)->postJson('/api/v1/admin/recipes/tags', [
            'name' => 'حلويات شامية',
            'slug' => 'shami-sweets',
        ])->assertCreated()->json('data.id');
        assertLastAuditEvent($editor, 'api.v1.admin.recipes.tags.store', 'POST', '/api/v1/admin/recipes/tags', 201);

        $this->actingAs($editor)->putJson("/api/v1/admin/recipes/tags/{$tagId}", [
            'name' => 'حلويات سورية',
            'slug' => 'syrian-sweets',
        ])->assertOk();
        assertLastAuditEvent($editor, 'api.v1.admin.recipes.tags.update', 'PUT', "/api/v1/admin/recipes/tags/{$tagId}", 200, ['tag' => (string) $tagId]);

        $this->actingAs($cityTagDeleter)->deleteJson("/api/v1/admin/recipes/tags/{$tagId}")->assertOk();
        assertLastAuditEvent($cityTagDeleter, 'api.v1.admin.recipes.tags.destroy', 'DELETE', "/api/v1/admin/recipes/tags/{$tagId}", 200, ['tag' => (string) $tagId]);

        // Anonymous authors
        $this->actingAs($editor)->postJson('/api/v1/admin/recipes/anonymous-authors', [
            'name' => 'مطبخ التراث',
            'bio' => 'وصفات شعبية موثقة',
        ])->assertCreated();
        assertLastAuditEvent($editor, 'api.v1.admin.recipes.anonymous-authors.store', 'POST', '/api/v1/admin/recipes/anonymous-authors', 201);

        // Meal plan presets CRUD
        $presetId = $this->actingAs($editor)->postJson('/api/v1/admin/recipes/meal-plan-presets', [
            'name' => 'رمضان 2027',
            'slug' => 'ramadan-2027',
            'start_date' => '2027-02-08',
            'end_date' => '2027-03-09',
            'type' => MealPlanPreset::TYPE_RAMADAN,
            'is_active' => true,
        ])->assertCreated()->json('data.id');
        assertLastAuditEvent($editor, 'api.v1.admin.recipes.meal-plan-presets.store', 'POST', '/api/v1/admin/recipes/meal-plan-presets', 201);

        $this->actingAs($editor)->putJson("/api/v1/admin/recipes/meal-plan-presets/{$presetId}", [
            'name' => 'رمضان 2027 المعدّل',
        ])->assertOk();
        assertLastAuditEvent($editor, 'api.v1.admin.recipes.meal-plan-presets.update', 'PUT', "/api/v1/admin/recipes/meal-plan-presets/{$presetId}", 200, ['preset' => (string) $presetId]);

        $this->actingAs($deleter)->deleteJson("/api/v1/admin/recipes/meal-plan-presets/{$presetId}")->assertOk();
        assertLastAuditEvent($deleter, 'api.v1.admin.recipes.meal-plan-presets.destroy', 'DELETE', "/api/v1/admin/recipes/meal-plan-presets/{$presetId}", 200, ['preset' => (string) $presetId]);

        // Settings update
        $cityForSetting = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus']);
        $tagForSetting = RecipeTag::create(['name' => 'سريعة', 'slug' => 'quick']);

        $this->actingAs($editor)->putJson('/api/v1/admin/recipes/settings', [
            'default_city_id' => $cityForSetting->id,
            'gemini_model' => 'gemini-2.5-flash',
            'randomizer_tag_ids' => [$tagForSetting->id],
        ])->assertOk();
        assertLastAuditEvent($editor, 'api.v1.admin.recipes.settings.update', 'PUT', '/api/v1/admin/recipes/settings', 200);
    });

    it('audits AI endpoints and bulk JSON import with faked Gemini HTTP calls', function (): void {
        $aiStaff = capabilityUser([RecipePolicy::AI]);
        $importer = capabilityUser([RecipePolicy::IMPORT]);

        $tag = RecipeTag::create(['name' => 'غداء', 'slug' => 'lunch']);
        $city = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
        $recipe = auditTestRecipe(['name' => 'مجدرة', 'status' => Recipe::STATUS_APPROVED]);

        $processJson = json_encode([
            'ingredient_groups' => [
                ['name' => null, 'items' => [['name' => 'عدس', 'amount' => '1', 'unit' => 'كوب', 'descriptor' => null]]],
            ],
            'step_groups' => [
                ['name' => null, 'items' => ['اسلق العدس']],
            ],
            'suggested_tags' => ['غداء'],
        ], JSON_UNESCAPED_UNICODE);

        $bulkTagJson = json_encode([
            'results' => [
                ['id' => $recipe->id, 'tags' => ['غداء']],
            ],
        ], JSON_UNESCAPED_UNICODE);

        Http::fake([
            'https://generativelanguage.googleapis.com/v1beta/models' => Http::response([
                'models' => [
                    ['name' => 'models/gemini-2.5-flash', 'displayName' => 'Gemini 2.5 Flash', 'supportedGenerationMethods' => ['generateContent']],
                ],
            ], 200),
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent' => Http::sequence()
                ->push(['candidates' => [['content' => ['parts' => [['text' => $processJson]]]]]], 200)
                ->push(['candidates' => [['content' => ['parts' => [['text' => $bulkTagJson]]]]]], 200),
        ]);

        // GET ai/models does not write an audit row.
        $this->actingAs($aiStaff)->getJson('/api/v1/admin/recipes/ai/models')
            ->assertOk()
            ->assertJsonPath('data.configured', true);
        expect(AdminAuditEvent::count())->toBe(0);

        $this->actingAs($aiStaff)->postJson('/api/v1/admin/recipes/ai/process', [
            'ingredients' => 'كوب عدس',
            'steps' => 'اسلق العدس',
            'locale' => 'ar',
        ])->assertOk();
        assertLastAuditEvent($aiStaff, 'api.v1.admin.recipes.ai.process', 'POST', '/api/v1/admin/recipes/ai/process', 200);

        $this->actingAs($aiStaff)->postJson('/api/v1/admin/recipes/ai/bulk-tag', [
            'ids' => [$recipe->id],
        ])->assertOk();
        assertLastAuditEvent($aiStaff, 'api.v1.admin.recipes.ai.bulk-tag', 'POST', '/api/v1/admin/recipes/ai/bulk-tag', 200);
        expect($recipe->fresh('tags')->tags->pluck('id')->all())->toBe([$tag->id]);

        $this->actingAs($importer)->postJson('/api/v1/admin/recipes/bulk-import', [
            'recipes' => [
                [
                    'name' => 'شيش برك حلبي',
                    'description' => 'عجين محشو باللحم مطبوخ باللبن',
                    'city' => $city->name,
                    'difficulty' => 'متوسطة',
                    'steps' => ['تحضير العجين', 'الطبخ باللبن'],
                    'tags' => ['غداء'],
                ],
            ],
        ])->assertOk()
            ->assertJsonPath('data.success', 1);
        assertLastAuditEvent($importer, 'api.v1.admin.recipes.bulk-import', 'POST', '/api/v1/admin/recipes/bulk-import', 200);
    });
});
