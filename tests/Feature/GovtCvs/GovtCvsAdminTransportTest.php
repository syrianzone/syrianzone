<?php

use App\Models\AdminAuditEvent;
use App\Models\GovtOfficial;
use App\Support\Agents\TokenIssuer;

/*
| The GovtCvs admin JSON API lives in routes/admin.php: the browser admin
| pages write to it over their session, a mobile token is refused, every write
| is audited, and the capability tags still decide who may do what.
*/

it('lets an editor create an official, and audits it', function () {
    $editor = capabilityUser(['govtcvs.view', 'govtcvs.create']);

    $id = $this->actingAs($editor)
        ->postJson('/api/v1/admin/govtcvs/officials', ['full_name_ar' => 'مسؤول من اللوحة'])
        ->assertCreated()
        ->json('data.id');

    expect(GovtOfficial::find($id))->not->toBeNull();

    $event = AdminAuditEvent::sole();
    expect($event->action)->toBe('api.v1.admin.govtcvs.officials.store')
        ->and($event->channel)->toBe('session')
        ->and($event->token_id)->toBeNull()
        ->and($event->user_id)->toBe($editor->id)
        ->and($event->input)->toMatchArray(['full_name_ar' => 'مسؤول من اللوحة']);
});

it('refuses a mobile token, whatever its owner may do', function () {
    $token = capabilityUser(['govtcvs.view', 'govtcvs.create'])->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)
        ->postJson('/api/v1/admin/govtcvs/officials', ['full_name_ar' => 'مسؤول'])
        ->assertForbidden();

    expect(GovtOfficial::count())->toBe(0)
        ->and(AdminAuditEvent::count())->toBe(0);
});

it('still refuses a session without the capability', function () {
    $this->actingAs(capabilityUser('govtcvs.view'))
        ->postJson('/api/v1/admin/govtcvs/officials', ['full_name_ar' => 'مسؤول'])
        ->assertForbidden();

    expect(AdminAuditEvent::pluck('status')->all())->toBe([403]);
});

it('refuses an agent token, which belongs on /mcp', function () {
    $plain = app(TokenIssuer::class)->issue(
        owner: capabilityUser(['govtcvs.view', 'govtcvs.create']),
        name: 'agent',
        abilities: ['govtcvs.create'],
        ttl: '30d',
    )['token']->plainTextToken;

    // Agent tokens never authenticate outside /mcp.
    $this->withToken($plain)
        ->postJson('/api/v1/admin/govtcvs/officials', ['full_name_ar' => 'مسؤول'])
        ->assertUnauthorized();
});
