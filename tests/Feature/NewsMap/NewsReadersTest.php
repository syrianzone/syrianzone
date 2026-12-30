<?php

use App\Services\NewsMap\PostReader;
use App\Services\NewsMap\Reading\Arabic;
use App\Services\NewsMap\Reading\Channels;
use App\Services\NewsMap\Reading\GovernorateReader;
use App\Services\NewsMap\Reading\HintedReader;
use App\Services\NewsMap\Reading\MinistryReader;
use App\Services\NewsMap\Reading\NoticeReader;
use App\Services\NewsMap\Reading\OutageReader;
use App\Services\NewsMap\Reading\Rx;
use App\Services\NewsMap\Reading\SanaReader;
use App\Services\NewsMap\Reading\Towns;
use Carbon\CarbonImmutable;

/*
| Real posts of official channels, and what the reader says about each: the
| rules were written and judged in Python on 134,774 posts, and this file is a
| sample of its answers. A changed rule shows here which news it touches.
*/
test('every reader answers as it was judged', function () {
    $posts = json_decode((string) file_get_contents(base_path('tests/Fixtures/news-map-readings.json')), true, flags: JSON_THROW_ON_ERROR);
    expect(count($posts))->toBeGreaterThan(100);

    foreach ($posts as $post) {
        $governorate = Channels::GOVERNORATES[$post['channel'] ?? ''] ?? null;
        [$title, $rest] = [...explode("\n", $post['text'], 2), ''];
        $reading = match ($post['reader']) {
            'sana' => app(SanaReader::class)->read($title, $rest),
            'governorate' => app(GovernorateReader::class)->read($post['text'], $governorate),
            'ministry' => app(MinistryReader::class)->read($post['text']),
            'outage' => app(OutageReader::class)->read($post['text'], $governorate),
            'notice' => app(NoticeReader::class)->read($post['text'], $governorate),
        };
        $says = $reading === null ? null : array_filter([
            'kind' => $reading['kind'], 'thing' => $reading['thing'] ?? null, 'act' => $reading['act'] ?? null, 'number' => $reading['num'] ?? null,
            'places' => array_column($reading['places'] ?? [], 'name'), 'far' => array_column($reading['far'] ?? [], 0),
        ], fn (mixed $value): bool => $value !== null && $value !== []);

        expect($says)->toBe($post['says'], $post['text']);
    }
});

test('a word ends before its vowel marks, as the lists expect', function () {
    expect(Rx::find('\w+', 'مدرسةٌ')->text)->toBe('مدرسة')
        ->and(Rx::has('[^\d\W]\.', '5.'))->toBeFalse();
});

test('a pattern that cannot be read is an error, not a quiet day', function () {
    expect(fn () => Rx::has('طريق', "\xff"))->toThrow(RuntimeException::class);
});

test('a town name that is also an everyday word counts only as a town', function () {
    $towns = app(Towns::class);
    $names = fn (string $words): array => array_column(array_column($towns->in(explode(' ', $words), null), 'town'), 'name');

    expect($names('افتتاح مدرسه في بلده صبيخان'))->toBe(['صبيخان'])
        ->and($names('صبيخان'))->toBe([]);
});

test('a verb and the name of a minister are not villages', function () {
    $places = fn (string $text, string $governorate): array => array_column(app(GovernorateReader::class)->read($text, $governorate)['places'] ?? [], 'name');

    expect($places("أعمال تأهيل الطرق مستمرة في حلب\nأنهينا تأهيل طريق السوق في منطقة اعزاز، وبدأنا المرحلة الثانية من مشروع تأهيل طريق المطار", 'aleppo'))->not->toContain('دانا')
        ->and($places('افتتاح قسم غسيل الكلى في مشفى جمعية الشواف الخيرية بحضور مدير الصحة الدكتور نزيه الغاوي', 'hama'))->not->toContain('الغاوي');
});

test('a hint names the place and never opens what is only on its way', function () {
    $read = fn (string $channel, string $text, string $headline, array $places, array $governorates): ?array => app(HintedReader::class)->read($channel, $text, ['headline' => $headline, 'places' => $places, 'governorates' => $governorates, 'works' => true]);

    // signed by the branch of Hama; the work is in a town of Homs
    expect($read('MOPWAH', "جهود ميدانية لتطوير شبكة الطرق في مدينة الرستن\nبجهود كوادر وآليات فرع المؤسسة السورية للبناء والتشييد بحماة، انتهت أعمال قشط وتزفيت شارع عمر بن الخطاب في مدينة الرستن.\n#محافظة_حماة", 'تطوير شبكة الطرق في الرستن: قشط وتزفيت شارع عمر بن الخطاب', ['الرستن'], ['homs', 'hama']))->toBeNull()
        ->and($read('SyrGACA', "#مطار_القامشلي_الدولي… خطوات متسارعة نحو العودة إلى الخدمة\n\nللمشاهدة عبر اليوتيوب :\n\nhttps://youtu.be/RaBjBQo7wsU", 'مطار القامشلي الدولي: خطوات متسارعة نحو العودة للخدمة', ['القامشلي', 'مطار القامشلي'], ['hasakah'])['act'])->toBe('begin');
});

test('a line that judges a government is not shown: the post tells it in another line, or not at all', function () {
    $reader = app(HintedReader::class);
    $health = ['headline' => 'ترميم وتأهيل مركز الشاغور الصحي بدمشق', 'places' => ['الشاغور'], 'governorates' => ['damascus'], 'works' => true];
    $licences = ['headline' => 'افتتاح مركز إجازات السوق في اللاذقية بعد إعادة تأهيله', 'places' => ['اللاذقية'], 'governorates' => ['latakia'], 'works' => true];

    expect($reader->read('DamascusGov1', "أهمله النظام البائد وتسبب في إغلاقه ،مشروع مركز الشاغور الصحي .\n\nقامت محافظة دمشق متمثلة بمديرية الخدمات الفنية بمتابعة المراحل الأخيرة من أعمال مشروع ترميم وتأهيل مركز الشاغور الصحي، وذلك بالتنسيق مع مديرية صحة دمشق.\n\n#محافظة_دمشق", $health)['title'])->toStartWith('قامت محافظة دمشق')
        ->and($reader->adds('LatakiaGov1', "افتُتح مركز إجازات السوق في اللاذقية بعد إعادة تأهيله عقب سنوات من الإهمال في عهد النظام البائد، وبدأ اليوم أول أيام الاختبارات داخل المركز\n\n#محافظة_اللاذقية", $licences))->toBeFalse()
        ->and($reader->adds('LatakiaGov1', "افتُتح مركز إجازات السوق في اللاذقية بعد إعادة تأهيله، وبدأ اليوم أول أيام الاختبارات داخل المركز\n\n#محافظة_اللاذقية", $licences))->toBeTrue();
});

/*
| Stories that stood wrong on the live map on 30 December 2026: the posts and
| what Jard said about them, word for word.
*/
test('a hint never brings a number, an opening or a subject that the channel did not write', function () {
    $read = fn (string $channel, string $text, string $headline, array $places, array $governorates): ?array => app(HintedReader::class)->read($channel, $text, ['headline' => $headline, 'places' => $places, 'governorates' => $governorates, 'works' => true]);
    $names = fn (?array $reading): array => array_column($reading['places'] ?? [], 'name');

    // Jard added up two towns: 134 thousand stands in no official post
    $rubble = $read('HomsGov1', "جهود مستمرة لفرق وزارة الطوارئ وإدارة الكوارث في تنفيذ مشروع إزالة الأنقاض \"سُبل\" في محافظة حمص بالتنسيق مع المحافظة، حيث بلغت الكميات المُرحّلة حتى الآن 108,877 متراً مكعباً في مدينة القصير، و25,282 متراً مكعباً في مدينة حمص.\nويستهدف المشروع إزالة أكثر من 730 ألف متر مكعب من الأنقاض.", 'استمرار مشروع سبل لإزالة الأنقاض في حمص وترحيل أكثر من 134 ألف متر مكعب', ['القصير', 'حمص'], ['homs']);
    expect($rubble['num'])->toBeNull()
        ->and($names($rubble))->toBe(['القصير', 'حمص'])
        ->and($names($read('SyMOEADM', 'جهود مستمرة لفرق وزارة الطوارئ وإدارة الكوارث في تنفيذ مشروع إزالة الأنقاض في محافظة درعا بالتنسيق مع المحافظة، حيث بلغت الكميات المُرحّلة حتى الآن 25237 متراً مكعباً في مدينة درعا، و2889 متراً مكعباً في مدينة بصرى الشام.', 'وزارة الطوارئ وإدارة الكوارث تواصل إزالة الأنقاض في درعا وترحيل آلاف الأمتار المكعبة', ['بصرى الشام', 'درعا'], ['daraa'])))->toBe(['بصرى الشام', 'درعا'])
        // the land was measured; no road is open, none is begun
        ->and($read('DeirezZorGov1', "أعمال الرفع المساحي لمشروع طريق (دير الزور - دمشق) وصلت إلى مشارف محافظة دير الزور، تمهيداً لبدء التنفيذ\n\n#محافظة_ديرالزور", 'أعمال الرفع المساحي لمشروع طريق دير الزور–دمشق تصل إلى مشارف المحافظة تمهيداً لبدء التنفيذ', ['دير الزور', 'دمشق'], ['deir_ez_zor', 'damascus']))->toBeNull()
        ->and($read('DamascusGov1', "خطوةً تلو أخرى، تعود الحياة لتنبض في شوارع حي القدم... \nبجهود \"مديرية الطوارئ وإدارة الكوارث\"، وبالتعاون مع \"محافظة دمشق\" تتواصل أعمال ترحيل الأنقاض وفتح الطرقات؛ لنطوي صفحة الدمار، ونعيد للحي ملامحه وأمله من جديد. \n#محافظة_دمشق", 'محافظة دمشق تواصل بالتعاون مع الدفاع المدني ترحيل الأنقاض وفتح الطرقات في حي القدم', ['حي القدم', 'دمشق', 'بلدية القدم'], ['damascus'])['thing'])->toBe('rubble');
});

test('what somebody says about a thing does not open it, and a name is not a promise', function () {
    $read = fn (string $title): array => app(SanaReader::class)->read($title);

    expect($read('الحصري: افتتاح الصالة الثانية ليس مشروعاً منفصلاً، بل جزء من خطة متكاملة لإعادة تأهيل وتحديث مطار دمشق الدولي، وتحسين مستوى الخدمات فيه'))->toBe(['kind' => 'skip', 'why' => 'speech'])
        // سيريتل is a company and سيارة a car, not «it will ..»
        ->and($read('بعد سنوات من الانقطاع، شبكة الاتصالات الخليوية "سيريتل" تعود لمدينة رأس العين في ريف الحسكة')['act'])->toBe('open')
        ->and($read('افتتاح مركز إسعاف مزود بثلاث سيارات في مدينة الرستن بريف حمص')['act'])->toBe('open')
        ->and($read('مشروع "سمع السعودية" يستهدف إجراء 40 عملية زراعة قوقعة للأطفال في سوريا، أنجز منها 24 عملية في مشفى الجامعة بمدينة دير عطية بريف دمشق')['kind'])->toBe('look')
        ->and($read('وزارة الزراعة تحذّر المزارعين وأصحاب الأراضي الزراعية القريبة من مجرى نهر الفرات في محافظتي الرقة ودير الزور من احتمال ارتفاع منسوب المياه')['thing'])->toBe('river')
        // the date is for people who applied to become teachers
        ->and(app(NoticeReader::class)->read("التربية: يُفتح باب الاعتراض لمدة ثلاثة أيام، اعتباراً من صباح يوم الأحد الواقع في 3 / 1 / 2027 م، ولغاية نهاية الدوام الرسمي من يوم الثلاثاء الواقع في 5 / 1 / 2027 م.\n"))->toBeNull();
});

test('a town is found when it is written in one word, beside its post office or with a second name', function () {
    $names = fn (array $reading): array => array_column($reading['places'] ?? [], 'name');
    $read = fn (string $title): array => $names(app(SanaReader::class)->read($title));

    expect($read('طريق مدرسة الإمام مالك.. معاناة تختصر واقع الطرقات في تلذهب بريف حمص'))->toBe(['تل ذهب'])
        ->and($read('إعادة افتتاح مركزي بريد جاسم والحارّة في درعا لتقديم الخدمات البريدية للمواطنين'))->toBe(['جاسم', 'الحارة'])
        ->and($names(app(GovernorateReader::class)->byRules('تتواصل أعمال تحسين الخدمات الأساسية في قرية الروضة بمنطقة الزبداني من خلال صيانة وتأهيل الكابلات الكهربائية المغذّية لآبار المياه وتركيب عمود كهربائي جديد', 'rural-damascus')))->toBe(['الروضة']);
});

test('only what the post itself calls finished is open, and what is announced is not', function () {
    $hinted = fn (string $channel, string $text, string $headline, array $places, array $governorates): ?array => app(HintedReader::class)->read($channel, $text, ['headline' => $headline, 'places' => $places, 'governorates' => $governorates, 'works' => true]);
    $read = fn (string $title): array => app(SanaReader::class)->read($title);

    // «تم» stands inside «مستمرة», «قام» inside «القامشلي»: neither says that anything is done
    expect($hinted('HasakahGov1', "أعمال تعبيد طريق القامشلي مستمرة بإشراف مديرية الخدمات الفنية\n\n#محافظة_الحسكة", 'افتتاح طريق القامشلي بعد تعبيده', ['القامشلي'], ['hasakah'])['act'] ?? 'begin')->toBe('begin')
        ->and($read('عودة الرحلات الجوية إلى مطار حلب خلال أيام بعد سنوات من التوقف')['act'])->toBe('begin')
        ->and($read('وزارة الزراعة توزع الأسمدة على المزارعين المتضررين من فيضان الفرات في محافظة الرقة')['thing'])->toBe('farm');
});

test('a second name of a town that is also a word or a person needs «قرية» before it', function () {
    $names = fn (string $text, string $governorate): array => array_column(app(GovernorateReader::class)->byRules($text, $governorate)['places'] ?? [], 'name');

    expect($names('صيانة شاشات الملعب البلدي ليتمكن الأهالي من مشاهدة المباريات في الهواء الطلق', 'homs'))->not->toContain('مشاهدة')
        ->and($names('بدء تعبيد الطريق الزراعي بحضور الشيخ علي وعدد من وجهاء المنطقة', 'hama'))->not->toContain('الشيخ علي')
        ->and($names('بدء تعبيد الطريق الرئيسي في قرية النقيب بريف طرطوس', 'tartus'))->toBe(['النقيب'])
        // a quarter of the city, not a village of the same name
        ->and($names('افتتاح مركز بريد الجميلية في مدينة حلب بعد إعادة تأهيله', 'aleppo'))->not->toContain('الجميلية')
        ->and(array_column(array_column(app(Towns::class)->in(['مدينه', 'راس', 'العين'], null), 'town'), 'gov'))->toBe(['hasakah']);
});

test('the city is added only where the post counts for it, and pupils keep their dates', function () {
    $read = fn (string $text, string $headline, array $places): array => array_column(app(HintedReader::class)->read('HomsGov1', $text, ['headline' => $headline, 'places' => $places, 'governorates' => ['homs'], 'works' => true])['places'] ?? [], 'name');
    $notice = fn (string $text): ?string => app(NoticeReader::class)->read($text."\n")['act'] ?? null;

    expect($read("بدء تأهيل طريق تلبيسة الرئيسي بعد اجتماع عقد في مدينة حمص مع مديرية الخدمات الفنية\n\n#محافظة_حمص", 'بدء تأهيل طريق تلبيسة الرئيسي', ['تلبيسة', 'حمص']))->toBe(['تلبيسة'])
        ->and($notice('التربية: يُفتح باب الاعتراض على أوراق الثانوية العامة اعتباراً من يوم الأحد القادم'))->toBe('tell')
        ->and($notice('التعليم العالي: فتح باب الاعتراض على القبول الموازي في الجامعات السورية حتى نهاية الأسبوع'))->toBe('tell');
});

test('a number keeps its own unit, or none is told', function (string $line, ?array $number) {
    expect(SanaReader::number(Arabic::norm($line)))->toBe($number);
})->with([
    'dialysis machines are no lamps' => ['وزارة الصحة تزود المشفى الوطني في الرقة بـ 20 جهاز غسيل كلية', null],
    'nor are the posts of a canal' => ['تأهيل شبكات الري في طرطوس واستبدال 350 عموداً متهالكاً', null],
    'street lamps' => ['تركيب 40 جهاز إنارة في منطقة الزاهرة', [40, 'lamp']],
    'lamps and their posts' => ['تركيب أكثر من 100 عمود وجهاز إنارة على المتحلق الجنوبي', [100, 'lamp']],
    'points of light' => ['سيبدأ ب 1800 نقطة ضوئية', [1800, 'lamp']],
    'a bulb' => ['ركبت البلدية 26 مصباحاً في الشارع الرئيسي', [26, 'lamp']],
    'an area is no length' => ['مجمع وفندق بمساحة تتجاوز الـ 45 ألف متر مربع', null],
    'nor in short' => ['منطقة صناعية وسكنية على مساحة 1.5 مليون م²', null],
    'half a kilometre is told' => ['استبدال شبكات الصرف الصحي في مدينة الميادين بطول إجمالي يقارب 5.5 كم', [5.5, 'km']],
    'a length' => ['تمديد خط صرف صحي بطول 950 متراً طولياً', [950, 'm']],
    'the size of a transformer in a village' => ['تركيب محولة كهرباء ٤٠٠ في قرية كفير الزيت', null],
    'fifty thousand thousand' => ['حملة لغرس 50,000 ألف غرسة وشتلة', null],
    'fifty thousand' => ['حملة لتشجير 50 ألف شجرة', [50000, 'tree']],
]);

test('what is counted, and a month, are not villages', function () {
    $read = fn (string $text, string $governorate): array => app(GovernorateReader::class)->byRules($text, $governorate);
    $trees = $read("إطلاق حملة لتشجير 50 ألف شجرة في محافظة حلب\n\nأطلقت وزارة الطوارئ وإدارة الكوارث حملة تشجير واسعة لزراعة نحو 50 ألف شجرة في محافظة حلب.", 'aleppo');
    $names = fn (array $reading): array => array_column($reading['places'] ?? [], 'name');

    expect($trees['kind'])->toBe('gov')->and($names($trees))->toBe(['حلب'])
        ->and($names($read('أطلقت مؤسسة بصر حملة طبية مجانية لإجراء عمليات إزالة المياه البيضاء في مشفى دير الزور الوطني بين 26 تشرين الأول و1 تشرين الثاني 2025.', 'deir-ez-zor')))->not->toContain('تشرين')
        ->and($names($read('افتتاح مركز صحي في دير الزور خلال تشرين الثاني', 'deir-ez-zor')))->not->toContain('تشرين')
        ->and($names($read('انتهاء أعمال ربط خطوط مياه الشرب في بلدة تشرين بريف دير الزور الشرقي', 'deir-ez-zor')))->toBe(['تشرين'])
        ->and($names(app(MinistryReader::class)->read("جهود مكثفة لإعادة تأهيل أبراج خط حماة 2 — الرصافة بعد انهيار أربعة أبراج توتر\n\n#وزارة_الطاقة")))->toBe(['الرصافة']);
});

test('a ministry\'s own channel tells students a new date; what it explains, answers or praises is left out', function () {
    $read = fn (string $text): array => array_map(
        fn (array $story): array => [$story['title'], $story['reach'], $story['thing'], $story['state'], $story['audience']],
        app(PostReader::class)->read('SyMOHEASR', ['id' => 12684, 'told_at' => CarbonImmutable::parse('2026-08-16 21:15', 'Asia/Damascus'), 'text' => $text, 'address' => null]),
    );

    expect($read("تأجيل امتحانات الدورة التكميلية لطلاب المعاهد التقانية. \n\n#وزارة_التعليم_العالي_والبحث_العلمي"))->toBe([['تأجيل امتحانات الدورة التكميلية لطلاب المعاهد التقانية', 'country', 'uni', 'announced', 'edu']])
        ->and($read('ذروة التسجيل في مفاضلات القبول الجامعي والنقل والتحويل المماثل تعكس كفاءة البنية الرقمية الوطنية - وزارة التعليم العالي والبحث العلمي.'))->toBe([])
        ->and($read('ما هي الإجراءات المطلوبة للطالب الحاصل على شهادة ثانوية غير سورية، صادرة من تركيا أو غيرها من الدول، من أجل التسجيل في الجامعات السورية الحكومية أو الخاصة؟'))->toBe([])
        ->and($read('الجواب: تُصدر وزارة التعليم العالي والبحث العلمي تعليمات النقل والتحويل المماثل وغير المماثل عادةً بالتزامن مع صدور المفاضلة العامة، والمتوقع الإعلان عنها مطلع شهر أيلول.'))->toBe([]);
});
