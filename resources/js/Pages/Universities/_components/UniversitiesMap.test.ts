import type maplibregl from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { cleanupUniversityMapLayers } from './UniversitiesMap';

describe('cleanupUniversityMapLayers', () => {
    it('does not call getLayer or throw after map.remove() clears the style', () => {
        const getLayer = vi.fn(() => {
            throw new TypeError("Cannot read properties of undefined (reading 'getLayer')");
        });
        const removeLayer = vi.fn();
        const getSource = vi.fn();
        const removeSource = vi.fn();

        const removedMap = {
            getStyle: () => undefined,
            getLayer,
            removeLayer,
            getSource,
            removeSource,
        } as unknown as maplibregl.Map;

        expect(() => cleanupUniversityMapLayers(removedMap)).not.toThrow();
        expect(getLayer).not.toHaveBeenCalled();
        expect(removeLayer).not.toHaveBeenCalled();
        expect(getSource).not.toHaveBeenCalled();
        expect(removeSource).not.toHaveBeenCalled();
    });

    it('swallows MapLibre teardown errors when style is mid-reload', () => {
        const midReloadMap = {
            getStyle: () => ({ layers: [] }),
            getLayer: () => {
                throw new TypeError("Cannot read properties of undefined (reading 'getLayer')");
            },
            removeLayer: vi.fn(),
            getSource: vi.fn(),
            removeSource: vi.fn(),
        } as unknown as maplibregl.Map;

        expect(() => cleanupUniversityMapLayers(midReloadMap)).not.toThrow();
    });

    it('swallows errors when getStyle itself throws during partial teardown', () => {
        const brokenMap = {
            getStyle: () => {
                throw new Error('style unavailable');
            },
            getLayer: vi.fn(),
        } as unknown as maplibregl.Map;

        expect(() => cleanupUniversityMapLayers(brokenMap)).not.toThrow();
        expect(brokenMap.getLayer).not.toHaveBeenCalled();
    });

    it('removes all existing layers before removing the GeoJSON source', () => {
        const calls: string[] = [];
        const liveMap = {
            getStyle: () => ({ layers: [] }),
            getLayer: (id: string) => (id.startsWith('universities-') ? { id } : undefined),
            removeLayer: (id: string) => {
                calls.push(`layer:${id}`);
            },
            getSource: (id: string) => (id === 'universities-source' ? {} : undefined),
            removeSource: (id: string) => {
                calls.push(`source:${id}`);
            },
        } as unknown as maplibregl.Map;

        cleanupUniversityMapLayers(liveMap);

        expect(calls).toEqual([
            'layer:universities-pin-labels',
            'layer:universities-pins',
            'layer:universities-pin-halo',
            'layer:universities-cluster-count',
            'layer:universities-clusters',
            'source:universities-source',
        ]);
    });
});
