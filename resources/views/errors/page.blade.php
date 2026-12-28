{{--
    The page of a request that failed (4xx and 5xx; a missing page has its own,
    see App\Support\Errors\NotFoundPage). It must open when the rest is broken,
    so it stands alone: no Vite, no database, no script. The colours are the
    site's two default themes (`nili`, `nili-night` in resources/css/app.css).
    Laravel has views of its own for 401 to 503, so each of those codes has a file here.
    A visit inside the site opens it too: resources/js/Lib/failedVisit.ts.
--}}
@php
    $code = $exception->getStatusCode();
    [$title, $note] = match (true) {
        $code === 403 => ['هذه الصفحة غير متاحة لك', null],
        $code === 419 => ['انتهت صلاحية الصفحة', 'أعد تحميلها ثم حاول مجدداً.'],
        $code === 429 => ['طلبات كثيرة في وقت قصير', 'انتظر دقيقة ثم أعد التحميل.'],
        $code === 503 => ['الموقع غير متاح الآن', 'حاول مجدداً بعد دقائق.'],
        $code >= 500 => ['حدث خلل في الموقع', 'حاول مجدداً بعد قليل.'],
        default => ['تعذّر فتح هذه الصفحة', null],
    };
    // A failed form goes back to the page it was on, if that page is ours.
    $from = parse_url((string) request()->headers->get('referer'));
    $again = match (true) {
        request()->isMethod('GET') => request()->getRequestUri(),
        ($from['host'] ?? null) === request()->getHost() => ($from['path'] ?? '/').(isset($from['query']) ? '?'.$from['query'] : ''),
        default => '/',
    };
@endphp
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <meta name="robots" content="noindex">
    <title>{{ $title }} | Syrian Zone</title>
    <link rel="icon" type="image/svg+xml" href="/assets/favicon-v2.svg">
    <style>
        @font-face { font-family: Beiruti; src: url(/fonts/beiruti/Beiruti-VariableFont_wght.woff2) format('woff2'); font-weight: 200 900; font-display: swap; }
        :root { --background: 50 27.3% 95.7%; --foreground: 232 33.3% 13.5%; --muted-foreground: 231 19.6% 40%; --primary: 232 51.6% 42.2%; --primary-foreground: 50 27.3% 95.7%; --border: 49 14.7% 85.3%; }
        @media (prefers-color-scheme: dark) {
            :root { --background: 233 49.1% 10.8%; --foreground: 233 100% 96.7%; --muted-foreground: 232 44.2% 74.7%; --primary: 233 100% 78.8%; --primary-foreground: 233 49.1% 10.8%; --border: 232 42.4% 25.9%; }
        }
        body { margin: 0; min-height: 100svh; display: grid; place-items: center; background: hsl(var(--background)); color: hsl(var(--foreground)); font: 1rem/1.7 system-ui, sans-serif; text-align: center; }
        main { padding: 2rem 1.25rem; }
        h1 { margin: 0; font: 800 1.9rem/1.25 Beiruti, system-ui, sans-serif; word-spacing: 0.14em; }
        p { margin: 0.4rem 0 0; color: hsl(var(--muted-foreground)); }
        nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.6rem; margin-top: 1.5rem; }
        a { display: inline-flex; align-items: center; min-height: 2.75rem; padding: 0 1.1rem; border: 1px solid hsl(var(--border)); border-radius: 0.6rem; color: inherit; font-weight: 600; text-decoration: none; }
        a.main { border-color: transparent; background: hsl(var(--primary)); color: hsl(var(--primary-foreground)); }
        a:focus-visible { outline: 2px solid hsl(var(--primary)); outline-offset: 2px; }
    </style>
</head>
<body>
    <main>
        <h1>{{ $title }}</h1>
        @if ($note)
            <p>{{ $note }}</p>
        @endif
        <nav aria-label="ماذا بعد">
            @if ($code !== 403)
                <a class="main" href="{{ '/'.ltrim($again, '/') }}">إعادة تحميل الصفحة</a>
            @endif
            <a href="/">العودة إلى الرئيسية</a>
        </nav>
    </main>
</body>
</html>
