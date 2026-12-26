import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { formatDisplayDate, formatPKR, translateCategory } from '../lib/i18n';
import { exportCsvFile } from '../lib/pdf';
import {
  DATE_REGEX,
  EXPENSE_CATEGORIES,
  FIELD_LIMITS,
  INCOME_CATEGORIES,
  sanitizeString,
  todayIsoDate,
  type PaymentMethod,
  type TransactionRecord,
  type TransactionType,
} from '../types/finance';
import { ConfirmDialog } from './ConfirmDialog';

interface LedgerViewProps {
  transactions: TransactionRecord[];
  initialModalType?: TransactionType | null;
  onClearInitialModal?: () => void;
  onRefresh: () => Promise<void>;
}

export function LedgerView({
  transactions,
  initialModalType,
  onClearInitialModal,
  onRefresh,
}: LedgerViewProps) {
  const { user, isAdmin, isFinanceManager } = useAuth();
  const { t, lang } = useLanguage();

  const [filterType, setFilterType] = useState<'all' | TransactionType>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TransactionRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TransactionRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form fields
  const [type, setType] = useState<TransactionType>('income');
  const [category, setCategory] = useState<string>(INCOME_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIsoDate());
  const [description, setDescription] = useState('');
  const [partyName, setPartyName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  const openCreate = (txType: TransactionType) => {
    setEditing(null);
    setType(txType);
    setCategory(txType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]);
    setAmount('');
    setDate(todayIsoDate());
    setDescription('');
    setPartyName('');
    setPaymentMethod('cash');
    setReferenceNo('');
    setNotes('');
    setErrorMsg(null);
    setModalOpen(true);
  };

  useEffect(() => {
    if (initialModalType) {
      openCreate(initialModalType);
      onClearInitialModal?.();
    }
  }, [initialModalType, onClearInitialModal]);

  const openEdit = (tr: TransactionRecord) => {
    setEditing(tr);
    setType(tr.type);
    setCategory(tr.category);
    setAmount(String(tr.amount));
    setDate(tr.date);
    setDescription(tr.description);
    setPartyName(tr.partyName || '');
    setPaymentMethod(tr.paymentMethod);
    setReferenceNo(tr.referenceNo || '');
    setNotes(tr.notes || '');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleTypeChange = (next: TransactionType) => {
    setType(next);
    const list: readonly string[] = next === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!list.includes(category)) {
      setCategory(list[0]);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tr) => {
      if (filterType !== 'all' && tr.type !== filterType) return false;
      if (fromDate && tr.date < fromDate) return false;
      if (toDate && tr.date > toDate) return false;
      if (q) {
        const hay = `${tr.description} ${tr.category} ${tr.partyName || ''} ${tr.referenceNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, filterType, fromDate, toDate, search]);

  const totals = useMemo(() => {
    const inc = filtered.filter((x) => x.type === 'income').reduce((s, x) => s + x.amount, 0);
    const exp = filtered.filter((x) => x.type === 'expense').reduce((s, x) => s + x.amount, 0);
    return { inc, exp, net: inc - exp };
  }, [filtered]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > FIELD_LIMITS.MAX_AMOUNT) {
      setErrorMsg('Please enter a valid positive amount.');
      return;
    }
    if (!DATE_REGEX.test(date)) {
      setErrorMsg('Please select a valid date.');
      return;
    }
    const cleanDesc = sanitizeString(description, FIELD_LIMITS.DESCRIPTION);
    if (!cleanDesc) {
      setErrorMsg('Description is required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type,
        category: sanitizeString(category, FIELD_LIMITS.CATEGORY),
        amount: parsedAmount,
        date,
        description: cleanDesc,
        partyName: sanitizeString(partyName, FIELD_LIMITS.PARTY),
        paymentMethod,
        referenceNo: sanitizeString(referenceNo, FIELD_LIMITS.REF_NO),
        linkedType: editing?.linkedType || 'none',
        ...(editing?.linkedId ? { linkedId: editing.linkedId } : {}),
        ...(editing?.salaryMonth ? { salaryMonth: editing.salaryMonth } : {}),
        ...(editing?.receiptId ? { receiptId: editing.receiptId } : {}),
        notes: sanitizeString(notes, FIELD_LIMITS.NOTES),
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        try {
          await updateDoc(doc(db, 'transactions', editing.id), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `transactions/${editing.id}`);
        }
      } else {
        try {
          await addDoc(collection(db, 'transactions'), {
            ...payload,
            linkedType: 'none',
            createdAt: serverTimestamp(),
            createdBy: user.uid,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'transactions');
        }
      }

      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      try {
        await deleteDoc(doc(db, 'transactions', deleteTarget.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `transactions/${deleteTarget.id}`);
      }
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    exportCsvFile(
      `ismail-town-ledger-${todayIsoDate()}.csv`,
      ['Date', 'Type', 'Category', 'Description', 'Party', 'Payment Method', 'Reference', 'Amount (PKR)', 'Notes'],
      filtered.map((tr) => [
        tr.date,
        tr.type,
        tr.category,
        tr.description,
        tr.partyName || '',
        tr.paymentMethod,
        tr.referenceNo || '',
        tr.amount,
        tr.notes || '',
      ])
    );
  };

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{t('ledgerTitle')}</h2>
          <p className="text-xs text-slate-500 mt-1">{t('ledgerSubtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t('exportCsv')}
          </button>
          <button
            onClick={() => openCreate('income')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('recordIncome')}
          </button>
          <button
            onClick={() => openCreate('expense')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('recordExpense')}
          </button>
        </div>
      </div>

      {/* Filters & Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start shrink-0">
            {(['all', 'income', 'expense'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilterType(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterType === tab ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t(tab)}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('search')}
              className="w-full ps-9 pe-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132] focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label={t('fromDate')}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132]"
            />
            <span className="text-xs text-slate-400">—</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label={t('toDate')}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132]"
            />
            {(fromDate || toDate || search || filterType !== 'all') && (
              <button
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                  setSearch('');
                  setFilterType('all');
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 px-2 py-1"
              >
                {t('clearFilters')}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-3 border-t border-slate-100 text-xs">
          <div>
            <span className="text-slate-500">{t('income')}: </span>
            <span className="font-mono tabular-nums font-semibold text-emerald-700">
              {formatPKR(totals.inc, lang)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">{t('expense')}: </span>
            <span className="font-mono tabular-nums font-semibold text-red-700">
              {formatPKR(totals.exp, lang)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">{t('filteredNet')}: </span>
            <span className={`font-mono tabular-nums font-semibold ${totals.net >= 0 ? 'text-slate-900' : 'text-red-700'}`}>
              {formatPKR(totals.net, lang)}
            </span>
          </div>
          <span className="text-slate-400 ms-auto">
            {filtered.length} {t('entriesCount')}
          </span>
        </div>
      </div>

      {errorMsg && !modalOpen && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {errorMsg}
        </div>
      )}

      {/* Table (Desktop) / Cards (Mobile) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 mb-4">{t('emptyLedgerDesc')}</p>
            <button
              onClick={() => openCreate('income')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128]"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('addTransaction')}
            </button>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="text-start font-medium px-4 py-3">{t('date')}</th>
                    <th className="text-start font-medium px-4 py-3">{t('description')}</th>
                    <th className="text-start font-medium px-4 py-3">{t('category')}</th>
                    <th className="text-start font-medium px-4 py-3">{t('partyName')}</th>
                    <th className="text-start font-medium px-4 py-3">{t('paymentMethod')}</th>
                    <th className="text-end font-medium px-4 py-3">{t('amount')}</th>
                    {(isFinanceManager || isAdmin) && (
                      <th className="text-end font-medium px-4 py-3">{t('actions')}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((tr) => (
                    <tr key={tr.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap font-mono tabular-nums">
                        {formatDisplayDate(tr.date, lang)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{tr.description}</p>
                        {tr.referenceNo && (
                          <p className="text-[11px] text-slate-400 font-mono">Ref: {tr.referenceNo}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {translateCategory(tr.category, lang)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{tr.partyName || '—'}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{t(tr.paymentMethod)}</td>
                      <td
                        className={`px-4 py-3 text-end font-mono tabular-nums font-medium whitespace-nowrap ${
                          tr.type === 'income' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {tr.type === 'income' ? '+' : '-'} {formatPKR(tr.amount, lang)}
                      </td>
                      {(isFinanceManager || isAdmin) && (
                        <td className="px-4 py-3 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {isFinanceManager && (
                              <button
                                onClick={() => openEdit(tr)}
                                aria-label={t('edit')}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                onClick={() => setDeleteTarget(tr)}
                                aria-label={t('delete')}
                                className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((tr) => (
                <div key={tr.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{tr.description}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatDisplayDate(tr.date, lang)} · {translateCategory(tr.category, lang)}
                      </p>
                    </div>
                    <p
                      className={`text-sm font-mono tabular-nums font-semibold shrink-0 ${
                        tr.type === 'income' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {tr.type === 'income' ? '+' : '-'} {formatPKR(tr.amount, lang)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {t(tr.paymentMethod)}
                      {tr.partyName ? ` · ${tr.partyName}` : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      {isFinanceManager && (
                        <button onClick={() => openEdit(tr)} className="text-slate-600 hover:text-slate-900 font-medium">
                          {t('edit')}
                        </button>
                      )}
                      {isAdmin && (
                        <button onClick={() => setDeleteTarget(tr)} className="text-red-700 font-medium">
                          {t('delete')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? t('editTransaction') : t('addTransaction')}
              </h3>
              <button onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              {errorMsg && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleTypeChange('income')}
                  className={`py-2 text-xs font-medium rounded-md transition-colors ${
                    type === 'income' ? 'bg-white text-emerald-800' : 'text-slate-600'
                  }`}
                >
                  {t('income')}
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('expense')}
                  className={`py-2 text-xs font-medium rounded-md transition-colors ${
                    type === 'expense' ? 'bg-white text-red-800' : 'text-slate-600'
                  }`}
                >
                  {t('expense')}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('category')}</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132] bg-white"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {translateCategory(cat, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('date')}</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('amount')}</label>
                  <input
                    type="number"
                    required
                    min="1"
                    max={FIELD_LIMITS.MAX_AMOUNT}
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="50000"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('paymentMethod')}</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132] bg-white"
                  >
                    <option value="cash">{t('cash')}</option>
                    <option value="bank">{t('bank')}</option>
                    <option value="cheque">{t('cheque')}</option>
                    <option value="online">{t('online')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('description')}</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.DESCRIPTION}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('partyName')}</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.PARTY}
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('referenceNo')}</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.REF_NO}
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('notes')}</label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.NOTES}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] disabled:opacity-60"
                >
                  {saving ? t('saving') : t('save')}
                </button>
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
