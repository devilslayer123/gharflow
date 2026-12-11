import { formatINR, formatINRCompact } from './analytics.js';

const chartInstances = new Map();

function getThemeColors(isDark) {
  return {
    text: isDark ? '#e2e8f0' : '#0f172a',
    muted: isDark ? '#94a3b8' : '#64748b',
    border: isDark ? '#1e293b' : '#e2e8f0',
    cardBg: isDark ? '#111827' : '#ffffff',
    tooltipBg: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.97)',
    gridLine: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)'
  };
}

function getOrCreateChart(elId) {
  const el = document.getElementById(elId);
  if (!el) return null;
  if (chartInstances.has(elId)) {
    const existing = chartInstances.get(elId);
    if (existing.getDom() === el) return existing;
    existing.dispose();
  }
  const instance = window.echarts.init(el);
  chartInstances.set(elId, instance);
  return instance;
}

export function resizeAllCharts() {
  for (const chart of chartInstances.values()) {
    try { chart.resize(); } catch (_) {}
  }
}

export function disposeAllCharts() {
  for (const chart of chartInstances.values()) {
    try { chart.dispose(); } catch (_) {}
  }
  chartInstances.clear();
}

export function renderCashFlowChart(elId, series, period, isDark) {
  const chart = getOrCreateChart(elId);
  if (!chart) return;
  const theme = getThemeColors(isDark);
  const isBar = period === 'yearly' || period === 'quarterly' || period === 'all' || period === 'weekly';

  chart.setOption({
    animationDuration: 450,
    tooltip: {
      trigger: 'axis',
      backgroundColor: theme.tooltipBg,
      borderColor: theme.border,
      textStyle: { color: theme.text, fontSize: 12 },
      formatter: (params) => {
        if (!params.length) return '';
        let html = `<div style="font-weight:700;margin-bottom:6px">${params[0].axisValue}</div>`;
        for (const p of params) {
          html += `<div style="display:flex;justify-content:space-between;gap:14px;margin:2px 0">
            <span>${p.marker} ${p.seriesName}</span>
            <strong style="font-variant-numeric:tabular-nums">${formatINR(p.value)}</strong>
          </div>`;
        }
        return html;
      }
    },
    legend: {
      top: 0,
      textStyle: { color: theme.muted, fontSize: 12 },
      itemWidth: 12,
      itemHeight: 8
    },
    grid: { left: 10, right: 14, top: 38, bottom: 24, containLabel: true },
    xAxis: {
      type: 'category',
      data: series.labels,
      axisLine: { lineStyle: { color: theme.border } },
      axisLabel: { color: theme.muted, fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: theme.gridLine, type: 'dashed' } },
      axisLabel: { color: theme.muted, fontSize: 11, formatter: (v) => formatINRCompact(v) }
    },
    series: [
      {
        name: 'Income',
        type: isBar ? 'bar' : 'line',
        smooth: 0.35,
        barMaxWidth: 22,
        itemStyle: { color: '#10b981', borderRadius: [6, 6, 0, 0] },
        areaStyle: isBar ? undefined : { color: 'rgba(16, 185, 129, 0.14)' },
        data: series.income
      },
      {
        name: 'Expense',
        type: isBar ? 'bar' : 'line',
        smooth: 0.35,
        barMaxWidth: 22,
        itemStyle: { color: '#f43f5e', borderRadius: [6, 6, 0, 0] },
        areaStyle: isBar ? undefined : { color: 'rgba(244, 63, 94, 0.14)' },
        data: series.expense
      },
      {
        name: 'Savings',
        type: isBar ? 'bar' : 'line',
        smooth: 0.35,
        barMaxWidth: 22,
        itemStyle: { color: '#6366f1', borderRadius: [6, 6, 0, 0] },
        areaStyle: isBar ? undefined : { color: 'rgba(99, 102, 241, 0.12)' },
        data: series.savings
      }
    ]
  }, true);
}

export function renderSankeyChart(elId, sankey, isDark) {
  const chart = getOrCreateChart(elId);
  if (!chart) return;
  const theme = getThemeColors(isDark);

  if (!sankey.links.length) {
    chart.clear();
    chart.setOption({
      title: {
        text: 'Add both Income & Expenses in this period to see Cash Flow',
        left: 'center',
        top: 'middle',
        textStyle: { color: theme.muted, fontSize: 13, fontWeight: 500 }
      }
    });
    return;
  }

  chart.setOption({
    animationDuration: 500,
    tooltip: {
      trigger: 'item',
      backgroundColor: theme.tooltipBg,
      borderColor: theme.border,
      textStyle: { color: theme.text, fontSize: 12 },
      formatter: (p) => {
        if (p.dataType === 'edge') {
          return `<strong>${p.data.source} → ${p.data.target}</strong><br/>${formatINR(p.data.value)}`;
        }
        return `<strong>${p.name}</strong><br/>${formatINR(p.value)}`;
      }
    },
    series: [
      {
        type: 'sankey',
        left: 12,
        right: 110,
        top: 12,
        bottom: 12,
        nodeWidth: 16,
        nodeGap: 12,
        emphasis: { focus: 'adjacency' },
        lineStyle: { color: 'gradient', curveness: 0.5, opacity: 0.42 },
        label: {
          color: theme.text,
          fontSize: 11,
          fontWeight: 600,
          formatter: (p) => `${p.name}`
        },
        data: sankey.nodes,
        links: sankey.links
      }
    ]
  }, true);
}

export function renderCategoryDonut(elId, breakdown, totalExpense, isDark, onSelectCategory) {
  const chart = getOrCreateChart(elId);
  if (!chart) return;
  const theme = getThemeColors(isDark);

  if (!breakdown.length) {
    chart.clear();
    chart.setOption({
      title: {
        text: 'No expenses in this period',
        left: 'center',
        top: 'middle',
        textStyle: { color: theme.muted, fontSize: 13, fontWeight: 500 }
      }
    });
    return;
  }

  chart.setOption({
    animationDuration: 450,
    tooltip: {
      trigger: 'item',
      backgroundColor: theme.tooltipBg,
      borderColor: theme.border,
      textStyle: { color: theme.text, fontSize: 12 },
      formatter: (p) => `<strong>${p.name}</strong><br/>${formatINR(p.value)} (${p.percent}%)`
    },
    title: {
      text: formatINRCompact(totalExpense),
      subtext: 'Total Spend',
      left: 'center',
      top: '39%',
      textStyle: { color: theme.text, fontSize: 19, fontWeight: 800 },
      subtextStyle: { color: theme.muted, fontSize: 11 }
    },
    series: [
      {
        name: 'Category',
        type: 'pie',
        radius: ['56%', '82%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        itemStyle: { borderRadius: 7, borderColor: theme.cardBg, borderWidth: 2 },
        label: { show: false },
        data: breakdown.map((c) => ({
          value: c.value,
          name: c.name,
          categoryId: c.id,
          itemStyle: { color: c.color }
        }))
      }
    ]
  }, true);

  chart.off('click');
  if (onSelectCategory) {
    chart.on('click', (params) => {
      if (params?.data?.categoryId) onSelectCategory(params.data.categoryId);
    });
  }
}

export function renderHeatmapChart(elId, heatmap, isDark) {
  const chart = getOrCreateChart(elId);
  if (!chart) return;
  const theme = getThemeColors(isDark);

  chart.setOption({
    animationDuration: 400,
    tooltip: {
      position: 'top',
      backgroundColor: theme.tooltipBg,
      borderColor: theme.border,
      textStyle: { color: theme.text, fontSize: 12 },
      formatter: (p) => {
        const [dt, val] = p.value;
        return val === 0
          ? `<strong>${dt}</strong><br/><span style="color:#10b981;font-weight:700">No-Spend Day ✨</span>`
          : `<strong>${dt}</strong><br/>Spent: <strong>${formatINR(val)}</strong>`;
      }
    },
    visualMap: {
      type: 'piecewise',
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      textStyle: { color: theme.muted, fontSize: 10 },
      pieces: [
        { value: 0, label: 'No Spend', color: isDark ? '#064e3b' : '#d1fae5' },
        { gt: 0, lte: 300, label: '≤₹300', color: isDark ? '#1e3a5f' : '#bae6fd' },
        { gt: 300, lte: 1000, label: '₹300–1k', color: '#f59e0b' },
        { gt: 1000, lte: 5000, label: '₹1k–5k', color: '#f97316' },
        { gt: 5000, label: '>₹5k', color: '#e11d48' }
      ]
    },
    calendar: {
      top: 26,
      left: 34,
      right: 16,
      bottom: 42,
      range: String(heatmap.year),
      cellSize: ['auto', 15],
      splitLine: { show: true, lineStyle: { color: theme.border, width: 1 } },
      itemStyle: { borderWidth: 2, borderColor: theme.cardBg, color: isDark ? '#1e293b' : '#f1f5f9' },
      yearLabel: { show: false },
      monthLabel: { color: theme.muted, fontSize: 11 },
      dayLabel: { color: theme.muted, fontSize: 10, firstDay: 1 }
    },
    series: [
      {
        type: 'heatmap',
        coordinateSystem: 'calendar',
        data: heatmap.data
      }
    ]
  }, true);
}

export function renderMemberChart(elId, memberBreakdown, isDark) {
  const chart = getOrCreateChart(elId);
  if (!chart) return;
  const theme = getThemeColors(isDark);

  chart.setOption({
    animationDuration: 400,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: theme.tooltipBg,
      borderColor: theme.border,
      textStyle: { color: theme.text, fontSize: 12 },
      formatter: (p) => `<strong>${p[0].name}</strong><br/>${formatINR(p[0].value)}`
    },
    grid: { left: 10, right: 24, top: 10, bottom: 10, containLabel: true },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: theme.gridLine, type: 'dashed' } },
      axisLabel: { color: theme.muted, fontSize: 11, formatter: (v) => formatINRCompact(v) }
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: memberBreakdown.map((m) => m.name),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: theme.text, fontSize: 12, fontWeight: 600 }
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 22,
        data: memberBreakdown.map((m) => ({
          value: m.value,
          itemStyle: { color: m.color, borderRadius: [0, 8, 8, 0] }
        }))
      }
    ]
  }, true);
}
