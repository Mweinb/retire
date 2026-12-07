// Chart.js configuration for the Balance Sheet's "Net Worth & Asset History" chart,
// kept pure so it can be unit-tested without a 2D canvas.
import { formatMoney } from './format';
import { type ChartMetric, type ChartSeries, normalizeEditableDate } from '../plan/bsView';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

export function toUtcDays(dateStr: string): number {
  const norm = normalizeEditableDate(dateStr);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(norm);
  if (!m) return 0;
  return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
}

export function formatUtcDays(days: number, includeDay: boolean): string {
  const dt = new Date(days * DAY_MS);
  const y = dt.getUTCFullYear();
  const m = MONTHS[dt.getUTCMonth()];
  return includeDay ? `${m} ${dt.getUTCDate()}, ${y}` : `${m} ${y}`;
}

export function calendarTicks(minDays: number, maxDays: number, pointDays: number[]): { values: number[]; includeDay: boolean } {
  const span = maxDays - minDays;
  if (pointDays.length === 1) return { values: [pointDays[0]], includeDay: true };
  if (span <= 65) return { values: pointDays, includeDay: true };

  const start = new Date(minDays * DAY_MS);
  const end = new Date(maxDays * DAY_MS);
  const totalMonths = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth());
  const stepMonths = totalMonths <= 8 ? 1 : totalMonths <= 20 ? 3 : totalMonths <= 48 ? 6 : Math.max(12, Math.ceil(totalMonths / 8 / 12) * 12);

  const out: number[] = [];
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth();
  if (stepMonths >= 12) {
    m = 0;
    if (Date.UTC(y, m, 1) / DAY_MS < minDays) y += 1;
  } else if (start.getUTCDate() > 1) {
    m += 1;
    if (m >= 12) {
      y += 1;
      m -= 12;
    }
  }
  while (true) {
    const val = Math.floor(Date.UTC(y, m, 1) / DAY_MS);
    if (val > maxDays) break;
    if (val >= minDays) out.push(val);
    m += stepMonths;
    while (m >= 12) {
      y += 1;
      m -= 12;
    }
  }
  return { values: out.length >= 2 ? out : pointDays, includeDay: out.length < 2 };
}

/** Axis labels: $1.2M / $350k, with more decimals when the ticks are close together. */
function yTick(v: number, ticks: { value: number }[]): string {
  const step = ticks.length > 1 ? Math.abs(ticks[1].value - ticks[0].value) : 0;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1000000) {
    const d = step > 0 && step < 10000 ? 3 : step > 0 && step < 100000 ? 2 : step >= 1000000 ? 0 : 1;
    return `${sign}$${(abs / 1000000).toFixed(d)}M`;
  }
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(step > 0 && step < 1000 ? 1 : 0)}k`;
  return `${sign}$${abs}`;
}

const lineDataset = (label: string, data: number[], color: string, fill: string, pointDays: number[]) => ({
  type: 'line' as const,
  data: {
    datasets: [{
      label,
      data: data.map((y, i) => ({ x: pointDays[i], y })),
      borderColor: color,
      backgroundColor: fill,
      fill: true,
      tension: 0.3,
      pointRadius: 5,
      pointHoverRadius: 7,
      borderWidth: 3,
    }],
  },
});

export function bsChartConfig(series: ChartSeries, metric: ChartMetric) {
  const isBar = metric === 'breakdown';
  const pointDays = (series.dates ?? []).map(toUtcDays);
  const base =
    metric === 'gross_net_worth' ? lineDataset('Gross Net Worth ($)', series.gross, '#3b82f6', 'rgba(59, 130, 246, 0.12)', pointDays)
    : metric === 'liquid_net_worth' ? lineDataset('Liquid Net Worth ($)', series.liquid, '#10b981', 'rgba(16, 185, 129, 0.12)', pointDays)
    : metric === 'net_retirement' ? lineDataset('Retirement Savings (Net of Income Tax) ($)', series.netRetirement, '#8b5cf6', 'rgba(139, 92, 246, 0.12)', pointDays)
    : {
        type: 'bar' as const,
        data: {
          labels: series.labels,
          datasets: [
            { label: 'Pretax Retirement', data: series.pretax, backgroundColor: '#3b82f6', stack: 'assets' },
            { label: 'Roth Accounts', data: series.roth, backgroundColor: '#8b5cf6', stack: 'assets' },
            { label: 'Taxable & HSA', data: series.taxableHsa, backgroundColor: '#06b6d4', stack: 'assets' },
            { label: 'Cash, Goals & Emergency', data: series.cash, backgroundColor: '#10b981', stack: 'assets' },
            { label: 'Other Accounts', data: series.other, backgroundColor: '#64748b', stack: 'assets' },
            { label: 'Home Equity', data: series.homeEquity, backgroundColor: '#f59e0b', stack: 'assets' },
          ],
        },
      };

  const hasPoints = pointDays.length > 0;
  const minData = hasPoints ? Math.min(...pointDays) : 0;
  const maxData = hasPoints ? Math.max(...pointDays) : 0;
  const span = maxData - minData;
  const pad = pointDays.length === 1 ? 15 : Math.max(3, Math.round(span * 0.04));
  const xTicks = hasPoints ? calendarTicks(minData, maxData, pointDays) : { values: [], includeDay: false };

  const xScale = isBar
    ? {}
    : {
        type: 'linear' as const,
        ...(hasPoints ? { min: minData - pad, max: maxData + pad } : {}),
        afterBuildTicks: (axis: any) => {
          if (xTicks.values.length) axis.ticks = xTicks.values.map((value) => ({ value }));
        },
        ticks: {
          autoSkip: true,
          autoSkipPadding: 12,
          maxRotation: 45,
          callback: (v: any) => formatUtcDays(Number(v), xTicks.includeDay),
        },
      };

  return {
    ...base,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top' as const, labels: { font: { family: 'Inter', weight: 600 } } },
        tooltip: {
          callbacks: {
            ...(!isBar ? {
              title: (items: any[]) => {
                const idx = items?.[0]?.dataIndex;
                return idx !== undefined && series.labels[idx] ? series.labels[idx] : '';
              },
            } : {}),
            label: (ctx: any) => `${ctx.dataset.label || ''}: ${formatMoney(ctx.parsed.y ?? ctx.parsed, true)}`,
          },
        },
      },
      scales: {
        x: xScale,
        y: { ticks: { callback: (v: any, _i: number, ticks: any[]) => yTick(Number(v), ticks) } },
      },
    },
  };
}
