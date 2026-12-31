<?php

// Golden values for rust/src/support/php/json.rs: the bytes of json_encode() for the flag sets the app uses.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/json.php
// It writes rust/tests/fixtures/golden/json.json. A record is {fn: "json_encode", args: [value, [flag names]], out}.

require __DIR__.'/lib.php';

$golden = new Golden('json');

$flagSets = [
  [],
  ['UNESCAPED_UNICODE'],
  ['UNESCAPED_SLASHES'],
  ['UNESCAPED_UNICODE', 'UNESCAPED_SLASHES'],
  ['PRETTY_PRINT'],
  ['PRETTY_PRINT', 'UNESCAPED_SLASHES'],
  ['PRETTY_PRINT', 'UNESCAPED_UNICODE', 'UNESCAPED_SLASHES'],
  // SeoMeta::jsonLd()
  ['UNESCAPED_SLASHES', 'UNESCAPED_UNICODE', 'HEX_TAG', 'HEX_AMP'],
  // The @json directive of Blade
  ['HEX_TAG', 'HEX_APOS', 'HEX_AMP', 'HEX_QUOT'],
];

$controls = '';
for ($byte = 0; $byte < 0x20; $byte++) {
  $controls .= chr($byte);
}

$values = [
  null, true, false, 0, 1, -1, 42, PHP_INT_MAX, PHP_INT_MIN,
  0.0, -0.0, 1.0, -1.0, 0.5, 36.0, 36.2, 33.513807, 0.1 + 0.2, 1e15, 1e16, 1e17, 1e25, 1.5e-7, 0.00001, 0.0001, 123456789.125, 5e-324, 1.7976931348623157e308,
  '', 'plain', 'دمشق/حلب', 'https://syrian.zone/a/b?x=1&y=2', 'quote " and \\ backslash', "tab\tnl\ncr\rbs\x08ff\x0C", $controls, "del\x7F", "nel\u{85} nbsp\u{A0}",
  "ls\u{2028}ps\u{2029}", 'emoji 😀 𝒳', "bmp end \u{FFFF} \u{FFFD}", '<script>alert("x")</script>', "it's <b>bold</b> & more", '</', '//', 'مَرْحَبًا', "zwj\u{200D} bom\u{FEFF}",
  [], new stdClass, [1, 2, 3], ['a' => 1], [[]], [new stdClass], ['a' => []], ['a' => new stdClass], [1 => 'one', 2 => 'two'], ['x' => null, 'y' => true, 'z' => false],
  ['q' => 'دمشق/حلب', 'n' => 1.0, 'v' => [0.5]],
  ['type' => 'Point', 'coordinates' => [36.276528, 33.513807]],
  ['type' => 'LineString', 'coordinates' => [[36.0, 33.0], [36.5, 33.25], [37.0, 34.0]]],
  ['key/with"quote' => 'v', 'مفتاح' => 'قيمة', '' => 'empty key', '<k>' => "'&'"],
  ['list' => [1, 'two', 3.0, null, [true, [false, ['deep' => ['deeper' => []]]]]], 'map' => ['a' => ['b' => ['c' => 'd']]], 'empty' => ['list' => [], 'map' => new stdClass]],
  [['id' => 1, 'name' => 'أحمد', 'tags' => ['a', 'b']], ['id' => 2, 'name' => 'Rima', 'tags' => []]],
  ['at' => '2026-12-01T10:20:30+00:00'], ['0' => 'a', '1' => 'b'], ['a', 'b' => 'c'], [0.1, 0.25, 1e-7, 2.5e25, 100.0, -3.0],
];

foreach ($values as $value) {
  foreach ($flagSets as $names) {
    $flags = 0;
    foreach ($names as $name) {
      $flags |= constant('JSON_'.$name);
    }
    $golden->add('json_encode', [$value, $names], json_encode($value, $flags | JSON_THROW_ON_ERROR));
  }
}

$golden->write();
