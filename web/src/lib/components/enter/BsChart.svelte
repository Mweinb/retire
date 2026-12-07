<!-- "Net Worth & Asset History" chart (enter.js renderBsHistoricalChart). Chart.js is
     loaded on first use; without a 2D canvas (tests) nothing is drawn. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import { bsChartConfig } from '../../app/bsChart';
  import type { ChartMetric, ChartSeries } from '../../plan/bsView';

  interface Props {
    series: ChartSeries;
    metric: ChartMetric;
  }
  let { series, metric }: Props = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  let chart: { destroy(): void } | null = null;

  let token = 0;
  $effect(() => {
    const cfg = bsChartConfig(series, metric); // tracks series and metric
    const el = canvas;
    if (!el || !el.getContext?.('2d')) return;
    const mine = ++token;
    import('chart.js/auto').then(({ default: Chart }) => {
      if (mine !== token) return;
      chart?.destroy();
      chart = new Chart(el, cfg as any);
    });
  });

  onDestroy(() => {
    token++;
    chart?.destroy();
  });
</script>

<div style="height: 320px; position: relative;">
  <canvas id="bsHistoricalChart" bind:this={canvas}></canvas>
</div>
