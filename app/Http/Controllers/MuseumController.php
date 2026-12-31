<?php

namespace App\Http\Controllers;

use Inertia\Inertia;
use Inertia\Response;

/** /museum: pieces of Syria's history on the walls of nine halls. */
class MuseumController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Museum/Index');
    }
}
