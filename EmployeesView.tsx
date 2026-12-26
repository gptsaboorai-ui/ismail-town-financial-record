import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Banknote, Pencil, Plus, Shield, Trash2, UserPlus, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { formatMonthLabel, formatPKR } from '../lib/i18n';
import {
  currentMonthKey,
  DATE_REGEX,
  EMAIL_REGEX,
  FIELD_LIMITS,
  generateReceiptNumber,
  sanitizeString,
  todayIsoDate,
  type AuthorizedUserRecord,
  type EmployeeRecord,
  type EmployeeStatus,
  type PaymentMethod,
  type SocietySettings,
  type TransactionRecord,
  type UserRole,
} from '../types/finance';
import { ConfirmDialog } from './ConfirmDialog';

interface EmployeesViewProps {
  employees: EmployeeRecord[];
  authorizedUsers: AuthorizedUserRecord[];
  transactions: TransactionRecord[];
  receiptCount: number;
  settings: SocietySettings;
  onRefresh: () => Promise<void>;
}

export function EmployeesView({
  employees,
  authorizedUsers,
  transactions,
  receiptCount,
  settings,
  onRefresh,
}: EmployeesViewProps) {
  const { user, isAdmin, isFinanceManager } = useAuth();
  const { t, lang } = useLanguage();

  const [subTab, setSubTab] = useState<'directory' | 'access'>('directory');
  const [salaryMonth, setSalaryMonth] = useState(currentMonthKey());

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeRecord | null>(null);
  const [deleteEmpTarget, setDeleteEmpTarget] = useState<EmployeeRecord | null>(null);

  const [payEmpTarget, setPayEmpTarget] = useState<EmployeeRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payNotes, setPayNotes] = useState('');

  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [accessEmail, setAccessEmail] = useState('');
  const [accessName, setAccessName] = useState('');
  const [accessRole, setAccessRole] = useState<UserRole>('staff');
  const [accessEmpId, setAccessEmpId] = useState('');
  const [deleteAccessTarget, setDeleteAccessTarget] = useState<AuthorizedUserRecord | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Employee form
  const [name, setName] = useState('');
  const [nameUr, setNameUr] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [cnic, setCnic] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('');
  const [monthlySalary, setMonthlySalary] = useState('');
  const [joinDate, setJoinDate] = useState(todayIsoDate());
  const [status, setStatus] = useState<EmployeeStatus>('active');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  const paidByEmployee = useMemo(() => {
    const map: Record<string, number> = {};
    transactions
      .filter((tr) => tr.linkedType === 'employee' && tr.salaryMonth === salaryMonth && tr.linkedId)
      .forEach((tr) => {
        const id = tr.linkedId!;
        map[id] = (map[id] || 0) + tr.amount;
      });
    return map;
  }, [transactions, salaryMonth]);

  const payrollSummary = useMemo(() => {
    const active = employees.filter((e) => e.status === 'active');
    const commitment = active.reduce((s, e) => s + e.monthlySalary, 0);
    const paid = active.reduce((s, e) => s + (paidByEmployee[e.id] || 0), 0);
    return { commitment, paid, pending: Math.max(0, commitment - paid) };
  }, [employees, paidByEmployee]);

  const openCreateEmp = () => {
    setEditingEmp(null);
    setName('');
    setNameUr('');
    setEmail('');
    setPhone('');
    setCnic('');
    setDesignation('');
    setDepartment('');
    setMonthlySalary('');
    setJoinDate(todayIsoDate());
    setStatus('active');
    setAddress('');
    setNotes('');
    setErrorMsg(null);
    setEmpModalOpen(true);
  };

  const openEditEmp = (emp: EmployeeRecord) => {
    setEditingEmp(emp);
    setName(emp.name);
    setNameUr(emp.nameUr || '');
    setEmail(emp.email || '');
    setPhone(emp.phone || '');
    setCnic(emp.cnic || '');
    setDesignation(emp.designation);
    setDepartment(emp.department || '');
    setMonthlySalary(String(emp.monthlySalary));
    setJoinDate(emp.joinDate);
    setStatus(emp.status);
    setAddress(emp.address || '');
    setNotes(emp.notes || '');
    setErrorMsg(null);
    setEmpModalOpen(true);
  };

  const openPaySalary = (emp: EmployeeRecord) => {
    const alreadyPaid = paidByEmployee[emp.id] || 0;
    const rem = Math.max(0, emp.monthlySalary - alreadyPaid);
    setPayEmpTarget(emp);
    setPayAmount(rem > 0 ? String(rem) : String(emp.monthlySalary));
    setPayDate(todayIsoDate());
    setPayMethod('cash');
    setPayNotes('');
    setErrorMsg(null);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setErrorMsg(null);

    const sal = Number(monthlySalary);
    if (!Number.isFinite(sal) || sal < 0 || sal > FIELD_LIMITS.MAX_AMOUNT) {
      setErrorMsg('Please enter a valid monthly salary.');
      return;
    }
    if (!DATE_REGEX.test(joinDate)) {
      setErrorMsg('Please enter a valid join date.');
      return;
    }
    const cleanEmail = sanitizeString(email, FIELD_LIMITS.EMAIL).toLowerCase();
    if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: sanitizeString(name, FIELD_LIMITS.NAME),
        nameUr: sanitizeString(nameUr, FIELD_LIMITS.NAME),
        email: cleanEmail,
        phone: sanitizeString(phone, FIELD_LIMITS.PHONE),
        cnic: sanitizeString(cnic, FIELD_LIMITS.CNIC),
        designation: sanitizeString(designation, FIELD_LIMITS.DESIGNATION),
        department: sanitizeString(department, FIELD_LIMITS.DEPARTMENT),
        monthlySalary: sal,
        joinDate,
        status,
        address: sanitizeString(address, FIELD_LIMITS.ADDRESS),
        notes: sanitizeString(notes, FIELD_LIMITS.NOTES),
        updatedAt: serverTimestamp(),
      };

      if (editingEmp) {
        try {
          await updateDoc(doc(db, 'employees', editingEmp.id), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `employees/${editingEmp.id}`);
        }
      } else {
        try {
          await addDoc(collection(db, 'employees'), {
            ...payload,
            createdAt: serverTimestamp(),
            createdBy: user.uid,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'employees');
        }
      }

      setEmpModalOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePaySalary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !payEmpTarget) return;
    setErrorMsg(null);

    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg('Enter a valid salary amount.');
      return;
    }

    setSaving(true);
    try {
      const batch = writeBatch(db);
      const txRef = doc(collection(db, 'transactions'));
      const receiptRef = doc(collection(db, 'receipts'));
      const receiptNo = generateReceiptNumber(settings.receiptPrefix, receiptCount);

      batch.set(txRef, {
        type: 'expense',
        category: 'Employee Salary',
        amount: amt,
        date: payDate,
        description: sanitizeString(`Salary (${salaryMonth}) — ${payEmpTarget.name}`, FIELD_LIMITS.DESCRIPTION),
        partyName: sanitizeString(payEmpTarget.name, FIELD_LIMITS.PARTY),
        paymentMethod: payMethod,
        referenceNo: receiptNo,
        linkedType: 'employee',
        linkedId: payEmpTarget.id,
        salaryMonth,
        receiptId: receiptRef.id,
        notes: sanitizeString(payNotes, FIELD_LIMITS.NOTES),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      batch.set(receiptRef, {
        receiptNo,
        direction: 'paid',
        amount: amt,
        date: payDate,
        partyName: sanitizeString(payEmpTarget.name, FIELD_LIMITS.PARTY),
        partyType: 'employee',
        linkedId: payEmpTarget.id,
        paymentMethod: payMethod,
        purpose: sanitizeString(`Monthly Salary — ${formatMonthLabel(salaryMonth, 'en')}`, FIELD_LIMITS.PURPOSE),
        salaryMonth,
        notes: sanitizeString(payNotes, FIELD_LIMITS.NOTES),
        transactionId: txRef.id,
        createdAt: serverTimestamp(),
        createdBy: user.uid,
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'transactions');
      }

      setPayEmpTarget(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRegisterAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setErrorMsg(null);

    const normalizedEmail = sanitizeString(accessEmail, FIELD_LIMITS.EMAIL).toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setErrorMsg('Please enter a valid Google email address.');
      return;
    }

    setSaving(true);
    try {
      const targetDoc = doc(db, 'authorizedUsers', normalizedEmail);
      try {
        await setDoc(targetDoc, {
          email: normalizedEmail,
          name: sanitizeString(accessName, FIELD_LIMITS.NAME),
          role: accessRole,
          employeeId: sanitizeString(accessEmpId, 128),
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: user.uid,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `authorizedUsers/${normalizedEmail}`);
      }

      setAccessModalOpen(false);
      setAccessEmail('');
      setAccessName('');
      setAccessRole('staff');
      setAccessEmpId('');
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleAuthorizedActive = async (rec: AuthorizedUserRecord) => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      try {
        await updateDoc(doc(db, 'authorizedUsers', rec.id), {
          active: !rec.active,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `authorizedUsers/${rec.id}`);
      }
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEmp = async () => {
    if (!deleteEmpTarget || !isAdmin) return;
    setSaving(true);
    try {
      try {
        await deleteDoc(doc(db, 'employees', deleteEmpTarget.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `employees/${deleteEmpTarget.id}`);
      }
      setDeleteEmpTarget(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccess = async () => {
    if (!deleteAccessTarget || !isAdmin) return;
    setSaving(true);
    try {
      try {
        await deleteDoc(doc(db, 'authorizedUsers', deleteAccessTarget.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `authorizedUsers/${deleteAccessTarget.id}`);
      }
      setDeleteAccessTarget(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!isFinanceManager) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <Shield className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <p className="text-sm text-slate-600">{t('adminOnlyBanner')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{t('employeesTitle')}</h2>
          <p className="text-xs text-slate-500 mt-1">{t('employeesSubtitle')}</p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {subTab === 'directory' ? (
              <button
                onClick={openCreateEmp}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('addEmployee')}
              </button>
            ) : (
              <button
                onClick={() => {
                  setErrorMsg(null);
                  setAccessModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {t('registerAccess')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            onClick={() => setSubTab('directory')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'directory' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('tabDirectory')}
          </button>
          {isAdmin && (
            <button
              onClick={() => setSubTab('access')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'access' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('tabAccess')}
            </button>
          )}
        </div>

        {subTab === 'directory' && (
          <div className="flex items-center gap-2 text-xs">
            <label className="text-slate-500">{t('salaryMonth')}:</label>
            <input
              type="month"
              value={salaryMonth}
              onChange={(e) => setSalaryMonth(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
        )}
      </div>

      {subTab === 'directory' ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500 mb-1">{t('monthlySalary')} ({t('active')})</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                {formatPKR(payrollSummary.commitment, lang)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500 mb-1">{t('paidForMonth')} · {formatMonthLabel(salaryMonth, lang)}</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-emerald-700">
                {formatPKR(payrollSummary.paid, lang)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500 mb-1">{t('unpaidForMonth')} · {formatMonthLabel(salaryMonth, lang)}</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-amber-700">
                {formatPKR(payrollSummary.pending, lang)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {employees.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm text-slate-500 mb-4">{t('emptyEmployeesDesc')}</p>
                {isAdmin && (
                  <button
                    onClick={openCreateEmp}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('addEmployee')}
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="text-start font-medium px-4 py-3">{t('employeeName')}</th>
                      <th className="text-start font-medium px-4 py-3">{t('designation')}</th>
                      <th className="text-start font-medium px-4 py-3">{t('phone')}</th>
                      <th className="text-end font-medium px-4 py-3">{t('monthlySalary')}</th>
                      <th className="text-start font-medium px-4 py-3">{formatMonthLabel(salaryMonth, lang)}</th>
                      <th className="text-end font-medium px-4 py-3">{t('actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {employees.map((emp) => {
                      const paid = paidByEmployee[emp.id] || 0;
                      const pending = emp.status === 'active' ? Math.max(0, emp.monthlySalary - paid) : 0;
                      return (
                        <tr key={emp.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">
                              {lang === 'ur' && emp.nameUr ? emp.nameUr : emp.name}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {emp.status === 'active' ? t('active') : t('inactive')}
                              {emp.email ? ` · ${emp.email}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{emp.designation}</td>
                          <td className="px-4 py-3 text-slate-600 font-mono">{emp.phone || '—'}</td>
                          <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-900">
                            {formatPKR(emp.monthlySalary, lang)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {emp.status !== 'active' ? (
                              <span className="text-slate-400">{t('inactive')}</span>
                            ) : pending === 0 ? (
                              <span className="text-emerald-700 font-medium">{t('paidForMonth')}</span>
                            ) : (
                              <span className="text-amber-700 font-medium font-mono tabular-nums">
                                {t('unpaidForMonth')}: {formatPKR(pending, lang)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-end whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {emp.status === 'active' && (
                                <button
                                  onClick={() => openPaySalary(emp)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0F5132] bg-emerald-50 hover:bg-emerald-100 rounded-md"
                                >
                                  <Banknote className="w-3.5 h-3.5" />
                                  {t('paySalary')}
                                </button>
                              )}
                              {isAdmin && (
                                <>
                                  <button
                                    onClick={() => openEditEmp(emp)}
                                    aria-label={t('edit')}
                                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => setDeleteEmpTarget(emp)}
                                    aria-label={t('delete')}
                                    className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Admin-only Login Registration */
        <div className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600">
            {t('adminOnlyBanner')}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {authorizedUsers.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm text-slate-500 mb-4">{t('emptyAccessDesc')}</p>
                <button
                  onClick={() => setAccessModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-lg"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {t('registerAccess')}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="text-start font-medium px-4 py-3">{t('employeeName')}</th>
                      <th className="text-start font-medium px-4 py-3">{t('emailAddress')}</th>
                      <th className="text-start font-medium px-4 py-3">{t('accessRole')}</th>
                      <th className="text-start font-medium px-4 py-3">{t('accessStatus')}</th>
                      <th className="text-end font-medium px-4 py-3">{t('actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {authorizedUsers.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-medium text-slate-900">{rec.name}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{rec.email}</td>
                        <td className="px-4 py-3 text-slate-700 capitalize">{rec.role}</td>
                        <td className="px-4 py-3">
                          <span className={rec.active ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                            {rec.active ? t('active') : t('inactive')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              onClick={() => void toggleAuthorizedActive(rec)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              {rec.active ? t('revokeAccess') : t('enableAccess')}
                            </button>
                            <button
                              onClick={() => setDeleteAccessTarget(rec)}
                              aria-label={t('delete')}
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Employee Modal */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-semibold text-slate-900">
                {editingEmp ? t('editEmployee') : t('addEmployee')}
              </h3>
              <button onClick={() => setEmpModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEmployee(e)} className="space-y-4">
              {errorMsg && <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{errorMsg}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('employeeName')}</label>
                  <input required maxLength={FIELD_LIMITS.NAME} value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('employeeNameUr')}</label>
                  <input dir="rtl" maxLength={FIELD_LIMITS.NAME} value={nameUr} onChange={(e) => setNameUr(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('designation')}</label>
                  <input required maxLength={FIELD_LIMITS.DESIGNATION} value={designation} onChange={(e) => setDesignation(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('department')}</label>
                  <input maxLength={FIELD_LIMITS.DEPARTMENT} value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('monthlySalary')}</label>
                  <input type="number" required min="0" max={FIELD_LIMITS.MAX_AMOUNT} value={monthlySalary} onChange={(e) => setMonthlySalary(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('joinDate')}</label>
                  <input type="date" required value={joinDate} onChange={(e) => setJoinDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('status')}</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value as EmployeeStatus)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="active">{t('active')}</option>
                    <option value="inactive">{t('inactive')}</option>
                  </select>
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
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('emailAddress')}</label>
                <input type="email" maxLength={FIELD_LIMITS.EMAIL} value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('address')}</label>
                <input maxLength={FIELD_LIMITS.ADDRESS} value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEmpModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg">{t('cancel')}</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] disabled:opacity-60">{saving ? t('saving') : t('save')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pay Salary Modal */}
      {payEmpTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">{t('paySalary')}</h3>
              <button onClick={() => setPayEmpTarget(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4">
              {payEmpTarget.name} · {formatMonthLabel(salaryMonth, lang)}
            </p>
            <form onSubmit={(e) => void handlePaySalary(e)} className="space-y-4">
              {errorMsg && <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{errorMsg}</div>}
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
                <button type="button" onClick={() => setPayEmpTarget(null)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg">{t('cancel')}</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] disabled:opacity-60">{saving ? t('saving') : t('save')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin-only Register Employee Login Modal */}
      {accessModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">{t('registerAccess')}</h3>
              <button onClick={() => setAccessModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleRegisterAccess(e)} className="space-y-4">
              {errorMsg && <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{errorMsg}</div>}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('employeeName')}</label>
                <input required maxLength={FIELD_LIMITS.NAME} value={accessName} onChange={(e) => setAccessName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('emailAddress')}</label>
                <input type="email" required maxLength={FIELD_LIMITS.EMAIL} value={accessEmail} onChange={(e) => setAccessEmail(e.target.value)} placeholder="employee@gmail.com" className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('accessRole')}</label>
                <select value={accessRole} onChange={(e) => setAccessRole(e.target.value as UserRole)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                  <option value="staff">{t('staffRole')}</option>
                  <option value="accountant">{t('accountantRole')}</option>
                  <option value="manager">{t('managerRole')}</option>
                </select>
              </div>
              {employees.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Link Employee Profile (Optional)</label>
                  <select value={accessEmpId} onChange={(e) => setAccessEmpId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                    <option value="">—</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.designation})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAccessModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg">{t('cancel')}</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-lg hover:bg-[#0C4128] disabled:opacity-60">{saving ? t('saving') : t('save')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteEmpTarget)}
        loading={saving}
        onConfirm={() => void handleDeleteEmp()}
        onCancel={() => setDeleteEmpTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteAccessTarget)}
        loading={saving}
        onConfirm={() => void handleDeleteAccess()}
        onCancel={() => setDeleteAccessTarget(null)}
      />
    </div>
  );
}
