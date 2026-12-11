import { useEffect, useMemo, useRef, useState } from 'react';
import {
    VEGETATION_CONDITION_META,
    type GharsVegetationProps,
    type VegetationData,
} from '@/Domain/ghars/ghars';
import { cn } from '@/Lib/utils';

export interface PixelInspection {
    classId: number;
    govId: string | null;
}

interface VegetationMapProps {
    mode: 'landcover' | 'condition';
    svgMap: GharsVegetationProps['svgMap'];
    rasterBox: GharsVegetationProps['rasterBox'];
    landCover: VegetationData['landCover'];
    currentCondition: VegetationData['currentCondition'];
    activeClasses: Set<number>;
    selectedGovId: string | null;
    onSelectGov: (govId: string) => void;
    inspectedPixel: PixelInspection | null;
    onInspectPixel: (pixel: PixelInspection | null) => void;
    onGridReadyChange?: (ready: boolean) => void;
}

function hexToRgb(hex: string): [number, number, number] {
    const clean = hex.replace('#', '');
    const num = Number.parseInt(clean, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function VegetationMap({
    mode,
    svgMap,
    rasterBox,
    landCover,
    currentCondition,
    activeClasses,
    selectedGovId,
    onSelectGov,
    inspectedPixel,
    onInspectPixel,
    onGridReadyChange,
}: VegetationMapProps) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const gridRef = useRef<Uint8Array | null>(null);
    const [gridStatus, setGridStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const [retryCount, setRetryCount] = useState(0);
    const gridReady = gridStatus === 'ready';

    const classRgb = useMemo(() => {
        const map = new Map<number, [number, number, number]>();
        for (const cls of landCover.classes) {
            map.set(cls.id, hexToRgb(cls.color));
        }
        return map;
    }, [landCover.classes]);

    const classById = useMemo(() => {
        const map = new Map<number, VegetationData['landCover']['classes'][number]>();
        for (const cls of landCover.classes) {
            map.set(cls.id, cls);
        }
        return map;
    }, [landCover.classes]);

    const govNameById = useMemo(() => {
        const map = new Map<string, string>();
        for (const s of svgMap.shapes) {
            map.set(s.id, s.name_ar);
        }
        return map;
    }, [svgMap.shapes]);

    // Load the grayscale class-ID grid once in the browser for instant class filtering & pixel lookup.
    useEffect(() => {
        if (mode !== 'landcover') return;
        let cancelled = false;
        setGridStatus('loading');
        onGridReadyChange?.(false);

        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            if (cancelled) return;
            const [w, h] = landCover.gridSize;
            const offscreen = document.createElement('canvas');
            offscreen.width = w;
            offscreen.height = h;
            const ctx = offscreen.getContext('2d');
            if (!ctx) {
                setGridStatus('error');
                onGridReadyChange?.(false);
                return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            const raw = ctx.getImageData(0, 0, w, h).data;
            const ids = new Uint8Array(w * h);
            for (let i = 0; i < ids.length; i += 1) {
                ids[i] = raw[i * 4];
            }
            gridRef.current = ids;
            setGridStatus('ready');
            onGridReadyChange?.(true);
        };
        img.onerror = () => {
            if (cancelled) return;
            gridRef.current = null;
            setGridStatus('error');
            onGridReadyChange?.(false);
        };
        img.src = retryCount > 0 ? `${landCover.gridUrl}?retry=${retryCount}` : landCover.gridUrl;
        return () => {
            cancelled = true;
        };
    }, [landCover.gridSize, landCover.gridUrl, mode, onGridReadyChange, retryCount]);

    // Redraw visible canvas whenever activeClasses or mode changes.
    useEffect(() => {
        if (mode !== 'landcover' || !gridReady || !gridRef.current || !canvasRef.current) return;
        const [w, h] = landCover.gridSize;
        const ctx = canvasRef.current.getContext('2d');
        if (!ctx) return;
        const imageData = ctx.createImageData(w, h);
        const out = imageData.data;
        const ids = gridRef.current;

        for (let i = 0; i < ids.length; i += 1) {
            const c = ids[i];
            if (c === 0 || !activeClasses.has(c)) continue;
            const rgb = classRgb.get(c);
            if (!rgb) continue;
            const idx = i * 4;
            out[idx] = rgb[0];
            out[idx + 1] = rgb[1];
            out[idx + 2] = rgb[2];
            out[idx + 3] = 230;
        }
        ctx.putImageData(imageData, 0, 0);
    }, [activeClasses, classRgb, gridReady, landCover.gridSize, mode]);

    const handleMapClick = (e: React.MouseEvent<SVGPathElement>, govId: string) => {
        onSelectGov(govId);
        if (mode !== 'landcover' || !gridRef.current || !canvasRef.current) return;

        const rect = canvasRef.current.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const [w, h] = landCover.gridSize;
        const px = Math.floor(((e.clientX - rect.left) / rect.width) * w);
        const py = Math.floor(((e.clientY - rect.top) / rect.height) * h);
        if (px < 0 || px >= w || py < 0 || py >= h) return;

        const classId = gridRef.current[py * w + px];
        if (classId > 0) {
            onInspectPixel({ classId, govId });
        } else {
            onInspectPixel(null);
        }
    };

    const rasterStyle = rasterBox
        ? {
              left: `${(rasterBox.x / svgMap.width) * 100}%`,
              top: `${(rasterBox.y / svgMap.height) * 100}%`,
              width: `${(rasterBox.width / svgMap.width) * 100}%`,
              height: `${(rasterBox.height / svgMap.height) * 100}%`,
          }
        : undefined;

    const inspectedClass = inspectedPixel ? classById.get(inspectedPixel.classId) : null;

    return (
        <div className="relative overflow-hidden rounded-2xl border border-border/70 bg-muted/20">
            <div
                className="relative mx-auto w-full"
                style={{ aspectRatio: `${svgMap.width} / ${svgMap.height}` }}
            >
                {mode === 'landcover' && rasterStyle && (
                    <div
                        className="pointer-events-none absolute"
                        style={rasterStyle}
                        aria-hidden="true"
                    >
                        {!gridReady && (
                            <img
                                src={landCover.imageUrl}
                                alt=""
                                className="h-full w-full object-fill opacity-90"
                            />
                        )}
                        <canvas
                            ref={canvasRef}
                            width={landCover.gridSize[0]}
                            height={landCover.gridSize[1]}
                            className={cn(
                                'h-full w-full object-fill transition-opacity duration-200',
                                gridReady ? 'opacity-100' : 'opacity-0',
                            )}
                        />
                    </div>
                )}

                <svg
                    viewBox={svgMap.viewBox}
                    className="relative z-10 h-full w-full select-none"
                    role="img"
                    aria-label={
                        mode === 'landcover'
                            ? 'خريطة الغطاء النباتي والأرضي في سوريا لعام 2024'
                            : 'خريطة الحالة الراهنة للغطاء النباتي في محافظات سوريا'
                    }
                >
                    <g>
                        {svgMap.shapes.map((shape) => {
                            const isSelected = selectedGovId === shape.id;
                            const cond = currentCondition.governorates[shape.id];
                            const condMeta = cond ? VEGETATION_CONDITION_META[cond.level] : null;
                            const fill =
                                mode === 'condition' && condMeta
                                    ? condMeta.color
                                    : 'transparent';

                            return (
                                <path
                                    key={shape.id}
                                    d={shape.path}
                                    fill={fill}
                                    fillOpacity={mode === 'condition' ? (isSelected ? 0.92 : 0.78) : 0.01}
                                    stroke="hsl(var(--foreground))"
                                    strokeOpacity={isSelected ? 0.95 : mode === 'landcover' ? 0.45 : 0.6}
                                    strokeWidth={isSelected ? 2.4 : 1.05}
                                    strokeLinejoin="round"
                                    tabIndex={0}
                                    role="button"
                                    aria-label={
                                        mode === 'condition' && condMeta
                                            ? `${shape.name_ar}: ${condMeta.labelAr}`
                                            : shape.name_ar
                                    }
                                    aria-pressed={isSelected}
                                    className="cursor-pointer transition-opacity focus:outline-none focus-visible:stroke-primary"
                                    onClick={(e) => handleMapClick(e, shape.id)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            onSelectGov(shape.id);
                                        }
                                    }}
                                />
                            );
                        })}
                    </g>

                    <g className="pointer-events-none">
                        {svgMap.shapes.map((shape) => {
                            const isSelected = selectedGovId === shape.id;
                            return (
                                <text
                                    key={`label-${shape.id}`}
                                    x={shape.label_x}
                                    y={shape.label_y}
                                    textAnchor="middle"
                                    dominantBaseline="central"
                                    fontSize={isSelected ? 11.5 : 9.5}
                                    fontWeight={isSelected ? 700 : 600}
                                    fill="hsl(var(--foreground))"
                                    stroke="hsl(var(--background))"
                                    strokeWidth={2.8}
                                    paintOrder="stroke"
                                >
                                    {shape.name_ar}
                                </text>
                            );
                        })}
                    </g>
                </svg>
            </div>

            {mode === 'landcover' && gridStatus === 'error' && (
                <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground"
                >
                    <span>
                        تعذّر تحميل شبكة التصفية التفاعلية؛ تُعرض الخريطة كنظرة عامة غير مفلترة دون فحص النقاط.
                    </span>
                    <button
                        type="button"
                        onClick={() => setRetryCount((c) => c + 1)}
                        className="font-semibold text-primary underline-offset-2 hover:underline"
                    >
                        إعادة المحاولة
                    </button>
                </div>
            )}

            {mode === 'landcover' && inspectedClass && (
                <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-card/95 px-4 py-2.5 text-xs"
                >
                    <div className="flex items-center gap-2">
                        <span
                            className="inline-block h-3 w-3 shrink-0 rounded-sm border border-foreground/20"
                            style={{ backgroundColor: inspectedClass.color }}
                            aria-hidden="true"
                        />
                        <span className="font-semibold text-foreground">
                            الموقع المحدد: {inspectedClass.nameAr}
                        </span>
                        {inspectedPixel?.govId && govNameById.get(inspectedPixel.govId) && (
                            <span className="text-muted-foreground">
                                ({govNameById.get(inspectedPixel.govId)})
                            </span>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => onInspectPixel(null)}
                        className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    >
                        إخفاء التحديد
                    </button>
                </div>
            )}
        </div>
    );
}
