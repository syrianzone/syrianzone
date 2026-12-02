<?php

// Golden values for rust/src/support/eloquent.rs: the JSON that Eloquent prints for each cast of the app, read from
// a real model on an in-memory SQLite database, and the key that HasUuids gives a new model.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/eloquent.php
// It writes rust/tests/fixtures/golden/eloquent.json.

require __DIR__.'/lib.php';

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Schema;

golden_boot_app();

Schema::create('golden_casts', function (Blueprint $table) {
  $table->id();
  $table->date('plain_date')->nullable();
  $table->date('ymd_date')->nullable();
  $table->dateTime('starts_at')->nullable();
  $table->dateTime('frozen_at')->nullable();
  $table->timestamp('reviewed_at')->nullable();
  $table->decimal('price', 18, 2)->nullable();
  $table->decimal('lat', 10, 7)->nullable();
  $table->float('score')->nullable();
  $table->boolean('is_active')->default(false);
  $table->json('meta')->nullable();
  $table->text('labels')->nullable();
  $table->integer('votes')->default(0);
  $table->timestamps();
});
Schema::create('golden_uuids', function (Blueprint $table) {
  $table->uuid('id')->primary();
  $table->string('name');
});

final class GoldenCast extends Model
{
  protected $table = 'golden_casts';

  protected $guarded = [];

  protected function casts(): array
  {
    return [
      'plain_date' => 'date',
      'ymd_date' => 'date:Y-m-d',
      'starts_at' => 'datetime',
      'frozen_at' => 'immutable_datetime',
      'reviewed_at' => 'datetime',
      'price' => 'decimal:2',
      'lat' => 'float',
      'score' => 'float',
      'is_active' => 'boolean',
      'meta' => 'array',
      'labels' => 'array',
      'votes' => 'integer',
    ];
  }
}

final class GoldenUuid extends Model
{
  use HasUuids;

  public $timestamps = false;

  protected $table = 'golden_uuids';

  protected $guarded = [];
}

$golden = new Golden('eloquent');

$rows = [
  'full' => [
    'now' => '2026-12-01 10:20:30',
    'attributes' => [
      'plain_date' => '2026-01-31', 'ymd_date' => '2026-01-31', 'starts_at' => '2026-02-01 09:30:00', 'frozen_at' => '2026-02-01 09:30:00',
      'reviewed_at' => '2026-11-10 09:00:00', 'price' => '12.5', 'lat' => '36.2000000', 'score' => 36.0, 'is_active' => true,
      'meta' => ['source' => 'press', 'pinned' => false], 'labels' => ['urgent', 'north'], 'votes' => 7,
    ],
  ],
  'fractions' => [
    'now' => '2026-12-01 23:59:59',
    'attributes' => [
      'plain_date' => '2024-02-29', 'ymd_date' => '1999-12-31', 'starts_at' => '2026-12-31 23:59:59', 'frozen_at' => '2026-01-01 00:00:00',
      'reviewed_at' => '2026-01-01 00:00:00', 'price' => '1499.905', 'lat' => '33.5138070', 'score' => 0.1 + 0.2, 'is_active' => false,
      'meta' => [], 'labels' => [], 'votes' => 0,
    ],
  ],
  'nulls' => [
    'now' => '2026-06-15 00:00:00',
    'attributes' => [
      'plain_date' => null, 'ymd_date' => null, 'starts_at' => null, 'frozen_at' => null, 'reviewed_at' => null, 'price' => null, 'lat' => null, 'score' => null,
      'is_active' => false, 'meta' => null, 'labels' => null, 'votes' => 0,
    ],
  ],
  'whole numbers' => [
    'now' => '2026-12-01 10:20:30',
    'attributes' => [
      'plain_date' => '2026-12-01', 'ymd_date' => '2026-12-01', 'starts_at' => '2026-12-01 00:00:00', 'frozen_at' => '2026-12-01 12:00:00',
      'reviewed_at' => '2026-12-01 10:20:30', 'price' => '100', 'lat' => '36.0000000', 'score' => -3.0, 'is_active' => true,
      'meta' => ['n' => 1.0, 'list' => [1, 2.5]], 'labels' => ['دمشق'], 'votes' => -2,
    ],
  ],
  // PDO binds a float as its text, which has 14 significant digits: the row holds 33.513807123457.
  'long float' => [
    'now' => '2026-12-01 10:20:30',
    'attributes' => [
      'plain_date' => null, 'ymd_date' => null, 'starts_at' => null, 'frozen_at' => null, 'reviewed_at' => null, 'price' => null, 'lat' => null, 'score' => 33.51380712345678,
      'is_active' => false, 'meta' => null, 'labels' => null, 'votes' => 0,
    ],
  ],
];
foreach ($rows as $name => $row) {
  Carbon::setTestNow(Carbon::parse($row['now']));
  $model = GoldenCast::query()->create($row['attributes'])->fresh();
  $array = $model->toArray();
  unset($array['id']);
  // `input` is what the Rust test builds its struct from. `json` is response()->json($model), without the id.
  $golden->add('model', [$name, $row['now'], $row['attributes']], json_encode($array, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
  // Carbon::toJSON() of a timestamp, used by hand-built payloads.
  $golden->add('to_json', [$row['now']], $model->created_at->toJSON());
}
Carbon::setTestNow();

// The `decimal:N` cast: Eloquent rounds with brick/math, half away from zero.
foreach ([['12.5', 2], ['1499.905', 2], ['1499.904', 2], ['1499.895', 2], ['100', 2], ['0.005', 2], ['-0.005', 2], ['-0.004', 2], ['9.995', 2], ['99.5', 0], ['-2.5', 0],
  ['2.4', 0], ['0', 3], ['36.2000000', 7], ['1.23456789', 4], ['-1.5', 0], ['0.5', 0], ['999.999', 2], ['-999.995', 2], ['12', 0], ['0.045', 2], ['1e3', 2]] as [$value, $scale]) {
  $model = new GoldenCast;
  $model->mergeCasts(['price' => 'decimal:'.$scale]);
  $model->setRawAttributes(['price' => $value]);
  $golden->add('decimal_text', [$value, $scale], $model->price);
}

$uuid = GoldenUuid::query()->create(['name' => 'x'])->id;
$golden->add('uuid_key', [], ['length' => strlen($uuid), 'version' => $uuid[14], 'lowercase' => $uuid === strtolower($uuid), 'matches' => preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/', $uuid) === 1]);

// ***** a float that the query builder writes: PDO sends its text, so the column holds 14 significant digits *****

Schema::create('golden_floats', function (Blueprint $table) {
  $table->id();
  $table->float('x');
});
foreach ([0.1 + 0.2, 33.51380712345678, 1 / 3, 2 / 3, 36.0, -3.0, 0.5, 36.2021, 123456789.123456789, 1e15 + 0.5, 1.0E+25, 1.5e-7, 5.0e-324, 100000000000005.0, -0.0, 0.0, 36.276528123456789] as $x) {
  $id = Illuminate\Support\Facades\DB::table('golden_floats')->insertGetId(['x' => $x]);
  $golden->add('db_float', [$x], Illuminate\Support\Facades\DB::table('golden_floats')->where('id', $id)->value('x'));
}

// ***** JsonMap::of: the JSON text, because `{}` and `[]` are the point *****

foreach ([[], ['a'], ['a', 'b'], ['k' => 1], ['k' => []], ['k' => ['a', 'b']], [[]], [['x' => 1]], [0 => 'a', 2 => 'b'], ['x' => 'X', 'telegram' => 'https://t.me/x']] as $map) {
  $golden->add('json_map', [$map], json_encode(App\Support\JsonMap::of($map), JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
}

$golden->write();
