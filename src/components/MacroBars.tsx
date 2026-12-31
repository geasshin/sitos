import type { GaugeMetric } from '../domain/balance';
import { formatNumber } from '../domain/units';

const BAR_STYLES: Record<GaugeMetric['color'], { grad: string; glow: string; track: string }> = {
  orange: {
    grad: 'linear-gradient(90deg, #FF7B47 0%, #F4511E 100%)',
    glow: '0 2px 8px -1px rgba(244, 81, 30, 0.38)',
    track: '#F0F1F5',
  },
  coral: {
    grad: 'linear-gradient(90deg, #FF7466 0%, #EA4335 100%)',
    glow: '0 2px 8px -1px rgba(234, 67, 53, 0.36)',
    track: '#F0F1F5',
  },
  green: {
    grad: 'linear-gradient(90deg, #3CD68C 0%, #16A362 100%)',
    glow: '0 2px 8px -1px rgba(22, 163, 98, 0.34)',
    track: '#F0F1F5',
  },
  amber: {
    grad: 'linear-gradient(90deg, #FFD152 0%, #F59E0B 100%)',
    glow: '0 2px 8px -1px rgba(245, 158, 11, 0.35)',
    track: '#F0F1F5',
  },
  blue: {
    grad: 'linear-gradient(90deg, #5AA9FA 0%, #257CE4 100%)',
    glow: '0 2px 8px -1px rgba(37, 124, 228, 0.34)',
    track: '#F0F1F5',
  },
  purple: {
    grad: 'linear-gradient(90deg, #A486F5 0%, #7551DE 100%)',
    glow: '0 2px 8px -1px rgba(117, 81, 222, 0.34)',
    track: '#F0F1F5',
  },
};

export function MacroProgressBar({
  metric,
  compact = false,
}: {
  metric: GaugeMetric;
  compact?: boolean;
}) {
  const width = Math.min(100, Math.max(0, metric.pct));
  const style = BAR_STYLES[metric.color];

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={`${compact ? 'text-[13px]' : 'text-[13.5px]'} font-semibold text-[#232834]`}>
          {metric.label}
        </span>
        <span className={`${compact ? 'text-[12.5px]' : 'text-[13px]'} tabular text-[#767F90]`}>
          <strong className="font-bold text-[#12151D]">{formatNumber(metric.value)}</strong>
          {' / '}
          {formatNumber(metric.target)} {metric.unit}
        </span>
      </div>
      <div
        className={`${compact ? 'h-[9px]' : 'h-[11px]'} w-full rounded-full overflow-hidden`}
        style={{
          backgroundColor: style.track,
          boxShadow: 'inset 0 1px 1.5px rgba(15, 23, 42, 0.06)',
        }}
      >
        <div
          className="h-full rounded-full transition-all duration-500 ease-out relative"
          style={{
            width: `${width}%`,
            background: style.grad,
            boxShadow: width > 6 ? style.glow : 'none',
          }}
        >
          <span
            className="block w-full h-[40%] rounded-full"
            style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.38), transparent)' }}
          />
        </div>
      </div>
    </div>
  );
}
