<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Models\Recipe;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Support\Auth\Actor;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

/**
 * Community issue/feedback reports on recipes and recipe lists, plus staff
 * triage, replies, and bulk moderation.
 */
final class RecipeReportService
{
    public function __construct(
        private readonly RecipePolicy $policy,
    ) {}

    /**
     * Submit a report on an existing recipe or recipe list.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404|422>
     */
    public function submit(Actor $actor, array $data): RecipeReport
    {
        $this->policy->authorizeContributor($actor);

        $userId = $actor->id();
        if ($userId === null) {
            throw ActionNotAllowed::missing(RecipePolicy::EDIT);
        }

        $targetType = (string) ($data['reportable_type'] ?? '');
        $targetId = (int) ($data['reportable_id'] ?? 0);

        if ($targetType === RecipeReport::TARGET_RECIPE) {
            $recipe = Recipe::query()->find($targetId);
            $canSee = $recipe !== null && (
                $recipe->status === Recipe::STATUS_APPROVED
                || (int) $recipe->user_id === (int) $userId
                || $actor->can(RecipePolicy::REVIEW)
            );
            if (! $canSee) {
                throw RecipeActionException::notFound('الوصفة المُبلّغ عنها غير موجودة.');
            }
        } elseif ($targetType === RecipeReport::TARGET_LIST) {
            $list = RecipeList::query()->find($targetId);
            $canSee = $list !== null && (
                ($list->is_public && $list->status === RecipeList::STATUS_APPROVED)
                || (int) $list->user_id === (int) $userId
                || $actor->can(RecipePolicy::REVIEW)
            );
            if (! $canSee) {
                throw RecipeActionException::notFound('القائمة المُبلّغ عنها غير موجودة.');
            }
        } else {
            throw RecipeActionException::invalidInput('نوع العنصر المُبلّغ عنه غير صالح.');
        }

        $report = RecipeReport::create([
            'user_id' => $userId,
            'reportable_type' => $targetType,
            'reportable_id' => $targetId,
            'type' => (string) $data['type'],
            'message' => trim((string) $data['message']),
            'status' => RecipeReport::STATUS_PENDING,
        ]);

        $relations = $targetType === RecipeReport::TARGET_RECIPE
            ? ['user', 'recipe']
            : ['user', 'recipeList'];

        return $report->load($relations);
    }

    /**
     * Paginated list of reports submitted by the authenticated actor.
     *
     * @return LengthAwarePaginator<int, RecipeReport>
     *
     * @throws ActionNotAllowed<403>
     */
    public function userReports(Actor $actor, int $perPage = 20): LengthAwarePaginator
    {
        $this->policy->authorizeContributor($actor);

        $perPage = max(1, min(100, $perPage));

        return RecipeReport::query()
            ->where('user_id', $actor->id())
            ->with(['user', 'recipe', 'recipeList'])
            ->latest()
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    /**
     * Admin moderation queue for recipe reports.
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, RecipeReport>
     *
     * @throws ActionNotAllowed<403>
     */
    public function adminList(Actor $actor, array $filters = []): LengthAwarePaginator
    {
        $this->policy->authorizeAny($actor, RecipePolicy::REVIEW, RecipePolicy::APPROVE, RecipePolicy::DELETE);

        $query = RecipeReport::query()->with(['user', 'recipe', 'recipeList']);

        $status = $filters['status'] ?? null;
        if (is_string($status) && $status !== '' && $status !== 'all') {
            $query->where('status', $status);
        }

        $type = $filters['type'] ?? null;
        if (is_string($type) && $type !== '' && $type !== 'all') {
            $query->where('type', $type);
        }

        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 20)));
        $page = max(1, (int) ($filters['page'] ?? 1));

        return $query
            ->latest()
            ->orderByDesc('id')
            ->paginate($perPage, ['*'], 'page', $page);
    }

    /**
     * Fetch a single report for staff moderation.
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404>
     */
    public function findForAdmin(Actor $actor, int $reportId): RecipeReport
    {
        if (! $actor->can(RecipePolicy::REVIEW) && ! $actor->can(RecipePolicy::APPROVE)) {
            $this->policy->authorize($actor, RecipePolicy::REVIEW);
        }

        $report = RecipeReport::query()->with(['user', 'recipe', 'recipeList'])->find($reportId);
        if ($report === null) {
            throw RecipeActionException::notFound('البلاغ المطلوب غير موجود.');
        }

        return $report;
    }

    /**
     * Update a report's status, internal admin note, or public reply.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     */
    public function adminUpdate(Actor $actor, RecipeReport $report, array $data): RecipeReport
    {
        $this->policy->authorize($actor, RecipePolicy::APPROVE);

        $updates = [
            'status' => (string) $data['status'],
        ];

        if (array_key_exists('admin_note', $data)) {
            $updates['admin_note'] = $this->nullableTrim($data['admin_note']);
        }

        if (array_key_exists('admin_reply', $data)) {
            $updates['admin_reply'] = $this->nullableTrim($data['admin_reply']);
        }

        $report->update($updates);

        $relations = $report->reportable_type === RecipeReport::TARGET_RECIPE
            ? ['user', 'recipe']
            : ['user', 'recipeList'];

        return $report->fresh($relations) ?? $report;
    }

    /**
     * Permanently delete a report.
     *
     * @throws ActionNotAllowed<403>
     */
    public function adminDelete(Actor $actor, RecipeReport $report): void
    {
        $this->policy->authorize($actor, RecipePolicy::DELETE);

        $report->delete();
    }

    /**
     * Permanently delete a report by id.
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404>
     */
    public function adminDeleteById(Actor $actor, int $reportId): void
    {
        $this->policy->authorize($actor, RecipePolicy::DELETE);

        $report = RecipeReport::query()->find($reportId);
        if ($report === null) {
            throw RecipeActionException::notFound('البلاغ المطلوب غير موجود.');
        }

        $this->adminDelete($actor, $report);
    }

    /**
     * Apply a bulk status update or deletion across report IDs.
     *
     * @param  array<int, int|string>  $ids
     * @return array{affected: int, action: string}
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<422>
     */
    public function adminBulk(Actor $actor, array $ids, string $action): array
    {
        if ($action === 'delete') {
            $this->policy->authorize($actor, RecipePolicy::DELETE);
        } elseif (in_array($action, ['mark_fixed', 'mark_rejected'], true)) {
            $this->policy->authorize($actor, RecipePolicy::APPROVE);
        } else {
            throw RecipeActionException::invalidInput('الإجراء الجماعي غير صالح.');
        }

        $cleanIds = array_values(array_unique(array_map('intval', array_filter($ids, 'is_numeric'))));

        $affected = DB::transaction(function () use ($cleanIds, $action): int {
            $query = RecipeReport::query()->whereIn('id', $cleanIds);

            return match ($action) {
                'mark_fixed' => $query->update(['status' => RecipeReport::STATUS_FIXED]),
                'mark_rejected' => $query->update(['status' => RecipeReport::STATUS_REJECTED]),
                'delete' => $query->delete(),
            };
        });

        return [
            'affected' => (int) $affected,
            'action' => $action,
        ];
    }

    private function nullableTrim(mixed $value): ?string
    {
        if (! is_scalar($value)) {
            return null;
        }

        $trimmed = trim((string) $value);

        return $trimmed === '' ? null : $trimmed;
    }
}
