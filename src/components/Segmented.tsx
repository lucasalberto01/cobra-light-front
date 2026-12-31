import clsx from 'clsx';

interface SegmentedProps<T extends string> {
  options: Array<{ value: T; label: string; title?: string }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
}

export function Segmented<T extends string>({ options, value, onChange, ariaLabel, size = 'sm' }: SegmentedProps<T>) {
  return (
    <div className={clsx('segmented', size === 'md' && 'segmented-md')} role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={clsx('segmented-item', option.value === value && 'is-active')}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          title={option.title}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
