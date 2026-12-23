<?php

use App\Models\PhonebookEntry;
use App\Support\Facts;
use Database\Seeders\PhonebookSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;

const NATIONAL_EMERGENCY_CONTACTS = [
    'طوارئ سوريا: الإسعاف السريع والطوارئ الصحية | 110',
    'طوارئ سوريا: شرطة النجدة | 112',
    'طوارئ سوريا: الإطفاء والدفاع المدني | 113',
    'طوارئ سوريا: شرطة المرور وحوادث السير | 115',
    'طوارئ سوريا: عمليات الأمن الداخلي للبلاغات الأمنية | 130',
    'طوارئ سوريا: الهلال الأحمر العربي السوري (الإسعاف والطوارئ) | 133',
    'طوارئ سوريا: الإبلاغ عن حرائق الغابات والأحراج (مجاني) | 188',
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
 * Read the file back the way RFC 2426 says a phone does.
 *
 * @return list<array<string, string>>
 */
function readVCards(string $file): array
{
    $cards = [];
    foreach (explode("\r\n", str_replace("\r\n ", '', $file)) as $line) {
        if ($line === '') {
            continue;
        }
        [$name, $value] = explode(':', $line, 2);
        if ($name === 'BEGIN') {
            $cards[] = [];
        }
        $cards[array_key_last($cards)][explode(';', $name)[0]] = (string) preg_replace_callback(
            '/\\\\(.)/u',
            fn (array $m) => $m[1] === 'n' ? "\n" : $m[1],
            $value,
        );
    }

    return $cards;
}

/** @return list<string> */
function contactLines(string $governorateId): array
{
    return array_map(
        fn (array $card) => $card['FN'].' | '.$card['TEL'],
        readVCards(emergencyFile($governorateId)),
    );
}

test('the Aleppo file holds its emergency numbers and nothing else', function () {
    expect(contactLines('aleppo'))->toEqualCanonicalizing([
        ...NATIONAL_EMERGENCY_CONTACTS,
        'طوارئ حلب: الدفاع المدني السوري (واتساب) | +963969909062',
        'طوارئ حلب: قيادة الأمن الداخلي (فرع العمليات والبلاغات، واتساب) | +963949990555',
        'طوارئ حلب: عمليات الأمن الداخلي في مدينة حلب (خط الطوارئ) | +963945555201',
        'طوارئ حلب: عمليات الأمن الداخلي في مدينة حلب (الرقم الأرضي المختصر) | 159',
        'طوارئ حلب: إدارة الأمن العام (غرفة العمليات، الخط 1) | +963989550571',
        'طوارئ حلب: إدارة الأمن العام (غرفة العمليات، الخط 2) | +963989550570',
        'طوارئ حلب: إدارة الأمن العام (غرفة العمليات، هاتف أرضي) | 0212241300',
        'طوارئ حلب: إدارة الأمن العام في منطقة أعزاز بحلب (العمليات، واتساب) | +963954480070',
        'طوارئ حلب: إدارة الأمن العام في ريف حلب الجنوبي (العمليات، واتساب) | +963989550617',
        'طوارئ حلب: كهرباء حلب في الجميلية (الرقم المختصر) | 0215042',
        'طوارئ حلب: الشركة العامة لكهرباء حلب (طوارئ الجميلية) | 0212252525',
        'طوارئ حلب: كهرباء الأتارب في ريف حلب الغربي (غرين إنرجي) | +963943033726',
        'طوارئ حلب: الخط الساخن للطوارئ | 021110',
        'طوارئ حلب: غرفة طوارئ محافظة حلب (هاتف أرضي) | 0212238173',
    ]);
});

test('the Raqqa file adds its one local emergency number to the national ones', function () {
    expect(contactLines('raqqa'))->toBe([
        ...NATIONAL_EMERGENCY_CONTACTS,
        'طوارئ الرقة: الدفاع المدني السوري (واتساب) | +963940497878',
    ]);
});

test('a governorate without a local emergency number still gets the national ones', function () {
    PhonebookEntry::query()->where('category_id', '!=', 'three_digit_emergency')->update(['is_active' => false]);

    expect(contactLines('raqqa'))->toBe(NATIONAL_EMERGENCY_CONTACTS);
});

test('consumer complaints stay out when the phonebook table is empty too', function () {
    PhonebookEntry::query()->delete();

    $lines = contactLines('raqqa');

    expect($lines)->toHaveCount(7)
        ->and(implode("\n", $lines))->not->toContain('119');
});

test('every governorate file names each contact once, each on its own number', function () {
    foreach (Facts::governorates() as $gov) {
        $cards = readVCards(emergencyFile((string) $gov['id']));
        $names = array_column($cards, 'FN');
        $numbers = array_column($cards, 'TEL');

        expect(count($names))->toBeGreaterThan(7, (string) $gov['id'])
            ->and(array_unique($names))->toHaveCount(count($cards), (string) $gov['id'])
            ->and(array_unique($numbers))->toHaveCount(count($cards), (string) $gov['id']);

        foreach ($names as $name) {
            expect($name)->toMatch('/^طوارئ (سوريا|'.$gov['name_ar'].'): /u');
        }
    }
});

test('the note keeps the published name and its source, without a date', function () {
    $card = collect(readVCards(emergencyFile('aleppo')))->firstWhere('TEL', '+963969909062');

    expect($card['NOTE'])->toBe(
        "الدفاع المدني السوري في حلب وريفها (طوارئ وواتساب)\nالمصدر: https://t.me/SyMOEADM/5872"
    );
});

test('the file is vCard 3.0 with escaped values and lines folded between letters', function () {
    PhonebookEntry::query()->where('number', '0940497878')->update([
        'name_ar' => 'الدفاع المدني, الرقة; غرفة \\ العمليات المركزية في مدينة الرقة وريفها الشمالي والشرقي والغربي',
    ]);

    $file = emergencyFile('raqqa');

    expect($file)->toStartWith("BEGIN:VCARD\r\nVERSION:3.0\r\n")
        ->and($file)->toEndWith("END:VCARD\r\n")
        ->and(preg_match('/(?<!\r)\n|\r(?!\n)/', $file))->toBe(0)
        ->and($file)->toContain('الدفاع المدني\\, الرقة\\; غرفة');

    foreach (explode("\r\n", $file) as $line) {
        expect(strlen($line))->toBeLessThanOrEqual(75)
            ->and(mb_check_encoding($line, 'UTF-8'))->toBeTrue();
    }

    expect(array_column(readVCards($file), 'FN'))->toContain(
        'طوارئ الرقة: الدفاع المدني, الرقة; غرفة \\ العمليات المركزية في مدينة الرقة وريفها الشمالي والشرقي والغربي'
    );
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
