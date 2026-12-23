<?php

use App\Support\Seo\LlmsTxt;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

test('llms.txt is plain text a shared cache may keep', function () {
    $response = $this->get('/llms.txt')->assertOk();

    expect($response->headers->get('Content-Type'))->toBe('text/plain; charset=UTF-8')
        ->and($response->headers->get('Cache-Control'))->toContain('public')
        ->and($response->headers->getCookies())->toBe([]);
});

test('llms.txt follows the proposed format: a title, a summary, then sections of links', function () {
    $lines = explode("\n", $this->get('/llms.txt')->getContent());

    expect($lines[0])->toBe('# المساحة السورية (Syrian Zone)')
        ->and($lines[2])->toStartWith('> ')
        ->and(collect($lines)->filter(fn ($line) => str_starts_with($line, '## '))->values()->all())
        ->toBe([
            '## بيانات وأدلة',
            '## خدمات يومية',
            '## رأي ومشاركة',
            '## عن المنصة',
            '## وصول آلي وواجهات برمجية',
            '## Optional',
        ]);

    $links = collect($lines)->filter(fn ($line) => str_starts_with($line, '- '));

    expect($links)->toHaveCount(count(LlmsTxt::paths()) + count(LlmsTxt::agentPaths()))
        ->and($links->every(fn ($line) => preg_match('#^- \[[^\]]+\]\(https://syrian\.zone/[^)\s]*\): \S#u', $line) === 1))->toBeTrue()
        ->and($links->first())->toBe('- [عداد الوعود](https://syrian.zone/promises): '.SeoMeta::fixedPage('/promises')->description);
});

test('llms.txt only links fixed pages that are indexed, each once', function () {
    $paths = LlmsTxt::paths();

    expect($paths)->toBe(array_values(array_unique($paths)));

    foreach ($paths as $path) {
        expect(SeoMeta::pagePaths())->toContain($path)
            ->and(SeoMeta::resolve(Request::create($path, 'GET'))['robots'])->toBe('index, follow');
    }
});

test('llms.txt documents machine-readable endpoints and active civic pages', function () {
    $content = $this->get('/llms.txt')->assertOk()->getContent();

    foreach ([
        'https://syrian.zone/mcp/public',
        'syrianzone://catalog/modules',
        'https://syrian.zone/api/v1/answers',
        'https://syrian.zone/api/v1/jobs',
        'https://syrian.zone/api/v1/gov-web',
        'https://syrian.zone/api/v1/atlas',
        'https://syrian.zone/gov-web',
        'https://syrian.zone/gov-web/{slug}',
        'https://syrian.zone/atlas/telecom',
        'https://syrian.zone/muslim',
        'https://syrian.zone/muslim/qibla',
        'https://syrian.zone/muslim/adhkar',
        'https://syrian.zone/muslim/sham',
        'https://syrian.zone/govtcvs/movements',
        'https://syrian.zone/promises/suggest',
        'https://syrian.zone/transit/studio',
        'https://syrian.zone/recipes/cities',
        'https://syrian.zone/recipes/lists',
        'https://syrian.zone/recipes/meal-plans',
        'https://syrian.zone/recipes/randomizer',
        'https://syrian.zone/recipes/about',
        'https://syrian.zone/changelog',
        'https://syrian.zone/stats',
        'https://syrian.zone/alignment',
        'https://syrian.zone/shawarma',
    ] as $needle) {
        expect($content)->toContain($needle);
    }
});

test('robots.txt allows public MCP, blocks admin MCP and internal routes, and declares AI crawlers', function () {
    $robots = file_get_contents(public_path('robots.txt'));

    expect($robots)->toBeString()
        ->and($robots)->toContain('Allow: /mcp/public')
        ->and($robots)->toContain('Disallow: /mcp/admin/')
        ->and($robots)->not->toMatch('/^Disallow: \/mcp\/$/m')
        ->and($robots)->toContain('Disallow: /docs/api')
        ->and($robots)->toContain('Disallow: /docs/api.json')
        ->and($robots)->toContain('Disallow: /_scramble')
        ->and($robots)->toContain('Disallow: /recipes/create')
        ->and($robots)->toContain('Disallow: /recipes/meal-plans/create')
        ->and($robots)->not->toContain('Disallow: /compass/s')
        ->and($robots)->not->toContain('Disallow: /recipes/meal-plans/shared');

    foreach (['OAI-SearchBot', 'GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'] as $crawler) {
        expect($robots)->toContain('User-agent: '.$crawler);
    }
});

test('llms full index includes base content, discovery manifest, governorates, and ministries', function () {
    $full = (new LlmsTxt)->renderFull();

    expect($full)->toContain('# المساحة السورية (Syrian Zone)')
        ->and($full)->toContain('https://syrian.zone/.well-known/mcp.json')
        ->and($full)->toContain('https://syrian.zone/llms-full.txt')
        ->and($full)->toContain('## المحافظات السورية')
        ->and($full)->toContain('## الوزارات والهيئات السيادية');
});

test('well-known mcp.json manifest is valid JSON advertising public MCP and llms docs', function () {
    $raw = file_get_contents(public_path('.well-known/mcp.json'));
    $data = json_decode((string) $raw, true, flags: JSON_THROW_ON_ERROR);

    expect($data['endpoint'])->toBe('https://syrian.zone/mcp/public')
        ->and($data['authentication']['type'])->toBe('none')
        ->and($data['authentication']['read_only'])->toBeTrue()
        ->and($data['resources'][0]['uri'])->toBe('syrianzone://catalog/modules')
        ->and($data['documentation']['llms_txt'])->toBe('https://syrian.zone/llms.txt')
        ->and($data['documentation']['llms_full_txt'])->toBe('https://syrian.zone/llms-full.txt');
});
