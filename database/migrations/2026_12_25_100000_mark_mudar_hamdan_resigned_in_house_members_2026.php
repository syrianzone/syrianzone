<?php

use App\Models\HouseMember2026;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    // The Assembly accepted Mudar Wafiq Hamdan's resignation on 2026-09-13
    // (t.me/syriapam/9025, enabbaladi.net/824937). His seat went to Ilham Hanan
    // Ahmad, which made the members 206 (sana.sy/presidency/2645630).
    public function up(): void
    {
        HouseMember2026::query()
            ->where('member_number', '197')
            ->where('name_ar', 'مضر وفيق حمدان')
            ->where('status', 'active')
            ->update(['status' => 'resigned']);
        HouseMember2026::forgetRosterCache();
    }

    public function down(): void
    {
        // The old status was wrong; edit the row in the admin.
    }
};
