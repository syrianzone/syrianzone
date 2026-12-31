<?php

// Writes the two PHP data arrays of the compass seed as JSON files next to them, with the keys in the same order:
//   database/seeders/data/compass_figures.php   to  compass_figures.json
//   database/seeders/data/compass_personas.php  to  compass_personas.json
// The Rust migrations read the JSON files. A float with no fraction prints as an integer (1.0 is 1), the same text
// that the PHP migrations store with json_encode().
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/gen_compass_data.php

$directory = __DIR__.'/../../../database/seeders/data/';

foreach (['compass_figures', 'compass_personas'] as $name) {
  $rows = require $directory.$name.'.php';
  $json = json_encode($rows, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR);
  file_put_contents($directory.$name.'.json', $json."\n");
  fwrite(STDERR, sprintf("%s.json: %d rows, %d bytes\n", $name, count($rows), strlen($json)));
}
