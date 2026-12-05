<?php

// Golden values for rust/src/support/php/ascii.rs: Str::ascii(), Str::slug(), and the Str helpers of the app
// whose Rust form is a method of Laravel Rust's `Str` trait or of the standard library.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/ascii.php
// It writes rust/tests/fixtures/golden/ascii.json.

require __DIR__.'/lib.php';

use Illuminate\Support\Str;

$golden = new Golden('ascii');

$texts = [
  '', ' ', 'plain ascii', 'Hello World!', 'دمشق', 'حلب Aleppo', 'مرحبا بالعالم', 'تحيا سوريا', 'مَرْحَبًا بِالعَالَم', 'الجمهورية العربية السورية',
  'ريف دمشق', 'دير الزور', 'اللاذقية', 'القنيطرة', 'السويداء', 'إدلب', 'الرقّة', 'طرطوس', 'حمص وحماة', 'أحمد الشرع', 'آمنة', 'مؤتمر', 'مسؤول', 'شيء', 'هيئة', 'ى ة ٱ ـ',
  'عام ٢٠٢٦', 'سنة ۱۴۰۴', 'پارسی چای ژاله گل کتاب یک', 'Café_x@y', 'Crème Brûlée', 'Ünïcödé', 'Straße', 'Ærøskøbing', 'Łódź', 'İstanbul ığüşöç', 'Dvořák', 'São Paulo',
  'Привет мир', 'Ελληνικά ου αυ ευ', '日本語', '한국어', 'ภาษาไทย', 'עברית', 'हिन्दी', '€100 £5 ¥3 ¢', '© ® ™ ½ ² ° × ÷ µ', '“quoted” ‘single’ – — …', "a\u{A0}b", "a\u{200C}b\u{200D}c",
  "tab\there", "line\nbreak", "cr\r\nlf", "bell\x07", "ctl\x10\x13x", "del\x7Fx", 'emoji 😀 text', 'a_b-c d', 'a__b--c  d', '--a--', '__a__', 'user@example.com', '@@',
  'C++ & C#', '50% off!', 'A̧ J̀̀ ǅ ǆ Aι', 'DŽ Dž dž', 'ß ẞ', 'ﬁ ﬂ', 'Ⅳ ⅳ', 'ａｂｃ１２３', 'x²+y³', '١٢٣-٤٥٦', 'مدينة_حلب', 'نص  مع   مسافات', "  مسافة  ", 'UPPER lower MiXeD', 'ÀÉÎÕÜ àéîõü',
  'وزارة الخارجية والمغتربين في الجمهورية العربية السورية وهيئاتها العامة والخاصة',
  'A long Latin sentence with accents: déjà vu, naïve café, and enough bytes to pass the short path of the library.',
  'Mixed طويل text نص that is longer than sixty four bytes so the long path of the library runs for it too',
];
foreach ($texts as $s) {
  $golden->add('ascii', [$s], Str::ascii($s));
  $golden->add('str_slug', [$s], Str::slug($s));
  $golden->add('str_slug_with', [$s, '_'], Str::slug($s, '_'));
}

// ***** helpers the framework or the standard library covers: these cases prove the Rust form of the module table *****

foreach (['', 'aBC dEF', 'ÀÉÎ ß İ', 'ΌΣΟΣ ΟΔΥΣΣΕΎΣ', 'ΑΣ', 'Σ', 'دمشق', 'İstanbul', 'STRASSE ẞ', 'ǅ ǈ', 'Ⅷ', 'ＡＢＣ', 'Ω ΐ ΰ', 'ᾈ ᾘ ᾨ'] as $s) {
  $golden->add('mb_strtolower', [$s], mb_strtolower($s, 'UTF-8'));
  $golden->add('mb_strtoupper', [$s], mb_strtoupper($s, 'UTF-8'));
  $golden->add('strtolower', [$s], strtolower($s));
  $golden->add('strtoupper', [$s], strtoupper($s));
}
foreach (['', 'figures', 'world_leaders', 'syrian figures', 'a nice title uses the correct case', "o'neil's first-class", 'jefFErson coSTella', 'دمشق', 'élan vital', '1st place', 'a.b c', 'x-y_z'] as $s) {
  $golden->add('title', [$s], Str::title($s));
}
foreach (['', 'Promise', 'PromiseSpeaker', 'GovApp', 'HTMLParser', 'Foo2Bar', 'already_snake', 'lowercase', 'With Spaces Inside', 'camelCaseText', 'ÉcoleNormale'] as $s) {
  $golden->add('snake', [$s], Str::snake($s));
  $golden->add('snake_space', [$s], (string) Str::of($s)->snake(' '));
}
foreach ([['a:b:c', ':'], ['abc', ':'], ['', ':'], ['a:b', ''], ['speaker:12', 'speaker:'], ['/api/v1/x', '/api'], ['عنوان | سيريان زون', ' | سيريان زون'], ['x | y | z', ' | ']] as [$s, $search]) {
  $golden->add('after', [$s, $search], Str::after($s, $search));
  $golden->add('before', [$s, $search], Str::before($s, $search));
  $golden->add('before_last', [$s, $search], Str::beforeLast($s, $search));
  $golden->add('replace_first', [$s, $search, '-'], Str::replaceFirst($search, '-', $s));
}

// Every code point whose lower or upper case differs from itself, one "HEX lower upper" line each. The Rust test
// walks all of Unicode and reports where `to_lowercase` and `to_uppercase` give something else.
$case = '';
for ($code = 0; $code <= 0x10FFFF; $code++) {
  if ($code >= 0xD800 && $code <= 0xDFFF) {
    continue;
  }
  $char = mb_chr($code, 'UTF-8');
  $lower = mb_strtolower($char, 'UTF-8');
  $upper = mb_strtoupper($char, 'UTF-8');
  if ($lower !== $char || $upper !== $char) {
    $case .= sprintf("%X %s %s\n", $code, $lower, $upper);
  }
}
$golden->add('case_table', [], $case);

$golden->write();
