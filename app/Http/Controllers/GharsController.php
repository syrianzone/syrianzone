<?php

namespace App\Http\Controllers;

use App\Services\Ghars\GharsData;
use Inertia\Inertia;
use Inertia\Response;

/** The Ghars guide & home-planting advisor: `/ghars`, `/ghars/advisor`, `/ghars/{slug}` (docs/modules/ghars.md). */
class GharsController extends Controller
{
    public function __construct(
        private readonly GharsData $data,
    ) {}

    public function index(): Response
    {
        return Inertia::render('Ghars/Index', $this->data->forHub());
    }

    public function advisor(): Response
    {
        return Inertia::render('Ghars/Advisor', $this->data->forAdvisor());
    }

    public function campaigns(): Response
    {
        return Inertia::render('Ghars/Campaigns', $this->data->forCampaigns());
    }

    public function vegetation(): Response
    {
        return Inertia::render('Ghars/Vegetation', $this->data->forVegetation());
    }

    public function show(string $slug): Response
    {
        $payload = $this->data->forPlant($slug);
        abort_if($payload === null, 404);

        return Inertia::render('Ghars/Show', $payload);
    }
}
