import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { ApiClientError } from '@/lib/api';

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const message = error instanceof ApiClientError ? error.message : error instanceof Error ? error.message : 'Não foi possível carregar os dados.';
  return (
    <div className={compact ? 'state-box state-box-compact' : 'state-box'}>
      <span className="state-icon state-icon-error">
        <AlertTriangle size={22} />
      </span>
      <strong>Algo saiu do trilho</strong>
      <p>{message}</p>
      {onRetry ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw size={14} /> Tentar novamente
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="state-box">
      <span className="state-icon">{icon ?? <Inbox size={22} />}</span>
      <strong>{title}</strong>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  );
}

export function Skeleton({ height = 16, width = '100%', radius = 8, className = '' }: { height?: number | string; width?: number | string; radius?: number; className?: string }) {
  return <span className={`skeleton ${className}`} style={{ height, width, borderRadius: radius }} />;
}

export function PanelSkeleton({ rows = 4, height = 280 }: { rows?: number; height?: number }) {
  return (
    <div className="panel-skeleton" style={{ minHeight: height }}>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="panel-skeleton-row">
          <Skeleton height={12} width={`${30 + ((index * 17) % 35)}%`} />
          <Skeleton height={12} width={`${12 + ((index * 11) % 20)}%`} />
        </div>
      ))}
    </div>
  );
}
