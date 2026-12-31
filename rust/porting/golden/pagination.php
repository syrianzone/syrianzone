<?php

// Golden values for rust/src/support/pagination.rs: the array that Laravel 13 makes of paginate() and
// simplePaginate(), built the way the app's services do: a real query on an in-memory SQLite table, under a request
// with a path and a query string. The locale is the app's own (ar), so the labels come from lang/ar/pagination.php.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/pagination.php
// It writes rust/tests/fixtures/golden/pagination.json. A record is
// {fn, args: [{rows, per_page, url, mode}], out: the paginator's toArray()}. `url` is the request, with its query.

require __DIR__.'/lib.php';

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

$app = golden_boot_app(['APP_URL' => 'http://localhost']);
if ($app->getLocale() !== 'ar') {
  throw new RuntimeException('The golden values need the application locale ar.');
}

Schema::create('golden_people', function (Blueprint $table) {
  $table->id();
  $table->string('name');
});

$golden = new Golden('pagination');

/** Make the table hold exactly `$rows` rows, with ids from 1. */
function people(int $rows): void
{
  DB::table('golden_people')->delete();
  DB::statement("DELETE FROM sqlite_sequence WHERE name = 'golden_people'");
  for ($i = 1; $i <= $rows; $i++) {
    DB::table('golden_people')->insert(['name' => 'شخص '.$i]);
  }
}

$scenarios = [
  // rows, per page, request URL, mode
  [0, 15, 'http://localhost/admin/users', 'plain'],
  [1, 15, 'http://localhost/admin/users', 'plain'],
  [5, 2, 'http://localhost/admin/users', 'plain'],
  [5, 2, 'http://localhost/admin/users?page=2', 'plain'],
  [5, 2, 'http://localhost/admin/users?page=3', 'plain'],
  [5, 2, 'http://localhost/admin/users?page=9', 'plain'],
  [5, 2, 'http://localhost/admin/users?page=0', 'plain'],
  [5, 2, 'http://localhost/admin/users?page=-1', 'plain'],
  [5, 2, 'http://localhost/admin/users?page=abc', 'plain'],
  [5, 2, 'http://localhost/admin/users?page=2.5', 'plain'],
  [5, 2, 'http://localhost/admin/users?page=%202', 'plain'],
  [5, 5, 'http://localhost/admin/users', 'plain'],
  [5, 10, 'http://localhost/admin/users?page=1', 'plain'],
  [41, 15, 'http://localhost/admin/users?q=%D8%AF%D9%85%D8%B4%D9%82&role=all&status=active', 'query'],
  [41, 15, 'http://localhost/admin/users?q=%D8%AF%D9%85%D8%B4%D9%82&role=all&status=active&page=2', 'query'],
  [41, 15, 'http://localhost/admin/users?page=3&q=a+b&role=superadmin', 'query'],
  [41, 15, 'http://localhost/admin/users?q=a%20b%2Bc&sort=name~desc&x=1', 'query'],
  [41, 15, 'http://localhost/admin/users?q=x&page=2', 'plain'],
  [41, 15, 'http://localhost/admin/users?q=x&page=2', 'appends'],
  [41, 15, 'http://localhost/api/v1/admin/users?page=2', 'query'],
  [41, 15, 'http://localhost', 'plain'],
  // the sliding window of links
  [130, 10, 'http://localhost/admin/users', 'plain'],
  [140, 10, 'http://localhost/admin/users', 'plain'],
  [250, 10, 'http://localhost/admin/users', 'plain'],
  [250, 10, 'http://localhost/admin/users?page=7', 'plain'],
  [250, 10, 'http://localhost/admin/users?page=8', 'plain'],
  [250, 10, 'http://localhost/admin/users?page=12', 'plain'],
  [250, 10, 'http://localhost/admin/users?page=18', 'plain'],
  [250, 10, 'http://localhost/admin/users?page=19', 'plain'],
  [250, 10, 'http://localhost/admin/users?page=25', 'plain'],
  [250, 10, 'http://localhost/admin/users?page=26', 'plain'],
];

$rows = -1;
foreach ($scenarios as [$count, $perPage, $url, $mode]) {
  if ($count !== $rows) {
    people($count);
    $rows = $count;
  }
  // The paginator reads the path, the page and the query string from the bound request.
  $app->instance('request', Request::create($url));

  foreach (['paginate', 'simple_paginate'] as $kind) {
    $query = DB::table('golden_people')->orderBy('id');
    $page = $kind === 'paginate' ? $query->paginate($perPage) : $query->simplePaginate($perPage);
    $page = match ($mode) {
      'query' => $page->withQueryString(),
      'appends' => $page->appends(['sort' => 'votes', 'view' => 'grid']),
      default => $page,
    };
    $golden->add($kind, [['rows' => $count, 'per_page' => $perPage, 'url' => $url, 'mode' => $mode]], json_decode(json_encode($page, JSON_THROW_ON_ERROR), false));
  }
}

$golden->write();
