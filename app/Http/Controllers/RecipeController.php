<?php

namespace App\Http\Controllers;

use App\Exceptions\UpstreamUnavailable;
use App\Http\Responses\Envelope;
use App\Services\Recipes\RecipeOfTheDay;

class RecipeController extends Controller
{
  public function ofTheDay(RecipeOfTheDay $recipes)
  {
    try {
      $recipe = $recipes->forDay(now()->format('Y-m-d'));
    } catch (UpstreamUnavailable) {
      return response()->json(['message' => 'تعذر تحميل وصفة اليوم'], 502);
    }

    return Envelope::make($recipe)->header('Cache-Control', 'public, max-age=1800');
  }
}
