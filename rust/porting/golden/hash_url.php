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

// ***** parse_url: false is null, and a part that the URL does not have is not in the map *****

$urls = [
  'https://syrian.zone/places/12-abc?x=1#top', 'https://سوريا.sy/مسار عام?x=1', 'HTTPS://Example.COM/A%20b', 'example.com/path', '//cdn.x.y/p.png', 'http://a.com\\@evil.com/x',
  'http://user:pass@host.com:8080/p?q#f', 'http://user@host', 'http://host:80', 'http://host:', 'http://host:abc', 'http://host:99999', 'http://host:65535/', 'http://host:65536/',
  'http://:80', 'http:///path', 'http://', 'http:', 'http:/path', 'mailto:a@b.c', 'tel:+963', 'a.com:80', 'a.com:80/path', 'a.com:', ':80', ':', '', '/', '/path?x=1', '?x=1', '#frag', 'path',
  'x://', 'x://h', 'http://[::1]:8080/p', 'http://[::1]/p', 'http://[::1', 'file:///etc/passwd', 'file:///c:/dir/f.txt', 'file://host/share', 'https://x.com/SyrianZone',
  'https://lh3.googleusercontent.com/a/ACg8=s96-c', 'https://pub-123.r2.dev/avatars/1/a.webp?v=2', '/storage/avatars/1/a.webp', 'storage/avatars/a.webp', 'http://a.com?x=1', 'http://a.com#f',
  'http://a.com/?', 'http://a.com/#', 'http://a.com/p?a=1?b=2#x#y', 'http://a.com/p#x?y', 'http://user:pa:ss@h/p', 'http://us@er@h/p', 'http://h/p@q', 'http://h?u=a@b', 'javascript:alert(1)',
  'data:image/png;base64,AAAA', 'http://a.com:80:90/', 'http://a b.com/', "http://a.com/\x01x", "ht\ttp://a", "http://a\x7Fb.com/\tp?q\n#f\r", '1http://a', 'h+t-t.p://a', 'http//a.com', 'http:a.com',
  'http:80', 'a:80', 'a:b', 'a:/b', 'a://b:c@d:1/e?f#g', '//a.com:8080', '//user@a.com/p', '///p', '//', 'http://a.com:0/', 'http://a.com:-1/', 'http://a.com:+80/', 'http://a.com: 80/',
  'http://a.com:080/', 'x:123456', 'x:12345', 'x:12345/p', 'x:123456/p', 'x:65536', 'x:65536/p', 'http://h:1234567/', 'https://www.google.com/maps/d/viewer?mid=1AbC&ll=33.5,36.3',
  'http://example.com:80abc/', 'http://[fe80::1%25eth0]:80/', 'HTTP://USER@HOST', 'http://host/path:80', '/a:80', '/a:b', 'a/b:80', 'a?b:80', 'www.example.com:8080/path?x=1', 'localhost:3000',
  'localhost', 'http://localhost:8000/healthcheck', 'http://a.com:80?x', 'http://a.com:80#f', '//a.com:80?x', 'a.com:80?x', 'a.com?x:80', '/p?u=http://b.c/d', 'http://@host/', 'http://:@host/',
  'http://user:@host/', 'http://:pass@host/', 'http://a.com/p?', 'http://a.com/p#', 'http://a.com/?#', 'file://', 'file:///', 'file:////x', 'FILE:///C:/x', 'file:///cc:/x', 'zlib:foo', 'x:/', 'x:?q',
  'x:#f', '1:2', '1:2/3', ':/x', '://x', 'https://ar.wikipedia.org/wiki/دمشق', 'https://example.com/a?next=/b#c', 'http://[::1]:', 'http://h:65535', 'http://h: 1', "http://h:1\n",
];
foreach ($urls as $url) {
  $parts = @parse_url($url);
  $golden->add('parse_url', [$url], $parts === false ? null : (object) $parts);
}

$golden->write();
