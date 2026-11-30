<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Hotels\HotelDirectory;
use App\Services\Hotels\HotelRules;
use Illuminate\Http\Request;

class HotelController extends Controller
{
  public function mapData(HotelDirectory $directory)
  {
    return response()->json($directory->mapGeoJson())->header('Cache-Control', 'public, max-age=60');
  }

  public function index(Request $request, HotelDirectory $directory)
  {
    $validated = $request->validate(HotelRules::filters());

    return Envelope::paginated($directory->search($validated));
  }

  public function show(int $id, HotelDirectory $directory)
  {
    return Envelope::make($directory->detail($directory->findOrFail($id)));
  }
}
