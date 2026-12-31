<?php

namespace App\Services\Atlas\Import;

use RuntimeException;

/** An atlas input file failed a check; nothing was written. */
class AtlasImportException extends RuntimeException {}
