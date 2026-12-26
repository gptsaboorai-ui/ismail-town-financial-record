import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { Download, Eye, Landmark, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { formatDisplayDate, formatPKR } from '../lib/i18n';
import { downloadSingleReceiptPdf } from '../lib/pdf';
import {
  DATE_REGEX,
  FIELD_LIMITS,
  generateReceiptNumber,
  sanitizeString,
  todayIsoDate,
  type PaymentMethod,
  type ReceiptDirection,
  type ReceiptPartyType,
  type ReceiptRecord,
  type SocietySettings,
} from '../types/finance';
import { ConfirmDialog } from './ConfirmDialog';

interface ReceiptsViewProps {
  receipts: ReceiptRecord[];
  settings: SocietySettings;
  openCreateOnMount?: boolean;
  onClearOpenCreate?: () => void;
  onRefresh: () => Promise<void>;
}

export function ReceiptsView({
  receipts,
  settings,
  openCreateOnMount,
  onClearOpenCreate,
  onRefresh,
}: ReceiptsViewProps) {
  const { user, isAdmin } = useAuth();
  const { t, lang } = useLanguage();

  const [dirFilter, setDirFilter] = useState<'all' | ReceiptDirection>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [viewing, setViewing] = useState<ReceiptRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReceiptRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form
  const [direction, setDirection] = useState<ReceiptDirection>('received');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIsoDate());
  const [partyName, setPartyName] = useState('');
  const [partyType, setPartyType] = useState<ReceiptPartyType>('resident');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [purpose, setPurpose] = useState('');
  const [plotOrUnit, setPlotOrUnit] = useState('');
  const [notes, setNotes] = useState('');
  const [alsoLogLedger, setAlsoLogLedger] = useState(true);

  const openCreate = () => {
    setDirection('received');
    setAmount('');
    setDate(todayIsoDate());
    setPartyName('');
    setPartyType('resident');
    setPaymentMethod('cash');
    setPurpose('');
    setPlotOrUnit('');
    setNotes('');
    setAlsoLogLedger(true);
    setErrorMsg(null);
    setModalOpen(true);
  };

  useEffect(() => {
    if (openCreateOnMount) {
      openCreate();
      onClearOpenCreate?.();
    }
  }, [openCreateOnMount, onClearOpenCreate]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return receipts.filter((r) => {
      if (dirFilter !== 'all' && r.direction !== dirFilter) return false;
      if (q) {
        const hay = `${r.receiptNo} ${r.partyName} ${r.purpose} ${r.plotOrUnit || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [receipts, dirFilter, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);

    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > FIELD_LIMITS.MAX_AMOUNT) {
      setErrorMsg('Please enter a valid positive amount.');
      return;
    }
    if (!DATE_REGEX.test(date)) {
      setErrorMsg('Please select a valid date.');
      return;
    }

    setSaving(true);
    try {
      const batch = writeBatch(db);
      const receiptRef = doc(collection(db, 'receipts'));
      const receiptNo = generateReceiptNumber(settings.receiptPrefix, receipts.length);
      let txId = '';

      if (alsoLogLedger) {
        const txRef = doc(collection(db, 'transactions'));
        txId = txRef.id;
        batch.set(txRef, {
          type: direction === 'received' ? 'income' : 'expense',
          category: direction === 'received' ? 'Plot Installment' : 'Other Expense',
          amount: amt,
          date,
          description: sanitizeString(purpose, FIELD_LIMITS.DESCRIPTION),
          partyName: sanitizeString(partyName, FIELD_LIMITS.PARTY),
          paymentMethod,
          referenceNo: receiptNo,
          linkedType: 'none',
          receiptId: receiptRef.id,
          notes: sanitizeString(notes, FIELD_LIMITS.NOTES),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: user.uid,
        });
      }

      batch.set(receiptRef, {
        receiptNo,
        direction,
        amount: amt,
        date,
        partyName: sanitizeString(partyName, FIELD_LIMITS.PARTY),
        partyType,
        paymentMethod,
        purpose: sanitizeString(purpose, FIELD_LIMITS.PURPOSE),
        plotOrUnit: sanitizeString(plotOrUnit, FIELD_LIMITS.PLOT),
        notes: sanitizeString(notes, FIELD_LIMITS.NOTES),
        ...(txId ? { transactionId: txId } : {}),
        createdAt: serverTimestamp(),
        createdBy: user.uid,
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'receipts');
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
    if (!deleteTarget || !isAdmin) return;
    setSaving(true);
    try {
      try {
        await deleteDoc(doc(db, 'receipts', deleteTarget.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `receipts/${deleteTarget.id}`);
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{t('receiptsTitle')}</h2>
          <p className="text-xs text-slate-500 mt-1">{t('receiptsSubtitle')}</p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] self-start whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          {t('newReceipt')}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(['all', 'received', 'paid'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setDirFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                dirFilter === tab ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'all' ? t('all') : tab === 'received' ? t('received') : t('paidOut')}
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

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 mb-4">{t('emptyReceiptsDesc')}</p>
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('newReceipt')}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="text-start font-medium px-4 py-3">{t('receiptNo')}</th>
                  <th className="text-start font-medium px-4 py-3">{t('date')}</th>
                  <th className="text-start font-medium px-4 py-3">{t('partyName')}</th>
                  <th className="text-start font-medium px-4 py-3">{t('purpose')}</th>
                  <th className="text-start font-medium px-4 py-3">{t('paymentMethod')}</th>
                  <th className="text-end font-medium px-4 py-3">{t('amount')}</th>
                  <th className="text-end font-medium px-4 py-3">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {r.receiptNo}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap font-mono tabular-nums">
                      {formatDisplayDate(r.date, lang)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{r.partyName}</p>
                      <p className="text-[11px] text-slate-400">
                        {t(r.partyType)}
                        {r.plotOrUnit ? ` · ${r.plotOrUnit}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.purpose}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{t(r.paymentMethod)}</td>
                    <td
                      className={`px-4 py-3 text-end font-mono tabular-nums font-medium whitespace-nowrap ${
                        r.direction === 'received' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {r.direction === 'received' ? '+' : '-'} {formatPKR(r.amount, lang)}
                    </td>
                    <td className="px-4 py-3 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setViewing(r)}
                          aria-label={t('viewReceipt')}
                          className="p-1.5 text-slate-500 hover:text-[#0F5132] hover:bg-emerald-50 rounded-md"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => downloadSingleReceiptPdf(settings, r)}
                          aria-label={t('downloadPdf')}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => setDeleteTarget(r)}
                            aria-label={t('delete')}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Official Bilingual Printable Receipt Viewer */}
      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 print-surface">
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl overflow-hidden print-surface">
            {/* Modal Controls */}
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50 border-b border-slate-200 no-print">
              <span className="text-xs font-medium text-slate-600 font-mono">{viewing.receiptNo}</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => downloadSingleReceiptPdf(settings, viewing)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('downloadPdf')}
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t('print')}
                </button>
                <button
                  onClick={() => setViewing(null)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Receipt Body */}
            <div className="p-7 space-y-6">
              <div className="flex items-start justify-between gap-4 pb-5 border-b-2 border-[#0F5132]">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#0F5132] text-white flex items-center justify-center shrink-0">
                    <Landmark className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{settings.societyName}</h3>
                    {settings.societyNameUr && (
                      <p className="text-sm text-[#0F5132] font-medium" dir="rtl">
                        {settings.societyNameUr}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {[settings.address, settings.phone].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <p className="text-xs font-semibold text-[#0F5132]">
                    {viewing.direction === 'received' ? t('officialReceipt') : t('officialPaymentVoucher')}
                  </p>
                  <p className="text-xs font-mono text-slate-700 mt-1">{viewing.receiptNo}</p>
                  <p className="text-[11px] font-mono text-slate-500">{formatDisplayDate(viewing.date, lang)}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-[11px] text-slate-500 mb-0.5">
                    {viewing.direction === 'received' ? t('receivedFrom') : t('paidTo')}
                  </p>
                  <p className="font-semibold text-slate-900">{viewing.partyName}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 mb-0.5">{t('partyType')}</p>
                  <p className="text-slate-800">{t(viewing.partyType)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 mb-0.5">{t('purpose')}</p>
                  <p className="text-slate-800">{viewing.purpose}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 mb-0.5">{t('paymentMethod')}</p>
                  <p className="text-slate-800">{t(viewing.paymentMethod)}</p>
                </div>
                {viewing.plotOrUnit && (
                  <div>
                    <p className="text-[11px] text-slate-500 mb-0.5">{t('plotOrUnit')}</p>
                    <p className="text-slate-800 font-mono">{viewing.plotOrUnit}</p>
                  </div>
                )}
                {viewing.salaryMonth && (
                  <div>
                    <p className="text-[11px] text-slate-500 mb-0.5">{t('salaryMonth')}</p>
                    <p className="text-slate-800 font-mono">{viewing.salaryMonth}</p>
                  </div>
                )}
              </div>

              {viewing.notes && (
                <div className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <span className="font-medium text-slate-700">{t('notes')}: </span>
                  {viewing.notes}
                </div>
              )}

              <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-5 py-4">
                <span className="text-sm font-medium text-slate-700">{t('amount')}</span>
                <span className="text-xl font-bold font-mono tabular-nums text-[#0F5132]">
                  {formatPKR(viewing.amount, lang)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-10 pt-10 text-center text-[11px] text-slate-500">
                <div>
                  <div className="border-t border-slate-300 pt-2">{t('preparedBy')}</div>
                </div>
                <div>
                  <div className="border-t border-slate-300 pt-2">
                    {viewing.direction === 'received' ? t('authorizedSig') : t('receiverSig')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Voucher Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 no-print">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-semibold text-slate-900">{t('newReceipt')}</h3>
              <button onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
              {errorMsg && <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{errorMsg}</div>}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDirection('received')}
                  className={`py-2 text-xs font-medium rounded-md ${
                    direction === 'received' ? 'bg-white text-emerald-800' : 'text-slate-600'
                  }`}
                >
                  {t('received')}
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('paid')}
                  className={`py-2 text-xs font-medium rounded-md ${
                    direction === 'paid' ? 'bg-white text-red-800' : 'text-slate-600'
                  }`}
                >
                  {t('paidOut')}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('partyName')}</label>
                  <input required maxLength={FIELD_LIMITS.PARTY} value={partyName} onChange={(e) => setPartyName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('partyType')}</label>
                  <select value={partyType} onChange={(e) => setPartyType(e.target.value as ReceiptPartyType)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="resident">{t('resident')}</option>
                    <option value="contractor">{t('contractor')}</option>
                    <option value="employee">{t('employee')}</option>
                    <option value="vendor">{t('vendor')}</option>
                    <option value="other">{t('other')}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('amount')}</label>
                  <input type="number" required min="1" step="any" max={FIELD_LIMITS.MAX_AMOUNT} value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('date')}</label>
                  <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('paymentMethod')}</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="cash">{t('cash')}</option>
                    <option value="bank">{t('bank')}</option>
                    <option value="cheque">{t('cheque')}</option>
                    <option value="online">{t('online')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('plotOrUnit')}</label>
                  <input maxLength={FIELD_LIMITS.PLOT} value={plotOrUnit} onChange={(e) => setPlotOrUnit(e.target.value)} placeholder="Block A - Plot 14" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('purpose')}</label>
                <input required maxLength={FIELD_LIMITS.PURPOSE} value={purpose} onChange={(e) => setPurpose(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('notes')}</label>
                <textarea rows={2} maxLength={FIELD_LIMITS.NOTES} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={alsoLogLedger} onChange={(e) => setAlsoLogLedger(e.target.checked)} className="rounded border-slate-300 text-[#0F5132]" />
                {lang === 'ur' ? 'روزانہ حساب (لیجر) میں بھی خود بخود درج کریں' : 'Automatically record matching entry in Daily Ledger'}
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg">{t('cancel')}</button>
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
