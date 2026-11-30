import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { Link } from '@inertiajs/react';
import { api as client, apiErrorMessage, API_V1, dataOf, type ApiEnvelope } from '@/Lib/api';
import { PopulationGroups, DATA_TYPES, DATA_TYPE_CONFIG, RainfallData, DataSource } from './types';
import {
    Layers, Info, ChevronLeft, ChevronRight, X, BarChart3, CheckSquare, Square, ExternalLink,
    CloudRain, RefreshCw, ThermometerSun, Wind, Droplets, Gauge,
    Activity, AlertTriangle, TrendingDown, TrendingUp, Calendar, Cloud, Navigation,
    History, Users, Heart, MapPin, Clock, Compass, Thermometer, Leaf
} from 'lucide-react';
import { GOVERNORATES, sortCitiesByOrder, getCanonicalGovernorateName, getGovernorateDatasetNameEn, getGovernoratePcode, type Governorate } from '@/Domain/geography/governorates';
import { buildLegend } from './utils/color-calculator';
import { useIsMobile } from '@/Lib/useIsMobile';
import { notify } from '@/Lib/notify';
import { weatherDescriptionAr } from '@/Domain/weather/weather';

/** `GET /atlas`: demographic figures by source, and rainfall by year. */
type AtlasMasterData = { groups: PopulationGroups; rainfall_data: RainfallData };
/** `GET /atlas/environment`: the report the environmental layer reads. */
type EnvironmentalData = { cities: Record<string, unknown> };

type DataType = typeof DATA_TYPES[keyof typeof DATA_TYPES];

const MapClient = lazy(() => import('./components/map/MapClient'));

const getWeatherIcon = (description: string) => {
    if (!description) return <ThermometerSun size={24} />;
    const desc = description.toLowerCase();
    if (desc.includes('rain') || desc.includes('drizzle')) return <CloudRain size={24} />;
    if (desc.includes('cloud') || desc.includes('overcast')) return <Cloud size={24} />;
    if (desc.includes('clear') || desc.includes('sun') || desc.includes('main')) return <ThermometerSun size={24} />;
    if (desc.includes('snow')) return <ThermometerSun size={24} />;
    return <ThermometerSun size={24} />;
};

const getWindDirection = (degrees: number) => {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return directions[Math.round(degrees / 45) % 8];
};

/** Keyboard and screen-reader route to the governorates the map makes clickable. */
function GovernoratePicker({ governorates, onSelect }: { governorates: Governorate[]; onSelect: (governorate: Governorate) => void }) {
    if (governorates.length === 0) return null;
    return (
        <ul aria-label="المحافظات" className="grid grid-cols-2 gap-2 w-full">
            {governorates.map(governorate => (
                <li key={governorate.id}>
                    <button
                        type="button"
                        onClick={() => onSelect(governorate)}
                        className="w-full rounded-md border border-border bg-muted/40 px-2 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {governorate.nameAr}
                    </button>
                </li>
            ))}
        </ul>
    );
}

const GOVERNORATES_BY_SORT_ORDER = GOVERNORATES.toSorted((a, b) => a.sortOrder - b.sortOrder);

export interface PopulationSummaryGovernorate {
    id: string;
    name_ar: string;
    dataset_name_en: string;
    value: number;
    url: string;
}

export interface PopulationAtlasInitialSummary {
    source_id: number;
    note: string | null;
    date: string | null;
    source_url: string | null;
    total: number;
    governorates: PopulationSummaryGovernorate[];
}

function buildInitialDataSource(summary: PopulationAtlasInitialSummary | null): DataSource | null {
    if (!summary || summary.governorates.length === 0) return null;

    const cities: Record<string, number> = {};
    for (const gov of summary.governorates) {
        cities[gov.name_ar] = gov.value;
    }

    return {
        source_id: summary.source_id,
        source_url: summary.source_url ?? '',
        date: summary.date ?? '',
        note: summary.note ?? 'سكان المحافظات',
        cities,
    };
}

export default function PopulationClient({
    initialSummary = null,
}: {
    initialSummary?: PopulationAtlasInitialSummary | null;
}) {
    const initialSource = useMemo(() => buildInitialDataSource(initialSummary), [initialSummary]);
    const isMobile = useIsMobile();
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);

    const [geoJsonData, setGeoJsonData] = useState<unknown>(null);
    const [currentDataType, setCurrentDataType] = useState<DataType>(DATA_TYPES.POPULATION);
    const [currentSourceId, setCurrentSourceId] = useState<number | null>(() => initialSource?.source_id ?? null);
    const [isPanelOpen, setIsPanelOpen] = useState<boolean>(() => !isMobile);

    const [selectedProvinces, setSelectedProvinces] = useState<string[]>([]);

    const [selectedRainfallProvince, setSelectedRainfallProvince] = useState<{ name: string, data: any[] } | null>(null);
    const [selectedEnvProvince, setSelectedEnvProvince] = useState<{ name: string, data: any } | null>(null);

    const [rainfallData, setRainfallData] = useState<RainfallData>({});
    const [environmentalData, setEnvironmentalData] = useState<any>(null);

    const [livePopulationData, setLivePopulationData] = useState<PopulationGroups>(() => ({
        population: initialSource ? [initialSource] : [],
        idp: [],
        idp_returnees: [],
        rainfall: [],
        environmental: []
    }));
    const [isLoading, setIsLoading] = useState<boolean>(() => initialSource === null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        fetch('/assets/population/syr_admin1_opt.geojson', {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        })
            .then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            })
            .then(data => setGeoJsonData(data))
            // The governorate polygons are the atlas's map: without them the page
            // renders its panels over an empty canvas, so say so instead of logging.
            .catch(err => {
                if (controller.signal.aborted) return;
                notify.error(apiErrorMessage(err, 'تعذّر تحميل خريطة المحافظات'));
            });
        return () => controller.abort();
    }, []);

    useEffect(() => {
        let active = true;

        // The climate report only feeds the environmental layer: fetch it in
        // parallel and let the atlas render as soon as the master data lands.
        // `dataOf`: during a deploy the previous release may still answer the
        // bare report, without `data`.
        client.get<ApiEnvelope<EnvironmentalData> | EnvironmentalData>(`${API_V1}/atlas/environment`)
            .then(res => { if (active) setEnvironmentalData(dataOf(res)); })
            .catch(err => { if (active) notify.error(apiErrorMessage(err, 'تعذّر تحميل البيانات البيئية')); });

        client.get<ApiEnvelope<AtlasMasterData> | AtlasMasterData>(`${API_V1}/atlas`)
            .then(res => {
                if (!active) return;
                const masterData = dataOf(res);
                setLivePopulationData(masterData.groups);
                setRainfallData(masterData.rainfall_data);
            })
            .catch(err => {
                if (!active) return;
                const message = apiErrorMessage(err, 'تعذّر تحميل بيانات الأطلس السكاني، حاول مجدداً لاحقاً.');
                if (initialSource !== null) {
                    notify.error(message);
                } else {
                    setError(message);
                }
            })
            .finally(() => {
                if (active) setIsLoading(false);
            });

        return () => { active = false; };
    }, [initialSource]);

    // Rainfall is a single layer with no source rows, so it has no selected source.
    useEffect(() => {
        const sources = currentDataType === DATA_TYPES.RAINFALL ? null : livePopulationData[currentDataType];
        setCurrentSourceId((prev) => {
            if (!sources || sources.length === 0) return null;
            if (prev !== null && sources.some((s) => s.source_id === prev)) return prev;
            return sources[0].source_id;
        });
    }, [currentDataType, livePopulationData]);

    useEffect(() => {
        // The panel is open by default where it fits beside the map.
        setIsPanelOpen(!isMobile);
    }, [isMobile]);

    const currentSource = useMemo(() => {
        if (currentDataType === DATA_TYPES.RAINFALL) return null;
        const sources = livePopulationData[currentDataType];
        if (!sources || sources.length === 0) return null;
        return sources.find(s => s.source_id === currentSourceId);
    }, [livePopulationData, currentDataType, currentSourceId]);

    const populationData = currentSource ? currentSource.cities : null;
    const config = DATA_TYPE_CONFIG[currentDataType as keyof typeof DATA_TYPE_CONFIG];

    const dynamicThresholds = useMemo(() => {
        if (currentDataType === DATA_TYPES.RAINFALL || currentDataType === DATA_TYPES.ENVIRONMENTAL) return config.thresholds;
        if (!populationData) return config.thresholds;

        const values = Object.values(populationData).filter(v => v > 0);
        if (values.length === 0) return config.thresholds;

        const max = Math.max(...values);
        return [Math.floor(max * 0.1), Math.floor(max * 0.4), Math.floor(max * 0.7)];
    }, [populationData, config.thresholds, currentDataType]);

    const toggleProvinceSelection = (province: string) => {
        setSelectedProvinces(prev => {
            if (prev.includes(province)) return prev.filter(p => p !== province);
            if (prev.length < 2) return [...prev, province];
            return [prev[1], province];
        });
    };

    const getProvinceStats = (provinceName: string) => {
        const stats: any = {};
        Object.values(DATA_TYPES).forEach(type => {
            if (type === DATA_TYPES.RAINFALL || type === DATA_TYPES.ENVIRONMENTAL) return;

            let source;
            if (type === currentDataType && currentSource) {
                source = currentSource;
            } else {
                source = livePopulationData[type]?.[0];
            }
            if (source) {
                stats[type] = source.cities[provinceName] ?? 0;
            } else {
                stats[type] = 0;
            }
        });
        return stats;
    };

    const showRainfallProvince = (nameAr: string, data: any[]) => {
        setSelectedRainfallProvince({ name: nameAr, data });
        if (isMobile) setIsPanelOpen(true);
    };

    const envCityData = (nameAr: string, rawName: string = nameAr) => {
        const cities = environmentalData?.cities;
        if (!cities) return undefined;
        return cities[nameAr] || cities[getGovernorateDatasetNameEn(nameAr)] || cities[rawName];
    };

    const showEnvProvince = (nameAr: string, data: any) => {
        setSelectedEnvProvince({ name: nameAr, data });
        setIsPanelOpen(true);
    };

    const comparisonData = useMemo(() => {
        if (selectedProvinces.length !== 2) return null;
        return {
            p1: { name: selectedProvinces[0], stats: getProvinceStats(selectedProvinces[0]) },
            p2: { name: selectedProvinces[1], stats: getProvinceStats(selectedProvinces[1]) }
        };
    }, [selectedProvinces, livePopulationData, currentDataType, currentSource]);

    const showComparison = !!comparisonData && currentDataType !== DATA_TYPES.RAINFALL && currentDataType !== DATA_TYPES.ENVIRONMENTAL;
    const comparisonHeadingRef = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        // The overlay appears away from the list that triggered it; move focus there.
        if (showComparison) comparisonHeadingRef.current?.focus();
    }, [showComparison]);

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center h-[calc(100vh-var(--sz-navbar-h))] bg-background text-foreground gap-6">
                {/* The loaded view has its own heading; without this one the page
                    the server sends, which is this state, has none. */}
                <h1 className="sr-only">أطلس سوريا التفاعلي</h1>
                <div className="relative">
                    <div className="w-20 h-20 rounded-full border-4 border-primary/20 border-t-primary animate-spin"></div>
                    <div className="absolute inset-0 flex items-center justify-center">
                        <Layers className="text-primary" size={28} />
                    </div>
                </div>
                <div className="text-center">
                    <h2 className="text-xl font-bold mb-1">جاري تحميل بيانات الأطلس</h2>
                    <p className="text-sm text-muted-foreground">قد يستغرق هذا بضع ثوان...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex flex-col items-center justify-center h-[calc(100vh-var(--sz-navbar-h))] bg-background text-foreground gap-6 px-4">
                <h1 className="sr-only">أطلس سوريا التفاعلي</h1>
                <div className="text-center max-w-md">
                    <div className="text-red-500 mb-4">
                        <AlertTriangle size={64} />
                    </div>
                    <h2 className="text-2xl font-bold mb-2 text-foreground">خطأ في تحميل البيانات</h2>
                    <p className="text-muted-foreground mb-6">{error}</p>
                    <button
                        onClick={() => window.location.reload()}
                        className="flex items-center justify-center gap-2 bg-primary text-primary-foreground hover:bg-primary/90 px-6 py-3 rounded-lg font-medium transition-colors"
                    >
                        <RefreshCw size={20} />
                        إعادة المحاولة
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="isolate z-0 flex flex-col h-[calc(100vh-var(--sz-navbar-h))] overflow-hidden relative bg-background text-foreground" dir="rtl">

            {showComparison && comparisonData && (
                <div role="region" aria-labelledby="population-comparison-heading" className="absolute top-20 left-1/2 transform -translate-x-1/2 z-[1100] w-[90%] max-w-2xl max-h-[calc(100%-6rem)] overflow-y-auto bg-card border-2 border-primary rounded-xl shadow-2xl animate-in zoom-in-95 duration-200">
                    <div className="flex justify-between items-center p-4 border-b border-border">
                        <h2 id="population-comparison-heading" ref={comparisonHeadingRef} tabIndex={-1} className="text-lg font-bold flex items-center gap-2 focus:outline-none">
                            <BarChart3 className="text-primary" size={20} aria-hidden="true" />
                            مقارنة المحافظات
                        </h2>
                        <button type="button" aria-label="إغلاق المقارنة" onClick={() => setSelectedProvinces([])} className="p-1 hover:bg-muted rounded-full transition-colors">
                            <X size={20} aria-hidden="true" />
                        </button>
                    </div>
                    <div className="p-6">
                        <div className="grid grid-cols-3 gap-4 mb-8">
                            <div className="text-center font-bold text-lg text-primary truncate">{getCanonicalGovernorateName(comparisonData.p1.name)}</div>
                            <div className="text-center text-muted-foreground text-sm self-center">مقابل</div>
                            <div className="text-center font-bold text-lg text-primary truncate">{getCanonicalGovernorateName(comparisonData.p2.name)}</div>
                        </div>

                        <div className="space-y-8">
                            {Object.values(DATA_TYPES).filter(t => t !== DATA_TYPES.RAINFALL && t !== DATA_TYPES.ENVIRONMENTAL).map(type => {
                                const v1 = comparisonData.p1.stats[type];
                                const v2 = comparisonData.p2.stats[type];
                                const max = Math.max(v1, v2, 1);
                                const label = DATA_TYPE_CONFIG[type as keyof typeof DATA_TYPE_CONFIG].labelAr;

                                return (
                                    <div key={type} className="space-y-2">
                                        <div className="flex justify-between text-xs font-medium mb-1 px-1">
                                            <span>{v1.toLocaleString()}</span>
                                            <span className="text-muted-foreground">{label}</span>
                                            <span>{v2.toLocaleString()}</span>
                                        </div>
                                        <div className="flex h-4 w-full gap-1 bg-muted rounded-full overflow-hidden">
                                            <div className="flex justify-end w-1/2">
                                                <div
                                                    className="h-full bg-primary transition-all duration-500 rounded-r-full"
                                                    style={{ width: `${(v1 / max) * 100}%` }}
                                                />
                                            </div>
                                            <div className="flex justify-start w-1/2">
                                                <div
                                                    className="h-full bg-primary/60 transition-all duration-500 rounded-l-full"
                                                    style={{ width: `${(v2 / max) * 100}%` }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            <div className="absolute top-4 end-4 z-[400] pointer-events-none">
                <div className="bg-card/90 backdrop-blur p-3 rounded-lg shadow-lg border border-border pointer-events-auto max-w-xs">
                    <h1 className="text-base font-bold text-foreground mb-0.5">أطلس سوريا</h1>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                        {currentDataType === DATA_TYPES.RAINFALL
                            ? 'بيانات الهطولات المطرية السنوية (2021–2025)'
                            : currentDataType === DATA_TYPES.ENVIRONMENTAL
                                ? 'بيانات المناخ وجودة الهواء'
                                : 'خريطة تفاعلية للبيانات السكانية والإنسانية'}
                    </p>
                    <p className="text-[10px] text-muted-foreground/60 mt-1">اسحب للتنقل • التمرير للتكبير</p>
                </div>
            </div>

            <div className="flex-grow relative z-0">
                {mounted ? (
                    <Suspense fallback={<div className="h-full w-full flex items-center justify-center bg-card text-muted-foreground">جاري تحميل الخريطة...</div>}>
                        <MapClient
                            geoJsonData={geoJsonData}
                            populationData={populationData}
                            rainfallData={rainfallData}
                            environmentalData={environmentalData}
                            currentDataType={currentDataType}
                            currentSourceId={currentSourceId}
                            customThresholds={dynamicThresholds}
                            onFeatureClick={(feature) => {
                                const name = feature.properties.province_name || feature.properties.ADM2_AR || feature.properties.ADM1_AR || feature.properties.Name;
                                const nameAr = getCanonicalGovernorateName(name);

                                if (currentDataType === DATA_TYPES.RAINFALL) {
                                    const props = feature.properties;
                                    const codeKeys = ['ADM1_PCODE', 'ADM2_PCODE', 'admin1Pcode', 'admin2Pcode', 'code', 'id', 'PCODE'];
                                    let rData = null;

                                    for (const key of codeKeys) {
                                        if (props[key] && rainfallData[props[key]]) {
                                            rData = rainfallData[props[key]];
                                            break;
                                        }
                                    }

                                    if (!rData) {
                                        const nameKeys = ['province_name', 'ADM1_EN', 'ADM1_AR', 'name', 'Name', 'NAME', 'admin1Name_en'];
                                        for (const key of nameKeys) {
                                            if (props[key]) {
                                                const mappedCode = getGovernoratePcode(props[key]);
                                                if (mappedCode && rainfallData[mappedCode]) {
                                                    rData = rainfallData[mappedCode];
                                                    break;
                                                }
                                            }
                                        }
                                    }

                                    if (rData) showRainfallProvince(nameAr, rData);
                                }

                                else if (currentDataType === DATA_TYPES.ENVIRONMENTAL) {
                                    const data = envCityData(nameAr, name);
                                    if (data) showEnvProvince(nameAr, data);
                                }
                            }}
                        />
                    </Suspense>
                ) : (
                    <div className="h-full w-full flex items-center justify-center bg-card text-muted-foreground">جاري تحميل الخريطة...</div>
                )}

                <div className="absolute bottom-6 end-20 z-[400] bg-card/90 backdrop-blur p-3 rounded-lg shadow-lg border border-border text-sm min-w-[150px]">
                    <h2 className="font-bold mb-2 text-foreground flex items-center gap-2">
                        {currentDataType === DATA_TYPES.RAINFALL && <CloudRain size={16} className="text-primary" />}
                        {currentDataType === DATA_TYPES.ENVIRONMENTAL && <ThermometerSun size={16} className="text-primary" />}
                        {config.labelAr}
                    </h2>
                    <div className="space-y-1.5">
                        {buildLegend(currentDataType, dynamicThresholds)
                            .map((item: { label: string; color: string }, idx: number) => (
                            <div key={idx} className="flex items-center gap-2">
                                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }}></span>
                                <span className="text-muted-foreground text-xs">{item.label}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <div className={`absolute top-0 start-0 bottom-0 z-[500] w-full sm:w-80 bg-card border-e border-border shadow-2xl transform transition-transform duration-300 ease-in-out flex flex-col ${isPanelOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full'}`}>
                <button aria-label={isPanelOpen ? 'إغلاق اللوحة' : 'فتح اللوحة'} onClick={() => setIsPanelOpen(!isPanelOpen)} className="absolute -end-10 top-1/2 transform -translate-y-1/2 w-10 h-16 bg-card text-primary rounded-e-lg shadow-md flex items-center justify-center hover:bg-accent border-y border-e border-border transition-colors" title={isPanelOpen ? 'إغلاق اللوحة' : 'فتح اللوحة'}>
                    {isPanelOpen ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
                </button>

                {/* The toggle above stays reachable; the panel body is off-screen when closed. */}
                <div className="p-4 border-b border-border bg-card" inert={!isPanelOpen}>
                    <div className="flex justify-between items-center mb-4">
                        <h2 className="text-lg font-bold text-foreground flex items-center gap-2"><Layers size={18} /> البيانات</h2>
                        <button aria-label="إغلاق" onClick={() => setIsPanelOpen(false)} className="md:hidden p-1 hover:bg-muted rounded-full transition-colors text-muted-foreground" title="إغلاق">
                            <X size={18} />
                        </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 p-1">
                        {Object.values(DATA_TYPES).map(type => (
                            <button
                                key={type}
                                type="button"
                                aria-pressed={currentDataType === type}
                                onClick={() => {
                                    setCurrentDataType(type);
                                    if (type === DATA_TYPES.RAINFALL) {
                                        setSelectedProvinces([]);
                                    } else {
                                        setSelectedRainfallProvince(null);
                                        setSelectedEnvProvince(null);
                                    }
                                }}
                                className={`py-2 px-3 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-2 border
                                    ${currentDataType === type
                                        ? 'bg-primary/10 text-primary border-primary/20 shadow-sm'
                                        : 'bg-muted/50 text-muted-foreground border-transparent hover:bg-muted hover:text-foreground'}`}
                            >
                                {type === DATA_TYPES.RAINFALL && <CloudRain size={14} />}
                                {type === DATA_TYPES.ENVIRONMENTAL && <ThermometerSun size={14} />}
                                {DATA_TYPE_CONFIG[type as keyof typeof DATA_TYPE_CONFIG].labelAr}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-card" inert={!isPanelOpen}>

                    {currentDataType === DATA_TYPES.RAINFALL ? (
                        <div className="flex flex-col h-full">
                            {selectedRainfallProvince ? (
                                <div className="space-y-6 animate-in fade-in slide-in-from-start-4 duration-300">
                                    <div className="flex justify-between items-start">
                                        <div>
                                            <h2 className="text-xl font-bold text-foreground">{selectedRainfallProvince.name}</h2>
                                            <p className="text-xs text-muted-foreground mt-1">تفاصيل الهطولات المطرية السنوية</p>
                                        </div>
                                        <button type="button" aria-label="إغلاق" onClick={() => setSelectedRainfallProvince(null)} className="p-1 hover:bg-muted rounded-md transition-colors text-muted-foreground"><X size={18} aria-hidden="true" /></button>
                                    </div>
                                    <div className="grid grid-cols-1 gap-3">
                                        {selectedRainfallProvince.data.toSorted((a, b) => b.year - a.year).map((item, idx) => (
                                            <div key={idx} className="bg-muted/40 p-3 rounded-lg border border-border/50 flex justify-between items-center group hover:bg-muted/60 transition-colors">
                                                <div className="flex flex-col">
                                                    <span className="text-xs text-muted-foreground">السنة</span>
                                                    <span className="font-bold text-lg">{item.year}</span>
                                                </div>
                                                <div className="flex gap-6">
                                                    <div className="flex flex-col items-end">
                                                        <span className="text-[10px] text-muted-foreground">الهطول (ملم)</span>
                                                        <span className="font-mono font-bold text-cyan-700 dark:text-cyan-400">{item.rainfall.toFixed(1)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center text-center h-full text-muted-foreground py-10 px-4">
                                    <CloudRain className="opacity-50 mb-4" size={48} />
                                    <h2 className="font-bold text-foreground mb-2">خريطة الأمطار</h2>
                                    <p className="text-sm leading-relaxed mb-6">اختر محافظة من الخريطة أو من القائمة لعرض إحصائيات الأمطار التاريخية والمتوسط السنوي.</p>
                                    <GovernoratePicker
                                        governorates={GOVERNORATES_BY_SORT_ORDER.filter(g => rainfallData[g.pcode])}
                                        onSelect={g => showRainfallProvince(g.nameAr, rainfallData[g.pcode])}
                                    />
                                </div>
                            )}
                        </div>
                    ) : currentDataType === DATA_TYPES.ENVIRONMENTAL ? (
                        <div className="flex flex-col h-full">
                            {selectedEnvProvince ? (
                                <div className="space-y-4 animate-in fade-in slide-in-from-start-4 duration-300">
                                    <div className="relative overflow-hidden rounded-xl p-4 bg-gradient-to-br from-sky-500/20 via-cyan-500/10 to-emerald-500/20 border border-sky-500/20">
                                        <div className="absolute top-2 left-2 opacity-20">
                                            {getWeatherIcon(selectedEnvProvince.data.current_conditions?.weather_description ?? '')}
                                        </div>
                                        <div className="flex justify-between items-start relative z-10">
                                            <div>
                                                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                                                    {getWeatherIcon(selectedEnvProvince.data.current_conditions?.weather_description ?? '')}
                                                    {selectedEnvProvince.name}
                                                </h2>
                                                <div className="flex items-center gap-2 mt-1">
                                                    <MapPin size={12} className="text-muted-foreground" />
                                                    <span className="text-xs text-muted-foreground">
                                                        {selectedEnvProvince.data.coordinates.latitude.toFixed(2)}°N, {selectedEnvProvince.data.coordinates.longitude.toFixed(2)}°E
                                                    </span>
                                                </div>
                                                {selectedEnvProvince.data.population && (
                                                    <div className="flex items-center gap-1 mt-1 text-xs text-muted-foreground">
                                                        <span>السكان: </span>
                                                        <span className="font-semibold text-foreground">{selectedEnvProvince.data.population.toLocaleString()}</span>
                                                    </div>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                aria-label="إغلاق"
                                                onClick={() => setSelectedEnvProvince(null)}
                                                className="p-1.5 hover:bg-muted/50 rounded-lg transition-colors text-muted-foreground backdrop-blur-sm"
                                            >
                                                <X size={18} />
                                            </button>
                                        </div>
                                        <div className="mt-3 text-center">
                                            <span className="text-4xl font-bold bg-gradient-to-r from-orange-400 to-red-500 bg-clip-text text-transparent">
                                                {selectedEnvProvince.data.current_conditions?.temperature_celsius ?? '—'}°C
                                            </span>
                                            <p className="text-xs text-muted-foreground mt-1">
                                                المحسوسة {selectedEnvProvince.data.current_conditions?.feels_like_celsius ?? '—'}°C
                                            </p>
                                            <p className="text-sm text-foreground/80 mt-1">
                                                {selectedEnvProvince.data.current_conditions?.weather_description
                                                    ? weatherDescriptionAr(selectedEnvProvince.data.current_conditions.weather_description)
                                                    : ''}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="bg-gradient-to-r from-indigo-500/10 to-purple-500/10 rounded-lg p-3 border border-indigo-500/20">
                                        <h2 className="text-sm font-bold mb-2 flex items-center gap-2 text-foreground">
                                            <Calendar size={14} className="text-indigo-400" />
                                            توقعات الغد
                                        </h2>
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <div className="text-center">
                                                    <TrendingUp size={14} className="mx-auto text-red-400 mb-1" />
                                                    <span className="text-lg font-bold text-red-700 dark:text-red-400">
                                                        {selectedEnvProvince.data.daily_forecast_summary?.tomorrow_max_temp_c ?? '—'}°
                                                    </span>
                                                    <p className="text-[10px] text-muted-foreground">القصوى</p>
                                                </div>
                                                <div className="h-8 w-px bg-border/50"></div>
                                                <div className="text-center">
                                                    <TrendingDown size={14} className="mx-auto text-blue-400 mb-1" />
                                                    <span className="text-lg font-bold text-blue-700 dark:text-blue-400">
                                                        {selectedEnvProvince.data.daily_forecast_summary?.tomorrow_min_temp_c ?? '—'}°
                                                    </span>
                                                    <p className="text-[10px] text-muted-foreground">الدنيا</p>
                                                </div>
                                            </div>
                                            <div className="text-center">
                                                <CloudRain size={16} className="mx-auto text-cyan-400 mb-1" />
                                                <span className="text-sm font-bold text-cyan-700 dark:text-cyan-400">
                                                    {selectedEnvProvince.data.daily_forecast_summary?.tomorrow_precipitation_mm ?? '—'} ملم
                                                </span>
                                                <p className="text-[10px] text-muted-foreground">الهطول المتوقع</p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="bg-muted/30 rounded-lg p-3 border border-border/50">
                                        <h2 className="text-sm font-bold mb-3 flex items-center gap-2 text-foreground">
                                            <Thermometer size={16} className="text-orange-500" />
                                            الحالة الجوية
                                        </h2>
                                        <div className="grid grid-cols-2 gap-2">
                                            <div className="bg-card/80 backdrop-blur-sm p-2.5 rounded-lg border border-border/30 hover:border-orange-500/30 transition-colors group">
                                                <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
                                                    <Thermometer size={12} className="group-hover:text-orange-400 transition-colors" /> درجة الحرارة
                                                </div>
                                                <span className="text-lg font-bold">{selectedEnvProvince.data.current_conditions?.temperature_celsius ?? '—'}°C</span>
                                                <p className="text-[10px] text-muted-foreground">المحسوسة: {selectedEnvProvince.data.current_conditions?.feels_like_celsius ?? '—'}°</p>
                                            </div>
                                            <div className="bg-card/80 backdrop-blur-sm p-2.5 rounded-lg border border-border/30 hover:border-blue-500/30 transition-colors group">
                                                <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
                                                    <Droplets size={12} className="group-hover:text-blue-400 transition-colors" /> الرطوبة
                                                </div>
                                                <span className="text-lg font-bold">{selectedEnvProvince.data.current_conditions?.humidity_percent ?? '—'}%</span>
                                                <div className="mt-1 h-1 bg-muted rounded-full overflow-hidden">
                                                    <div className="h-full bg-gradient-to-l from-blue-400 to-cyan-400 transition-all duration-500" style={{ width: `${selectedEnvProvince.data.current_conditions?.humidity_percent ?? 0}%` }}></div>
                                                </div>
                                            </div>
                                            <div className="bg-card/80 backdrop-blur-sm p-2.5 rounded-lg border border-border/30 hover:border-slate-500/30 transition-colors group">
                                                <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
                                                    <Wind size={12} className="group-hover:text-slate-400 transition-colors" /> الرياح
                                                </div>
                                                <span className="text-lg font-bold">{selectedEnvProvince.data.current_conditions?.wind_speed_kmh ?? '—'}</span>
                                                <span className="text-xs text-muted-foreground ms-1">كم/س</span>
                                                <div className="flex items-center gap-1 mt-1">
                                                    <Compass size={10} className="text-slate-400" style={{ transform: `rotate(${selectedEnvProvince.data.current_conditions?.wind_direction_degrees ?? 0}deg)` }} />
                                                    <span className="text-[10px] text-muted-foreground">{getWindDirection(selectedEnvProvince.data.current_conditions?.wind_direction_degrees ?? 0)}</span>
                                                </div>
                                            </div>
                                            <div className="bg-card/80 backdrop-blur-sm p-2.5 rounded-lg border border-border/30 hover:border-purple-500/30 transition-colors group">
                                                <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
                                                    <Gauge size={12} className="group-hover:text-purple-400 transition-colors" /> الضغط الجوي
                                                </div>
                                                <span className="text-lg font-bold">{selectedEnvProvince.data.current_conditions?.pressure_msl_hpa?.toFixed(0) ?? '—'}</span>
                                                <span className="text-[10px] text-muted-foreground ms-1">hPa</span>
                                            </div>
                                            <div className="bg-card/80 backdrop-blur-sm p-2.5 rounded-lg border border-border/30 hover:border-sky-500/30 transition-colors group">
                                                <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
                                                    <Cloud size={12} className="group-hover:text-sky-400 transition-colors" /> الغطاء السحابي
                                                </div>
                                                <span className="text-lg font-bold">{selectedEnvProvince.data.current_conditions?.cloud_cover_percent ?? '—'}%</span>
                                                <div className="mt-1 h-1 bg-muted rounded-full overflow-hidden">
                                                    <div className="h-full bg-gradient-to-l from-slate-400 to-slate-600 transition-all duration-500" style={{ width: `${selectedEnvProvince.data.current_conditions?.cloud_cover_percent ?? 0}%` }}></div>
                                                </div>
                                            </div>
                                            <div className="bg-card/80 backdrop-blur-sm p-2.5 rounded-lg border border-border/30 hover:border-cyan-500/30 transition-colors group">
                                                <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
                                                    <CloudRain size={12} className="group-hover:text-cyan-400 transition-colors" /> الهطول الحالي
                                                </div>
                                                <span className="text-lg font-bold">{selectedEnvProvince.data.current_conditions?.precipitation_mm ?? '—'}</span>
                                                <span className="text-[10px] text-muted-foreground ms-1">ملم</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="bg-muted/30 rounded-lg p-3 border border-border/50">
                                        <h2 className="text-sm font-bold mb-3 flex items-center gap-2 text-foreground">
                                            <Activity size={16} className="text-green-500" />
                                            جودة الهواء
                                        </h2>
                                        <div className="flex items-center gap-4 mb-3">
                                            <div className={`relative w-16 h-16 rounded-full flex items-center justify-center ${selectedEnvProvince.data.air_quality.estimated_aqi <= 50
                                                ? 'bg-gradient-to-br from-green-400/20 to-emerald-500/20 border-2 border-green-500/50'
                                                : selectedEnvProvince.data.air_quality.estimated_aqi <= 100
                                                    ? 'bg-gradient-to-br from-yellow-400/20 to-amber-500/20 border-2 border-yellow-500/50'
                                                    : 'bg-gradient-to-br from-red-400/20 to-orange-500/20 border-2 border-red-500/50'
                                                }`}>
                                                <span className={`text-2xl font-bold ${selectedEnvProvince.data.air_quality.estimated_aqi <= 50
                                                    ? 'text-green-700 dark:text-green-400'
                                                    : selectedEnvProvince.data.air_quality.estimated_aqi <= 100
                                                        ? 'text-yellow-700 dark:text-yellow-400'
                                                        : 'text-red-700 dark:text-red-400'
                                                    }`}>
                                                    {selectedEnvProvince.data.air_quality.estimated_aqi}
                                                </span>
                                            </div>
                                            <div className="flex-1">
                                                <p className="text-sm font-medium text-foreground">{selectedEnvProvince.data.air_quality.category}</p>
                                                <p className="text-[10px] text-muted-foreground mt-0.5">مؤشر جودة الهواء (AQI)</p>
                                            </div>
                                        </div>
                                        <p className="text-xs text-muted-foreground bg-primary/5 p-2 rounded-lg border border-primary/10">
                                            {selectedEnvProvince.data.air_quality.health_recommendation}
                                        </p>
                                    </div>

                                    {selectedEnvProvince.data.drought_risk && Object.keys(selectedEnvProvince.data.drought_risk).length > 0 && (
                                        <div className="bg-muted/30 rounded-lg p-3 border border-border/50">
                                            <h2 className="text-sm font-bold mb-3 flex items-center gap-2 text-foreground">
                                                <AlertTriangle size={16} className="text-amber-500" />
                                                مخاطر الجفاف
                                            </h2>
                                            <div className="flex items-center gap-3 mb-3">
                                                <div className={`px-3 py-1.5 rounded-full text-sm font-bold ${selectedEnvProvince.data.drought_risk?.drought_risk === 'Very High'
                                                    ? 'bg-red-500/20 text-red-700 dark:text-red-400 border border-red-500/30'
                                                    : selectedEnvProvince.data.drought_risk?.drought_risk === 'High'
                                                        ? 'bg-orange-500/20 text-orange-700 dark:text-orange-400 border border-orange-500/30'
                                                        : selectedEnvProvince.data.drought_risk?.drought_risk === 'Moderate'
                                                            ? 'bg-yellow-500/20 text-yellow-700 dark:text-yellow-400 border border-yellow-500/30'
                                                            : 'bg-green-500/20 text-green-700 dark:text-green-400 border border-green-500/30'
                                                    }`}>
                                                    {selectedEnvProvince.data.drought_risk?.drought_risk || 'غير متوفر'}
                                                </div>
                                                <span className="text-xs text-muted-foreground">{selectedEnvProvince.data.drought_risk?.classification || ''}</span>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <div className="bg-card/50 p-2 rounded-lg">
                                                    <span className="text-[10px] text-muted-foreground block">الهطول السنوي</span>
                                                    <span className="text-sm font-bold text-cyan-700 dark:text-cyan-400">{selectedEnvProvince.data.drought_risk?.annual_precipitation_mm?.toFixed(1) || 0} ملم</span>
                                                </div>
                                                <div className="bg-card/50 p-2 rounded-lg">
                                                    <span className="text-[10px] text-muted-foreground block">أشهر الجفاف</span>
                                                    <span className="text-sm font-bold text-amber-700 dark:text-amber-400">{selectedEnvProvince.data.drought_risk?.dry_season_months?.length || 0} أشهر</span>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {selectedEnvProvince.data.climate_trends && Object.keys(selectedEnvProvince.data.climate_trends).length > 0 && (
                                        <div className="bg-muted/30 rounded-lg p-3 border border-border/50">
                                            <h2 className="text-sm font-bold mb-3 flex items-center gap-2 text-foreground">
                                                <TrendingDown size={16} className="text-blue-500" />
                                                اتجاهات المناخ
                                            </h2>
                                            <div className="space-y-2">
                                                <div className="flex justify-between items-center bg-card/50 p-2 rounded-lg">
                                                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                                                        <Thermometer size={12} /> انحراف الحرارة
                                                    </span>
                                                    <span className={`text-xs font-bold flex items-center gap-1 ${selectedEnvProvince.data.climate_trends.temperature_trend_celsius < 0 ? 'text-blue-700 dark:text-blue-400' : 'text-red-700 dark:text-red-400'
                                                        }`}>
                                                        {selectedEnvProvince.data.climate_trends.temperature_trend_celsius < 0 ? <TrendingDown size={12} /> : <TrendingUp size={12} />}
                                                        {selectedEnvProvince.data.climate_trends.temperature_trend_celsius}°C
                                                    </span>
                                                </div>
                                                <div className="flex justify-between items-center bg-card/50 p-2 rounded-lg">
                                                    <span className="text-xs text-muted-foreground">معدل التغير السنوي</span>
                                                    <span className="text-xs font-medium">{selectedEnvProvince.data.climate_trends.temperature_change_rate_per_year}°C/سنة</span>
                                                </div>
                                                <div className="flex justify-between items-center bg-card/50 p-2 rounded-lg">
                                                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                                                        <CloudRain size={12} /> تغير الهطول
                                                    </span>
                                                    <span className={`text-xs font-bold flex items-center gap-1 ${selectedEnvProvince.data.climate_trends.rainfall_trend_mm < 0 ? 'text-amber-700 dark:text-amber-400' : 'text-cyan-700 dark:text-cyan-400'
                                                        }`}>
                                                        {selectedEnvProvince.data.climate_trends.rainfall_trend_mm < 0 ? <TrendingDown size={12} /> : <TrendingUp size={12} />}
                                                        {selectedEnvProvince.data.climate_trends.rainfall_trend_mm} ملم
                                                    </span>
                                                </div>
                                                <div className="flex justify-between items-center bg-card/50 p-2 rounded-lg">
                                                    <span className="text-xs text-muted-foreground">متوسط الهطول السنوي</span>
                                                    <span className="text-xs font-medium">{selectedEnvProvince.data.climate_trends.average_annual_rainfall_mm} ملم</span>
                                                </div>
                                                <div className="flex justify-between items-center bg-card/50 p-2 rounded-lg">
                                                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                                                        <Gauge size={12} /> متوسط الضغط السطحي
                                                    </span>
                                                    <span className="text-xs font-medium">{selectedEnvProvince.data.climate_trends.avg_surface_pressure_hpa?.toFixed(1)} hPa</span>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {selectedEnvProvince.data.historical_summary && Object.keys(selectedEnvProvince.data.historical_summary).length > 0 && (
                                        <div className="bg-muted/30 rounded-lg p-3 border border-border/50">
                                            <h2 className="text-sm font-bold mb-2 flex items-center gap-2 text-foreground">
                                                <Calendar size={16} className="text-purple-500" />
                                                الملخص التاريخي
                                            </h2>
                                            <p className="text-[10px] text-muted-foreground mb-3 flex items-center gap-1">
                                                <span>الفترة:</span>
                                                <span className="font-medium text-foreground">
                                                    {selectedEnvProvince.data.historical_summary.period_start} إلى {selectedEnvProvince.data.historical_summary.period_end}
                                                </span>
                                            </p>
                                            <div className="space-y-2">
                                                <div className="bg-card/50 p-2 rounded-lg">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <span className="text-xs text-muted-foreground">نطاق الحرارة</span>
                                                        <span className="text-xs font-medium">
                                                            <span className="text-blue-700 dark:text-blue-400">{selectedEnvProvince.data.historical_summary.avg_min_temp_c}°</span>
                                                            <span className="text-muted-foreground mx-1">—</span>
                                                            <span className="text-red-700 dark:text-red-400">{selectedEnvProvince.data.historical_summary.avg_max_temp_c}°</span>
                                                        </span>
                                                    </div>
                                                    <div className="h-2 bg-gradient-to-l from-blue-500 via-yellow-500 to-red-500 rounded-full"></div>
                                                </div>
                                                <div className="flex justify-between items-center bg-card/50 p-2 rounded-lg">
                                                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                                                        <CloudRain size={12} /> إجمالي الهطول
                                                    </span>
                                                    <span className="text-xs font-bold text-cyan-700 dark:text-cyan-400">{selectedEnvProvince.data.historical_summary.total_precipitation_mm} ملم</span>
                                                </div>
                                                <div className="flex justify-between items-center bg-card/50 p-2 rounded-lg">
                                                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                                                        <Wind size={12} /> أعلى سرعة رياح
                                                    </span>
                                                    <span className="text-xs font-medium">{selectedEnvProvince.data.historical_summary.max_wind_speed_kmh} كم/س</span>
                                                </div>
                                                <div className="flex justify-between items-center bg-card/50 p-2 rounded-lg">
                                                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                                                        <Gauge size={12} /> متوسط الضغط السطحي
                                                    </span>
                                                    <span className="text-xs font-medium">{selectedEnvProvince.data.historical_summary.avg_surface_pressure_hpa?.toFixed(1)} hPa</span>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    <div className="bg-gradient-to-r from-primary/5 to-primary/10 p-3 rounded-lg border border-primary/20">
                                        <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">مصادر البيانات</span>
                                        <div className="flex flex-wrap gap-1.5 mt-2">
                                            {environmentalData.metadata.data_sources.map((source: any, idx: number) => (
                                                <span key={idx} className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                                                    {source}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            ) : !environmentalData ? (
                                <div className="flex flex-col items-center justify-center text-center h-full text-muted-foreground py-10 px-4">
                                    <ThermometerSun className="opacity-50 mb-4" size={48} />
                                    <h2 className="font-bold text-foreground mb-2">البيانات البيئية</h2>
                                    <p className="text-sm leading-relaxed">لا تتوفر بيانات بيئية حالياً.</p>
                                </div>
                            ) : (
                                <div className="space-y-4 animate-in fade-in slide-in-from-start-4 duration-300">
                                    <div className="text-center py-4">
                                        <div className="w-16 h-16 mx-auto mb-3 rounded-full bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 flex items-center justify-center">
                                            <Leaf size={32} className="text-emerald-500" />
                                        </div>
                                        <h2 className="font-bold text-lg text-foreground mb-1">البيانات البيئية لسوريا</h2>
                                        <p className="text-xs text-muted-foreground">
                                            اختر محافظة من الخريطة أو من القائمة لعرض التفاصيل
                                        </p>
                                    </div>

                                    <GovernoratePicker
                                        governorates={GOVERNORATES_BY_SORT_ORDER.filter(g => envCityData(g.nameAr))}
                                        onSelect={g => showEnvProvince(g.nameAr, envCityData(g.nameAr))}
                                    />

                                    <div className="bg-gradient-to-r from-amber-500/10 to-orange-500/10 rounded-lg p-3 border border-amber-500/20">
                                        <h2 className="text-sm font-bold mb-2 flex items-center gap-2 text-foreground">
                                            <AlertTriangle size={16} className="text-amber-500" />
                                            النتائج الرئيسية
                                        </h2>
                                        <ul className="space-y-2">
                                            {environmentalData.summary.key_findings.map((finding: any, idx: number) => (
                                                <li key={idx} className="text-xs text-muted-foreground flex items-start gap-2">
                                                    <span className="text-amber-400 mt-0.5">•</span>
                                                    {finding}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>

                                    <div className="bg-gradient-to-r from-red-500/10 to-rose-500/10 rounded-lg p-3 border border-red-500/20">
                                        <h2 className="text-sm font-bold mb-2 flex items-center gap-2 text-foreground">
                                            <Thermometer size={16} className="text-red-400" />
                                            التحديات المناخية
                                        </h2>
                                        <ul className="space-y-1.5">
                                            {environmentalData.country_level.climate_context.main_climate_challenges.map((challenge: any, idx: number) => (
                                                <li key={idx} className="text-xs text-muted-foreground flex items-start gap-2">
                                                    <span className="text-red-400 mt-0.5">•</span>
                                                    {challenge}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>

                                    <div className="bg-gradient-to-r from-cyan-500/10 to-blue-500/10 rounded-lg p-3 border border-cyan-500/20">
                                        <h2 className="text-sm font-bold mb-2 flex items-center gap-2 text-foreground">
                                            <Droplets size={16} className="text-cyan-400" />
                                            الأحواض المائية الرئيسية
                                        </h2>
                                        <div className="flex flex-wrap gap-1.5">
                                            {environmentalData.country_level.climate_context.key_water_basins.map((basin: any, idx: number) => (
                                                <span key={idx} className="text-[10px] bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 px-2 py-1 rounded-full border border-cyan-500/20">
                                                    {basin}
                                                </span>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="bg-gradient-to-r from-emerald-500/10 to-green-500/10 rounded-lg p-3 border border-emerald-500/20">
                                        <h2 className="text-sm font-bold mb-2 flex items-center gap-2 text-foreground">
                                            <Leaf size={16} className="text-emerald-400" />
                                            التوصيات
                                        </h2>
                                        <ul className="space-y-1.5">
                                            {environmentalData.summary.recommendations.map((rec: any, idx: number) => (
                                                <li key={idx} className="text-xs text-muted-foreground flex items-start gap-2">
                                                    <span className="text-emerald-400 mt-0.5">✓</span>
                                                    {rec}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>

                                    <div className="bg-muted/30 rounded-lg p-3 border border-border/50 text-center">
                                        <span className="text-[10px] text-muted-foreground uppercase tracking-wider">التصنيف المناخي</span>
                                        <p className="text-sm font-bold text-foreground mt-1">
                                            {environmentalData.country_level.climate_context.classification}
                                        </p>
                                    </div>

                                    <div className="bg-primary/5 p-3 rounded-lg border border-primary/10">
                                        <div className="flex justify-between items-center text-xs text-muted-foreground">
                                            <span>المدن المحللة</span>
                                            <span className="font-bold text-primary">{environmentalData.summary.total_cities_analyzed}</span>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 mt-2">
                                            {environmentalData.metadata.data_sources.map((source: any, idx: number) => (
                                                <span key={idx} className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                                                    {source}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            {currentDataType === DATA_TYPES.POPULATION && initialSummary && initialSummary.total > 0 && (
                                <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-medium text-muted-foreground">إجمالي سكان المحافظات</span>
                                        {initialSummary.date && (
                                            <span className="text-[11px] text-muted-foreground font-mono tabular-nums" dir="ltr">
                                                {initialSummary.date}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-lg font-bold font-mono tabular-nums text-foreground text-start" dir="ltr">
                                        {initialSummary.total.toLocaleString('en-US')}
                                    </p>
                                    {initialSummary.note && (
                                        <p className="text-[11px] text-muted-foreground">{initialSummary.note}</p>
                                    )}
                                </div>
                            )}

                            {livePopulationData[currentDataType]?.map((source: DataSource) => {
                                const isExpanded = currentSourceId === source.source_id;

                                return (
                                    <div key={source.source_id} className={`rounded-lg border transition-all duration-200 ${isExpanded ? 'border-primary bg-card shadow-md' : 'border-border bg-card/50 hover:bg-muted/50'}`}>
                                        <button
                                            type="button"
                                            aria-expanded={isExpanded}
                                            className="w-full text-start p-3 flex flex-col gap-3 cursor-pointer select-none rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            onClick={() => setCurrentSourceId(source.source_id)}
                                        >
                                            <span className="flex flex-col gap-0.5">
                                                <span className="font-bold text-sm">
                                                    {source.note || DATA_TYPE_CONFIG[currentDataType as keyof typeof DATA_TYPE_CONFIG].labelAr}
                                                </span>
                                                {source.date && (
                                                    <span className="text-xs text-muted-foreground">{source.date}</span>
                                                )}
                                            </span>
                                        </button>
                                        {isExpanded && (
                                            <div className="px-3 pb-3 pt-0 animate-in slide-in-from-top-2 duration-200">
                                                <div className="mb-2 flex justify-between items-center px-1">
                                                    <h2 className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">قائمة المحافظات</h2>
                                                    {selectedProvinces.length > 0 && (
                                                        <span className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-full font-bold">
                                                            تم اختيار {selectedProvinces.length}/2
                                                        </span>
                                                    )}
                                                </div>

                                                {source.source_url && (
                                                    <a
                                                        href={source.source_url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="flex items-center gap-1.5 text-[11px] text-primary hover:text-primary/80 transition-colors mb-2 px-1"
                                                    >
                                                        <ExternalLink size={12} />
                                                        <span>المصدر</span>
                                                    </a>
                                                )}

                                                <div className="overflow-hidden rounded-md border border-border/50">
                                                    <table className="w-full text-xs text-start">
                                                        <thead className="bg-muted/50 text-muted-foreground">
                                                            <tr>
                                                                <th className="py-2 px-2 text-center w-8"><span className="sr-only">تحديد للمقارنة</span></th>
                                                                <th className="py-2 px-2 text-start font-medium">المحافظة</th>
                                                                <th className="py-2 px-2 text-end font-medium">العدد</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-border/50 bg-card">
                                                            {sortCitiesByOrder(Object.entries(source.cities)).map(([city, pop]) => {
                                                                const isSelected = selectedProvinces.includes(city);
                                                                return (
                                                                    <tr
                                                                        key={city}
                                                                        className={`hover:bg-muted/50 transition-colors ${isSelected ? 'bg-primary/5' : ''}`}
                                                                    >
                                                                        <td className="py-1.5 px-2 text-center">
                                                                            <button
                                                                                type="button"
                                                                                role="checkbox"
                                                                                aria-checked={isSelected}
                                                                                aria-label={`تحديد ${getCanonicalGovernorateName(city)} للمقارنة`}
                                                                                onClick={() => toggleProvinceSelection(city)}
                                                                                className="flex w-full justify-center rounded p-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                                            >
                                                                                {isSelected ?
                                                                                    <CheckSquare size={14} className="text-primary fill-primary/10" /> :
                                                                                    <Square size={14} className="text-muted-foreground" />
                                                                                }
                                                                            </button>
                                                                        </td>
                                                                        <td className="py-1.5 px-2 font-medium">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => toggleProvinceSelection(city)}
                                                                                className="w-full text-start"
                                                                            >
                                                                                {getCanonicalGovernorateName(city)}
                                                                            </button>
                                                                        </td>
                                                                        <td className="py-1.5 px-2 text-end font-mono tabular-nums text-muted-foreground">
                                                                            {pop.toLocaleString('en-US')}
                                                                        </td>
                                                                    </tr>
                                                                );
                                                            })}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}

                            <nav aria-label="أدلة المحافظات السورية" className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                                <h3 className="text-xs font-bold text-foreground">أدلة المحافظات السورية</h3>
                                <ul className="flex flex-wrap gap-1.5">
                                    {GOVERNORATES_BY_SORT_ORDER.map((gov) => (
                                        <li key={gov.id}>
                                            <Link
                                                href={`/governorates/${gov.id}`}
                                                className="inline-flex items-center rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                {gov.nameAr}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </nav>
                        </>
                    )}
                </div>

                {currentDataType !== DATA_TYPES.RAINFALL && currentDataType !== DATA_TYPES.ENVIRONMENTAL && (
                    <div className="p-4 bg-muted border-t border-border text-xs text-muted-foreground" inert={!isPanelOpen}>
                        <p className="flex items-center gap-1 mb-1">
                            <Info size={14} /> اختر محافظتين للمقارنة بينهما
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}