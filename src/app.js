import {
  db,
  PAYMENT_MODES,
  formatDateISO,
  makeUid,
  seedDefaultsIfNeeded,
  loadDemoData,
  clearAllTransactions
} from './db.js';
import {
  formatINR,
  computeAnalytics,
  shiftAnchorDate
} from './analytics.js';
import {
  exportCSV,
  exportJSONBackup,
  importJSONBackup,
  mergeJSONBackup,
  exportPDFReport
} from './backup.js';
import {
  renderCashFlowChart,
  renderSankeyChart,
  renderCategoryDonut,
  renderHeatmapChart,
  renderMemberChart,
  resizeAllCharts,
  disposeAllCharts
} from './charts.js';

const state = {
  activeTab: 'quick',          // quick | dashboard | bills | history
  flowType: 'expense',         // expense | income | savings
  activeMember: 'home',
  timeSlotFilter: 'all',       // all | morning | daily | monthly
  period: 'monthly',           // daily | weekly | monthly | quarterly | yearly | all
  anchorDate: new Date(),
  dashMemberFilter: 'all',
  historyFlowFilter: 'all',
  historyMemberFilter: 'all',
  historyModeFilter: 'all',
  historyCategoryFilter: 'all',
  darkMode: localStorage.getItem('gf_dark') === 'true',
  elderMode: localStorage.getItem('gf_elder') === 'true',
  pinCode: localStorage.getItem('gf_pin') || '',
  pinUnlocked: !localStorage.getItem('gf_pin'),
  pinInput: '',
  pinError: false,

  // Loaded data caches
  categories: [],
  quickButtons: [],
  transactions: [],
  recurringBills: [],
  budgets: [],
  members: [],
  demoLoaded: false,
  lastBackupAt: null,

  // Active modals & toast
  modal: null,                 // null | { type: 'customPad' | 'quickAdjust' | 'payBill' | 'addPreset', ... }
  toast: null                  // null | { txId, label, amount, type, repeatPayload, timer }
};

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function playTapFeedback() {
  if (navigator.vibrate) {
    try { navigator.vibrate(18); } catch (_) {}
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(760, ctx.currentTime + 0.06);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
    setTimeout(() => ctx.close().catch(() => {}), 150);
  } catch (_) {}
}

async function refreshData() {
  const [categories, quickButtons, transactions, recurringBills, budgets, members, demoMeta, backupMeta] = await Promise.all([
    db.categories.orderBy('order').toArray(),
    db.quickButtons.toArray(),
    db.transactions.toArray(),
    db.recurringBills.orderBy('dueDay').toArray(),
    db.budgets.toArray(),
    db.members.orderBy('order').toArray(),
    db.meta.get('demoLoaded'),
    db.meta.get('lastBackupAt')
  ]);

  state.categories = categories;
  state.quickButtons = quickButtons.sort((a, b) => (b.tapCount || 0) - (a.tapCount || 0) || a.order - b.order);
  state.transactions = transactions;
  state.recurringBills = recurringBills;
  state.budgets = budgets;
  state.members = members;
  state.demoLoaded = !!demoMeta?.value;
  state.lastBackupAt = backupMeta?.value || null;
}

function applyBodyClasses() {
  document.body.classList.toggle('dark', state.darkMode);
  document.body.classList.toggle('elder-mode', state.elderMode);
}

function showUndoToast({ txId, label, amount, type, repeatPayload, message }) {
  if (state.toast?.timer) clearTimeout(state.toast.timer);
  const timer = setTimeout(() => {
    state.toast = null;
    renderToastOnly();
  }, 5500);
  state.toast = { txId, label, amount, type, repeatPayload, message, timer };
  renderToastOnly();
}

function renderToastOnly() {
  let container = document.getElementById('toast-root');
  if (!container) return;
  if (!state.toast) {
    container.innerHTML = '';
    return;
  }
  const t = state.toast;
  const sign = t.type === 'expense' ? '-' : '+';
  const msgHtml = t.message
    ? `<span>${esc(t.message)}</span>`
    : `<div>
        <div style="font-weight:700;font-size:14px">Added ${esc(t.label)}</div>
        <div style="font-size:12px;color:#94a3b8">${sign}${formatINR(t.amount)} logged locally</div>
      </div>`;

  container.innerHTML = `
    <div class="toast-container">
      <div class="undo-toast">
        ${msgHtml}
        <div class="toast-actions">
          ${t.repeatPayload ? `<button class="toast-btn repeat" data-action="toast-repeat">+1 Again</button>` : ''}
          ${t.txId ? `<button class="toast-btn undo" data-action="toast-undo">Undo</button>` : ''}
        </div>
      </div>
    </div>
  `;
}

async function logTransaction({ type, categoryId, label, amount, paymentMode, memberId, date, entryMode = 'quick_tap', recurringId = null, quickButtonId = null }) {
  const numAmount = Number(amount);
  if (!numAmount || numAmount <= 0) return;

  const txDate = date || formatDateISO(new Date());
  const tx = {
    uid: makeUid(),
    type,
    categoryId,
    label,
    amount: numAmount,
    paymentMode: paymentMode || 'upi',
    memberId: memberId || state.activeMember || 'home',
    date: txDate,
    createdAt: new Date().toISOString(),
    entryMode,
    recurringId
  };

  const txId = await db.transactions.add(tx);
  if (quickButtonId) {
    const qb = await db.quickButtons.get(quickButtonId);
    if (qb) await db.quickButtons.update(quickButtonId, { tapCount: (qb.tapCount || 0) + 1 });
  }

  playTapFeedback();
  await refreshData();
  render();

  showUndoToast({
    txId,
    label,
    amount: numAmount,
    type,
    repeatPayload: { type, categoryId, label, amount: numAmount, paymentMode: tx.paymentMode, memberId: tx.memberId, date: txDate, entryMode, quickButtonId }
  });
}

function getCurrentMonthBillStatus() {
  const ym = formatDateISO(new Date()).slice(0, 7);
  const monthTxs = state.transactions.filter((t) => t.date.startsWith(ym) && t.recurringId);
  const paidMap = new Map();
  for (const t of monthTxs) paidMap.set(t.recurringId, t);
  return state.recurringBills.map((bill) => ({
    ...bill,
    paidTx: paidMap.get(bill.id) || null
  }));
}

function getCategoryMap() {
  return Object.fromEntries(state.categories.map((c) => [c.id, c]));
}

function getMemberMap() {
  return Object.fromEntries(state.members.map((m) => [m.id, m]));
}

/* ==================== VIEW RENDERERS ==================== */

function renderQuickTapView() {
  const catMap = getCategoryMap();
  const todayISO = formatDateISO(new Date());
  const ym = todayISO.slice(0, 7);

  const todayExpense = state.transactions
    .filter((t) => t.date === todayISO && t.type === 'expense')
    .reduce((a, b) => a + Number(b.amount), 0);
  const monthExpense = state.transactions
    .filter((t) => t.date.startsWith(ym) && t.type === 'expense')
    .reduce((a, b) => a + Number(b.amount), 0);
  const monthIncome = state.transactions
    .filter((t) => t.date.startsWith(ym) && t.type === 'income')
    .reduce((a, b) => a + Number(b.amount), 0);

  const billsStatus = getCurrentMonthBillStatus();
  const pendingBills = billsStatus.filter((b) => !b.paidTx);

  let buttons = state.quickButtons.filter((b) => b.type === state.flowType);
  if (state.flowType === 'expense' && state.timeSlotFilter !== 'all') {
    buttons = buttons.filter((b) => b.timeSlot === state.timeSlotFilter);
  }

  return `
    <!-- Today Live Strip -->
    <div class="today-bar">
      <div class="today-mini">
        <div class="today-mini-label">Today</div>
        <div class="today-mini-val" style="color:var(--expense)">${formatINR(todayExpense)}</div>
      </div>
      <div class="today-mini">
        <div class="today-mini-label">Month Spent</div>
        <div class="today-mini-val">${formatINR(monthExpense)}</div>
      </div>
      <div class="today-mini">
        <div class="today-mini-label">Balance</div>
        <div class="today-mini-val" style="color:${monthIncome - monthExpense >= 0 ? 'var(--income)' : 'var(--expense)'}">
          ${formatINR(monthIncome - monthExpense)}
        </div>
      </div>
    </div>

    <!-- Flow Type Switcher -->
    <div class="flow-tabs">
      <button class="flow-tab expense ${state.flowType === 'expense' ? 'active' : ''}" data-action="set-flow" data-flow="expense">
        <i data-lucide="arrow-up-right" width="18" height="18"></i> Expense
      </button>
      <button class="flow-tab income ${state.flowType === 'income' ? 'active' : ''}" data-action="set-flow" data-flow="income">
        <i data-lucide="arrow-down-left" width="18" height="18"></i> Income
      </button>
      <button class="flow-tab savings ${state.flowType === 'savings' ? 'active' : ''}" data-action="set-flow" data-flow="savings">
        <i data-lucide="piggy-bank" width="18" height="18"></i> Savings
      </button>
    </div>

    <!-- Household Member Selector + Compact Actions -->
    <div class="controls-row">
      <div class="pill-group">
        ${state.members.map((m) => `
          <button class="member-pill ${state.activeMember === m.id ? 'active' : ''}" data-action="set-member" data-member="${m.id}">
            <span>${m.emoji}</span> <span>${esc(m.name)}</span>
          </button>
        `).join('')}
      </div>
      <div class="pill-group">
        ${state.flowType === 'expense' ? `
          ${['all', 'morning', 'daily', 'monthly'].map((slot) => `
            <button class="filter-pill ${state.timeSlotFilter === slot ? 'active' : ''}" data-action="set-slot" data-slot="${slot}">
              ${slot === 'all' ? 'All' : slot[0].toUpperCase() + slot.slice(1)}
            </button>
          `).join('')}
        ` : ''}
        <button class="btn-primary" style="padding:7px 12px;font-size:12px;border-radius:10px" data-action="open-custom-pad">
          + Custom ₹
        </button>
        <button class="btn-secondary" style="padding:7px 11px;font-size:12px;border-radius:10px" data-action="open-add-preset">
          <i data-lucide="plus" width="14" height="14"></i> New
        </button>
      </div>
    </div>

    <!-- One-Tap Preset Grid -->
    <div class="quick-grid">
      ${buttons.map((b) => {
        const cat = catMap[b.categoryId];
        const color = cat?.color || '#10b981';
        return `
          <div class="quick-tile ${b.type}-tile" data-action="quick-tap" data-qb-id="${b.id}" role="button" tabindex="0">
            <div class="tile-top">
              <div class="tile-icon" style="background:${color}">
                <i data-lucide="${esc(b.icon || cat?.icon || 'circle')}" width="22" height="22"></i>
              </div>
              <button class="tile-adjust-btn" title="Adjust" data-action="open-adjust" data-qb-id="${b.id}">
                <i data-lucide="sliders-horizontal" width="15" height="15"></i>
              </button>
            </div>
            <div class="tile-label">${esc(b.label)}</div>
            <div class="tile-meta">
              <span class="tile-amount" style="color:${b.type === 'expense' ? 'var(--expense)' : b.type === 'income' ? 'var(--income)' : 'var(--savings)'}">
                ${formatINR(b.amount)}
              </span>
              <span class="tile-mode">${esc(b.paymentMode)}</span>
            </div>
          </div>
        `;
      }).join('')}
    </div>

    <!-- Pending Monthly Bills (Lowest Position) -->
    ${pendingBills.length > 0 ? `
      <div class="due-banner" style="margin-top:6px;margin-bottom:0">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div style="font-weight:700;font-size:13px;display:flex;align-items:center;gap:6px">
            <i data-lucide="bell-ring" width="15" height="15" style="color:var(--amber)"></i>
            Pending Monthly (${pendingBills.length})
          </div>
          <button class="badge badge-muted" data-action="go-tab" data-tab="bills">Manage →</button>
        </div>
        <div class="due-banner-list">
          ${pendingBills.map((b) => `
            <div class="due-chip">
              <div>
                <div style="font-weight:700;font-size:13px">${esc(b.label)}</div>
                <div style="font-size:12px;color:var(--muted)">${ordinal(b.dueDay)} · <strong>${formatINR(b.amount)}</strong></div>
              </div>
              <button class="due-pay-btn" data-action="pay-bill-instant" data-bill-id="${b.id}">
                ✓ ${b.type === 'income' ? 'Received' : 'Paid'}
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}
  `;
}

function renderDashboardView() {
  const analytics = computeAnalytics({
    transactions: state.transactions,
    categories: state.categories,
    members: state.members,
    period: state.period,
    anchorDate: state.anchorDate,
    memberFilter: state.dashMemberFilter
  });

  const { kpis, fixedExpense, variableExpense, categoryBreakdown } = analytics;
  const totalSplit = fixedExpense + variableExpense || 1;
  const fixedPct = Math.round((fixedExpense / totalSplit) * 100);
  const varPct = 100 - fixedPct;

  const deltaBadge = (val, invertGood = false) => {
    if (val === null || val === undefined) return `<span class="badge badge-muted">No prev data</span>`;
    const isGood = invertGood ? val <= 0 : val >= 0;
    const arrow = val >= 0 ? '↑' : '↓';
    return `<span class="badge ${isGood ? 'badge-green' : 'badge-red'}">${arrow} ${Math.abs(val)}% vs prev</span>`;
  };

  return `
    <!-- Period & Navigation Bar -->
    <div class="period-bar">
      <div class="pill-group">
        ${['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'all'].map((p) => `
          <button class="filter-pill ${state.period === p ? 'active' : ''}" data-action="set-period" data-period="${p}">
            ${p === 'all' ? 'All Time' : p[0].toUpperCase() + p.slice(1)}
          </button>
        `).join('')}
      </div>

      ${state.period !== 'all' ? `
        <div class="date-nav">
          <button class="icon-btn" data-action="shift-date" data-delta="-1" title="Previous period">
            <i data-lucide="chevron-left" width="18" height="18"></i>
          </button>
          <span class="date-nav-label">${esc(analytics.range.label)}</span>
          <button class="icon-btn" data-action="shift-date" data-delta="1" title="Next period">
            <i data-lucide="chevron-right" width="18" height="18"></i>
          </button>
          <button class="btn-secondary" style="padding:7px 10px;font-size:12px" data-action="reset-date">Today</button>
        </div>
      ` : `<span class="badge badge-indigo">Showing Complete History</span>`}
    </div>

    <!-- Member Filter & Quick Export -->
    <div class="controls-row">
      <div class="pill-group">
        <button class="member-pill ${state.dashMemberFilter === 'all' ? 'active' : ''}" data-action="set-dash-member" data-member="all">
          👨‍👩‍👧‍👦 All Family
        </button>
        ${state.members.map((m) => `
          <button class="member-pill ${state.dashMemberFilter === m.id ? 'active' : ''}" data-action="set-dash-member" data-member="${m.id}">
            ${m.emoji} ${esc(m.name)}
          </button>
        `).join('')}
      </div>
      <div class="pill-group">
        <button class="btn-secondary" data-action="export-pdf">
          <i data-lucide="file-text" width="15" height="15"></i> PDF Report
        </button>
        <button class="btn-secondary" data-action="export-csv-period">
          <i data-lucide="download" width="15" height="15"></i> Export CSV
        </button>
      </div>
    </div>

    <!-- Top 4 KPI Cards -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Income <i data-lucide="arrow-down-left" width="16" height="16" style="color:var(--income)"></i></div>
        <div class="kpi-value" style="color:var(--income)">${formatINR(kpis.income)}</div>
        <div class="kpi-foot">${deltaBadge(kpis.incomeDelta, false)}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Total Expense <i data-lucide="arrow-up-right" width="16" height="16" style="color:var(--expense)"></i></div>
        <div class="kpi-value" style="color:var(--expense)">${formatINR(kpis.expense)}</div>
        <div class="kpi-foot">${deltaBadge(kpis.expenseDelta, true)}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Net Savings <i data-lucide="wallet" width="16" height="16" style="color:var(--savings)"></i></div>
        <div class="kpi-value" style="color:${kpis.netBalance >= 0 ? 'var(--savings)' : 'var(--expense)'}">${formatINR(kpis.netBalance)}</div>
        <div class="kpi-foot">
          <span class="badge badge-indigo">Rate: ${kpis.savingsRate}%</span>
          <span>Invested: ${formatINR(kpis.invested)}</span>
        </div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">No-Spend Days <i data-lucide="sparkles" width="16" height="16" style="color:var(--amber)"></i></div>
        <div class="kpi-value">${kpis.noSpendDays} <span style="font-size:14px;color:var(--muted);font-weight:600">/ ${kpis.totalDays}d</span></div>
        <div class="kpi-foot">
          <span class="badge badge-green">Fixed ${fixedPct}% · Variable ${varPct}%</span>
        </div>
      </div>
    </div>

    <!-- Row 1: Cash Flow Chart + Category Donut -->
    <div class="charts-grid-2">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i data-lucide="activity" width="17" height="17" style="color:var(--income)"></i> Cash Flow (${esc(analytics.range.label)})</div>
        </div>
        <div id="chart-cashflow" class="chart-box"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i data-lucide="pie-chart" width="17" height="17" style="color:var(--expense)"></i> Expense Breakdown</div>
          <span class="badge badge-muted">Fixed: ${formatINR(fixedExpense)}</span>
        </div>
        <div id="chart-donut" class="chart-box"></div>
      </div>
    </div>

    <!-- Row 2: Cash Flow Sankey Diagram -->
    <div class="card" style="margin-bottom:16px">
      <div class="card-header">
        <div class="card-title"><i data-lucide="git-merge" width="17" height="17" style="color:var(--savings)"></i> Cash-Flow Sankey Map</div>
      </div>
      <div id="chart-sankey" class="chart-box-tall"></div>
    </div>

    <!-- Row 3: Heatmap Calendar + Member & Ranked Categories -->
    <div class="card" style="margin-bottom:16px">
      <div class="card-header">
        <div class="card-title"><i data-lucide="calendar-days" width="17" height="17" style="color:var(--amber)"></i> Daily Spending Heatmap (${analytics.heatmap.year})</div>
      </div>
      <div id="chart-heatmap" class="chart-box-heatmap"></div>
    </div>

    <div class="charts-grid-equal">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i data-lucide="users" width="17" height="17" style="color:#0ea5e9"></i> Spending by Household Member</div>
        </div>
        <div id="chart-members" class="chart-box" style="height:240px"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i data-lucide="list-ordered" width="17" height="17" style="color:var(--expense)"></i> Top Categories</div>
          <span class="card-sub">${categoryBreakdown.length} active</span>
        </div>
        <div>
          ${categoryBreakdown.length === 0 ? `<div class="card-sub" style="padding:20px 0;text-align:center">No expenses logged in this period yet.</div>` :
            categoryBreakdown.slice(0, 6).map((c) => `
              <div class="cat-row">
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px">
                  <span style="font-weight:700;display:flex;align-items:center;gap:8px">
                    <span style="width:10px;height:10px;border-radius:50%;background:${c.color};display:inline-block"></span>
                    ${esc(c.name)}
                    <span class="badge badge-muted" style="font-size:10px;padding:2px 6px">${c.isFixed ? 'Fixed' : 'Var'}</span>
                  </span>
                  <span style="font-weight:800">${formatINR(c.value)} <span style="color:var(--muted);font-weight:600">(${c.pct}%)</span></span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${c.pct}%;background:${c.color}"></div>
                </div>
              </div>
            `).join('')
          }
        </div>
      </div>
    </div>
  `;
}

function renderBillsAndBudgetsView() {
  const billsStatus = getCurrentMonthBillStatus();
  const paidCount = billsStatus.filter((b) => b.paidTx).length;
  const remainingExpense = billsStatus
    .filter((b) => !b.paidTx && b.type === 'expense')
    .reduce((a, b) => a + Number(b.amount), 0);

  const ym = formatDateISO(new Date()).slice(0, 7);
  const monthExpenseByCat = {};
  for (const t of state.transactions) {
    if (t.type === 'expense' && t.date.startsWith(ym)) {
      monthExpenseByCat[t.categoryId] = (monthExpenseByCat[t.categoryId] || 0) + Number(t.amount);
    }
  }
  const budgetMap = Object.fromEntries(state.budgets.map((b) => [b.categoryId, b.monthlyLimit]));
  const expenseCats = state.categories.filter((c) => c.type === 'expense');

  return `
    <div class="charts-grid-equal">
      <!-- 1-Tap Recurring Bills Checklist -->
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title"><i data-lucide="calendar-check-2" width="18" height="18" style="color:var(--income)"></i> Monthly Recurring Bills (1-Tap)</div>
            <div class="card-sub">Paid ${paidCount} of ${billsStatus.length} · Pending bills: <strong>${formatINR(remainingExpense)}</strong></div>
          </div>
          <span class="badge ${paidCount === billsStatus.length ? 'badge-green' : 'badge-amber'}">${paidCount}/${billsStatus.length} Done</span>
        </div>

        <div>
          ${billsStatus.map((b) => `
            <div class="list-row">
              <div class="list-left">
                <div class="tile-icon" style="width:38px;height:38px;border-radius:11px;background:${b.paidTx ? 'var(--income)' : 'var(--amber)'}">
                  <i data-lucide="${esc(b.icon)}" width="18" height="18"></i>
                </div>
                <div style="min-width:0">
                  <div class="list-title">${esc(b.label)}</div>
                  <div class="list-sub">Due ${ordinal(b.dueDay)} · ${b.paymentMode.toUpperCase()} · ${formatINR(b.amount)}</div>
                </div>
              </div>
              <div class="list-right">
                ${b.paidTx ? `
                  <span class="badge badge-green">✓ Paid ${formatINR(b.paidTx.amount)}</span>
                ` : `
                  <button class="btn-secondary" style="padding:6px 10px;font-size:12px" data-action="open-pay-bill" data-bill-id="${b.id}">Adjust</button>
                  <button class="due-pay-btn" data-action="pay-bill-instant" data-bill-id="${b.id}">
                    Tap ${b.type === 'income' ? 'Add' : 'Pay'}
                  </button>
                `}
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- Tap-Only Category Budgets -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i data-lucide="gauge" width="18" height="18" style="color:var(--savings)"></i> Monthly Category Budgets</div>
        </div>

        <div>
          ${expenseCats.map((cat) => {
            const spent = monthExpenseByCat[cat.id] || 0;
            const limit = budgetMap[cat.id] || 5000;
            const pct = Math.min(100, Math.round((spent / limit) * 100));
            const barColor = pct >= 100 ? 'var(--expense)' : pct >= 75 ? 'var(--amber)' : 'var(--income)';
            return `
              <div class="cat-row">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <div style="font-weight:700;font-size:13px">${esc(cat.name)}</div>
                  <div style="display:flex;align-items:center;gap:6px">
                    <span style="font-size:12px;font-weight:700;color:${barColor}">${formatINR(spent)} / ${formatINR(limit)}</span>
                    <button class="btn-secondary" style="padding:3px 8px;font-size:11px" data-action="step-budget" data-cat-id="${cat.id}" data-delta="-500">−500</button>
                    <button class="btn-secondary" style="padding:3px 8px;font-size:11px" data-action="step-budget" data-cat-id="${cat.id}" data-delta="500">+500</button>
                  </div>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${pct}%;background:${barColor}"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>

    <!-- Custom Quick-Tap Buttons Manager -->
    <div class="card" style="margin-top:16px">
      <div class="card-header">
        <div class="card-title"><i data-lucide="layout-grid" width="18" height="18" style="color:var(--income)"></i> Quick-Tap Buttons (${state.quickButtons.length})</div>
        <button class="btn-primary" data-action="open-add-preset">
          <i data-lucide="plus" width="16" height="16"></i> Add Button
        </button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(240px, 1fr));gap:10px">
        ${state.quickButtons.map((b) => `
          <div class="list-row" style="margin:0">
            <div class="list-left">
              <i data-lucide="${esc(b.icon)}" width="18" height="18"></i>
              <div>
                <div class="list-title">${esc(b.label)}</div>
                <div class="list-sub">${b.type.toUpperCase()} · ${formatINR(b.amount)} · ${b.paymentMode.toUpperCase()}</div>
              </div>
            </div>
            <button class="icon-btn" style="width:32px;height:32px;color:var(--expense)" title="Remove preset" data-action="delete-preset" data-qb-id="${b.id}">
              <i data-lucide="trash-2" width="15" height="15"></i>
            </button>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderHistoryAndBackupView() {
  const catMap = getCategoryMap();
  const memMap = getMemberMap();

  const filtered = state.transactions
    .filter((t) => state.historyFlowFilter === 'all' || t.type === state.historyFlowFilter)
    .filter((t) => state.historyMemberFilter === 'all' || t.memberId === state.historyMemberFilter)
    .filter((t) => state.historyModeFilter === 'all' || t.paymentMode === state.historyModeFilter)
    .filter((t) => state.historyCategoryFilter === 'all' || t.categoryId === state.historyCategoryFilter)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  return `
    <!-- Local Privacy & Backup Panel -->
    <div class="charts-grid-equal" style="margin-bottom:16px">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i data-lucide="hard-drive" width="18" height="18" style="color:var(--income)"></i> Backup & Export</div>
          <span class="badge badge-green">${state.transactions.length} Entries</span>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:9px;margin-bottom:12px">
          <button class="btn-primary" data-action="export-pdf">
            <i data-lucide="file-text" width="15" height="15"></i> Monthly PDF Report
          </button>
          <button class="btn-secondary" data-action="export-csv-all">
            <i data-lucide="file-spreadsheet" width="15" height="15"></i> Export Excel CSV
          </button>
          <button class="btn-secondary" data-action="export-json">
            <i data-lucide="download-cloud" width="15" height="15"></i> Backup JSON (Share on WhatsApp)
          </button>
          <label class="btn-secondary" style="cursor:pointer;border-color:var(--income);color:var(--income)">
            <i data-lucide="git-merge" width="15" height="15"></i> Merge Family Backup
            <input type="file" accept="application/json" id="merge-json-input" style="display:none" />
          </label>
          <label class="btn-secondary" style="cursor:pointer">
            <i data-lucide="upload-cloud" width="15" height="15"></i> Replace / Restore JSON
            <input type="file" accept="application/json" id="restore-json-input" style="display:none" />
          </label>
        </div>

        <div class="card-sub">
          Last Backup: <strong>${state.lastBackupAt ? new Date(state.lastBackupAt).toLocaleString('en-IN') : 'Not backed up yet'}</strong>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i data-lucide="settings-2" width="18" height="18" style="color:var(--savings)"></i> Settings</div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:9px">
          <button class="btn-secondary" data-action="toggle-dark">
            <i data-lucide="${state.darkMode ? 'sun' : 'moon'}" width="15" height="15"></i>
            ${state.darkMode ? 'Light Theme' : 'Dark Theme'}
          </button>
          <button class="btn-secondary" data-action="toggle-elder" style="${state.elderMode ? 'border-color:var(--income);color:var(--income)' : ''}">
            <i data-lucide="zoom-in" width="15" height="15"></i>
            Elder Large-Button Mode: ${state.elderMode ? 'ON' : 'OFF'}
          </button>
          <button class="btn-secondary" data-action="open-pin-setup" style="${state.pinCode ? 'border-color:var(--income);color:var(--income)' : ''}">
            <i data-lucide="lock" width="15" height="15"></i>
            4-Digit PIN Lock: ${state.pinCode ? 'ON (Change / Off)' : 'OFF'}
          </button>
          <button class="btn-secondary" data-action="reload-demo">
            <i data-lucide="sparkles" width="15" height="15"></i> Load 6-Month Demo Data
          </button>
          <button class="btn-danger" data-action="clear-all">
            <i data-lucide="trash-2" width="15" height="15"></i> Clear All & Start Fresh
          </button>
        </div>
      </div>
    </div>

    <!-- Filterable Transaction History -->
    <div class="card">
      <div class="card-header">
        <div class="card-title"><i data-lucide="history" width="18" height="18"></i> History (${filtered.length})</div>
        ${state.historyCategoryFilter !== 'all' ? `
          <button class="badge badge-indigo" data-action="set-hist-cat" data-cat="all">
            Category: ${esc(catMap[state.historyCategoryFilter]?.name || state.historyCategoryFilter)} ✕
          </button>
        ` : ''}
      </div>

      <div class="controls-row">
        <div class="pill-group">
          ${['all', 'expense', 'income', 'savings'].map((f) => `
            <button class="filter-pill ${state.historyFlowFilter === f ? 'active' : ''}" data-action="set-hist-flow" data-flow="${f}">
              ${f === 'all' ? 'All Flows' : f[0].toUpperCase() + f.slice(1)}
            </button>
          `).join('')}
        </div>
        <div class="pill-group">
          <button class="filter-pill ${state.historyMemberFilter === 'all' ? 'active' : ''}" data-action="set-hist-member" data-member="all">All Members</button>
          ${state.members.map((m) => `
            <button class="filter-pill ${state.historyMemberFilter === m.id ? 'active' : ''}" data-action="set-hist-member" data-member="${m.id}">${m.emoji} ${esc(m.name)}</button>
          `).join('')}
        </div>
        <div class="pill-group">
          <button class="filter-pill ${state.historyModeFilter === 'all' ? 'active' : ''}" data-action="set-hist-mode" data-mode="all">All Modes</button>
          ${PAYMENT_MODES.map((pm) => `
            <button class="filter-pill ${state.historyModeFilter === pm.id ? 'active' : ''}" data-action="set-hist-mode" data-mode="${pm.id}">${pm.label}</button>
          `).join('')}
        </div>
      </div>

      <div>
        ${filtered.length === 0 ? `<div class="card-sub" style="padding:26px;text-align:center">No transactions match these filters.</div>` :
          filtered.slice(0, 80).map((t) => {
            const cat = catMap[t.categoryId];
            const mem = memMap[t.memberId];
            const sign = t.type === 'expense' ? '-' : '+';
            const amtColor = t.type === 'expense' ? 'var(--expense)' : t.type === 'income' ? 'var(--income)' : 'var(--savings)';
            return `
              <div class="list-row">
                <div class="list-left">
                  <div class="tile-icon" style="width:38px;height:38px;border-radius:11px;background:${cat?.color || '#64748b'}">
                    <i data-lucide="${esc(cat?.icon || 'circle')}" width="17" height="17"></i>
                  </div>
                  <div style="min-width:0">
                    <div class="list-title">${esc(t.label)}</div>
                    <div class="list-sub">${t.date} · ${esc(cat?.name || t.categoryId)} · ${mem ? `${mem.emoji} ${esc(mem.name)}` : ''} · ${(t.paymentMode || '').toUpperCase()}</div>
                  </div>
                </div>
                <div class="list-right">
                  <strong style="font-size:15px;color:${amtColor};font-variant-numeric:tabular-nums">${sign}${formatINR(t.amount)}</strong>
                  <button class="icon-btn" style="width:32px;height:32px;color:var(--muted)" title="Delete entry" data-action="delete-tx" data-tx-id="${t.id}">
                    <i data-lucide="trash-2" width="15" height="15"></i>
                  </button>
                </div>
              </div>
            `;
          }).join('')
        }
        ${filtered.length > 80 ? `<div class="card-sub" style="text-align:center;padding-top:8px">Showing latest 80 of ${filtered.length} entries. Export CSV to see all.</div>` : ''}
      </div>
    </div>
  `;
}

/* ==================== ZERO-TYPING MODALS ==================== */

function renderModal() {
  if (!state.modal) return '';
  const m = state.modal;

  if (m.type === 'customPad' || m.type === 'quickAdjust' || m.type === 'payBill') {
    const cats = state.categories.filter((c) => c.type === m.flowType);
    const title = m.type === 'payBill'
      ? `Confirm Bill: ${m.label}`
      : m.type === 'quickAdjust'
        ? `Quick Adjust: ${m.label}`
        : `Tap-Only ${m.flowType[0].toUpperCase() + m.flowType.slice(1)} Pad`;

    return `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-sheet">
          <div class="card-header" style="margin-bottom:12px">
            <div class="card-title">${esc(title)}</div>
            <button class="icon-btn" data-action="close-modal"><i data-lucide="x" width="18" height="18"></i></button>
          </div>

          <div class="amount-display" style="color:${m.flowType === 'expense' ? 'var(--expense)' : m.flowType === 'income' ? 'var(--income)' : 'var(--savings)'}">
            ${formatINR(m.amount)}
          </div>

          <!-- Currency Denomination Chips (Zero Typing!) -->
          <div class="chip-grid">
            ${[10, 20, 50, 100, 200, 500, 1000, 5000].map((v) => `
              <button class="denom-chip" data-action="modal-add-amt" data-val="${v}">+₹${v}</button>
            `).join('')}
            <button class="denom-chip neg" data-action="modal-add-amt" data-val="-10">−₹10</button>
            <button class="denom-chip neg" data-action="modal-add-amt" data-val="-100">−₹100</button>
            <button class="denom-chip" data-action="modal-mul-amt" data-mul="2">×2</button>
            <button class="denom-chip neg" data-action="modal-clear-amt">Clear</button>
          </div>

          <!-- Tactile On-Screen Numpad Toggle -->
          <details style="margin-bottom:12px">
            <summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--muted);padding:4px 0">
              Need exact digits? Open On-Screen Tap Keypad
            </summary>
            <div class="keypad-grid" style="margin-top:8px">
              ${['1','2','3','4','5','6','7','8','9','00','0','⌫'].map((k) => `
                <button class="key-btn" data-action="modal-key" data-key="${k}">${k}</button>
              `).join('')}
            </div>
          </details>

          <!-- Category Picker (only for Custom Pad) -->
          ${m.type === 'customPad' ? `
            <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px">Tap Category</div>
            <div class="cat-picker-grid">
              ${cats.map((c) => `
                <button class="cat-pick-btn ${m.categoryId === c.id ? 'active' : ''}" data-action="modal-set-cat" data-cat-id="${c.id}">
                  <i data-lucide="${esc(c.icon)}" width="18" height="18" style="color:${c.color}"></i>
                  <span>${esc(c.name)}</span>
                </button>
              `).join('')}
            </div>
          ` : ''}

          <!-- Payment Mode Pills -->
          <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px">Payment Mode</div>
          <div class="pill-group" style="margin-bottom:14px">
            ${PAYMENT_MODES.map((pm) => `
              <button class="filter-pill ${m.paymentMode === pm.id ? 'active' : ''}" data-action="modal-set-mode" data-mode="${pm.id}">
                <i data-lucide="${pm.icon}" width="14" height="14"></i> ${pm.label}
              </button>
            `).join('')}
          </div>

          <!-- Date Quick Pills -->
          <div class="pill-group" style="margin-bottom:16px">
            <button class="filter-pill ${m.dateOffset === 0 ? 'active' : ''}" data-action="modal-set-day" data-offset="0">Today</button>
            <button class="filter-pill ${m.dateOffset === -1 ? 'active' : ''}" data-action="modal-set-day" data-offset="-1">Yesterday</button>
          </div>

          <button class="btn-primary" style="width:100%" data-action="modal-submit-tx">
            <i data-lucide="check" width="18" height="18"></i> Save ${formatINR(m.amount)}
          </button>
        </div>
      </div>
    `;
  }

  if (m.type === 'addPreset') {
    const cats = state.categories.filter((c) => c.type === m.flowType);
    return `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-sheet">
          <div class="card-header" style="margin-bottom:12px">
            <div class="card-title">Create New 1-Tap Preset Button</div>
            <button class="icon-btn" data-action="close-modal"><i data-lucide="x" width="18" height="18"></i></button>
          </div>

          <div class="pill-group" style="margin-bottom:12px">
            ${['expense', 'income', 'savings'].map((ft) => `
              <button class="filter-pill ${m.flowType === ft ? 'active' : ''}" data-action="preset-set-flow" data-flow="${ft}">
                ${ft[0].toUpperCase() + ft.slice(1)}
              </button>
            `).join('')}
          </div>

          <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px">Tap Default Amount</div>
          <div class="amount-display" style="font-size:28px;padding:12px">${formatINR(m.amount)}</div>
          <div class="chip-grid">
            ${[50, 100, 200, 500, 1000, 2000, 5000].map((v) => `
              <button class="denom-chip" data-action="modal-add-amt" data-val="${v}">+₹${v}</button>
            `).join('')}
            <button class="denom-chip neg" data-action="modal-clear-amt">Clear</button>
          </div>

          <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px">Tap Category</div>
          <div class="cat-picker-grid">
            ${cats.map((c) => `
              <button class="cat-pick-btn ${m.categoryId === c.id ? 'active' : ''}" data-action="modal-set-cat" data-cat-id="${c.id}">
                <i data-lucide="${esc(c.icon)}" width="17" height="17" style="color:${c.color}"></i>
                <span>${esc(c.name)}</span>
              </button>
            `).join('')}
          </div>

          <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px">Button Label (Optional — defaults to category name)</div>
          <input id="preset-label-input" class="input-box" style="margin-bottom:14px" placeholder="e.g., Newspaper, Gym, School Bus" value="${esc(m.label || '')}" />

          <button class="btn-primary" style="width:100%" data-action="modal-save-preset">
            <i data-lucide="plus" width="18" height="18"></i> Add 1-Tap Button
          </button>
        </div>
      </div>
    `;
  }
  if (m.type === 'pinSetup') {
    const dots = [0, 1, 2, 3].map((i) => `<span style="width:14px;height:14px;border-radius:50%;display:inline-block;background:${i < (m.draftPin || '').length ? 'var(--income)' : 'var(--border)'}"></span>`).join('');
    return `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-sheet" style="max-width:380px">
          <div class="card-header" style="margin-bottom:10px">
            <div class="card-title"><i data-lucide="lock" width="17" height="17"></i> 4-Digit Tap-Only PIN Lock</div>
            <button class="icon-btn" data-action="close-modal"><i data-lucide="x" width="18" height="18"></i></button>
          </div>
          <div class="card-sub" style="margin-bottom:14px">Tap 4 digits to lock GharFlow on this phone. Stored locally on your device only.</div>
          <div style="display:flex;justify-content:center;gap:14px;padding:16px;background:var(--surface-2);border-radius:16px;margin-bottom:14px">${dots}</div>
          <div class="keypad-grid">
            ${['1','2','3','4','5','6','7','8','9','Clear','0','⌫'].map((k) => `
              <button class="key-btn" data-action="pin-setup-key" data-key="${k}">${k}</button>
            `).join('')}
          </div>
          ${state.pinCode ? `
            <button class="btn-danger" style="width:100%;justify-content:center" data-action="pin-remove">
              <i data-lucide="unlock" width="16" height="16"></i> Turn Off PIN Lock
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }
  return '';
}

function renderPinLockScreen() {
  const dots = [0, 1, 2, 3].map((i) => `<span style="width:16px;height:16px;border-radius:50%;display:inline-block;background:${state.pinError ? 'var(--expense)' : i < state.pinInput.length ? 'var(--income)' : 'var(--border)'}"></span>`).join('');
  return `
    <div style="min-height:100vh;display:grid;place-items:center;padding:20px;background:var(--bg)">
      <div class="card" style="width:100%;max-width:360px;text-align:center;padding:28px 22px">
        <div class="brand-logo" style="margin:0 auto 12px;width:54px;height:54px;font-size:28px">₹</div>
        <div style="font-weight:800;font-size:20px">GharFlow Locked</div>
        <div class="card-sub" style="margin:4px 0 18px">${state.pinError ? '<span style="color:var(--expense);font-weight:700">Wrong PIN — try again</span>' : 'Tap your 4-digit PIN to open'}</div>
        <div style="display:flex;justify-content:center;gap:14px;padding:14px;background:var(--surface-2);border-radius:14px;margin-bottom:18px">${dots}</div>
        <div class="keypad-grid">
          ${['1','2','3','4','5','6','7','8','9','Clear','0','⌫'].map((k) => `
            <button class="key-btn" data-action="pin-unlock-key" data-key="${k}">${k}</button>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

/* ==================== MAIN RENDER ==================== */

function render() {
  applyBodyClasses();
  const root = document.getElementById('app');

  if (state.pinCode && !state.pinUnlocked) {
    root.innerHTML = renderPinLockScreen();
    return;
  }

  const navItems = [
    { id: 'quick', label: 'Quick Tap', icon: 'zap' },
    { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
    { id: 'bills', label: 'Bills & Budgets', icon: 'calendar-check-2' },
    { id: 'history', label: 'History & Backup', icon: 'history' }
  ];

  let viewHtml = '';
  if (state.activeTab === 'quick') viewHtml = renderQuickTapView();
  else if (state.activeTab === 'dashboard') viewHtml = renderDashboardView();
  else if (state.activeTab === 'bills') viewHtml = renderBillsAndBudgetsView();
  else viewHtml = renderHistoryAndBackupView();

  root.innerHTML = `
    <!-- Mobile Header -->
    <header class="mobile-header">
      <div style="display:flex;align-items:center;gap:9px">
        <div class="brand-logo" style="width:34px;height:34px;font-size:18px;border-radius:10px">₹</div>
        <div style="font-weight:800;font-size:17px">GharFlow</div>
      </div>
      <div style="display:flex;gap:7px">
        <button class="icon-btn ${state.elderMode ? 'active' : ''}" data-action="toggle-elder" title="Large Buttons">
          <strong style="font-size:13px">A+</strong>
        </button>
        <button class="icon-btn" data-action="toggle-dark" title="Theme">
          <i data-lucide="${state.darkMode ? 'sun' : 'moon'}" width="17" height="17"></i>
        </button>
      </div>
    </header>

    <div class="app-shell">
      <!-- Desktop Sidebar -->
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-logo">₹</div>
          <div class="brand-title">GharFlow</div>
        </div>

        ${navItems.map((n) => `
          <button class="nav-item ${state.activeTab === n.id ? 'active' : ''}" data-action="go-tab" data-tab="${n.id}">
            <i data-lucide="${n.icon}" width="19" height="19"></i>
            <span>${n.label}</span>
          </button>
        `).join('')}

        <div class="sidebar-footer">
          <button class="sidebar-pill" data-action="toggle-elder">
            <span>Large Buttons</span>
            <span class="badge ${state.elderMode ? 'badge-green' : 'badge-muted'}">${state.elderMode ? 'ON' : 'OFF'}</span>
          </button>
          <button class="sidebar-pill" data-action="toggle-dark">
            <span>${state.darkMode ? 'Dark' : 'Light'}</span>
            <i data-lucide="${state.darkMode ? 'sun' : 'moon'}" width="15" height="15"></i>
          </button>
        </div>
      </aside>

      <!-- Main Workspace -->
      <main class="main-content">
        ${viewHtml}
      </main>
    </div>

    <!-- Mobile Bottom Navigation -->
    <nav class="bottom-nav">
      ${navItems.map((n) => `
        <button class="bottom-nav-btn ${state.activeTab === n.id ? 'active' : ''}" data-action="go-tab" data-tab="${n.id}">
          <i data-lucide="${n.icon}" width="20" height="20"></i>
          <span>${n.label.split(' ')[0]}</span>
        </button>
      `).join('')}
    </nav>

    ${renderModal()}
    <div id="toast-root"></div>
  `;

  if (window.lucide) {
    window.lucide.createIcons();
  }
  renderToastOnly();

  // Render ECharts if Dashboard is active
  if (state.activeTab === 'dashboard') {
    const analytics = computeAnalytics({
      transactions: state.transactions,
      categories: state.categories,
      members: state.members,
      period: state.period,
      anchorDate: state.anchorDate,
      memberFilter: state.dashMemberFilter
    });

    requestAnimationFrame(() => {
      renderCashFlowChart('chart-cashflow', analytics.cashFlowSeries, state.period, state.darkMode);
      renderCategoryDonut('chart-donut', analytics.categoryBreakdown, analytics.kpis.expense, state.darkMode, (catId) => {
        state.historyCategoryFilter = catId;
        state.historyFlowFilter = 'expense';
        state.activeTab = 'history';
        render();
      });
      renderSankeyChart('chart-sankey', analytics.sankey, state.darkMode);
      renderHeatmapChart('chart-heatmap', analytics.heatmap, state.darkMode);
      renderMemberChart('chart-members', analytics.memberBreakdown, state.darkMode);
    });
  } else {
    disposeAllCharts();
  }
}

/* ==================== EVENT DELEGATION ==================== */

document.addEventListener('click', async (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;

  const action = target.dataset.action;

  if (action === 'close-modal-backdrop' && e.target !== target) return;

  // Navigation & Settings
  if (action === 'go-tab') {
    state.activeTab = target.dataset.tab;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (action === 'toggle-dark') {
    state.darkMode = !state.darkMode;
    localStorage.setItem('gf_dark', String(state.darkMode));
    render();
    return;
  }

  if (action === 'toggle-elder') {
    state.elderMode = !state.elderMode;
    localStorage.setItem('gf_elder', String(state.elderMode));
    render();
    return;
  }

  // Quick Tap controls
  if (action === 'set-flow') {
    state.flowType = target.dataset.flow;
    render();
    return;
  }

  if (action === 'set-member') {
    state.activeMember = target.dataset.member;
    render();
    return;
  }

  if (action === 'set-slot') {
    state.timeSlotFilter = target.dataset.slot;
    render();
    return;
  }

  if (action === 'open-adjust') {
    e.stopPropagation();
    const qb = state.quickButtons.find((b) => b.id === target.dataset.qbId);
    if (!qb) return;
    state.modal = {
      type: 'quickAdjust',
      flowType: qb.type,
      categoryId: qb.categoryId,
      label: qb.label,
      amount: qb.amount,
      paymentMode: qb.paymentMode,
      quickButtonId: qb.id,
      dateOffset: 0
    };
    render();
    return;
  }

  if (action === 'quick-tap') {
    const qb = state.quickButtons.find((b) => b.id === target.dataset.qbId);
    if (!qb) return;
    target.classList.add('tapped-flash');
    await logTransaction({
      type: qb.type,
      categoryId: qb.categoryId,
      label: qb.label,
      amount: qb.amount,
      paymentMode: qb.paymentMode,
      memberId: state.activeMember,
      entryMode: 'quick_tap',
      quickButtonId: qb.id
    });
    return;
  }

  if (action === 'open-custom-pad') {
    const defaultCat = state.categories.find((c) => c.type === state.flowType);
    state.modal = {
      type: 'customPad',
      flowType: state.flowType,
      categoryId: defaultCat?.id || 'groceries',
      label: defaultCat?.name || 'Custom Entry',
      amount: 0,
      paymentMode: 'upi',
      dateOffset: 0
    };
    render();
    return;
  }

  if (action === 'open-add-preset') {
    const defaultCat = state.categories.find((c) => c.type === state.flowType);
    state.modal = {
      type: 'addPreset',
      flowType: state.flowType,
      categoryId: defaultCat?.id || 'groceries',
      amount: 100,
      label: ''
    };
    render();
    return;
  }

  // Recurring Bills
  if (action === 'pay-bill-instant') {
    const bill = state.recurringBills.find((b) => b.id === target.dataset.billId);
    if (!bill) return;
    await logTransaction({
      type: bill.type,
      categoryId: bill.categoryId,
      label: bill.label,
      amount: bill.amount,
      paymentMode: bill.paymentMode,
      memberId: state.activeMember,
      entryMode: 'recurring',
      recurringId: bill.id
    });
    return;
  }

  if (action === 'open-pay-bill') {
    const bill = state.recurringBills.find((b) => b.id === target.dataset.billId);
    if (!bill) return;
    state.modal = {
      type: 'payBill',
      flowType: bill.type,
      categoryId: bill.categoryId,
      label: bill.label,
      amount: bill.amount,
      paymentMode: bill.paymentMode,
      recurringId: bill.id,
      dateOffset: 0
    };
    render();
    return;
  }

  // Budget Steppers
  if (action === 'step-budget') {
    const catId = target.dataset.catId;
    const delta = Number(target.dataset.delta);
    const existing = await db.budgets.get(catId);
    const nextLimit = Math.max(500, (existing?.monthlyLimit || 5000) + delta);
    await db.budgets.put({ categoryId: catId, monthlyLimit: nextLimit });
    await refreshData();
    render();
    return;
  }

  if (action === 'delete-preset') {
    await db.quickButtons.delete(target.dataset.qbId);
    await refreshData();
    render();
    showUndoToast({ message: 'Quick-Tap button removed' });
    return;
  }

  // Dashboard controls
  if (action === 'set-period') {
    state.period = target.dataset.period;
    render();
    return;
  }

  if (action === 'shift-date') {
    state.anchorDate = shiftAnchorDate(state.period, state.anchorDate, Number(target.dataset.delta));
    render();
    return;
  }

  if (action === 'reset-date') {
    state.anchorDate = new Date();
    render();
    return;
  }

  if (action === 'set-dash-member') {
    state.dashMemberFilter = target.dataset.member;
    render();
    return;
  }

  // History filters & actions
  if (action === 'set-hist-flow') { state.historyFlowFilter = target.dataset.flow; render(); return; }
  if (action === 'set-hist-member') { state.historyMemberFilter = target.dataset.member; render(); return; }
  if (action === 'set-hist-mode') { state.historyModeFilter = target.dataset.mode; render(); return; }
  if (action === 'set-hist-cat') { state.historyCategoryFilter = target.dataset.cat; render(); return; }

  if (action === 'delete-tx') {
    await db.transactions.delete(Number(target.dataset.txId));
    await refreshData();
    render();
    showUndoToast({ message: 'Transaction deleted' });
    return;
  }

  // Exports & Demo Controls
  if (action === 'export-csv-all') {
    await exportCSV(state.transactions, state.categories, state.members, 'All_Time');
    showUndoToast({ message: 'Excel CSV exported!' });
    return;
  }

  if (action === 'export-csv-period') {
    const analytics = computeAnalytics({
      transactions: state.transactions,
      categories: state.categories,
      members: state.members,
      period: state.period,
      anchorDate: state.anchorDate,
      memberFilter: state.dashMemberFilter
    });
    await exportCSV(analytics.currentTxs, state.categories, state.members, analytics.range.label);
    showUndoToast({ message: `CSV exported for ${analytics.range.label}` });
    return;
  }

  if (action === 'export-json') {
    await exportJSONBackup();
    await refreshData();
    render();
    showUndoToast({ message: 'Full JSON backup downloaded!' });
    return;
  }

  if (action === 'export-pdf') {
    const analytics = computeAnalytics({
      transactions: state.transactions,
      categories: state.categories,
      members: state.members,
      period: state.period,
      anchorDate: state.anchorDate,
      memberFilter: state.dashMemberFilter
    });
    exportPDFReport({ analytics, categories: state.categories, members: state.members });
    showUndoToast({ message: `PDF Report downloaded (${analytics.range.label})` });
    return;
  }

  if (action === 'open-pin-setup') {
    state.modal = { type: 'pinSetup', draftPin: '' };
    render();
    return;
  }

  if (action === 'pin-remove') {
    state.pinCode = '';
    state.pinUnlocked = true;
    localStorage.removeItem('gf_pin');
    state.modal = null;
    render();
    showUndoToast({ message: 'PIN Lock turned OFF' });
    return;
  }

  if (action === 'pin-setup-key' && state.modal?.type === 'pinSetup') {
    const k = target.dataset.key;
    if (k === 'Clear') state.modal.draftPin = '';
    else if (k === '⌫') state.modal.draftPin = state.modal.draftPin.slice(0, -1);
    else if (state.modal.draftPin.length < 4) state.modal.draftPin += k;

    if (state.modal.draftPin.length === 4) {
      state.pinCode = state.modal.draftPin;
      state.pinUnlocked = true;
      localStorage.setItem('gf_pin', state.pinCode);
      state.modal = null;
      render();
      showUndoToast({ message: '4-Digit PIN Lock enabled!' });
      return;
    }
    render();
    return;
  }

  if (action === 'pin-unlock-key') {
    const k = target.dataset.key;
    state.pinError = false;
    if (k === 'Clear') state.pinInput = '';
    else if (k === '⌫') state.pinInput = state.pinInput.slice(0, -1);
    else if (state.pinInput.length < 4) state.pinInput += k;

    if (state.pinInput.length === 4) {
      if (state.pinInput === state.pinCode) {
        state.pinUnlocked = true;
        state.pinInput = '';
        render();
        return;
      } else {
        state.pinError = true;
        state.pinInput = '';
      }
    }
    render();
    return;
  }

  if (action === 'reload-demo') {
    await loadDemoData();
    await refreshData();
    render();
    showUndoToast({ message: '6-month sample Indian household data loaded!' });
    return;
  }

  if (action === 'clear-all') {
    await clearAllTransactions();
    await refreshData();
    render();
    showUndoToast({ message: 'All transactions cleared — ready for fresh tracking!' });
    return;
  }

  // Toast actions
  if (action === 'toast-undo' && state.toast?.txId) {
    const id = state.toast.txId;
    state.toast = null;
    await db.transactions.delete(id);
    await refreshData();
    render();
    showUndoToast({ message: 'Entry undone!' });
    return;
  }

  if (action === 'toast-repeat' && state.toast?.repeatPayload) {
    const payload = state.toast.repeatPayload;
    await logTransaction(payload);
    return;
  }

  // Modal actions
  if (action === 'close-modal' || action === 'close-modal-backdrop') {
    state.modal = null;
    render();
    return;
  }

  if (!state.modal) return;

  if (action === 'modal-add-amt') {
    state.modal.amount = Math.max(0, (Number(state.modal.amount) || 0) + Number(target.dataset.val));
    render();
    return;
  }
  if (action === 'modal-mul-amt') {
    state.modal.amount = Math.max(0, (Number(state.modal.amount) || 0) * Number(target.dataset.mul));
    render();
    return;
  }
  if (action === 'modal-clear-amt') {
    state.modal.amount = 0;
    render();
    return;
  }
  if (action === 'modal-key') {
    const k = target.dataset.key;
    const cur = String(state.modal.amount || 0);
    if (k === '⌫') {
      state.modal.amount = Number(cur.slice(0, -1)) || 0;
    } else {
      const next = cur === '0' ? k : cur + k;
      if (next.length <= 9) state.modal.amount = Number(next) || 0;
    }
    render();
    return;
  }
  if (action === 'modal-set-cat') {
    state.modal.categoryId = target.dataset.catId;
    if (state.modal.type === 'customPad') {
      const c = state.categories.find((x) => x.id === state.modal.categoryId);
      if (c) state.modal.label = c.name;
    }
    render();
    return;
  }
  if (action === 'modal-set-mode') {
    state.modal.paymentMode = target.dataset.mode;
    render();
    return;
  }
  if (action === 'modal-set-day') {
    state.modal.dateOffset = Number(target.dataset.offset);
    render();
    return;
  }
  if (action === 'preset-set-flow') {
    state.modal.flowType = target.dataset.flow;
    const c = state.categories.find((x) => x.type === state.modal.flowType);
    if (c) state.modal.categoryId = c.id;
    render();
    return;
  }

  if (action === 'modal-submit-tx') {
    const m = state.modal;
    if (!m.amount || m.amount <= 0) {
      showUndoToast({ message: 'Tap chips to enter an amount above ₹0' });
      return;
    }
    const d = new Date();
    d.setDate(d.getDate() + (m.dateOffset || 0));
    state.modal = null;
    await logTransaction({
      type: m.flowType,
      categoryId: m.categoryId,
      label: m.label,
      amount: m.amount,
      paymentMode: m.paymentMode,
      memberId: state.activeMember,
      date: formatDateISO(d),
      entryMode: m.type === 'payBill' ? 'recurring' : 'chip_pad',
      recurringId: m.recurringId || null,
      quickButtonId: m.quickButtonId || null
    });
    return;
  }

  if (action === 'modal-save-preset') {
    const m = state.modal;
    const cat = state.categories.find((c) => c.id === m.categoryId);
    const input = document.getElementById('preset-label-input');
    const customLabel = (input?.value || '').trim() || cat?.name || 'Quick Item';
    if (!m.amount || m.amount <= 0) {
      showUndoToast({ message: 'Tap chips to set a default amount' });
      return;
    }
    await db.quickButtons.put({
      id: `qb_custom_${Date.now()}`,
      label: customLabel,
      type: m.flowType,
      categoryId: m.categoryId,
      amount: m.amount,
      paymentMode: 'upi',
      icon: cat?.icon || 'star',
      timeSlot: 'daily',
      order: 99,
      tapCount: 5
    });
    state.modal = null;
    await refreshData();
    render();
    showUndoToast({ message: `Added 1-Tap button "${customLabel}"!` });
  }
});

document.addEventListener('change', async (e) => {
  if (e.target?.id === 'restore-json-input' && e.target.files?.[0]) {
    try {
      await importJSONBackup(e.target.files[0]);
      await refreshData();
      render();
      showUndoToast({ message: 'Backup restored successfully!' });
    } catch (err) {
      showUndoToast({ message: `Restore failed: ${err.message}` });
    }
  }
  if (e.target?.id === 'merge-json-input' && e.target.files?.[0]) {
    try {
      const res = await mergeJSONBackup(e.target.files[0]);
      await refreshData();
      render();
      showUndoToast({ message: `Merged ${res.added} new family entries (${res.skipped} duplicates skipped)!` });
    } catch (err) {
      showUndoToast({ message: `Merge failed: ${err.message}` });
    }
  }
});

window.addEventListener('resize', () => resizeAllCharts());

/* ==================== BOOTSTRAP ==================== */

async function init() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  await seedDefaultsIfNeeded();
  await refreshData();
  render();
}

init();
