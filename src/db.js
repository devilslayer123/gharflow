// Local-first IndexedDB storage powered by Dexie.js (Apache-2.0)
export const db = new window.Dexie('GharFlowDB');

db.version(1).stores({
  categories: 'id, type, isFixed, order',
  quickButtons: 'id, type, categoryId, timeSlot, order, tapCount',
  transactions: '++id, type, categoryId, memberId, paymentMode, date, createdAt, recurringId',
  recurringBills: 'id, type, categoryId, dueDay',
  budgets: 'categoryId',
  members: 'id, order',
  meta: 'key'
});

export const PAYMENT_MODES = [
  { id: 'upi', label: 'UPI', icon: 'smartphone', color: '#8b5cf6' },
  { id: 'cash', label: 'Cash', icon: 'banknote', color: '#10b981' },
  { id: 'bank', label: 'Bank', icon: 'landmark', color: '#3b82f6' },
  { id: 'card', label: 'Card', icon: 'credit-card', color: '#f59e0b' }
];

export const DEFAULT_MEMBERS = [
  { id: 'home', name: 'Home', emoji: '🏠', color: '#0ea5e9', order: 1 },
  { id: 'dad', name: 'Dad', emoji: '👨', color: '#3b82f6', order: 2 },
  { id: 'mom', name: 'Mom', emoji: '👩', color: '#ec4899', order: 3 },
  { id: 'self', name: 'Self', emoji: '🧑', color: '#10b981', order: 4 }
];

export const DEFAULT_CATEGORIES = [
  // Expenses
  { id: 'groceries', name: 'Groceries & Dairy', type: 'expense', icon: 'shopping-basket', color: '#10b981', isFixed: false, order: 1 },
  { id: 'housing', name: 'Rent & Society', type: 'expense', icon: 'home', color: '#ef4444', isFixed: true, order: 2 },
  { id: 'utilities', name: 'Bills & Utilities', type: 'expense', icon: 'zap', color: '#f59e0b', isFixed: true, order: 3 },
  { id: 'help', name: 'Domestic Help', type: 'expense', icon: 'sparkles', color: '#ec4899', isFixed: true, order: 4 },
  { id: 'transport', name: 'Fuel & Commute', type: 'expense', icon: 'car', color: '#3b82f6', isFixed: false, order: 5 },
  { id: 'dining', name: 'Dining & Snacks', type: 'expense', icon: 'utensils', color: '#f97316', isFixed: false, order: 6 },
  { id: 'health', name: 'Health & Meds', type: 'expense', icon: 'heart-pulse', color: '#e11d48', isFixed: false, order: 7 },
  { id: 'emi', name: 'EMI & Education', type: 'expense', icon: 'graduation-cap', color: '#8b5cf6', isFixed: true, order: 8 },
  { id: 'shopping', name: 'Shopping & Home', type: 'expense', icon: 'shopping-bag', color: '#06b6d4', isFixed: false, order: 9 },

  // Income
  { id: 'salary', name: 'Salary', type: 'income', icon: 'briefcase', color: '#059669', isFixed: true, order: 10 },
  { id: 'rental', name: 'Rental Income', type: 'income', icon: 'building-2', color: '#0d9488', isFixed: true, order: 11 },
  { id: 'business', name: 'Freelance / Bonus', type: 'income', icon: 'trending-up', color: '#16a34a', isFixed: false, order: 12 },
  { id: 'dividend', name: 'Interest / Dividend', type: 'income', icon: 'coins', color: '#22c55e', isFixed: false, order: 13 },

  // Savings / Investment
  { id: 'sip', name: 'Mutual Fund SIP', type: 'savings', icon: 'bar-chart-3', color: '#4f46e5', isFixed: true, order: 14 },
  { id: 'fd', name: 'RD / Fixed Deposit', type: 'savings', icon: 'piggy-bank', color: '#6366f1', isFixed: true, order: 15 },
  { id: 'emergency', name: 'Emergency Fund', type: 'savings', icon: 'shield-check', color: '#0284c7', isFixed: false, order: 16 },
  { id: 'gold', name: 'Gold / PPF', type: 'savings', icon: 'gem', color: '#ca8a04', isFixed: false, order: 17 }
];

export const DEFAULT_QUICK_BUTTONS = [
  // Daily & Morning Expenses
  { id: 'qb_milk', label: 'Milk', type: 'expense', categoryId: 'groceries', amount: 60, paymentMode: 'cash', icon: 'milk', timeSlot: 'morning', order: 1, tapCount: 24 },
  { id: 'qb_veggies', label: 'Vegetables', type: 'expense', categoryId: 'groceries', amount: 150, paymentMode: 'upi', icon: 'carrot', timeSlot: 'morning', order: 2, tapCount: 19 },
  { id: 'qb_fruits', label: 'Fruits', type: 'expense', categoryId: 'groceries', amount: 200, paymentMode: 'upi', icon: 'apple', timeSlot: 'morning', order: 3, tapCount: 14 },
  { id: 'qb_tea', label: 'Tea / Snacks', type: 'expense', categoryId: 'dining', amount: 50, paymentMode: 'upi', icon: 'coffee', timeSlot: 'morning', order: 4, tapCount: 22 },
  { id: 'qb_groceries', label: 'Groceries', type: 'expense', categoryId: 'groceries', amount: 500, paymentMode: 'upi', icon: 'shopping-basket', timeSlot: 'daily', order: 5, tapCount: 18 },
  { id: 'qb_auto', label: 'Auto / Metro', type: 'expense', categoryId: 'transport', amount: 100, paymentMode: 'upi', icon: 'bus', timeSlot: 'daily', order: 6, tapCount: 16 },
  { id: 'qb_fuel', label: 'Petrol / Fuel', type: 'expense', categoryId: 'transport', amount: 500, paymentMode: 'upi', icon: 'fuel', timeSlot: 'daily', order: 7, tapCount: 12 },
  { id: 'qb_meds', label: 'Medicine', type: 'expense', categoryId: 'health', amount: 300, paymentMode: 'upi', icon: 'pill', timeSlot: 'daily', order: 8, tapCount: 8 },
  { id: 'qb_dining', label: 'Dining Out', type: 'expense', categoryId: 'dining', amount: 600, paymentMode: 'card', icon: 'utensils', timeSlot: 'daily', order: 9, tapCount: 10 },
  { id: 'qb_order', label: 'Online Order', type: 'expense', categoryId: 'shopping', amount: 400, paymentMode: 'upi', icon: 'package', timeSlot: 'daily', order: 10, tapCount: 11 },
  { id: 'qb_lpg', label: 'LPG Cylinder', type: 'expense', categoryId: 'utilities', amount: 900, paymentMode: 'upi', icon: 'flame', timeSlot: 'monthly', order: 11, tapCount: 4 },
  { id: 'qb_recharge', label: 'Mobile Plan', type: 'expense', categoryId: 'utilities', amount: 299, paymentMode: 'upi', icon: 'smartphone', timeSlot: 'monthly', order: 12, tapCount: 6 },

  // Income Presets
  { id: 'qb_salary', label: 'Monthly Salary', type: 'income', categoryId: 'salary', amount: 85000, paymentMode: 'bank', icon: 'briefcase', timeSlot: 'monthly', order: 13, tapCount: 6 },
  { id: 'qb_rent_in', label: 'Rental Income', type: 'income', categoryId: 'rental', amount: 12000, paymentMode: 'bank', icon: 'building-2', timeSlot: 'monthly', order: 14, tapCount: 6 },
  { id: 'qb_freelance', label: 'Side Income', type: 'income', categoryId: 'business', amount: 5000, paymentMode: 'upi', icon: 'trending-up', timeSlot: 'daily', order: 15, tapCount: 4 },
  { id: 'qb_dividend', label: 'Interest / Div', type: 'income', categoryId: 'dividend', amount: 2000, paymentMode: 'bank', icon: 'coins', timeSlot: 'monthly', order: 16, tapCount: 3 },

  // Savings Presets
  { id: 'qb_sip', label: 'Mutual Fund SIP', type: 'savings', categoryId: 'sip', amount: 12000, paymentMode: 'bank', icon: 'bar-chart-3', timeSlot: 'monthly', order: 17, tapCount: 6 },
  { id: 'qb_rd', label: 'RD / FD Deposit', type: 'savings', categoryId: 'fd', amount: 5000, paymentMode: 'bank', icon: 'piggy-bank', timeSlot: 'monthly', order: 18, tapCount: 6 },
  { id: 'qb_emerg', label: 'Emergency Fund', type: 'savings', categoryId: 'emergency', amount: 5000, paymentMode: 'bank', icon: 'shield-check', timeSlot: 'monthly', order: 19, tapCount: 5 },
  { id: 'qb_gold', label: 'Gold / PPF', type: 'savings', categoryId: 'gold', amount: 3000, paymentMode: 'upi', icon: 'gem', timeSlot: 'monthly', order: 20, tapCount: 4 }
];

export const DEFAULT_RECURRING_BILLS = [
  { id: 'rec_salary', label: 'Monthly Salary Credit', type: 'income', categoryId: 'salary', amount: 85000, paymentMode: 'bank', dueDay: 1, icon: 'briefcase' },
  { id: 'rec_rent', label: 'House Rent', type: 'expense', categoryId: 'housing', amount: 16000, paymentMode: 'bank', dueDay: 3, icon: 'home' },
  { id: 'rec_society', label: 'Society Maintenance', type: 'expense', categoryId: 'housing', amount: 2500, paymentMode: 'upi', dueDay: 5, icon: 'building' },
  { id: 'rec_maid', label: 'Maid / Domestic Help', type: 'expense', categoryId: 'help', amount: 3500, paymentMode: 'cash', dueDay: 5, icon: 'sparkles' },
  { id: 'rec_emi', label: 'Home / Car EMI', type: 'expense', categoryId: 'emi', amount: 14500, paymentMode: 'bank', dueDay: 7, icon: 'landmark' },
  { id: 'rec_elec', label: 'Electricity Bill', type: 'expense', categoryId: 'utilities', amount: 2400, paymentMode: 'upi', dueDay: 10, icon: 'zap' },
  { id: 'rec_wifi', label: 'Broadband Wi-Fi', type: 'expense', categoryId: 'utilities', amount: 999, paymentMode: 'upi', dueDay: 12, icon: 'wifi' },
  { id: 'rec_school', label: 'School / Tuition Fees', type: 'expense', categoryId: 'emi', amount: 4500, paymentMode: 'bank', dueDay: 15, icon: 'graduation-cap' },
  { id: 'rec_sip', label: 'Monthly Mutual Fund SIP', type: 'savings', categoryId: 'sip', amount: 12000, paymentMode: 'bank', dueDay: 10, icon: 'bar-chart-3' }
];

export const DEFAULT_BUDGETS = [
  { categoryId: 'groceries', monthlyLimit: 12000 },
  { categoryId: 'housing', monthlyLimit: 19000 },
  { categoryId: 'utilities', monthlyLimit: 5500 },
  { categoryId: 'help', monthlyLimit: 4000 },
  { categoryId: 'transport', monthlyLimit: 4500 },
  { categoryId: 'dining', monthlyLimit: 4500 },
  { categoryId: 'health', monthlyLimit: 3000 },
  { categoryId: 'emi', monthlyLimit: 20000 },
  { categoryId: 'shopping', monthlyLimit: 5000 }
];

export function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function makeUid() {
  return `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function seedDefaultsIfNeeded() {
  const initialized = await db.meta.get('initialized');
  if (initialized) return;

  await db.transaction('rw', db.categories, db.quickButtons, db.recurringBills, db.budgets, db.members, db.meta, async () => {
    await db.members.bulkPut(DEFAULT_MEMBERS);
    await db.categories.bulkPut(DEFAULT_CATEGORIES);
    await db.quickButtons.bulkPut(DEFAULT_QUICK_BUTTONS);
    await db.recurringBills.bulkPut(DEFAULT_RECURRING_BILLS);
    await db.budgets.bulkPut(DEFAULT_BUDGETS);
    await db.meta.put({ key: 'initialized', value: true });
    await db.meta.put({ key: 'demoLoaded', value: false });
  });
}

export async function loadDemoData() {
  const now = new Date();
  const txs = [];

  // Deterministic pseudo-random helper so demo looks balanced & realistic
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  // Generate 7 months (6 past months + current month up to today)
  for (let monthOffset = 6; monthOffset >= 0; monthOffset--) {
    const year = now.getFullYear();
    const month = now.getMonth() - monthOffset;
    const baseDate = new Date(year, month, 1);
    const y = baseDate.getFullYear();
    const m = baseDate.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const maxDay = monthOffset === 0 ? Math.min(now.getDate(), daysInMonth) : daysInMonth;

    const addTx = (day, item) => {
      if (day > maxDay) return;
      const dt = new Date(y, m, day, 9 + Math.floor(rand() * 11), Math.floor(rand() * 59));
      txs.push({
        uid: makeUid(),
        type: item.type,
        categoryId: item.categoryId,
        label: item.label,
        amount: item.amount,
        paymentMode: item.paymentMode,
        memberId: item.memberId || 'home',
        date: formatDateISO(dt),
        createdAt: dt.toISOString(),
        entryMode: item.entryMode || 'quick_tap',
        recurringId: item.recurringId || null
      });
    };

    // Fixed monthly income
    addTx(1, { type: 'income', categoryId: 'salary', label: 'Monthly Salary Credit', amount: 85000, paymentMode: 'bank', memberId: 'dad', entryMode: 'recurring', recurringId: 'rec_salary' });
    addTx(4, { type: 'income', categoryId: 'rental', label: 'Rental Income', amount: 12000, paymentMode: 'bank', memberId: 'home' });
    if (monthOffset % 2 === 0 && maxDay >= 10) {
      addTx(Math.min(14, maxDay), { type: 'income', categoryId: 'business', label: 'Freelance / Bonus', amount: 6000 + Math.floor(rand() * 4) * 1500, paymentMode: 'upi', memberId: 'self' });
    }

    // Fixed monthly recurring bills (leave 3 bills unpaid in current month so the user can test 1-Tap Pay!)
    addTx(3, { type: 'expense', categoryId: 'housing', label: 'House Rent', amount: 16000, paymentMode: 'bank', memberId: 'home', entryMode: 'recurring', recurringId: 'rec_rent' });
    addTx(5, { type: 'expense', categoryId: 'housing', label: 'Society Maintenance', amount: 2500, paymentMode: 'upi', memberId: 'home', entryMode: 'recurring', recurringId: 'rec_society' });
    addTx(5, { type: 'expense', categoryId: 'help', label: 'Maid / Domestic Help', amount: 3500, paymentMode: 'cash', memberId: 'mom', entryMode: 'recurring', recurringId: 'rec_maid' });
    addTx(7, { type: 'expense', categoryId: 'emi', label: 'Home / Car EMI', amount: 14500, paymentMode: 'bank', memberId: 'dad', entryMode: 'recurring', recurringId: 'rec_emi' });

    if (monthOffset > 0) {
      // Past months: all bills paid
      addTx(10, { type: 'expense', categoryId: 'utilities', label: 'Electricity Bill', amount: 2100 + Math.floor(rand() * 9) * 150, paymentMode: 'upi', memberId: 'dad', entryMode: 'recurring', recurringId: 'rec_elec' });
      addTx(12, { type: 'expense', categoryId: 'utilities', label: 'Broadband Wi-Fi', amount: 999, paymentMode: 'upi', memberId: 'self', entryMode: 'recurring', recurringId: 'rec_wifi' });
      addTx(15, { type: 'expense', categoryId: 'emi', label: 'School / Tuition Fees', amount: 4500, paymentMode: 'bank', memberId: 'mom', entryMode: 'recurring', recurringId: 'rec_school' });
      addTx(10, { type: 'savings', categoryId: 'sip', label: 'Monthly Mutual Fund SIP', amount: 12000, paymentMode: 'bank', memberId: 'dad', entryMode: 'recurring', recurringId: 'rec_sip' });
    }

    // Additional savings
    if (maxDay >= 8) {
      addTx(8, { type: 'savings', categoryId: 'fd', label: 'RD / FD Deposit', amount: 5000, paymentMode: 'bank', memberId: 'mom' });
    }
    if (maxDay >= 18) {
      addTx(18, { type: 'savings', categoryId: 'emergency', label: 'Emergency Fund', amount: 5000, paymentMode: 'bank', memberId: 'home' });
    }
    if (monthOffset % 2 === 1 && maxDay >= 20) {
      addTx(20, { type: 'savings', categoryId: 'gold', label: 'Gold / PPF', amount: 3000, paymentMode: 'upi', memberId: 'mom' });
    }

    // Daily variable spending (intentionally leave ~5-7 "No-Spend Days" per month!)
    for (let d = 1; d <= maxDay; d++) {
      // Create realistic no-spend days
      if (d % 5 === 0 && d !== 5 && d !== 10) continue;

      if (rand() < 0.78) {
        addTx(d, { type: 'expense', categoryId: 'groceries', label: 'Milk', amount: 60, paymentMode: 'cash', memberId: 'mom' });
      }
      if (rand() < 0.42) {
        addTx(d, { type: 'expense', categoryId: 'groceries', label: 'Vegetables', amount: pick([120, 150, 180, 220]), paymentMode: 'upi', memberId: 'mom' });
      }
      if (rand() < 0.25) {
        addTx(d, { type: 'expense', categoryId: 'groceries', label: 'Groceries', amount: pick([450, 500, 750, 1200]), paymentMode: 'upi', memberId: pick(['mom', 'home', 'dad']) });
      }
      if (rand() < 0.28) {
        addTx(d, { type: 'expense', categoryId: 'dining', label: 'Tea / Snacks', amount: pick([40, 50, 80, 120]), paymentMode: 'upi', memberId: pick(['self', 'dad']) });
      }
      if (rand() < 0.22) {
        addTx(d, { type: 'expense', categoryId: 'transport', label: 'Auto / Metro', amount: pick([80, 100, 150]), paymentMode: 'upi', memberId: 'self' });
      }
      if (d % 9 === 2) {
        addTx(d, { type: 'expense', categoryId: 'transport', label: 'Petrol / Fuel', amount: pick([500, 1000]), paymentMode: 'upi', memberId: 'dad' });
      }
      if (d === 11 || d === 23) {
        addTx(d, { type: 'expense', categoryId: 'dining', label: 'Dining Out', amount: pick([650, 850, 1200]), paymentMode: 'card', memberId: 'home' });
      }
      if (d === 16) {
        addTx(d, { type: 'expense', categoryId: 'health', label: 'Medicine', amount: pick([250, 350, 600]), paymentMode: 'upi', memberId: pick(['dad', 'mom']) });
      }
      if (d === 19 || (monthOffset === 2 && d === 24)) {
        addTx(d, { type: 'expense', categoryId: 'shopping', label: 'Online Order', amount: pick([450, 800, 1500, 2200]), paymentMode: 'upi', memberId: pick(['self', 'mom']) });
      }
      if (d === 14 && monthOffset % 2 === 0) {
        addTx(d, { type: 'expense', categoryId: 'utilities', label: 'LPG Cylinder', amount: 900, paymentMode: 'upi', memberId: 'home' });
      }
    }
  }

  await db.transaction('rw', db.transactions, db.meta, async () => {
    await db.transactions.clear();
    await db.transactions.bulkAdd(txs);
    await db.meta.put({ key: 'demoLoaded', value: true });
  });
}

export async function clearAllTransactions() {
  await db.transaction('rw', db.transactions, db.meta, async () => {
    await db.transactions.clear();
    await db.meta.put({ key: 'demoLoaded', value: false });
  });
}
