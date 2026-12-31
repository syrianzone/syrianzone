<?php

namespace App\Services\Places;

use App\Exceptions\ActionNotAllowed;
use App\Models\Place;
use App\Models\PlaceEditSuggestion;
use App\Models\User;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Visitor-proposed structured edits to published Mishwar places, with 1-click
 * editorial approval that applies the proposed fields directly to the place.
 */
final class PlaceEditSuggestionService
{
    public const PER_PAGE = 20;

    /**
     * @param  array<string, mixed>  $data
     */
    public function submit(User $user, int $placeId, array $data): PlaceEditSuggestion
    {
        if ($user->is_banned) {
            throw new HttpException(403, 'حسابك محظور من إرسال التعديلات.');
        }

        $place = Place::query()->whereKey($placeId)->where('status', 'approved')->first();
        if (! $place) {
            throw new NotFoundHttpException('المكان المطلوب غير موجود.');
        }

        $proposedName = isset($data['name']) ? trim((string) $data['name']) : null;
        $proposedCategory = isset($data['category']) ? trim((string) $data['category']) : null;
        $proposedDescription = isset($data['description']) ? trim((string) $data['description']) : null;
        $proposedLat = array_key_exists('lat', $data) && $data['lat'] !== null && $data['lat'] !== ''
            ? round((float) $data['lat'], 7)
            : null;
        $proposedLng = array_key_exists('lng', $data) && $data['lng'] !== null && $data['lng'] !== ''
            ? round((float) $data['lng'], 7)
            : null;
        $note = isset($data['note']) && trim((string) $data['note']) !== '' ? trim((string) $data['note']) : null;

        // Keep only fields that actually differ from the published place.
        $nameDiff = $proposedName !== null && $proposedName !== '' && $proposedName !== $place->name ? $proposedName : null;
        $categoryDiff = $proposedCategory !== null && $proposedCategory !== '' && $proposedCategory !== $place->category ? $proposedCategory : null;
        $descriptionDiff = $proposedDescription !== null && $proposedDescription !== '' && $proposedDescription !== $place->description ? $proposedDescription : null;
        $coordsDiffer = $proposedLat !== null && $proposedLng !== null
            && (abs($proposedLat - (float) $place->lat) > 0.00001 || abs($proposedLng - (float) $place->lng) > 0.00001);

        if ($nameDiff === null && $categoryDiff === null && $descriptionDiff === null && ! $coordsDiffer) {
            throw ValidationException::withMessages([
                'name' => ['يرجى تعديل حقل واحد على الأقل قبل إرسال الاقتراح.'],
            ]);
        }

        return PlaceEditSuggestion::create([
            'place_id' => $place->id,
            'user_id' => $user->id,
            'name' => $nameDiff,
            'category' => $categoryDiff,
            'description' => $descriptionDiff,
            'lat' => $coordsDiffer ? $proposedLat : null,
            'lng' => $coordsDiffer ? $proposedLng : null,
            'note' => $note,
            'status' => 'pending',
        ]);
    }

    /**
     * @return LengthAwarePaginator<int, PlaceEditSuggestion>
     */
    public function queue(string $status): LengthAwarePaginator
    {
        $query = PlaceEditSuggestion::query()
            ->whereHas('place')
            ->with(['user:id,name', 'reviewer:id,name', 'place'])
            ->latest();

        if ($status !== 'all' && in_array($status, PlaceEditSuggestion::STATUSES, true)) {
            $query->where('status', $status);
        }

        return $query->paginate(self::PER_PAGE);
    }

    /**
     * One page of the agents' edit-suggestion queue, newest first.
     *
     * @return LengthAwarePaginator<int, PlaceEditSuggestion>
     */
    public function page(string $status, int $perPage, int $page): LengthAwarePaginator
    {
        $query = PlaceEditSuggestion::query()
            ->whereHas('place')
            ->with(['user:id,name', 'reviewer:id,name', 'place'])
            ->latest();

        if ($status !== 'all' && in_array($status, PlaceEditSuggestion::STATUSES, true)) {
            $query->where('status', $status);
        }

        return $query->paginate($perPage, ['*'], 'page', $page);
    }

    /**
     * Approve a pending suggestion and apply its proposed fields directly to the place.
     *
     * @throws ActionNotAllowed<403>
     */
    public function approve(Actor $actor, int $id, ?string $note = null): PlaceEditSuggestion
    {
        if (! $actor->can(PermissionCatalogue::PLACES_EDIT)) {
            throw ActionNotAllowed::missing(PermissionCatalogue::PLACES_EDIT);
        }

        $approved = DB::transaction(function () use ($actor, $id, $note): PlaceEditSuggestion {
            $suggestion = PlaceEditSuggestion::query()
                ->with('place')
                ->whereKey($id)
                ->lockForUpdate()
                ->first();

            if (! $suggestion || ! $suggestion->place) {
                throw new NotFoundHttpException('اقتراح التعديل المطلوب غير موجود.');
            }

            if ($suggestion->status !== 'pending') {
                throw new ConflictHttpException('تمت مراجعة هذا الاقتراح مسبقاً.');
            }

            $updates = [];
            if ($suggestion->name !== null) {
                $updates['name'] = $suggestion->name;
            }
            if ($suggestion->category !== null) {
                $updates['category'] = $suggestion->category;
            }
            if ($suggestion->description !== null) {
                $updates['description'] = $suggestion->description;
            }
            if ($suggestion->lat !== null && $suggestion->lng !== null) {
                $updates['lat'] = $suggestion->lat;
                $updates['lng'] = $suggestion->lng;
            }

            if ($updates !== []) {
                $suggestion->place->update($updates);
            }

            $cleanNote = $note !== null && trim($note) !== '' ? trim($note) : null;

            $suggestion->update([
                'status' => 'approved',
                'reviewed_by' => $actor->id(),
                'reviewed_at' => now(),
                'resolution_note' => $cleanNote,
            ]);

            return $suggestion->fresh(['user:id,name', 'reviewer:id,name', 'place']) ?? $suggestion;
        });

        PlaceModerationService::forgetMapCache();

        return $approved;
    }

    /**
     * Reject a pending suggestion without modifying the place.
     *
     * @throws ActionNotAllowed<403>
     */
    public function reject(Actor $actor, int $id, ?string $note = null): PlaceEditSuggestion
    {
        if (! $actor->can(PermissionCatalogue::PLACES_REVIEW)) {
            throw ActionNotAllowed::missing(PermissionCatalogue::PLACES_REVIEW);
        }

        return DB::transaction(function () use ($actor, $id, $note): PlaceEditSuggestion {
            $suggestion = PlaceEditSuggestion::query()
                ->whereKey($id)
                ->lockForUpdate()
                ->first();

            if (! $suggestion) {
                throw new NotFoundHttpException('اقتراح التعديل المطلوب غير موجود.');
            }

            if ($suggestion->status !== 'pending') {
                throw new ConflictHttpException('تمت مراجعة هذا الاقتراح مسبقاً.');
            }

            $cleanNote = $note !== null && trim($note) !== '' ? trim($note) : null;

            $suggestion->update([
                'status' => 'rejected',
                'reviewed_by' => $actor->id(),
                'reviewed_at' => now(),
                'resolution_note' => $cleanNote,
            ]);

            return $suggestion->fresh(['user:id,name', 'reviewer:id,name', 'place']) ?? $suggestion;
        });
    }
}
