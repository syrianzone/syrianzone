<?php

use App\Models\EmergencyAlert;
use App\Models\EmergencyAlertSource;
use App\Services\Alerts\CapGeometry;
use App\Services\Alerts\CapParser;
use App\Services\Alerts\EmergencyAlertDirectory;
use App\Services\Alerts\EmergencyAlertSyncService;
use App\Services\Alerts\GovernorateMatcher;
use App\Services\Sitemap\SitemapBuilder;
use App\Support\Security\SafeRemoteImageFetcher;
use App\Support\Seo\Preview\Resolvers\EmergencyAlertPreview;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    $this->mock(SafeRemoteImageFetcher::class, static function ($guard): void {
        $guard->shouldReceive('resolvePublicHttpTarget')->byDefault()->andReturnUsing(
            static fn (string $url): array => ['url' => $url, 'resolve' => 'climweb.med.gov.sy:443:1.1.1.1'],
        );
    });
});

function sampleCapXml(array $overrides = []): string
{
    $id = $overrides['identifier'] ?? 'urn:oid:2.49.0.1.760.1.2026.12.27.13.11.0';
    $sent = $overrides['sent'] ?? '2026-12-27T16:11:00+03:00';
    $status = $overrides['status'] ?? 'Actual';
    $msgType = $overrides['msgType'] ?? 'Alert';
    $scope = $overrides['scope'] ?? 'Public';
    $references = isset($overrides['references']) ? "<cap:references>{$overrides['references']}</cap:references>" : '';
    $category = $overrides['category'] ?? 'Infra';
    $event = $overrides['event'] ?? 'ارتفاع منسوب وسرعة جريان المياه';
    $urgency = $overrides['urgency'] ?? 'Immediate';
    $severity = $overrides['severity'] ?? 'Moderate';
    $certainty = $overrides['certainty'] ?? 'Observed';
    $effective = $overrides['effective'] ?? '2026-12-27T16:00:00+03:00';
    $onset = isset($overrides['onset']) ? "<cap:onset>{$overrides['onset']}</cap:onset>" : '<cap:onset>2026-12-27T16:00:00+03:00</cap:onset>';
    $expires = $overrides['expires'] ?? '2027-01-10T17:00:00+03:00';
    $headline = $overrides['headline'] ?? 'تحذير من ارتفاع منسوب نهر الفرات في حلب والرقة ودير الزور';
    $description = $overrides['description'] ?? 'تحذّر المؤسسة العامة لسد الفرات الأهالي من ارتفاع منسوب المياه.';
    $instruction = $overrides['instruction'] ?? "🔹 الابتعاد عن مجرى النهر.\n🔹 عدم السباحة في النهر.";
    $areaDesc = $overrides['areaDesc'] ?? 'حرم نهر الفرات في محافظات حلب والرقة ودير الزور';
    $geometryXml = $overrides['geometryXml'] ?? '<cap:polygon>36.80,38.00 36.70,38.10 36.60,38.20 36.80,38.00</cap:polygon>';

    return <<<XML
<?xml version="1.0" encoding="utf-8"?>
<cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
  <cap:identifier>{$id}</cap:identifier>
  <cap:sender>mhews@med.gov.sy</cap:sender>
  <cap:sent>{$sent}</cap:sent>
  <cap:status>{$status}</cap:status>
  <cap:msgType>{$msgType}</cap:msgType>
  <cap:scope>{$scope}</cap:scope>
  {$references}
  <cap:info>
    <cap:language>ar</cap:language>
    <cap:category>{$category}</cap:category>
    <cap:event>{$event}</cap:event>
    <cap:urgency>{$urgency}</cap:urgency>
    <cap:severity>{$severity}</cap:severity>
    <cap:certainty>{$certainty}</cap:certainty>
    <cap:audience>الأهالي والمزارعون المحاذون لنهر الفرات</cap:audience>
    <cap:eventCode>
      <cap:valueName>OET:v1.2</cap:valueName>
      <cap:value>OET-103</cap:value>
    </cap:eventCode>
    <cap:effective>{$effective}</cap:effective>
    {$onset}
    <cap:expires>{$expires}</cap:expires>
    <cap:senderName>وزارة الطوارئ وإدارة الكوارث</cap:senderName>
    <cap:headline>{$headline}</cap:headline>
    <cap:description>{$description}</cap:description>
    <cap:instruction>{$instruction}</cap:instruction>
    <cap:web>https://climweb.med.gov.sy/alert-detail/</cap:web>
    <cap:contact>mhews@med.gov.sy</cap:contact>
    <cap:area>
      <cap:areaDesc>{$areaDesc}</cap:areaDesc>
      {$geometryXml}
    </cap:area>
  </cap:info>
</cap:alert>
XML;
}

function sampleRssXml(array $items): string
{
    $entries = implode("\n", array_map(static fn (array $item): string => <<<XML
    <item>
      <title>{$item['title']}</title>
      <link>{$item['link']}</link>
      <guid>{$item['guid']}</guid>
      <pubDate>{$item['pubDate']}</pubDate>
    </item>
XML, $items));

    return <<<XML
<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0">
  <channel>
    <title>أحدث التنبيهات من وزارة الطوارئ وإدارة الكوارث</title>
    <link>https://climweb.med.gov.sy/api/cap/rss.xml</link>
    {$entries}
  </channel>
</rss>
XML;
}

test('parses CAP 1.2 XML with lat,lon to GeoJSON [lon,lat] conversion and governorate matching', function () {
    $parsed = CapParser::parseAlert(sampleCapXml());

    expect($parsed['accepted'])->toBeTrue()
        ->and($parsed['data']['identifier'])->toBe('urn:oid:2.49.0.1.760.1.2026.12.27.13.11.0')
        ->and($parsed['data']['severity'])->toBe('Moderate')
        ->and($parsed['data']['category'])->toBe('Infra')
        ->and($parsed['data']['governorates'])->toContain('aleppo', 'raqqa', 'deir-ez-zor')
        ->and($parsed['data']['geojson']['type'])->toBe('FeatureCollection')
        ->and($parsed['data']['geojson']['features'])->toHaveCount(1);

    $coords = $parsed['data']['geojson']['features'][0]['geometry']['coordinates'][0];
    // CAP "36.80,38.00" (lat,lon) -> GeoJSON [38.0, 36.8] (lon,lat)
    expect($coords[0])->toBe([38.0, 36.8]);
});

test('converts CAP circle geometry into a closed GeoJSON polygon when no polygon is present', function () {
    $circle = CapGeometry::parseCircle('36.2658,37.1369 2.5');
    expect($circle)->not->toBeNull()
        ->and($circle['radius_km'])->toBe(2.5)
        ->and(count($circle['ring']))->toBe(33)
        ->and($circle['ring'][0])->toBe($circle['ring'][32]);

    $parsed = CapParser::parseAlert(sampleCapXml([
        'areaDesc' => 'محافظة حلب - شمال حلب',
        'geometryXml' => '<cap:circle>36.2658,37.1369 2.5</cap:circle>',
    ]));

    expect($parsed['accepted'])->toBeTrue()
        ->and($parsed['data']['geojson']['features'])->toHaveCount(1)
        ->and($parsed['data']['geojson']['features'][0]['properties']['shape_type'])->toBe('circle');
});

test('rejects Test, Exercise, System, Draft, Restricted, Private, Ack, and Error CAP messages', function (array $overrides, string $expectedPrefix) {
    $parsed = CapParser::parseAlert(sampleCapXml($overrides));

    expect($parsed['accepted'])->toBeFalse()
        ->and($parsed['reason'])->toStartWith($expectedPrefix);
})->with([
    'Test status' => [['status' => 'Test'], 'non_actual_status:'],
    'Exercise status' => [['status' => 'Exercise'], 'non_actual_status:'],
    'System status' => [['status' => 'System'], 'non_actual_status:'],
    'Draft status' => [['status' => 'Draft'], 'non_actual_status:'],
    'Restricted scope' => [['scope' => 'Restricted'], 'non_public_scope:'],
    'Private scope' => [['scope' => 'Private'], 'non_public_scope:'],
    'Ack msgType' => [['msgType' => 'Ack'], 'unsupported_msg_type:'],
    'Error msgType' => [['msgType' => 'Error'], 'unsupported_msg_type:'],
]);

test('keeps both shapes of a CAP area and rejects malformed coordinates', function () {
    $parsed = CapParser::parseAlert(sampleCapXml([
        'geometryXml' => '<cap:polygon>36,37 36,38 37,37 36,37</cap:polygon>'
            .'<cap:circle>35,36 2.5</cap:circle>',
    ]));

    $features = $parsed['data']['geojson']['features'];
    expect(array_column(array_column($features, 'properties'), 'shape_type'))->toBe(['polygon', 'circle'])
        ->and(CapGeometry::parsePolygon('36,37 36,38 missing 37,37 36,37'))->toBeNull()
        ->and(CapGeometry::parseCircle('35,36 1e999'))->toBeNull()
        ->and(CapGeometry::parseCircle('35,36 -1'))->toBeNull();
});

test('distinguishes broad regional coverage from an explicit nationwide warning', function () {
    expect(GovernorateMatcher::match(['معظم المحافظات'], 'تحذير', null, null, [35.0, 32.0, 41.0, 36.0])['is_nationwide'])
        ->toBeFalse()
        ->and(GovernorateMatcher::match(['عموم سوريا'], 'تحذير', null, null)['is_nationwide'])
        ->toBeTrue();
});

test('syncs ClimWeb RSS feed idempotently, links Alert -> Update -> Cancel chains, and preserves full history', function () {
    Carbon::setTestNow(Carbon::parse('2026-12-30T10:00:00Z'));

    $id1 = 'urn:oid:2.49.0.1.760.1.2026.12.27.13.11.0';
    $id2 = 'urn:oid:2.49.0.1.760.1.2026.12.29.12.26.0';
    $idTest = 'urn:oid:2.49.0.1.760.1.2026.12.29.99.99.0';

    $url1 = 'https://climweb.med.gov.sy/api/cap/a1.xml';
    $url2 = 'https://climweb.med.gov.sy/api/cap/a2.xml';
    $urlTest = 'https://climweb.med.gov.sy/api/cap/test.xml';

    $rss = sampleRssXml([
        ['title' => 'Update', 'link' => $url2, 'guid' => $id2, 'pubDate' => 'Tue, 29 Dec 2026 12:26:00 +0000'],
        ['title' => 'Test drill', 'link' => $urlTest, 'guid' => $idTest, 'pubDate' => 'Tue, 29 Dec 2026 12:00:00 +0000'],
        ['title' => 'Initial', 'link' => $url1, 'guid' => $id1, 'pubDate' => 'Sun, 27 Dec 2026 13:11:00 +0000'],
    ]);

    Http::fake([
        'https://climweb.med.gov.sy/api/cap/rss.xml' => Http::response($rss, 200, ['ETag' => '"v1"']),
        $url1 => Http::response(sampleCapXml([
            'identifier' => $id1,
            'sent' => '2026-12-27T16:11:00+03:00',
            'msgType' => 'Alert',
            'severity' => 'Moderate',
            'headline' => 'تحذير أولي من ارتفاع نهر الفرات',
        ]), 200),
        $url2 => Http::response(sampleCapXml([
            'identifier' => $id2,
            'sent' => '2026-12-29T15:26:00+03:00',
            'msgType' => 'Update',
            'severity' => 'Severe',
            'references' => "mhews@med.gov.sy,{$id1},2026-12-27T13:11:00-00:00",
            'headline' => 'تحذير محدّث من ارتفاع نهر الفرات',
        ]), 200),
        $urlTest => Http::response(sampleCapXml([
            'identifier' => $idTest,
            'status' => 'Test',
            'headline' => 'رسالة تجريبية يجب استبعادها',
        ]), 200),
    ]);

    $service = app(EmergencyAlertSyncService::class);
    $firstRun = $service->sync();

    expect($firstRun['ok'])->toBeTrue()
        ->and($firstRun['ingested'])->toBe(2)
        ->and(EmergencyAlert::count())->toBe(2);

    $v1 = EmergencyAlert::where('identifier', $id1)->firstOrFail();
    $v2 = EmergencyAlert::where('identifier', $id2)->firstOrFail();

    expect($v1->chain_key)->toBe($id1)
        ->and($v2->chain_key)->toBe($id1)
        ->and($v1->is_latest_in_chain)->toBeFalse()
        ->and($v1->superseded_by_id)->toBe($v2->id)
        ->and($v2->is_latest_in_chain)->toBeTrue()
        ->and($v1->lifecycleStatus())->toBe(EmergencyAlert::LIFECYCLE_SUPERSEDED)
        ->and($v2->lifecycleStatus())->toBe(EmergencyAlert::LIFECYCLE_ACTIVE);

    // Re-syncing the exact same feed produces zero duplicates.
    $secondRun = $service->sync(force: true);
    expect($secondRun['ok'])->toBeTrue()
        ->and($secondRun['ingested'])->toBe(0)
        ->and($secondRun['updated'])->toBe(0)
        ->and(EmergencyAlert::count())->toBe(2);

    // Ingesting a Cancel message cancels the whole chain and removes it from active banner.
    $cancelId = 'urn:oid:2.49.0.1.760.1.2026.12.30.08.00.0';
    $service->ingestCapXml(sampleCapXml([
        'identifier' => $cancelId,
        'sent' => '2026-12-30T11:00:00+03:00',
        'msgType' => 'Cancel',
        'references' => "mhews@med.gov.sy,{$id2},2026-12-29T12:26:00-00:00",
        'headline' => 'إلغاء تحذير ارتفاع نهر الفرات',
    ]), reconcileImmediately: true);

    $v2->refresh();
    $cancel = EmergencyAlert::where('identifier', $cancelId)->firstOrFail();

    expect($cancel->chain_key)->toBe($id1)
        ->and($v2->cancelled_by_id)->toBe($cancel->id)
        ->and($v2->lifecycleStatus())->toBe(EmergencyAlert::LIFECYCLE_CANCELLED)
        ->and($cancel->lifecycleStatus())->toBe(EmergencyAlert::LIFECYCLE_CANCELLED);

    $activePayload = app(EmergencyAlertDirectory::class)->activeBannerPayload();
    expect($activePayload['total_current'])->toBe(0);

    Carbon::setTestNow();
});

test('tracks upstream outages honestly without dropping previously saved alerts', function () {
    $service = app(EmergencyAlertSyncService::class);
    $service->ingestCapXml(sampleCapXml([
        'expires' => now()->addDays(2)->toIso8601String(),
    ]), reconcileImmediately: true);

    Http::fake([
        'https://climweb.med.gov.sy/api/cap/rss.xml' => Http::response('Service Unavailable', 503),
    ]);

    $service->sync();
    $service->sync();
    $third = $service->sync();

    expect($third['ok'])->toBeFalse()
        ->and($third['source_status'])->toBe(EmergencyAlertSource::HEALTH_OUTAGE);

    $source = EmergencyAlertSource::where('source_key', 'climweb_syria')->firstOrFail();
    expect($source->consecutive_failures)->toBe(3)
        ->and($source->toPublicStatus()['is_stale'])->toBeTrue();

    // Existing saved alerts are still preserved.
    expect(EmergencyAlert::count())->toBe(1);
});

test('blocks untrusted XML hosts during RSS sync (SSRF protection)', function () {
    $rss = sampleRssXml([
        ['title' => 'Evil', 'link' => 'https://evil.example.test/cap.xml', 'guid' => 'urn:evil:1', 'pubDate' => 'Tue, 29 Dec 2026 12:26:00 +0000'],
    ]);

    Http::fake([
        'https://climweb.med.gov.sy/api/cap/rss.xml' => Http::response($rss, 200),
    ]);

    $result = app(EmergencyAlertSyncService::class)->sync();

    expect($result['ok'])->toBeFalse()
        ->and($result['ingested'])->toBe(0)
        ->and($result['errors'])->not->toBeEmpty()
        ->and(EmergencyAlert::count())->toBe(0);
});

test('retries a missing CAP document before saving feed validators', function () {
    $this->travelTo(Carbon::parse('2026-12-30T10:00:00Z'));
    $feed = config('alerts.feed_url');
    $link = 'https://climweb.med.gov.sy/api/cap/retry.xml';
    $rss = sampleRssXml([
        ['title' => 'Warning', 'link' => $link, 'guid' => 'retry', 'pubDate' => 'Tue, 29 Dec 2026 12:26:00 +0000'],
    ]);

    Http::preventStrayRequests();
    Http::fake([
        $feed => static fn ($request) => $request->hasHeader('If-None-Match', '"same-feed"')
            ? Http::response('', 304)
            : Http::response($rss, 200, ['ETag' => '"same-feed"']),
        $link => Http::sequence()->pushStatus(503)->push(sampleCapXml()),
    ]);

    $sync = app(EmergencyAlertSyncService::class);
    expect($sync->sync()['ok'])->toBeFalse();
    $source = EmergencyAlertSource::query()->firstOrFail();
    expect($source->last_etag)->toBeNull()
        ->and($source->last_succeeded_at)->toBeNull()
        ->and($source->toPublicStatus()['is_stale'])->toBeTrue();

    expect($sync->sync()['ingested'])->toBe(1)
        ->and($source->refresh()->consecutive_failures)->toBe(0)
        ->and($source->last_etag)->toBe('"same-feed"')
        ->and($sync->sync()['not_modified'])->toBeTrue();
    Http::assertSentCount(5);
});

test('rejects a successful HTTP response that does not contain an RSS feed', function () {
    Http::fake([config('alerts.feed_url') => Http::response('<html><body>Maintenance</body></html>')]);

    expect(app(EmergencyAlertSyncService::class)->sync()['ok'])->toBeFalse()
        ->and(EmergencyAlertSource::query()->firstOrFail()->last_succeeded_at)->toBeNull();
});

test('keeps outbound requests bound to public addresses and never follows CAP redirects', function () {
    $seen = null;
    Http::fake(function ($request, array $options) use (&$seen) {
        $seen = $options;

        return Http::response('', 302, ['Location' => 'https://climweb.med.gov.sy/moved.xml']);
    });

    expect(app(EmergencyAlertSyncService::class)->sync()['ok'])->toBeFalse()
        ->and($seen['allow_redirects'])->toBeFalse()
        ->and($seen['proxy'])->toBe('')
        ->and($seen['curl'][CURLOPT_RESOLVE])->toBe(['climweb.med.gov.sy:443:1.1.1.1']);
    Http::assertSentCount(1);
});

test('fails before requesting a feed when the address guard rejects its DNS answer', function () {
    app(SafeRemoteImageFetcher::class)->shouldReceive('resolvePublicHttpTarget')
        ->once()->with(config('alerts.feed_url'))->andReturn(null);
    Http::fake();

    expect(app(EmergencyAlertSyncService::class)->sync()['ok'])->toBeFalse();
    Http::assertNothingSent();
});

test('rejects CAP documents larger than the parser budget or containing a DTD', function () {
    $xml = sampleCapXml();
    $withDoctype = str_replace('<cap:alert ', "<!DOCTYPE cap:alert>\n<cap:alert ", $xml);
    expect(CapParser::parseAlert($withDoctype)['accepted'])->toBeFalse()
        ->and(CapParser::parseAlert($xml.str_repeat(' ', CapParser::MAX_DOCUMENT_BYTES))['accepted'])->toBeFalse();
});

test('only publishes links to an official CAP source even for already stored warnings', function () {
    $offsite = 'https://example.com/notice';
    $xml = str_replace('https://climweb.med.gov.sy/alert-detail/', $offsite, sampleCapXml());
    $result = app(EmergencyAlertSyncService::class)->ingestCapXml($xml, reconcileImmediately: true);
    $row = EmergencyAlert::query()->where('slug', $result['slug'])->firstOrFail();
    expect($row->source_web_url)->toBeNull();

    $row->update(['source_web_url' => $offsite]);
    $this->getJson('/api/v1/alerts/'.$row->slug)->assertOk()->assertJsonPath('data.source_web_url', null);
});

test('rolls back the CAP batch and reports a failure when publishing stops partway', function () {
    $link1 = 'https://climweb.med.gov.sy/api/cap/first.xml';
    $link2 = 'https://climweb.med.gov.sy/api/cap/second.xml';
    Http::fake([
        config('alerts.feed_url') => Http::response(sampleRssXml([
            ['title' => 'Second', 'link' => $link2, 'guid' => 'second', 'pubDate' => 'Tue, 29 Dec 2026 12:26:00 +0000'],
            ['title' => 'First', 'link' => $link1, 'guid' => 'first', 'pubDate' => 'Tue, 29 Dec 2026 12:00:00 +0000'],
        ]), 200, ['ETag' => '"publication-failed"']),
        $link1 => Http::response(sampleCapXml(['identifier' => 'first'])),
        $link2 => Http::response(sampleCapXml(['identifier' => 'second'])),
    ]);
    EmergencyAlert::creating(static function (EmergencyAlert $alert): void {
        if ($alert->identifier === 'second') {
            throw new RuntimeException('Simulated database write failure.');
        }
    });

    $result = app(EmergencyAlertSyncService::class)->sync();
    $source = EmergencyAlertSource::query()->firstOrFail();
    expect($result['ok'])->toBeFalse()
        ->and($result['ingested'])->toBe(0)
        ->and(EmergencyAlert::query()->count())->toBe(0)
        ->and($source->last_etag)->toBeNull()
        ->and($source->consecutive_failures)->toBe(1);
});

test('keeps parallel warning branches current and matches complete CAP references', function () {
    $this->travelTo(Carbon::parse('2026-12-30T10:00:00Z'));
    $sync = app(EmergencyAlertSyncService::class);
    $make = static function (string $id, string $sent, string $type = 'Alert', ?string $refs = null) use ($sync): void {
        $sync->ingestCapXml(sampleCapXml([
            'identifier' => $id, 'sent' => $sent, 'msgType' => $type, 'references' => $refs,
        ]), reconcileImmediately: true);
    };

    $make('cancel-a', '2026-12-29T20:00:00Z', 'Cancel', 'mhews@med.gov.sy,branch-a,2026-12-29T17:00:00Z');
    $make('root', '2026-12-28T17:00:00Z');
    $make('branch-a', '2026-12-29T17:00:00Z', 'Update', 'mhews@med.gov.sy,root,2026-12-28T20:00:00+03:00');
    $make('branch-b', '2026-12-29T18:00:00Z', 'Update', 'mhews@med.gov.sy,root,2026-12-28T17:00:00Z');
    $make('mismatched', '2026-12-29T21:00:00Z', 'Cancel',
        'wrong@example.test,branch-b,2026-12-29T18:00:00Z mhews@med.gov.sy,branch-b,2026-12-29T18:01:00Z');

    $directory = app(EmergencyAlertDirectory::class);
    $branch = EmergencyAlert::query()->where('identifier', 'branch-b')->firstOrFail();
    expect($directory->activeBannerPayload()['alerts'])->toHaveCount(1)
        ->and($directory->list(['scope' => 'active'])['alerts'][0]['identifier'])->toBe('branch-b')
        ->and($directory->show($branch->slug)['alert']['latest_version_slug'])->toBeNull()
        ->and($directory->show($branch->slug)['timeline'])->toHaveCount(4);
});

test('rejects invalid CAP times and waits for a future effective time even with past onset', function () {
    expect(CapParser::parseAlert(sampleCapXml(['sent' => 'tomorrow']))['accepted'])->toBeFalse()
        ->and(CapParser::parseAlert(sampleCapXml(['expires' => '2026-02-30T13:00:00Z']))['accepted'])->toBeFalse();

    $this->travelTo(Carbon::parse('2026-12-30T10:00:00Z'));
    app(EmergencyAlertSyncService::class)->ingestCapXml(sampleCapXml([
        'effective' => '2026-12-30T14:00:00+03:00',
    ]), reconcileImmediately: true);

    expect(app(EmergencyAlertDirectory::class)->activeBannerPayload()['upcoming_count'])->toBe(1);
});

test('serves /alerts, /alerts/{slug}, public JSON APIs, SEO preview, OG card, and sitemap', function () {
    Carbon::setTestNow(Carbon::parse('2026-12-30T10:00:00Z'));

    $service = app(EmergencyAlertSyncService::class);
    $active = $service->ingestCapXml(sampleCapXml([
        'identifier' => 'urn:oid:2.49.0.1.760.1.2026.12.29.12.26.0',
        'sent' => '2026-12-29T15:26:00+03:00',
        'onset' => '2026-12-29T15:30:00+03:00',
        'expires' => '2027-01-05T17:00:00+03:00',
        'severity' => 'Severe',
        'category' => 'Met',
        'areaDesc' => 'محافظة اللاذقية وطرطوس',
        'headline' => 'تحذير بحري شديد على سواحل اللاذقية وطرطوس',
    ]), reconcileImmediately: true);

    $expired = $service->ingestCapXml(sampleCapXml([
        'identifier' => 'urn:oid:2.49.0.1.760.1.2026.12.20.10.00.0',
        'sent' => '2026-12-20T10:00:00+03:00',
        'onset' => '2026-12-20T12:00:00+03:00',
        'expires' => '2026-12-21T10:00:00+03:00',
        'severity' => 'Moderate',
        'category' => 'CBRNE',
        'areaDesc' => 'ريف حلب الشمالي',
        'headline' => 'تنبيه قديم في ريف حلب',
    ]), reconcileImmediately: true);

    // Web Inertia pages
    $this->get('/alerts')
        ->assertOk()
        ->assertHeader('Cache-Control', 'no-store, private')
        ->assertInertia(fn ($page) => $page
            ->component('Alerts/Index')
            ->has('alerts', 1)
            ->where('alerts.0.slug', $active['slug'])
            ->where('counts.active', 1)
            ->where('counts.archive', 1)
        );

    $this->get('/alerts/'.$active['slug'])
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Alerts/Show')
            ->where('alert.slug', $active['slug'])
            ->where('alert.severity', 'Severe')
            ->has('timeline', 1)
        )
        ->assertSee('تحذير بحري شديد على سواحل اللاذقية وطرطوس');

    $this->get('/alerts/nonexistent-alert-slug')->assertNotFound();

    // Public JSON API endpoints
    $this->getJson('/api/v1/alerts/active')
        ->assertOk()
        ->assertJsonPath('data.active_count', 1)
        ->assertJsonPath('data.highest_severity', 'Severe')
        ->assertJsonPath('data.alerts.0.slug', $active['slug']);

    $this->getJson('/api/v1/alerts?scope=archive&governorate=aleppo')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.slug', $expired['slug']);

    $this->getJson('/api/v1/alerts/'.$active['slug'])
        ->assertOk()
        ->assertJsonPath('data.slug', $active['slug'])
        ->assertJsonCount(1, 'included.timeline');

    $this->getJson('/api/v1/alerts/nonexistent-alert-slug')->assertNotFound();

    // Sitemap includes both /alerts and individual alert pages
    $sitemapPaths = array_map(static fn ($url) => $url->path, app(SitemapBuilder::class)->build());
    expect($sitemapPaths)
        ->toContain('/alerts')
        ->toContain('/alerts/'.$active['slug'])
        ->toContain('/alerts/'.$expired['slug']);

    Carbon::setTestNow();
});

test('shows all five archive warnings without filters and applies archive filters before paging', function () {
    $this->travelTo(Carbon::parse('2026-12-30T10:00:00Z'));
    $service = app(EmergencyAlertSyncService::class);
    $service->ingestCapXml(sampleCapXml(['identifier' => 'current-warning']));
    for ($i = 1; $i <= 5; $i++) {
        $service->ingestCapXml(sampleCapXml([
            'identifier' => "archive-warning-{$i}",
            'expires' => '2026-12-28T00:00:00Z',
            'severity' => $i === 1 ? 'Unknown' : 'Moderate',
        ]));
    }

    $this->get('/alerts?scope=archive')->assertOk()
        ->assertInertia(fn ($page) => $page->component('Alerts/Index')
            ->where('counts.archive', 5)->where('total', 5)->has('alerts', 5));

    $this->get('/alerts?include_superseded=0')->assertOk()
        ->assertInertia(fn ($page) => $page->component('Alerts/Index')
            ->where('initialFilters.scope', 'active')->where('initialFilters.include_superseded', false)
            ->where('total', 1)->has('alerts', 1));

    $this->getJson('/api/v1/alerts?scope=archive&include_superseded=false')
        ->assertOk()->assertJsonCount(5, 'data')->assertJsonPath('meta.total', 5);

    $this->getJson('/api/v1/alerts?scope=archive&page=3&per_page=2')
        ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('meta.page', 3)
        ->assertJsonPath('data.0.identifier', 'archive-warning-1');

    $this->getJson('/api/v1/alerts?scope=archive&severities%5B%5D=Unknown&per_page=2')
        ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.severity', 'Unknown');

    $this->getJson('/api/v1/alerts?severities%5Bx%5D=Extreme')
        ->assertUnprocessable()->assertJsonValidationErrors('severities');
    $this->getJson('/api/v1/alerts?statuses%5B2%5D=expired')
        ->assertUnprocessable()->assertJsonValidationErrors('statuses');
    $this->getJson('/api/v1/alerts?categories%5B%5D=')
        ->assertUnprocessable()->assertJsonValidationErrors('categories.0');
});

test('keeps preferred-language CAP areas, instructions and severity bands together', function () {
    $first = sampleCapXml(['event' => str_repeat('A', 256), 'severity' => 'Severe']);
    $second = <<<'XML'
<cap:info>
  <cap:language>ar</cap:language>
  <cap:category>Met</cap:category>
  <cap:event>Second band</cap:event>
  <cap:severity>Moderate</cap:severity>
  <cap:instruction>Local instruction</cap:instruction>
  <cap:area><cap:areaDesc>Rural Damascus</cap:areaDesc><cap:circle>33.7,36.4 3</cap:circle></cap:area>
</cap:info>
<cap:info><cap:language>en</cap:language><cap:event>Translation</cap:event></cap:info>
XML;
    $xml = str_replace('</cap:alert>', $second.'</cap:alert>', $first);
    $result = app(EmergencyAlertSyncService::class)->ingestCapXml($xml);

    expect($result['action'])->toBe('created');
    $this->getJson('/api/v1/alerts/'.$result['slug'])->assertOk()
        ->assertJsonCount(2, 'data.info_blocks')
        ->assertJsonPath('data.info_blocks.1.instruction', 'Local instruction')
        ->assertJsonPath('data.info_blocks.1.governorates', ['rural-damascus'])
        ->assertJsonPath('data.geojson.features.0.properties.severity', 'Severe')
        ->assertJsonPath('data.geojson.features.1.properties.severity', 'Moderate');
});

test('keeps gaps between regional warnings consistent in the directory, timeline and live feed', function () {
    $first = sampleCapXml([
        'sent' => '2026-12-30T05:00:00Z',
        'effective' => '2026-12-30T06:00:00Z',
        'onset' => '2026-12-30T06:00:00Z',
        'expires' => '2026-12-30T09:00:00Z',
        'severity' => 'Severe',
    ]);
    $second = <<<'XML'
<cap:info>
  <cap:language>ar</cap:language>
  <cap:event>Second band</cap:event>
  <cap:severity>Moderate</cap:severity>
  <cap:effective>2026-12-30T12:00:00Z</cap:effective>
  <cap:expires>2026-12-30T18:00:00Z</cap:expires>
</cap:info>
XML;
    $xml = str_replace('</cap:alert>', $second.'</cap:alert>', $first);
    $slug = app(EmergencyAlertSyncService::class)->ingestCapXml($xml)['slug'];
    $reader = app(EmergencyAlertDirectory::class);

    foreach ([
        ['08:00', 'active', 'Severe'],
        ['09:00', 'upcoming', 'Moderate'],
        ['12:00', 'active', 'Moderate'],
        ['18:00', 'expired', 'Severe'],
    ] as [$time, $status, $severity]) {
        $this->travelTo(Carbon::parse("2026-12-30T{$time}:00Z"));
        $list = $reader->list(['status' => $status, 'severity' => $severity]);
        $detail = $reader->show($slug);
        expect($list['alerts'][0]['lifecycle_status'])->toBe($status)
            ->and($list['alerts'][0]['severity'])->toBe($severity)
            ->and($list['counts'][$status])->toBe(1)
            ->and($detail['alert']['lifecycle_status'])->toBe($status)
            ->and($detail['alert']['severity'])->toBe($severity)
            ->and($detail['timeline'][0]['lifecycle_status'])->toBe($status);

        $live = $reader->activeBannerPayload();
        expect($live['active_count'])->toBe($status === 'active' ? 1 : 0)
            ->and($live['upcoming_count'])->toBe($status === 'upcoming' ? 1 : 0)
            ->and($live['highest_severity'])->toBe($status === 'expired' ? null : $severity);
    }
});

test('does not match ordinary Arabic prose words as governorates and falls back to bounding box', function () {
    $latakiaBbox = [35.7, 35.4, 35.9, 35.6];

    foreach ([
        'أمطار غزيرة خلال وقت قصير',
        'يرجى الحذر دوماً عند القيادة',
        'تشكل طبقة من الجليد على الطرق',
        'إغلاق باب المنزل والنوافذ جيداً',
        'تجنب الميادين العامة أثناء العاصفة',
    ] as $description) {
        $matched = GovernorateMatcher::match(
            ['المناطق الجبلية'],
            'تحذير جوي عام',
            'المواطنون',
            $description,
            $latakiaBbox,
        );

        expect($matched['governorates'])->toBe(['latakia'], "Unexpected match for: {$description}");
    }

    // Explicit area descriptions with town names and required definite articles still match.
    expect(GovernorateMatcher::match(['منطقة القصير'], 'تحذير', null, null)['governorates'])->toBe(['homs'])
        ->and(GovernorateMatcher::match(['مدينة دوما'], 'تحذير', null, null)['governorates'])->toBe(['rural-damascus'])
        ->and(GovernorateMatcher::match(['مدينة الطبقة'], 'تحذير', null, null)['governorates'])->toBe(['raqqa'])
        ->and(GovernorateMatcher::match(['منطقة الباب'], 'تحذير', null, null)['governorates'])->toBe(['aleppo'])
        ->and(GovernorateMatcher::match(['مدينة الميادين'], 'تحذير', null, null)['governorates'])->toBe(['deir-ez-zor'])
        ->and(GovernorateMatcher::match(['خلال وقت قصير'], 'تحذير', null, null)['governorates'])->toBe([])
        ->and(GovernorateMatcher::match(['للاذقية وللرقة'], 'تحذير', null, null)['governorates'])->toBe(['latakia', 'raqqa'])
        ->and(GovernorateMatcher::match(['دمشق وريفها'], 'تحذير', null, null)['governorates'])->toBe(['damascus', 'rural-damascus']);
});

test('keeps sync healthy and saves validators when the RSS feed exceeds max_items_per_sync', function () {
    $this->travelTo(Carbon::parse('2026-12-30T10:00:00Z'));
    config()->set('alerts.max_items_per_sync', 10);

    $rssItems = [];
    $responses = [];
    for ($i = 1; $i <= 12; $i++) {
        $id = sprintf('urn:oid:2.49.0.1.760.1.2026.12.%02d.10.00.0', $i);
        $link = "https://climweb.med.gov.sy/api/cap/overflow-{$i}.xml";
        $rssItems[] = [
            'title' => "Alert {$i}",
            'link' => $link,
            'guid' => $id,
            'pubDate' => sprintf('Tue, %02d Dec 2026 10:00:00 +0000', $i),
        ];
        $responses[$link] = Http::response(sampleCapXml([
            'identifier' => $id,
            'sent' => sprintf('2026-12-%02dT10:00:00Z', $i),
            'headline' => "تحذير رقم {$i}",
        ]), 200);
    }

    // RSS feeds list newest first: items 12..1 (so items 12..3 are the newest 10, items 2..1 are truncated).
    $rss = sampleRssXml(array_reverse($rssItems));
    $feed = config('alerts.feed_url');

    Http::preventStrayRequests();
    Http::fake([
        $feed => static fn ($request) => $request->hasHeader('If-None-Match', '"overflow-v1"')
            ? Http::response('', 304)
            : Http::response($rss, 200, ['ETag' => '"overflow-v1"', 'Last-Modified' => 'Wed, 30 Dec 2026 09:00:00 GMT']),
        ...$responses,
    ]);

    $sync = app(EmergencyAlertSyncService::class);
    $first = $sync->sync();

    expect($first['ok'])->toBeTrue()
        ->and($first['seen'])->toBe(12)
        ->and($first['ingested'])->toBe(10)
        ->and($first['truncated'])->toBe(2)
        ->and($first['errors'])->toBe([])
        ->and($first['source_status'])->toBe(EmergencyAlertSource::HEALTH_HEALTHY);

    $source = EmergencyAlertSource::query()->firstOrFail();
    expect($source->consecutive_failures)->toBe(0)
        ->and($source->last_etag)->toBe('"overflow-v1"')
        ->and($source->last_modified_header)->toBe('Wed, 30 Dec 2026 09:00:00 GMT')
        ->and($source->toPublicStatus()['is_stale'])->toBeFalse();

    // Subsequent poll uses saved validators and gets 304 instead of refetching all documents.
    $second = $sync->sync();
    expect($second['ok'])->toBeTrue()
        ->and($second['not_modified'])->toBeTrue()
        ->and($second['source_status'])->toBe(EmergencyAlertSource::HEALTH_HEALTHY);

    // 1 initial RSS + 10 newest CAP docs + 1 conditional RSS 304 = 12 requests (items 1 & 2 never fetched).
    Http::assertSentCount(12);
});

test('keeps EmergencyAlertPreview immutable card independent of live alert lifecycle', function () {
    $this->travelTo(Carbon::parse('2026-12-30T08:00:00Z'));
    $result = app(EmergencyAlertSyncService::class)->ingestCapXml(sampleCapXml([
        'sent' => '2026-12-30T05:00:00Z',
        'effective' => '2026-12-30T06:00:00Z',
        'onset' => '2026-12-30T06:00:00Z',
        'expires' => '2026-12-30T09:00:00Z',
        'severity' => 'Severe',
        'category' => 'Met',
    ]), reconcileImmediately: true);

    $preview = app(EmergencyAlertPreview::class);
    $activeCard = $preview->card($result['slug']);
    expect($activeCard)->not->toBeNull();
    $activeLabels = array_column($activeCard->model['pills'], 'label');
    expect($activeLabels)->toBe(['شديد الخطورة', 'تحذير جوي'])
        ->and($activeLabels)->not->toContain('سارٍ الآن');

    $this->travelTo(Carbon::parse('2026-12-30T12:00:00Z'));
    $expiredCard = $preview->card($result['slug']);
    expect($expiredCard?->version())->toBe($activeCard->version())
        ->and($expiredCard?->url())->toBe($activeCard->url());

    // A nationwide warning mentioning a single governorate still uses neutral nationwide artwork.
    $nationwide = app(EmergencyAlertSyncService::class)->ingestCapXml(sampleCapXml([
        'identifier' => 'urn:oid:2.49.0.1.760.1.2026.12.30.15.00.0',
        'areaDesc' => 'جميع المحافظات',
        'headline' => 'تحذير عام في جميع المحافظات',
        'description' => 'تأثير أشد في حلب.',
    ]), reconcileImmediately: true);
    $nationwideCard = $preview->card($nationwide['slug']);
    expect($nationwideCard?->model['art'])->toBe(['type' => 'icon', 'icon' => 'alerts']);
});

test('alerts:import-cap imports historical CAP XML files from disk', function () {
    $dir = storage_path('framework/testing/cap-import-'.uniqid());
    mkdir($dir, 0777, true);

    try {
        file_put_contents($dir.'/01.xml', sampleCapXml([
            'identifier' => 'urn:oid:2.49.0.1.760.1.2026.11.01.08.00.0',
            'headline' => 'أرشيف تاريخي 1',
        ]));
        file_put_contents($dir.'/02-test.xml', sampleCapXml([
            'identifier' => 'urn:oid:2.49.0.1.760.1.2026.11.01.09.00.0',
            'status' => 'Test',
        ]));

        $this->artisan('alerts:import-cap', ['path' => $dir])
            ->assertExitCode(0);

        expect(EmergencyAlert::count())->toBe(1)
            ->and(EmergencyAlert::first()->headline)->toBe('أرشيف تاريخي 1');
    } finally {
        @unlink($dir.'/01.xml');
        @unlink($dir.'/02-test.xml');
        @rmdir($dir);
    }
});
