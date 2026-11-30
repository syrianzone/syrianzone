<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Civic\CivicDirectory;
use Inertia\Inertia;
use Inertia\Response;

class CivicAdminPagesController extends Controller
{
    public function __construct(
        private readonly CivicDirectory $civic,
    ) {}

    public function crossings(): Response
    {
        return Inertia::render('Admin/Crossings/Index', [
            'crossings' => $this->civic->adminCrossings(),
        ]);
    }

    public function sites(): Response
    {
        return Inertia::render('Admin/Sites/Index', [
            'sites' => $this->civic->adminSites(),
        ]);
    }

    public function house(): Response
    {
        return Inertia::render('Admin/House/Index', [
            'members' => $this->civic->adminHouseMembers(),
        ]);
    }
}
