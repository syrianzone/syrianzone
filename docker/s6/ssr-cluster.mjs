import cluster from 'node:cluster';
import { availableParallelism } from 'node:os';
import { pathToFileURL } from 'node:url';

const bundlePath = process.argv[2] || '/var/www/html/bootstrap/ssr/ssr.js';
const requested = Number.parseInt(process.env.INERTIA_SSR_WORKERS || '', 10);
const workerCount = Number.isFinite(requested) && requested > 0
    ? requested
    : Math.min(4, Math.max(1, availableParallelism()));

if (cluster.isPrimary) {
    let shuttingDown = false;

    console.log(`Starting Inertia SSR cluster (${workerCount} workers) -> ${bundlePath}`);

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
}
