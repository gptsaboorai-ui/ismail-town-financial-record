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
import { Banknote, ChevronDown, ChevronUp, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { formatDisplayDate, formatPKR } from '../lib/i18n';
import {
  DATE_REGEX,
  FIELD_LIMITS,
  generateReceiptNumber,
  sanitizeString,
  todayIsoDate,
  type ContractorRecord,
  type ContractorStatus,
  type PaymentMethod,
  type SocietySettings,
  type TransactionRecord,
} from '../types/finance';
import { ConfirmDialog } from './ConfirmDialog';

interface ContractorsViewProps {
  contractors: ContractorRecord[];
  transactions: TransactionRecord[];
  receiptCount: number;
  settings: SocietySettings;
  onRefresh: () => Promise<void>;
}

export function ContractorsView({
  contractors,
  transactions,
  receiptCount,
  settings,
  onRefresh,
}: ContractorsViewProps) {
  const { user, isAdmin, isFinanceManager } = useAuth();
  const { t, lang } = useLanguage();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ContractorStatus>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ContractorRecord | null>(null);
  const [payTarget, setPayTarget] = useState<ContractorRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContractorRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Contractor form
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [trade, setTrade] = useState('');
  const [phone, setPhone] = useState('');
  const [cnic, setCnic] = useState('');
  const [contractTitle, setContractTitle] = useState('');
  const [totalContractAmount, setTotalContractAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('0');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [status, setStatus] = useState<ContractorStatus>('active');
  const [notes, setNotes] = useState('');

  // Payment form
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payNotes, setPayNotes] = useState('');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCompany('');
    setTrade('');
    setPhone('');
    setCnic('');
    setContractTitle('');
    setTotalContractAmount('');
    setPaidAmount('0');
    setStartDate(todayIsoDate());
    setStatus('active');
    setNotes('');
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openEdit = (c: ContractorRecord) => {
    setEditing(c);
    setName(c.name);
    setCompany(c.company || '');
    setTrade(c.trade);
    setPhone(c.phone || '');
    setCnic(c.cnic || '');
    setContractTitle(c.contractTitle);
    setTotalContractAmount(String(c.totalContractAmount));
    setPaidAmount(String(c.paidAmount));
    setStartDate(c.startDate);
    setStatus(c.status);
    setNotes(c.notes || '');
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openPay = (c: ContractorRecord) => {
    setPayTarget(c);
    const remaining = Math.max(0, c.totalContractAmount - c.paidAmount);
    setPayAmount(remaining > 0 ? String(remaining) : '');
    setPayDate(todayIsoDate());
    setPayMethod('bank');
    setPayNotes('');
    setErrorMsg(null);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contractors.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.company || ''} ${c.trade} ${c.contractTitle} ${c.phone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractors, statusFilter, search]);

  const summary = useMemo(() => {
    const total = contractors.reduce((s, c) => s + c.totalContractAmount, 0);
    const paid = contractors.reduce((s, c) => s + c.paidAmount, 0);
    return { total, paid, remaining: Math.max(0, total - paid) };
  }, [contractors]);

  const handleSaveContractor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);

    const totalNum = Number(totalContractAmount);
    const paidNum = Number(paidAmount || '0');
    if (!Number.isFinite(totalNum) || totalNum < 0 || totalNum > FIELD_LIMITS.MAX_AMOUNT) {
      setErrorMsg('Enter a valid total contract amount.');
      return;
    }
    if (!Number.isFinite(paidNum) || paidNum < 0 || paidNum > totalNum) {
      setErrorMsg('Paid amount cannot exceed the total contract amount.');
      return;
    }
    if (!DATE_REGEX.test(startDate)) {
      setErrorMsg('Enter a valid start date.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: sanitizeString(name, FIELD_LIMITS.NAME),
        company: sanitizeString(company, FIELD_LIMITS.COMPANY),
        trade: sanitizeString(trade, FIELD_LIMITS.TRADE),
        phone: sanitizeString(phone, FIELD_LIMITS.PHONE),
        cnic: sanitizeString(cnic, FIELD_LIMITS.CNIC),
        contractTitle: sanitizeString(contractTitle, FIELD_LIMITS.TITLE),
        totalContractAmount: totalNum,
        paidAmount: paidNum,
        startDate,
        status,
        notes: sanitizeString(notes, FIELD_LIMITS.NOTES),
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        try {
          await updateDoc(doc(db, 'contractors', editing.id), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `contractors/${editing.id}`);
        }
      } else {
        try {
          await addDoc(collection(db, 'contractors'), {
            ...payload,
            createdAt: serverTimestamp(),
            createdBy: user.uid,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'contractors');
        }
      }

      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // Atomic Contractor Payment: updates contractor paidAmount + creates expense transaction + issues payment voucher
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !payTarget) return;
    setErrorMsg(null);

    const amountNum = Number(payAmount);
    const remaining = Math.max(0, payTarget.totalContractAmount - payTarget.paidAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setErrorMsg('Please enter a valid payment amount.');
      return;
    }
    if (amountNum > remaining) {
      setErrorMsg(`Payment exceeds remaining balance (${formatPKR(remaining, lang)}).`);
      return;
    }

    setSaving(true);
    try {
      const batch = writeBatch(db);
      const txRef = doc(collection(db, 'transactions'));
      const receiptRef = doc(collection(db, 'receipts'));
      const contractorRef = doc(db, 'contractors', payTarget.id);
      const newPaid = payTarget.paidAmount + amountNum;
      const receiptNo = generateReceiptNumber(settings.receiptPrefix, receiptCount);

      batch.update(contractorRef, {
        paidAmount: newPaid,
        updatedAt: serverTimestamp(),
      });

      batch.set(txRef, {
        type: 'expense',
        category: 'Contractor Payment',
        amount: amountNum,
        date: payDate,
        description: sanitizeString(`Payment to ${payTarget.name} — ${payTarget.contractTitle}`, FIELD_LIMITS.DESCRIPTION),
        partyName: sanitizeString(payTarget.name, FIELD_LIMITS.PARTY),
        paymentMethod: payMethod,
        referenceNo: receiptNo,
        linkedType: 'contractor',
        linkedId: payTarget.id,
        receiptId: receiptRef.id,
        notes: sanitizeString(payNotes, FIELD_LIMITS.NOTES),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      batch.set(receiptRef, {
        receiptNo,
        direction: 'paid',
        amount: amountNum,
        date: payDate,
        partyName: sanitizeString(payTarget.name, FIELD_LIMITS.PARTY),
        partyType: 'contractor',
        linkedId: payTarget.id,
        paymentMethod: payMethod,
        purpose: sanitizeString(`Contractor Payment: ${payTarget.contractTitle}`, FIELD_LIMITS.PURPOSE),
        notes: sanitizeString(payNotes, FIELD_LIMITS.NOTES),
        transactionId: txRef.id,
        createdAt: serverTimestamp(),
        createdBy: user.uid,
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `contractors/${payTarget.id}`);
      }

      setPayTarget(null);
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
        await deleteDoc(doc(db, 'contractors', deleteTarget.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `contractors/${deleteTarget.id}`);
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
          <h2 className="text-xl font-semibold text-slate-900">{t('contractorsTitle')}</h2>
          <p className="text-xs text-slate-500 mt-1">{t('contractorsSubtitle')}</p>
        </div>
        {isFinanceManager && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] self-start whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('addContractor')}
          </button>
        )}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">{t('totalContract')}</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            {formatPKR(summary.total, lang)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">{t('paidAmount')}</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-emerald-700">
            {formatPKR(summary.paid, lang)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">{t('remainingBalance')}</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-amber-700">
            {formatPKR(summary.remaining, lang)}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(['all', 'active', 'completed', 'paused'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === st ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(st)}
            </button>
          ))}
        </div>
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search')}
            className="w-full ps-9 pe-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F5132]"
          />
        </div>
      </div>

      {/* Contractor Cards */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-500 mb-4">{t('emptyContractorsDesc')}</p>
          {isFinanceManager && (
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128]"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('addContractor')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((c) => {
            const remaining = Math.max(0, c.totalContractAmount - c.paidAmount);
            const pct = c.totalContractAmount > 0 ? Math.min(100, (c.paidAmount / c.totalContractAmount) * 100) : 0;
            const isExpanded = expandedId === c.id;
            const history = transactions.filter((tr) => tr.linkedType === 'contractor' && tr.linkedId === c.id);

            return (
              <div key={c.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                        <span>{c.trade}</span>
                        <span>·</span>
                        <span
                          className={
                            c.status === 'active'
                              ? 'text-emerald-700 font-medium'
                              : c.status === 'completed'
                              ? 'text-slate-700 font-medium'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {t(c.status)}
                        </span>
                        {c.phone && (
                          <>
                            <span>·</span>
                            <span className="font-mono">{c.phone}</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {c.name}
                        {c.company ? <span className="font-normal text-slate-500"> — {c.company}</span> : null}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">{c.contractTitle}</p>
                    </div>

                    <div className="grid grid-cols-3 gap-4 sm:gap-6 shrink-0">
                      <div>
                        <p className="text-[11px] text-slate-500">{t('totalContract')}</p>
                        <p className="text-sm font-mono tabular-nums font-medium text-slate-900">
                          {formatPKR(c.totalContractAmount, lang)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">{t('paidAmount')}</p>
                        <p className="text-sm font-mono tabular-nums font-medium text-emerald-700">
                          {formatPKR(c.paidAmount, lang)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">{t('remainingBalance')}</p>
                        <p className="text-sm font-mono tabular-nums font-semibold text-amber-700">
                          {formatPKR(remaining, lang)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="mt-4 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F5132] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : c.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      {t('paymentHistory')} ({history.length})
                    </button>

                    <div className="flex items-center gap-2">
                      {remaining > 0 && (
                        <button
                          onClick={() => openPay(c)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128]"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          {t('recordPayment')}
                        </button>
                      )}
                      {isFinanceManager && (
                        <button
                          onClick={() => openEdit(c)}
                          aria-label={t('edit')}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          onClick={() => setDeleteTarget(c)}
                          aria-label={t('delete')}
                          className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-4">
                    {history.length === 0 ? (
                      <p className="text-xs text-slate-500">{t('noPaymentsYet')}</p>
                    ) : (
                      <div className="divide-y divide-slate-200/70">
                        {history.map((h) => (
                          <div key={h.id} className="py-2 flex items-center justify-between gap-4 text-xs">
                            <div>
                              <span className="font-mono text-slate-600">{formatDisplayDate(h.date, lang)}</span>
                              <span className="mx-2 text-slate-300">·</span>
                              <span className="text-slate-700">{t(h.paymentMethod)}</span>
                              {h.referenceNo && (
                                <>
                                  <span className="mx-2 text-slate-300">·</span>
                                  <span className="font-mono text-slate-500">{h.referenceNo}</span>
                                </>
                              )}
                            </div>
                            <span className="font-mono tabular-nums font-medium text-emerald-700">
                              {formatPKR(h.amount, lang)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Contractor Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? t('editContractor') : t('addContractor')}
              </h3>
              <button onClick={() => setFormOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveContractor(e)} className="space-y-4">
              {errorMsg && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{errorMsg}</div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('contractorName')}</label>
                  <input required maxLength={FIELD_LIMITS.NAME} value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('company')}</label>
                  <input maxLength={FIELD_LIMITS.COMPANY} value={company} onChange={(e) => setCompany(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('trade')}</label>
                  <input required maxLength={FIELD_LIMITS.TRADE} value={trade} onChange={(e) => setTrade(e.target.value)} placeholder="Road & Sewerage" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('status')}</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value as ContractorStatus)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="active">{t('active')}</option>
                    <option value="paused">{t('paused')}</option>
                    <option value="completed">{t('completed')}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('contractTitle')}</label>
                <input required maxLength={FIELD_LIMITS.TITLE} value={contractTitle} onChange={(e) => setContractTitle(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('totalContract')}</label>
                  <input type="number" required min="0" max={FIELD_LIMITS.MAX_AMOUNT} value={totalContractAmount} onChange={(e) => setTotalContractAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('paidAmount')}</label>
                  <input type="number" min="0" max={FIELD_LIMITS.MAX_AMOUNT} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('startDate')}</label>
                  <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('phone')}</label>
                  <input maxLength={FIELD_LIMITS.PHONE} value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('cnic')}</label>
                  <input maxLength={FIELD_LIMITS.CNIC} value={cnic} onChange={(e) => setCnic(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('notes')}</label>
                <textarea rows={2} maxLength={FIELD_LIMITS.NOTES} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50">{t('cancel')}</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] disabled:opacity-60">{saving ? t('saving') : t('save')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">{t('recordPayment')}</h3>
              <button onClick={() => setPayTarget(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4">
              {payTarget.name} · {t('remainingBalance')}:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {formatPKR(Math.max(0, payTarget.totalContractAmount - payTarget.paidAmount), lang)}
              </span>
            </p>
            <form onSubmit={(e) => void handleRecordPayment(e)} className="space-y-4">
              {errorMsg && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{errorMsg}</div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('amount')}</label>
                <input type="number" required min="1" step="any" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('date')}</label>
                  <input type="date" required value={payDate} onChange={(e) => setPayDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('paymentMethod')}</label>
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="cash">{t('cash')}</option>
                    <option value="bank">{t('bank')}</option>
                    <option value="cheque">{t('cheque')}</option>
                    <option value="online">{t('online')}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('notes')}</label>
                <textarea rows={2} maxLength={FIELD_LIMITS.NOTES} value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg">{t('cancel')}</button>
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
