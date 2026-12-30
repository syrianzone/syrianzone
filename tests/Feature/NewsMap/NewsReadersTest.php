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

/*
| What the review of these rules found, and what the first repair broke on the
| stored posts: real posts where there was one, else the shortest line that
| shows the fault.
*/
test('an opening that is only spoken of, or still to come, does not open the place', function () {
    $read = fn (string $channel, string $text, string $headline, array $places, array $governorates): ?array => app(HintedReader::class)->read($channel, $text, ['headline' => $headline, 'places' => $places, 'governorates' => $governorates, 'works' => true]);

    // a line that says what an opening is not tells no news at all
    expect($read('SyrGACA', 'الحصري: افتتاح الصالة الثانية ليس مشروعاً منفصلاً، بل جزء من خطة متكاملة لإعادة تأهيل وتحديث مطار دمشق الدولي، وتحسين مستوى الخدمات فيه', 'افتتاح الصالة الثانية في مطار دمشق الدولي', ['مطار دمشق الدولي', 'دمشق'], ['damascus', 'rif_damascus']))->toBeNull()
        ->and($read('DeirezZorGov1', "كهرباء دير الزور تبدأ بتركيب 800 جهاز إنارة شمسية في أحياء المدينة\n\n#محافظة_ديرالزور", 'تركيب 800 جهاز إنارة شمسية بدير الزور', ['حي الحويقة', 'دير الزور'], ['deir_ez_zor'])['act'])->toBe('begin')
        ->and($read('RDamascusGov1', "ضمن حملة \"ريفنا بيستاهل\" محافظة ريف دمشق تعمل على تركيب منظومة طاقة شمسية في مركز خدمة المواطن في منطقة الكسوة، لتسهيل الحصول المواطنين على أفضل الخدمات وتجنب انقطاع التيار الكهربائي أثناء أوقات الدوام الرسمي .\n\n#محافظة_ريف_دمشق", 'تركيب منظومة طاقة شمسية بمركز خدمة مواطن بالكسوة', ['الكسوة'], ['rif_damascus'])['act'])->toBe('begin')
        ->and($read('RDamascusGov1', "شارفت مراحل تأهيل وترميم \"مسجد الشكر\" الواقع على طريق دوما حرستا بالغوطة الشرقية على الانتهاء حيث تتم الأعمال من قبل المجتمع المحلي بالتعاون مع مديرية أوقاف ريف دمشق\n\n#محافظة_ريف_دمشق", 'انتهاء ترميم مسجد الشكر بالغوطة الشرقية', ['حرستا', 'الغوطة الشرقية', 'دوما'], ['rif_damascus'])['act'])->toBe('begin')
        // a minister who tells that the water is back tells news
        ->and($read('SyrMOfE', "السيد وزير الطاقة المهندس \"محمد البشير\" على حسابه في منصة X: \"بالتزامن مع الذكرى الثانية للتحرير، وبعد سنوات من الانقطاع، عادت المياه اليوم إلى خمس قرى في ريف حلب الجنوبي\".\n\n#وزارة_الطاقة", 'وزير الطاقة محمد البشير يعلن عودة المياه إلى خمس قرى في ريف حلب الجنوبي وافتتاح محطات مياه', ['كسيبية', 'تل حدية', 'ريف حلب الجنوبي'], ['aleppo'])['act'])->toBe('open');
});

test('what is expected, studied or only set out for is not open', function (string $text, string $headline) {
    $reading = app(HintedReader::class)->read('HomsGov1', $text, ['headline' => $headline, 'places' => ['تلبيسة'], 'governorates' => ['homs'], 'works' => true]);

    expect($reading['act'] ?? null)->not->toBe('open');
})->with([
    'words stand between' => ['من المتوقع أن يتم تشغيل بئر مياه الشرب في تلبيسة', 'تشغيل بئر مياه الشرب في تلبيسة'],
    'in the coming days' => ['سيتم خلال الأيام القادمة تشغيل بئر مياه الشرب في تلبيسة', 'تشغيل بئر مياه الشرب في تلبيسة'],
    'a study' => ['دراسة لإعادة تشغيل بئر مياه الشرب في تلبيسة', 'تشغيل بئر مياه الشرب في تلبيسة'],
    'whether it can be' => ['المحافظ يطلع على إمكانية إعادة تشغيل بئر مياه الشرب في تلبيسة', 'تشغيل بئر مياه الشرب في تلبيسة'],
    'works on houses set out' => ['انطلقت أعمال ترميم المنازل المتضررة في تلبيسة', 'انتهاء ترميم المنازل في تلبيسة'],
    'so does what they are built with' => ['وصلت مواد البناء إلى تلبيسة لترميم المنازل المتضررة', 'انتهاء ترميم المنازل في تلبيسة'],
]);

test('a place that began to serve is open, and families on their way are going home', function (string $channel, string $text, string $headline, array $places, array $governorates) {
    expect(app(HintedReader::class)->read($channel, $text, ['headline' => $headline, 'places' => $places, 'governorates' => $governorates, 'works' => true])['act'])->toBe('open');
})->with([
    'a crossing receives people' => ['SyrGABC', "بدأ منفذ العريضة الحدودي اليوم استقبال أهلنا السوريين العائدين إلى أرض الوطن قادمين من لبنان، وذلك في إطار الجهود المستمرة التي تبذلها الهيئة العامة للمنافذ والجمارك لتسهيل عودة المواطنين وتخفيف معاناتهم.\n\n#الهيئة_العامة_للمنافذ_والجمارك", 'افتتاح منفذ العريضة لاستقبال العائدين من لبنان', ['معبر العريضة', 'منفذ العريضة'], ['tartus']],
    'buses run' => ['AleppoGov1', "مديرية نقل حلب تبدأ تشغيل الحافلات المقدمة من بلدية غازي عنتاب ضمن اتفاقية التوأمة على خط الدائري الجنوبي لتخفيف الازدحام.\n\n#محافظة_حلب", 'تشغيل حافلات النقل المقدمة من بلدية غازي عنتاب في حلب لتخفيف الازدحام', ['حلب'], ['aleppo']],
    'water comes back' => ['HomsGov1', 'بدأت عودة المياه إلى أحياء تلبيسة بعد انقطاع دام أشهراً', 'عودة المياه إلى تلبيسة', ['تلبيسة'], ['homs']],
    'the first train leaves' => ['SyrGABC', "انطلق من مرفأ اللاذقية اليوم أول قطار شحن محمّل بالحبوب باتجاه مدينة حلب، في خطوةٍ تُعدّ الأولى من نوعها بعد انقطاع دام نحو خمسة عشر عاماً، وذلك في إطار الجهود المبذولة لإعادة تفعيل منظومة النقل السككي وربط المرافئ البحرية بالمراكز الاستهلاكية والإنتاجية في المحافظات.\n\n#الهيئة_العامة_للمنافذ_والجمارك", 'إعادة تفعيل قطار الشحن بين اللاذقية وحلب لتعزيز الأمن الغذائي', ['مرفأ اللاذقية', 'اللاذقية', 'حلب'], ['latakia', 'aleppo']],
    'a well gives water' => ['DaraaGov1', "لتزويد ما لا يقل عن 5000 نسمة في بلدة محجة في ريف درعا.. نجاح تجربة ضخ بئر مياه في البلدة ضمن حملة \"أبشري حوران\"\n\n#وزارة_الطاقة", 'نجاح ضخ بئر مياه في بلدة محجة بريف درعا لتزويد خمسة آلاف نسمة ضمن حملة أبشري حوران', ['سهل حوران', 'محجة'], ['daraa']],
    'families come home' => ['AleppoGov1', "وصلت صباح اليوم الثلاثاء نحو 400 عائلة من أهالي منطقة عفرين، كانت تقيم في محافظة الحسكة، إلى منازلها في ريف حلب بعد سنوات من النزوح.\n\nوكان في استقبال العائلات العائدة مسؤول منطقة عفرين خيرو العلي الداوود، في إطار الجهود المبذولة لإعادة الأهالي إلى مناطقهم وتهيئة الظروف اللازمة لاستقرارهم.\n\n#محافظة_حلب", 'عودة 400 عائلة من عفرين إلى ريف حلب بعد سنوات نزوح', ['عفرين', 'ريف حلب', 'الحسكة'], ['aleppo', 'hasakah']],
]);

test('what the channel says is finished, and each number it gives, is kept beside a hint', function () {
    $read = fn (string $text, string $headline, array $places = ['تلبيسة']): ?array => app(HintedReader::class)->read('HomsGov1', $text, ['headline' => $headline, 'places' => $places, 'governorates' => ['homs'], 'works' => true]);

    expect($read("جهود تطوير الإنارة في تلبيسة\nانتهت أعمال إنارة شوارع مدينة تلبيسة", 'انتهاء أعمال إنارة شوارع مدينة تلبيسة')['act'])->toBe('open')
        ->and($read("جهود تطوير الإنارة في تلبيسة\nتركيب 20 مصباحا و 30 مصباح إنارة في شوارع مدينة تلبيسة", 'تركيب 30 مصباح إنارة في مدينة تلبيسة')['num'])->toBe([30, 'lamp'])
        // 25 engineers met in the city: the road is in the town
        ->and(array_column($read('بدء تأهيل طريق تلبيسة الرئيسي بعد اجتماع 25 مهندسا في مدينة حمص مع مديرية الخدمات الفنية', 'بدء تأهيل طريق تلبيسة الرئيسي', ['تلبيسة', 'حمص'])['places'], 'name'))->toBe(['تلبيسة'])
        ->and(array_column($read('تركيب محولات كهرباء في تلبيسة، و12 محولة جديدة في مدينة حمص', 'تركيب محولات كهربائية في تلبيسة وحمص', ['تلبيسة', 'حمص'])['places'], 'name'))->toBe(['تلبيسة', 'حمص']);
});

test('an objection notice is for pupils when it, or the sentence after it, names them', function (string $text, bool $told) {
    expect(app(NoticeReader::class)->read($text) !== null)->toBe($told);
})->with([
    'the preparatory certificate' => ['التربية: فتح باب الاعتراض على أوراق الشهادة الإعدادية اعتباراً من يوم الأحد القادم', true],
    'without the name of the ministry' => ['فتح باب الاعتراض على أوراق الشهادة الإعدادية اعتباراً من يوم الأحد القادم', true],
    'the ninth class' => ['التربية: فتح باب الاعتراض على أوراق الصف التاسع اعتباراً من يوم الأحد القادم', true],
    'the ninth of the month is no class' => ['التربية: فتح باب الاعتراض لمدة ثلاثة أيام اعتباراً من يوم السبت التاسع من كانون الثاني', false],
    'nor is the ninth part of a survey' => ['إعلان نتائج المرحلة التاسعة من مسح الأمن الغذائي الأسري في سوريا لعام 2025', false],
    'pupils in the next sentence' => ["التربية: يُفتح باب الاعتراض لمدة ثلاثة أيام، اعتباراً من صباح يوم الأحد القادم.\nيشمل القرار طلاب الشهادة الثانوية العامة.", true],
    'teachers in the next sentence' => ["التربية: يُفتح باب الاعتراض لمدة ثلاثة أيام، اعتباراً من صباح يوم الأحد القادم.\nيشمل القرار المتقدمين إلى مسابقة تعيين معلمي المرحلة الثانوية.", false],
    'people who want to teach' => ["التربية: يُفتح باب الاعتراض لمدة ثلاثة أيام، اعتباراً من صباح يوم الأحد القادم.\nيشمل القرار المتقدمين لمهنة التدريس في المرحلة الثانوية.", false],
    'only the ministry in the next sentence' => ["التربية: يُفتح باب الاعتراض لمدة ثلاثة أيام، اعتباراً من صباح يوم الأحد القادم.\nتقدم الطلبات في مديريات التربية والتعليم.", false],
]);

test('«in the factories» is no village; «the village of the factories» is one', function () {
    $names = fn (string $text): array => array_column(app(GovernorateReader::class)->read($text, 'aleppo')['places'] ?? [], 'name');

    expect($names('بدء صيانة شبكة الكهرباء في المعامل'))->not->toContain('المعامل')
        ->and($names('بدء صيانة شبكة الكهرباء في قرية المعامل'))->toBe(['المعامل']);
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
    'the length, not the width of the pipe' => ['بأنابيب بولي إيثيلين قطر 60 سم وبطول 650 متراً', [650, 'm']],
    'a width is no length' => ['إسفلت طريق حيوي بطول 1 كم وعرض 12 متراً', null],
    'nor is what a well gives in an hour an amount' => ['تجربة بئر مزرعة الرماح بعمق 220 م، وغزارة 35 م³/سا لإرواء نحو 1500 نسمة', [1500, 'people']],
    'from one number to another, nobody can say which' => ['استبدال نحو 2000 إلى 2500 متر من شبكات الصرف الصحي', null],
    'nor between two' => ['بإنتاج يومي يتراوح بين 200 و 285 طناً من الدقيق', null],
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
