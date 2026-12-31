import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { ErrorBoundary } from './ErrorBoundary';
import clsx from 'clsx';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtDec, fmtInt, fmtPct, fmtSigned } from '@/lib/format';
import { IMPACT_META, impactFor, type ImpactLevel, type ImpactThresholds, type MapMetric } from '@shared/impact';
import { prettyName } from '@shared/normalize';
import { useTheme } from '@/lib/theme';
import type { RegionRow } from '@shared/types';

interface GeoFeature {
  type: 'Feature';
  properties: { key: string; mkey: string; name: string; municipality: string };
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: any };
}

interface GeoCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

type BBox = [number, number, number, number];

interface BoundsIndex {
  byKey: Map<string, BBox>;
  byMuni: Map<string, BBox>;
  overall: BBox | null;
}

interface MapModel {
  features: Array<Record<string, any>>;
  legend: Array<{ label: string; color: string; muted?: boolean }>;
  legendTitle: string;
}

export interface MapLabelOverrides {
  legendTitle?: string;
  affected?: string;
  occurrences?: string;
  teams?: string;
  chi?: string;
  empty?: string;
}

interface MapViewProps {
  regions: RegionRow[];
  level?: 'neighborhood' | 'municipality';
  metric?: MapMetric;
  thresholds?: ImpactThresholds;
  selectedKey?: string | null;
  onSelect?: (key: string | null) => void;
  compact?: boolean;
  showLegend?: boolean;
  className?: string;
  labels?: MapLabelOverrides;
}

// Estilos vetoriais gratuitos e sem chave do OpenFreeMap, construídos com dados do OpenStreetMap.
const BASEMAPS = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/positron',
} as const;

// O MapLibre 6 carrega o worker como módulo separado; o Vite precisa emitir a URL correta no build.
maplibregl.setWorkerUrl(maplibreWorkerUrl);

const MAP_PALETTES = {
  light: {
    metric: ['#7fcbc1', '#2fa79c', '#d9b23c', '#e8893c', '#dd5a50'],
    noData: '#c3d0da',
    neutral: '#a9bac8',
    dataStroke: 'rgba(255, 255, 255, 0.92)',
    emptyStroke: 'rgba(94, 116, 136, 0.32)',
    selected: '#0c3b55',
    emptyOpacity: 0.32,
  },
  dark: {
    metric: ['#1c6478', '#2a9d96', '#d4be4a', '#ee9b45', '#ec5f55'],
    noData: '#24364b',
    neutral: '#31465f',
    dataStroke: 'rgba(7, 12, 18, 0.86)',
    emptyStroke: 'rgba(90, 115, 145, 0.35)',
    selected: '#f4ffd6',
    emptyOpacity: 0.1,
  },
} as const;

function walkCoords(coords: any, visit: (lon: number, lat: number) => void): void {
  if (Array.isArray(coords) && typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    visit(coords[0], coords[1]);
    return;
  }
  if (Array.isArray(coords)) for (const child of coords) walkCoords(child, visit);
}

function expand(box: BBox | undefined, lon: number, lat: number): BBox {
  if (!box) return [lon, lat, lon, lat];
  return [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)];
}

function buildBounds(geo: GeoCollection | undefined): BoundsIndex {
  const byKey = new Map<string, BBox>();
  const byMuni = new Map<string, BBox>();
  let overall: BBox | null = null;
  if (!geo) return { byKey, byMuni, overall };
  for (const feature of geo.features) {
    let box: BBox | undefined;
    walkCoords(feature.geometry.coordinates, (lon, lat) => {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
      box = expand(box, lon, lat);
      overall = expand(overall ?? undefined, lon, lat);
    });
    if (!box) continue;
    const props = feature.properties;
    byKey.set(props.key, box);
    const muni = byMuni.get(props.mkey);
    byMuni.set(props.mkey, muni ? [Math.min(muni[0], box[0]), Math.min(muni[1], box[1]), Math.max(muni[2], box[2]), Math.max(muni[3], box[3])] : box);
  }
  return { byKey, byMuni, overall };
}

function metricValue(metric: MapMetric, row: RegionRow): number {
  switch (metric) {
    case 'occurrences':
      return row.occurrences;
    case 'chi':
      return row.chi;
    case 'teams':
      return row.teams;
    case 'duration':
      return row.durationHours;
    case 'impact':
    case 'affected':
    default:
      return row.affected;
  }
}

function formatMetricValue(metric: MapMetric, value: number): string {
  if (metric === 'chi') return fmtDec(value, value >= 100 ? 0 : 1);
  if (metric === 'duration') return `${fmtDec(value, 1)} h`;
  return fmtInt(Math.round(value));
}

function rangeLabel(lo: number, hi: number): string {
  if (hi <= lo) return `≥ ${fmtInt(lo)}`;
  return `${fmtInt(lo)}–${fmtInt(hi)}`;
}

function impactLegend(thresholds: ImpactThresholds, noDataColor: string): MapModel['legend'] {
  const t = thresholds;
  const safe = (v: number) => Math.max(0, Math.round(v));
  const items: MapModel['legend'] = [
    { label: 'Normal · 0', color: IMPACT_META.normal.color },
    { label: `Atenção · ${rangeLabel(safe(t.attention), safe(t.high) - 1)}`, color: IMPACT_META.attention.color },
    { label: `Elevado · ${rangeLabel(safe(t.high), safe(t.critical) - 1)}`, color: IMPACT_META.high.color },
  ];
  if (safe(t.critical) < safe(t.extreme)) {
    items.push({ label: `Crítico · ${rangeLabel(safe(t.critical), safe(t.extreme) - 1)}`, color: IMPACT_META.critical.color });
    items.push({ label: `Extremo · ${safe(t.extreme)}+`, color: IMPACT_META.extreme.color });
  } else {
    items.push({ label: `Crítico / extremo · ${rangeLabel(safe(t.critical), safe(t.extreme))}`, color: IMPACT_META.critical.color });
  }
  items.push({ label: 'Sem dados', color: noDataColor, muted: true });
  return items;
}

function buildModel(
  geo: GeoCollection | undefined,
  regions: RegionRow[],
  level: 'neighborhood' | 'municipality',
  metric: MapMetric,
  thresholds: ImpactThresholds,
  labels?: MapLabelOverrides,
  dark = false,
): MapModel {
  const palette = MAP_PALETTES[dark ? 'dark' : 'light'];
  const empty: MapModel = { features: [], legend: impactLegend(thresholds, palette.noData), legendTitle: labels?.legendTitle ?? 'Clientes sem energia' };
  if (!geo) return empty;

  interface Agg {
    selectKey: string;
    name: string;
    municipality: string;
    affected: number;
    occurrences: number;
    teams: number;
    chi: number;
    durationHours: number;
    deltaAffected: number | null;
  }
  const agg = new Map<string, Agg>();
  for (const row of regions) {
    if (level === 'neighborhood' && !row.matched) continue;
    const key = level === 'municipality' ? row.municipalityKey : row.geoKey;
    if (!key) continue;
    const existing = agg.get(key);
    const deltaAffected = row.delta ? row.delta.affected : null;
    if (!existing) {
      agg.set(key, {
        selectKey: row.key,
        name: row.name,
        municipality: row.municipality ?? '',
        affected: row.affected,
        occurrences: row.occurrences,
        teams: row.teams,
        chi: row.chi,
        durationHours: row.durationHours,
        deltaAffected,
      });
    } else {
      existing.affected += row.affected;
      existing.occurrences += row.occurrences;
      existing.teams += row.teams;
      existing.chi += row.chi;
      existing.durationHours = Math.max(existing.durationHours, row.durationHours);
      existing.deltaAffected = existing.deltaAffected !== null && deltaAffected !== null ? existing.deltaAffected + deltaAffected : null;
      if (level === 'neighborhood' && row.key === row.geoKey) {
        existing.selectKey = row.key;
        existing.name = row.name;
      }
    }
  }

  // Escala por postos (quantis) para métricas alternativas.
  const rankBin = new Map<number, number>();
  let legend: MapModel['legend'] = [];
  let legendTitle = 'Clientes sem energia';
  if (metric === 'impact') {
    legend = impactLegend(thresholds, palette.noData);
  } else {
    const legendTitles: Record<MapMetric, string> = {
      impact: 'Impacto',
      occurrences: 'Ocorrências ativas',
      chi: 'Índice CHI',
      teams: 'Equipes mobilizadas',
      duration: 'Duração da interrupção',
      affected: 'Clientes sem energia',
    };
    legendTitle = legendTitles[metric];
    const values = [...agg.values()].map((a) => metricValue(metric, a as unknown as RegionRow)).filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
    if (values.length) {
      const unique = [...new Set(values)];
      const binStats = new Map<number, { min: number; max: number; count: number }>();
      for (const v of unique) {
        let less = 0;
        while (less < values.length && values[less] < v) less++;
        const bin = Math.min(4, Math.floor((less / values.length) * 5));
        rankBin.set(v, bin);
        const stat = binStats.get(bin);
        if (stat) {
          stat.min = Math.min(stat.min, v);
          stat.max = Math.max(stat.max, v);
          stat.count++;
        } else {
          binStats.set(bin, { min: v, max: v, count: 1 });
        }
      }
      legend = [...binStats.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([bin, stat]) => ({
          label: stat.min === stat.max ? formatMetricValue(metric, stat.min) : `${formatMetricValue(metric, stat.min)} – ${formatMetricValue(metric, stat.max)}`,
          color: palette.metric[bin],
        }));
    } else {
      legend = [{ label: 'Sem valores positivos', color: palette.neutral, muted: true }];
    }
  }
  if (labels?.legendTitle) legendTitle = labels.legendTitle;

  const features: Array<Record<string, any>> = [];
  let index = 0;
  for (const feature of geo.features) {
    const props = feature.properties;
    const key = level === 'municipality' ? props.mkey : props.key;
    const data = agg.get(key);
    let fill: string = palette.noData;
    let opacity = data ? 0.4 : palette.emptyOpacity;
    let stroke = data ? 'rgba(255, 255, 255, 0.85)' : palette.emptyStroke;
    let impact: ImpactLevel = 'normal';
    let value: number | null = null;

    if (data) {
      impact = impactFor(data.affected, thresholds);
      value = metricValue(metric, data as unknown as RegionRow);
      if (metric === 'impact') {
        fill = IMPACT_META[impact].color;
        opacity = impact === 'normal' ? 0.3 : impact === 'attention' ? 0.68 : impact === 'high' ? 0.76 : impact === 'critical' ? 0.82 : 0.88;
      } else if (value > 0) {
        const bin = rankBin.get(value) ?? 0;
        fill = palette.metric[bin];
        opacity = 0.82;
      } else {
        fill = palette.neutral;
        opacity = 0.34;
      }
      stroke = palette.dataStroke;
    }

    features.push({
      type: 'Feature',
      id: index,
      properties: {
        key: props.key,
        mkey: props.mkey,
        name: props.name,
        municipality: props.municipality,
        selectKey: data ? data.selectKey : null,
        hasData: Boolean(data),
        displayName: data ? prettyName(data.name) : props.name,
        displayMunicipality: prettyName(data ? data.municipality || props.municipality : props.municipality),
        affected: data ? data.affected : 0,
        occurrences: data ? data.occurrences : 0,
        teams: data ? data.teams : 0,
        chi: data ? data.chi : 0,
        durationHours: data ? data.durationHours : 0,
        metricValue: value,
        impact,
        deltaAffected: data ? data.deltaAffected : null,
        __fill: fill,
        __opacity: opacity,
        __stroke: stroke,
      },
      geometry: feature.geometry,
    });
    index++;
  }

  return { features, legend, legendTitle };
}

export function MapView({
  regions,
  level = 'neighborhood',
  metric = 'impact',
  thresholds,
  selectedKey = null,
  onSelect,
  compact = false,
  showLegend = false,
  className,
  labels,
}: MapViewProps) {
  const safeThresholds = thresholds ?? { attention: 1, high: 25, critical: 100, extreme: 500 };
  const containerRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number; props: Record<string, any> } | null>(null);
  const hoveredIdRef = useRef<number | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const { theme } = useTheme();
  const basemap: 'dark' | 'light' = theme === 'dark' ? 'dark' : 'light';

  const geoQuery = useQuery({
    queryKey: QUERY_KEYS.geojson,
    queryFn: () => apiGet<GeoCollection>('/api/geo/neighborhoods.geojson'),
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const geo = geoQuery.data;
  const bounds = useMemo(() => buildBounds(geo), [geo]);
  const model = useMemo(() => buildModel(geo, regions, level, metric, safeThresholds, labels, basemap === 'dark'), [geo, regions, level, metric, safeThresholds, labels, basemap]);
  const modelRef = useRef(model);
  modelRef.current = model;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  // Cria o mapa (recriado apenas ao trocar o estilo do basemap).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setLoaded(false);
    setHover(null);
    const map = new maplibregl.Map({
      container: el,
      style: BASEMAPS[basemap],
      center: [-43.45, -22.75],
      zoom: 7.2,
      minZoom: 6,
      maxZoom: 17,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 120,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    if (!compact) {
      map.addControl(new maplibregl.NavigationControl({ showCompass: false, showZoom: true }), 'top-right');
    }
    map.touchZoomRotate.disableRotation();

    map.on('load', () => {
      map.addSource('regions', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0.5 } as any);
      map.addLayer({
        id: 'regions-fill',
        type: 'fill',
        source: 'regions',
        paint: {
          'fill-color': ['get', '__fill'],
          'fill-opacity': ['get', '__opacity'],
        } as any,
      });
      map.addLayer({
        id: 'regions-line',
        type: 'line',
        source: 'regions',
        paint: { 'line-color': ['get', '__stroke'], 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 12, 1] },
      } as any);
      map.addLayer({
        id: 'regions-selected',
        type: 'line',
        source: 'regions',
        filter: ['==', ['get', 'selectKey'], '__none__'],
        paint: { 'line-color': MAP_PALETTES[basemap].selected, 'line-width': basemap === 'dark' ? 2.2 : 2.4, 'line-opacity': 0.95 },
      } as any);

      const source = map.getSource('regions') as GeoJSONSource | undefined;
      source?.setData({ type: 'FeatureCollection', features: modelRef.current.features } as any);
      setLoaded(true);

      map.on('mousemove', 'regions-fill', (event) => {
        const feature = event.features?.[0];
        if (!feature) return;
        const id = Number(feature.id);
        const props = (feature.properties ?? {}) as Record<string, any>;
        if (hoveredIdRef.current !== null && hoveredIdRef.current !== id) {
          map.setFeatureState({ source: 'regions', id: hoveredIdRef.current }, { hover: false });
        }
        hoveredIdRef.current = id;
        map.setFeatureState({ source: 'regions', id }, { hover: true });
        map.getCanvas().style.cursor = props.selectKey ? 'pointer' : '';
        setHover({ x: event.point.x, y: event.point.y, props });
      });
      map.on('mouseleave', 'regions-fill', () => {
        if (hoveredIdRef.current !== null) {
          map.setFeatureState({ source: 'regions', id: hoveredIdRef.current }, { hover: false });
          hoveredIdRef.current = null;
        }
        map.getCanvas().style.cursor = '';
        setHover(null);
      });
      map.on('click', (event) => {
        const features = map.queryRenderedFeatures(event.point, { layers: ['regions-fill'] });
        const feature = features[0];
        if (!feature) {
          onSelectRef.current?.(null);
          return;
        }
        const selectKey = feature.properties?.selectKey;
        onSelectRef.current?.(selectKey ? String(selectKey) : null);
      });
    });

    const observer = new ResizeObserver(() => {
      map.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      hoveredIdRef.current = null;
      setLoaded(false);
      setHover(null);
    };
  }, [basemap, compact]);

  // Atualiza dados do source sempre que regiões/métrica/nível mudam.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const source = map.getSource('regions') as GeoJSONSource | undefined;
    if (!source) return;
    if (hoveredIdRef.current !== null) {
      try {
        map.setFeatureState({ source: 'regions', id: hoveredIdRef.current }, { hover: false });
      } catch {
        /* source recriado */
      }
      hoveredIdRef.current = null;
    }
    source.setData({ type: 'FeatureCollection', features: model.features } as any);
    setHover(null);
  }, [model, loaded]);

  // Destaque da região selecionada.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !map.getLayer('regions-selected')) return;
    map.setFilter('regions-selected', ['==', ['get', 'selectKey'], selectedKey ?? '__none__'] as any);
  }, [selectedKey, loaded, basemap]);

  // Enquadramento: região selecionada ou visão geral do RJ.
  const fitSignatureRef = useRef('');
  const previousSelectedRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const signature = `${basemap}|${level}|${selectedKey ?? ''}|${geo ? 'geo' : ''}|${regions.length > 0 ? 'rows' : 'empty'}`;
    if (fitSignatureRef.current === signature) return;
    const previousSelected = previousSelectedRef.current;
    previousSelectedRef.current = selectedKey ?? null;
    // Ao simplesmente limpar a seleção, preserva o enquadramento atual.
    if (!selectedKey && previousSelected) {
      fitSignatureRef.current = signature;
      return;
    }
    fitSignatureRef.current = signature;
    const b = boundsRef.current;
    let box: BBox | undefined;
    if (selectedKey && regions.length) {
      const row = regions.find((r) => r.key === selectedKey);
      if (row) {
        if (level === 'municipality') box = b.byMuni.get(row.key);
        else box = (row.geoKey ? b.byKey.get(row.geoKey) : undefined) ?? b.byMuni.get(row.municipalityKey ?? '');
      }
    }
    const target = box ?? b.overall;
    if (!target) return;
    // Com o painel de detalhes aberto no desktop, reserva a direita para o polígono não ficar escondido.
    const width = shellRef.current?.clientWidth ?? 800;
    const padding = compact
      ? 14
      : !selectedKey
        ? 30
        : width >= 760
          ? { top: 86, bottom: 46, left: 42, right: Math.min(404, Math.round(width * 0.46)) }
          : { top: 72, bottom: 28, left: 26, right: 26 };
    map.fitBounds(
      [
        [target[0], target[1]],
        [target[2], target[3]],
      ],
      { padding, maxZoom: selectedKey ? 13.2 : 8.2, duration: baselineDuration() },
    );
  }, [selectedKey, loaded, basemap, level, regions, geo, compact]);

  const hovered = hover?.props;
  const shellWidth = shellRef.current?.clientWidth ?? 600;
  const tooltipLeft = hover ? Math.max(8, Math.min(hover.x + 16, shellWidth - 248)) : 0;
  const tooltipTop = hover ? Math.max(8, Math.min(hover.y + 14, (shellRef.current?.clientHeight ?? 400) - 190)) : 0;

  return (
    <div ref={shellRef} className={clsx('map-shell', compact && 'is-compact', basemap === 'light' && 'is-light', className)}>
      <div ref={containerRef} className="map-canvas" />

      {hover && hovered ? (
        <div className="map-tooltip" style={{ left: tooltipLeft, top: tooltipTop }} role="tooltip">
          <div className="map-tooltip-head">
            <strong>{hovered.displayName}</strong>
            {level === 'neighborhood' && hovered.displayMunicipality && !String(hovered.displayName).includes(String(hovered.displayMunicipality)) ? (
              <span>{hovered.displayMunicipality}</span>
            ) : null}
          </div>
          {hovered.hasData ? (
            <>
              <div className="map-tooltip-grid">
                <span>{labels?.affected ?? 'Clientes sem energia'}</span>
                <b>{fmtInt(hovered.affected)}</b>
                <span>{labels?.occurrences ?? 'Ocorrências ativas'}</span>
                <b>{fmtInt(hovered.occurrences)}</b>
                <span>{labels?.teams ?? 'Equipes mobilizadas'}</span>
                <b>{fmtInt(hovered.teams)}</b>
                <span>{labels?.chi ?? 'Índice CHI'}</span>
                <b>{fmtDec(hovered.chi, 1)}</b>
              </div>
              <div className="map-tooltip-foot">
                <span className={`impact-badge impact-badge-${hovered.impact as ImpactLevel} impact-badge-compact`}>
                  <i aria-hidden="true" />
                  {IMPACT_META[hovered.impact as ImpactLevel]?.label ?? 'Normal'}
                </span>
                {hovered.deltaAffected !== null && hovered.deltaAffected !== undefined ? (
                  <span className={clsx('tooltip-delta', hovered.deltaAffected > 0 ? 'is-bad' : hovered.deltaAffected < 0 ? 'is-good' : 'is-flat')}>
                    {hovered.deltaAffected === 0 ? 'estável' : `${fmtSigned(hovered.deltaAffected)} vs. anterior`}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="map-tooltip-empty">{labels?.empty ?? 'Sem ocorrências da Light cadastradas para este polígono nesta coleta.'}</p>
          )}
        </div>
      ) : null}

      {showLegend && model.legend.length ? (
        <div className="map-legend" aria-label="Legenda do mapa">
          <span className="map-legend-title">{model.legendTitle}</span>
          {model.legend.map((item) => (
            <div key={item.label} className={clsx('map-legend-row', item.muted && 'is-muted')}>
              <i style={{ background: item.color }} aria-hidden="true" />
              <span>{item.label}</span>
            </div>
          ))}
        </div>
      ) : null}

      {geoQuery.isError ? (
        <div className="map-message">
          <strong>Geometria indisponível</strong>
          <span>{geoQuery.error instanceof Error ? geoQuery.error.message : 'Não foi possível carregar os polígonos dos bairros.'}</span>
        </div>
      ) : null}
      {!geo && geoQuery.isLoading ? (
        <div className="map-message map-message-quiet">
          <span className="spinner" /> Carregando geometria dos bairros…
        </div>
      ) : null}
    </div>
  );
}

function baselineDuration(): number {
  if (typeof window === 'undefined') return 0;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650;
}

/** Envolve o mapa em uma barreira de erro: falhas de WebGL não derrubam o dashboard. */
export function SafeMapView(props: MapViewProps) {
  return (
    <ErrorBoundary
      fallback={
        <div className="map-shell map-fallback">
          <strong>Mapa indisponível neste navegador</strong>
          <span>O WebGL pode estar desativado. Os indicadores e tabelas continuam funcionando normalmente.</span>
        </div>
      }
    >
      <MapView {...props} />
    </ErrorBoundary>
  );
}
