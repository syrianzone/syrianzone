<?php

use App\Mcp\Tools\Abroad\CreateAbroadCountryTool;
use App\Mcp\Tools\Abroad\CreateAbroadResourceTool;
use App\Mcp\Tools\Abroad\ListAbroadResourcesAdminTool;
use App\Mcp\Tools\Abroad\ToggleAbroadResourceTool;
use App\Mcp\Tools\Abroad\UpdateAbroadResourceTool;
use App\Models\AbroadCountry;
use App\Models\AbroadResource;
use App\Models\User;
use App\Services\Abroad\AbroadDirectory;

beforeEach(function () {
    config()->set('mcp.enabled', true);
    AbroadDirectory::forgetCache();
});

function seedAbroadCountry(string $slug = 'turkey', string $nameAr = 'تركيا', string $nameEn = 'Turkey', string $iso2 = 'TR'): AbroadCountry
{
    return AbroadCountry::create([
        'slug' => $slug,
        'iso2' => $iso2,
        'name_ar' => $nameAr,
        'name_en' => $nameEn,
        'sort_order' => 1,
        'is_active' => true,
    ]);
}

it('enforces capabilities and performs create, update, and toggle via admin HTTP endpoints', function () {
    seedAbroadCountry();

    $plainUser = User::factory()->create(['role' => 'user', 'permissions' => []]);
    $creator = User::factory()->create(['role' => 'user', 'permissions' => ['abroad.create']]);
    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['abroad.edit']]);
    $toggler = User::factory()->create(['role' => 'user', 'permissions' => ['abroad.toggle']]);

    $payload = [
        'slug' => 'tr-legal-aid-test',
        'country' => 'turkey',
        'kind' => 'ngo',
        'name_ar' => 'منظمة الدعم القانوني للسوريين',
        'name_original' => 'Syrian Legal Aid Turkey',
        'name_original_lang' => 'en',
        'publisher' => 'منظمة مسجّلة',
        'url' => 'https://example.org/legal',
        'languages' => ['ar', 'tr'],
        'topics' => ['residence', 'legal_aid'],
        'description_ar' => 'تقدّم استشارات قانونية ومعلومات إجرائية للسوريين المقيمين في تركيا.',
        'verified_at' => '2026-11-30',
        'verified_via' => 'browser',
    ];

    $this->actingAs($plainUser)
        ->postJson('/api/v1/admin/abroad/resources', $payload)
        ->assertForbidden();

    // Create
    $createdResponse = $this->actingAs($creator)
        ->postJson('/api/v1/admin/abroad/resources', $payload)
        ->assertCreated()
        ->assertJsonPath('data.slug', 'tr-legal-aid-test')
        ->assertJsonPath('data.country', 'turkey')
        ->assertJsonPath('data.is_active', true)
        ->assertJsonPath('meta.message', 'تم إضافة المصدر بنجاح');
    assertMatchesContract($createdResponse, 'POST', '/v1/admin/abroad/resources');

    // Duplicate slug is rejected
    $this->actingAs($creator)
        ->postJson('/api/v1/admin/abroad/resources', $payload)
        ->assertUnprocessable();

    // Creator cannot edit or toggle without those capabilities
    $this->actingAs($creator)
        ->putJson('/api/v1/admin/abroad/resources/tr-legal-aid-test', ['name_ar' => 'اسم محدّث'])
        ->assertForbidden();

    $this->actingAs($creator)
        ->patchJson('/api/v1/admin/abroad/resources/tr-legal-aid-test/toggle')
        ->assertForbidden();

    // Editor without abroad.toggle cannot flip is_active through update
    $this->actingAs($editor)
        ->putJson('/api/v1/admin/abroad/resources/tr-legal-aid-test', [
            'is_active' => false,
        ])
        ->assertForbidden();

    // Update (including keeping is_active unchanged and setting channels)
    $updatedResponse = $this->actingAs($editor)
        ->putJson('/api/v1/admin/abroad/resources/tr-legal-aid-test', [
            'name_ar' => 'منظمة الدعم القانوني (محدّث)',
            'url' => 'https://example.org/legal-v2',
            'is_active' => true,
            'channels' => [
                ['platform' => 'facebook', 'url' => 'https://facebook.com/example'],
            ],
        ])
        ->assertOk()
        ->assertJsonPath('data.name_ar', 'منظمة الدعم القانوني (محدّث)')
        ->assertJsonPath('data.url', 'https://example.org/legal-v2')
        ->assertJsonPath('data.channels.0.platform', 'facebook');
    assertMatchesContract($updatedResponse, 'PUT', '/v1/admin/abroad/resources/{slug}');

    // Validation enforces database column length limits for slug (96) and name_original_lang (8)
    $this->actingAs($creator)
        ->postJson('/api/v1/admin/abroad/resources', [
            ...$payload,
            'slug' => str_repeat('a', 97),
            'name_original_lang' => '123456789',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['slug', 'name_original_lang']);

    // Public directory reflects the updated resource (cache was flushed)
    expect(app(AbroadDirectory::class)->resources('turkey'))
        ->toHaveCount(1)
        ->and(app(AbroadDirectory::class)->resources('turkey')[0]['name_ar'])
        ->toBe('منظمة الدعم القانوني (محدّث)');

    // Toggle off hides from public directory
    $toggledResponse = $this->actingAs($toggler)
        ->patchJson('/api/v1/admin/abroad/resources/tr-legal-aid-test/toggle', ['is_active' => false])
        ->assertOk()
        ->assertJsonPath('data.is_active', false);
    assertMatchesContract($toggledResponse, 'PATCH', '/v1/admin/abroad/resources/{slug}/toggle');

    expect(app(AbroadDirectory::class)->resources('turkey'))->toBe([]);
});

it('lists, creates, updates, and toggles abroad resources via admin MCP tools', function () {
    seedAbroadCountry('germany', 'ألمانيا', 'Germany', 'DE');

    agentToken(
        capabilityUser(['abroad.create', 'abroad.edit', 'abroad.toggle']),
        ['abroad.create', 'abroad.edit', 'abroad.toggle'],
    );

    $created = toolPayload(callTool(CreateAbroadResourceTool::class, [
        'slug' => 'de-bamf-portal',
        'country' => 'germany',
        'kind' => 'host_gov',
        'name_ar' => 'المكتب الاتحادي للهجرة واللاجئين',
        'name_original' => 'BAMF',
        'name_original_lang' => 'de',
        'url' => 'https://www.bamf.de',
        'languages' => ['de', 'ar'],
        'topics' => ['residence'],
        'description_ar' => 'الموقع الرسمي للمكتب الاتحادي للهجرة واللاجئين في ألمانيا.',
        'verified_at' => '2026-11-30',
        'verified_via' => 'browser',
    ]));

    expect($created['created'])->toBeTrue()
        ->and($created['resource']['slug'])->toBe('de-bamf-portal')
        ->and($created['resource']['country'])->toBe('germany');

    $listed = toolPayload(callTool(ListAbroadResourcesAdminTool::class, [
        'country' => 'germany',
        'q' => 'BAMF',
    ]));

    expect($listed['count'])->toBe(1)
        ->and($listed['resources'][0]['slug'])->toBe('de-bamf-portal');

    $updated = toolPayload(callTool(UpdateAbroadResourceTool::class, [
        'slug' => 'de-bamf-portal',
        'publisher' => 'وزارة الداخلية الاتحادية الألمانية',
        'verified_at' => '2026-12-01',
    ]));

    expect($updated['updated'])->toBeTrue()
        ->and($updated['resource']['publisher'])->toBe('وزارة الداخلية الاتحادية الألمانية')
        ->and($updated['resource']['verified_at'])->toBe('2026-12-01');

    $toggled = toolPayload(callTool(ToggleAbroadResourceTool::class, [
        'slug' => 'de-bamf-portal',
        'is_active' => false,
    ]));

    expect($toggled['is_active'])->toBeFalse()
        ->and(AbroadResource::where('slug', 'de-bamf-portal')->value('is_active'))->toBeFalse();
});

it('creates abroad countries via HTTP and MCP, rejects duplicates, and flushes cache', function () {
    $plainUser = User::factory()->create(['role' => 'user', 'permissions' => []]);
    $creator = User::factory()->create(['role' => 'user', 'permissions' => ['abroad.create']]);

    $this->actingAs($plainUser)
        ->postJson('/api/v1/admin/abroad/countries', [
            'slug' => 'saudi-arabia',
            'iso2' => 'sa',
            'name_ar' => 'السعودية',
            'name_en' => 'Saudi Arabia',
        ])
        ->assertForbidden();

    $createdRes = $this->actingAs($creator)
        ->postJson('/api/v1/admin/abroad/countries', [
            'slug' => 'saudi-arabia',
            'iso2' => 'sa',
            'name_ar' => 'السعودية',
            'name_en' => 'Saudi Arabia',
        ])
        ->assertCreated()
        ->assertJsonPath('data.slug', 'saudi-arabia')
        ->assertJsonPath('data.iso2', 'SA')
        ->assertJsonPath('data.is_active', true);
    assertMatchesContract($createdRes, 'POST', '/v1/admin/abroad/countries');

    // Duplicate slug or ISO2 and reserved "global" are rejected
    $this->actingAs($creator)
        ->postJson('/api/v1/admin/abroad/countries', [
            'slug' => 'saudi-arabia',
            'iso2' => 'JO',
            'name_ar' => 'مكرر',
            'name_en' => 'Duplicate',
        ])
        ->assertUnprocessable();

    $this->actingAs($creator)
        ->postJson('/api/v1/admin/abroad/countries', [
            'slug' => 'global',
            'iso2' => 'GL',
            'name_ar' => 'عالمي',
            'name_en' => 'Global',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['slug']);

    expect(app(AbroadDirectory::class)->country('saudi-arabia'))->not->toBeNull();

    // MCP create-abroad-country + create-abroad-resource under the new country
    agentToken(
        capabilityUser(['abroad.create']),
        ['abroad.create'],
    );

    $mcpCountry = toolPayload(callTool(CreateAbroadCountryTool::class, [
        'slug' => 'jordan',
        'iso2' => 'jo',
        'name_ar' => 'الأردن',
        'name_en' => 'Jordan',
    ]));

    expect($mcpCountry['created'])->toBeTrue()
        ->and($mcpCountry['country']['slug'])->toBe('jordan')
        ->and($mcpCountry['country']['iso2'])->toBe('JO');

    $mcpResource = toolPayload(callTool(CreateAbroadResourceTool::class, [
        'country' => 'jordan',
        'kind' => 'host_gov',
        'name_ar' => 'بوابة الحكومة الإلكترونية الأردنية',
        'url' => 'https://portal.jordan.gov.jo',
        'languages' => ['ar', 'en'],
        'topics' => ['general'],
        'description_ar' => 'البوابة الرسمية للخدمات الحكومية الإلكترونية في المملكة الأردنية الهاشمية.',
        'verified_at' => '2026-12-01',
        'verified_via' => 'browser',
    ]));

    expect($mcpResource['created'])->toBeTrue()
        ->and($mcpResource['resource']['country'])->toBe('jordan');
});
