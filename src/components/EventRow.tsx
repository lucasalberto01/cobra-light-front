import {
  Activity,
  ArrowRightCircle,
  CheckCircle2,
  CirclePlus,
  Repeat2,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import clsx from 'clsx';
import { DeltaChip } from './Badges';
import { formatDateTime, formatHM, formatRelative } from '@/lib/format';
import type { EventItem } from '@shared/types';

function iconFor(type: string) {
  switch (type) {
    case 'occurrence_new':
      return CirclePlus;
    case 'occurrence_closed':
      return CheckCircle2;
    case 'occurrence_status':
      return ArrowRightCircle;
    case 'occurrence_affected_up':
    case 'region_worse':
      return TrendingUp;
    case 'occurrence_affected_down':
    case 'region_better':
      return TrendingDown;
    case 'occurrence_teams_reassigned':
      return Repeat2;
    case 'occurrence_teams_up':
    case 'occurrence_teams_down':
      return Users;
    case 'state_change':
      return Activity;
    default:
      return Activity;
  }
}

export function EventRow({
  event,
  timeMode = 'clock',
  showDay,
  now,
}: {
  event: EventItem;
  timeMode?: 'relative' | 'clock';
  showDay?: boolean;
  now?: number;
}) {
  const Icon = iconFor(event.type);
  const hasDelta = event.delta !== null && event.delta !== undefined && Math.abs(event.delta) > 0;
  return (
    <li className={clsx('event-row', `event-${event.severity}`)}>
      <span className="event-icon" aria-hidden="true">
        <Icon size={15} strokeWidth={2.1} />
      </span>
      <div className="event-copy">
        <div className="event-title-line">
          <strong>{event.title}</strong>
          {hasDelta ? (
            <DeltaChip
              value={event.delta}
              format={event.metric === 'teams' ? 'int' : 'int'}
              tone={event.severity === 'positive' ? 'positive' : event.severity === 'negative' ? 'negative' : 'neutral'}
              size="sm"
            />
          ) : null}
        </div>
        <p>{event.description}</p>
        <time title={formatDateTime(event.createdAt)}>
          {timeMode === 'relative' ? formatRelative(event.createdAt, now) : `${showDay ? `${formatDateTime(event.createdAt)}` : formatHM(event.createdAt)}`}
        </time>
      </div>
    </li>
  );
}
