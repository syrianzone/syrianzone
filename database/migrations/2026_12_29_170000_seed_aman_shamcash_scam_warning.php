<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $reviewedAt = now();

        DB::table('aman_link_cases')->upsert(
            array_map(static fn (string $host): array => [
                'scope' => 'host',
                'digest' => hash('sha256', $host),
                'target' => $host,
                'status' => 'published',
                'category' => 'scam',
                'public_note' => 'ينتحل هذا النطاق اسم شام كاش لاستدراج المستخدمين إلى إدخال بيانات المحفظة.',
                'review_reference' => '/aman/reels?reel=r02 — تحذيرات الروابط المنتحلة لشام كاش.',
                'reviewed_at' => $reviewedAt,
                'created_at' => $reviewedAt,
                'updated_at' => $reviewedAt,
            ], ['shamcash.org', 'shamcashpay.com']),
            ['scope', 'digest'],
            ['status', 'category', 'public_note', 'review_reference', 'reviewed_at', 'updated_at'],
        );
    }

    public function down(): void
    {
        // Preserve the warning and any subsequent moderation.
    }
};
