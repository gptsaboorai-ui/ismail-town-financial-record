import { useCallback, useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { AppShell } from './components/AppShell';
import { BalancesView } from './components/BalancesView';
import { ContractorsView } from './components/ContractorsView';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LedgerView } from './components/LedgerView';
import { LoginScreen } from './components/LoginScreen';
import { ReceiptsView } from './components/ReceiptsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LanguageProvider, useLanguage } from './contexts/LanguageContext';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from './lib/firebase';
import {
  DEFAULT_SETTINGS,
  type AuthorizedUserRecord,
  type ContractorRecord,
  type EmployeeRecord,
  type NavTab,
  type ReceiptRecord,
  type ReceivableRecord,
  type SocietySettings,
  type TransactionRecord,
  type TransactionType,
} from './types/finance';

function Workspace() {
  const { user, accessState, isAdmin, isFinanceManager } = useAuth();
  const { t } = useLanguage();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [contractors, setContractors] = useState<ContractorRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [authorizedUsers, setAuthorizedUsers] = useState<AuthorizedUserRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [receivables, setReceivables] = useState<ReceivableRecord[]>([]);
  const [settings, setSettings] = useState<SocietySettings>(DEFAULT_SETTINGS);

  const [quickTxModal, setQuickTxModal] = useState<TransactionType | null>(null);
  const [quickReceiptModal, setQuickReceiptModal] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    if (!user || accessState !== 'ready') return;
    setLoadError(null);

    try {
      const txPromise = getDocs(
        query(collection(db, 'transactions'), orderBy('date', 'desc'), limit(300))
      ).catch((err) => handleFirestoreError(err, OperationType.LIST, 'transactions'));

      const contractorsPromise = getDocs(
        query(collection(db, 'contractors'), limit(150))
      ).catch((err) => handleFirestoreError(err, OperationType.LIST, 'contractors'));

      const receiptsPromise = getDocs(
        query(collection(db, 'receipts'), orderBy('date', 'desc'), limit(250))
      ).catch((err) => handleFirestoreError(err, OperationType.LIST, 'receipts'));

      const receivablesPromise = getDocs(
        query(collection(db, 'receivables'), limit(200))
      ).catch((err) => handleFirestoreError(err, OperationType.LIST, 'receivables'));

      const settingsPromise = getDoc(doc(db, 'settings', 'general')).catch(() => null);

      const empPromise = isFinanceManager
        ? getDocs(query(collection(db, 'employees'), limit(150))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, 'employees')
          )
        : Promise.resolve(null);

      const authUsersPromise = isAdmin
        ? getDocs(query(collection(db, 'authorizedUsers'), limit(100))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, 'authorizedUsers')
          )
        : Promise.resolve(null);

      const [txSnap, cSnap, rSnap, recSnap, setSnap, eSnap, aSnap] = await Promise.all([
        txPromise,
        contractorsPromise,
        receiptsPromise,
        receivablesPromise,
        settingsPromise,
        empPromise,
        authUsersPromise,
      ]);

      setTransactions(
        txSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TransactionRecord, 'id'>) }))
      );
      setContractors(
        cSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContractorRecord, 'id'>) }))
      );
      setReceipts(
        rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReceiptRecord, 'id'>) }))
      );
      setReceivables(
        recSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReceivableRecord, 'id'>) }))
      );
      if (setSnap && setSnap.exists()) {
        setSettings({ ...DEFAULT_SETTINGS, ...(setSnap.data() as Partial<SocietySettings>) });
      }
      if (eSnap) {
        setEmployees(
          eSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmployeeRecord, 'id'>) }))
        );
      } else {
        setEmployees([]);
      }
      if (aSnap) {
        setAuthorizedUsers(
          aSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuthorizedUserRecord, 'id'>) }))
        );
      } else {
        setAuthorizedUsers([]);
      }
    } catch (err) {
      setLoadError(parseFirestoreErrorMessage(err));
    } finally {
      setLoadingData(false);
    }
  }, [user, accessState, isAdmin, isFinanceManager]);

  useEffect(() => {
    if (accessState === 'ready' && user) {
      setLoadingData(true);
      void loadWorkspaceData();
    }
  }, [accessState, user, loadWorkspaceData]);

  if (accessState === 'loading') {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">{t('loading')}</p>
      </div>
    );
  }

  if (accessState !== 'ready') {
    return <LoginScreen />;
  }

  const isDatabaseEmpty =
    transactions.length === 0 &&
    contractors.length === 0 &&
    employees.length === 0 &&
    receivables.length === 0;

  return (
    <AppShell activeTab={activeTab} onTabChange={setActiveTab}>
      {loadError && (
        <div className="mb-4 p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg no-print">
          {loadError}
        </div>
      )}

      {activeTab === 'dashboard' && (
        <DashboardView
          transactions={transactions}
          contractors={contractors}
          employees={employees}
          receivables={receivables}
          loading={loadingData}
          onNavigate={setActiveTab}
          onQuickAddTransaction={(type) => {
            setQuickTxModal(type);
            setActiveTab('ledger');
          }}
          onQuickIssueReceipt={() => {
            setQuickReceiptModal(true);
            setActiveTab('receipts');
          }}
        />
      )}

      {activeTab === 'ledger' && (
        <LedgerView
          transactions={transactions}
          initialModalType={quickTxModal}
          onClearInitialModal={() => setQuickTxModal(null)}
          onRefresh={loadWorkspaceData}
        />
      )}

      {activeTab === 'receipts' && (
        <ReceiptsView
          receipts={receipts}
          settings={settings}
          openCreateOnMount={quickReceiptModal}
          onClearOpenCreate={() => setQuickReceiptModal(false)}
          onRefresh={loadWorkspaceData}
        />
      )}

      {activeTab === 'contractors' && (
        <ContractorsView
          contractors={contractors}
          transactions={transactions}
          receiptCount={receipts.length}
          settings={settings}
          onRefresh={loadWorkspaceData}
        />
      )}

      {activeTab === 'employees' && (
        <EmployeesView
          employees={employees}
          authorizedUsers={authorizedUsers}
          transactions={transactions}
          receiptCount={receipts.length}
          settings={settings}
          onRefresh={loadWorkspaceData}
        />
      )}

      {activeTab === 'balances' && (
        <BalancesView
          contractors={contractors}
          employees={employees}
          receivables={receivables}
          transactions={transactions}
          receiptCount={receipts.length}
          settings={settings}
          onRefresh={loadWorkspaceData}
        />
      )}

      {activeTab === 'reports' && (
        <ReportsView
          settings={settings}
          transactions={transactions}
          contractors={contractors}
          employees={employees}
          receipts={receipts}
          receivables={receivables}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsView
          settings={settings}
          isDatabaseEmpty={isDatabaseEmpty}
          onRefresh={loadWorkspaceData}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <AuthProvider>
          <Workspace />
        </AuthProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
