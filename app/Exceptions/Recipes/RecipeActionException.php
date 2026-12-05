<?php

namespace App\Exceptions\Recipes;

use App\Exceptions\DomainActionException;

/**
 * Transport-agnostic domain refusal for the recipes module (HTTP, admin JSON,
 * MCP tools, and AI processing).
 */
class RecipeActionException extends DomainActionException
{
    public const NOT_FOUND = 'not_found';

    public const FORBIDDEN = 'forbidden';

    public const CONFLICT = 'conflict';

    public const INVALID_STATE = 'invalid_state';

    public const INVALID_INPUT = 'invalid_input';

    public const AI_UNAVAILABLE = 'ai_unavailable';

    public const AI_BUDGET_EXCEEDED = 'ai_budget_exceeded';

    public const AI_QUOTA_EXCEEDED = 'ai_quota_exceeded';

    public static function notFound(string $message = 'العنصر المطلوب غير موجود.'): self
    {
        return new self(self::NOT_FOUND, $message);
    }

    public static function forbidden(string $message = 'ليس لديك صلاحية تنفيذ هذا الإجراء.'): self
    {
        return new self(self::FORBIDDEN, $message);
    }

    public static function conflict(string $message): self
    {
        return new self(self::CONFLICT, $message);
    }

    public static function invalidState(string $message): self
    {
        return new self(self::INVALID_STATE, $message);
    }

    public static function invalidInput(string $message): self
    {
        return new self(self::INVALID_INPUT, $message);
    }

    public static function aiUnavailable(string $message = 'خدمة الذكاء الاصطناعي غير مهيّأة أو غير متاحة حالياً.'): self
    {
        return new self(self::AI_UNAVAILABLE, $message);
    }

    public static function aiBudgetExceeded(string $message = 'تم بلوغ الحد المسموح لطلبات الذكاء الاصطناعي مؤقتاً، يرجى المحاولة لاحقاً.'): self
    {
        return new self(self::AI_BUDGET_EXCEEDED, $message);
    }

    public static function aiQuotaExceeded(string $message = 'تم تجاوز حد الاستخدام لدى مزوّد الذكاء الاصطناعي. جرّب نموذجاً آخر أو انتظر قليلاً.'): self
    {
        return new self(self::AI_QUOTA_EXCEEDED, $message);
    }

    public function httpStatus(): int
    {
        return match ($this->kind) {
            self::NOT_FOUND => 404,
            self::FORBIDDEN => 403,
            self::CONFLICT => 409,
            self::AI_BUDGET_EXCEEDED, self::AI_QUOTA_EXCEEDED => 429,
            self::AI_UNAVAILABLE => 502,
            default => 422,
        };
    }
}
