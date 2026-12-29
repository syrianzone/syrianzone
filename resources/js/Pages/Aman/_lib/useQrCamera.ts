import { useCallback, useEffect, useRef, useState } from 'react';

type CameraState = 'idle' | 'requesting' | 'scanning' | 'stopped' | 'insecure' | 'unsupported' | 'denied' | 'missing' | 'busy' | 'failed';

interface DetectedBarcode {
    rawValue?: string;
}

interface NativeBarcodeDetector {
    detect(image: ImageBitmapSource): Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorCtor {
    new (options?: { formats?: string[] }): NativeBarcodeDetector;
    getSupportedFormats?: () => Promise<string[]>;
}

const DECODE_SIZE = 384;
const SCAN_INTERVAL_MS = 180;

function cameraFailure(error: unknown): CameraState {
    if (!(error instanceof DOMException)) return 'failed';
    switch (error.name) {
        case 'NotAllowedError':
        case 'SecurityError':
            return 'denied';
        case 'NotFoundError':
        case 'OverconstrainedError':
            return 'missing';
        case 'NotReadableError':
        case 'AbortError':
            return 'busy';
        default:
            return 'failed';
    }
}

function stopTracks(stream: MediaStream) {
    for (const track of stream.getTracks()) track.stop();
}

async function createNativeQrDetector(): Promise<NativeBarcodeDetector | null> {
    const ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (typeof ctor !== 'function') return null;
    try {
        if (typeof ctor.getSupportedFormats === 'function') {
            const formats = await ctor.getSupportedFormats();
            if (!formats.includes('qr_code')) return null;
        }
        return new ctor({ formats: ['qr_code'] });
    } catch {
        return null;
    }
}

/** A camera session belongs to this document and only exists after a user gesture. */
export function useQrCamera(onDecode: (text: string) => void) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const guideRef = useRef<HTMLDivElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const timerRef = useRef<number | null>(null);
    const run = useRef(0);
    const [state, setState] = useState<CameraState>('idle');

    const release = useCallback(() => {
        run.current++;
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = null;
        if (streamRef.current) stopTracks(streamRef.current);
        streamRef.current = null;
        if (videoRef.current) videoRef.current.srcObject = null;
    }, []);

    const stop = useCallback(() => {
        release();
        setState('idle');
    }, [release]);

    useEffect(() => {
        function pauseWhenHidden() {
            if (document.hidden) stop();
        }
        document.addEventListener('visibilitychange', pauseWhenHidden);
        window.addEventListener('pagehide', stop);
        return () => {
            document.removeEventListener('visibilitychange', pauseWhenHidden);
            window.removeEventListener('pagehide', stop);
            release();
        };
    }, [release, stop]);

    async function start() {
        const video = videoRef.current;
        if (!window.isSecureContext) {
            setState('insecure');
            return;
        }
        if (window.self !== window.top || !video || !navigator.mediaDevices?.getUserMedia) {
            setState('unsupported');
            return;
        }

        release();
        const session = run.current;
        const active = () => session === run.current;
        const fail = (message: CameraState) => {
            if (active()) {
                release();
                setState(message);
            }
        };
        setState('requesting');

        let stream: MediaStream;
        try {
            // Initiate the request directly in the click handler, before loading any decoder.
            stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
            });
        } catch (error) {
            fail(cameraFailure(error));
            return;
        }

        if (!active()) {
            stopTracks(stream);
            return;
        }
        streamRef.current = stream;
        for (const track of stream.getVideoTracks()) {
            track.addEventListener('ended', () => fail('stopped'), { once: true });
        }
        video.srcObject = stream;

        try {
            // Prefer the browser's hardware-accelerated BarcodeDetector when available
            // so modern phones avoid downloading jsQR (127 KB) and avoid main-thread stalls.
            const [, nativeDetector] = await Promise.all([video.play(), createNativeQrDetector()]);
            if (!active()) return;

            let jsQrDecode: (typeof import('jsqr'))['default'] | null = null;
            if (!nativeDetector) {
                jsQrDecode = (await import('jsqr')).default;
                if (!active()) return;
            }

            const canvas = document.createElement('canvas');
            canvas.width = DECODE_SIZE;
            canvas.height = DECODE_SIZE;
            const context = canvas.getContext('2d', { willReadFrequently: !nativeDetector });
            if (!context) {
                fail('unsupported');
                return;
            }

            let detector = nativeDetector;
            let frameIndex = 0;

            setState('scanning');
            const scan = async () => {
                if (!active()) return;
                const { videoWidth, videoHeight, clientWidth, clientHeight } = video;
                const guideWidth = guideRef.current?.offsetWidth ?? 0;
                if (video.readyState >= 2 && videoWidth && videoHeight && clientWidth && clientHeight && guideWidth) {
                    // The video uses object-cover. Convert the visible guide back to camera pixels.
                    const scale = Math.max(clientWidth / videoWidth, clientHeight / videoHeight);
                    const side = Math.min(videoWidth, videoHeight, guideWidth / scale);
                    try {
                        context.drawImage(
                            video,
                            (videoWidth - side) / 2,
                            (videoHeight - side) / 2,
                            side,
                            side,
                            0,
                            0,
                            DECODE_SIZE,
                            DECODE_SIZE,
                        );

                        let decodedText: string | null = null;
                        if (detector) {
                            try {
                                const barcodes = await detector.detect(canvas);
                                if (!active()) return;
                                decodedText = barcodes.find(code => code.rawValue)?.rawValue ?? null;
                            } catch {
                                // Fall back to jsQR if the native detector fails at runtime.
                                detector = null;
                                jsQrDecode = (await import('jsqr')).default;
                                if (!active()) return;
                            }
                        }

                        if (!detector && jsQrDecode) {
                            const frame = context.getImageData(0, 0, DECODE_SIZE, DECODE_SIZE);
                            // Most QR codes are dark-on-light; probe inverted every 4th frame
                            // to nearly halve main-thread CPU cost on lower-end phones.
                            const inversionAttempts = frameIndex++ % 4 === 3 ? 'attemptBoth' : 'dontInvert';
                            const decoded = jsQrDecode(frame.data, frame.width, frame.height, { inversionAttempts });
                            decodedText = decoded?.data ?? null;
                        }

                        if (decodedText) {
                            stop();
                            onDecode(decodedText);
                            return;
                        }
                    } catch {
                        fail('failed');
                        return;
                    }
                }
                if (active()) {
                    timerRef.current = window.setTimeout(() => { void scan(); }, SCAN_INTERVAL_MS);
                }
            };
            void scan();
        } catch {
            fail('failed');
        }
    }

    return { videoRef, guideRef, state, start, stop };
}
