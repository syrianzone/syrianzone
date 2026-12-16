<?php

// Golden values for rust/src/support/php/text.rs: the string functions of PHP 8.4 that Rust does differently.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/text.php
// It writes rust/tests/fixtures/golden/text.json.

require __DIR__.'/lib.php';

$golden = new Golden('text');
mt_srand(20261201);

/** A random string over an alphabet, with a fixed seed so a rerun writes the same file. */
function pick(array $alphabet, int $min, int $max): string
{
  $out = '';
  for ($i = mt_rand($min, $max); $i > 0; $i--) {
    $out .= $alphabet[mt_rand(0, count($alphabet) - 1)];
  }

  return $out;
}

// ***** trim, ltrim, rtrim with the default set " \n\r\t\v\0" *****

$spaces = [
  '', ' ', '  ', 'x', ' x ', "  x  y  ", "\t\n\r\0\x0Bx\x0B\0\r\n\t", "\x0Cx\x0C", "x\n", "\nx",
  "\u{A0}x\u{A0}", " \u{A0}x\u{A0} ", "\u{2003}x\u{2003}", "\u{3000}x\u{3000}", "\u{FEFF}x", "\u{200B}x\u{200B}", "\u{85}x\u{85}",
  "\u{1680}x", "\u{2028}x\u{2029}", ' دمشق ', "  مَرْحَبًا بالعالم\n", "\tحلب\u{A0}", " \0 ", "0", " 0 ", "\0",
];
foreach ($spaces as $s) {
  $golden->add('trim', [$s], trim($s));
  $golden->add('ltrim', [$s], ltrim($s));
  $golden->add('rtrim', [$s], rtrim($s));
}

// ***** trim, ltrim, rtrim with a character list: PHP reads the list as bytes, and "a..z" is a range *****

$lists = [
  ['/a/b/', '/'], ['//a//', '/'], ['a', '/'], ['', '/'], ['///', '/'], ['[::1]', '[]'], ['"etag"', '"'], ['--a-b--', '-'], ['@@user', '@'],
  ['public/css/app.css', 'public/'], ['\\App\\Models', '\\'], ['/\\path', '/\\'], ['#tag#', '#'], ['a-b_c-', '-_'],
  ['abcxyzABC', 'a..c'], ['0123abc3210', '0..9'], ['abc', 'c..a'], ['a..b', '.'], ['..a..', '..'], ['abc', ''],
  // The two lists of GovAppPreview.php. Their Arabic letters are two bytes each, and PHP strips single bytes.
  ['تطبيق حكومي. ', '.، '], ['تطبيق حكومي، ', '.، '], ['تطبيق حكومي', '.، '], ['نص،؛:.ـ- ', " \t\n\r\0\x0B،؛:.ـ-"], ['نص عادي', " \t\n\r\0\x0B،؛:.ـ-"],
  ['كلمة،', '،'], ['،كلمة،', '،'], ['كلمةٌ', '.، '], ['سوريا…', '.، '],
  // The last byte of the letter is in the list and its first byte is not: PHP leaves half a letter.
  ['فارسی', '.، '], ['abcÀ', "\u{80}"], ['Àabc', 'Ã'],
];
foreach ($lists as [$s, $chars]) {
  $golden->add('trim_chars', [$s, $chars], trim($s, $chars));
  $golden->add('ltrim_chars', [$s, $chars], ltrim($s, $chars));
  $golden->add('rtrim_chars', [$s, $chars], rtrim($s, $chars));
}

// ***** substr: bytes, negative start and length, never an error *****

foreach (['', 'a', 'abcd', 'دمشق', 'aدb', '2026-12-01 10:20:30'] as $s) {
  foreach ([-9, -5, -4, -3, -1, 0, 1, 2, 3, 4, 5, 9] as $start) {
    foreach ([null, -9, -4, -2, -1, 0, 1, 2, 3, 4, 9] as $length) {
      $golden->add('substr', [$s, $start, $length], substr($s, $start, $length));
    }
  }
}

// ***** mb_substr: characters, negative start and length *****

foreach (['', 'a', 'abcd', 'دمشق', 'مَرْحَبًا', 'aدb😀c', 'حلب Aleppo'] as $s) {
  foreach ([-9, -4, -2, -1, 0, 1, 2, 3, 4, 9] as $start) {
    foreach ([null, -9, -3, -1, 0, 1, 2, 3, 9] as $length) {
      $golden->add('mb_substr', [$s, $start, $length], mb_substr($s, $start, $length, 'UTF-8'));
    }
  }
}

// ***** mb_strimwidth($s, 0, $width, $marker): a wide character counts 2 *****

$trims = ['', 'abcdef', 'دمشق عاصمة سوريا', 'مَرْحَبًا بالعالم', '日本語のテキスト', 'ab日本cd', 'emoji 😀😀😀 end', "a\u{A0}b c", 'ｆｕｌｌ width'];
foreach ($trims as $s) {
  foreach ([0, 1, 2, 3, 4, 5, 6, 7, 10, 16, 17, 120] as $width) {
    foreach (['…', '...', '', '日'] as $marker) {
      try {
        $golden->add('mb_strimwidth', [$s, $width, $marker], mb_strimwidth($s, 0, $width, $marker, 'UTF-8'));
      } catch (Throwable $e) {
        $golden->add('mb_strimwidth', [$s, $width, $marker], ['error' => $e->getMessage()]);
      }
    }
  }
}

// ***** mb_strrpos: a character offset, or false *****

$positions = [['a b c', ' '], ['دمشق عاصمة سوريا', ' '], ['سوريون في ألمانيا', ' في '], ['abc', 'x'], ['', ' '], ['مَرْحَبًا', 'ح'], ['a😀b😀c', '😀'], ['abc', 'abc'], ['abcabc', 'bc']];
foreach ($positions as [$haystack, $needle]) {
  $at = mb_strrpos($haystack, $needle);
  $golden->add('mb_strrpos', [$haystack, $needle], $at === false ? null : $at);
}

// ***** str_pad: lengths are bytes, and the extra character of STR_PAD_BOTH goes right *****

$pads = [['5', 3, '0'], ['abc', 2, '0'], ['abc', 3, '0'], ['abc', 8, 'xy'], ['abc', 9, 'xy'], ['', 4, '-'], ['دم', 6, '*'], ['دم', 4, '*'], ['a', 6, 'دم'], ['7', 2, '0']];
foreach ($pads as [$s, $length, $pad]) {
  foreach (['left' => STR_PAD_LEFT, 'right' => STR_PAD_RIGHT, 'both' => STR_PAD_BOTH] as $name => $type) {
    $golden->add('str_pad', [$s, $length, $pad, $name], str_pad($s, $length, $pad, $type));
  }
}

// ***** ucfirst: the first byte, ASCII only *****

foreach (['', 'a', 'abc', 'Abc', 'élan', 'ñu', 'دمشق', '1abc', ' abc', 'aBC', 'istanbul', 'ß', 'z'] as $s) {
  $golden->add('ucfirst', [$s], ucfirst($s));
}

// ***** addcslashes with a plain list (the LIKE escape of the app) *****

foreach (['', '50%', 'a_b', 'c:\\dir', '100% _sure_ \\o/', 'دمشق%', '%%__\\\\'] as $s) {
  $golden->add('addcslashes', [$s, '%_\\'], addcslashes($s, '%_\\'));
}

// ***** strip_tags *****

$html = [
  '', 'plain', '<p>Hello</p>', '<p>Hello <b>World</b></p>', 'a < b', 'a <b', 'a<b', '1 < 2 > 1', 'a > b', '<', '>', '<>', '< >', '<<a>>', '<a<b>c>d',
  '<a href="x>y">link</a>', "<a title='it>s'>t</a>", '<a title="a\'b>c">t</a>', '<br/>line', '<br />line', 'x<!-- a comment -->y', 'x<!-- a > b -->y',
  'x<!--unclosed', 'x<!-->y', 'x<!---->y', 'x<!-- a -- b -->y', '<!DOCTYPE html><p>t</p>', 'x<?php echo 1; ?>y', 'x<? echo ">"; ?>y', 'x<?xml version="1.0"?>y',
  'x<%= a %>y', '<p>مرحبا <strong>بالعالم</strong></p>', "line1<br>\nline2", '<script>alert("x")</script>', '<style>p > a {}</style>', 'a &lt;b&gt; c',
  '<p attr=">">x</p>', '<a href=x>y</a>z', 'a<b c="d" e=\'f\' g>h', 'unclosed <a href="x', 'unclosed <a href=\'x', 'tab<	b>x', "nl<\nb>x", 'a<1>b', 'a<-b>c',
  'a</b>c', 'a<b/>c', '<p>&amp;</p>', '<![CDATA[x > y]]>z', 'x<!>y', 'x<!a>y', "\0<b>\0</b>", '<<<', '>>>', 'a<b><c>d</c></b>e', '<a><!--b--></a>c', '5 > 3 and 2 < 4',
  '<a "b>c" d>e', "<a 'b>c' d>e", '<a "b\'c>d" e>f', 'x<!-- "quoted > " -->y', 'x<? "a?>b" ?>y', "x<? 'a?>b' ?>y", 'a<?b', 'a<?', 'a<!', 'a<!-', 'a<!--', 'a<!-- -', 'a<!-- --',
];
foreach ($html as $s) {
  $golden->add('strip_tags', [$s], strip_tags($s));
}
$alphabet = ['<', '<', '>', '>', '"', "'", '!', '-', '-', '?', '/', ' ', 'a', 'p', "\n", '=', 'د'];
for ($i = 0; $i < 400; $i++) {
  $s = pick($alphabet, 1, 14);
  $golden->add('strip_tags', [$s], strip_tags($s));
}

// ***** e() of Laravel, and htmlspecialchars for XML *****

$escapes = ['', 'plain', '<a href="x">T&C</a>', "it's", '&amp; already', '&lt;b&gt;', 'دمشق & حلب', '"quoted" \'single\'', "a\u{A0}b", '&#039; &apos; &quot;', '<>&"\'', "line\nbreak"];
foreach ($escapes as $s) {
  $golden->add('e', [$s], e($s));
  $golden->add('xml_escape', [$s], htmlspecialchars($s, ENT_XML1 | ENT_QUOTES, 'UTF-8'));
}

// ***** html_entity_decode($s, ENT_QUOTES | ENT_HTML5, 'UTF-8') *****

$entities = [
  '', 'plain', '&amp;', '&AMP;', '&amp', '&amp;amp;', '&lt;b&gt;', '&quot;x&quot;', '&#039;', '&#39;', '&apos;', '&#x27;', '&#X27;', '&nbsp;', '&hellip;', '&laquo;دمشق&raquo;',
  '&copy; 2026', '&copy 2026', '&NotEqualTilde;', '&bogus;', '&;', '&', '&&', '& amp;', '&#;', '&#x;', '&#0;', '&#9;', '&#10;', '&#11;', '&#12;', '&#13;', '&#31;', '&#32;', '&#127;',
  '&#128;', '&#159;', '&#160;', '&#xD7FF;', '&#xD800;', '&#xDFFF;', '&#xE000;', '&#xFDCF;', '&#xFDD0;', '&#xFDEF;', '&#xFDF0;', '&#xFFFD;', '&#xFFFE;', '&#xFFFF;', '&#x10000;',
  '&#x1FFFE;', '&#x1F600;', '&#x10FFFF;', '&#x10FFFD;', '&#x110000;', '&#99999999999;', '&#x1F600', '&#65', '&#0065;', '&#x0041;', '&#x41;&#x42;', '&#1583;&#1605;&#1588;&#1602;',
  '&rsquo;s', '&ldquo;x&rdquo;', '&ndash;&mdash;', '&euro;&pound;&yen;', '&Tab;&NewLine;', '&fjlig;', '&Aacute;&aacute;', '&lt', '&gt', '&quot', '&notit;', '&not;', '&notin;',
  'a &amp b', '&amp;lt;', '&#38;amp;', '&#x26;#38;', '&ThickSpace;', '&nvlt;', '&CounterClockwiseContourIntegral;', '&#x00000041;', '&#00000065;', '&#-65;', '&#+65;', '&# 65;', '&#6 5;',
  '&#xg;', '&#x 41;', '&#x0x41;', '&#x0X41;', '&#x0x;', '&#x0xg;', '&#0x41;', '&#x00x41;', '&#xx41;', '&AElig;', '&aelig', '&amp;&amp;&amp;', 'x&y;z', '&1;', '&a1;', '&sup2;', '&frac12;', '&there4;', '&zwnj;x&zwj;', '&lrm;&rlm;',
];
foreach ($entities as $s) {
  $golden->add('html_entity_decode', [$s], html_entity_decode($s, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
}

// ***** Str::trim: what the TrimStrings middleware does to every input string *****

// Every character that Str::trim strips, found by trying each code point, and some that it keeps.
$stripped = [];
for ($codepoint = 0; $codepoint <= 0x10FFFF; $codepoint++) {
  if ($codepoint >= 0xD800 && $codepoint <= 0xDFFF) {
    continue;
  }
  $c = mb_chr($codepoint, 'UTF-8');
  if (Illuminate\Support\Str::trim($c.'a'.$c) === 'a') {
    $stripped[] = $codepoint;
  }
}
$golden->add('str_trim_set', [], $stripped);
foreach ([
  '', ' ', 'x', '  x  ', "\u{A0}x\u{A0}", "\u{200B}\u{FEFF} x y \u{200E}\u{200F}", " \t\n دمشق \r\n", "x\u{200B}y", "\0x\0", "\u{3000}x", "\u{2800}x\u{3164}", "\u{1D173}x",
  "\u{E0020}x\u{E0020}", "\u{1F}x", "\u{2066}x", "\u{180E}x\u{180E}", '   abc   ', "\u{AD}", "  \u{200B}  ",
] as $s) {
  $golden->add('str_trim', [$s], Illuminate\Support\Str::trim($s));
}

$golden->write();
