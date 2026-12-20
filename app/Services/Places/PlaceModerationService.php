<?php

namespace App\Services\Places;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Places\PlaceActionException;
use App\Models\Place;
use App\Models\PlacePhoto;
use App\Services\Edge\CloudflareEdgePurge;
use App\Services\Governorates\GovernorateDataService;
use App\Services\PlaceImageService;
use App\Support\Auth\Actor;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * The places moderation domain, transport-free.
 *
 * The web dashboard and the agent MCP surface run the exact same validation,
 * state guards, locking and cache invalidation, instead of two copies drifting
 * apart.
 *
 * Rules that must not be relaxed:
 *  - Only `pending` places may be approved or rejected.
 *  - A place merged into another is closed: it can be deleted, but it is never
 *    approved and no owner change sends it back to review, or the duplicate
 *    would be published again behind a page that redirects to the survivor.
 *  - At most MAX_PHOTOS_PER_PLACE photos, at least one.
 *  - Both photo-count guards run under a row lock on the place, so concurrent
 *    writers cannot both read 9 and end at 11 (or both pass min-1 and leave 0).
 *  - Any change that can alter the map payload forgets the `places:map` cache.
 *
 * The owner endpoints and the moderation endpoints share the photo workflow but
 * not its after-effect: an owner's photo change sends the place back to review
 * (`reentersModeration: true`), while a moderator's does not. That difference is
 * a parameter of the one implementation, not a second copy of it.
 */
class PlaceModerationService
{
    public const MAX_PHOTOS_PER_PLACE = 10;

    public const MAP_CACHE_KEY = 'places:map';

    public function __construct(
        private readonly PlaceImageService $images,
        private readonly PlacePolicy $policy,
    ) {}

    /**
     * A user's new place, pending review, with its photos in order. The row
     * and the photo rows are one transaction; a failure also deletes the files
     * already written, which a rollback cannot.
     *
     * @param  array{name: string, category: string, description: string, lat: float|int|string, lng: float|int|string}  $attributes
     * @param  list<UploadedFile>  $photos
     */
    public function submit(int $userId, array $attributes, array $photos): Place
    {
        $stored = [];
        try {
            return DB::transaction(function () use ($userId, $attributes, $photos, &$stored) {
                $place = Place::create([
                    'user_id' => $userId,
                    'name' => $attributes['name'],
                    'category' => $attributes['category'],
                    'description' => $attributes['description'],
                    'lat' => $attributes['lat'],
                    'lng' => $attributes['lng'],
                    'status' => 'pending',
                ]);
                foreach ($photos as $sort => $file) {
                    $stored[] = $this->images->store($file, $place->id, $sort);
                }

                return $place;
            });
        } catch (\Throwable $e) {
            foreach ($stored as $photo) {
                $this->images->deleteFiles($photo);
            }
            throw $e;
        }
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PlaceActionException<400> notPending
     * @throws PlaceActionException<404> notFound
     * @throws PlaceActionException<409> merged
     */
    public function approve(Actor $actor, int $id, array $attributes = []): Place
    {
        $this->policy->authorize($actor, PlacePolicy::APPROVE);

        $place = $this->findOrFail($id);

        $this->assertNotMerged($place);
        $this->assertPending($place);

        $place->update($attributes + ['status' => 'approved', 'approved_at' => now()]);

        self::forgetMapCache();

        return $place;
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PlaceActionException<400> notPending
     * @throws PlaceActionException<404> notFound
     */
    public function reject(Actor $actor, int $id, ?string $reason = null): Place
    {
        $this->policy->authorize($actor, PlacePolicy::APPROVE);

        $place = $this->findOrFail($id);

        $this->assertPending($place);

        $place->update(['status' => 'rejected', 'rejection_reason' => $reason]);

        return $place;
    }

    /**
     * Take a published place off the public map and send it back to the review
     * queue (used when a report is upheld). It can then be rejected, edited or
     * re-approved through the normal pending flow.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PlaceActionException<400> notApproved
     * @throws PlaceActionException<404> notFound
     */
    public function unpublish(Actor $actor, int $id): Place
    {
        $this->policy->authorize($actor, PlacePolicy::APPROVE);

        $place = $this->findOrFail($id);

        if ($place->status !== 'approved') {
            throw PlaceActionException::notApproved($place->status);
        }

        $place->update(['status' => 'pending', 'approved_at' => null]);

        self::forgetMapCache();

        return $place;
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PlaceActionException<404> notFound
     */
    public function update(Actor $actor, int $id, array $attributes): Place
    {
        $this->policy->authorize($actor, PlacePolicy::EDIT);

        $place = $this->findOrFail($id);

        $place->update($attributes);

        // name/category/coords are embedded in the map payload
        self::forgetMapCache();

        return $place;
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PlaceActionException<404> notFound
     */
    public function delete(Actor $actor, int $id): void
    {
        $place = Place::with('photos')->find($id);

        if ($place === null) {
            throw PlaceActionException::notFound($id);
        }

        $this->policy->authorizeOwnerOr($actor, $place, PlacePolicy::DELETE);

        $photos = $place->photos->all();
        $place->delete();

        foreach ($photos as $photo) {
            $this->images->deleteFiles($photo);
        }

        self::forgetMapCache();
    }

    /**
     * Append a photo at the end of the place's ordering.
     *
     * `$reentersModeration` is what the owner surface has always done: a new
     * photo puts the place back in the review queue with any prior verdict
     * cleared. The dashboard and the agent tools do not, because a moderator
     * adding material is not a new submission.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PlaceActionException<404> notFound
     * @throws PlaceActionException<409> merged
     * @throws PlaceActionException<422> photoLimit
     */
    public function addPhoto(Actor $actor, int $placeId, UploadedFile $file, bool $reentersModeration = false): PlacePhoto
    {
        $place = $this->findOrFail($placeId);
        $this->policy->authorizeOwnerOr($actor, $place, PlacePolicy::EDIT);
        if ($reentersModeration) {
            $this->assertNotMerged($place);
        }

        // guard + store under a lock on the place row so two concurrent adds
        // cannot both read count 9 and end at 11
        $photo = DB::transaction(function () use ($place, $file, $reentersModeration) {
            Place::whereKey($place->id)->lockForUpdate()->first();

            if ($place->photos()->count() >= self::MAX_PHOTOS_PER_PLACE) {
                return null;
            }

            $photo = $this->images->store($file, $place->id, (int) $place->photos()->max('sort') + 1);

            if ($reentersModeration) {
                $this->markPending($place);
            }

            return $photo;
        });

        if ($photo === null) {
            throw PlaceActionException::photoLimit(self::MAX_PHOTOS_PER_PLACE);
        }

        // a first-position thumb can change the map thumb_url; forget unconditionally
        self::forgetMapCache();

        return $photo;
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function replacePhoto(Actor $actor, int $photoId, UploadedFile $file): PlacePhoto
    {
        $this->policy->authorize($actor, PlacePolicy::MODERATE_PHOTOS);
        $photo = PlacePhoto::findOrFail($photoId);

        $this->images->replace($photo, $file);

        self::forgetMapCache();

        return $photo;
    }

    /**
     * Rotate the photo's pixels. Approval status is deliberately kept.
     *
     * `$withRecoveryHint` carries the one wording difference between the two
     * surfaces that can hit a missing file: the dashboard/agent refusal says
     * what to do next, the owner endpoint has never included that sentence.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PlaceActionException<422> photoFileMissing
     */
    public function rotatePhoto(Actor $actor, int $photoId, bool $withRecoveryHint = true): PlacePhoto
    {
        $photo = PlacePhoto::with('place')->findOrFail($photoId);
        $this->policy->authorizeOwnerOr($actor, $photo->place, PlacePolicy::MODERATE_PHOTOS);

        try {
            $this->images->rotateClockwise($photo);
        } catch (\RuntimeException) {
            // the file is gone from disk (cdn may still show a ghost copy):
            // only a re-upload helps
            throw PlaceActionException::photoFileMissing($withRecoveryHint);
        }

        // the map cache embeds versioned thumb urls
        self::forgetMapCache();

        return $photo;
    }

    /**
     * @param  bool  $reentersModeration  See addPhoto(): the owner surface sends
     *                                    the place back to review, moderation does not.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PlaceActionException<409> merged
     * @throws PlaceActionException<422> lastPhoto
     */
    public function deletePhoto(Actor $actor, int $photoId, bool $reentersModeration = false): void
    {
        $photo = PlacePhoto::with('place')->findOrFail($photoId);
        $this->policy->authorizeOwnerOr($actor, $photo->place, PlacePolicy::MODERATE_PHOTOS);
        if ($reentersModeration) {
            $this->assertNotMerged($photo->place);
        }

        // same lock as addPhoto: two concurrent deletes on a 2-photo place must
        // not both pass the min-1 guard and leave the place with zero photos
        $deleted = DB::transaction(function () use ($photo, $reentersModeration) {
            $place = Place::whereKey($photo->place_id)->lockForUpdate()->first();

            if (PlacePhoto::where('place_id', $photo->place_id)->count() <= 1) {
                return false;
            }

            $photo->delete();

            if ($reentersModeration) {
                $this->markPending($place);
            }

            return true;
        });

        if (! $deleted) {
            throw PlaceActionException::lastPhoto();
        }

        // files go after the row commit so a rollback cannot orphan the photo row
        $this->images->deleteFiles($photo);

        self::forgetMapCache();
    }

    /**
     * @throws PlaceActionException<404> notFound
     */
    public function findOrFail(int $id): Place
    {
        $place = Place::find($id);

        if ($place === null) {
            throw PlaceActionException::notFound($id);
        }

        return $place;
    }

    private function assertNotMerged(Place $place): void
    {
        if ($place->merged_into_id !== null) {
            throw PlaceActionException::merged();
        }
    }

    private function assertPending(Place $place): void
    {
        if ($place->status !== 'pending') {
            throw PlaceActionException::notPending($place->status);
        }
    }

    /**
     * Edited content re-enters moderation: any prior rejection reason and
     * approval are cleared, and the (possibly approved) pin leaves the public map.
     *
     * The cache forget stays outside the caller's transaction (see the note on
     * PlaceReportController::resolve); a concurrent map read must not re-cache a
     * status change that has not committed yet.
     *
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PlaceActionException<409> merged
     */
    public function returnToModeration(Actor $actor, Place $place, array $attributes = []): void
    {
        $this->policy->authorizeOwnerOr($actor, $place, PlacePolicy::EDIT);
        $this->assertNotMerged($place);

        $this->markPending($place, $attributes);

        self::forgetMapCache();
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function markPending(Place $place, array $attributes = []): void
    {
        $place->update($attributes + ['status' => 'pending', 'rejection_reason' => null, 'approved_at' => null]);
    }

    /**
     * The one way to drop the cached map payload. Anything that changes a pin,
     * its photos or its moderation state calls this.
     */
    public static function forgetMapCache(): void
    {
        Cache::forget(self::MAP_CACHE_KEY);
        PlaceGovernorates::forget();
        Cache::forget(GovernorateDataService::PLACES_CACHE_KEY);
        CloudflareEdgePurge::purgePaths(['/mishwar', '/places', '/api/v1/places/map']);
    }
}
