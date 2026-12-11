import { db } from './db.js';
import { formatINR } from './analytics.js';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 200);
}

export async function exportCSV(transactions, categories, members, periodLabel = 'All') {
  const catMap = Object.fromEntries(categories.map((c) => [c.id, c.name]));
  const memMap = Object.fromEntries(members.map((m) => [m.id, m.name]));

  const headers = ['Date', 'Type', 'Item', 'Category', 'Amount (INR)', 'Payment Mode', 'Member', 'Entry Mode'];
  const rows = transactions
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((t) => [
      t.date,
      t.type.toUpperCase(),
      `"${(t.label || '').replace(/"/g, '""')}"`,
      `"${(catMap[t.categoryId] || t.categoryId).replace(/"/g, '""')}"`,
      t.amount,
      (t.paymentMode || '').toUpperCase(),
      memMap[t.memberId] || t.memberId,
      t.entryMode || 'quick_tap'
    ]);

  // UTF-8 BOM ensures Excel opens ₹ cleanly
  const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const safeName = periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerDownload(blob, `GharFlow_${safeName}.csv`);
}

export async function exportJSONBackup() {
  const payload = {
    app: 'GharFlow',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      categories: await db.categories.toArray(),
      quickButtons: await db.quickButtons.toArray(),
      transactions: await db.transactions.toArray(),
      recurringBills: await db.recurringBills.toArray(),
      budgets: await db.budgets.toArray(),
      members: await db.members.toArray()
    }
  };
  await db.meta.put({ key: 'lastBackupAt', value: payload.exportedAt });
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `GharFlow_Backup_${stamp}.json`);
}

export async function importJSONBackup(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!parsed?.data?.transactions) {
    throw new Error('Invalid GharFlow backup file');
  }
  const { categories, quickButtons, transactions, recurringBills, budgets, members } = parsed.data;
  await db.transaction('rw', db.categories, db.quickButtons, db.transactions, db.recurringBills, db.budgets, db.members, db.meta, async () => {
    if (categories) { await db.categories.clear(); await db.categories.bulkPut(categories); }
    if (quickButtons) { await db.quickButtons.clear(); await db.quickButtons.bulkPut(quickButtons); }
    if (transactions) { await db.transactions.clear(); await db.transactions.bulkAdd(transactions.map(({ id, ...rest }) => rest)); }
    if (recurringBills) { await db.recurringBills.clear(); await db.recurringBills.bulkPut(recurringBills); }
    if (budgets) { await db.budgets.clear(); await db.budgets.bulkPut(budgets); }
    if (members) { await db.members.clear(); await db.members.bulkPut(members); }
    await db.meta.put({ key: 'demoLoaded', value: false });
  });
}

// Smart Family Sync: merges transactions from another family phone (e.g. shared via WhatsApp) without duplicating entries
export async function mergeJSONBackup(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!parsed?.data?.transactions) {
    throw new Error('Invalid GharFlow backup file');
  }
  const existing = await db.transactions.toArray();
  const existingKeys = new Set(
    existing.map((t) => t.uid || `${t.createdAt}|${t.amount}|${t.label}|${t.memberId}`)
  );

  const toAdd = [];
  for (const raw of parsed.data.transactions) {
    const { id, ...tx } = raw;
    const key = tx.uid || `${tx.createdAt}|${tx.amount}|${tx.label}|${tx.memberId}`;
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      toAdd.push(tx);
    }
  }

  if (toAdd.length > 0) {
    await db.transactions.bulkAdd(toAdd);
  }
  return { added: toAdd.length, skipped: parsed.data.transactions.length - toAdd.length };
}

export function exportPDFReport({ analytics, categories, members }) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const catMap = Object.fromEntries(categories.map((c) => [c.id, c.name]));
  const memMap = Object.fromEntries(members.map((m) => [m.id, m.name]));

  // Header Banner
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('GharFlow — Household Money Flow Report', 14, 15);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(`Period: ${analytics.range.label}   |   Generated: ${new Date().toLocaleDateString('en-IN')}`, 14, 23);

  // KPI Summary Table
  const fmtRs = (v) => 'Rs. ' + Math.round(v).toLocaleString('en-IN');
  doc.autoTable({
    startY: 36,
    head: [['Total Income', 'Total Expense', 'Net Balance', 'Invested / Saved', 'Savings Rate']],
    body: [[
      fmtRs(analytics.kpis.income),
      fmtRs(analytics.kpis.expense),
      fmtRs(analytics.kpis.netBalance),
      fmtRs(analytics.kpis.invested),
      `${analytics.kpis.savingsRate}%`
    ]],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { halign: 'center', fontStyle: 'bold', fontSize: 10 }
  });

  // Category Breakdown
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('Expense Breakdown by Category', 14, doc.lastAutoTable.finalY + 12);

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 16,
    head: [['Category', 'Type', 'Amount', '% of Spend']],
    body: analytics.categoryBreakdown.map((c) => [
      c.name,
      c.isFixed ? 'Fixed' : 'Variable',
      fmtRs(c.value),
      `${c.pct}%`
    ]),
    theme: 'striped',
    headStyles: { fillColor: [5, 150, 105] },
    styles: { fontSize: 9 }
  });

  // Recent Transactions (up to 60)
  doc.setFontSize(13);
  doc.text(`Transactions (${analytics.currentTxs.length} entries)`, 14, doc.lastAutoTable.finalY + 12);

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 16,
    head: [['Date', 'Item', 'Category', 'Mode', 'Member', 'Amount']],
    body: analytics.currentTxs
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 60)
      .map((t) => [
        t.date,
        t.label,
        catMap[t.categoryId] || t.categoryId,
        (t.paymentMode || '').toUpperCase(),
        memMap[t.memberId] || t.memberId,
        `${t.type === 'expense' ? '-' : '+'}${fmtRs(t.amount)}`
      ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59] },
    styles: { fontSize: 8 }
  });

  const safeLabel = analytics.range.label.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`GharFlow_Report_${safeLabel}.pdf`);
}
