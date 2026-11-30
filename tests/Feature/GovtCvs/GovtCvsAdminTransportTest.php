<?php

use App\Models\AdminAuditEvent;
use App\Models\GovtOfficial;
use App\Support\Agents\TokenIssuer;

/*
| The GovtCvs admin JSON API lives in routes/admin.php: a first-party Bearer
| token (the mobile app) can write to it, every write is audited, and the
| capability tags still decide who may do what.
*/

it('lets an editor with a mobile token create an official, and audits it', function () {
    $editor = capabilityUser(['govtcvs.view', 'govtcvs.create']);
    $access = $editor->createToken('Phone', ['mobile']);

    $id = $this->withToken($access->plainTextToken)
        ->postJson('/api/v1/admin/govtcvs/officials', ['full_name_ar' => 'مسؤول من التطبيق'])
        ->assertCreated()
        ->json('data.id');

    expect(GovtOfficial::find($id))->not->toBeNull();

    $event = AdminAuditEvent::sole();
    expect($event->action)->toBe('api.v1.admin.govtcvs.officials.store')
        ->and($event->channel)->toBe('bearer')
        ->and($event->token_id)->toBe($access->accessToken->id)
        ->and($event->user_id)->toBe($editor->id)
        ->and($event->input)->toMatchArray(['full_name_ar' => 'مسؤول من التطبيق']);
});

it('still refuses a mobile token without the capability', function () {
    $token = capabilityUser('govtcvs.view')->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)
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
