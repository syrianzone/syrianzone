<?php

namespace App\Support\Images;

/**
 * Uploaded bytes that cannot become a stored image: not one of the accepted
 * formats, not decodable, or too large to decode within the memory limit.
 */
final class UnprocessableImage extends \RuntimeException {}
