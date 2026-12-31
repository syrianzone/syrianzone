import cluster from 'node:cluster';
import http from 'node:http';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const bundlePath = process.argv[2] || '/var/www/html/bootstrap/ssr/ssr.js';
const requested = Number.parseInt(process.env.INERTIA_SSR_WORKERS || '', 10);
const workerCount = Number.isFinite(requested) && requested > 0
    ? requested
    : Math.min(4, Math.max(1, availableParallelism()));

const ogEnabled = process.env.OG_RENDER_ENABLED !== 'false';
const ogPort = Number.parseInt(process.env.OG_RENDER_PORT || '13715', 10);
const MAX_OG_BODY_BYTES = 16 * 1024 * 1024;

if (cluster.isPrimary) {
    let shuttingDown = false;

    const ogNote = ogEnabled && Number.isFinite(ogPort) && ogPort > 0
        ? ` + OG renderer on 127.0.0.1:${ogPort}`
        : '';
    console.log(`Starting Inertia SSR cluster (${workerCount} workers) -> ${bundlePath}${ogNote}`);

    for (let i = 0; i < workerCount; i += 1) {
        cluster.fork();
    }

    cluster.on('exit', (worker, code, signal) => {
        if (shuttingDown) return;
        console.error(`Inertia SSR worker ${worker.process.pid} exited (code=${code}, signal=${signal}); respawning...`);
        cluster.fork();
    });

    const shutdown = (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        for (const worker of Object.values(cluster.workers || {})) {
            worker?.kill(signal);
        }
        process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
} else {
    await import(pathToFileURL(bundlePath).href);

    if (ogEnabled && Number.isFinite(ogPort) && ogPort > 0) {
        // Resolve scripts/og/render.mjs relative to the app root (bundlePath is <root>/bootstrap/ssr/ssr.js).
        const appRoot = resolve(dirname(bundlePath), '..', '..');
        const ogModuleUrl = pathToFileURL(resolve(appRoot, 'scripts/og/render.mjs')).href;

        let ogReadyPromise = null;
        const loadOgRenderer = () => {
            if (!ogReadyPromise) {
                ogReadyPromise = (async () => {
                    const mod = await import(ogModuleUrl);
                    await mod.init();
                    return mod.renderCard;
                })().catch((err) => {
                    ogReadyPromise = null;
                    throw err;
                });
            }
            return ogReadyPromise;
        };

        const ogServer = http.createServer((req, res) => {
            if (req.method === 'GET' && req.url === '/health') {
                res.writeHead(200, { 'Content-Type': 'text/plain' });
                res.end('ok');
                return;
            }

            if (req.method !== 'POST' || req.url !== '/render') {
                res.writeHead(404, { 'Content-Type': 'text/plain' });
                res.end('not found');
                return;
            }

            const chunks = [];
            let size = 0;
            let tooLarge = false;

            req.on('data', (chunk) => {
                size += chunk.length;
                if (size > MAX_OG_BODY_BYTES) {
                    tooLarge = true;
                    res.writeHead(413, { 'Content-Type': 'text/plain' });
                    res.end('payload too large');
                    req.destroy();
                    return;
                }
                chunks.push(chunk);
            });

            req.on('end', async () => {
                if (tooLarge) return;
                try {
                    const model = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                    const renderCard = await loadOgRenderer();
                    const png = renderCard(model);
                    res.writeHead(200, {
                        'Content-Type': 'image/png',
                        'Content-Length': String(png.length),
                    });
                    res.end(png);
                } catch (err) {
                    console.error('OG render worker error:', err);
                    if (!res.headersSent) {
                        res.writeHead(500, { 'Content-Type': 'text/plain' });
                        res.end(err instanceof Error ? err.message : 'render failed');
                    }
                }
            });
        });

        ogServer.on('error', (err) => {
            console.error(`OG render listener error on 127.0.0.1:${ogPort} (Inertia SSR unaffected; PHP falls back to process spawn):`, err);
        });

        ogServer.listen(ogPort, '127.0.0.1');
    }
}
