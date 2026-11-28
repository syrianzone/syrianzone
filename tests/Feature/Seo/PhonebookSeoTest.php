<?php

use App\Support\Seo\Preview\Resolvers\PhonebookPreview;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

test('/phonebook surfaces national emergency shortcodes in title and description without em-dash', function () {
    $base = rtrim((string) config('seo.base_url'), '/');
    $fixed = SeoMeta::fixedPage('/phonebook');
    $meta = SeoMeta::resolve(Request::create('/phonebook', 'GET'));

    $descriptionLength = mb_strlen($meta['description']);

    expect($fixed)->not->toBeNull()
        ->and($meta['canonical'])->toBe($base.'/phonebook')
        ->and($meta['title'])->toBe($fixed->title)
        ->and($meta['og_title'])->toBe($fixed->shareTitle)
        ->and($meta['description'])->toBe($fixed->description)
        ->and($meta['image'])->toBe($base.$fixed->image)
        ->and($meta['title'])->toContain('110 · 112 · 113')
        ->and($meta['title'])->not->toContain('—')
        ->and($meta['description'])->toContain('110')
        ->and($meta['description'])->toContain('112')
        ->and($meta['description'])->toContain('113')
        ->and($meta['description'])->toContain('115')
        ->and($meta['description'])->toContain('119')
        ->and($meta['description'])->not->toContain('—')
        ->and($descriptionLength)->toBeGreaterThanOrEqual(110)
        ->and($descriptionLength)->toBeLessThanOrEqual(160);
});

test('/phonebook emits verified national emergency ContactPoint and FAQPage JSON-LD while preserving CollectionPage', function () {
    $base = rtrim((string) config('seo.base_url'), '/');
    $meta = SeoMeta::resolve(Request::create('/phonebook', 'GET'));
    $graph = json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph'];

    $webpage = collect($graph)->firstWhere('@id', $base.'/phonebook#webpage');
    $breadcrumb = collect($graph)->firstWhere('@type', 'BreadcrumbList');
    $contactsOrg = collect($graph)->firstWhere('@id', $base.'/phonebook#emergency-contacts');
    $faq = collect($graph)->firstWhere('@type', 'FAQPage');

    expect($webpage)->not->toBeNull()
        ->and($webpage['@type'])->toBe('CollectionPage')
        ->and($breadcrumb)->not->toBeNull()
        ->and($contactsOrg)->not->toBeNull()
        ->and($contactsOrg['@type'])->toBe('GovernmentOrganization')
        ->and($contactsOrg['contactPoint'])->toHaveCount(8);

    $telephones = array_column($contactsOrg['contactPoint'], 'telephone');
    expect($telephones)->toBe(['110', '112', '113', '115', '130', '133', '188', '119']);

    foreach ($contactsOrg['contactPoint'] as $point) {
        expect($point['@type'])->toBe('ContactPoint')
            ->and($point['name'])->not->toBeEmpty()
            ->and($point['contactType'])->toBeIn(['emergency', 'customer service'])
            ->and($point['areaServed'])->toBe('SY')
            ->and($point['availableLanguage'])->toBe(['ar']);
    }

    expect($faq)->not->toBeNull()
        ->and($faq['@id'])->toBe($base.'/phonebook#faq')
        ->and($faq['mainEntity'])->toHaveCount(4);

    $questions = array_column($faq['mainEntity'], 'name');
    expect($questions)->toBe([
        'ما هو رقم الشرطة في سوريا؟',
        'ما هو رقم الإسعاف والطوارئ في سوريا؟',
        'ما هو رقم الدفاع المدني والإطفاء في سوريا؟',
        'ما هو رقم شكاوى التموين وحماية المستهلك وحرائق الغابات؟',
    ]);

    foreach ($faq['mainEntity'] as $question) {
        expect($question['@type'])->toBe('Question')
            ->and($question['acceptedAnswer']['@type'])->toBe('Answer')
            ->and($question['acceptedAnswer']['text'])->not->toBeEmpty();
    }
});

test('PhonebookPreview only resolves the exact /phonebook path', function () {
    $resolver = new PhonebookPreview;

    expect($resolver->resolve(Request::create('/phonebook', 'GET'), '/phonebook'))->not->toBeNull()
        ->and($resolver->resolve(Request::create('/phonebook/extra', 'GET'), '/phonebook/extra'))->toBeNull()
        ->and($resolver->resolve(Request::create('/syofficial', 'GET'), '/syofficial'))->toBeNull();
});

test('GET /phonebook renders the updated SEO title, description, and JSON-LD in the HTML head', function () {
    $response = $this->get('/phonebook')->assertOk();
    $html = $response->getContent();

    expect($html)
        ->toContain('أرقام الطوارئ في سوريا (110 · 112 · 113) ودليل الهاتف والواتساب الخدمي | Syrian Zone')
        ->toContain('"@type":"FAQPage"')
        ->toContain('"@type":"ContactPoint"')
        ->toContain('"telephone":"110"')
        ->toContain('"telephone":"119"');
});
