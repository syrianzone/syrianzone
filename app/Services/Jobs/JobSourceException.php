<?php

namespace App\Services\Jobs;

use RuntimeException;

/** A source could not be read in full, so nothing may be concluded from it. */
final class JobSourceException extends RuntimeException {}
