const TZ = 'America/Sao_Paulo';

const intFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const oneFmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const twoFmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmtInt(value: number | null | undefined, fallback = '—'): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return fallback;
  return intFmt.format(Number(value));
}

export function fmtDec(value: number | null | undefined, digits = 1, fallback = '—'): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return fallback;
  const n = Number(value);
  if (digits === 0) return intFmt.format(n);
  if (digits === 1) return oneFmt.format(n);
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}

export function fmtCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${fmtDec(value / 1_000_000, 1)} mi`;
  if (abs >= 1_000) return `${fmtDec(value / 1_000, 1)} mil`;
  return fmtInt(value);
}

export function fmtSigned(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${digits === 0 ? fmtInt(Math.abs(n)) : fmtDec(Math.abs(n), digits)}`;
}

export function fmtPct(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${fmtDec(value, digits)}%`;
}

export function fmtHours(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  if (n >= 100) return `${fmtDec(n, 0)} h`;
  if (n >= 10) return `${fmtDec(n, 1)} h`;
  return `${fmtDec(n, 1)} h`;
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}min ${String(s % 60).padStart(2, '0')}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}min`;
}

export function toMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function formatRelative(iso: string | null | undefined, now: number = Date.now()): string {
  const ms = toMs(iso);
  if (!ms) return '—';
  const diff = Math.round((now - ms) / 1000);
  if (diff < 5) return 'agora';
  if (diff < 60) return `há ${diff}s`;
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  if (diff < 86400 * 30) return `há ${Math.floor(diff / 86400)} d`;
  return formatDate(iso);
}

export function formatCountdown(iso: string | null | undefined, now: number = Date.now()): string {
  const ms = toMs(iso);
  if (!ms) return '—';
  const diff = Math.round((ms - now) / 1000);
  if (diff <= 0) return 'agora';
  if (diff < 60) return `${diff}s`;
  return `${Math.floor(diff / 60)}min ${String(diff % 60).padStart(2, '0')}s`;
}

const timeFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const hmFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const dateFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' });
const longDateFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: 'long' });
const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

export function formatTime(iso: string | null | undefined): string {
  const ms = toMs(iso);
  return ms ? timeFmt.format(ms).replace(/:/g, ':') : '—';
}

export function formatClock(ms: number): string {
  return timeFmt.format(ms);
}

export function formatHM(iso: string | number | null | undefined): string {
  if (iso === null || iso === undefined) return '—';
  const ms = typeof iso === 'number' ? iso : toMs(iso);
  return ms ? hmFmt.format(ms) : '—';
}

export function formatDateTime(iso: string | null | undefined): string {
  const ms = toMs(iso);
  return ms ? dateTimeFmt.format(ms) : '—';
}

export function formatDate(iso: string | null | undefined): string {
  const ms = toMs(iso);
  return ms ? dateFmt.format(ms).replace('.', '') : '—';
}

export function formatLongDate(ms: number): string {
  const raw = longDateFmt.format(ms);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function dayKey(iso: string | number): string {
  const ms = typeof iso === 'number' ? iso : toMs(iso);
  return ms ? dayKeyFmt.format(ms) : '';
}

export function dayHeading(iso: string | number, now: number = Date.now()): string {
  const key = dayKey(iso);
  const today = dayKey(now);
  const yesterday = dayKey(now - 86400_000);
  const ms = typeof iso === 'number' ? iso : toMs(iso);
  if (key === today) return 'Hoje';
  if (key === yesterday) return 'Ontem';
  return formatDate(new Date(ms).toISOString());
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${fmtDec(ms / 1000, 2)} s`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${fmtDec(bytes / 1024, 1)} KB`;
  return `${fmtDec(bytes / (1024 * 1024), 1)} MB`;
}

export type DeltaFormat = 'int' | 'pct' | 'pp' | 'chi' | 'hours';

export function formatDeltaValue(value: number, format: DeltaFormat): string {
  const abs = Math.abs(value);
  if (format === 'pp') return `${fmtSigned(value, 2)} pp`;
  if (format === 'pct') return `${fmtSigned(value, 2)}%`;
  if (format === 'chi') return fmtSigned(value, abs >= 100 ? 0 : abs >= 10 ? 1 : 2);
  if (format === 'hours') return `${fmtSigned(value, 1)} h`;
  return fmtSigned(value, 0);
}

export function toneForDelta(delta: number, higherIsBetter: boolean): 'positive' | 'negative' | 'neutral' {
  if (!delta || Math.abs(delta) < 1e-9) return 'neutral';
  return (delta > 0) === higherIsBetter ? 'positive' : 'negative';
}

export function csvDownload(filename: string, rows: Array<Array<string | number | null | undefined>>): void {
  const escape = (value: string | number | null | undefined): string => {
    if (value === null || value === undefined) return '';
    const text = String(value).replace(/"/g, '""');
    return /[";\n\r]/.test(text) ? `"${text}"` : text;
  };
  const content = '\uFEFF' + rows.map((row) => row.map(escape).join(';')).join('\r\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function pluralize(n: number, singular: string, plural: string): string {
  return `${fmtInt(n)} ${n === 1 ? singular : plural}`;
}
