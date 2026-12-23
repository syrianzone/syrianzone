<?php

use App\Models\PhonebookEntry;
use App\Support\Facts;
use App\Support\VCard;
use Database\Seeders\PhonebookSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;

const NATIONAL_EMERGENCY_NUMBERS = [
    'الإسعاف السريع والطوارئ الصحية | 110',
    'شرطة النجدة | 112',
    'الإطفاء والدفاع المدني | 113',
    'شرطة المرور وحوادث السير | 115',
    'عمليات الأمن الداخلي للبلاغات الأمنية | 130',
    'الهلال الأحمر العربي السوري (الإسعاف والطوارئ) | 133',
    'الإبلاغ عن حرائق الغابات والأحراج (مجاني) | 188',
];

beforeEach(function () {
    Cache::flush();
    Http::preventStrayRequests();
    (new PhonebookSeeder)->run();
});

function emergencyFile(string $governorateId): string
{
    return (string) test()->get("/governorates/{$governorateId}/emergency.vcf")->assertOk()->getContent();
}

/**
 * Read the one contact back the way RFC 2426 says a phone does.
 *
 * @return array{properties: array<string, string>, numbers: list<string>}
 */
function readContact(string $file): array
{
    $properties = [];
    foreach (explode("\r\n", rtrim(str_replace("\r\n ", '', $file))) as $line) {
        // The first colon outside a quoted parameter ends the name.
        expect(preg_match('/^([^:";]+)((?:;\w+="[^"]*")*):(.*)$/su', $line, $parts))->toBe(1, $line);
        [, $name, $parameters, $value] = $parts;
        expect($properties)->not->toHaveKey($name);
        if ($parameters !== '') {
            $properties[$name.' type'] = (string) preg_replace('/^;TYPE="X-(.*)"$/su', '$1', $parameters);
        }
        $properties[$name] = (string) preg_replace_callback(
            '/\\\\(.)/u',
            fn (array $m) => $m[1] === 'n' ? "\n" : $m[1],
            $value,
        );
    }

    $numbers = [];
    for ($i = 1; isset($properties["item{$i}.TEL"]); $i++) {
        $numbers[] = $properties["item{$i}.X-ABLabel"].' | '.$properties["item{$i}.TEL"];
    }

    return ['properties' => $properties, 'numbers' => $numbers];
}

/** @return list<string> */
function savedNumbers(string $governorateId): array
{
    return readContact(emergencyFile($governorateId))['numbers'];
}

test('the Aleppo file holds its emergency numbers and nothing else', function () {
    expect(savedNumbers('aleppo'))->toEqualCanonicalizing([
        ...NATIONAL_EMERGENCY_NUMBERS,
        'الدفاع المدني السوري (واتساب) | +963969909062',
        'قيادة الأمن الداخلي (فرع العمليات والبلاغات، واتساب) | +963949990555',
        'عمليات الأمن الداخلي في مدينة حلب (خط الطوارئ) | +963945555201',
        'عمليات الأمن الداخلي في مدينة حلب (الرقم الأرضي المختصر) | 159',
        'إدارة الأمن العام (غرفة العمليات، الخط 1) | +963989550571',
        'إدارة الأمن العام (غرفة العمليات، الخط 2) | +963989550570',
        'إدارة الأمن العام (غرفة العمليات، هاتف أرضي) | 0212241300',
        'إدارة الأمن العام في منطقة أعزاز بحلب (العمليات، واتساب) | +963954480070',
        'إدارة الأمن العام في ريف حلب الجنوبي (العمليات، واتساب) | +963989550617',
        'كهرباء حلب في الجميلية (الرقم المختصر) | 0215042',
        'الشركة العامة لكهرباء حلب (طوارئ الجميلية) | 0212252525',
        'كهرباء الأتارب في ريف حلب الغربي (غرين إنرجي) | +963943033726',
        'الخط الساخن للطوارئ | 021110',
        'غرفة طوارئ محافظة حلب (هاتف أرضي) | 0212238173',
    ]);
});

test('the Raqqa file adds its one local emergency number to the national ones', function () {
    expect(savedNumbers('raqqa'))->toBe([
        ...NATIONAL_EMERGENCY_NUMBERS,
        'الدفاع المدني السوري (واتساب) | +963940497878',
    ]);
});

test('a governorate without a local emergency number still gets the national ones', function () {
    PhonebookEntry::query()->where('category_id', '!=', 'three_digit_emergency')->update(['is_active' => false]);

    expect(savedNumbers('raqqa'))->toBe(NATIONAL_EMERGENCY_NUMBERS);
});

test('consumer complaints stay out when the phonebook table is empty too', function () {
    PhonebookEntry::query()->delete();

    $lines = savedNumbers('raqqa');

    expect($lines)->toHaveCount(7)
        ->and(implode("\n", $lines))->not->toContain('119');
});

test('every governorate is one contact, with a different label on each number', function () {
    foreach (Facts::governorates() as $gov) {
        $file = emergencyFile((string) $gov['id']);
        ['properties' => $properties, 'numbers' => $numbers] = readContact($file);
        $labels = array_map(fn (string $line) => explode(' | ', $line)[0], $numbers);
        $phones = array_map(fn (string $line) => explode(' | ', $line)[1], $numbers);

        expect(substr_count($file, 'BEGIN:VCARD'))->toBe(1)
            ->and($properties['FN'])->toBe('طوارئ '.$gov['name_ar'])
            ->and($properties['N'])->toBe('طوارئ '.$gov['name_ar'].';;;;')
            ->and($properties)->not->toHaveKeys(['ORG'])
            ->and($properties)->not->toHaveKeys(['X-ABShowAs'])
            ->and(count($numbers))->toBeGreaterThan(7, (string) $gov['id'])
            ->and(array_unique($labels))->toHaveCount(count($numbers), (string) $gov['id'])
            ->and(array_unique($phones))->toHaveCount(count($numbers), (string) $gov['id']);

        foreach ($phones as $phone) {
            expect($phone)->toMatch('/^\+?\d+$/D');
        }
    }
});

test('the note lists every number with its name, then the sources once each, without a date', function () {
    $rlmLrm = "\u{200F}\u{200E}";

    expect(readContact(emergencyFile('raqqa'))['properties']['NOTE'])->toBe(implode("\n", [
        $rlmLrm.'110 : الإسعاف السريع والطوارئ الصحية',
        $rlmLrm.'112 : شرطة النجدة',
        $rlmLrm.'113 : الإطفاء والدفاع المدني',
        $rlmLrm.'115 : شرطة المرور وحوادث السير',
        $rlmLrm.'130 : عمليات الأمن الداخلي للبلاغات الأمنية',
        $rlmLrm.'133 : الهلال الأحمر العربي السوري (الإسعاف والطوارئ)',
        $rlmLrm.'188 : الإبلاغ عن حرائق الغابات والأحراج (مجاني)',
        $rlmLrm.'+963940497878 : الدفاع المدني السوري (واتساب)',
        '',
        'المصادر:',
        'https://t.me/SyrMOfH/15042',
        'https://t.me/DamascusGov1/13843',
        'https://t.me/TartusGov1/24702',
        'https://t.me/HomsGov1/5459',
        'https://t.me/SyrMOfA/4966',
        PhonebookEntry::query()->where('number', '0940497878')->value('source_url'),
    ]));
});

test('the file is vCard 3.0 with escaped values and lines folded between letters', function () {
    PhonebookEntry::query()->where('number', '0940497878')->update([
        'name_ar' => 'الدفاع المدني, الرقة; غرفة \\ العمليات المركزية في مدينة الرقة وريفها الشمالي والشرقي والغربي',
    ]);

    $file = emergencyFile('raqqa');

    expect($file)->toStartWith("BEGIN:VCARD\r\nVERSION:3.0\r\n")
        ->and($file)->toEndWith("END:VCARD\r\n")
        ->and(preg_match('/(?<!\r)\n|\r(?!\n)/', $file))->toBe(0)
        ->and(str_replace("\r\n ", '', $file))->toContain('الدفاع المدني\\, الرقة\\; غرفة \\\\ العمليات');

    foreach (explode("\r\n", $file) as $line) {
        expect(mb_check_encoding($line, 'UTF-8'))->toBeTrue();
        if (! str_contains($line, '.TEL;')) {
            expect(strlen($line))->toBeLessThanOrEqual(75);
        }
    }

    expect(savedNumbers('raqqa'))->toContain(
        'الدفاع المدني, الرقة; غرفة \\ العمليات المركزية في مدينة الرقة وريفها الشمالي والشرقي والغربي | +963940497878'
    );
});

test('each number carries its label twice: as a type for Android and as X-ABLabel for iPhone', function () {
    foreach (Facts::governorates() as $gov) {
        ['properties' => $properties, 'numbers' => $numbers] = readContact(emergencyFile((string) $gov['id']));

        foreach (array_keys($numbers) as $i) {
            $item = 'item'.($i + 1);
            expect($properties[$item.'.TEL type'] ?? null)->toBe($properties[$item.'.X-ABLabel']);
        }
    }
});

test('a number line is never folded, however long its label, because Android then loses the number', function () {
    $label = 'قيادة شرطة محافظة الرقة وريفها الشمالي والشرقي والغربي (البلاغات والطوارئ، هاتف أرضي وواتساب)';

    $file = VCard::contact('طوارئ', [['label' => $label, 'number' => '110']], '');

    expect($file)->toContain("\r\nitem1.TEL;TYPE=\"X-{$label}\":110\r\n");
});

test('a label with quotes, separators or a line break cannot break out of its number line', function () {
    $label = "إسعاف \"أ\", ب; ج: د\r\nTEL:999";

    $file = VCard::contact('طوارئ', [['label' => $label, 'number' => '110']], '');
    $properties = readContact($file)['properties'];

    expect($properties['item1.TEL'])->toBe('110')
        ->and($properties['item1.TEL type'])->toBe('إسعاف أ, ب; ج: د TEL:999')
        ->and($properties['item1.X-ABLabel'])->toBe("إسعاف \"أ\", ب; ج: د\nTEL:999")
        ->and($properties)->not->toHaveKey('TEL');
});

test('the response is a vCard a phone can open, under an ASCII file name', function () {
    $this->get('/governorates/deir-ez-zor/emergency.vcf')
        ->assertOk()
        ->assertHeader('Content-Type', 'text/vcard; charset=utf-8')
        ->assertHeader('Content-Disposition', 'inline; filename=emergency-deir-ez-zor.vcf');
});

test('an unknown governorate has no file', function () {
    $this->get('/governorates/atlantis/emergency.vcf')->assertNotFound();
});

test('a phonebook that cannot be read gives an error, never a file without the local numbers', function () {
    Exceptions::fake();
    Schema::rename('phonebook_entries', 'phonebook_entries_unreadable');

    $response = $this->get('/governorates/aleppo/emergency.vcf')->assertStatus(503);

    expect($response->headers->get('Content-Type'))->not->toContain('text/vcard')
        ->and($response->getContent())->not->toContain('BEGIN:VCARD');
    Exceptions::assertReported(QueryException::class);
});

test('the governorate page still opens with the national numbers when the phonebook cannot be read', function () {
    Schema::rename('phonebook_entries', 'phonebook_entries_unreadable');

    $this->get('/governorates/aleppo')
        ->assertOk()
        ->assertInertia(fn ($page) => $page->has('nationalEmergency', 8)->has('phonebook', 0));
});
