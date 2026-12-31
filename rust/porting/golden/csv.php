<?php

// Golden values for rust/src/support/php/csv.rs: str_getcsv and a loop over fgetcsv, as PHP 8.4 reads them
// with the separator ",", the enclosure '"' and the escape "\\" (the defaults that the app relies on).
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/csv.php
// It writes rust/tests/fixtures/golden/csv.json.

require __DIR__.'/lib.php';

$golden = new Golden('csv');
mt_srand(20261202);

/** PHP gives null for the one field of an empty line. The Rust helpers give an empty string. */
function no_nulls(array $row): array
{
  return array_map(fn ($field) => $field ?? '', $row);
}

function line_fields(string $line): array
{
  return no_nulls(str_getcsv($line, ',', '"', '\\'));
}

/** Every row that a `while (($row = fgetcsv($handle)) !== false)` loop sees. */
function file_rows(string $text): array
{
  $handle = fopen('php://memory', 'w+b');
  fwrite($handle, $text);
  rewind($handle);
  $rows = [];
  while (($row = fgetcsv($handle, null, ',', '"', '\\')) !== false) {
    $rows[] = no_nulls($row);
  }
  fclose($handle);

  return $rows;
}

$lines = [
  '', 'a', 'a,b,c', 'a,', ',a', ',', ',,', ' a , b ', '"a","b"', '"a,b",c', '"a""b",c', '"a" ,b', ' "a",b', "\t\"a\",b", '"a"x,b', '"a"x"y",b',
  '"a\\"b",c', '"a\\\\",b', 'a\\,b', '"a', '"a,b', '"', '""', '"",""', '"" ', 'a"b,c', 'a "b" c,d', '"a" "b",c', "a,b\n", "a,b\r\n", "a,b\r",
  "a\nb,c", "\"a\nb\",c", 'دمشق,حلب', '"دمشق, سوريا",حلب', ' دمشق ,"حلب" ', "\u{A0}a\u{A0},b", "a,\u{FEFF}b", '1,2.5,-3', 'a,"",b', 'a," ",b',
  '"a",', ',"a"', '"a",,"b"', "a\t,\tb", 'a;b', "'a,b'", '"a"",b', '"a""', '""""', '"\\"', '"\\', 'x,"a\\"', "\n", "\r\n", ' ', '  ,  ',
];
$alphabet = ['a', 'b', ' ', ',', ',', '"', '"', '\\', "\n", "\r\n", 'د', "\t"];
for ($i = 0; $i < 400; $i++) {
  $line = '';
  for ($n = mt_rand(1, 12); $n > 0; $n--) {
    $line .= $alphabet[mt_rand(0, count($alphabet) - 1)];
  }
  $lines[] = $line;
}
foreach ($lines as $line) {
  $golden->add('str_getcsv', [$line], line_fields($line));
}

$texts = [
  '', "a,b\nc,d\n", "a,b\nc,d", "a,b\r\nc,d\r\n", "a,b\n\nc,d\n", "\n", "\n\n", "a,\"x\ny\",b\nc,d\n", "a,\"x\r\ny\",b\r\nc\r\n", "a,\"open\nb,c\n",
  "h1,h2\n\"دمشق\",\"1,5\"\n", "a\rb\rc", " \n", "a,b\n ", "\"a\"\"b\"\n\"c\"", "a,b\n\"", "\"a\\\"\nb\",c\nd",
];
for ($i = 0; $i < 200; $i++) {
  $text = '';
  for ($n = mt_rand(1, 24); $n > 0; $n--) {
    $text .= $alphabet[mt_rand(0, count($alphabet) - 1)];
  }
  $texts[] = $text;
}
foreach ($texts as $text) {
  $golden->add('csv_rows', [$text], file_rows($text));
}

// The data files that the app reads with fgetcsv and str_getcsv: the row count and a digest of the rows.
$flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
foreach (glob(__DIR__.'/../../../database/seeders/data/*.csv') as $path) {
  $rows = file_rows(file_get_contents($path));
  $golden->add('csv_file', [basename($path)], ['rows' => count($rows), 'md5' => md5(json_encode($rows, $flags))]);
}

$golden->write();
