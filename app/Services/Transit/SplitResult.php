<?php

namespace App\Services\Transit;

use App\Models\Route;

/**
 * Outcome of TransitRouteComposer::split().
 */
final class SplitResult
{
    public function __construct(
        public readonly Route $routeA,
        public readonly Route $routeB,
        public readonly string $originalRouteId,
    ) {}

    /** The first half the split wrote. */
    public function first(): Route
    {
        return $this->routeA;
    }

    /** The second half the split wrote. */
    public function second(): Route
    {
        return $this->routeB;
    }
}
