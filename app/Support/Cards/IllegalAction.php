<?php

namespace App\Support\Cards;

/**
 * A bid, a card or a choice the rules do not allow right now. The engines throw
 * it where the TypeScript rules throw an Error; the online service turns it
 * into a 422 refusal.
 */
final class IllegalAction extends \RuntimeException {}
