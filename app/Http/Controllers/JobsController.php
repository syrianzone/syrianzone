<?php

namespace App\Http\Controllers;

use App\Services\Jobs\JobClock;
use App\Services\Jobs\JobDirectory;
use App\Services\Jobs\JobSources;
use Inertia\Inertia;
use Inertia\Response;

/** /jobs: open jobs from the official pages of Syrian institutions. */
class JobsController extends Controller
{
    public function index(JobDirectory $directory): Response
    {
        return Inertia::render('Jobs/Index', [
            'jobs' => $directory->jobs(),
            'portals' => JobSources::portals(),
            // Days left are counted from the server's day, so the first paint
            // and the browser agree.
            'today' => JobClock::today(),
            'checkedAt' => $directory->checkedAt(),
        ]);
    }
}
