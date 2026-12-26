import type { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'ur';

export type UserRole = 'admin' | 'accountant' | 'manager' | 'staff';

export type PaymentMethod = 'cash' | 'bank' | 'cheque' | 'online';

export type TransactionType = 'income' | 'expense';

export type LinkedType = 'none' | 'contractor' | 'employee' | 'receivable';

export type EmployeeStatus = 'active' | 'inactive';

export type ContractorStatus = 'active' | 'completed' | 'paused';

export type ReceiptDirection = 'received' | 'paid';

export type ReceiptPartyType = 'resident' | 'contractor' | 'employee' | 'vendor' | 'other';

export type ReceivableCategory = 'installment' | 'maintenance' | 'development' | 'utility' | 'other';

export type ReceivableStatus = 'pending' | 'partial' | 'paid';

export type NavTab =
  | 'dashboard'
  | 'ledger'
  | 'receipts'
  | 'contractors'
  | 'employees'
  | 'balances'
  | 'reports'
  | 'settings';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'absabjalb@gmail.com';

export const FIELD_LIMITS = {
  NAME: 120,
  COMPANY: 140,
  PARTY: 140,
  TITLE: 180,
  DESCRIPTION: 240,
  PURPOSE: 200,
  CATEGORY: 80,
  DESIGNATION: 100,
  DEPARTMENT: 100,
  TRADE: 100,
  EMAIL: 254,
  PHONE: 40,
  CNIC: 30,
  ADDRESS: 300,
  SETTINGS_ADDRESS: 250,
  NOTES: 600,
  REF_NO: 80,
  PLOT: 80,
  RECEIPT_NO: 60,
  RECEIPT_PREFIX: 16,
  SALARY_MONTH: 10,
  MAX_AMOUNT: 10_000_000_000,
} as const;

export const EMAIL_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
export const DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export interface AuthorizedUserRecord {
  id: string; // lowercase email doc id
  email: string;
  name: string;
  role: UserRole;
  employeeId?: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  createdBy: string;
}

export interface EmployeeRecord {
  id: string;
  name: string;
  nameUr?: string;
  email?: string;
  phone?: string;
  cnic?: string;
  designation: string;
  department?: string;
  monthlySalary: number;
  joinDate: string;
  status: EmployeeStatus;
  address?: string;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  createdBy: string;
}

export interface ContractorRecord {
  id: string;
  name: string;
  company?: string;
  trade: string;
  phone?: string;
  cnic?: string;
  contractTitle: string;
  totalContractAmount: number;
  paidAmount: number;
  startDate: string;
  status: ContractorStatus;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  createdBy: string;
}

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  category: string;
  amount: number;
  date: string;
  description: string;
  partyName?: string;
  paymentMethod: PaymentMethod;
  referenceNo?: string;
  linkedType: LinkedType;
  linkedId?: string;
  salaryMonth?: string;
  receiptId?: string;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  createdBy: string;
}

export interface ReceiptRecord {
  id: string;
  receiptNo: string;
  direction: ReceiptDirection;
  amount: number;
  date: string;
  partyName: string;
  partyType: ReceiptPartyType;
  linkedId?: string;
  paymentMethod: PaymentMethod;
  purpose: string;
  plotOrUnit?: string;
  salaryMonth?: string;
  notes?: string;
  transactionId?: string;
  createdAt?: Timestamp;
  createdBy: string;
}

export interface ReceivableRecord {
  id: string;
  title: string;
  payerName: string;
  plotOrUnit?: string;
  phone?: string;
  category: ReceivableCategory;
  totalAmount: number;
  paidAmount: number;
  dueDate: string;
  status: ReceivableStatus;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  createdBy: string;
}

export interface SocietySettings {
  societyName: string;
  societyNameUr?: string;
  address?: string;
  phone?: string;
  email?: string;
  receiptPrefix: string;
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export const DEFAULT_SETTINGS: SocietySettings = {
  societyName: 'Ismail Town',
  societyNameUr: 'اسماعیل ٹاؤن',
  address: 'Main Boulevard, Ismail Town',
  phone: '+92 300 0000000',
  email: 'accounts@ismailtown.pk',
  receiptPrefix: 'ITR',
};

export const INCOME_CATEGORIES = [
  'Plot Installment',
  'Maintenance Fee',
  'Development Charges',
  'Utility Charges',
  'Transfer Fee',
  'Commercial Rent',
  'Other Income',
] as const;

export const EXPENSE_CATEGORIES = [
  'Contractor Payment',
  'Employee Salary',
  'Construction Material',
  'Electricity & Fuel',
  'Security & Sanitation',
  'Office Expense',
  'Repairs & Maintenance',
  'Other Expense',
] as const;

export function sanitizeString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function generateReceiptNumber(prefix: string, existingCount: number): string {
  const year = new Date().getFullYear();
  const cleanPrefix = (prefix || 'ITR').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'ITR';
  const seq = String(existingCount + 1).padStart(4, '0');
  const suffix = String(Math.floor(10 + Math.random() * 89));
  return `${cleanPrefix}-${year}-${seq}-${suffix}`;
}

export function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function currentMonthKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}
