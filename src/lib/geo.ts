import type { RegionRow } from '../shared/types';

type Position = [number, number];
type Ring = Position[];

export interface GeoPolygonFeature {
  type: 'Feature';
  properties: {
    key: string;
    mkey: string;
    name: string;
    municipality: string;
  };
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: unknown;
  };
}

export interface GeoCollectionLike {
  type: string;
  features: GeoPolygonFeature[];
}

export interface LocatedRegion {
  feature: GeoPolygonFeature;
  region: RegionRow | null;
}

const EPSILON = 1e-10;

export function isValidCoordinate(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

function pointOnSegment(px: number, py: number, a: Position, b: Position): boolean {
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = px - ax;
  const dy = py - ay;
  const lengthSq = (bx - ax) ** 2 + (by - ay) ** 2;
  // Segmento degenerado (vértice repetido no fechamento do anel): só contém o próprio ponto.
  if (lengthSq <= EPSILON) return dx * dx + dy * dy <= EPSILON;
  const cross = dx * (by - ay) - dy * (bx - ax);
  if (Math.abs(cross) > EPSILON) return false;
  const dot = dx * (bx - ax) + dy * (by - ay);
  return dot >= -EPSILON && dot <= lengthSq + EPSILON;
}

type RingPosition = 'inside' | 'boundary' | 'outside';

/** Ray casting em coordenadas [lon, lat], separando interior de borda. */
function ringPosition(lon: number, lat: number, ring: Ring): RingPosition {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (pointOnSegment(lon, lat, a, b)) return 'boundary';
    const [xi, yi] = a;
    const [xj, yj] = b;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside ? 'inside' : 'outside';
}

/** Ponto no anel; a borda conta como dentro. */
export function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  return ringPosition(lon, lat, ring) !== 'outside';
}

/** Polígono no formato GeoJSON: anel externo + furos. A borda externa conta como dentro; buraco só exclui o interior. */
export function pointInPolygonRings(lon: number, lat: number, rings: Ring[]): boolean {
  if (!rings.length || ringPosition(lon, lat, rings[0]) === 'outside') return false;
  for (let i = 1; i < rings.length; i++) {
    if (ringPosition(lon, lat, rings[i]) === 'inside') return false;
  }
  return true;
}

export function pointInGeometry(lon: number, lat: number, geometry: GeoPolygonFeature['geometry'] | null | undefined): boolean {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') {
    return pointInPolygonRings(lon, lat, geometry.coordinates as Ring[]);
  }
  if (geometry.type === 'MultiPolygon') {
    return (geometry.coordinates as Ring[][]).some((polygon) => pointInPolygonRings(lon, lat, polygon));
  }
  return false;
}

/**
 * Encontra o bairro (polígono) que contém o ponto e associa a linha de indicadores
 * da coleta atual. Tudo é calculado no navegador; nenhuma coordenada é enviada à API.
 */
export function locateRegion(
  lon: number,
  lat: number,
  collection: GeoCollectionLike | null | undefined,
  regions: RegionRow[],
): LocatedRegion | null {
  if (!collection || !isValidCoordinate(lat, lon)) return null;
  for (const feature of collection.features ?? []) {
    if (!pointInGeometry(lon, lat, feature.geometry)) continue;
    const props = feature.properties;
    const region =
      regions.find((row) => row.geoKey === props.key) ??
      regions.find((row) => row.key === props.key) ??
      regions.find((row) => row.municipalityKey === props.mkey && row.name === props.name) ??
      null;
    return { feature, region };
  }
  return null;
}
