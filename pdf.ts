import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ContractorRecord,
  EmployeeRecord,
  ReceiptRecord,
  ReceivableRecord,
  SocietySettings,
  TransactionRecord,
} from '../types/finance';

function pkr(n: number): string {
  return `PKR ${new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 }).format(Math.round(n || 0))}`;
}

function addBrandHeader(doc: jsPDF, settings: SocietySettings, title: string, subtitle?: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 81, 50); // #0F5132
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${settings.societyName} Financial Record`, 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const contact = [settings.address, settings.phone, settings.email].filter(Boolean).join('  |  ');
  if (contact) {
    doc.text(contact, 14, 19);
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(title, 14, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const meta = subtitle
    ? `${subtitle}   |   Generated: ${new Date().toLocaleDateString('en-GB')}`
    : `Generated: ${new Date().toLocaleDateString('en-GB')}`;
  doc.text(meta, 14, 44);
}

function addFooter(doc: jsPDF) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Ismail Town Financial Record — Official Report', 14, pageHeight - 8);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }
}

export function downloadSummaryPdf(params: {
  settings: SocietySettings;
  transactions: TransactionRecord[];
  contractors: ContractorRecord[];
  employees: EmployeeRecord[];
  receivables: ReceivableRecord[];
  dateLabel: string;
}) {
  const { settings, transactions, contractors, employees, receivables, dateLabel } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addBrandHeader(doc, settings, 'Complete Financial Summary', dateLabel);

  const totalIncome = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const contractorPending = contractors.reduce((s, c) => s + Math.max(0, c.totalContractAmount - c.paidAmount), 0);
  const receivablesPending = receivables.reduce((s, r) => s + Math.max(0, r.totalAmount - r.paidAmount), 0);
  const monthlyPayroll = employees.filter((e) => e.status === 'active').reduce((s, e) => s + e.monthlySalary, 0);

  autoTable(doc, {
    startY: 50,
    head: [['Metric', 'Amount']],
    body: [
      ['Total Income (Selected Period)', pkr(totalIncome)],
      ['Total Expense (Selected Period)', pkr(totalExpense)],
      ['Net Cash Balance', pkr(totalIncome - totalExpense)],
      ['Contractor Payables Remaining', pkr(contractorPending)],
      ['Society Receivables Pending', pkr(receivablesPending)],
      ['Active Monthly Payroll Commitment', pkr(monthlyPayroll)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 81, 50] },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  const afterSummaryY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Recent Transactions', 14, afterSummaryY + 12);

  autoTable(doc, {
    startY: afterSummaryY + 16,
    head: [['Date', 'Type', 'Category', 'Description', 'Method', 'Amount']],
    body: transactions.slice(0, 60).map((t) => [
      t.date,
      t.type === 'income' ? 'Income' : 'Expense',
      t.category,
      t.description.slice(0, 40),
      t.paymentMethod.toUpperCase(),
      pkr(t.amount),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59] },
    styles: { fontSize: 8.5 },
    columnStyles: { 5: { halign: 'right' } },
  });

  addFooter(doc);
  doc.save(`ismail-town-summary-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function downloadLedgerPdf(settings: SocietySettings, transactions: TransactionRecord[], dateLabel: string) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  addBrandHeader(doc, settings, 'Daily Income & Expense Statement', dateLabel);

  const income = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  autoTable(doc, {
    startY: 50,
    head: [['Date', 'Type', 'Category', 'Description', 'Party', 'Method', 'Ref', 'Amount']],
    body: transactions.map((t) => [
      t.date,
      t.type === 'income' ? 'Income' : 'Expense',
      t.category,
      t.description,
      t.partyName || '—',
      t.paymentMethod.toUpperCase(),
      t.referenceNo || '—',
      t.type === 'income' ? `+ ${pkr(t.amount)}` : `- ${pkr(t.amount)}`,
    ]),
    foot: [['', '', '', '', '', '', 'Net Balance', pkr(income - expense)]],
    theme: 'striped',
    headStyles: { fillColor: [15, 81, 50] },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    styles: { fontSize: 8.5 },
    columnStyles: { 7: { halign: 'right' } },
  });

  addFooter(doc);
  doc.save(`ismail-town-ledger-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function downloadContractorsPdf(settings: SocietySettings, contractors: ContractorRecord[]) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  addBrandHeader(doc, settings, 'Contractor Accounts & Balances');

  const totalContract = contractors.reduce((s, c) => s + c.totalContractAmount, 0);
  const totalPaid = contractors.reduce((s, c) => s + c.paidAmount, 0);

  autoTable(doc, {
    startY: 50,
    head: [['Contractor', 'Trade', 'Contract Title', 'Status', 'Total Contract', 'Paid Amount', 'Remaining']],
    body: contractors.map((c) => [
      c.name + (c.company ? ` (${c.company})` : ''),
      c.trade,
      c.contractTitle,
      c.status.toUpperCase(),
      pkr(c.totalContractAmount),
      pkr(c.paidAmount),
      pkr(Math.max(0, c.totalContractAmount - c.paidAmount)),
    ]),
    foot: [['Totals', '', '', '', pkr(totalContract), pkr(totalPaid), pkr(Math.max(0, totalContract - totalPaid))]],
    theme: 'striped',
    headStyles: { fillColor: [15, 81, 50] },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    styles: { fontSize: 8.5 },
    columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
  });

  addFooter(doc);
  doc.save(`ismail-town-contractors-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function downloadEmployeesPdf(settings: SocietySettings, employees: EmployeeRecord[], salaryMonth: string, paidMap: Record<string, number>) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  addBrandHeader(doc, settings, 'Employee Directory & Payroll Report', `Salary Month: ${salaryMonth}`);

  const totalSalary = employees.filter((e) => e.status === 'active').reduce((s, e) => s + e.monthlySalary, 0);
  const totalPaid = employees.reduce((s, e) => s + (paidMap[e.id] || 0), 0);

  autoTable(doc, {
    startY: 50,
    head: [['Name', 'Designation', 'Phone', 'Join Date', 'Status', 'Monthly Salary', 'Paid This Month', 'Pending']],
    body: employees.map((e) => {
      const paid = paidMap[e.id] || 0;
      const pending = e.status === 'active' ? Math.max(0, e.monthlySalary - paid) : 0;
      return [
        e.name,
        e.designation,
        e.phone || '—',
        e.joinDate,
        e.status.toUpperCase(),
        pkr(e.monthlySalary),
        pkr(paid),
        pkr(pending),
      ];
    }),
    foot: [['Totals (Active)', '', '', '', '', pkr(totalSalary), pkr(totalPaid), pkr(Math.max(0, totalSalary - totalPaid))]],
    theme: 'striped',
    headStyles: { fillColor: [15, 81, 50] },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    styles: { fontSize: 8.5 },
    columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
  });

  addFooter(doc);
  doc.save(`ismail-town-employees-${salaryMonth}.pdf`);
}

export function downloadBalancesPdf(
  settings: SocietySettings,
  contractors: ContractorRecord[],
  receivables: ReceivableRecord[],
  salaryRows: { name: string; designation: string; monthlySalary: number; paid: number; pending: number }[],
  salaryMonth: string
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addBrandHeader(doc, settings, 'Outstanding Balances Report', `Month: ${salaryMonth}`);

  autoTable(doc, {
    startY: 50,
    head: [['Contractor Payable', 'Contract', 'Remaining Balance']],
    body: contractors
      .filter((c) => c.totalContractAmount - c.paidAmount > 0)
      .map((c) => [c.name, c.contractTitle, pkr(c.totalContractAmount - c.paidAmount)]),
    theme: 'striped',
    headStyles: { fillColor: [15, 81, 50] },
    styles: { fontSize: 8.5 },
    columnStyles: { 2: { halign: 'right' } },
  });

  let nextY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Pending Employee Salaries', 14, nextY + 10);

  autoTable(doc, {
    startY: nextY + 14,
    head: [['Employee', 'Designation', 'Monthly Salary', 'Pending']],
    body: salaryRows
      .filter((s) => s.pending > 0)
      .map((s) => [s.name, s.designation, pkr(s.monthlySalary), pkr(s.pending)]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59] },
    styles: { fontSize: 8.5 },
    columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } },
  });

  nextY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Society Receivables Pending', 14, nextY + 10);

  autoTable(doc, {
    startY: nextY + 14,
    head: [['Payer', 'Plot / Unit', 'Title', 'Due Date', 'Remaining']],
    body: receivables
      .filter((r) => r.totalAmount - r.paidAmount > 0)
      .map((r) => [r.payerName, r.plotOrUnit || '—', r.title, r.dueDate, pkr(r.totalAmount - r.paidAmount)]),
    theme: 'striped',
    headStyles: { fillColor: [180, 83, 9] },
    styles: { fontSize: 8.5 },
    columnStyles: { 4: { halign: 'right' } },
  });

  addFooter(doc);
  doc.save(`ismail-town-outstanding-${salaryMonth}.pdf`);
}

export function downloadReceiptsPdf(settings: SocietySettings, receipts: ReceiptRecord[], dateLabel: string) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  addBrandHeader(doc, settings, 'Payments & Receipts Register', dateLabel);

  autoTable(doc, {
    startY: 50,
    head: [['Voucher No', 'Date', 'Type', 'Party', 'Plot / Unit', 'Purpose', 'Method', 'Amount']],
    body: receipts.map((r) => [
      r.receiptNo,
      r.date,
      r.direction === 'received' ? 'Received In' : 'Paid Out',
      r.partyName,
      r.plotOrUnit || '—',
      r.purpose,
      r.paymentMethod.toUpperCase(),
      pkr(r.amount),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 81, 50] },
    styles: { fontSize: 8.5 },
    columnStyles: { 7: { halign: 'right' } },
  });

  addFooter(doc);
  doc.save(`ismail-town-receipts-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function downloadSingleReceiptPdf(settings: SocietySettings, receipt: ReceiptRecord) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 81, 50);
  doc.rect(0, 0, w, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`${settings.societyName}`, 12, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(receipt.direction === 'received' ? 'OFFICIAL PAYMENT RECEIPT' : 'OFFICIAL PAYMENT VOUCHER', 12, 18);
  doc.text(`No: ${receipt.receiptNo}`, w - 12, 11, { align: 'right' });
  doc.text(`Date: ${receipt.date}`, w - 12, 18, { align: 'right' });

  autoTable(doc, {
    startY: 32,
    theme: 'plain',
    styles: { fontSize: 9.5, cellPadding: 3 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 42, textColor: [71, 85, 105] } },
    body: [
      [receipt.direction === 'received' ? 'Received From' : 'Paid To', receipt.partyName],
      ['Party Type', receipt.partyType.toUpperCase()],
      ['Plot / Unit No', receipt.plotOrUnit || '—'],
      ['Purpose', receipt.purpose],
      ['Payment Method', receipt.paymentMethod.toUpperCase()],
      ...(receipt.salaryMonth ? [['Salary Month', receipt.salaryMonth]] : []),
      ...(receipt.notes ? [['Notes', receipt.notes]] : []),
    ],
  });

  const y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 95;
  doc.setFillColor(241, 245, 249);
  doc.rect(12, y + 6, w - 24, 16, 'F');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Total Amount:', 16, y + 16);
  doc.setTextColor(15, 81, 50);
  doc.text(pkr(receipt.amount), w - 16, y + 16, { align: 'right' });

  const sigY = y + 48;
  doc.setDrawColor(148, 163, 184);
  doc.line(12, sigY, 58, sigY);
  doc.line(w - 58, sigY, w - 12, sigY);
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Prepared By / Accountant', 35, sigY + 5, { align: 'center' });
  doc.text(receipt.direction === 'received' ? 'Authorized Signature' : 'Receiver Signature', w - 35, sigY + 5, { align: 'center' });

  doc.save(`${receipt.receiptNo}.pdf`);
}

export function exportCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
