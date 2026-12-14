<?php

namespace App\Services\Promises;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Promises\PromiseActionException;
use App\Models\GovtOfficial;
use App\Models\Promise;
use App\Models\PromiseSpeaker;
use App\Support\Auth\Actor;
use App\Support\Images\ImageSanitizer;
use App\Support\Images\UnprocessableImage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Intervention\Image\Encoders\WebpEncoder;

/**
 * The people promises are attributed to, as staff manage them. Transport-free,
 * so the dashboard and the agent tools share one set of rules.
 *
 * Rules that must not be relaxed:
 *  - Staff add a person either by linking someone the site already knows (a
 *    `ref` from SpeakerDirectory, which reuses the existing row) or by name.
 *    Staff additions are approved; only the public proposes pending people.
 *  - A person attributed any promise, including a deleted one, cannot be
 *    deleted: the promise would lose who made it.
 */
class PromiseSpeakerService
{
    public const PHOTO_EDGE = 800;

    public function __construct(
        private readonly SpeakerDirectory $directory,
        private readonly PromisePolicy $policy,
    ) {}

    /**
     * @throws PromiseActionException<404> notFound
     */
    public function find(string $id): PromiseSpeaker
    {
        return PromiseSpeaker::find($id) ?? throw PromiseActionException::notFound('الشخص');
    }

    /**
     * People by name: everyone but the rejected, or one status.
     *
     * @return Collection<int, PromiseSpeaker>
     */
    public function list(?string $status = null, ?int $limit = null, int $offset = 0): Collection
    {
        return $this->query($status)
            ->with(['institution', 'govtOfficial.officialEntity', 'govtOfficial.candidate', 'candidate', 'officialEntity', 'houseMember'])
            ->withCount('promises')
            ->orderBy('name')
            ->orderBy('id')
            ->when($limit, fn ($q) => $q->limit($limit)->offset($offset))
            ->get();
    }

    public function count(?string $status = null): int
    {
        return $this->query($status)->count();
    }

    /**
     * @param  array<string, mixed>  $data  validated input: a `ref`, or a name and details
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<422> badSpeakerRef
     */
    public function create(Actor $actor, array $data): PromiseSpeaker
    {
        $this->policy->authorize($actor, PromisePolicy::SPEAKERS);

        if (filled($data['ref'] ?? null)) {
            $speaker = $this->directory->resolve((string) $data['ref'], forStaff: true);
        } else {
            $attrs = $this->attributes($data, isUpdate: false) + ['status' => 'approved'];
            $newOfficialId = $attrs['govt_official_id'] ?? null;

            $speaker = DB::transaction(function () use ($attrs, $newOfficialId): PromiseSpeaker {
                if ($newOfficialId !== null) {
                    $this->clearDisplacedSpeakerLinks($newOfficialId, null);
                }

                $speaker = PromiseSpeaker::create($attrs);

                if ($newOfficialId !== null) {
                    $this->syncOfficialSpeakerLink($speaker);
                }

                return $speaker;
            });
        }

        return $speaker->fresh()->load(['institution', 'govtOfficial.officialEntity', 'govtOfficial.candidate', 'candidate', 'officialEntity', 'houseMember'])->loadCount('promises');
    }

    /**
     * @param  array<string, mixed>  $data  validated input
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function update(Actor $actor, PromiseSpeaker $speaker, array $data): PromiseSpeaker
    {
        $this->policy->authorize($actor, PromisePolicy::SPEAKERS);

        $attrs = $this->attributes($data, isUpdate: true);
        $syncOfficial = array_key_exists('govt_official_id', $attrs);

        DB::transaction(function () use ($speaker, $attrs, $syncOfficial): void {
            if ($syncOfficial && $attrs['govt_official_id'] !== null) {
                $this->clearDisplacedSpeakerLinks($attrs['govt_official_id'], $speaker->id);
            }

            $speaker->update($attrs);

            if ($syncOfficial) {
                $this->syncOfficialSpeakerLink($speaker);
            }
        });

        return $speaker->fresh()->load(['institution', 'govtOfficial.officialEntity', 'govtOfficial.candidate', 'candidate', 'officialEntity', 'houseMember'])->loadCount('promises');
    }

    /**
     * Sanitize raw image bytes to WebP and store as a speaker's photo on R2
     * (or local public disk fallback) under `promises/speakers/`.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws ValidationException when the bytes cannot be decoded
     */
    public function uploadPhotoBytes(Actor $actor, PromiseSpeaker $speaker, string $binary): PromiseSpeaker
    {
        $this->policy->authorize($actor, PromisePolicy::SPEAKERS);

        try {
            $webp = (string) ImageSanitizer::load($binary, self::PHOTO_EDGE)
                ->encode(new WebpEncoder(quality: 85));
        } catch (UnprocessableImage) {
            throw ValidationException::withMessages([
                'image' => ['تعذرت معالجة الصورة، جرّب صورة بأبعاد أصغر أو بصيغة JPG'],
            ]);
        }

        $filename = Str::uuid().'.webp';

        if (config('filesystems.media_disk', 'public') === 'r2' && ! empty(config('filesystems.disks.r2.bucket'))) {
            $path = "promises/speakers/{$filename}";
            $disk = Storage::disk('r2');
            if (! $disk->put($path, $webp, 'public')) {
                throw new \RuntimeException("Failed to write speaker photo to R2 at {$path}.");
            }
            $url = $disk->url($path);
        } else {
            $rel = "images/promises/speakers/{$filename}";
            if (! Storage::disk('public')->put($rel, $webp)) {
                throw new \RuntimeException("Failed to write speaker photo to public disk at {$rel}.");
            }
            $url = '/storage/'.$rel;
        }

        $speaker->update(['image_url' => $url]);

        return $speaker->fresh()->loadCount('promises');
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<422> speakerInUse
     */
    public function delete(Actor $actor, PromiseSpeaker $speaker): void
    {
        $this->policy->authorize($actor, PromisePolicy::SPEAKERS);

        $count = Promise::withTrashed()->where('speaker_id', $speaker->id)->count();
        if ($count > 0) {
            throw PromiseActionException::speakerInUse($count);
        }

        $speaker->delete();
    }

    /** @return Builder<PromiseSpeaker> */
    private function query(?string $status): Builder
    {
        return PromiseSpeaker::query()->when(
            $status,
            fn ($q) => $q->where('status', $status),
            fn ($q) => $q->where('status', '!=', 'rejected'),
        );
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function attributes(array $data, bool $isUpdate = false): array
    {
        $attrs = [
            'name' => $data['name'],
            'title' => $data['title'] ?? null,
            'institution_id' => $data['institution_id'] ?? null,
            'image_url' => $data['image_url'] ?? null,
            'x_handle' => isset($data['x_handle']) ? (ltrim(trim($data['x_handle']), '@') ?: null) : null,
        ];

        if (! $isUpdate || array_key_exists('govt_official_id', $data)) {
            $rawOfficialId = $data['govt_official_id'] ?? null;
            $attrs['govt_official_id'] = is_string($rawOfficialId) && trim($rawOfficialId) !== ''
                ? trim($rawOfficialId)
                : null;
        }

        return $attrs;
    }

    private function clearDisplacedSpeakerLinks(string $officialId, ?string $exceptSpeakerId): void
    {
        PromiseSpeaker::query()
            ->where('govt_official_id', $officialId)
            ->when($exceptSpeakerId !== null, fn ($q) => $q->whereKeyNot($exceptSpeakerId))
            ->update(['govt_official_id' => null]);

        $displacedSpeakerId = GovtOfficial::query()
            ->whereKey($officialId)
            ->value('promise_speaker_id');

        if ($displacedSpeakerId !== null && $displacedSpeakerId !== $exceptSpeakerId) {
            PromiseSpeaker::query()
                ->whereKey($displacedSpeakerId)
                ->update(['govt_official_id' => null]);
        }
    }

    private function syncOfficialSpeakerLink(PromiseSpeaker $speaker): void
    {
        GovtOfficial::query()
            ->where('promise_speaker_id', $speaker->id)
            ->when($speaker->govt_official_id !== null, fn ($q) => $q->whereKeyNot($speaker->govt_official_id))
            ->update(['promise_speaker_id' => null]);

        if ($speaker->govt_official_id === null) {
            return;
        }

        GovtOfficial::query()
            ->whereKey($speaker->govt_official_id)
            ->update(['promise_speaker_id' => $speaker->id]);
    }
}
