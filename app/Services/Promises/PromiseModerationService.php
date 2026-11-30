<?php

namespace App\Services\Promises;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Promises\PromiseActionException;
use App\Models\Promise;
use App\Models\PromiseReport;
use App\Models\PromiseSpeaker;
use App\Support\Auth\Actor;
use Illuminate\Support\Facades\DB;

/**
 * The review queue, transport-free: publishing promises, approving people
 * proposed by the public, and resolving reports on published promises.
 *
 * Rules that must not be relaxed:
 *  - Pending speakers and reports are approved or rejected once; a promise
 *    that is not public (pending or rejected) can be published.
 *  - A promise gets its public number when first published, under a row lock,
 *    so concurrent publishes cannot renumber it and rejected suggestions never
 *    leave gaps. Unpublishing keeps the number.
 *  - A promise is published only with at least one source and an approved
 *    speaker. A pending speaker proposed alongside it is approved with it,
 *    since the reviewer has just looked at both; a rejected one blocks it.
 *  - Publishing a restatement marks the still-open original `postponed`
 *    when the caller says the reviewer may also rule on promises.
 *  - Every review action reloads its row under a lock and checks its state
 *    there, so two reviewers (or a reviewer and an agent) cannot both resolve
 *    one item, and a person cannot be rejected while a promise of theirs is
 *    being published. Locks are taken promise first, then person. A row
 *    deleted in the meantime is refused as not found.
 */
class PromiseModerationService
{
    public function __construct(
        private readonly PromiseEditor $editor,
        private readonly PromisePolicy $policy,
    ) {}

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<404> notFound
     * @throws PromiseActionException<409> alreadyPublished, notPending, sameStatus
     * @throws PromiseActionException<422> dateOutOfOrder, promiseNeedsSource, sourceRequired, speakerNotApproved
     */
    public function publish(Actor $actor, Promise $promise): Promise
    {
        $this->policy->authorize($actor, PromisePolicy::REVIEW);
        $reviewer = $actor->user;

        return DB::transaction(function () use ($promise, $reviewer, $actor) {
            $promise = Promise::query()->lockForUpdate()->find($promise->id)
                ?? throw PromiseActionException::notFound();

            if ($promise->review_status === 'published') {
                throw PromiseActionException::alreadyPublished();
            }
            if (! $promise->sources()->exists()) {
                throw PromiseActionException::promiseNeedsSource();
            }

            $speaker = PromiseSpeaker::query()->lockForUpdate()->find($promise->speaker_id);
            if ($speaker === null || $speaker->status === 'rejected') {
                throw PromiseActionException::speakerNotApproved();
            }
            if ($speaker->status === 'pending') {
                $this->approveSpeaker($actor, $speaker);
            }

            foreach ($promise->coSpeakerRows()->get() as $coRow) {
                $coSpeaker = PromiseSpeaker::query()->lockForUpdate()->find($coRow->speaker_id);
                if ($coSpeaker === null || $coSpeaker->status === 'rejected') {
                    throw PromiseActionException::speakerNotApproved();
                }
                if ($coSpeaker->status === 'pending') {
                    $this->approveSpeaker($actor, $coSpeaker);
                }
            }

            $number = $promise->number
                ?? ((int) Promise::withTrashed()->lockForUpdate()->max('number')) + 1;

            $promise->update([
                'number' => $number,
                'review_status' => 'published',
                'published_at' => $promise->published_at ?? now(),
                'reviewed_by' => $reviewer->id,
                'reviewed_at' => now(),
                'rejection_reason' => null,
            ]);

            $this->editor->postponeRestatedOriginal($actor, $promise->fresh());

            return $promise->fresh();
        });
    }

    /**
     * Take a published promise off the public site. It keeps its number.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<404> notFound
     * @throws PromiseActionException<409> notPublished
     */
    public function unpublish(Actor $actor, Promise $promise): Promise
    {
        $this->policy->authorize($actor, PromisePolicy::REVIEW);
        $reviewer = $actor->user;

        return DB::transaction(function () use ($promise, $reviewer) {
            $promise = Promise::query()->lockForUpdate()->find($promise->id)
                ?? throw PromiseActionException::notFound();

            if ($promise->review_status !== 'published') {
                throw PromiseActionException::notPublished();
            }

            $promise->update([
                'review_status' => 'pending',
                'reviewed_by' => $reviewer->id,
                'reviewed_at' => now(),
            ]);

            return $promise->fresh();
        });
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<404> notFound
     * @throws PromiseActionException<409> notPending
     */
    public function reject(Actor $actor, Promise $promise, ?string $reason = null): Promise
    {
        $this->policy->authorize($actor, PromisePolicy::REVIEW);
        $reviewer = $actor->user;

        return DB::transaction(function () use ($promise, $reviewer, $reason) {
            $promise = Promise::query()->lockForUpdate()->find($promise->id)
                ?? throw PromiseActionException::notFound();

            if ($promise->review_status !== 'pending') {
                throw PromiseActionException::notPending($promise->review_status);
            }

            $promise->update([
                'review_status' => 'rejected',
                'rejection_reason' => $reason,
                'reviewed_by' => $reviewer->id,
                'reviewed_at' => now(),
            ]);

            return $promise->fresh();
        });
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<404> notFound
     * @throws PromiseActionException<409> notPending
     */
    public function approveSpeaker(Actor $actor, PromiseSpeaker $speaker): PromiseSpeaker
    {
        $this->policy->authorize($actor, PromisePolicy::REVIEW);
        $reviewer = $actor->user;

        return DB::transaction(function () use ($speaker, $reviewer) {
            $speaker = $this->lockPendingSpeaker($speaker);

            $speaker->update([
                'status' => 'approved',
                'reviewed_by' => $reviewer->id,
                'reviewed_at' => now(),
                'rejection_reason' => null,
            ]);

            return $speaker;
        });
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<404> notFound
     * @throws PromiseActionException<409> notPending
     * @throws PromiseActionException<422> speakerHasPublishedPromises
     */
    public function rejectSpeaker(Actor $actor, PromiseSpeaker $speaker, ?string $reason = null): PromiseSpeaker
    {
        $this->policy->authorize($actor, PromisePolicy::REVIEW);
        $reviewer = $actor->user;

        return DB::transaction(function () use ($speaker, $reviewer, $reason) {
            $speaker = $this->lockPendingSpeaker($speaker);

            if ($speaker->promises()->where('review_status', 'published')->exists()) {
                throw PromiseActionException::speakerHasPublishedPromises();
            }

            $speaker->update([
                'status' => 'rejected',
                'rejection_reason' => $reason,
                'reviewed_by' => $reviewer->id,
                'reviewed_at' => now(),
            ]);

            return $speaker;
        });
    }

    /**
     * Accept a report. An accepted progress report becomes a public log entry
     * carrying the reporter's source; an accepted error report is closed and
     * the editor fixes the promise itself.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<404> notFound
     * @throws PromiseActionException<409> notPending
     * @throws PromiseActionException<422> dateOutOfOrder, sourceRequired
     */
    public function acceptReport(Actor $actor, PromiseReport $report, ?string $note = null): PromiseReport
    {
        $this->policy->authorize($actor, PromisePolicy::REVIEW);
        $reviewer = $actor->user;

        return DB::transaction(function () use ($report, $reviewer, $note) {
            $report = $this->lockPendingReport($report);
            $promise = $report->promise ?? throw PromiseActionException::notFound();

            if ($report->kind === 'progress') {
                // Accepting a report is a review decision, already authorized
                // above; recording it as an update must not also need edit.
                $this->editor->addUpdate(Actor::system($reviewer), $promise, [
                    'type' => $report->source_url ? 'progress' : 'note',
                    'happened_on' => $report->created_at->timezone(Promise::timezone())->format('Y-m-d'),
                    'body' => $note ?: $report->body,
                    'source_url' => $report->source_url,
                ]);
            }

            $report->update([
                'status' => 'accepted',
                'reviewed_by' => $reviewer->id,
                'reviewed_at' => now(),
                'resolution_note' => $note,
            ]);

            return $report;
        });
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PromiseActionException<404> notFound
     * @throws PromiseActionException<409> notPending
     */
    public function dismissReport(Actor $actor, PromiseReport $report, ?string $note = null): PromiseReport
    {
        $this->policy->authorize($actor, PromisePolicy::REVIEW);
        $reviewer = $actor->user;

        return DB::transaction(function () use ($report, $reviewer, $note) {
            $report = $this->lockPendingReport($report);

            $report->update([
                'status' => 'dismissed',
                'reviewed_by' => $reviewer->id,
                'reviewed_at' => now(),
                'resolution_note' => $note,
            ]);

            return $report;
        });
    }

    /**
     * @throws PromiseActionException<404> notFound
     */
    public function findReport(int $id): PromiseReport
    {
        return PromiseReport::with('promise')->find($id) ?? throw PromiseActionException::notFound('البلاغ');
    }

    /** Items waiting in the review queue (the models' `inReviewQueue` scopes). */
    public function queueCount(): int
    {
        return Promise::inReviewQueue()->count()
            + PromiseSpeaker::inReviewQueue()->count()
            + PromiseReport::inReviewQueue()->count();
    }

    /** Reload a person under a row lock and make sure they are still pending. */
    private function lockPendingSpeaker(PromiseSpeaker $speaker): PromiseSpeaker
    {
        $speaker = PromiseSpeaker::query()->lockForUpdate()->find($speaker->id)
            ?? throw PromiseActionException::notFound('الشخص');

        if ($speaker->status !== 'pending') {
            throw PromiseActionException::notPending($speaker->status);
        }

        return $speaker;
    }

    /** Reload a report under a row lock and make sure it is still pending. */
    private function lockPendingReport(PromiseReport $report): PromiseReport
    {
        $report = PromiseReport::query()->lockForUpdate()->find($report->id)
            ?? throw PromiseActionException::notFound('البلاغ');

        if ($report->status !== 'pending') {
            throw PromiseActionException::notPending($report->status);
        }

        return $report;
    }
}
