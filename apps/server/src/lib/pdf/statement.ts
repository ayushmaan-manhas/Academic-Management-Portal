import { formatInrExact } from '../money.js';
import {
  CONTENT_BOTTOM,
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

export type StatementTone = 'paid' | 'open' | 'late' | 'off';

export interface StatementRow {
  // "10 Dec 2026"
  dueDate: string;
  // "Monthly fee for December 2026"
  feeLabel: string;
  // "Paid", "To pay", "Overdue", "Being checked", "Cancelled"
  status: string;
  tone: StatementTone;
  // How it was paid: "8 Dec 2026, UPI" and the receipt number. Empty if it was not.
  paidLine: string;
  receiptNo: string;
  // In paise.
  amount: number;
}

// Everything a statement shows, already in words: dates are formatted by the caller.
export interface StatementData {
  // "8 December 2026"
  generatedOn: string;
  // "1 April 2026" and "31 March 2027"
  from: string;
  to: string;
  academy: FooterInput['academy'];
  student: {
    name: string;
    admissionNo: string | null;
    classLine: string;
    branchName: string;
  };
  rows: StatementRow[];
  // In paise. Cancelled fees are in none of them.
  totals: { billed: number; paid: number; outstanding: number };
}

const LEFT = PAGE.margin;

// The table's columns: where each starts, and how wide it is.
const COLUMN = {
  dueDate: { x: LEFT + 10, width: 68 },
  fee: { x: LEFT + 84, width: 158 },
  status: { x: LEFT + 250, width: 74 },
  paid: { x: LEFT + 330, width: 92 },
  amount: { x: LEFT + 422, width: CONTENT_WIDTH - 432 },
};

const TONE: Record<StatementTone, { fill: string; ink: string }> = {
  paid: { fill: PDF_COLOR.leafSoft, ink: PDF_COLOR.leafInk },
  open: { fill: PDF_COLOR.wash, ink: PDF_COLOR.plum },
  late: { fill: PDF_COLOR.roseSoft, ink: PDF_COLOR.roseInk },
  off: { fill: PDF_COLOR.line, ink: PDF_COLOR.muted },
};

function tableHead(doc: Doc, y: number): number {
  doc.roundedRect(LEFT, y, CONTENT_WIDTH, 24, 6).fill(PDF_COLOR.wash);
  label(doc, 'Due date', COLUMN.dueDate.x, y + 9);
  label(doc, 'Fee', COLUMN.fee.x, y + 9);
  label(doc, 'Status', COLUMN.status.x, y + 9);
  label(doc, 'Payment', COLUMN.paid.x, y + 9);
  label(doc, 'Amount', COLUMN.amount.x, y + 9, { width: COLUMN.amount.width, align: 'right' });
  return y + 24;
}

// One of the three boxes under the student's name: a label and a sum.
function totalBox(
  doc: Doc,
  x: number,
  y: number,
  width: number,
  name: string,
  amount: number,
  strong: boolean,
): void {
  doc.roundedRect(x, y, width, 58, 10).fill(strong ? PDF_COLOR.plum : PDF_COLOR.wash);
  label(doc, name, x + 14, y + 13, { color: strong ? PDF_COLOR.lavender : PDF_COLOR.muted });
  write(doc, formatInrExact(amount), x + 14, y + 28, {
    weight: 'bold',
    size: 15,
    color: strong ? PDF_COLOR.white : PDF_COLOR.plum,
  });
}

function drawStatement(doc: Doc, data: StatementData): void {
  const header = {
    title: 'Fee statement',
    facts: [
      ['From', data.from],
      ['To', data.to],
    ] as Array<[string, string]>,
  };
  let y = drawHeader(doc, header);

  // ---------- Whose statement ----------
  y = label(doc, 'Statement for', LEFT, y);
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

  // ---------- The three sums ----------
  y += 18;
  const gap = 12;
  const boxWidth = (CONTENT_WIDTH - gap * 2) / 3;
  totalBox(doc, LEFT, y, boxWidth, 'Fees asked for', data.totals.billed, false);
  totalBox(doc, LEFT + boxWidth + gap, y, boxWidth, 'Paid', data.totals.paid, false);
  totalBox(
    doc,
    LEFT + (boxWidth + gap) * 2,
    y,
    boxWidth,
    'Still to pay',
    data.totals.outstanding,
    true,
  );
  y += 58 + 24;

  // ---------- The table ----------
  y = tableHead(doc, y);
  if (data.rows.length === 0) {
    write(doc, 'No fees fall between these dates.', LEFT, y + 22, {
      size: 10.5,
      color: PDF_COLOR.muted,
      width: CONTENT_WIDTH,
      align: 'center',
    });
    y += 56;
  }
  for (const row of data.rows) {
    const feeHeight = heightOf(doc, row.feeLabel, { size: 9.5, width: COLUMN.fee.width });
    const rowHeight = Math.max(row.receiptNo ? 34 : 28, feeHeight + 16);
    // A row that will not fit starts a new page, with the header and the column names again.
    if (y + rowHeight > CONTENT_BOTTOM) {
      doc.addPage();
      y = tableHead(doc, drawHeader(doc, header));
    }
    const struck = row.tone === 'off';
    const ink = struck ? PDF_COLOR.muted : PDF_COLOR.ink;
    write(doc, row.dueDate, COLUMN.dueDate.x, y + 9, { size: 9.5, color: ink });
    write(doc, row.feeLabel, COLUMN.fee.x, y + 9, {
      size: 9.5,
      color: ink,
      width: COLUMN.fee.width,
    });
    const tone = TONE[row.tone];
    const pillWidth = doc.font('semibold-main').fontSize(8).widthOfString(row.status) + 14;
    doc.roundedRect(COLUMN.status.x, y + 6.5, pillWidth, 15, 7.5).fill(tone.fill);
    write(doc, row.status, COLUMN.status.x + 7, y + 10, {
      weight: 'semibold',
      size: 8,
      color: tone.ink,
    });
    if (row.paidLine) {
      write(doc, row.paidLine, COLUMN.paid.x, y + 9, { size: 8.5, color: ink });
    }
    if (row.receiptNo) {
      write(doc, row.receiptNo, COLUMN.paid.x, y + 20, { size: 8, color: PDF_COLOR.muted });
    }
    write(doc, formatInrExact(row.amount), COLUMN.amount.x, y + 9, {
      weight: 'semibold',
      size: 9.5,
      color: ink,
      width: COLUMN.amount.width,
      align: 'right',
    });
    y += rowHeight;
    hairline(doc, y);
  }
}

export function statementPdf(data: StatementData): Promise<Buffer> {
  return renderPdf(
    {
      title: `Fee statement: ${data.student.name}`,
      footer: {
        academy: data.academy,
        note: `Made on ${data.generatedOn}. Cancelled fees are listed but not counted.`,
      },
    },
    (doc) => drawStatement(doc, data),
  );
}
