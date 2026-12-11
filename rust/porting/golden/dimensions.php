<?php

// Golden values for rust/src/support/validation/dimensions.rs: the size that getimagesize() reads from the header
// of an image, and the verdict of Laravel's `dimensions` rule. GD makes the images. They are small, so the rule
// runs with small bounds: the comparison is the same at 8 pixels and at 4800.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/dimensions.php
// It writes rust/tests/fixtures/golden/dimensions.json.

require __DIR__.'/lib.php';

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Validator;

golden_boot_app();
$golden = new Golden('dimensions');

/** The bytes of a GD image of one color in a format. */
function image_bytes(string $format, int $width, int $height): string
{
  $image = imagecreatetruecolor($width, $height);
  imagefill($image, 0, 0, imagecolorallocate($image, 20, 120, 90));
  ob_start();
  match ($format) {
    'png' => imagepng($image),
    'jpeg' => imagejpeg($image, null, 80),
    'progressive-jpeg' => (function () use ($image) {
      imageinterlace($image, true);
      imagejpeg($image, null, 80);
    })(),
    'gif' => imagegif($image),
    'webp' => imagewebp($image, null, 80),
    'webp-lossless' => imagewebp($image, null, IMG_WEBP_LOSSLESS),
    'bmp' => imagebmp($image),
  };

  return ob_get_clean();
}

/** Whether a file with these bytes passes `dimensions:<constraints>`. */
function passes(string $bytes, string $name, array $constraints): bool
{
  $path = tempnam('/tmp', 'golden');
  file_put_contents($path, $bytes);
  $rule = 'dimensions:'.implode(',', array_map(fn ($key, $value) => $key.'='.$value, array_keys($constraints), $constraints));
  $passes = Validator::make(['file' => new UploadedFile($path, $name, null, null, true)], ['file' => $rule])->passes();
  unlink($path);

  return $passes;
}

$sizes = [[1, 1], [7, 8], [8, 7], [8, 8], [9, 9], [16, 16], [17, 16], [16, 17], [12, 30], [30, 12], [300, 7], [257, 513]];
$bounds = [
  ['min_width' => 8, 'min_height' => 8, 'max_width' => 16, 'max_height' => 16],
  ['max_width' => 16, 'max_height' => 16],
  ['min_width' => 8, 'min_height' => 8],
  ['max_width' => 16],
  ['min_height' => 9],
];

// One record for each image: its size, and the verdict of the rule for each entry of `bounds`.
$golden->add('bounds', [], $bounds);
foreach (['png', 'jpeg', 'progressive-jpeg', 'gif', 'webp', 'webp-lossless', 'bmp'] as $format) {
  foreach ($sizes as [$width, $height]) {
    // An uncompressed BMP of the large sizes would make the golden file large.
    if ($format === 'bmp' && $width * $height > 1000) {
      continue;
    }
    $bytes = image_bytes($format, $width, $height);
    $size = getimagesizefromstring($bytes);
    $golden->add('image', [$format, base64_encode($bytes)], [
      'size' => $size === false ? null : [$size[0], $size[1]],
      'passes' => array_map(fn (array $constraints): bool => passes($bytes, 'image.'.$format, $constraints), $bounds),
    ]);
  }
}

// What is not an image, or not a whole header.
$png = image_bytes('png', 12, 12);
$jpeg = image_bytes('jpeg', 12, 12);
$broken = [
  'empty' => '',
  'text' => 'not an image',
  'png-signature-only' => substr($png, 0, 8),
  'png-cut-in-header' => substr($png, 0, 20),
  'png-header-only' => substr($png, 0, 33),
  'jpeg-start-only' => substr($jpeg, 0, 2),
  'jpeg-cut' => substr($jpeg, 0, 30),
  'gif-cut' => substr(image_bytes('gif', 12, 12), 0, 8),
  'riff-not-webp' => "RIFF\x24\0\0\0WAVEfmt ",
];
foreach ($broken as $name => $bytes) {
  $size = @getimagesizefromstring($bytes);
  $golden->add('image', [$name, base64_encode($bytes)], [
    'size' => $size === false ? null : [$size[0], $size[1]],
    'passes' => array_map(fn (array $constraints): bool => passes($bytes, 'file.png', $constraints), $bounds),
  ]);
}

// A JPEG cut inside its frame header: PHP reads a missing number as 0 and still answers with a size.
$frame = strpos($jpeg, "\xFF\xC0");
if ($frame === false) {
  throw new RuntimeException('The GD JPEG has no baseline frame header.');
}
for ($cut = 1; $cut <= 10; $cut++) {
  $bytes = substr($jpeg, 0, $frame + $cut);
  $size = @getimagesizefromstring($bytes);
  $golden->add('image', ['jpeg-cut-in-sof-'.$cut, base64_encode($bytes)], [
    'size' => $size === false ? null : [$size[0], $size[1]],
    'passes' => array_map(fn (array $constraints): bool => passes($bytes, 'file.jpg', $constraints), $bounds),
  ]);
}

$golden->write();
