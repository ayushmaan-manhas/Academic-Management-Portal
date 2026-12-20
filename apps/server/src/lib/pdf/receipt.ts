import { formatInrExact, rupeesInWords } from '../money.js';
import {
  CONTENT_WIDTH,
  PAGE,
  PDF_COLOR,
  drawHeader,
  hairline,
  heightOf,
  label,
  renderPdf,
  write,
  type Doc,
  type FooterInput,
} from './document.js';

// Everything a receipt shows, already in words: dates are formatted by the caller.
export interface ReceiptData {
  receiptNo: string;
  // "8 December 2026"
  issuedOn: string;
  academy: FooterInput['academy'];
  student: {
    name: string;
    admissionNo: string | null;
    // "CBSE, class 8"
    classLine: string;
    branchName: string;
  };
  // "Monthly fee for December 2026"
  feeLabel: string;
  // In paise.
  amount: number;
  mode: 'upi' | 'cash';
  transactionId: string | null;
  paidOn: string;
  note: string;
  verifiedBy: string | null;
  // "Tuesday 8 December 2026 at 4:30 pm"
  verifiedAt: string;
}

const LEFT = PAGE.margin;

// A green "PAID" pill with a tick, right-aligned at (rightX, y).
function paidPill(doc: Doc, rightX: number, y: number): void {
  const width = 74;
  const height = 24;
  const x = rightX - width;
  doc.roundedRect(x, y, width, height, height / 2).fill(PDF_COLOR.leafSoft);
  // The tick, drawn as two strokes.
  doc
    .moveTo(x + 15, y + 12.5)
    .lineTo(x + 19.5, y + 17)
    .lineTo(x + 27, y + 8)
    .lineWidth(1.8)
    .lineCap('round')
    .lineJoin('round')
    .strokeColor(PDF_COLOR.leafInk)
    .stroke();
  write(doc, 'PAID', x + 34, y + 7, {
    weight: 'bold',
    size: 9.5,
    color: PDF_COLOR.leafInk,
    tracking: 1,
  });
}

function drawReceipt(doc: Doc, data: ReceiptData): void {
  let y = drawHeader(doc, {
    title: 'Receipt',
    facts: [
      ['No.', data.receiptNo],
      ['Date', data.issuedOn],
    ],
  });

  // ---------- Who paid ----------
  y = label(doc, 'Received from', LEFT, y);
  y = write(doc, data.student.name, LEFT, y + 5, {
    weight: 'semibold',
    size: 17,
    width: CONTENT_WIDTH,
  });
  const about = [
    data.student.admissionNo ? `Admission no. ${data.student.admissionNo}` : null,
    data.student.classLine,
    data.student.branchName,
  ]
    .filter((part): part is string => Boolean(part))
    .join('   |   ');
  y = write(doc, about, LEFT, y + 3, { size: 9.5, color: PDF_COLOR.muted, width: CONTENT_WIDTH });

  // ---------- The amount ----------
  y += 22;
  const words = rupeesInWords(data.amount);
  const wordsWidth = CONTENT_WIDTH - 48;
  const panelHeight = 78 + heightOf(doc, words, { size: 10, width: wordsWidth });
  doc.roundedRect(LEFT, y, CONTENT_WIDTH, panelHeight, 14).fill(PDF_COLOR.wash);
  // A violet bar down the left edge of the panel.
  doc.roundedRect(LEFT, y, 5, panelHeight, 2.5).fill(PDF_COLOR.violet);
  label(doc, 'Amount received', LEFT + 24, y + 18);
  paidPill(doc, LEFT + CONTENT_WIDTH - 20, y + 16);
  write(doc, formatInrExact(data.amount), LEFT + 24, y + 32, {
    weight: 'bold',
    size: 28,
    color: PDF_COLOR.plum,
  });
  write(doc, words, LEFT + 24, y + 68, { size: 10, width: wordsWidth });
  y += panelHeight + 28;

  // ---------- The details ----------
  const rows: Array<[string, string]> = [
    ['Paid for', data.feeLabel],
    ['Paid on', data.paidOn],
    ['Paid by', data.mode === 'cash' ? 'Cash' : 'UPI'],
    ...(data.transactionId
      ? ([['UPI transaction ID', data.transactionId]] as Array<[string, string]>)
      : []),
    ...(data.note ? ([['Note', data.note]] as Array<[string, string]>) : []),
    [data.mode === 'cash' ? 'Received by' : 'Verified by', data.verifiedBy ?? data.academy.name],
    [data.mode === 'cash' ? 'Recorded on' : 'Verified on', data.verifiedAt],
  ];
  const valueX = LEFT + 150;
  const valueWidth = CONTENT_WIDTH - 150;
  hairline(doc, y);
  for (const [name, value] of rows) {
    const height = Math.max(16, heightOf(doc, value, { size: 10.5, width: valueWidth }));
    label(doc, name, LEFT, y + 13);
    write(doc, value, valueX, y + 10, { size: 10.5, width: valueWidth });
    y += height + 20;
    hairline(doc, y);
  }

  write(doc, 'Thank you. Please keep this receipt for your records.', LEFT, y + 22, {
    size: 9.5,
    color: PDF_COLOR.muted,
    width: CONTENT_WIDTH,
  });
}

export function receiptPdf(data: ReceiptData): Promise<Buffer> {
  return renderPdf(
    {
      title: `Receipt ${data.receiptNo}`,
      footer: {
        academy: data.academy,
        note: 'This receipt was made by computer and needs no signature.',
      },
    },
    (doc) => drawReceipt(doc, data),
  );
}
