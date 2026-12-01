<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Places\PlaceDirectory;
use App\Services\Places\PlaceRules;
use App\Services\Places\PlacePresenter;
use App\Services\Places\PlaceSaves;
use Illuminate\Http\Request;

class PlaceEngagementController extends Controller
{
  public function save(Request $request, int $id, PlaceDirectory $directory, PlaceSaves $saves)
  {
    $place = $directory->findApproved($id);
    if (!$place) {
      return response()->json(['message' => 'العنصر غير موجود.'], 404);
    }

    $place = $saves->save($place, $request->user()->id);

    $result = ['saved' => true, 'saves_count' => $place->saves_count];

    return Envelope::make($result);
  }

  public function unsave(Request $request, int $id, PlaceDirectory $directory, PlaceSaves $saves)
  {
    $place = $directory->findApproved($id);
    if (!$place) {
      return response()->json(['message' => 'العنصر غير موجود.'], 404);
    }

    $place = $saves->unsave($place, $request->user()->id);

    $result = ['saved' => false, 'saves_count' => $place->saves_count];

    return Envelope::make($result);
  }

  public function mySaves(Request $request, PlacePresenter $presenter, PlaceDirectory $directory, PlaceRules $rules)
  {
    $request->validate($rules->savesPage());

    $places = $directory->savedBy($request->user()->id)
      ->through(fn ($p) => $presenter->publicListItem($p));

    return Envelope::paginated($places);
  }
}
