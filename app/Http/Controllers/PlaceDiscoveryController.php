<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Places\GuideLeaderboard;
use App\Services\Places\PlaceDirectory;
use App\Services\Places\PlacePresenter;
use App\Services\Places\PlaceRules;
use Illuminate\Http\Request;

// Public discovery reads (guides leaderboard, photo grid), kept out of
// PlaceController so the owner flows and discovery flows evolve independently.
class PlaceDiscoveryController extends Controller
{
  public function guides(Request $request, GuideLeaderboard $leaderboard, PlaceRules $rules)
  {
    $validated = $request->validate($rules->guideSort());
    $sort = $validated['sort'] ?? 'points';

    return Envelope::make($leaderboard->top($sort), meta: ['sort' => $sort])
      ->header('Cache-Control', 'public, max-age=60');
  }

  public function photos(Request $request, PlacePresenter $presenter, PlaceRules $rules, PlaceDirectory $directory)
  {
    $validated = $request->validate($rules->photoGridFilters());

    $page = $directory->photoGrid(! empty($validated['user_id']) ? (int) $validated['user_id'] : null);

    $page->through(fn ($photo) => $presenter->photoWallItem($photo));

    return Envelope::paginated($page)->header('Cache-Control', 'public, max-age=60');
  }
}
