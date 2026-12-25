<?php

use App\Models\HouseMember2026;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    // Accounts Omran does not list. Each one was opened and names the member or
    // their work in the Assembly. Number, name, Facebook, X.
    private const ACCOUNTS = [
        ['18', 'مؤيد محمد حبيب', 'https://www.facebook.com/moayd.habib/', null],
        ['38', 'نور محمد مؤيد الجندلي', 'https://www.facebook.com/NourAlJandali.2011/', null],
        ['43', 'سالم محمد الأحمد', 'https://www.facebook.com/profile.php?id=61584711927648', null],
        ['50', 'عبدالفتاح حسن عبيد', null, 'https://x.com/abd_obed'],
        ['57', 'مي ناجح خلوف', null, 'https://x.com/khalloufmai78'],
        ['62', 'رولا عبدالله دايه', 'https://www.facebook.com/profile.php?id=61572154262170', null],
        ['63', 'سامر دوران قره علي', 'https://www.facebook.com/samirkaraali86/', null],
        ['65', 'أوس فايز عثمان', 'https://www.facebook.com/soly.ous.9/', null],
        ['69', 'فرج راكان العقدة', 'https://www.facebook.com/farajokdi/', null],
        ['79', 'عبدالرزاق سعد عوض', 'https://www.facebook.com/profile.php?id=61591521302829', null],
        ['82', 'مهيد سيف الدين عيسى', null, 'https://x.com/mehidisa'],
        ['94', 'أسامة محمود النعوس', 'https://www.facebook.com/asamtmhmwdalnws/', null],
        ['129', 'فصلة خضر يوسف', 'https://www.facebook.com/profile.php?id=100063540378365', null],
        ['143', 'أنس محمد العبدة', 'https://www.facebook.com/AAlabdah/', null],
        ['145', 'بدر محي الدين جاموس', 'https://www.facebook.com/JamousBader/', null],
        ['149', 'حسن محمد سليم صوفان', 'https://www.facebook.com/HasanMSoufan/', 'https://x.com/hasan0soufan'],
        ['166', 'عبد الحكيم حواس بشار', 'https://www.facebook.com/dr.abdulhakeem.bashar/', null],
        ['180', 'ليث وحيد البلعوس', 'https://www.facebook.com/hazem80/', null],
        ['182', 'ماهر عبد الوهاب علوش', null, 'https://x.com/maherallosh'],
        ['200', 'ناصر محمد خير الحريري', 'https://www.facebook.com/naser.alhariri/', null],
        ['202', 'نوار الياس نجمة', 'https://www.facebook.com/nawar.najmeh/', 'https://x.com/nawarnajmeh'],
        ['204', 'هيثم يوسف المعسعس', 'https://www.facebook.com/dr.haitham.almoasaes/', null],
    ];

    public function up(): void
    {
        foreach (self::ACCOUNTS as [$number, $name, $facebook, $x]) {
            foreach (array_filter(['facebook_url' => $facebook, 'twitter_url' => $x]) as $column => $url) {
                HouseMember2026::query()
                    ->where('member_number', $number)
                    ->where('name_ar', $name)
                    ->where(fn ($query) => $query->whereNull($column)->orWhere($column, ''))
                    ->update([$column => $url]);
            }
        }

        // syrianmemory.org/archive/figures/6a1f047dc82a607529fb8c98 and
        // syrianassembly.com both give 1966.
        HouseMember2026::query()
            ->where('member_number', '133')
            ->where('name_ar', 'محمود ماضي العلي')
            ->where('birth_year', 1986)
            ->update(['birth_year' => 1966, 'age' => 60]);

        HouseMember2026::forgetRosterCache();
    }

    public function down(): void
    {
        // The old values were missing or wrong; edit the row in the admin.
    }
};
