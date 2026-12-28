<?php

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Symfony\Component\HttpKernel\Exception\HttpException;

/*
|--------------------------------------------------------------------------
| The page of a request that failed
|--------------------------------------------------------------------------
|
| resources/views/errors/page.blade.php answers every failed page request
| except a missing page (NotFoundPageTest). It has to open while other parts
| are down, so it uses no database and no built asset.
|
*/

beforeEach(function () {
    config(['app.debug' => false]);
    Route::middleware('web')->any('/_fails/{code}', fn (int $code) => $code === 500 ? throw new RuntimeException('secret detail') : abort($code));
});

test('a failed page is in Arabic and offers a way on', function (int $code, string $title) {
    $response = $this->get("/_fails/{$code}?q=1")->assertStatus($code)
        ->assertSee($title)
        ->assertSee('العودة إلى الرئيسية')
        ->assertDontSee('secret detail');

    expect($response->getContent())
        ->toContain('<html lang="ar" dir="rtl">')
        ->not->toContain('<script');
})->with([
    'server error' => [500, 'حدث خلل في الموقع'],
    'maintenance' => [503, 'الموقع غير متاح الآن'],
    'expired' => [419, 'انتهت صلاحية الصفحة'],
    'too many requests' => [429, 'طلبات كثيرة في وقت قصير'],
    'forbidden' => [403, 'هذه الصفحة غير متاحة لك'],
    'any other refusal' => [410, 'تعذّر فتح هذه الصفحة'],
]);

test('reloading asks for the same page again', function () {
    $this->get('/_fails/503?q=1')->assertSee('href="/_fails/503?q=1"', false);
});

test('a failed form reloads the page it came from, and only one of ours', function () {
    $this->post('/_fails/419', [], ['referer' => 'http://localhost/polls?tab=open'])->assertSee('href="/polls?tab=open"', false);
    $this->post('/_fails/419', [], ['referer' => 'https://elsewhere.example/polls'])
        ->assertDontSee('elsewhere')
        ->assertDontSee('href="/polls"', false);
});

test('an address with two slashes does not lead to another site', function () {
    $html = view('errors.page', ['exception' => new HttpException(500)]);
    request()->server->set('REQUEST_URI', '//elsewhere.example/x');

    expect($html->render())->not->toContain('href="//');
});

test('the page asks the database nothing', function () {
    DB::enableQueryLog();
    view('errors.page', ['exception' => new HttpException(500)])->render();

    expect(DB::getQueryLog())->toBe([]);
});

test('an API failure stays JSON', function () {
    $this->getJson('/_fails/503')->assertStatus(503)->assertHeader('Content-Type', 'application/json');
});
