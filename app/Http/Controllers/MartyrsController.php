<?php

namespace App\Http\Controllers;

use App\Services\Martyrs\MartyrService;
use Inertia\Inertia;
use Inertia\Response;

/** /martyrs: the memorial of the Syrian revolution's martyrs. */
class MartyrsController extends Controller
{
    public function index(MartyrService $service): Response
    {
        return Inertia::render('Martyrs/Index', [
            'added' => $service->published(),
        ]);
    }
}
