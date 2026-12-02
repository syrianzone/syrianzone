<?php

// Golden values for rust/src/support/php/hash.rs and url.rs, and for the query string parser of
// rust/src/support/validation/strict_query.rs: hashes, URL encoding, http_build_query and parse_str of PHP 8.4.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/hash_url.php
// It writes rust/tests/fixtures/golden/hash_url.json.

require __DIR__.'/lib.php';

$golden = new Golden('hash_url');

// ***** hashes *****

$texts = ['', 'x', 'abc', 'دمشق', 'The quick brown fox jumps over the lazy dog', "line\nbreak\0nul", str_repeat('a', 1000), 'base64:c2VjcmV0LWtleQ=='];
foreach ($texts as $s) {
  $golden->add('md5_hex', [$s], md5($s));
  $golden->add('sha1_hex', [$s], sha1($s));
  $golden->add('sha256_hex', [$s], hash('sha256', $s));
  $golden->add('crc32', [$s], crc32($s));
  $golden->add('crc32b_hex', [$s], hash('crc32b', $s));
  $golden->add('base64_encode', [$s], base64_encode($s));
  foreach (['', 'k', 'base64:c2VjcmV0LWtleQ==', str_repeat('long key ', 30)] as $key) {
    // Rust takes the key first: hmac_sha256_hex(key, message). PHP: hash_hmac('sha256', $message, $key).
    $golden->add('hmac_sha256_hex', [$key, $s], hash_hmac('sha256', $s, $key));
  }
}
foreach ([['abc', 'abc'], ['abc', 'abd'], ['abc', 'ab'], ['', ''], ['a', ''], ['دمشق', 'دمشق'], ['ABC', 'abc']] as [$known, $user]) {
  $golden->add('hash_equals', [$known, $user], hash_equals($known, $user));
}

// ***** rawurlencode (RFC 3986) and urlencode (form encoding) *****

$all = '';
for ($byte = 1; $byte < 0x80; $byte++) {
  $all .= chr($byte);
}
foreach (['', 'abc', 'a b', 'a+b', 'a/b?c=d&e=f#g', '~-._', '*!\'()', 'دمشق', 'حلب Aleppo', '100%', "nl\n", $all, 'é ß 😀', 'key[0]', 'a=b&c', '@:;,$'] as $s) {
  $golden->add('rawurlencode', [$s], rawurlencode($s));
  $golden->add('urlencode', [$s], urlencode($s));
}

// ***** http_build_query: PHP_QUERY_RFC1738 (the default) and PHP_QUERY_RFC3986 (Arr::query, the paginator) *****

$queries = [
  [], ['q' => 'سامر'], ['a' => 1, 'b' => 'two words', 'c' => 'x&y=z'], ['place' => 216, 'q' => 'دمشق', 'sort' => 'newest'], ['n' => null, 'kept' => 'x'], ['t' => true, 'f' => false],
  ['float' => 1.5, 'whole' => 2.0, 'tiny' => 1.0E-7, 'big' => 1.0E+25, 'third' => 1 / 3], ['list' => ['a', 'b', 'c']], ['map' => ['x' => 1, 'y' => ['z' => 2]]],
  ['tags' => ['syria', 'دمشق'], 'filter' => ['status' => 'open', 'ids' => [3, 5]]], ['empty' => '', 'zero' => 0, 'zeros' => '0'], ['empty_list' => [], 'x' => 1],
  ['key with space' => 'v', 'key[0]' => 'v', 'k~-._*' => '~-._*'], ['a', 'b'], [5 => 'five', 'x' => 'y'], ['nested_null' => ['a' => null, 'b' => 1]], ['page' => 2, 'q' => 'a b+c'],
];
foreach ($queries as $query) {
  $golden->add('http_build_query', [(object) $query, 'rfc1738'], http_build_query($query));
  $golden->add('http_build_query', [(object) $query, 'rfc3986'], http_build_query($query, '', '&', PHP_QUERY_RFC3986));
}

// ***** parse_str: how PHP reads a query string into $_GET *****

$strings = [
  '', 'a=1', 'a=1&b=2', 'a=1&a=2', 'a', 'a=', '=1', '&&a=1&&', 'a=1&', 'a[]=1&a[]=2', 'a[b]=c', 'a[b][c]=d', 'a[b][]=1&a[b][]=2', 'a[]=1&a[b]=2', 'a[b]=1&a[]=2', 'a=1&a[]=2',
  'a[]=1&a=2', 'a[0]=x&a[1]=y', 'a[1]=x&a[0]=y', 'a[1]=x', 'a[5]=x&a[]=y', 'a[-5]=x&a[]=y', 'a[x]=1&a[]=2&a[]=3', 'a[08]=x&a[8]=y', 'a[]=', 'a[][b]=1&a[][b]=2', 'a[][]=1',
  'q[]=x', 'q[a]=x', 'q=plain&q[]=x', 'tags[]=a&tags[]=b&tags[]=long', 'a.b=1', 'a b=1', 'a%20b=1', 'a+b=1', ' a=1', 'a[b.c]=1', 'a[b c]=1', 'a.b[c.d]=1', 'a[=1', 'a[b=1', 'a]=1',
  'a[b]c=1', 'a[b]c[d]=1', 'a[b][=1', 'a[[b]]=1', 'a[]]=1', 'a[ ]=1', 'a[ b]=1', '[a]=1', '[]=1', 'a%5B%5D=1&a%5B%5D=2', 'a%5Bb%5D=c', 'q=%D8%AF%D9%85%D8%B4%D9%82', 'q=a+b%2Bc',
  'q=a%26b&r=1', 'q=1;r=2', 'a=1=2', 'a==', 'A=1&a=2', 'page=2&per_page=10&sort=votes', 'q=x&page=3', 'a[b][c][d][e]=1', 'a[0][name]=x&a[0][id]=1&a[1][name]=y', 'x=%', 'x=%zz', 'x=%41%zz',
  'a[1]=x&a[]=y&a[]=z', 'a[a]=1&a[a]=2', 'a[]=1&a[0]=2', 'a[2]=x&a[1]=y&a[]=z', 'a[1.5]=x', 'a[01]=x&a[1]=y', 'a[9223372036854775807]=x', 'a[-0]=x&a[0]=y', 'a[ 1]=x', 'empty[]',
  'a[', 'a[]', 'a[]b=1', '.a=1', 'a.=1', 'a..b=1', 'a[b=1&a_b=2',
];
foreach ($strings as $query) {
  parse_str($query, $parsed);
  $golden->add('parse_str', [$query], (object) $parsed);
}

$golden->write();
