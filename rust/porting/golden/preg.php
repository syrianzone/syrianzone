<?php

// Golden values for rust/src/support/php/preg.rs: every literal pattern that the PHP app gives to a preg_* function,
// and what preg_match, preg_replace and preg_split answer for a fixed set of subjects. The Rust test translates each
// pattern with php::preg and compares.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/preg.php
// It writes rust/tests/fixtures/golden/preg.json.

require __DIR__.'/lib.php';

$golden = new Golden('preg');
$root = dirname(__DIR__, 3);

// ***** the patterns: the first argument of a preg_* call, when it is a string literal *****

$patterns = [];
foreach (['app', 'routes', 'database', 'config'] as $directory) {
  $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root.'/'.$directory, FilesystemIterator::SKIP_DOTS));
  foreach ($files as $file) {
    if ($file->getExtension() !== 'php') {
      continue;
    }
    $tokens = array_values(array_filter(token_get_all(file_get_contents($file->getPathname())), fn ($token) => ! is_array($token) || $token[0] !== T_WHITESPACE));
    foreach ($tokens as $index => $token) {
      $isCall = is_array($token) && in_array($token[0], [T_STRING, T_NAME_FULLY_QUALIFIED], true)
        && preg_match('/^\\\\?preg_(match|match_all|replace|replace_callback|split|grep)$/', $token[1], $function) === 1;
      $argument = $tokens[$index + 2] ?? null;
      if ($isCall && ($tokens[$index + 1] ?? null) === '(' && is_array($argument) && $argument[0] === T_CONSTANT_ENCAPSED_STRING && ($tokens[$index + 3] ?? null) === ',') {
        // The value of the literal, without running any code of the app.
        $quote = $argument[1][0];
        $body = substr($argument[1], 1, -1);
        $pattern = $quote === "'" ? strtr($body, ['\\\\' => '\\', "\\'" => "'"]) : stripcslashes($body);
        $patterns[$pattern][$function[1]] = true;
      }
    }
  }
}
ksort($patterns, SORT_STRING);

// ***** the subjects *****

$subjects = [
  '', 'abc', "abc\n", '2026-12-01', "2026-12-01\n", '12345', '-42', '١٢٣', '/promises/123', "/promises/123\n", '/polls/my-poll/leaderboard', '/mishwar/damascus/food', '/transit/city/damascus-2',
  'https://x.com/SyrianZone/status/1', 'http://example.com/a b', 'HTTPS://Example.com', 'www.example.com', 'WWW.Example.com', 'الدكتور أحمد الشرع', "د. محمد (وزير) \u{2014}  نائب", 'وزارة الداخلية',
  'مرحبا بكم.،  ', "a  b\t\nc", 'Dr. John Smith Jr.', 'foo.png', 'FOO.SVG', "icon.webp\n", 'SY-DI', 'sy01', '123-some-slug', 'presence-guesswho.room1', 'question_key#12',
  'data:image/png;base64,AAAA', '<meta name="x" property="og:image" content="https://a/b.png">', '<script type="application/ld+json">{"a":1}</script>',
  'https://play.google.com/store/apps/details?id=sy.gov.app&hl=ar', 'https://apps.apple.com/app/id123456', 'https://www.google.com/maps/d/viewer?mid=1AbC_d-9&ll=1', 'static/img/a.png',
  'static/.hidden/a', 'array<string>', 'list<int>', 'mixed|null', '12:30 - 13:45', '1,234 راكب', 'مَرْحَبًا ـ', "a-b\u{2010}c\u{2013}d\u{2014}e", 'abcdef0123456789abcdef0123456789', '   ', '٣ نجوم', 'é',
  "x\u{A0}y", '/abroad/turkiye', 'Mr John (retired) Smith', 'الأستاذ الدكتور سامر', "line one\nline two", 'a.b,c', '2026', 'x٣y', 'damascus', '/mishwar/damascus', 'eng. col. x',
  '/compass/s/abc', '/crossings/nassib', '/govapps/my-app', '/governorates/damascus', '/govtcvs/x-y', '/guesswho/room/r1', '/house/members/12', '/ministries/interior',
  '/muslim/prayer/damascus', '/muslim/ramadan/aleppo', '/wild/syrian-bear', '#^a$#i', "/wild/syrian-bear\n", 'KEY_1-a', "2026\n",
];
$golden->add('subjects', [], $subjects);

/**
 * A pattern without the `u` flag works on bytes, and can cut a character of the subject in half. Such a result is
 * not UTF-8 and cannot be in the file: it becomes the string "BYTES", and the Rust test skips it.
 */
function utf8(mixed $result): mixed
{
  $strings = is_array($result) ? $result : [$result];
  foreach ($strings as $string) {
    if (is_string($string) && ! mb_check_encoding($string, 'UTF-8')) {
      return 'BYTES';
    }
  }

  return $result;
}

foreach ($patterns as $pattern => $functions) {
  $pattern = (string) $pattern;
  $matches = [];
  foreach ($subjects as $subject) {
    $matches[] = preg_match($pattern, $subject, $groups, PREG_UNMATCHED_AS_NULL) === 1 ? utf8($groups) : null;
  }
  $golden->add('preg_match', [$pattern, array_keys($functions)], $matches);
  if (isset($functions['replace'])) {
    $golden->add('preg_replace', [$pattern, '<$1>'], array_map(fn (string $subject): string => utf8(preg_replace($pattern, '<$1>', $subject)), $subjects));
  }
  if (isset($functions['split'])) {
    $golden->add('preg_split', [$pattern], array_map(fn (string $subject): array|string => utf8(preg_split($pattern, $subject)), $subjects));
  }
}

$golden->write();
