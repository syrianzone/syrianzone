<?php

// Shared by the golden scripts. A script collects {fn, args, out} records from real PHP 8.4 and Laravel 13 calls and
// writes them to rust/tests/fixtures/golden/<name>.json. The Rust tests read that file with include_str!.
//
// JSON_PRESERVE_ZERO_FRACTION keeps a float argument a float in the file (1.0 stays 1.0), so the Rust test reads
// the same type that PHP had.

require __DIR__.'/../../../vendor/autoload.php';

final class Golden
{
  /** @var list<array<string, mixed>> */
  private array $cases = [];

  public function __construct(private readonly string $name) {}

  /** Record one call. A result that is not valid UTF-8 cannot be JSON: it is stored as hex in `out_hex`. */
  public function add(string $fn, array $args, mixed $out): void
  {
    if (is_string($out) && ! mb_check_encoding($out, 'UTF-8')) {
      $this->cases[] = ['fn' => $fn, 'args' => $args, 'out' => null, 'out_hex' => bin2hex($out)];

      return;
    }

    // JSON has no infinity and no NaN: such a float is the string "INF", "-INF" or "NAN".
    if (is_float($out) && ! is_finite($out)) {
      $out = is_nan($out) ? 'NAN' : ($out > 0 ? 'INF' : '-INF');
    }

    $this->cases[] = ['fn' => $fn, 'args' => $args, 'out' => $out];
  }

  /** Record `$callable(...$args)` for every argument list. */
  public function each(string $fn, callable $callable, array $argLists): void
  {
    foreach ($argLists as $args) {
      $this->add($fn, $args, $callable(...$args));
    }
  }

  public function write(): void
  {
    $path = __DIR__.'/../../tests/fixtures/golden/'.$this->name.'.json';
    // One record on each line: a rerun then shows as a small diff.
    $flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR;
    $json = "[\n".implode(",\n", array_map(fn (array $case): string => json_encode($case, $flags), $this->cases))."\n]";
    file_put_contents($path, $json."\n");
    fwrite(STDERR, sprintf("%s: %d cases, %d bytes\n", $this->name, count($this->cases), strlen($json)));
  }
}

/**
 * Boot the Laravel application, for helpers that need the container (Str, Carbon, config) or a database.
 * The database is SQLite in memory, as in the Pest suite. `$env` holds extra variables, set before the boot.
 */
function golden_boot_app(array $env = []): Illuminate\Foundation\Application
{
  $defaults = ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => ':memory:', 'CACHE_STORE' => 'array', 'SESSION_DRIVER' => 'array'];
  foreach ($env + $defaults as $name => $value) {
    putenv($name.'='.$value);
    $_ENV[$name] = $_SERVER[$name] = $value;
  }

  $app = require __DIR__.'/../../../bootstrap/app.php';
  $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

  return $app;
}
