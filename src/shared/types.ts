import type { ImpactLevel, ImpactThresholds } from './impact';

export interface Snapshot {
  id: number;
  collectedAt: string;
  sourceUpdatedAt: string | null;
  stateUpdatedAt: string | null;
  municipalitiesUpdatedAt: string | null;
  neighborhoodsUpdatedAt: string | null;
  customersAffected: number;
  customersTotal: number;
  pctWithPower: number;
  occurrencesCount: number;
  teamsCount: number;
  chi: number;
  durationHours: number;
  status: string;
  durationMs: number;
}

export type SnapshotChangeStatus = 'baseline' | 'changed' | 'unchanged';

export interface SnapshotOption {
  id: number;
  collectedAt: string;
  sourceUpdatedAt: string | null;
  customersAffected: number;
  occurrencesCount: number;
  teamsCount: number;
  chi: number;
  pctWithPower: number;
  durationMs: number;
  changeStatus: SnapshotChangeStatus;
  eventCount: number;
}

export interface SnapshotChangeStats {
  baselineCount: number;
  changedCount: number;
  unchangedCount: number;
  avgChangeIntervalSeconds: number | null;
  lastChangedSnapshotId: number | null;
  lastChangedAt: string | null;
}

export interface SnapshotsResponse {
  items: SnapshotOption[];
  total: number;
  changeStats: SnapshotChangeStats;
}

export interface SeriesPoint {
  snapshotId: number;
  t: string;
  affected: number;
  occurrences: number;
  teams: number;
  chi: number;
  pctWithPower: number;
  durationHours: number;
}

export interface Occurrence {
  number: string;
  municipality: string;
  municipalityKey: string;
  neighborhood: string;
  neighborhoodKey: string;
  type: string;
  situation: string;
  situationKey: string;
  affected: number;
  reportedAt: string | null;
  durationHours: number | null;
  chi: number;
  teamsCount: number;
  teams: string[];
  status: string;
  firstSeenAt?: string;
  lastSeenAt?: string;
}

export interface RegionMetrics {
  occurrences: number;
  affected: number;
  clients: number;
  pctWithPower: number;
  pctImpacted: number;
  chi: number;
  durationHours: number;
  teams: number;
  status: string;
}

export interface RegionDelta {
  affected: number;
  occurrences: number;
  teams: number;
  chi: number;
  durationHours: number;
  pctWithPower: number;
  pctImpacted: number;
}

export interface RegionRow extends RegionMetrics {
  level: 'municipality' | 'neighborhood';
  key: string;
  name: string;
  municipality: string | null;
  municipalityKey: string | null;
  geoKey: string | null;
  matched: boolean;
  impact: ImpactLevel;
  delta: RegionDelta | null;
  compare: RegionMetrics | null;
}

export interface OccurrenceChange {
  field: string;
  label: string;
  from: string | number | null;
  to: string | number | null;
  delta: number | null;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface OccurrenceDiff {
  number: string;
  municipality: string;
  neighborhood: string;
  previous: Occurrence;
  current: Occurrence;
  changes: OccurrenceChange[];
  tone: 'positive' | 'negative' | 'mixed' | 'neutral';
}

export interface RegionDiff {
  level: 'municipality' | 'neighborhood';
  key: string;
  name: string;
  municipality: string | null;
  before: RegionMetrics | null;
  after: RegionMetrics | null;
  delta: RegionDelta | null;
  direction: 'improved' | 'worsened' | 'stable' | 'new' | 'gone';
}

export interface MetricDiff {
  key: string;
  label: string;
  unit: string;
  before: number;
  after: number;
  delta: number;
  deltaPct: number | null;
  /** Para indicadores em que aumentar é ruim (clientes sem energia, ocorrências, CHI, duração). */
  higherIsBetter: boolean;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface EventItem {
  id: number;
  snapshotId: number;
  createdAt: string;
  type: string;
  severity: 'positive' | 'negative' | 'neutral' | 'info';
  scope: 'state' | 'region' | 'occurrence' | 'system';
  entityKey: string | null;
  entityName: string | null;
  occurrenceNumber: string | null;
  municipality: string | null;
  neighborhood: string | null;
  title: string;
  description: string;
  metric: string | null;
  previousValue: number | null;
  currentValue: number | null;
  delta: number | null;
  metadata: Record<string, unknown> | null;
}

export interface DiffResponse {
  from: Snapshot;
  to: Snapshot;
  state: MetricDiff[];
  municipalities: RegionDiff[];
  neighborhoods: RegionDiff[];
  occurrences: {
    new: Occurrence[];
    closed: Occurrence[];
    changed: OccurrenceDiff[];
    counts: { new: number; closed: number; changed: number; unchanged: number };
  };
  events: EventItem[];
}

export interface CollectorState {
  enabled: boolean;
  running: boolean;
  online: boolean;
  intervalSeconds: number;
  lastStartedAt: string | null;
  lastFinishedAt: string | null;
  nextRunAt: string | null;
  lastStatus: 'success' | 'error' | 'never';
  lastError: string | null;
  totalRuns: number;
  errorRuns: number;
  avgDurationMs: number;
}

export interface GeoCoverage {
  apiNeighborhoods: number;
  matchedNeighborhoods: number;
  unmatchedNeighborhoods: number;
  affectedTotal: number;
  affectedCovered: number;
  pctAffectedCovered: number;
  occurrencesTotal: number;
  occurrencesCovered: number;
  polygons: number;
  unmatched: Array<{ municipality: string; neighborhood: string; affected: number; occurrences: number }>;
}

export interface OverviewResponse {
  snapshot: Snapshot;
  previous: Snapshot | null;
  baselineForDelta: Snapshot | null;
  history: SeriesPoint[];
  municipalities: RegionRow[];
  topNeighborhoods: RegionRow[];
  topOccurrences: Occurrence[];
  recentEvents: EventItem[];
  situationBreakdown: Array<{ situation: string; situationKey: string; count: number; affected: number }>;
  aging: Array<{ bucket: string; count: number; affected: number }>;
  coverage: GeoCoverage;
  collector: CollectorState;
  thresholds: ImpactThresholds;
}

export interface OccurrencesResponse {
  items: Occurrence[];
  total: number;
  page: number;
  pageSize: number;
  snapshotId: number;
  summary: { affected: number; withTeams: number; withoutTeams: number; teams: number };
  facets: {
    municipalities: Array<{ key: string; name: string; count: number }>;
    neighborhoods: Array<{ key: string; name: string; municipalityKey: string; municipality: string; count: number }>;
    situations: Array<{ key: string; count: number }>;
    types: Array<{ key: string; count: number }>;
  };
}

export interface EventsResponse {
  items: EventItem[];
  total: number;
  hasMore: boolean;
  nextBefore: number | null;
  counts: { positive: number; negative: number; neutral: number; info: number };
  categories: Record<string, number>;
}

export interface OccurrenceDetailResponse {
  occurrence: Occurrence;
  active: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  appearances: number;
  history: Array<{
    snapshotId: number;
    t: string;
    affected: number;
    situation: string;
    teamsCount: number;
    teams: string[];
    durationHours: number | null;
    chi: number;
  }>;
  events: EventItem[];
}

export interface RegionsResponse {
  level: 'municipality' | 'neighborhood';
  snapshot: Snapshot;
  compareSnapshot: Snapshot | null;
  regions: RegionRow[];
  totals: { regions: number; affected: number; occurrences: number; teams: number; clients: number; chi: number };
}

export interface SeriesResponse {
  range: string;
  points: SeriesPoint[];
  snapshotsInRange: number;
  first: Snapshot | null;
  last: Snapshot | null;
  stats: {
    minAffected: number | null;
    maxAffected: number | null;
    minOccurrences: number | null;
    maxOccurrences: number | null;
    avgIntervalSeconds: number | null;
  };
}

export interface RegionDetailResponse {
  level: 'municipality' | 'neighborhood';
  region: RegionRow;
  history: Array<{ snapshotId: number; t: string; affected: number; occurrences: number; teams: number; chi: number }>;
  occurrences: Occurrence[];
  compareSnapshot: Snapshot | null;
}

export interface SystemResponse {
  collector: CollectorState;
  latest: Snapshot | null;
  first: Snapshot | null;
  counts: { snapshots: number; occurrenceRows: number; events: number; positiveEvents: number; negativeEvents: number; municipalities: number; neighborhoods: number; geoPolygons: number };
  database: { path: string; sizeBytes: number };
  sources: Array<{ key: string; label: string; url: string; description: string; latencyMs: number | null; bytes: number | null; ok: boolean; updatedAt: string | null; records: number | null }>;
  runs: Array<{
    id: number;
    startedAt: string;
    finishedAt: string | null;
    status: string;
    durationMs: number;
    snapshotId: number | null;
    error: string | null;
    trigger: string;
    changeStatus: SnapshotChangeStatus | null;
    eventCount: number;
  }>;
  changeStats: SnapshotChangeStats;
  coverage: GeoCoverage;
  thresholds: ImpactThresholds;
  intervalSeconds: number;
}

export interface SettingsResponse {
  intervalSeconds: number;
  thresholds: ImpactThresholds;
  version: string;
  admin: { authorized: boolean; configured: boolean };
}

export interface TeamSummary {
  team: string;
  active: boolean;
  currentOccurrences: number;
  /** Ocorrências atuais em deslocamento ou execução (em campo de fato). */
  fieldOccurrences: number;
  currentAffected: number;
  currentRegions: number;
  totalOccurrences: number;
  placesCount: number;
  municipalitiesCount: number;
  avgDurationHours: number | null;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface TeamMovement {
  type: 'entered' | 'left';
  at: string;
  snapshotId: number;
  occurrenceNumber: string;
  municipality: string;
  neighborhood: string;
  affected: number;
  situation: string;
}

export interface TeamOccurrenceHistory {
  number: string;
  municipality: string;
  municipalityKey: string;
  neighborhood: string;
  neighborhoodKey: string;
  type: string;
  situation: string;
  situationKey: string;
  affected: number;
  durationHours: number | null;
  chi: number;
  teams: string[];
  firstSeenAt: string;
  lastSeenAt: string;
  appearances: number;
  active: boolean;
  enteredAt: string;
  leftAt: string | null;
  visits: number;
}

export interface TeamPlace {
  regionKey: string;
  municipalityKey: string;
  municipality: string;
  neighborhood: string;
  occurrences: number;
  currentOccurrences: number;
  fieldOccurrences: number;
  affectedSum: number;
  avgChi: number;
  avgDurationHours: number | null;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface TeamsResponse {
  snapshot: Snapshot;
  compareSnapshot: Snapshot | null;
  teams: TeamSummary[];
  totals: { teams: number; activeTeams: number; currentAssignments: number; occurrencesWithTeams: number; avgDurationHours: number | null };
}

export interface TeamDetailResponse {
  team: TeamSummary;
  snapshot: Snapshot;
  current: Occurrence[];
  occurrences: TeamOccurrenceHistory[];
  movements: TeamMovement[];
  movementCounts: { entries: number; exits: number };
  places: TeamPlace[];
}

/** Ponto da série geral: quantas equipes distintas tinham ocorrências ativas em cada coleta. */
export interface TeamsActivityPoint {
  snapshotId: number;
  t: string;
  activeTeams: number;
  /** Vínculos equipe × ocorrência ativa nessa coleta (restritos ao recorte regional, quando houver). */
  assignments: number;
}

export interface TeamsActivityResponse {
  range: string;
  points: TeamsActivityPoint[];
  snapshotsInRange: number;
  totalSnapshots: number;
  historyStartsAt: string | null;
  firstAt: string | null;
  lastAt: string | null;
}

/** Ponto da série de uma equipe: ocorrências distintas em que ela aparecia em cada coleta. */
export interface TeamActivityPoint {
  snapshotId: number;
  t: string;
  occurrences: number;
  affected: number;
}

export interface TeamActivityResponse {
  team: string;
  range: string;
  points: TeamActivityPoint[];
  snapshotsInRange: number;
  totalSnapshots: number;
  historyStartsAt: string | null;
  firstAt: string | null;
  lastAt: string | null;
}
