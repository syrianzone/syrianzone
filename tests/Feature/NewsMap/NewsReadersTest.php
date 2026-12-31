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
