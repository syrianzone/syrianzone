<?php

namespace App\Http\Controllers;

use App\Services\Games\OfficialsQuizPool;
use Inertia\Inertia;
use Inertia\Response;

/**
 * «وجوه الدولة» (/games/officials): a face quiz on the current ministers,
 * governors and presidential advisors. The pool ships with the page and every
 * score stays in the browser, so there is no API and nothing to guard.
 */
class OfficialsGameController extends Controller
{
    public function __construct(private readonly OfficialsQuizPool $pool) {}

    public function show(): Response
    {
        return Inertia::render('Games/Officials/Index', $this->pool->build());
    }
}
