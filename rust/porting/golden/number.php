<?php

// Golden values for rust/src/support/php/number.rs: truthiness, blank(), casts, is_numeric, round, number_format
// and the text of a float, all from PHP 8.4 with the php.ini values of the app (precision 14, serialize_precision -1).
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/number.php
// It writes rust/tests/fixtures/golden/number.json.

require __DIR__.'/lib.php';

$golden = new Golden('number');
mt_srand(20261201);

if (ini_get('precision') !== '14' || ini_get('serialize_precision') !== '-1') {
  throw new RuntimeException('The golden values need precision=14 and serialize_precision=-1.');
}

// ***** strings: (bool), blank(), (int), (float), is_numeric *****

$strings = [
  '', '0', '1', '-1', '+5', '00', '0.0', '-0', '-0.0', ' ', '  ', 'a', 'false', 'null', 'true', '12abc', 'abc', 'abc12', '3.9', '-3.9', '3.5', ' 12', '12 ', ' 12 ', "\t\n12", "12\n",
  "\r12\r", "\x0B12", "\x0C12", "12\x0B", "12\x0C", "12\0", "\012", '1e3', '1E3', '1e3abc', '1e', '1e+', '1e-', '1e+2', '1e-2', '.5', '5.', '.', '-', '+', '-.5e1', '+.5e-3', 'e5', '.e1',
  '1.2.3', '1e5.5', '0x1A', '0X1A', '0b11', '0o17', '012', '1_000', '1,5', '1 2', '--5', '+-5', '- 12', '+ 12', ' -12', '9223372036854775807', '9223372036854775808',
  '-9223372036854775808', '-9223372036854775809', '99999999999999999999', '123456789012345678', '1e19', '-1e19', '1e1000', '-1e1000', '1e-1000', '0.9999999999',
  '1.9999999999999999999', '١٢٣', '٣', "\u{A0}12", "12\u{A0}", 'NaN', 'INF', '-INF', '1.5e3', '1.0E-2', '0.1e1', '00012', '000', '0e0', '0.00', '1e0', '1.', '-1.', ' 1.5 ', "1.5\t",
  '1.5 x', '4.2abc', '-', '+0', '-00', '36.2', '33.513807', '2026', '2026-12-01', '12:30', '1e2e3', '1ee2', '.5.', '5..', '1 e3', '１２', 'ten', '0 ', ' 0', "0\n", '0a', 'a0',
];
foreach ($strings as $s) {
  $golden->add('truthy_str', [$s], (bool) $s);
  $golden->add('blank_str', [$s], blank($s));
  $golden->add('to_int', [$s], (int) $s);
  $golden->add('to_float', [$s], (float) $s);
  $golden->add('is_numeric', [$s], is_numeric($s));
}

// ***** JSON values: truthiness, empty(), blank(), casts *****

$values = [
  null, true, false, 0, 1, -1, 42, PHP_INT_MAX, PHP_INT_MIN, 0.0, -0.0, 0.5, -0.5, 1.0, 1.9, -1.9, 2.5, 1e15, 1e19, -1e19, 1e25, 9.2233720368547758e18, 1.5e-7, 0.1 + 0.2,
  '', '0', '0.0', ' ', 'a', 'false', '00', '1', '12abc', '3.9', ' 7 ', "\u{A0}", 'دمشق', [], [0], [''], [[]], [null], ['a', 'b'], ['a' => null], ['a' => 0, 'b' => [1, 2]],
];
foreach ($values as $v) {
  $golden->add('truthy', [$v], (bool) $v);
  $golden->add('blank', [$v], blank($v));
  $golden->add('value_to_int', [$v], (int) $v);
  $golden->add('value_to_float', [$v], (float) $v);
  $golden->add('value_is_numeric', [$v], is_numeric($v));
  // (string) of an array is "Array" with a warning.
  $golden->add('value_to_string', [$v], is_array($v) ? 'Array' : (string) $v);
}

// ***** the text of a float: (string) uses precision 14, json_encode uses the shortest digits *****

$floats = [
  0.0, -0.0, 1.0, -1.0, 0.1, 0.5, 1.5, 100.0, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e21, 1e22, 1e25, 123456789012345.0, 1234567890123456.0, 12345678901234567.0, 99999999999999.0,
  999999999999999.0, 99999999999999.9, 0.1 + 0.2, 1 / 3, 2 / 3, 1e-3, 1e-4, 1e-5, 0.00012345, 0.000012345, 1.5e-7, 1.2345e30, -1.5e-10, 3.14159265358979, 3.141592653589793,
  36.2, 36.123456789012345, 33.513807, 36.276528, 2.5e-5, 123456.789, 5e-324, 1.7976931348623157e308, 9007199254740993.0, 0.30000000000000004, 123e18, 0.1 + 0.7, 4.35 * 100,
  1.0000000000000002, 0.99999999999999989, 1234.5678, -1234.5678, 0.000123456789012345, 12345678.9, 1e100, 1.5e300, 2.2250738585072014e-308, 7.0, 7.10, 20.0, 0.25, 1e-10,
];
foreach ($floats as $x) {
  $golden->add('float_str', [$x], (string) $x);
  $golden->add('json_float', [$x], json_encode($x, JSON_THROW_ON_ERROR));
}
for ($i = 0; $i < 150; $i++) {
  $x = (float) ((mt_rand(0, 1) ? 1 : -1) * mt_rand(0, 999999999) / (10 ** mt_rand(0, 12)) * (10 ** mt_rand(-8, 8)));
  $golden->add('float_str', [$x], (string) $x);
  $golden->add('json_float', [$x], json_encode($x, JSON_THROW_ON_ERROR));
}

// ***** round: half away from zero on the decimal value that PHP sees *****

$rounds = [
  0.0, -0.0, 0.285, 1.005, 1.955, 2.5, -2.5, 0.5, 1.5, -0.5, -1.5, 2.675, 1.45, 1.55, 5.055, 5.045, 1234.5678, -1234.5678, 0.1 + 0.2, 1.0000000000000002, 4.35, 4.345, 8.345,
  0.615, 1.335, 33.335, 100.005, 1e-7, 123456789.125, 9.995, 0.045, 3.0, 1e20, 5e-324, 1.7976931348623157e308, -1.005, 1.4999999999999998, 0.49999999999999994,
  2.4999999999999996, 1.15, 1.25, 1.35, 1.65, 1.75, 1.85, 10.075, 144.5, 145.5, 1234567.891, 36.2, 36.123456789, 33.5138074999, 36.27652850001, 0.07995, 285.585, 0.565,
  1e15 + 0.5, 4503599627370496.5, 9007199254740993.0, 5.5e15, 9.99e15, 0.000001065485, 3.165e-5, 15.0, 14.999999999999998, 25.0, 35.0, 149.99999999999997, 150.0, 1555.0, 0.004,
];
foreach ($rounds as $x) {
  foreach ([0, 1, 2, 3, 4, 5, 7, 8, 12, 15, 16, 22, -1, -2, -3, -15, -22] as $places) {
    $golden->add('round', [$x, $places], round($x, $places));
  }
}
for ($i = 0; $i < 400; $i++) {
  $places = mt_rand(0, 8);
  // A decimal with one digit more than the precision, ending in 5: the hard case.
  $x = (float) ((mt_rand(0, 9999999) * 10 + 5) / (10 ** ($places + 1)));
  if (mt_rand(0, 3) === 0) {
    $x = -$x;
  }
  $golden->add('round', [$x, $places], round($x, $places));
}

// ***** number_format *****

$numbers = [0.0, -0.0, 0.5, 1.5, -0.4, -0.5, 0.285, 1234.5, 1234.567, -1234.567, 1234567.891, 999.999, 999.5, 0.999, 1e15, 1e25, 123456789012345678.0, 36.2, 12.0, 1000.0, 999999.5, 0.045, -0.045, 1.005, 5e-324];
foreach ($numbers as $x) {
  foreach ([[0, '.', ','], [1, '.', ','], [2, '.', ','], [1, '.', ''], [2, ',', '.'], [3, '.', ' '], [0, '', ''], [2, '٫', '٬'], [7, '.', ',']] as [$decimals, $point, $separator]) {
    $golden->add('number_format', [$x, $decimals, $point, $separator], number_format($x, $decimals, $point, $separator));
  }
}

// ***** an integer float of 15 digits: zend_dtoa keeps the zeros of an exact tie that rounds down *****

$ties = [
  567679899262005.0, 100000000000005.0, 120000000000005.0, -100000000000005.0, 100000000000003.0, 100000000000095.0, 100000000000015.0, 999999999999995.0, 999999999999985.0,
  100000000000025.0, 1000000000000.25, 1000000000000050.0, 123456789012305.0, 100000000000045.0, 500000000000005.0, 100000000000007.0, 100000000000050.0, 99999999999995.0,
  100000000000205.0, 123456789000005.0, 123456789000015.0, 199999999999995.0, 100000000000000.5,
];
for ($i = 0; $i < 60; $i++) {
  $ties[] = (float) (mt_rand(10000000000000, 99999999999999) * 10 + 5);
  $ties[] = (float) (mt_rand(1000000000000, 9999999999999) * 100 + 5);
  $ties[] = (float) (mt_rand(100000000, 999999999) * 1000000 + 5);
}
foreach ($ties as $x) {
  $golden->add('float_str', [$x], (string) $x);
  $golden->add('json_float', [$x], json_encode($x, JSON_THROW_ON_ERROR));
}
foreach ([1e14, 1e15, 1e16, 1e17, -0.0, 9007199254740992.0, 9.0e15, 8999999999999999.0] as $x) {
  $golden->add('json_float', [$x], json_encode($x, JSON_THROW_ON_ERROR));
}

// ***** number_format of a value that is not finite: the float argument is the string "INF", "-INF" or "NAN" *****

foreach (['INF' => INF, '-INF' => -INF, 'NAN' => NAN] as $name => $x) {
  foreach ([[0, '.', ','], [2, '.', ','], [2, ',', '.']] as [$decimals, $point, $separator]) {
    $golden->add('number_format', [$name, $decimals, $point, $separator], number_format($x, $decimals, $point, $separator));
  }
}

// ***** filter_var with FILTER_VALIDATE_BOOLEAN and FILTER_VALIDATE_INT. null is the failure *****

$filtered = [
  '', ' ', '1', '0', 'true', 'false', 'TRUE', 'False', 'on', 'off', 'ON', 'Off', 'yes', 'no', 'YES', 'No', ' Yes ', "\ttrue\n", "true\r", "\x0Btrue", "\x0Ctrue", "true\0", "\u{A0}true", 'y', 'n',
  't', 'f', '2', '-1', '01', '1.0', 'truee', 'tr ue', 'null', 'oui', '+5', '-5', ' 5 ', '05', '-0', '+0', '00', '0x1A', '0b11', '0o17', '1e3', '5.0', '5.', '12abc', 'abc', '9223372036854775807',
  '9223372036854775808', '-9223372036854775808', '-9223372036854775809', '99999999999999999999', "5\n", "\n5", "\x0B5", "\x0C5", "5\0", '٥', '- 5', '--5', '+-5', '1 000', '1,000', '1_000', '42',
  '-42', '+', '-', '2026',
];
foreach ($filtered as $s) {
  $golden->add('filter_bool', [$s], filter_var($s, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE));
  $int = filter_var($s, FILTER_VALIDATE_INT);
  $golden->add('filter_int', [$s], $int === false ? null : $int);
}

$golden->write();
