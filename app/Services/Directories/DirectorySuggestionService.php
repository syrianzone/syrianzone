<?php

namespace App\Services\Directories;

use App\Exceptions\ActionNotAllowed;
use App\Models\AbroadResource;
use App\Models\CodexProject;
use App\Models\DirectorySuggestion;
use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\JobListing;
use App\Models\OfficialEntity;
use App\Models\PhonebookEntry;
use App\Models\SyrianSite;
use App\Models\User;
use App\Services\Civic\JusticeData;
use App\Services\Martyrs\MartyrService;
use App\Services\Universities\UniversityDirectory;
use App\Support\Auth\Actor;
use App\Support\JsonMap;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Shared public submission and editorial review workflow for directory
 * suggestions (`add` and `edit`) across `govtcvs`, `syofficial`, `govapps`,
 * `phonebook`, `abroad`, `sites`, `jobs`, `codex`, `martyrs` and `justice`.
 */
final class DirectorySuggestionService
{
    public function __construct(
        private readonly DirectorySuggestionPolicy $policy,
        private readonly MartyrService $martyrs,
        private readonly JusticeData $justice,
        private readonly UniversityDirectory $universities,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function submit(User $user, string $module, array $data): DirectorySuggestion
    {
        if (! in_array($module, DirectorySuggestion::MODULES, true)) {
            throw new NotFoundHttpException('القسم المطلوب غير موجود.');
        }

        if ($user->is_banned) {
            throw new HttpException(403, 'حسابك محظور من إرسال الاقتراحات.');
        }

        $kind = (string) ($data['kind'] ?? 'add');
        $rawTargetId = isset($data['target_id']) ? trim((string) $data['target_id']) : '';
        $targetId = $rawTargetId !== '' ? $rawTargetId : null;
        $targetLabel = null;

        if ($kind === 'edit' && $targetId !== null) {
            $resolved = $this->resolveTarget($module, $targetId);
            if ($resolved === null) {
                throw ValidationException::withMessages([
                    'target_id' => ['العنصر المحدد غير موجود في هذا القسم.'],
                ]);
            }
            $targetId = $resolved['id'];
            $targetLabel = $resolved['label'];
        } else {
            $targetId = null;
        }

        $payload = $this->sanitizePayload($module, is_array($data['payload'] ?? null) ? $data['payload'] : []);
        $title = trim((string) ($data['title'] ?? ''));
        if ($title === '' && $targetLabel !== null) {
            $title = mb_substr($targetLabel, 0, 200);
        }

        return DirectorySuggestion::create([
            'module' => $module,
            'kind' => $kind,
            'target_id' => $targetId,
            'target_label' => $targetLabel,
            'title' => $title,
            'payload' => $payload !== [] ? $payload : null,
            'details' => trim((string) $data['details']),
            'source_url' => isset($data['source_url']) && trim((string) $data['source_url']) !== ''
                ? trim((string) $data['source_url'])
                : null,
            'user_id' => $user->id,
            'status' => 'pending',
        ]);
    }

    /**
     * A module's review queue (newest 200, pending first) with its counts by
     * status.
     *
     * @return array{suggestions: list<array{id: int, module: string, kind: string, target_id: string|null, target_label: string|null, target_edit_url: string|null, title: string, payload: array<string, string|bool>, details: string, source_url: string|null, status: string, submitter_name: string, reviewer_name: string|null, reviewed_at: string|null, resolution_note: string|null, created_at: string|null}>, counts: array{pending: int, accepted: int, dismissed: int, total: int}}
     */
    public function listForAdmin(string $module, string $status = 'pending'): array
    {
        $countsRaw = DirectorySuggestion::forModule($module)
            ->selectRaw('status, count(*) as aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        $counts = [
            'pending' => (int) ($countsRaw['pending'] ?? 0),
            'accepted' => (int) ($countsRaw['accepted'] ?? 0),
            'dismissed' => (int) ($countsRaw['dismissed'] ?? 0),
            'total' => (int) $countsRaw->sum(),
        ];

        $query = DirectorySuggestion::forModule($module)
            ->with(['user:id,name,email', 'reviewer:id,name'])
            ->when(
                in_array($status, DirectorySuggestion::STATUSES, true),
                fn ($q) => $q->where('status', $status),
            )
            ->orderByRaw("case when status = 'pending' then 0 else 1 end")
            ->orderByDesc('created_at')
            ->limit(200);

        return [
            'suggestions' => $query->get()->map(fn (DirectorySuggestion $s) => $this->present($s))->values()->all(),
            'counts' => $counts,
        ];
    }

    public function pendingCount(string $module): int
    {
        return DirectorySuggestion::forModule($module)->pending()->count();
    }

    /**
     * The entries the module's pending corrections are about.
     *
     * @return list<string>
     */
    public function pendingTargets(string $module): array
    {
        return array_values(DirectorySuggestion::forModule($module)->pending()->whereNotNull('target_id')->distinct()->pluck('target_id')->all());
    }

    /**
     * Accept or dismiss a pending suggestion, as `$actor`, who needs the
     * module's edit capability.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function review(Actor $actor, string $module, int $id, string $decision, ?string $note = null): DirectorySuggestion
    {
        $this->policy->authorizeReview($actor, $module);

        if (! in_array($decision, ['accepted', 'dismissed'], true)) {
            throw new ConflictHttpException('حالة المراجعة غير صالحة.');
        }

        return DB::transaction(function () use ($actor, $module, $id, $decision, $note): DirectorySuggestion {
            $suggestion = DirectorySuggestion::forModule($module)
                ->whereKey($id)
                ->lockForUpdate()
                ->first();

            if (! $suggestion) {
                throw new NotFoundHttpException('الاقتراح المطلوب غير موجود.');
            }

            if ($suggestion->status !== 'pending') {
                throw new ConflictHttpException('تمت مراجعة هذا الاقتراح مسبقاً.');
            }

            $cleanNote = $note !== null && trim($note) !== '' ? trim($note) : null;

            $suggestion->update([
                'status' => $decision,
                'reviewed_by' => $actor->id(),
                'reviewed_at' => now(),
                'resolution_note' => $cleanNote,
            ]);

            // The memorial has no form of its own for adding a person: accepting publishes.
            if ($module === 'martyrs' && $suggestion->kind === 'add' && $decision === 'accepted') {
                $this->martyrs->publishSuggestion($suggestion);
            }

            return $suggestion->fresh(['user:id,name,email', 'reviewer:id,name']);
        });
    }

    /**
     * A suggestion as the review queues show it. `payload` holds the fields
     * the visitor proposed for the module (`role_title_ar`, `number`,
     * `is_whatsapp`, …), an empty object when there are none.
     *
     * @return array{id: int, module: string, kind: string, target_id: string|null, target_label: string|null, target_edit_url: string|null, title: string, payload: array<string, string|bool>, details: string, source_url: string|null, status: string, submitter_name: string, reviewer_name: string|null, reviewed_at: string|null, resolution_note: string|null, created_at: string|null}
     */
    public function present(DirectorySuggestion $suggestion): array
    {
        return [
            'id' => $suggestion->id,
            'module' => $suggestion->module,
            'kind' => $suggestion->kind,
            'target_id' => $suggestion->target_id,
            'target_label' => $suggestion->target_label,
            'target_edit_url' => $this->targetEditUrl($suggestion->module, $suggestion->target_id),
            'title' => $suggestion->title,
            'payload' => JsonMap::of($suggestion->payload ?? []),
            'details' => $suggestion->details,
            'source_url' => $suggestion->source_url,
            'status' => $suggestion->status,
            'submitter_name' => $suggestion->user?->name ?? 'مستخدم محذوف',
            'reviewer_name' => $suggestion->reviewer?->name,
            'reviewed_at' => $suggestion->reviewed_at?->toIso8601String(),
            'resolution_note' => $suggestion->resolution_note,
            'created_at' => $suggestion->created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolveTarget(string $module, string $targetId): ?array
    {
        return match ($module) {
            'govtcvs' => $this->resolveGovtOfficial($targetId),
            'syofficial' => $this->resolveSyOfficial($targetId),
            'govapps' => $this->resolveGovApp($targetId),
            'phonebook' => $this->resolvePhonebook($targetId),
            'abroad' => $this->resolveAbroad($targetId),
            'sites' => $this->resolveSite($targetId),
            'jobs' => $this->resolveJob($targetId),
            'codex' => $this->resolveCodex($targetId),
            'martyrs' => $this->resolveMartyr($targetId),
            'justice' => $this->justice->resolveTarget($targetId),
            'universities' => $this->universities->resolveSuggestionTarget($targetId),
            default => null,
        };
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolveGovtOfficial(string $targetId): ?array
    {
        $official = GovtOfficial::published()
            ->where(function ($q) use ($targetId) {
                $q->where('id', $targetId)->orWhere('slug', $targetId);
            })
            ->first(['id', 'display_name_ar', 'full_name_ar']);

        if (! $official) {
            return null;
        }

        return [
            'id' => (string) $official->id,
            'label' => $official->display_name_ar ?: $official->full_name_ar,
        ];
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolveSyOfficial(string $targetId): ?array
    {
        $entity = OfficialEntity::query()
            ->where('id', $targetId)
            ->where('is_active', true)
            ->first(['id', 'name_ar', 'name']);

        if (! $entity) {
            return null;
        }

        return [
            'id' => (string) $entity->id,
            'label' => $entity->name_ar ?: $entity->name,
        ];
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolveGovApp(string $targetId): ?array
    {
        $app = GovApp::query()
            ->where('id', $targetId)
            ->where('is_active', true)
            ->first(['id', 'name_ar', 'name']);

        if (! $app) {
            return null;
        }

        return [
            'id' => (string) $app->id,
            'label' => $app->name_ar ?: $app->name,
        ];
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolvePhonebook(string $targetId): ?array
    {
        $entry = PhonebookEntry::query()
            ->where('id', $targetId)
            ->where('is_active', true)
            ->first(['id', 'name_ar', 'name_en']);

        if (! $entry) {
            return null;
        }

        return [
            'id' => (string) $entry->id,
            'label' => $entry->name_ar ?: ($entry->name_en ?: $entry->id),
        ];
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolveAbroad(string $targetId): ?array
    {
        $resource = AbroadResource::active()
            ->where(function ($q) use ($targetId) {
                $q->where('slug', $targetId);
                if (ctype_digit($targetId)) {
                    $q->orWhere('id', (int) $targetId);
                }
            })
            ->first(['id', 'slug', 'name_ar', 'name_original']);

        if (! $resource) {
            return null;
        }

        return [
            'id' => (string) $resource->slug,
            'label' => $resource->name_ar ?: ($resource->name_original ?: $resource->slug),
        ];
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolveSite(string $targetId): ?array
    {
        $site = SyrianSite::active()
            ->where(function ($q) use ($targetId) {
                $q->where('slug', $targetId);
                if (ctype_digit($targetId)) {
                    $q->orWhere('id', (int) $targetId);
                }
            })
            ->first(['id', 'slug', 'name']);

        if (! $site) {
            return null;
        }

        return [
            'id' => (string) $site->slug,
            'label' => $site->name ?: $site->slug,
        ];
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolveJob(string $targetId): ?array
    {
        $job = JobListing::active()->where('slug', $targetId)->first(['slug', 'title', 'organization']);

        return $job === null ? null : [
            'id' => $job->slug,
            // target_label holds 255 characters; a job's two names can be longer.
            'label' => mb_substr($job->title.'، '.$job->organization, 0, 255),
        ];
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolveCodex(string $targetId): ?array
    {
        $projects = CodexProject::published()->select(['id', 'slug', 'name_ar', 'name']);
        $project = (clone $projects)->where('slug', $targetId)->first();
        if ($project === null && ctype_digit($targetId)) {
            $project = $projects->find((int) $targetId);
        }

        if (! $project) {
            return null;
        }

        return [
            'id' => 'project:'.$project->id,
            'label' => $project->name_ar ?: ($project->name ?: $project->slug),
        ];
    }

    /**
     * @return array{id: string, label: string}|null
     */
    private function resolveMartyr(string $targetId): ?array
    {
        $name = $this->martyrs->nameOf($targetId);

        return $name === null ? null : ['id' => $targetId, 'label' => $name];
    }

    private function targetEditUrl(string $module, ?string $targetId): ?string
    {
        if (! $targetId) {
            return null;
        }

        return match ($module) {
            'govtcvs' => "/admin/govtcvs/officials/{$targetId}",
            'syofficial' => '/admin/syofficial?edit='.rawurlencode($targetId),
            'govapps' => '/admin/govapps?edit='.rawurlencode($targetId),
            'phonebook' => '/admin/phonebook?edit='.rawurlencode($targetId),
            'abroad' => '/admin/abroad?edit='.rawurlencode($targetId),
            'sites' => '/admin/sites?edit='.rawurlencode($targetId),
            'jobs' => '/admin/jobs?edit='.rawurlencode($targetId),
            'codex' => str_starts_with($targetId, 'project:') ? '/admin/codex?edit_id='.rawurlencode(substr($targetId, 8)) : null,
            // The curated records change in resources/data/martyrs.json, not in the admin.
            'martyrs' => str_starts_with($targetId, 'added-') ? '/admin/martyrs?edit='.rawurlencode($targetId) : null,
            // The curated records change in resources/data/justice.json, not in the admin.
            'justice' => null,
            'universities' => '/universities/'.rawurlencode($targetId),
            default => null,
        };
    }

    /**
     * Keep only known, non-empty module-specific payload keys.
     *
     * @param  array<string, mixed>  $raw
     * @return array<string, mixed>
     */
    private function sanitizePayload(string $module, array $raw): array
    {
        $allowedKeys = match ($module) {
            'govtcvs' => ['role_title_ar', 'institution_name_ar', 'decree_ref'],
            'syofficial' => ['category_id', 'name_en', 'account_url'],
            'govapps' => ['official_url', 'android_url', 'apple_url'],
            'phonebook' => ['category_id', 'number', 'is_whatsapp'],
            'abroad' => ['country', 'url', 'publisher'],
            'sites' => ['url', 'category'],
            'jobs' => ['organization', 'url', 'place', 'deadline'],
            'codex' => ['github_url', 'homepage_url', 'category', 'primary_language', 'license'],
            'martyrs' => ['role', 'governorate', 'died_on', 'bio'],
            'justice' => ['section', 'role', 'verdict_status', 'court', 'verdict_date'],
            'universities' => ['url', 'governorate', 'category'],
            default => [],
        };

        $clean = [];
        foreach ($allowedKeys as $key) {
            if (! array_key_exists($key, $raw)) {
                continue;
            }
            $value = $raw[$key];
            if ($key === 'is_whatsapp') {
                if (is_bool($value)) {
                    $clean[$key] = $value;
                }

                continue;
            }
            if (is_string($value)) {
                $trimmed = trim($value);
                if ($trimmed !== '') {
                    $clean[$key] = $trimmed;
                }
            }
        }

        return $clean;
    }
}
