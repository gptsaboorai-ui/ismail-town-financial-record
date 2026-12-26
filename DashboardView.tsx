import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowRight,
  Plus,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  formatCompactPKR,
  formatDisplayDate,
  formatMonthLabel,
  formatPKR,
  translateCategory,
} from '../lib/i18n';
import {
  currentMonthKey,
  type ContractorRecord,
  type EmployeeRecord,
  type NavTab,
  type ReceivableRecord,
  type TransactionRecord,
} from '../types/finance';

interface DashboardViewProps {
  transactions: TransactionRecord[];
  contractors: ContractorRecord[];
  employees: EmployeeRecord[];
  receivables: ReceivableRecord[];
  loading: boolean;
  onNavigate: (tab: NavTab) => void;
  onQuickAddTransaction: (type: 'income' | 'expense') => void;
  onQuickIssueReceipt: () => void;
}

const CHART_COLORS = ['#0F5132', '#1E293B', '#B45309', '#475569', '#047857', '#64748B'];

export function DashboardView({
  transactions,
  contractors,
  employees,
  receivables,
  loading,
  onNavigate,
  onQuickAddTransaction,
  onQuickIssueReceipt,
}: DashboardViewProps) {
  const { t, lang } = useLanguage();
  const [period, setPeriod] = useState<'month' | 'all'>('month');
  const thisMonth = currentMonthKey();

  const scopedTransactions = useMemo(() => {
    if (period === 'all') return transactions;
    return transactions.filter((tr) => tr.date.startsWith(thisMonth));
  }, [transactions, period, thisMonth]);

  const metrics = useMemo(() => {
    const income = scopedTransactions
      .filter((tr) => tr.type === 'income')
      .reduce((sum, tr) => sum + tr.amount, 0);
    const expense = scopedTransactions
      .filter((tr) => tr.type === 'expense')
      .reduce((sum, tr) => sum + tr.amount, 0);
    const net = income - expense;

    const contractorPayables = contractors.reduce(
      (sum, c) => sum + Math.max(0, c.totalContractAmount - c.paidAmount),
      0
    );

    const paidSalaryByEmp: Record<string, number> = {};
    transactions
      .filter((tr) => tr.linkedType === 'employee' && tr.salaryMonth === thisMonth && tr.linkedId)
      .forEach((tr) => {
        const id = tr.linkedId!;
        paidSalaryByEmp[id] = (paidSalaryByEmp[id] || 0) + tr.amount;
      });
    const pendingSalaries = employees
      .filter((e) => e.status === 'active')
      .reduce((sum, e) => sum + Math.max(0, e.monthlySalary - (paidSalaryByEmp[e.id] || 0)), 0);

    const receivablesPending = receivables.reduce(
      (sum, r) => sum + Math.max(0, r.totalAmount - r.paidAmount),
      0
    );

    return {
      income,
      expense,
      net,
      contractorPayables,
      pendingSalaries,
      receivablesPending,
      totalOutstanding: contractorPayables + pendingSalaries + receivablesPending,
    };
  }, [scopedTransactions, contractors, employees, receivables, transactions, thisMonth]);

  // Last 6 months cashflow series
  const monthlySeries = useMemo(() => {
    const now = new Date();
    const keys: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    return keys.map((key) => {
      const monthTx = transactions.filter((tr) => tr.date.startsWith(key));
      const inc = monthTx.filter((tr) => tr.type === 'income').reduce((s, tr) => s + tr.amount, 0);
      const exp = monthTx.filter((tr) => tr.type === 'expense').reduce((s, tr) => s + tr.amount, 0);
      return {
        month: formatMonthLabel(key, lang),
        income: inc,
        expense: exp,
      };
    });
  }, [transactions, lang]);

  // Expense category breakdown
  const expenseBreakdown = useMemo(() => {
    const totals: Record<string, number> = {};
    scopedTransactions
      .filter((tr) => tr.type === 'expense')
      .forEach((tr) => {
        totals[tr.category] = (totals[tr.category] || 0) + tr.amount;
      });
    return Object.entries(totals)
      .map(([name, value]) => ({ name: translateCategory(name, lang), value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [scopedTransactions, lang]);

  const recent = transactions.slice(0, 7);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toolbar: Period Segmented Switch + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            onClick={() => setPeriod('month')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              period === 'month' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('thisMonth')}
          </button>
          <button
            onClick={() => setPeriod('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              period === 'all' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('allTime')}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onQuickAddTransaction('income')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('recordIncome')}
          </button>
          <button
            onClick={() => onQuickAddTransaction('expense')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('recordExpense')}
          </button>
          <button
            onClick={onQuickIssueReceipt}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Receipt className="w-3.5 h-3.5" />
            {t('issueReceipt')}
          </button>
        </div>
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
            <span>{t('totalIncome')}</span>
            <TrendingUp className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatPKR(metrics.income, lang)}
          </p>
          <p className="text-xs text-emerald-700 mt-2">
            {scopedTransactions.filter((x) => x.type === 'income').length} {t('entriesCount')} · {period === 'month' ? t('thisMonth') : t('allTime')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
            <span>{t('totalExpense')}</span>
            <TrendingDown className="w-4 h-4 text-red-700" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatPKR(metrics.expense, lang)}
          </p>
          <p className="text-xs text-red-700 mt-2">
            {scopedTransactions.filter((x) => x.type === 'expense').length} {t('entriesCount')} · {period === 'month' ? t('thisMonth') : t('allTime')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
            <span>{t('netBalance')}</span>
            <Wallet className="w-4 h-4 text-slate-700" />
          </div>
          <p
            className={`text-xl sm:text-2xl font-semibold font-mono tabular-nums ${
              metrics.net >= 0 ? 'text-slate-900' : 'text-red-700'
            }`}
          >
            {formatPKR(metrics.net, lang)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {metrics.net >= 0
              ? lang === 'ur' ? 'مثبت کیش فلو' : 'Positive cash position'
              : lang === 'ur' ? 'منفی کیش فلو' : 'Net deficit for period'}
          </p>
        </div>

        <button
          onClick={() => onNavigate('balances')}
          className="text-start bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
            <span>{t('outstandingDues')}</span>
            <AlertCircle className="w-4 h-4 text-amber-700" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatPKR(metrics.totalOutstanding, lang)}
          </p>
          <p className="text-xs text-amber-700 mt-2 inline-flex items-center gap-1">
            {t('viewAll')}
            <ArrowRight className="w-3 h-3" />
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">{t('monthlyCashFlow')}</h3>
            <span className="text-xs text-slate-500">
              {t('income')} · {t('expense')}
            </span>
          </div>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactPKR(Number(v))}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(value) => formatPKR(Number(value), 'en')}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="income" name={t('income')} fill="#0F5132" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="expense" name={t('expense')} fill="#B91C1C" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">{t('expenseBreakdown')}</h3>
          {expenseBreakdown.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 min-h-[200px]">
              {t('noData')}
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <div className="h-44 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={70}
                      paddingAngle={2}
                    >
                      {expenseBreakdown.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatPKR(Number(value), 'en')}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2">
                {expenseBreakdown.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="text-slate-600 truncate">{item.name}</span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-900 shrink-0">
                      {formatPKR(item.value, lang)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Split: Recent Transactions + Pending Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">{t('recentTransactions')}</h3>
            <button
              onClick={() => onNavigate('ledger')}
              className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap"
            >
              {t('viewAll')}
            </button>
          </div>
          {recent.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-500 mb-4">{t('emptyLedgerDesc')}</p>
              <button
                onClick={() => onQuickAddTransaction('income')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128]"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('addTransaction')}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recent.map((tr) => (
                <div
                  key={tr.id}
                  className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{tr.description}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {formatDisplayDate(tr.date, lang)} · {translateCategory(tr.category, lang)}
                      {tr.partyName ? ` · ${tr.partyName}` : ''}
                    </p>
                  </div>
                  <div className="text-end shrink-0">
                    <p
                      className={`text-sm font-mono tabular-nums font-medium ${
                        tr.type === 'income' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {tr.type === 'income' ? '+' : '-'} {formatPKR(tr.amount, lang)}
                    </p>
                    <p className="text-xs text-slate-400">
                      {t(tr.paymentMethod)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-4">{t('outstandingDues')}</h3>
            <div className="space-y-4">
              <div className="pb-3 border-b border-slate-100">
                <p className="text-xs text-slate-500 mb-1">{t('contractorPayables')}</p>
                <p className="text-lg font-mono tabular-nums font-semibold text-slate-900">
                  {formatPKR(metrics.contractorPayables, lang)}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {contractors.filter((c) => c.totalContractAmount > c.paidAmount).length} {t('active')}
                </p>
              </div>
              <div className="pb-3 border-b border-slate-100">
                <p className="text-xs text-slate-500 mb-1">{t('pendingSalaries')} · {formatMonthLabel(thisMonth, lang)}</p>
                <p className="text-lg font-mono tabular-nums font-semibold text-slate-900">
                  {formatPKR(metrics.pendingSalaries, lang)}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {employees.filter((e) => e.status === 'active').length} {t('active')}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">{t('receivablesDue')}</p>
                <p className="text-lg font-mono tabular-nums font-semibold text-emerald-700">
                  {formatPKR(metrics.receivablesPending, lang)}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {receivables.filter((r) => r.status !== 'paid').length} {t('pending')}
                </p>
              </div>
            </div>
          </div>
          <button
            onClick={() => onNavigate('balances')}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            {t('navBalances')}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
