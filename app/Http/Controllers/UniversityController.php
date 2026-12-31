<?php

namespace App\Http\Controllers;

use App\Services\Universities\UniversityDirectory;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Syrian Universities interactive map & directory (`/universities` and
 * `/universities/{slug}`), adapted with permission from EduSyria.
 */
class UniversityController extends Controller
{
    public function __construct(
        private readonly UniversityDirectory $directory,
    ) {}

    public function index(): Response
    {
        return Inertia::render('Universities/Index', $this->directory->forHub());
    }

    public function show(string $slug): Response|RedirectResponse
    {
        $payload = $this->directory->forUniversity($slug);
        if ($payload !== null) {
            return Inertia::render('Universities/Show', $payload);
        }

        $redirect = $this->directory->resolveCampusRedirect($slug);
        if ($redirect !== null) {
            return redirect()->to('/universities/'.$redirect['university_slug'].'?campus='.$redirect['campus_slug'], 301);
        }

        abort(404);
    }
}
