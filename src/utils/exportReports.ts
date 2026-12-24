import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DistributionState, Invoice } from '../types';
import { computeMetrics } from '../engine/transactionEngine';
import { formatDateTime, formatPkr } from './formatters';

function getDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLastAutoTableY(doc: jsPDF, fallbackY: number): number {
  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return docWithTable.lastAutoTable?.finalY ?? fallbackY;
}

function sanitizeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Report';
}

export function exportStateToExcel(state: DistributionState): string {
  const metrics = computeMetrics(state);
  const workbook = XLSX.utils.book_new();
  const stamp = getDateStamp();

  // Sheet 1: Executive Summary
  const summaryRows = [
    { Metric: 'Report Generated', Value: formatDateTime(new Date().toISOString()) },
    { Metric: "Today's Net Revenue (PKR)", Value: metrics.todayRevenue },
    { Metric: 'Gross Sales (PKR)', Value: metrics.grossSales },
    { Metric: 'Returns Deducted (PKR)', Value: metrics.todayReturns },
    { Metric: 'Estimated Net Profit (PKR)', Value: metrics.todayProfit },
    { Metric: 'Cash Payments Recovered (PKR)', Value: metrics.todayPayments },
    { Metric: 'Pending Shop Credit / Khata (PKR)', Value: metrics.pendingCreditPkr },
    { Metric: 'Active Invoices Issued', Value: metrics.activeInvoicesCount },
    { Metric: 'Total Registered Shops', Value: state.shops.length },
    { Metric: 'Total Ledger Entries', Value: state.transactions.length },
    ...state.products.map((p) => ({
      Metric: `Remaining Van Stock - ${p.name} (${p.sku})`,
      Value: `${p.vanStock} / ${p.startingStock} units`,
    })),
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 38 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary');

  // Sheet 2: Shops & Khata
  const shopRows = state.shops.map((s) => ({
    'Shop ID': s.id,
    'Shop Name': s.name,
    Area: s.area,
    Phone: s.phone,
    'Credit Balance (PKR)': s.creditBalancePkr,
    'Voice Aliases': s.aliases.join(', '),
  }));
  const shopsSheet = XLSX.utils.json_to_sheet(
    shopRows.length > 0
      ? shopRows
      : [{ 'Shop ID': '', 'Shop Name': 'No shops recorded', Area: '', Phone: '', 'Credit Balance (PKR)': 0, 'Voice Aliases': '' }]
  );
  shopsSheet['!cols'] = [{ wch: 22 }, { wch: 24 }, { wch: 18 }, { wch: 16 }, { wch: 20 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(workbook, shopsSheet, 'Shops & Khata');

  // Sheet 3: Van Inventory
  const inventoryRows = state.products.map((p) => ({
    Product: p.name,
    SKU: p.sku,
    Category: p.category,
    'Rate (PKR)': p.ratePkr,
    'Cost (PKR)': p.costPkr,
    'Margin / Unit (PKR)': p.ratePkr - p.costPkr,
    'Starting Stock': p.startingStock,
    'Remaining Van Stock': p.vanStock,
    'Sold / Dispatched': Math.max(0, p.startingStock - p.vanStock),
    'Stock Value (PKR)': p.vanStock * p.ratePkr,
    Status: p.vanStock <= p.lowStockThreshold ? 'Low Stock' : 'Optimal',
  }));
  const inventorySheet = XLSX.utils.json_to_sheet(inventoryRows);
  inventorySheet['!cols'] = [
    { wch: 16 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 12 },
    { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 16 }, { wch: 16 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(workbook, inventorySheet, 'Van Inventory');

  // Sheet 4: Transactions Audit Ledger
  const txRows = state.transactions.map((tx) => ({
    'Tx ID': tx.id,
    Type: tx.type === 'ADD_SHOP' ? 'NEW SHOP' : tx.type === 'ADD_PRODUCT' ? 'NEW SKU' : tx.type,
    Status: tx.status,
    Shop: tx.shopName,
    Details:
      tx.type === 'ADD_SHOP' || tx.type === 'ADD_PRODUCT'
        ? tx.notes || 'Registered'
        : tx.items.length > 0
        ? tx.items.map((i) => `${i.quantity}x ${i.productName} @ Rs. ${i.ratePkr}`).join(', ')
        : tx.notes || tx.sourceCommand || '',
    'Total Amount (PKR)': tx.totalAmountPkr,
    'Cash Paid (PKR)': tx.paidAmountPkr,
    'Khata Before (PKR)': tx.creditChange.before,
    'Khata After (PKR)': tx.creditChange.after,
    'Reversed By': tx.reversedByTxId ?? '',
    Timestamp: formatDateTime(tx.timestamp),
  }));
  const txSheet = XLSX.utils.json_to_sheet(
    txRows.length > 0
      ? txRows
      : [{ 'Tx ID': '', Type: 'No transactions yet', Status: '', Shop: '', Details: '', 'Total Amount (PKR)': 0, 'Cash Paid (PKR)': 0, 'Khata Before (PKR)': 0, 'Khata After (PKR)': 0, 'Reversed By': '', Timestamp: '' }]
  );
  txSheet['!cols'] = [
    { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 22 }, { wch: 36 },
    { wch: 16 }, { wch: 15 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(workbook, txSheet, 'Transactions');

  // Sheet 5: Invoices
  const invRows = state.invoices.map((inv) => ({
    'Invoice #': inv.invoiceNumber,
    'Tx Ref': inv.transactionId,
    Shop: inv.shopName,
    Area: inv.shopArea,
    Items: inv.items.map((i) => `${i.quantity}x ${i.productName}`).join(', '),
    'Subtotal (PKR)': inv.subtotalPkr,
    'Cash Paid (PKR)': inv.paidPkr,
    'Balance Due (PKR)': inv.balanceDuePkr,
    'Prev Khata (PKR)': inv.previousShopBalancePkr,
    'New Khata (PKR)': inv.newShopBalancePkr,
    Status: inv.status,
    Issued: formatDateTime(inv.timestamp),
  }));
  const invSheet = XLSX.utils.json_to_sheet(
    invRows.length > 0
      ? invRows
      : [{ 'Invoice #': '', 'Tx Ref': '', Shop: 'No invoices yet', Area: '', Items: '', 'Subtotal (PKR)': 0, 'Cash Paid (PKR)': 0, 'Balance Due (PKR)': 0, 'Prev Khata (PKR)': 0, 'New Khata (PKR)': 0, Status: '', Issued: '' }]
  );
  invSheet['!cols'] = [
    { wch: 12 }, { wch: 10 }, { wch: 22 }, { wch: 16 }, { wch: 28 },
    { wch: 14 }, { wch: 14 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 10 }, { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(workbook, invSheet, 'Invoices');

  const filename = `StockWise_Report_${stamp}.xlsx`;
  XLSX.writeFile(workbook, filename);
  return filename;
}

export function exportStateToPdf(state: DistributionState): string {
  const metrics = computeMetrics(state);
  const stamp = getDateStamp();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;

  // Branded Top Banner
  doc.setFillColor(11, 17, 30);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setFillColor(22, 199, 154);
  doc.rect(0, 81, pageWidth, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('StockWise Distribution Report', marginX, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(180, 194, 214);
  doc.text(
    `Generated: ${formatDateTime(new Date().toISOString())}  ·  PKR Ledger, Van Inventory & Shop Khata`,
    marginX,
    58
  );

  // KPI Strip
  let cursorY = 104;
  const kpiGap = 8;
  const kpiW = (pageWidth - marginX * 2 - kpiGap * 3) / 4;
  const kpis = [
    { label: "Today's Revenue", value: formatPkr(metrics.todayRevenue) },
    { label: 'Est. Net Profit', value: formatPkr(metrics.todayProfit) },
    { label: 'Pending Khata', value: formatPkr(metrics.pendingCreditPkr) },
    { label: 'Active Invoices', value: String(metrics.activeInvoicesCount) },
  ];

  kpis.forEach((k, idx) => {
    const x = marginX + idx * (kpiW + kpiGap);
    doc.setFillColor(244, 247, 250);
    doc.setDrawColor(218, 226, 236);
    doc.roundedRect(x, cursorY, kpiW, 48, 5, 5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(92, 107, 126);
    doc.text(k.label, x + 10, cursorY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(k.value, x + 10, cursorY + 36);
  });

  cursorY += 68;

  // Section 1: Shops & Khata Balances
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`1. Shops & Khata Balances (${state.shops.length})`, marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 8,
    margin: { left: marginX, right: marginX },
    head: [['Shop Name', 'Area', 'Phone', 'Khata Balance']],
    body:
      state.shops.length > 0
        ? state.shops.map((s) => [s.name, s.area, s.phone, formatPkr(s.creditBalancePkr)])
        : [['No shops registered', '-', '-', 'Rs. 0']],
    headStyles: { fillColor: [14, 22, 38], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 3: { halign: 'right', fontStyle: 'bold' } },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 50) + 22;

  // Section 2: Van Inventory Stock
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Van Inventory Stock', marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 8,
    margin: { left: marginX, right: marginX },
    head: [['Product', 'SKU', 'Rate', 'Starting', 'Remaining', 'Stock Value']],
    body: state.products.map((p) => [
      p.name,
      p.sku,
      formatPkr(p.ratePkr),
      `${p.startingStock} u`,
      `${p.vanStock} u`,
      formatPkr(p.vanStock * p.ratePkr),
    ]),
    headStyles: { fillColor: [14, 22, 38], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 50) + 22;

  // Section 3: Invoices
  if (cursorY > 680) {
    doc.addPage();
    cursorY = 48;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`3. Invoices (${state.invoices.length})`, marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 8,
    margin: { left: marginX, right: marginX },
    head: [['Invoice #', 'Shop', 'Items', 'Subtotal', 'Paid', 'Status']],
    body:
      state.invoices.length > 0
        ? state.invoices.map((inv) => [
            inv.invoiceNumber,
            inv.shopName,
            inv.items.map((i) => `${i.quantity}x ${i.productName}`).join(', '),
            formatPkr(inv.subtotalPkr),
            formatPkr(inv.paidPkr),
            inv.status,
          ])
        : [['-', 'No invoices generated yet', '-', 'Rs. 0', 'Rs. 0', '-']],
    headStyles: { fillColor: [14, 22, 38], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'right' },
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 50) + 22;

  // Section 4: Immutable Transaction Ledger
  if (cursorY > 680) {
    doc.addPage();
    cursorY = 48;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`4. Transaction Audit Ledger (${state.transactions.length})`, marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 8,
    margin: { left: marginX, right: marginX },
    head: [['Tx ID', 'Type', 'Shop', 'Details', 'Amount', 'Khata After']],
    body:
      state.transactions.length > 0
        ? state.transactions.map((tx) => [
            tx.id,
            tx.type === 'ADD_SHOP'
              ? 'NEW SHOP'
              : tx.type === 'ADD_PRODUCT'
              ? 'NEW SKU'
              : `${tx.type}${tx.status === 'REVERSED' ? ' (REV)' : ''}`,
            tx.shopName,
            tx.type === 'ADD_SHOP' || tx.type === 'ADD_PRODUCT'
              ? tx.notes || 'Registered'
              : tx.items.length > 0
              ? tx.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')
              : tx.notes || '-',
            formatPkr(tx.totalAmountPkr),
            formatPkr(tx.creditChange.after),
          ])
        : [['-', '-', 'No transactions recorded yet', '-', 'Rs. 0', 'Rs. 0']],
    headStyles: { fillColor: [14, 22, 38], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right' },
    },
  });

  // Footer page numbers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 134, 152);
    doc.text(
      `StockWise Distribution · Page ${i} of ${totalPages}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 18,
      { align: 'center' }
    );
  }

  const filename = `StockWise_Report_${stamp}.pdf`;
  doc.save(filename);
  return filename;
}

export function exportInvoiceToPdf(invoice: Invoice): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a5' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 28;

  // Header
  doc.setFillColor(11, 17, 30);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setFillColor(22, 199, 154);
  doc.rect(0, 65, pageWidth, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('StockWise Distribution', marginX, 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 194, 214);
  doc.text('Van Route Dispatch & Khata Receipt', marginX, 46);

  doc.setTextColor(22, 199, 154);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(invoice.invoiceNumber, pageWidth - marginX, 30, { align: 'right' });
  doc.setTextColor(200, 212, 228);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Ref: ${invoice.transactionId}`, pageWidth - marginX, 46, { align: 'right' });

  // Shop Metadata
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8);
  doc.text('BILLED TO', marginX, 92);
  doc.text('ISSUED ON', pageWidth - marginX, 92, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(invoice.shopName, marginX, 108);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(invoice.shopArea || 'Main Route', marginX, 121);

  doc.setTextColor(30, 41, 59);
  doc.text(formatDateTime(invoice.timestamp), pageWidth - marginX, 108, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.text(`Status: ${invoice.status}`, pageWidth - marginX, 121, { align: 'right' });

  // Items Table
  autoTable(doc, {
    startY: 138,
    margin: { left: marginX, right: marginX },
    head: [['Product', 'Qty', 'Rate', 'Total']],
    body: invoice.items.map((i) => [
      `${i.productName} (${i.sku})`,
      String(i.quantity),
      formatPkr(i.ratePkr),
      formatPkr(i.lineTotalPkr),
    ]),
    headStyles: { fillColor: [14, 22, 38], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Totals Summary
  let y = getLastAutoTableY(doc, 220) + 22;
  const rows: Array<[string, string, boolean?]> = [
    ['Invoice Subtotal', formatPkr(invoice.subtotalPkr)],
    ['Cash Paid on Delivery', formatPkr(invoice.paidPkr)],
    ['Added to Khata', formatPkr(invoice.balanceDuePkr)],
    ['Previous Shop Balance', formatPkr(invoice.previousShopBalancePkr)],
    ['Updated Shop Khata Balance', formatPkr(invoice.newShopBalancePkr), true],
  ];

  for (const [label, value, highlight] of rows) {
    if (highlight) {
      doc.setFillColor(232, 250, 245);
      doc.rect(marginX, y - 12, pageWidth - marginX * 2, 22, 'F');
      doc.setTextColor(12, 118, 92);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
    } else {
      doc.setTextColor(51, 65, 85);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
    }
    doc.text(label, marginX + (highlight ? 6 : 0), y + 2);
    doc.text(value, pageWidth - marginX - (highlight ? 6 : 0), y + 2, { align: 'right' });
    y += highlight ? 26 : 16;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(120, 134, 152);
  doc.text(
    'Thank you for your business! · StockWise',
    pageWidth / 2,
    doc.internal.pageSize.getHeight() - 18,
    { align: 'center' }
  );

  const filename = `${invoice.invoiceNumber}_${sanitizeFilePart(invoice.shopName)}.pdf`;
  doc.save(filename);
  return filename;
}
