import { formatDateISO } from './db.js';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0
});

export function formatINR(amount) {
  const num = Number(amount) || 0;
  const sign = num < 0 ? '-' : '';
  return `${sign}₹${inrFormatter.format(Math.round(Math.abs(num)))}`;
}

export function formatINRCompact(amount) {
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

export function getPeriodRange(period, anchorDate) {
  const a = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate());
  let start, end, prevStart, prevEnd, label;

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  if (period === 'daily') {
    start = new Date(a);
    end = new Date(a);
    prevStart = new Date(a); prevStart.setDate(a.getDate() - 1);
    prevEnd = new Date(prevStart);
    label = `${a.getDate()} ${monthNames[a.getMonth()]} ${a.getFullYear()}`;
  } else if (period === 'weekly') {
    const day = a.getDay();
    const diffToMon = (day + 6) % 7;
    start = new Date(a); start.setDate(a.getDate() - diffToMon);
    end = new Date(start); end.setDate(start.getDate() + 6);
    prevStart = new Date(start); prevStart.setDate(start.getDate() - 7);
    prevEnd = new Date(end); prevEnd.setDate(end.getDate() - 7);
    label = `${start.getDate()} ${monthNames[start.getMonth()]} – ${end.getDate()} ${monthNames[end.getMonth()]}`;
  } else if (period === 'monthly') {
    start = new Date(a.getFullYear(), a.getMonth(), 1);
    end = new Date(a.getFullYear(), a.getMonth() + 1, 0);
    prevStart = new Date(a.getFullYear(), a.getMonth() - 1, 1);
    prevEnd = new Date(a.getFullYear(), a.getMonth(), 0);
    label = `${monthNames[a.getMonth()]} ${a.getFullYear()}`;
  } else if (period === 'quarterly') {
    const q = Math.floor(a.getMonth() / 3);
    start = new Date(a.getFullYear(), q * 3, 1);
    end = new Date(a.getFullYear(), q * 3 + 3, 0);
    prevStart = new Date(a.getFullYear(), (q - 1) * 3, 1);
    prevEnd = new Date(a.getFullYear(), q * 3, 0);
    label = `Q${q + 1} ${a.getFullYear()} (${monthNames[q * 3]}–${monthNames[q * 3 + 2]})`;
  } else if (period === 'yearly') {
    start = new Date(a.getFullYear(), 0, 1);
    end = new Date(a.getFullYear(), 11, 31);
    prevStart = new Date(a.getFullYear() - 1, 0, 1);
    prevEnd = new Date(a.getFullYear() - 1, 11, 31);
    label = `Year ${a.getFullYear()}`;
  } else {
    // all
    start = new Date(2000, 0, 1);
    end = new Date(2099, 11, 31);
    prevStart = null;
    prevEnd = null;
    label = 'All Time';
  }

  return {
    startISO: formatDateISO(start),
    endISO: formatDateISO(end),
    prevStartISO: prevStart ? formatDateISO(prevStart) : null,
    prevEndISO: prevEnd ? formatDateISO(prevEnd) : null,
    start,
    end,
    label
  };
}

export function shiftAnchorDate(period, anchorDate, delta) {
  const d = new Date(anchorDate);
  if (period === 'daily') d.setDate(d.getDate() + delta);
  else if (period === 'weekly') d.setDate(d.getDate() + delta * 7);
  else if (period === 'monthly') d.setMonth(d.getMonth() + delta);
  else if (period === 'quarterly') d.setMonth(d.getMonth() + delta * 3);
  else if (period === 'yearly') d.setFullYear(d.getFullYear() + delta);
  return d;
}

export function computeAnalytics({ transactions, categories, members, period, anchorDate, memberFilter }) {
  const range = getPeriodRange(period, anchorDate);
  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const memberMap = Object.fromEntries(members.map((m) => [m.id, m]));

  const filteredAll = memberFilter && memberFilter !== 'all'
    ? transactions.filter((t) => t.memberId === memberFilter)
    : transactions;

  const currentTxs = filteredAll.filter((t) => t.date >= range.startISO && t.date <= range.endISO);
  const prevTxs = range.prevStartISO
    ? filteredAll.filter((t) => t.date >= range.prevStartISO && t.date <= range.prevEndISO)
    : [];

  const sumByType = (list, type) => list.filter((t) => t.type === type).reduce((acc, t) => acc + Number(t.amount), 0);

  const income = sumByType(currentTxs, 'income');
  const expense = sumByType(currentTxs, 'expense');
  const invested = sumByType(currentTxs, 'savings');
  const netBalance = income - expense;
  const savingsRate = income > 0 ? Math.round(((income - expense) / income) * 100) : 0;

  const prevIncome = sumByType(prevTxs, 'income');
  const prevExpense = sumByType(prevTxs, 'expense');
  const prevNet = prevIncome - prevExpense;

  const pctDelta = (curr, prev) => {
    if (!prev) return null;
    return Math.round(((curr - prev) / prev) * 100);
  };

  // No-Spend Days calculation (days within range up to today with zero expense transactions)
  const today = new Date();
  const effectiveEnd = range.end > today ? today : range.end;
  const effectiveStart = period === 'all' && currentTxs.length > 0
    ? new Date(currentTxs.map((t) => t.date).sort()[0])
    : range.start;

  const spendDaysSet = new Set(currentTxs.filter((t) => t.type === 'expense').map((t) => t.date));
  let totalDays = 0;
  let noSpendDays = 0;
  if (effectiveStart <= effectiveEnd) {
    const cursor = new Date(effectiveStart.getFullYear(), effectiveStart.getMonth(), effectiveStart.getDate());
    const capEnd = new Date(effectiveEnd.getFullYear(), effectiveEnd.getMonth(), effectiveEnd.getDate());
    let guard = 0;
    while (cursor <= capEnd && guard < 400) {
      totalDays++;
      if (!spendDaysSet.has(formatDateISO(cursor))) noSpendDays++;
      cursor.setDate(cursor.getDate() + 1);
      guard++;
    }
  }

  // Category Breakdown (Expenses)
  const catTotals = {};
  let fixedExpense = 0;
  let variableExpense = 0;
  for (const t of currentTxs) {
    if (t.type !== 'expense') continue;
    catTotals[t.categoryId] = (catTotals[t.categoryId] || 0) + Number(t.amount);
    const cat = catMap[t.categoryId];
    if (cat?.isFixed) fixedExpense += Number(t.amount);
    else variableExpense += Number(t.amount);
  }

  const categoryBreakdown = Object.entries(catTotals)
    .map(([id, value]) => ({
      id,
      name: catMap[id]?.name || id,
      color: catMap[id]?.color || '#64748b',
      icon: catMap[id]?.icon || 'circle',
      isFixed: !!catMap[id]?.isFixed,
      value,
      pct: expense > 0 ? Math.round((value / expense) * 100) : 0
    }))
    .sort((a, b) => b.value - a.value);

  // Member Breakdown (Expenses)
  const memberTotals = {};
  for (const t of currentTxs) {
    if (t.type !== 'expense') continue;
    memberTotals[t.memberId] = (memberTotals[t.memberId] || 0) + Number(t.amount);
  }
  const memberBreakdown = members
    .map((m) => ({
      id: m.id,
      name: `${m.emoji} ${m.name}`,
      color: m.color,
      value: memberTotals[m.id] || 0
    }))
    .sort((a, b) => b.value - a.value);

  // Cash-Flow Time Series
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const seriesLabels = [];
  const seriesIncome = [];
  const seriesExpense = [];
  const seriesSavings = [];

  if (period === 'yearly' || period === 'all' || period === 'quarterly') {
    const months = [];
    if (period === 'yearly') {
      for (let m = 0; m < 12; m++) months.push(`${range.start.getFullYear()}-${String(m + 1).padStart(2, '0')}`);
    } else if (period === 'quarterly') {
      const startM = range.start.getMonth();
      for (let m = startM; m < startM + 3; m++) months.push(`${range.start.getFullYear()}-${String(m + 1).padStart(2, '0')}`);
    } else {
      const uniqueMonths = Array.from(new Set(currentTxs.map((t) => t.date.slice(0, 7)))).sort();
      months.push(...uniqueMonths);
    }

    for (const ym of months) {
      const [yy, mm] = ym.split('-');
      seriesLabels.push(`${monthNames[Number(mm) - 1]} ${period === 'all' ? yy.slice(2) : ''}`.trim());
      const mTxs = currentTxs.filter((t) => t.date.startsWith(ym));
      seriesIncome.push(sumByType(mTxs, 'income'));
      seriesExpense.push(sumByType(mTxs, 'expense'));
      seriesSavings.push(sumByType(mTxs, 'savings'));
    }
  } else {
    // Daily buckets across monthly / weekly / daily
    const cursor = new Date(range.start);
    while (cursor <= range.end) {
      const iso = formatDateISO(cursor);
      seriesLabels.push(period === 'monthly' ? `${cursor.getDate()}` : `${cursor.getDate()} ${monthNames[cursor.getMonth()]}`);
      const dTxs = currentTxs.filter((t) => t.date === iso);
      seriesIncome.push(sumByType(dTxs, 'income'));
      seriesExpense.push(sumByType(dTxs, 'expense'));
      seriesSavings.push(sumByType(dTxs, 'savings'));
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  // Sankey Data: Income Sources -> Total Cash Pool -> Expense Categories & Savings/Surplus
  const sankeyNodes = [];
  const sankeyLinks = [];
  const nodeNames = new Set();
  const ensureNode = (name, color) => {
    if (!nodeNames.has(name)) {
      nodeNames.add(name);
      sankeyNodes.push({ name, itemStyle: { color } });
    }
  };

  const incomeByCat = {};
  const savingsByCat = {};
  for (const t of currentTxs) {
    if (t.type === 'income') incomeByCat[t.categoryId] = (incomeByCat[t.categoryId] || 0) + Number(t.amount);
    if (t.type === 'savings') savingsByCat[t.categoryId] = (savingsByCat[t.categoryId] || 0) + Number(t.amount);
  }

  const poolName = 'Household Pool';
  const hasIncome = Object.keys(incomeByCat).length > 0;
  const hasOutflow = categoryBreakdown.length > 0 || Object.keys(savingsByCat).length > 0;

  if (hasIncome && hasOutflow) {
    ensureNode(poolName, '#0ea5e9');
    for (const [cid, val] of Object.entries(incomeByCat)) {
      if (val <= 0) continue;
      const name = catMap[cid]?.name || cid;
      ensureNode(name, catMap[cid]?.color || '#10b981');
      sankeyLinks.push({ source: name, target: poolName, value: val });
    }

    for (const item of categoryBreakdown.slice(0, 7)) {
      if (item.value <= 0) continue;
      ensureNode(item.name, item.color);
      sankeyLinks.push({ source: poolName, target: item.name, value: item.value });
    }
    const otherExp = categoryBreakdown.slice(7).reduce((a, b) => a + b.value, 0);
    if (otherExp > 0) {
      ensureNode('Other Expenses', '#94a3b8');
      sankeyLinks.push({ source: poolName, target: 'Other Expenses', value: otherExp });
    }

    for (const [cid, val] of Object.entries(savingsByCat)) {
      if (val <= 0) continue;
      const name = catMap[cid]?.name || cid;
      ensureNode(name, catMap[cid]?.color || '#6366f1');
      sankeyLinks.push({ source: poolName, target: name, value: val });
    }

    const unallocatedCash = Math.max(0, income - expense - invested);
    if (unallocatedCash > 0) {
      ensureNode('Cash Surplus', '#10b981');
      sankeyLinks.push({ source: poolName, target: 'Cash Surplus', value: unallocatedCash });
    }
  }

  // Heatmap Calendar Data (for anchor year or selected month's year)
  const heatmapYear = anchorDate.getFullYear();
  const dailyExpenseMap = {};
  for (const t of filteredAll) {
    if (t.type === 'expense' && t.date.startsWith(`${heatmapYear}-`)) {
      dailyExpenseMap[t.date] = (dailyExpenseMap[t.date] || 0) + Number(t.amount);
    }
  }
  const heatmapData = [];
  const hmStart = new Date(heatmapYear, 0, 1);
  const hmEnd = new Date(heatmapYear, 11, 31);
  const hmCursor = new Date(hmStart);
  while (hmCursor <= hmEnd) {
    const iso = formatDateISO(hmCursor);
    heatmapData.push([iso, dailyExpenseMap[iso] || 0]);
    hmCursor.setDate(hmCursor.getDate() + 1);
  }

  return {
    range,
    currentTxs,
    kpis: {
      income,
      expense,
      invested,
      netBalance,
      savingsRate,
      noSpendDays,
      totalDays,
      incomeDelta: pctDelta(income, prevIncome),
      expenseDelta: pctDelta(expense, prevExpense),
      netDelta: pctDelta(netBalance, prevNet)
    },
    fixedExpense,
    variableExpense,
    categoryBreakdown,
    memberBreakdown,
    cashFlowSeries: {
      labels: seriesLabels,
      income: seriesIncome,
      expense: seriesExpense,
      savings: seriesSavings
    },
    sankey: { nodes: sankeyNodes, links: sankeyLinks },
    heatmap: { year: heatmapYear, data: heatmapData }
  };
}
