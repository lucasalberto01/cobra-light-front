import type { ReactNode } from 'react';
import clsx from 'clsx';

interface PanelProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
  id?: string;
}

export function Panel({ title, subtitle, icon, action, children, className, bodyClassName, flush, id }: PanelProps) {
  const hasHead = title !== undefined || action !== undefined;
  return (
    <section className={clsx('panel', className)} id={id}>
      {hasHead ? (
        <header className="panel-head">
          <div className="panel-title-wrap">
            {icon ? <span className="panel-icon">{icon}</span> : null}
            <div className="panel-title-copy">
              {title !== undefined ? <h2 className="panel-title">{title}</h2> : null}
              {subtitle ? <p className="panel-subtitle">{subtitle}</p> : null}
            </div>
          </div>
          {action ? <div className="panel-action">{action}</div> : null}
        </header>
      ) : null}
      <div className={clsx('panel-body', flush && 'panel-body-flush', bodyClassName)}>{children}</div>
    </section>
  );
}
