<?php

namespace App\Services\Admin;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each site-settings write needs: the same map as the admin
 * routes (`site_admin:<capability>`), applied inside SiteSettingsService.
 */
final class SiteSettingsPolicy
{
    public const NAVIGATION = PermissionCatalogue::SITE_NAVIGATION;

    public const POPUP = PermissionCatalogue::SITE_POPUP;

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function authorize(Actor $actor, string $capability): void
    {
        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }
}
