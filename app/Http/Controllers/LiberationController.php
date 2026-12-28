<?php

namespace App\Http\Controllers;

use Inertia\Inertia;
use Inertia\Response;

/** /liberation: the story of the battle that freed Syria, on a relief of the country. */
class LiberationController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Liberation/Index');
    }
}
