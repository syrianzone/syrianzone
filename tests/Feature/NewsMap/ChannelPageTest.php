<?php

use App\Services\NewsMap\ChannelPage;
use Illuminate\Support\Facades\Http;

function channelPost(int $id, string $html): string
{
    return '<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message" data-post="sana_gov/'.$id.'">'
        .'<div class="tgme_widget_message_text js-message_reply_text">خبر سابق</div>'
        .'<div class="tgme_widget_message_text js-message_text" dir="auto">'.$html.'</div><time datetime="2026-12-25T20:31:00+00:00"></time></div></div>';
}

test('a page gives the posts after one, with their lines and address', function () {
    Http::fake(['t.me/s/sana_gov?after=10' => Http::response('<main>'.channelPost(10, 'قديم').channelPost(11, '<b>افتتاح &quot;طريق&quot;</b><br/><br/>التفاصيل: <a href="https://sana.sy/locals/2675311/">هنا</a>'))]);

    $posts = app(ChannelPage::class)->after('sana_gov', 10);

    expect($posts)->toHaveCount(1)
        ->and($posts[0]['id'])->toBe(11)
        ->and($posts[0]['text'])->toBe("افتتاح \"طريق\"\n\nالتفاصيل: هنا")
        ->and($posts[0]['address'])->toBe('https://sana.sy/locals/2675311/')
        ->and($posts[0]['told_at']->toIso8601String())->toBe('2026-12-25T20:31:00+00:00');
});

test('nothing newer is an answer; a page that changed shape is an error', function () {
    Http::fake(['*after=11' => Http::response('<div class="tme_no_messages_found">No posts found</div>'), '*after=12' => Http::response('<main>something new</main>'), '*after=13' => Http::response('', 302)]);
    $page = app(ChannelPage::class);

    expect($page->after('sana_gov', 11))->toBe([])
        ->and(fn () => $page->after('sana_gov', 12))->toThrow(RuntimeException::class, 'no posts')
        ->and(fn () => $page->after('sana_gov', 13))->toThrow(RuntimeException::class, 'HTTP 302');
});

test('posts whose words cannot be found are an error; a picture without words is not', function () {
    $renamed = str_replace('js-message_text', 'js-words', channelPost(11, 'افتتاح طريق'));
    $picture = str_replace('js-message_text', 'tgme_widget_message_photo_wrap', channelPost(12, ''));
    Http::fake(['*after=10' => Http::response(str_repeat($renamed, 3)), '*after=9' => Http::response(str_repeat($picture, 3))]);

    expect(fn () => app(ChannelPage::class)->after('sana_gov', 10))->toThrow(RuntimeException::class, 'no words')
        ->and(app(ChannelPage::class)->after('sana_gov', 9))->toHaveCount(3);
});
