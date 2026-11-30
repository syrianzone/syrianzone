<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\PlacePhoto;
use App\Services\Places\GuideLeaderboard;
use App\Services\Places\PlacePresenter;
use Illuminate\Http\Request;

// Public discovery reads (guides leaderboard, photo grid), kept out of
// PlaceController so the owner flows and discovery flows evolve independently.
class PlaceDiscoveryController extends Controller
{
  public function guides(Request $request, GuideLeaderboard $leaderboard)
  {
    $validated = $request->validate(['sort' => 'sometimes|in:'.implode(',', GuideLeaderboard::SORTS)]);
    $sort = $validated['sort'] ?? 'points';

    return Envelope::make($leaderboard->top($sort), meta: ['sort' => $sort])
      ->header('Cache-Control', 'public, max-age=60');
  }

  public function photos(Request $request, PlacePresenter $presenter)
  {
    $validated = $request->validate(['user_id' => 'sometimes|integer|min:1']);

    $page = PlacePhoto::join('places', 'places.id', '=', 'place_photos.place_id')
      ->where('places.status', 'approved')
      ->when(!empty($validated['user_id']), fn ($q) => $q->where('places.user_id', $validated['user_id']))
      // place_photos.* keeps updated_at on the model so thumb_url/display_url stay versioned
      ->select(
        'place_photos.*',
        'places.name as place_name',
        'places.category as place_category',
        'places.lat as place_lat',
        'places.lng as place_lng'
      )
      ->orderByDesc('place_photos.id')
      ->paginate(24);

    $page->through(fn ($photo) => $presenter->photoWallItem($photo));

    return Envelope::paginated($page)->header('Cache-Control', 'public, max-age=60');
  }
}
