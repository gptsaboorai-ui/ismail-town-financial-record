import React, { useEffect, useState } from 'react';
import { collection, doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { Check, Database, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import {
  FIELD_LIMITS,
  sanitizeString,
  todayIsoDate,
  type SocietySettings,
} from '../types/finance';

interface SettingsViewProps {
  settings: SocietySettings;
  isDatabaseEmpty: boolean;
  onRefresh: () => Promise<void>;
}

export function SettingsView({ settings, isDatabaseEmpty, onRefresh }: SettingsViewProps) {
  const { user, isAdmin } = useAuth();
  const { t } = useLanguage();

  const [societyName, setSocietyName] = useState(settings.societyName);
  const [societyNameUr, setSocietyNameUr] = useState(settings.societyNameUr || '');
  const [address, setAddress] = useState(settings.address || '');
  const [phone, setPhone] = useState(settings.phone || '');
  const [email, setEmail] = useState(settings.email || '');
  const [receiptPrefix, setReceiptPrefix] = useState(settings.receiptPrefix);

  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSocietyName(settings.societyName);
    setSocietyNameUr(settings.societyNameUr || '');
    setAddress(settings.address || '');
    setPhone(settings.phone || '');
    setEmail(settings.email || '');
    setReceiptPrefix(settings.receiptPrefix);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setSavedMsg(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        societyName: sanitizeString(societyName, FIELD_LIMITS.NAME) || 'Ismail Town',
        societyNameUr: sanitizeString(societyNameUr, FIELD_LIMITS.NAME),
        address: sanitizeString(address, FIELD_LIMITS.SETTINGS_ADDRESS),
        phone: sanitizeString(phone, 60),
        email: sanitizeString(email, FIELD_LIMITS.EMAIL),
        receiptPrefix: sanitizeString(receiptPrefix, FIELD_LIMITS.RECEIPT_PREFIX).toUpperCase() || 'ITR',
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      };
      try {
        await setDoc(doc(db, 'settings', 'general'), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/general');
      }
      setSavedMsg(t('settingsSaved'));
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // Explicit admin-triggered sample seed (<= 10 docs total, only on empty database)
  const handleSeedStarterData = async () => {
    if (!user || !isAdmin || !isDatabaseEmpty) return;
    setErrorMsg(null);
    setSavedMsg(null);
    setSeeding(true);
    try {
      const today = todayIsoDate();
      const batch = writeBatch(db);

      // 3 employees
      const emp1 = doc(collection(db, 'employees'));
      batch.set(emp1, {
        name: 'Tariq Mahmood',
        nameUr: 'طارق محمود',
        designation: 'Site Supervisor',
        department: 'Engineering',
        phone: '0300-4455120',
        monthlySalary: 65000,
        joinDate: '2025-02-01',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      const emp2 = doc(collection(db, 'employees'));
      batch.set(emp2, {
        name: 'Aslam Pervez',
        nameUr: 'اسلم پرویز',
        designation: 'Chief Accountant',
        department: 'Finance',
        phone: '0321-9988412',
        monthlySalary: 85000,
        joinDate: '2024-08-15',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      const emp3 = doc(collection(db, 'employees'));
      batch.set(emp3, {
        name: 'Sajid Hussain',
        nameUr: 'ساجد حسین',
        designation: 'Security Guard',
        department: 'Security',
        phone: '0333-1122045',
        monthlySalary: 32000,
        joinDate: '2025-06-01',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      // 2 contractors
      const c1 = doc(collection(db, 'contractors'));
      batch.set(c1, {
        name: 'Haji Nadeem',
        company: 'Al-Nadeem Builders',
        trade: 'Road & Sewerage',
        phone: '0301-7788990',
        contractTitle: 'Block B Main Road Carpeting',
        totalContractAmount: 2400000,
        paidAmount: 950000,
        startDate: '2026-09-01',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      const c2 = doc(collection(db, 'contractors'));
      batch.set(c2, {
        name: 'Kamran Electricals',
        company: 'Kamran Corp',
        trade: 'Street Lighting',
        phone: '0345-6677881',
        contractTitle: 'Solar Street Lights Phase 1',
        totalContractAmount: 850000,
        paidAmount: 500000,
        startDate: '2026-10-10',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      // 3 ledger entries
      batch.set(doc(collection(db, 'transactions')), {
        type: 'income',
        category: 'Plot Installment',
        amount: 450000,
        date: today,
        description: 'Block A Plot 14 — Quarterly Installment',
        partyName: 'Muhammad Bilal',
        paymentMethod: 'bank',
        linkedType: 'none',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      batch.set(doc(collection(db, 'transactions')), {
        type: 'income',
        category: 'Maintenance Fee',
        amount: 120000,
        date: today,
        description: 'Monthly Maintenance Collection — Block A',
        partyName: 'Residents Association',
        paymentMethod: 'cash',
        linkedType: 'none',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      batch.set(doc(collection(db, 'transactions')), {
        type: 'expense',
        category: 'Electricity & Fuel',
        amount: 68500,
        date: today,
        description: 'Generator Diesel & Tube Well Electricity',
        partyName: 'MEPCO / PSO',
        paymentMethod: 'cash',
        linkedType: 'none',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      // 2 receivables
      batch.set(doc(collection(db, 'receivables')), {
        title: 'Plot Installment #3',
        payerName: 'Imran Qureshi',
        plotOrUnit: 'Block C - Plot 08',
        phone: '0302-5544331',
        category: 'installment',
        totalAmount: 300000,
        paidAmount: 100000,
        dueDate: today,
        status: 'partial',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      batch.set(doc(collection(db, 'receivables')), {
        title: 'Annual Development Charges',
        payerName: 'Faisal Shah',
        plotOrUnit: 'Block B - Plot 21',
        phone: '0311-2233449',
        category: 'development',
        totalAmount: 175000,
        paidAmount: 0,
        dueDate: today,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'batch-starter-seed');
      }

      setSavedMsg(t('starterLoaded'));
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <Shield className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <p className="text-sm text-slate-600">{t('adminOnlyBanner')}</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">{t('settingsTitle')}</h2>
        <p className="text-xs text-slate-500 mt-1">{t('settingsSubtitle')}</p>
      </div>

      <form onSubmit={(e) => void handleSave(e)} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        {savedMsg && (
          <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {savedMsg}
          </div>
        )}
        {errorMsg && (
          <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t('societyName')}</label>
            <input required maxLength={FIELD_LIMITS.NAME} value={societyName} onChange={(e) => setSocietyName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t('societyNameUr')}</label>
            <input dir="rtl" maxLength={FIELD_LIMITS.NAME} value={societyNameUr} onChange={(e) => setSocietyNameUr(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">{t('address')}</label>
          <input maxLength={FIELD_LIMITS.SETTINGS_ADDRESS} value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t('phone')}</label>
            <input maxLength={60} value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t('emailAddress')}</label>
            <input type="email" maxLength={FIELD_LIMITS.EMAIL} value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t('receiptPrefix')}</label>
            <input required maxLength={FIELD_LIMITS.RECEIPT_PREFIX} value={receiptPrefix} onChange={(e) => setReceiptPrefix(e.target.value)} className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg" />
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] disabled:opacity-60"
          >
            {saving ? t('saving') : t('saveSettings')}
          </button>
        </div>
      </form>

      {isDatabaseEmpty && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{t('starterDataTitle')}</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md">{t('starterDataDesc')}</p>
          </div>
          <button
            onClick={() => void handleSeedStarterData()}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" />
            {seeding ? t('saving') : t('loadStarterData')}
          </button>
        </div>
      )}
    </div>
  );
}
