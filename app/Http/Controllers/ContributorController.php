<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Contributors\ContributorDirectory;
use Illuminate\Http\JsonResponse;

class ContributorController extends Controller
{
    public function __construct(private readonly ContributorDirectory $contributors) {}

    /** The contributors, most contributions first, 20 to a page. */
    public function index(): JsonResponse
    {
        return Envelope::paginated($this->contributors->paginate());
    }

    /** One contributor with their contributions. */
    public function show(string $contributor): JsonResponse
    {
        return Envelope::make($this->contributors->findWithContributionsOrFail($contributor));
    }
}
