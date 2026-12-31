<?php

namespace App\Services\Directories;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability reviewing a visitor suggestion needs: the module's own edit
 * capability, the same one its admin routes (`<module>_admin:<module>.edit`)
 * and the review tool demand, applied inside DirectorySuggestionService so
 * every caller is held to it.
 */
final class DirectorySuggestionPolicy
{
    /** The capability that accepts or dismisses a suggestion, per module. */
    public const REVIEW = [
        'govtcvs' => PermissionCatalogue::GOVTCVS_EDIT,
        'syofficial' => PermissionCatalogue::SYOFFICIAL_EDIT,
        'govapps' => PermissionCatalogue::GOVAPPS_EDIT,
        'phonebook' => PermissionCatalogue::PHONEBOOK_EDIT,
        'abroad' => PermissionCatalogue::ABROAD_EDIT,
        'sites' => PermissionCatalogue::CIVIC_SITES,
        'jobs' => PermissionCatalogue::JOBS_EDIT,
        'codex' => PermissionCatalogue::CODEX_EDIT,
        'martyrs' => PermissionCatalogue::MARTYRS_EDIT,
        'justice' => PermissionCatalogue::JUSTICE_EDIT,
        'universities' => PermissionCatalogue::UNIVERSITIES_EDIT,
    ];

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function authorizeReview(Actor $actor, string $module): void
    {
        if ($module === 'sites') {
            if (! $actor->isSuperAdmin(PermissionCatalogue::CIVIC_SITES)) {
                throw ActionNotAllowed::missing(PermissionCatalogue::CIVIC_SITES);
            }

            return;
        }

        $capability = self::REVIEW[$module] ?? $module.'.edit';

        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }
}
