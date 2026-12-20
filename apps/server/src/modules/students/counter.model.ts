import { model, Schema, type ClientSession } from 'mongoose';
import { istDateOf } from '../../lib/dates.js';

// A named number that only goes up. Each year has one for admission numbers and one for
// receipt numbers.
interface Counter {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<Counter>({
  _id: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
});

export const CounterModel = model<Counter>('Counter', counterSchema);

type CounterKind = 'admission' | 'receipt';

// The year in India at that moment: counts start again each 1 January.
const yearOf = (now: Date): string => istDateOf(now).slice(0, 4);
const counterIdFor = (kind: CounterKind, now: Date): string => `${kind}-${yearOf(now)}`;

// Makes sure this year's counter exists, starting at 0. Call it before the transaction
// that takes a number: creating the counter inside two transactions at the same moment
// would make one of them fail, and here a second attempt simply finds it there.
async function ensureCounter(kind: CounterKind, now: Date): Promise<void> {
  try {
    await CounterModel.updateOne(
      { _id: counterIdFor(kind, now) },
      { $setOnInsert: { seq: 0 } },
      { upsert: true },
    );
  } catch (error) {
    // "Already exists": another request created it a moment ago.
    const duplicate =
      typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
    if (!duplicate) throw error;
  }
}

// The next number of a counter. The count goes up with `$inc`, which MongoDB applies as
// one step, so two requests at the same moment can never read the same number. It must
// be called inside the transaction that uses the number: if that transaction fails, the
// number is given back with it, so the numbers stay in order with no gaps.
async function nextSeq(kind: CounterKind, session: ClientSession, now: Date): Promise<number> {
  const counter = await CounterModel.findOneAndUpdate(
    { _id: counterIdFor(kind, now) },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after', session },
  ).lean();
  if (!counter) throw new Error(`The ${kind} counter could not be read.`);
  return counter.seq;
}

export function ensureAdmissionCounter(now: Date = new Date()): Promise<void> {
  return ensureCounter('admission', now);
}

// The next admission number: "SS-2026-0001", then "SS-2026-0002", with a fresh count
// each year. Call it inside the transaction that saves the student.
export async function nextAdmissionNo(
  session: ClientSession,
  now: Date = new Date(),
): Promise<string> {
  const seq = await nextSeq('admission', session, now);
  return `SS-${yearOf(now)}-${String(seq).padStart(4, '0')}`;
}

export function ensureReceiptCounter(now: Date = new Date()): Promise<void> {
  return ensureCounter('receipt', now);
}

// The next receipt number: "SSR-2026-0001". Call it inside the transaction that marks
// the payment as verified, so a payment can never end up with two numbers, and no
// number is ever skipped.
export async function nextReceiptNo(
  session: ClientSession,
  now: Date = new Date(),
): Promise<string> {
  const seq = await nextSeq('receipt', session, now);
  return `SSR-${yearOf(now)}-${String(seq).padStart(4, '0')}`;
}
