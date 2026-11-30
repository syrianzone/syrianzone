<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * A third-party upstream a public widget proxies (weather, prayer times, the
 * feed) failed or answered something unusable. The service throws it; the
 * controller answers `502` with its own Arabic message, and nothing is cached.
 */
final class UpstreamUnavailable extends RuntimeException {}
