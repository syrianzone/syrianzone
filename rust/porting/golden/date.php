<?php

// Golden values for rust/src/support/php/date.rs: what Carbon::parse() reads, and what format() prints.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/date.php
// It writes rust/tests/fixtures/golden/date.json.

require __DIR__.'/lib.php';

use Illuminate\Support\Carbon;

golden_boot_app();
if (date_default_timezone_get() !== 'UTC') {
  throw new RuntimeException('The golden values need the application timezone UTC.');
}

$golden = new Golden('date');

/** The instant, and the wall clock with its offset, of a parsed date. */
function parsed(string $text, ?string $zone): array
{
  $date = $zone === null ? Carbon::parse($text) : Carbon::parse($text, $zone);

  return ['timestamp' => $date->getTimestamp(), 'micro' => (int) $date->format('u'), 'local' => $date->format('Y-m-d\TH:i:sP')];
}

// ***** Carbon::parse($text) and Carbon::parse($text, $zone) for the shapes the app reads *****

$texts = [
  // the date of a `date` column, of a JSON data file, of a validated filter
  '2026-12-01', '2025-06-15', '2024-02-29', '2026-01-01', '1999-12-31', '2026-03-27', '2026-10-30',
  // a DATETIME of MySQL, with and without a fraction
  '2026-12-01 10:20:30', '2026-12-01 00:00:00', '2026-12-01 23:59:59', '2026-12-01 10:20:30.123456', '2026-12-01 10:20:30.5', '2026-12-01 10:20',
  // what Laravel Rust stores on SQLite, and RFC 3339 with an offset
  '2026-12-01T12:00:00+00:00', '2026-12-01T10:20:30Z', '2026-12-01T10:20:30z', '2026-12-01T10:20:30+03:00', '2026-12-01T10:20:30-05:00', '2026-12-01T10:20:30+0300',
  '2026-12-01T10:20:30+03', '2026-12-01T10:20:30.000000Z', '2026-12-01T10:20:30.123456Z', '2026-12-01T10:20:30.123Z', '2026-12-01T10:20:30.987654+02:00',
  '2026-12-01 10:20:30+00:00', '2026-12-01 10:20:30 +03:00', '2026-12-01T10:20:30', '2026-12-01T10:20', '2026-12-01T10:20Z', '2026-07-20T12:00:00Z', '2026-12-01T10:20:30+05:30',
  '2026-12-01T10:20:30-00:00', '2026-12-01 10:20:30 UTC', '2026-12-01 10:20:30 GMT', '2026-12-01T10:20:30.000000000Z',
  // RFC 2822, the pubDate of a feed
  'Mon, 20 Jul 2026 16:07:29 +0000', 'Mon, 20 Jul 2026 15:58:42 +0300', 'Tue, 01 Dec 2026 10:20:30 GMT', 'Tue, 01 Dec 2026 10:20:30 -0500', '01 Dec 2026 10:20:30 +0000',
  'Tue, 1 Dec 2026 10:20:30 +0000', 'Tue, 01 Dec 2026 10:20 +0000', 'Wed, 02 Dec 2026 00:00:00 +0200', 'Thu, 31 Dec 2026 23:59:59 Z', 'Fri, 02 Jan 2026 08:00:00 EST',
];
foreach ($texts as $text) {
  $golden->add('parse_date', [$text], parsed($text, null));
  $golden->add('parse_date_in', [$text, 'Asia/Damascus'], parsed($text, 'Asia/Damascus'));
  $golden->add('parse_date_in', [$text, 'America/New_York'], parsed($text, 'America/New_York'));
}

// ***** format(): every format character, for instants in four kinds of zone *****

$formats = [
  // the formats of the app, in one string
  'Y-m-d|Y|n|j|d-m-Y|YmdHi|Ymd|Y-m|Y-m-d H:i:s|Y-m-d\TH:i:sP|o-W|Y-m-d\TH:i:s.u\Z',
  // every other character
  'c|r|U', 'd D j l N S w z', 'W F m M n t L o y', 'a A B g G h H i s u v', 'e I O P p T Z', 'l jS \o\f F Y h:i:s A', '\\Y\\m\\d \\\\ H\h x X Q q !',
];
$instants = [
  '2026-12-01T10:20:30.123456Z', '2026-01-01T00:00:00Z', '2026-12-31T23:59:59.999999Z', '2024-02-29T12:00:00Z', '2026-07-04T05:06:07.000005Z', '2027-01-03T00:30:00Z',
  '2021-01-03T21:59:59Z', '2026-03-29T01:30:00Z', '2026-11-01T06:30:00Z', '1999-12-31T12:00:00.5Z', '2026-12-02T22:00:00Z', '2026-12-03T00:00:00Z', '2026-12-11T13:00:00Z',
  '2026-12-12T12:00:00Z', '2026-12-13T12:00:00Z', '2026-12-21T12:00:00Z', '2026-12-22T12:00:00Z', '2026-12-23T12:00:00Z', '2010-01-03T12:00:00Z',
];
foreach ($instants as $instant) {
  foreach (['UTC', 'Asia/Damascus', 'America/New_York', '+05:30'] as $zone) {
    $date = Carbon::parse($instant)->setTimezone($zone);
    foreach ($formats as $format) {
      $golden->add('date_format', [$instant, $zone, $format], $date->format($format));
    }
    $golden->add('to_iso8601_string', [$instant, $zone], $date->toIso8601String());
    $golden->add('to_date_string', [$instant, $zone], $date->toDateString());
    $golden->add('to_date_time_string', [$instant, $zone], $date->toDateTimeString());
    $golden->add('to_atom_string', [$instant, $zone], $date->toAtomString());
    $golden->add('to_json', [$instant, $zone], $date->toJSON());
    $golden->add('timestamp', [$instant, $zone], $date->getTimestamp());
  }
}

$golden->write();
