<?php

namespace App\Services\Places;

use App\Models\Place;
use App\Models\PlaceSave;

/**
 * A user's saves of published places, and each place's running count.
 */
class PlaceSaves
{
    /** Saves the place for the user (once), and returns it with its count. */
    public function save(Place $place, int $userId): Place
    {
        $save = PlaceSave::firstOrCreate(['place_id' => $place->id, 'user_id' => $userId]);
        if ($save->wasRecentlyCreated) {
            $place->increment('saves_count');
        }

        return $place;
    }

    /** Removes the user's save (if any), and returns the place with its count. */
    public function unsave(Place $place, int $userId): Place
    {
        $deleted = PlaceSave::where('place_id', $place->id)->where('user_id', $userId)->delete();
        if ($deleted) {
            $place->decrement('saves_count');
        }

        return $place;
    }
}
