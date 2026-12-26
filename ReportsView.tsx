import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Landmark, Printer } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { formatDisplayDate, formatPKR, translateCategory } from '../lib/i18n';
import {
  downloadBalancesPdf,
  downloadContractorsPdf,
  downloadEmployeesPdf,
  downloadLedgerPdf,
  downloadReceiptsPdf,
  downloadSummaryPdf,
  exportCsvFile,
} from '../lib/pdf';
import {
  currentMonthKey,
  todayIsoDate,
  type ContractorRecord,
  type EmployeeRecord,
  type ReceiptRecord,
  type ReceivableRecord,
  type SocietySettings,
  type TransactionRecord,
} from '../types/finance';

type ReportKind = 'summary' | 'ledger' | 'contractors' | 'employees' | 'balances' | 'receipts';

interface ReportsViewProps {
  settings: SocietySettings;
  transactions: TransactionRecord[];
  contractors: ContractorRecord[];
  employees: EmployeeRecord[];
  receipts: ReceiptRecord[];
  receivables: ReceivableRecord[];
}

export function ReportsView({
  settings,
  transactions,
  contractors,
  employees,
  receipts,
  receivables,
}: ReportsViewProps) {
  const { t, lang } = useLanguage();
  const [reportType, setReportType] = useState<ReportKind>('summary');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [salaryMonth, setSalaryMonth] = useState(currentMonthKey());

  const filteredTx = useMemo(
    () =>
      transactions.filter((tr) => {
        if (fromDate && tr.date < fromDate) return false;
        if (toDate && tr.date > toDate) return false;
        return true;
      }),
    [transactions, fromDate, toDate]
  );

  const filteredReceipts = useMemo(
    () =>
      receipts.filter((r) => {
        if (fromDate && r.date < fromDate) return false;
        if (toDate && r.date > toDate) return false;
        return true;
      }),
    [receipts, fromDate, toDate]
  );

  const paidByEmployee = useMemo(() => {
    const map: Record<string, number> = {};
    transactions
      .filter((tr) => tr.linkedType === 'employee' && tr.salaryMonth === salaryMonth && tr.linkedId)
      .forEach((tr) => {
        map[tr.linkedId!] = (map[tr.linkedId!] || 0) + tr.amount;
      });
    return map;
  }, [transactions, salaryMonth]);

  const salaryRows = useMemo(
    () =>
      employees
        .filter((e) => e.status === 'active')
        .map((e) => {
          const paid = paidByEmployee[e.id] || 0;
          return {
            name: e.name,
            designation: e.designation,
            monthlySalary: e.monthlySalary,
            paid,
            pending: Math.max(0, e.monthlySalary - paid),
          };
        }),
    [employees, paidByEmployee]
  );

  const dateLabel =
    fromDate || toDate
      ? `Period: ${fromDate || 'Start'} to ${toDate || 'Today'}`
      : 'Period: All Recorded Dates';

  const summaryStats = useMemo(() => {
    const income = filteredTx.filter((x) => x.type === 'income').reduce((s, x) => s + x.amount, 0);
    const expense = filteredTx.filter((x) => x.type === 'expense').reduce((s, x) => s + x.amount, 0);
    const contractorPending = contractors.reduce((s, c) => s + Math.max(0, c.totalContractAmount - c.paidAmount), 0);
    const receivablesPending = receivables.reduce((s, r) => s + Math.max(0, r.totalAmount - r.paidAmount), 0);
    const salaryPending = salaryRows.reduce((s, r) => s + r.pending, 0);
    return { income, expense, net: income - expense, contractorPending, receivablesPending, salaryPending };
  }, [filteredTx, contractors, receivables, salaryRows]);

  const handleDownloadPdf = () => {
    switch (reportType) {
      case 'summary':
        downloadSummaryPdf({ settings, transactions: filteredTx, contractors, employees, receivables, dateLabel });
        break;
      case 'ledger':
        downloadLedgerPdf(settings, filteredTx, dateLabel);
        break;
      case 'contractors':
        downloadContractorsPdf(settings, contractors);
        break;
      case 'employees':
        downloadEmployeesPdf(settings, employees, salaryMonth, paidByEmployee);
        break;
      case 'balances':
        downloadBalancesPdf(settings, contractors, receivables, salaryRows, salaryMonth);
        break;
      case 'receipts':
        downloadReceiptsPdf(settings, filteredReceipts, dateLabel);
        break;
    }
  };

  const handleExportCsv = () => {
    if (reportType === 'ledger' || reportType === 'summary') {
      exportCsvFile(
        `ismail-town-${reportType}-${todayIsoDate()}.csv`,
        ['Date', 'Type', 'Category', 'Description', 'Party', 'Method', 'Amount'],
        filteredTx.map((tr) => [tr.date, tr.type, tr.category, tr.description, tr.partyName || '', tr.paymentMethod, tr.amount])
      );
    } else if (reportType === 'contractors') {
      exportCsvFile(
        `ismail-town-contractors-${todayIsoDate()}.csv`,
        ['Name', 'Company', 'Trade', 'Contract Title', 'Status', 'Total', 'Paid', 'Remaining'],
        contractors.map((c) => [c.name, c.company || '', c.trade, c.contractTitle, c.status, c.totalContractAmount, c.paidAmount, Math.max(0, c.totalContractAmount - c.paidAmount)])
      );
    } else if (reportType === 'employees') {
      exportCsvFile(
        `ismail-town-employees-${salaryMonth}.csv`,
        ['Name', 'Designation', 'Monthly Salary', 'Paid', 'Pending'],
        salaryRows.map((r) => [r.name, r.designation, r.monthlySalary, r.paid, r.pending])
      );
    } else if (reportType === 'receipts') {
      exportCsvFile(
        `ismail-town-receipts-${todayIsoDate()}.csv`,
        ['Voucher No', 'Date', 'Direction', 'Party', 'Purpose', 'Method', 'Amount'],
        filteredReceipts.map((r) => [r.receiptNo, r.date, r.direction, r.partyName, r.purpose, r.paymentMethod, r.amount])
      );
    } else {
      exportCsvFile(
        `ismail-town-receivables-${todayIsoDate()}.csv`,
        ['Title', 'Payer', 'Plot', 'Due Date', 'Status', 'Total', 'Paid', 'Remaining'],
        receivables.map((r) => [r.title, r.payerName, r.plotOrUnit || '', r.dueDate, r.status, r.totalAmount, r.paidAmount, Math.max(0, r.totalAmount - r.paidAmount)])
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls (hidden on print) */}
      <div className="space-y-4 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">{t('reportsTitle')}</h2>
            <p className="text-xs text-slate-500 mt-1">{t('reportsSubtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {t('exportCsv')}
            </button>
            <button
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {t('downloadPdf')}
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {t('print')}
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t('reportType')}</label>
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as ReportKind)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="summary">{t('reportSummary')}</option>
                <option value="ledger">{t('reportLedger')}</option>
                <option value="contractors">{t('reportContractors')}</option>
                <option value="employees">{t('reportEmployees')}</option>
                <option value="balances">{t('reportBalances')}</option>
                <option value="receipts">{t('reportReceipts')}</option>
              </select>
            </div>
            {(reportType === 'employees' || reportType === 'balances') ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('salaryMonth')}</label>
                <input
                  type="month"
                  value={salaryMonth}
                  onChange={(e) => setSalaryMonth(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('fromDate')}</label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('toDate')}</label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </>
            )}
          </div>
          <p className="text-[11px] text-slate-500 pt-1">{t('urduPrintHint')}</p>
        </div>
      </div>

      {/* Live Printable Preview Surface */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6 print-surface">
        {/* Report Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-[#0F5132]">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0F5132] text-white flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {lang === 'ur' && settings.societyNameUr ? settings.societyNameUr : settings.societyName}
              </h3>
              <p className="text-xs text-slate-500">
                {[settings.address, settings.phone, settings.email].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <div className="text-start sm:text-end text-xs">
            <p className="font-semibold text-[#0F5132]">
              {reportType === 'summary' && t('reportSummary')}
              {reportType === 'ledger' && t('reportLedger')}
              {reportType === 'contractors' && t('reportContractors')}
              {reportType === 'employees' && t('reportEmployees')}
              {reportType === 'balances' && t('reportBalances')}
              {reportType === 'receipts' && t('reportReceipts')}
            </p>
            <p className="text-slate-500 mt-0.5">{t('generatedOn')}: {formatDisplayDate(todayIsoDate(), lang)}</p>
          </div>
        </div>

        {/* Report Content */}
        {reportType === 'summary' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">{t('totalIncome')}</p>
              <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">{formatPKR(summaryStats.income, lang)}</p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">{t('totalExpense')}</p>
              <p className="text-lg font-bold font-mono tabular-nums text-red-700 mt-1">{formatPKR(summaryStats.expense, lang)}</p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">{t('netBalance')}</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">{formatPKR(summaryStats.net, lang)}</p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">{t('contractorPayables')}</p>
              <p className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-1">{formatPKR(summaryStats.contractorPending, lang)}</p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">{t('pendingSalaries')}</p>
              <p className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-1">{formatPKR(summaryStats.salaryPending, lang)}</p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">{t('receivablesDue')}</p>
              <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">{formatPKR(summaryStats.receivablesPending, lang)}</p>
            </div>
          </div>
        )}

        {(reportType === 'ledger' || reportType === 'summary') && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="text-start p-2.5 font-medium">{t('date')}</th>
                  <th className="text-start p-2.5 font-medium">{t('description')}</th>
                  <th className="text-start p-2.5 font-medium">{t('category')}</th>
                  <th className="text-start p-2.5 font-medium">{t('paymentMethod')}</th>
                  <th className="text-end p-2.5 font-medium">{t('amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTx.slice(0, 100).map((tr) => (
                  <tr key={tr.id}>
                    <td className="p-2.5 font-mono whitespace-nowrap">{formatDisplayDate(tr.date, lang)}</td>
                    <td className="p-2.5 text-slate-900">{tr.description}</td>
                    <td className="p-2.5 text-slate-600">{translateCategory(tr.category, lang)}</td>
                    <td className="p-2.5 text-slate-600">{t(tr.paymentMethod)}</td>
                    <td className={`p-2.5 text-end font-mono tabular-nums font-medium whitespace-nowrap ${tr.type === 'income' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {tr.type === 'income' ? '+' : '-'} {formatPKR(tr.amount, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'contractors' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="text-start p-2.5 font-medium">{t('contractorName')}</th>
                  <th className="text-start p-2.5 font-medium">{t('contractTitle')}</th>
                  <th className="text-end p-2.5 font-medium">{t('totalContract')}</th>
                  <th className="text-end p-2.5 font-medium">{t('paidAmount')}</th>
                  <th className="text-end p-2.5 font-medium">{t('remainingBalance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contractors.map((c) => (
                  <tr key={c.id}>
                    <td className="p-2.5 font-medium text-slate-900">{c.name}</td>
                    <td className="p-2.5 text-slate-600">{c.contractTitle}</td>
                    <td className="p-2.5 text-end font-mono tabular-nums">{formatPKR(c.totalContractAmount, lang)}</td>
                    <td className="p-2.5 text-end font-mono tabular-nums text-emerald-700">{formatPKR(c.paidAmount, lang)}</td>
                    <td className="p-2.5 text-end font-mono tabular-nums font-semibold text-amber-700">
                      {formatPKR(Math.max(0, c.totalContractAmount - c.paidAmount), lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'employees' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="text-start p-2.5 font-medium">{t('employeeName')}</th>
                  <th className="text-start p-2.5 font-medium">{t('designation')}</th>
                  <th className="text-end p-2.5 font-medium">{t('monthlySalary')}</th>
                  <th className="text-end p-2.5 font-medium">{t('paidForMonth')}</th>
                  <th className="text-end p-2.5 font-medium">{t('unpaidForMonth')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salaryRows.map((row) => (
                  <tr key={row.name}>
                    <td className="p-2.5 font-medium text-slate-900">{row.name}</td>
                    <td className="p-2.5 text-slate-600">{row.designation}</td>
                    <td className="p-2.5 text-end font-mono tabular-nums">{formatPKR(row.monthlySalary, lang)}</td>
                    <td className="p-2.5 text-end font-mono tabular-nums text-emerald-700">{formatPKR(row.paid, lang)}</td>
                    <td className="p-2.5 text-end font-mono tabular-nums font-semibold text-amber-700">{formatPKR(row.pending, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'balances' && (
          <div className="space-y-6 text-xs">
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">{t('contractorPayables')}</h4>
              <p className="font-mono text-sm font-bold text-red-700 mb-2">{formatPKR(summaryStats.contractorPending, lang)}</p>
            </div>
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">{t('pendingSalaries')} ({salaryMonth})</h4>
              <p className="font-mono text-sm font-bold text-amber-700 mb-2">{formatPKR(summaryStats.salaryPending, lang)}</p>
            </div>
            <div>
              <h4 className="font-semibold text-slate-900 mb-2">{t('receivablesDue')}</h4>
              <p className="font-mono text-sm font-bold text-emerald-700 mb-2">{formatPKR(summaryStats.receivablesPending, lang)}</p>
            </div>
          </div>
        )}

        {reportType === 'receipts' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="text-start p-2.5 font-medium">{t('receiptNo')}</th>
                  <th className="text-start p-2.5 font-medium">{t('date')}</th>
                  <th className="text-start p-2.5 font-medium">{t('partyName')}</th>
                  <th className="text-start p-2.5 font-medium">{t('purpose')}</th>
                  <th className="text-end p-2.5 font-medium">{t('amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReceipts.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2.5 font-mono">{r.receiptNo}</td>
                    <td className="p-2.5 font-mono whitespace-nowrap">{formatDisplayDate(r.date, lang)}</td>
                    <td className="p-2.5 text-slate-900">{r.partyName}</td>
                    <td className="p-2.5 text-slate-600">{r.purpose}</td>
                    <td className={`p-2.5 text-end font-mono tabular-nums font-medium ${r.direction === 'received' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {r.direction === 'received' ? '+' : '-'} {formatPKR(r.amount, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
