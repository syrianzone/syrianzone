<?php

namespace App\Services\Admin;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Uploading and deleting hosted files needs `assets.manage`, as the admin
 * routes (`assets_admin:assets.manage`) do; applied inside AssetLibrary.
 */
final class AssetPolicy
{
    public const MANAGE = PermissionCatalogue::ASSETS_MANAGE;

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function authorize(Actor $actor): void
    {
        if (! $actor->can(self::MANAGE)) {
            throw ActionNotAllowed::missing(self::MANAGE);
        }
    }
}
