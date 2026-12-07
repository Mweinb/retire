import { describe, expect, it } from 'vitest';
import { bsChartConfig, toUtcDays } from '../../src/lib/app/bsChart';
import { chartLabels, type ChartSeries } from '../../src/lib/plan/bsView';

function makeSeries(dates: string[], values: number[]): ChartSeries {
  return {
    dates,
    labels: chartLabels(dates),
    gross: values,
    liquid: values,
    netRetirement: values,
    pretax: values,
    roth: values.map(() => 0),
    taxableHsa: values.map(() => 0),
    cash: values.map(() => 0),
    other: values.map(() => 0),
    homeEquity: values.map(() => 0),
  };
}

describe('bsChartConfig', () => {
  it('uses a proportional linear UTC-day x-axis for line metrics with calendar ticks and tooltip titles', () => {
    const s = makeSeries(['2024-01-01', '2024-02-01', '2026-01-01'], [100, 110, 200]);
    const cfg = bsChartConfig(s, 'gross_net_worth') as any;

    expect(cfg.type).toBe('line');
    expect(cfg.options.scales.x.type).toBe('linear');
    const pts = cfg.data.datasets[0].data;
    expect(pts.map((p: any) => p.y)).toEqual([100, 110, 200]);
    const gapShort = pts[1].x - pts[0].x;
    const gapLong = pts[2].x - pts[1].x;
    expect(gapShort).toBe(31);
    expect(gapLong).toBeGreaterThan(gapShort * 20);
    expect(cfg.options.plugins.tooltip.callbacks.title([{ dataIndex: 1 }])).toBe('Feb 2024');
  });

  it('pads a single column symmetrically and disambiguates close same-month dates', () => {
    const single = bsChartConfig(makeSeries(['2026-03-15'], [50000]), 'liquid_net_worth') as any;
    const day = toUtcDays('2026-03-15');
    expect(single.options.scales.x.min).toBe(day - 15);
    expect(single.options.scales.x.max).toBe(day + 15);

    const sameMonth = bsChartConfig(makeSeries(['2026-03-01', '2026-03-31'], [50000, 55000]), 'net_retirement') as any;
    expect(sameMonth.options.plugins.tooltip.callbacks.title([{ dataIndex: 0 }])).toBe('Mar 1, 2026');
    expect(sameMonth.options.plugins.tooltip.callbacks.title([{ dataIndex: 1 }])).toBe('Mar 31, 2026');
    expect(sameMonth.options.scales.x.ticks.callback(toUtcDays('2026-03-01'))).toBe('Mar 1, 2026');
  });

  it('keeps the Asset Breakdown stacked bar chart on an evenly spaced categorical x-axis', () => {
    const s = makeSeries(['2026-03-01', '2026-03-31', '2026-06-30'], [100, 120, 150]);
    const cfg = bsChartConfig(s, 'breakdown') as any;
    expect(cfg.type).toBe('bar');
    expect(cfg.options.scales.x).toEqual({});
    expect(cfg.data.labels).toEqual(['Mar 1, 2026', 'Mar 31, 2026', 'Jun 2026']);
    expect(cfg.data.datasets[0].data).toEqual([100, 120, 150]);
    expect(cfg.data.datasets[0].stack).toBe('assets');
  });
});
