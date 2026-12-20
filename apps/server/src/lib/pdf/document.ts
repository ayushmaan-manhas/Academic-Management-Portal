import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';

// The shared look of every PDF the academy hands out: fonts, colours, the header with
// the logo, and the footer. Receipts and statements draw their own middle.
//
// A PDF page is measured in points (72 to an inch). A4 is 595 × 842 points.

export type Doc = PDFKit.PDFDocument;

export const PAGE = { width: 595.28, height: 841.89, margin: 48 };
export const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
// Nothing but the footer is drawn below this line.
export const CONTENT_BOTTOM = PAGE.height - 92;

// The brand colours, for paper: dark ink on white, with violet and leaf green.
export const PDF_COLOR = {
  ink: '#140A1C',
  muted: '#5D4D6B',
  plum: '#492472',
  violet: '#6D3FC0',
  lavender: '#D0B8DF',
  wash: '#F6F0FA',
  line: '#E6DCEB',
  leaf: '#9DBF3B',
  leafSoft: '#EEF5D6',
  leafInk: '#3F5212',
  amberSoft: '#FBEFD5',
  amberInk: '#6B4A0A',
  roseSoft: '#FBE4E6',
  roseInk: '#8A1C2B',
  book: '#C9AE8C',
  white: '#FFFFFF',
};

export type Weight = 'regular' | 'semibold' | 'bold' | 'display';

// The website's fonts, as files pdfkit can embed: Inter for text and Unbounded for
// headings. Each Inter weight comes in two files. The "ext" one holds the rupee sign,
// which the plain one lacks, so text is drawn in runs: "₹" from one file and the rest
// from the other (see `write`).
const require = createRequire(import.meta.url);
const fontFile = (family: string, name: string): string =>
  require.resolve(`@fontsource/${family}/files/${name}.woff`);

const FONTS: Record<Weight, { main: string; ext: string }> = {
  regular: { main: 'inter-latin-400-normal', ext: 'inter-latin-ext-400-normal' },
  semibold: { main: 'inter-latin-600-normal', ext: 'inter-latin-ext-600-normal' },
  bold: { main: 'inter-latin-700-normal', ext: 'inter-latin-ext-700-normal' },
  // Unbounded has no rupee sign of its own, so a "₹" in a heading comes from Inter.
  display: { main: 'unbounded-latin-600-normal', ext: 'inter-latin-ext-700-normal' },
};

function registerFonts(doc: Doc): void {
  for (const [weight, files] of Object.entries(FONTS)) {
    const family = weight === 'display' ? 'unbounded' : 'inter';
    doc.registerFont(`${weight}-main`, fontFile(family, files.main));
    doc.registerFont(`${weight}-ext`, fontFile('inter', files.ext));
  }
}

// Characters that live in the "ext" font file.
const EXT_CHARS = /[₹]/;

export interface TextStyle {
  weight?: Weight;
  size?: number;
  color?: string;
  // With a width, long text wraps, and `align` places it inside that width.
  width?: number;
  align?: 'left' | 'right' | 'center';
  // Extra space between letters, for small capital labels.
  tracking?: number;
  lineGap?: number;
}

function widthOfRuns(doc: Doc, runs: Array<{ font: string; text: string }>, size: number): number {
  return runs.reduce(
    (sum, run) => sum + doc.font(run.font).fontSize(size).widthOfString(run.text),
    0,
  );
}

// Draws text at a position and returns the y just below it.
//
// Text with a rupee sign is drawn on one line, piece by piece, each piece in the font
// file that holds it. Any other text is handed to pdfkit whole, so it can wrap.
export function write(
  doc: Doc,
  value: string,
  x: number,
  y: number,
  style: TextStyle = {},
): number {
  const {
    weight = 'regular',
    size = 10,
    color = PDF_COLOR.ink,
    width,
    align = 'left',
    tracking = 0,
    lineGap = 2,
  } = style;
  const main = `${weight}-main`;
  doc.fillColor(color);

  if (!EXT_CHARS.test(value)) {
    doc.font(main).fontSize(size);
    const options = {
      ...(width === undefined ? { lineBreak: false } : { width, align }),
      characterSpacing: tracking,
      lineGap,
    };
    const height = doc.heightOfString(value, options);
    doc.text(value, x, y, options);
    return y + height;
  }

  const runs = value
    .split(/(₹)/)
    .filter((part) => part !== '')
    .map((part) => ({ font: EXT_CHARS.test(part) ? `${weight}-ext` : main, text: part }));
  const total = widthOfRuns(doc, runs, size);
  let cursor =
    width === undefined || align === 'left'
      ? x
      : align === 'right'
        ? x + width - total
        : x + (width - total) / 2;
  for (const run of runs) {
    doc.font(run.font).fontSize(size).fillColor(color);
    doc.text(run.text, cursor, y, { lineBreak: false });
    cursor += doc.widthOfString(run.text);
  }
  return y + doc.font(main).fontSize(size).currentLineHeight(true) + lineGap;
}

// How tall a piece of wrapping text will be, before drawing it.
export function heightOf(doc: Doc, value: string, style: TextStyle & { width: number }): number {
  const { weight = 'regular', size = 10, lineGap = 2, tracking = 0 } = style;
  return doc
    .font(`${weight}-main`)
    .fontSize(size)
    .heightOfString(value, { width: style.width, lineGap, characterSpacing: tracking });
}

// A small label in capitals: "RECEIVED FROM".
export function label(
  doc: Doc,
  value: string,
  x: number,
  y: number,
  style: TextStyle = {},
): number {
  return write(doc, value.toUpperCase(), x, y, {
    weight: 'semibold',
    size: 7.5,
    color: PDF_COLOR.muted,
    tracking: 0.8,
    ...style,
  });
}

export function hairline(doc: Doc, y: number, x = PAGE.margin, width = CONTENT_WIDTH): void {
  doc
    .moveTo(x, y)
    .lineTo(x + width, y)
    .lineWidth(0.6)
    .strokeColor(PDF_COLOR.line)
    .stroke();
}

// The academy's mark: a violet flower on two leaves, growing out of an open book. The
// shapes are the ones in docs/brand/logo-mark.svg, which is drawn on a 64 × 64 grid.
function drawLogoMark(doc: Doc, x: number, y: number, size: number): void {
  doc.save();
  doc.translate(x, y).scale(size / 64);
  doc.path('M32 57C26 52.5 16 51.5 7 53.5V41.5C16 39.5 26 40.5 32 45Z').fill(PDF_COLOR.book);
  doc
    .fillOpacity(0.78)
    .path('M32 57C38 52.5 48 51.5 57 53.5V41.5C48 39.5 38 40.5 32 45Z')
    .fill(PDF_COLOR.book);
  doc.fillOpacity(1).path('M32 45C25 45 19 41 17.5 34C25 33.5 31 38 32 45Z').fill(PDF_COLOR.leaf);
  doc
    .fillOpacity(0.85)
    .path('M32 45C39 45 45 41 46.5 34C39 33.5 33 38 32 45Z')
    .fill(PDF_COLOR.leaf);
  // Five petals: one ellipse, turned a fifth of a circle each time around the centre.
  for (let petal = 0; petal < 5; petal += 1) {
    doc.save();
    doc.rotate(petal * 72, { origin: [32, 21] });
    const gradient = doc.linearGradient(25.6, 3.4, 38.4, 20.6);
    gradient.stop(0, PDF_COLOR.plum).stop(1, PDF_COLOR.violet);
    doc.fillOpacity(0.92).ellipse(32, 12, 6.4, 8.6).fill(gradient);
    doc.restore();
  }
  doc.fillOpacity(1).circle(32, 21, 3.6).fill(PDF_COLOR.leaf);
  doc.restore();
}

export interface HeaderInput {
  // "Receipt", "Fee statement"
  title: string;
  // Small label-and-value pairs under the title, on the right: the number and the date.
  facts: Array<[label: string, value: string]>;
}

// The top of a page: the logo and name on the left, what the document is on the right,
// and a violet rule under both. Returns the y where the content can start.
export function drawHeader(doc: Doc, input: HeaderInput): number {
  const top = PAGE.margin - 4;
  drawLogoMark(doc, PAGE.margin, top, 46);
  write(doc, 'The Study Shack', PAGE.margin + 58, top + 8, {
    weight: 'display',
    size: 15,
    color: PDF_COLOR.plum,
  });
  write(doc, 'An extra step to a brighter future', PAGE.margin + 58, top + 30, {
    size: 8.5,
    color: PDF_COLOR.muted,
  });

  const rightX = PAGE.margin + CONTENT_WIDTH - 200;
  let y = write(doc, input.title.toUpperCase(), rightX, top + 4, {
    weight: 'display',
    size: 10.5,
    color: PDF_COLOR.violet,
    tracking: 1.6,
    width: 200,
    align: 'right',
  });
  y += 3;
  for (const [name, value] of input.facts) {
    const valueWidth = doc.font('semibold-main').fontSize(9.5).widthOfString(value);
    write(doc, name, rightX, y + 0.5, {
      size: 8.5,
      color: PDF_COLOR.muted,
      width: 200 - valueWidth - 6,
      align: 'right',
    });
    write(doc, value, rightX, y, { weight: 'semibold', size: 9.5, width: 200, align: 'right' });
    y += 14;
  }

  const ruleY = top + 62;
  const rule = doc.linearGradient(PAGE.margin, ruleY, PAGE.margin + CONTENT_WIDTH, ruleY);
  rule.stop(0, PDF_COLOR.violet).stop(1, PDF_COLOR.lavender);
  doc.rect(PAGE.margin, ruleY, CONTENT_WIDTH, 2).fill(rule);
  return ruleY + 24;
}

export interface FooterInput {
  academy: { name: string; phone: string | null; email: string | null; address: string };
  // A line in the middle, such as "This receipt was made by computer and needs no signature."
  note: string;
}

// The bottom of every page: the academy's contact details, a note and the page number.
// It runs last, when the number of pages is known.
function drawFooters(doc: Doc, input: FooterInput): void {
  const range = doc.bufferedPageRange();
  const contact = [input.academy.phone, input.academy.email, input.academy.address]
    .filter((part): part is string => Boolean(part))
    .join('   |   ');
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    // With no bottom margin, pdfkit will not start a new page for text drawn this low.
    doc.page.margins.bottom = 0;
    const y = PAGE.height - 70;
    hairline(doc, y);
    write(doc, input.note, PAGE.margin, y + 10, {
      size: 8,
      color: PDF_COLOR.muted,
      width: CONTENT_WIDTH,
    });
    write(doc, contact || input.academy.name, PAGE.margin, y + 24, {
      size: 8,
      color: PDF_COLOR.muted,
      width: CONTENT_WIDTH - 80,
    });
    if (range.count > 1) {
      write(doc, `Page ${index + 1} of ${range.count}`, PAGE.margin, y + 24, {
        size: 8,
        color: PDF_COLOR.muted,
        width: CONTENT_WIDTH,
        align: 'right',
      });
    }
  }
}

export interface PdfInfo {
  // Shown by PDF readers in the window title.
  title: string;
  footer: FooterInput;
}

// Builds a PDF in memory and gives it back whole. Drawing into memory first means a
// mistake while drawing becomes a normal error, not half a file sent to the browser.
export function renderPdf(info: PdfInfo, draw: (doc: Doc) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: PAGE.margin,
      // Keep every page open until the end, so the footers can say "Page 1 of 3".
      bufferPages: true,
      info: { Title: info.title, Author: info.footer.academy.name, Creator: 'The Study Shack' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      registerFonts(doc);
      draw(doc);
      drawFooters(doc, info.footer);
      doc.end();
    } catch (error) {
      reject(error instanceof Error ? error : new Error('The PDF could not be drawn.'));
    }
  });
}
