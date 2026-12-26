import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Banknote, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { formatDisplayDate, formatMonthLabel, formatPKR } from '../lib/i18n';
import {
  currentMonthKey,
  DATE_REGEX,
  FIELD_LIMITS,
  generateReceiptNumber,
  sanitizeString,
  todayIsoDate,
  type ContractorRecord,
  type EmployeeRecord,
  type PaymentMethod,
  type ReceivableCategory,
  type ReceivableRecord,
  type SocietySettings,
  type TransactionRecord,
} from '../types/finance';
import { ConfirmDialog } from './ConfirmDialog';

interface BalancesViewProps {
  contractors: ContractorRecord[];
  employees: EmployeeRecord[];
  receivables: ReceivableRecord[];
  transactions: TransactionRecord[];
  receiptCount: number;
  settings: SocietySettings;
  onRefresh: () => Promise<void>;
}

export function BalancesView({
  contractors,
  employees,
  receivables,
  transactions,
  receiptCount,
  settings,
  onRefresh,
}: BalancesViewProps) {
  const { user, isAdmin, isFinanceManager } = useAuth();
  const { t, lang } = useLanguage();

  const [tab, setTab] = useState<'payables' | 'salaries' | 'receivables'>('payables');
  const [salaryMonth, setSalaryMonth] = useState(currentMonthKey());

  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<ReceivableRecord | null>(null);
  const [collectTarget, setCollectTarget] = useState<ReceivableRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReceivableRecord | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Receivable form
  const [title, setTitle] = useState('');
  const [payerName, setPayerName] = useState('');
  const [plotOrUnit, setPlotOrUnit] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<ReceivableCategory>('installment');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('0');
  const [dueDate, setDueDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');

  // Collect form
  const [collectAmount, setCollectAmount] = useState('');
  const [collectDate, setCollectDate] = useState(todayIsoDate());
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>('cash');

  const contractorPayables = useMemo(
    () =>
      contractors
        .map((c) => ({ ...c, remaining: Math.max(0, c.totalContractAmount - c.paidAmount) }))
        .filter((c) => c.remaining > 0),
    [contractors]
  );

  const salaryRows = useMemo(() => {
    const paidMap: Record<string, number> = {};
    transactions
      .filter((tr) => tr.linkedType === 'employee' && tr.salaryMonth === salaryMonth && tr.linkedId)
      .forEach((tr) => {
        paidMap[tr.linkedId!] = (paidMap[tr.linkedId!] || 0) + tr.amount;
      });
    return employees
      .filter((e) => e.status === 'active')
      .map((e) => {
        const paid = paidMap[e.id] || 0;
        return { ...e, paid, pending: Math.max(0, e.monthlySalary - paid) };
      });
  }, [employees, transactions, salaryMonth]);

  const totals = useMemo(() => {
    const payables = contractorPayables.reduce((s, c) => s + c.remaining, 0);
    const salaries = salaryRows.reduce((s, r) => s + r.pending, 0);
    const recs = receivables.reduce((s, r) => s + Math.max(0, r.totalAmount - r.paidAmount), 0);
    return { payables, salaries, recs };
  }, [contractorPayables, salaryRows, receivables]);

  const openCreateRec = () => {
    setEditingRec(null);
    setTitle('');
    setPayerName('');
    setPlotOrUnit('');
    setPhone('');
    setCategory('installment');
    setTotalAmount('');
    setPaidAmount('0');
    setDueDate(todayIsoDate());
    setNotes('');
    setErrorMsg(null);
    setRecModalOpen(true);
  };

  const openEditRec = (r: ReceivableRecord) => {
    setEditingRec(r);
    setTitle(r.title);
    setPayerName(r.payerName);
    setPlotOrUnit(r.plotOrUnit || '');
    setPhone(r.phone || '');
    setCategory(r.category);
    setTotalAmount(String(r.totalAmount));
    setPaidAmount(String(r.paidAmount));
    setDueDate(r.dueDate);
    setNotes(r.notes || '');
    setErrorMsg(null);
    setRecModalOpen(true);
  };

  const openCollect = (r: ReceivableRecord) => {
    const rem = Math.max(0, r.totalAmount - r.paidAmount);
    setCollectTarget(r);
    setCollectAmount(String(rem));
    setCollectDate(todayIsoDate());
    setCollectMethod('cash');
    setErrorMsg(null);
  };

  const handleSaveReceivable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);

    const totalNum = Number(totalAmount);
    const paidNum = Number(paidAmount || '0');
    if (!Number.isFinite(totalNum) || totalNum <= 0 || totalNum > FIELD_LIMITS.MAX_AMOUNT) {
      setErrorMsg('Enter a valid positive total amount.');
      return;
    }
    if (!Number.isFinite(paidNum) || paidNum < 0 || paidNum > totalNum) {
      setErrorMsg('Paid amount cannot exceed total amount.');
      return;
    }
    if (!DATE_REGEX.test(dueDate)) {
      setErrorMsg('Enter a valid due date.');
      return;
    }

    const status = paidNum >= totalNum ? 'paid' : paidNum > 0 ? 'partial' : 'pending';
    setSaving(true);
    try {
      const payload = {
        title: sanitizeString(title, FIELD_LIMITS.TITLE),
        payerName: sanitizeString(payerName, FIELD_LIMITS.PARTY),
        plotOrUnit: sanitizeString(plotOrUnit, FIELD_LIMITS.PLOT),
        phone: sanitizeString(phone, FIELD_LIMITS.PHONE),
        category,
        totalAmount: totalNum,
        paidAmount: paidNum,
        dueDate,
        status,
        notes: sanitizeString(notes, FIELD_LIMITS.NOTES),
        updatedAt: serverTimestamp(),
      };
      if (editingRec) {
        try {
          await updateDoc(doc(db, 'receivables', editingRec.id), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `receivables/${editingRec.id}`);
        }
      } else {
        try {
          await addDoc(collection(db, 'receivables'), {
            ...payload,
            createdAt: serverTimestamp(),
            createdBy: user.uid,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'receivables');
        }
      }
      setRecModalOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !collectTarget) return;
    setErrorMsg(null);

    const amt = Number(collectAmount);
    const rem = Math.max(0, collectTarget.totalAmount - collectTarget.paidAmount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > rem) {
      setErrorMsg(`Enter a valid amount up to ${formatPKR(rem, lang)}.`);
      return;
    }

    const newPaid = collectTarget.paidAmount + amt;
    const nextStatus = newPaid >= collectTarget.totalAmount ? 'paid' : 'partial';

    setSaving(true);
    try {
      const batch = writeBatch(db);
      const txRef = doc(collection(db, 'transactions'));
      const receiptRef = doc(collection(db, 'receipts'));
      const receiptNo = generateReceiptNumber(settings.receiptPrefix, receiptCount);

      batch.update(doc(db, 'receivables', collectTarget.id), {
        paidAmount: newPaid,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const catMap: Record<ReceivableCategory, string> = {
        installment: 'Plot Installment',
        maintenance: 'Maintenance Fee',
        development: 'Development Charges',
        utility: 'Utility Charges',
        other: 'Other Income',
      };

      batch.set(txRef, {
        type: 'income',
        category: catMap[collectTarget.category],
        amount: amt,
        date: collectDate,
        description: sanitizeString(`${collectTarget.title} — ${collectTarget.payerName}`, FIELD_LIMITS.DESCRIPTION),
        partyName: sanitizeString(collectTarget.payerName, FIELD_LIMITS.PARTY),
        paymentMethod: collectMethod,
        referenceNo: receiptNo,
        linkedType: 'receivable',
        linkedId: collectTarget.id,
        receiptId: receiptRef.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      batch.set(receiptRef, {
        receiptNo,
        direction: 'received',
        amount: amt,
        date: collectDate,
        partyName: sanitizeString(collectTarget.payerName, FIELD_LIMITS.PARTY),
        partyType: 'resident',
        linkedId: collectTarget.id,
        paymentMethod: collectMethod,
        purpose: sanitizeString(collectTarget.title, FIELD_LIMITS.PURPOSE),
        plotOrUnit: sanitizeString(collectTarget.plotOrUnit || '', FIELD_LIMITS.PLOT),
        transactionId: txRef.id,
        createdAt: serverTimestamp(),
        createdBy: user.uid,
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `receivables/${collectTarget.id}`);
      }

      setCollectTarget(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !isAdmin) return;
    setSaving(true);
    try {
      try {
        await deleteDoc(doc(db, 'receivables', deleteTarget.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `receivables/${deleteTarget.id}`);
      }
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{t('balancesTitle')}</h2>
          <p className="text-xs text-slate-500 mt-1">{t('balancesSubtitle')}</p>
        </div>
        {isFinanceManager && (
          <button
            onClick={openCreateRec}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] self-start whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('addReceivable')}
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          onClick={() => setTab('payables')}
          className={`text-start bg-white border rounded-xl p-4 transition-colors ${
            tab === 'payables' ? 'border-[#0F5132]' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs text-slate-500 mb-1">{t('contractorPayables')}</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-red-700">
            {formatPKR(totals.payables, lang)}
          </p>
        </button>
        <button
          onClick={() => setTab('salaries')}
          className={`text-start bg-white border rounded-xl p-4 transition-colors ${
            tab === 'salaries' ? 'border-[#0F5132]' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs text-slate-500 mb-1">{t('pendingSalaries')} · {formatMonthLabel(salaryMonth, lang)}</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-amber-700">
            {formatPKR(totals.salaries, lang)}
          </p>
        </button>
        <button
          onClick={() => setTab('receivables')}
          className={`text-start bg-white border rounded-xl p-4 transition-colors ${
            tab === 'receivables' ? 'border-[#0F5132]' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs text-slate-500 mb-1">{t('receivablesDue')}</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-emerald-700">
            {formatPKR(totals.recs, lang)}
          </p>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(['payables', 'salaries', 'receivables'] as const).map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === k ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {k === 'payables' ? t('tabPayables') : k === 'salaries' ? t('tabSalaries') : t('tabReceivables')}
            </button>
          ))}
        </div>

        {tab === 'salaries' && (
          <input
            type="month"
            value={salaryMonth}
            onChange={(e) => setSalaryMonth(e.target.value)}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono text-xs self-start"
          />
        )}
      </div>

      {/* Content Tables */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {tab === 'payables' && (
          contractorPayables.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">{t('noData')}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-start font-medium px-4 py-3">{t('contractorName')}</th>
                    <th className="text-start font-medium px-4 py-3">{t('contractTitle')}</th>
                    <th className="text-end font-medium px-4 py-3">{t('totalContract')}</th>
                    <th className="text-end font-medium px-4 py-3">{t('paidAmount')}</th>
                    <th className="text-end font-medium px-4 py-3">{t('remainingBalance')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {contractorPayables.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                      <td className="px-4 py-3 text-slate-600">{c.contractTitle}</td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-700">{formatPKR(c.totalContractAmount, lang)}</td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums text-emerald-700">{formatPKR(c.paidAmount, lang)}</td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums font-semibold text-red-700">{formatPKR(c.remaining, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'salaries' && (
          salaryRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">{t('noData')}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-start font-medium px-4 py-3">{t('employeeName')}</th>
                    <th className="text-start font-medium px-4 py-3">{t('designation')}</th>
                    <th className="text-end font-medium px-4 py-3">{t('monthlySalary')}</th>
                    <th className="text-end font-medium px-4 py-3">{t('paidForMonth')}</th>
                    <th className="text-end font-medium px-4 py-3">{t('unpaidForMonth')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salaryRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {lang === 'ur' && row.nameUr ? row.nameUr : row.name}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{row.designation}</td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-700">{formatPKR(row.monthlySalary, lang)}</td>
                      <td className="px-4 py-3 text-end font-mono tabular-nums text-emerald-700">{formatPKR(row.paid, lang)}</td>
                      <td className={`px-4 py-3 text-end font-mono tabular-nums font-semibold ${row.pending > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                        {row.pending > 0 ? formatPKR(row.pending, lang) : t('paidForMonth')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'receivables' && (
          receivables.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-500 mb-4">{t('emptyReceivablesDesc')}</p>
              {isFinanceManager && (
                <button
                  onClick={openCreateRec}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t('addReceivable')}
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-start font-medium px-4 py-3">{t('partyName')}</th>
                    <th className="text-start font-medium px-4 py-3">{t('description')}</th>
                    <th className="text-start font-medium px-4 py-3">{t('dueDate')}</th>
                    <th className="text-start font-medium px-4 py-3">{t('status')}</th>
                    <th className="text-end font-medium px-4 py-3">{t('remainingBalance')}</th>
                    <th className="text-end font-medium px-4 py-3">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receivables.map((r) => {
                    const rem = Math.max(0, r.totalAmount - r.paidAmount);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{r.payerName}</p>
                          <p className="text-[11px] text-slate-400">
                            {r.plotOrUnit || '—'}
                            {r.phone ? ` · ${r.phone}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-800">{r.title}</p>
                          <p className="text-[11px] text-slate-400">{t(r.category)}</p>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDisplayDate(r.dueDate, lang)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              r.status === 'paid'
                                ? 'text-emerald-700 font-medium'
                                : r.status === 'partial'
                                ? 'text-amber-700 font-medium'
                                : 'text-red-700 font-medium'
                            }
                          >
                            {t(r.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatPKR(rem, lang)}
                        </td>
                        <td className="px-4 py-3 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {rem > 0 && (
                              <button
                                onClick={() => openCollect(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0F5132] bg-emerald-50 hover:bg-emerald-100 rounded-md"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                {t('collectPayment')}
                              </button>
                            )}
                            {isFinanceManager && (
                              <button onClick={() => openEditRec(r)} className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md">
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <button onClick={() => setDeleteTarget(r)} className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Add/Edit Receivable Modal */}
      {recModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-semibold text-slate-900">
                {editingRec ? t('editReceivable') : t('addReceivable')}
              </h3>
              <button onClick={() => setRecModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveReceivable(e)} className="space-y-4">
              {errorMsg && <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{errorMsg}</div>}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('description')}</label>
                <input required maxLength={FIELD_LIMITS.TITLE} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Plot Installment #4" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('partyName')}</label>
                  <input required maxLength={FIELD_LIMITS.PARTY} value={payerName} onChange={(e) => setPayerName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('plotOrUnit')}</label>
                  <input maxLength={FIELD_LIMITS.PLOT} value={plotOrUnit} onChange={(e) => setPlotOrUnit(e.target.value)} placeholder="Block B - Plot 22" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('category')}</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value as ReceivableCategory)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="installment">{t('installment')}</option>
                    <option value="maintenance">{t('maintenance')}</option>
                    <option value="development">{t('development')}</option>
                    <option value="utility">{t('utility')}</option>
                    <option value="other">{t('other')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('phone')}</label>
                  <input maxLength={FIELD_LIMITS.PHONE} value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('amount')}</label>
                  <input type="number" required min="1" max={FIELD_LIMITS.MAX_AMOUNT} value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('paidAmount')}</label>
                  <input type="number" min="0" max={FIELD_LIMITS.MAX_AMOUNT} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('dueDate')}</label>
                  <input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('notes')}</label>
                <textarea rows={2} maxLength={FIELD_LIMITS.NOTES} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRecModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg">{t('cancel')}</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] disabled:opacity-60">{saving ? t('saving') : t('save')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Collect Payment Modal */}
      {collectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">{t('collectPayment')}</h3>
              <button onClick={() => setCollectTarget(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4">
              {collectTarget.payerName} · {collectTarget.title}
            </p>
            <form onSubmit={(e) => void handleCollect(e)} className="space-y-4">
              {errorMsg && <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{errorMsg}</div>}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('amount')}</label>
                <input type="number" required min="1" step="any" value={collectAmount} onChange={(e) => setCollectAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('date')}</label>
                  <input type="date" required value={collectDate} onChange={(e) => setCollectDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('paymentMethod')}</label>
                  <select value={collectMethod} onChange={(e) => setCollectMethod(e.target.value as PaymentMethod)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="cash">{t('cash')}</option>
                    <option value="bank">{t('bank')}</option>
                    <option value="cheque">{t('cheque')}</option>
                    <option value="online">{t('online')}</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCollectTarget(null)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg">{t('cancel')}</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] disabled:opacity-60">{saving ? t('saving') : t('save')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        loading={saving}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
