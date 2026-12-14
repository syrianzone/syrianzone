<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Civic\CivicDirectory;
use App\Services\SyOfficial\SyOfficialDirectoryService;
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
        $projectedOfficialEntities = 0;
        $projectedGovApps = 0;
        foreach ($this->civic->activeSitePayloads() as $item) {
            $source = $item['source'] ?? null;
            if ($source === 'official_entity') {
                $projectedOfficialEntities++;
            } elseif ($source === 'gov_app') {
                $projectedGovApps++;
            }
        }

        return Inertia::render('Admin/Sites/Index', [
            'sites' => $this->civic->adminSites(),
            'officialEntities' => SyOfficialDirectoryService::organizationOptions(),
            'projectedStats' => [
                'official_entities' => $projectedOfficialEntities,
                'gov_apps' => $projectedGovApps,
            ],
        ]);
    }

    public function house(): Response
    {
        return Inertia::render('Admin/House/Index', [
            'members' => $this->civic->adminHouseMembers(),
        ]);
    }
}
