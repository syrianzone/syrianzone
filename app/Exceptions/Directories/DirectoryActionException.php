<?php

namespace App\Exceptions\Directories;

use App\Exceptions\DomainActionException;

/**
 * Domain refusal from the directory modules (SyOfficial, Phonebook and Gov
 * Apps).
 *
 * One exception for all three because they are structurally the same module: a
 * string-keyed, ordered, is_active-flagged record with an admin form behind it.
 * Sharing it keeps the `httpStatus()` mapping in one place instead of three
 * copies that can disagree.
 *
 * Transport-agnostic, like App\Exceptions\Places\PlaceActionException: the HTTP
 * controller maps `kind` onto a status code, the MCP tool maps it onto an
 * agent-readable sentence.
 */
class DirectoryActionException extends DomainActionException
{
    public const NOT_FOUND = 'not_found';

    public const ID_TAKEN = 'id_taken';

    public const ID_REQUIRED = 'id_required';

    public const CATEGORY_NOT_FOUND = 'category_not_found';

    public const SOCIALS_NOT_KEYED = 'socials_not_keyed';

    public const LINKS_NOT_KEYED = 'links_not_keyed';

    public const URL_MISMATCH = 'url_mismatch';

    /**
     * @param  class-string  $label  Human noun for the message, e.g. 'Entity'.
     */
    public static function notFound(string $id, string $label = 'Record'): self
    {
        return new self(
            self::NOT_FOUND,
            "No {$label} exists with id {$id}.",
            ['id' => $id],
        );
    }

    public static function idTaken(string $id, string $label = 'Record'): self
    {
        return new self(
            self::ID_TAKEN,
            "The id \"{$id}\" is already in use by another {$label}. Choose a different id.",
            ['id' => $id],
        );
    }

    public static function idRequired(string $label = 'Record'): self
    {
        return new self(
            self::ID_REQUIRED,
            "A {$label} id is required and cannot be blank.",
        );
    }

    public static function categoryNotFound(string $id): self
    {
        return new self(
            self::CATEGORY_NOT_FOUND,
            "No category exists with id {$id}. List the categories first to see the valid ids.",
            ['id' => $id],
        );
    }

    /**
     * `socials` is an object keyed by platform, not a list of URLs: a list has
     * nowhere to keep which platform each link belongs to, so the public tile
     * loses its icon and label. Refusing is what keeps the column a map.
     */
    public static function socialsNotKeyed(): self
    {
        return new self(
            self::SOCIALS_NOT_KEYED,
            'socials must be an object keyed by platform, e.g. {"facebook": "https://facebook.com/page"}. '
            .'A plain list of links cannot say which platform each belongs to; send a map instead.',
        );
    }

    /**
     * `gov_apps.links` is an object keyed by channel (`official`, `android`,
     * `apple`), not a list of URLs: flattening it to a list strips the store
     * keys so both the public page and the admin edit form read every link back
     * as missing.
     */
    public static function linksNotKeyed(): self
    {
        return new self(
            self::LINKS_NOT_KEYED,
            'links must be an object keyed by platform, e.g. {"official": "https://...", "android": "https://play.google.com/...", "apple": "https://apps.apple.com/..."}. '
            .'A plain list of links cannot say which store each belongs to; send a map instead.',
        );
    }

    public static function urlMismatch(string $expectedUrl, string $actualUrl): self
    {
        return new self(
            self::URL_MISMATCH,
            "The tracked website URL changed before manual checks were saved (expected \"{$expectedUrl}\", current \"{$actualUrl}\"). Re-verify the current URL and retry.",
            ['expected_url' => $expectedUrl, 'actual_url' => $actualUrl],
        );
    }

    public function httpStatus(): int
    {
        return match ($this->kind) {
            self::NOT_FOUND, self::CATEGORY_NOT_FOUND => 404,
            self::URL_MISMATCH => 409,
            self::ID_TAKEN, self::SOCIALS_NOT_KEYED, self::LINKS_NOT_KEYED => 422,
            default => 422,
        };
    }
}
