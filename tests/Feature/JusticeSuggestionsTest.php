<?php

use App\Exceptions\ActionNotAllowed;
use App\Mcp\Tools\Suggestions\ListDirectorySuggestionsTool;
use App\Mcp\Tools\Suggestions\ReviewDirectorySuggestionTool;
use App\Models\DirectorySuggestion;
use App\Models\User;
use App\Services\Admin\AdminOverview;
use App\Support\Facts;
use App\Support\Permissions\PermissionCatalogue;
use Inertia\Testing\AssertableInertia;

test('guests are rejected with 401 and banned users with 403 when submitting justice suggestions', function () {
    $this->postJson('/api/v1/suggestions/justice', [
        'kind' => 'add',
        'title' => 'حكم قضائي جديد',
        'details' => 'تفاصيل مقترحة لإضافة حكم قضائي جديد إلى ملف العدالة الانتقالية.',
    ])->assertUnauthorized();

    $banned = User::factory()->create(['is_banned' => true]);

    $this->actingAs($banned)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'add',
            'title' => 'حكم قضائي جديد',
            'details' => 'تفاصيل مقترحة لإضافة حكم قضائي جديد إلى ملف العدالة الانتقالية.',
        ])
        ->assertForbidden();
});

test('signed-in user can submit an add justice suggestion with structured payload and unknown keys stripped', function () {
    $user = User::factory()->create();

    $response = $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'add',
            'title' => 'حكم بحق ضابط سابق في دمشق',
            'details' => 'صدر حكم قضائي وجاهي عن محكمة الجنايات الرابعة بدمشق بحق متورط في انتهاكات.',
            'source_url' => 'https://t.me/SyrMOfj/3100',
            'payload' => [
                'section' => 'verdict',
                'role' => 'ضابط سابق في الفرع الأمني',
                'verdict_status' => 'death',
                'court' => 'محكمة الجنايات الرابعة بدمشق',
                'verdict_date' => '2026-08-11',
                'ignored_key' => 'should be stripped',
            ],
        ])
        ->assertCreated()
        ->assertJsonStructure(['data' => ['id'], 'meta' => ['message']])
        ->assertJsonMissingPath('id')
        ->assertJsonMissingPath('message');

    $suggestion = DirectorySuggestion::forModule('justice')->find($response->json('data.id'));

    expect($suggestion)->not->toBeNull()
        ->and($suggestion->kind)->toBe('add')
        ->and($suggestion->title)->toBe('حكم بحق ضابط سابق في دمشق')
        ->and($suggestion->source_url)->toBe('https://t.me/SyrMOfj/3100')
        ->and($suggestion->payload)->toBe([
            'section' => 'verdict',
            'role' => 'ضابط سابق في الفرع الأمني',
            'verdict_status' => 'death',
            'court' => 'محكمة الجنايات الرابعة بدمشق',
            'verdict_date' => '2026-08-11',
        ]);
});

test('justice suggestion validation rejects invalid payload fields, missing add title, short details, and invalid targets', function () {
    $user = User::factory()->create();

    // Invalid payload.section, payload.verdict_status, and malformed payload.verdict_date
    $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'add',
            'title' => 'اختبار التحقق',
            'details' => 'تفاصيل كافية الطول لاختبار قواعد التحقق الخاصة بالعدالة الانتقالية.',
            'payload' => [
                'section' => 'unknown_section',
                'verdict_status' => 'acquitted',
                'verdict_date' => '11-08-2026',
            ],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors([
            'payload.section',
            'payload.verdict_status',
            'payload.verdict_date',
        ]);

    // Missing title on add + short details
    $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'add',
            'details' => 'قصير',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['title', 'details']);

    // Invalid target_id: wrong prefix
    $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'edit',
            'target_id' => 'unknown:123',
            'details' => 'محاولة تعديل سجل ببادئة غير معروفة في ملف العدالة.',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['target_id']);

    // Invalid target_id: nonexistent verdict
    $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'edit',
            'target_id' => 'verdict:v-9999-01-01-nonexistent',
            'details' => 'محاولة تعديل حكم غير موجود في بيانات العدالة الانتقالية.',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['target_id']);

    // Invalid target_id: nonexistent hierarchy member
    $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'edit',
            'target_id' => 'hierarchy:شخص غير موجود في الهرم',
            'details' => 'محاولة تعديل اسم غير موجود في هرم النظام السابق.',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['target_id']);

    // Invalid target_id: nonexistent detainee
    $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'edit',
            'target_id' => 'detainee:موقوف غير موجود',
            'details' => 'محاولة تعديل اسم غير موجود في قائمة الموقوفين.',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['target_id']);
});

test('signed-in user can submit edit suggestions targeting verdicts, hierarchy, detainees, and general justice records', function () {
    $user = User::factory()->create();
    $facts = Facts::json('justice');

    $firstVerdict = $facts['verdicts'][0];
    $hierarchyRoot = $facts['hierarchy']['root'];
    $groupMember = $facts['hierarchy']['groups'][0]['members'][0];
    $firstIndividual = $facts['individuals'][0];

    // 1. Verdict target (with omitted title -> falls back to target_label)
    $verdictRes = $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'edit',
            'target_id' => 'verdict:'.$firstVerdict['id'],
            'details' => 'يرجى إضافة رابط البيان الرسمي الكامل الصادر عن المحكمة.',
        ])
        ->assertCreated();

    $verdictSuggestion = DirectorySuggestion::findOrFail($verdictRes->json('data.id'));
    expect($verdictSuggestion->target_id)->toBe('verdict:'.$firstVerdict['id'])
        ->and($verdictSuggestion->target_label)->toContain($firstVerdict['name'])
        ->and($verdictSuggestion->target_label)->toContain($firstVerdict['verdictLabel'])
        ->and($verdictSuggestion->title)->toBe($verdictSuggestion->target_label);

    // 2. Hierarchy root target
    $rootRes = $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'edit',
            'target_id' => 'hierarchy:'.$hierarchyRoot['name'],
            'details' => 'تحديث الوصف المرتبط برأس النظام السابق وإضافة مرجع الحكم الغيابي.',
        ])
        ->assertCreated();

    $rootSuggestion = DirectorySuggestion::findOrFail($rootRes->json('data.id'));
    expect($rootSuggestion->target_id)->toBe('hierarchy:'.$hierarchyRoot['name'])
        ->and($rootSuggestion->target_label)->toBe($hierarchyRoot['name']);

    // 3. Hierarchy group member target
    $memberRes = $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'edit',
            'target_id' => 'hierarchy:'.$groupMember['name'],
            'details' => 'تصحيح المسمى الوظيفي وتاريخ تولي المنصب الأمني.',
        ])
        ->assertCreated();

    $memberSuggestion = DirectorySuggestion::findOrFail($memberRes->json('data.id'));
    expect($memberSuggestion->target_id)->toBe('hierarchy:'.$groupMember['name'])
        ->and($memberSuggestion->target_label)->toBe($groupMember['name']);

    // 4. Detainee target
    $detaineeRes = $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'edit',
            'target_id' => 'detainee:'.$firstIndividual['name'],
            'details' => 'إضافة مرجع الحكم القضائي الصادر بحقه إلى بطاقة التوقيف.',
        ])
        ->assertCreated();

    $detaineeSuggestion = DirectorySuggestion::findOrFail($detaineeRes->json('data.id'));
    expect($detaineeSuggestion->target_id)->toBe('detainee:'.$firstIndividual['name'])
        ->and($detaineeSuggestion->target_label)->toBe($firstIndividual['name']);

    // 5. General edit without target_id (with explicit title)
    $generalRes = $this->actingAs($user)
        ->postJson('/api/v1/suggestions/justice', [
            'kind' => 'edit',
            'title' => 'تحديث إحصائية إجمالي الموقوفين',
            'details' => 'صدرت إحصائية محدثة عن وزارة الداخلية تتضمن أرقاماً جديدة.',
            'payload' => ['section' => 'general'],
        ])
        ->assertCreated();

    $generalSuggestion = DirectorySuggestion::findOrFail($generalRes->json('data.id'));
    expect($generalSuggestion->target_id)->toBeNull()
        ->and($generalSuggestion->target_label)->toBeNull()
        ->and($generalSuggestion->title)->toBe('تحديث إحصائية إجمالي الموقوفين');
});

test('justice.edit moderator can access admin page, inbox, overview counts, and review suggestions while others are forbidden', function () {
    $submitter = User::factory()->create();

    $first = DirectorySuggestion::create([
        'module' => 'justice',
        'kind' => 'add',
        'title' => 'حكم جديد مقترح',
        'details' => 'تفاصيل حكم جديد لم يُدرج بعد في القائمة.',
        'payload' => ['section' => 'verdict', 'verdict_status' => 'life'],
        'user_id' => $submitter->id,
        'status' => 'pending',
    ]);

    $second = DirectorySuggestion::create([
        'module' => 'justice',
        'kind' => 'edit',
        'target_id' => 'detainee:عاطف نجيب',
        'target_label' => 'عاطف نجيب',
        'title' => 'تصحيح سجل موقوف',
        'details' => 'تحديث معلومات التوقيف والمرجع الرسمي.',
        'user_id' => $submitter->id,
        'status' => 'pending',
    ]);

    $plainUser = User::factory()->create(['role' => 'user']);
    $otherEditor = capabilityUser(PermissionCatalogue::PHONEBOOK_EDIT);

    foreach ([$plainUser, $otherEditor] as $unauthorized) {
        $this->actingAs($unauthorized)->get('/admin/justice')->assertForbidden();
        $this->actingAs($unauthorized)->getJson('/api/v1/admin/justice/suggestions')->assertForbidden();
        $this->actingAs($unauthorized)->postJson("/api/v1/admin/justice/suggestions/{$first->id}/accept")->assertForbidden();
        $this->actingAs($unauthorized)->postJson("/api/v1/admin/justice/suggestions/{$first->id}/dismiss")->assertForbidden();
    }

    $justiceEditor = capabilityUser(PermissionCatalogue::JUSTICE_EDIT);

    // Admin Inertia page
    $this->actingAs($justiceEditor)
        ->get('/admin/justice')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('Admin/Justice/Index')
            ->where('pendingSuggestionsCount', 2)
        );

    // Admin suggestions list
    $this->actingAs($justiceEditor)
        ->getJson('/api/v1/admin/justice/suggestions?status=pending')
        ->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('meta.counts.pending', 2);

    // Incoming suggestions overview
    $this->actingAs($justiceEditor)
        ->getJson('/api/v1/admin/suggestions/overview')
        ->assertOk()
        ->assertJsonPath('data.total_pending', 2)
        ->assertJsonPath('data.sections.0.id', 'justice')
        ->assertJsonPath('data.sections.0.admin_url', '/admin/justice')
        ->assertJsonPath('data.sections.0.pending_count', 2);

    // AdminOverview::pendingCountsFor
    $overview = app(AdminOverview::class);
    $counts = $overview->pendingCountsFor($justiceEditor);
    expect($counts)->toHaveKey('justice')
        ->and($counts['justice'])->toBe(2)
        ->and($counts['suggestions'])->toBe(2);

    expect($overview->pendingCountsFor($otherEditor))->not->toHaveKey('justice');

    // Accept with resolution_note -> target_edit_url is null
    $this->actingAs($justiceEditor)
        ->postJson("/api/v1/admin/justice/suggestions/{$first->id}/accept", [
            'resolution_note' => 'تم التحديث في ملف البيانات.',
        ])
        ->assertOk()
        ->assertJsonPath('data.status', 'accepted')
        ->assertJsonPath('data.resolution_note', 'تم التحديث في ملف البيانات.')
        ->assertJsonPath('data.target_edit_url', null);

    // Double review returns 409
    $this->actingAs($justiceEditor)
        ->postJson("/api/v1/admin/justice/suggestions/{$first->id}/dismiss")
        ->assertStatus(409);

    // Dismiss second suggestion
    $this->actingAs($justiceEditor)
        ->postJson("/api/v1/admin/justice/suggestions/{$second->id}/dismiss", [
            'resolution_note' => 'مكرر مع سجل آخر.',
        ])
        ->assertOk()
        ->assertJsonPath('data.status', 'dismissed')
        ->assertJsonPath('data.target_edit_url', null);
});

test('MCP directory suggestion tools enforce justice.edit and allow listing and reviewing justice suggestions', function () {
    $submitter = User::factory()->create();

    $suggestion = DirectorySuggestion::create([
        'module' => 'justice',
        'kind' => 'add',
        'title' => 'إضافة حكم جديد عبر المقترحات',
        'details' => 'تفاصيل حكم جديد للمراجعة عبر أدوات الوكيل.',
        'payload' => ['section' => 'verdict', 'verdict_status' => 'prison'],
        'user_id' => $submitter->id,
        'status' => 'pending',
    ]);

    // Token with phonebook.edit only is refused for justice list & review
    $otherEditor = agentUser(['permissions' => [PermissionCatalogue::PHONEBOOK_EDIT]]);
    agentToken($otherEditor, [PermissionCatalogue::PHONEBOOK_EDIT]);

    $deniedList = callTool(ListDirectorySuggestionsTool::class, ['module' => 'justice']);
    expect($deniedList->isError())->toBeTrue()
        ->and(toolText($deniedList))->toContain('Permission denied');

    $deniedReview = callTool(ReviewDirectorySuggestionTool::class, [
        'module' => 'justice',
        'id' => $suggestion->id,
        'decision' => 'accepted',
    ]);
    expect($deniedReview->isError())->toBeTrue()
        ->and(toolText($deniedReview))->toContain(ActionNotAllowed::missing(PermissionCatalogue::JUSTICE_EDIT)->getMessage());
    expect($suggestion->fresh()->status)->toBe('pending');

    // Token with justice.edit can list and review
    $justiceAgent = agentUser(['permissions' => [PermissionCatalogue::JUSTICE_EDIT]]);
    agentToken($justiceAgent, [PermissionCatalogue::JUSTICE_EDIT]);

    $listed = toolPayload(callTool(ListDirectorySuggestionsTool::class, ['module' => 'justice']));
    expect($listed['modules'])->toBe(['justice'])
        ->and($listed['count'])->toBe(1)
        ->and($listed['suggestions'][0]['id'])->toBe($suggestion->id)
        ->and($listed['suggestions'][0]['module'])->toBe('justice');

    $reviewed = toolPayload(callTool(ReviewDirectorySuggestionTool::class, [
        'module' => 'justice',
        'id' => $suggestion->id,
        'decision' => 'accepted',
        'resolution_note' => 'تمت المراجعة والاعتماد.',
    ]));

    expect($reviewed['reviewed'])->toBeTrue()
        ->and($reviewed['suggestion']['status'])->toBe('accepted')
        ->and($reviewed['suggestion']['resolution_note'])->toBe('تمت المراجعة والاعتماد.');
    expect($suggestion->fresh()->status)->toBe('accepted');
});
