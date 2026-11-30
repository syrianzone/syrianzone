<?php

namespace App\Http\Controllers;

use App\Services\Contributors\ContributorDirectory;

class ContributorController extends Controller
{
    public function __construct(private readonly ContributorDirectory $contributors) {}

    public function index()
    {
        return $this->contributors->paginate();
    }

    public function show($id)
    {
        return $this->contributors->findWithContributionsOrFail($id);
    }
}
