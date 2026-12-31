<?php

use App\Models\Crossing;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    // Arida reopened on 2026-12-20 to passengers and trade in both directions
    // (sana.sy/governorates/tartus/2670563, enabbaladi.net/839383; read on
    // 2026-12-24), while its row still says only Syrians returning from Lebanon.
    private const STALE = 'عودة السوريين من لبنان فقط';

    private const TRAFFIC = 'مسافرين وتجاري';

    public function up(): void
    {
        $arida = Crossing::query()->where('slug', 'arida')->where('status', 'open')->first();
        $meta = $arida?->meta ?? [];

        // A row an admin has corrected since is left alone.
        if ($arida?->notes_ar === self::STALE && ($meta['opType'] ?? null) === self::STALE) {
            $arida->update([
                'notes_ar' => self::TRAFFIC,
                'meta' => [...$meta, 'opType' => self::TRAFFIC],
            ]);
            Crossing::forgetPublicCache();
        }
    }

    public function down(): void
    {
        // The old text was wrong; edit the row in the admin.
    }
};
