import { Router, type Request, type RequestHandler } from 'express';
import {
  adminFeeDueListQuerySchema,
  adminPaymentListQuerySchema,
  cashPaymentSchema,
  cashWithDueSchema,
  feeDueCancelSchema,
  feeDueIdParamsSchema,
  feeDueRemindSchema,
  feeDueTotalsQuerySchema,
  feeDueUpdateSchema,
  feeMonthsQuerySchema,
  feeReminderInputSchema,
  feeReminderPreviewInputSchema,
  myFeeDueListQuerySchema,
  myPaymentListQuerySchema,
  PAYMENT_SCREENSHOT_MAX_MB,
  paymentIdParamsSchema,
  paymentRejectSchema,
  paymentSubmitSchema,
  statementQuerySchema,
  studentIdParamsSchema,
  UPI_QR_MAX_MB,
  upiSettingsInputSchema,
  type AdminFeeDueListQuery,
  type AdminPaymentListQuery,
  type CashPaymentInput,
  type CashWithDueInput,
  type FeeDueCancelInput,
  type FeeDueRemindInput,
  type FeeDueTotalsQuery,
  type FeeDueUpdateInput,
  type FeeMonthsQuery,
  type FeeReminderInput,
  type FeeReminderPreviewInput,
  type MyFeeDueListQuery,
  type MyPaymentListQuery,
  type PaymentRejectInput,
  type PaymentSubmitInput,
  type StatementQuery,
  type UpiSettingsInput,
} from '@study-shack/shared';
import { sendData, sendList } from '../../lib/api-response.js';
import { sendPdf } from '../../lib/send-pdf.js';
import { sendPrivateImage } from '../../lib/send-private-image.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { imageUpload, payloadField, uploadedFiles } from '../../middleware/uploads.js';
import { validate, validBody, validParams, validQuery } from '../../middleware/validate.js';
import { actorOf } from '../branches/branch.routes.js';
import * as upi from '../settings/upi.service.js';
import * as documents from './fee-documents.service.js';
import * as dues from './fee-due.service.js';
import * as reminders from './fee-reminder.service.js';
import * as payments from './payment.service.js';

export function createFeeRouter(): Router {
  const router = Router();
  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];
  const student: RequestHandler[] = [requireAuth(), requireRole('student')];
  const idOf = (req: Request): string => validParams<{ id: string }>(req).id;
  // The signed-in student, always from the login and never from the address or body.
  const me = (req: Request): string => currentUser(req).id;
  const viewerOf = (req: Request) => {
    const user = currentUser(req);
    return { id: user.id, role: user.role };
  };
  const qrUpload = imageUpload({ field: 'qr', maxFiles: 1, maxMegabytes: UPI_QR_MAX_MB });

  // ---------- Admin: where students pay (Settings) ----------

  router.get('/admin/settings/upi', ...admin, async (_req, res) => {
    sendData(res, await upi.getUpiSettings());
  });

  router.put(
    '/admin/settings/upi',
    ...admin,
    validate({ body: upiSettingsInputSchema }),
    async (req, res) => {
      sendData(res, await upi.updateUpiSettings(validBody<UpiSettingsInput>(req), actorOf(req)));
    },
  );

  router.put('/admin/settings/upi-qr', ...admin, qrUpload, async (req, res) => {
    sendData(res, await upi.setUpiQr(uploadedFiles(req)[0], actorOf(req)));
  });

  router.delete('/admin/settings/upi-qr', ...admin, async (req, res) => {
    sendData(res, await upi.removeUpiQr(actorOf(req)));
  });

  // ---------- Admin: fee reminders ----------

  // What sending would do, shown while the teacher fills in the reminder.
  router.post(
    '/admin/fee-reminders/preview',
    ...admin,
    validate({ body: feeReminderPreviewInputSchema }),
    async (req, res) => {
      sendData(res, await reminders.previewReminder(validBody<FeeReminderPreviewInput>(req)));
    },
  );

  router.post(
    '/admin/fee-reminders',
    ...admin,
    qrUpload,
    payloadField,
    validate({ body: feeReminderInputSchema }),
    async (req, res) => {
      sendData(
        res,
        await reminders.sendReminder(
          validBody<FeeReminderInput>(req),
          uploadedFiles(req)[0],
          actorOf(req),
        ),
        201,
      );
    },
  );

  // ---------- Admin: fee dues ----------

  router.get(
    '/admin/fee-dues',
    ...admin,
    validate({ query: adminFeeDueListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await dues.listDues(validQuery<AdminFeeDueListQuery>(req));
      sendList(res, items, meta);
    },
  );

  // These three are registered before "/:id", so their names are never taken for an id.
  router.get(
    '/admin/fee-dues/totals',
    ...admin,
    validate({ query: feeDueTotalsQuerySchema }),
    async (req, res) => {
      sendData(res, await dues.dueTotals(validQuery<FeeDueTotalsQuery>(req)));
    },
  );

  router.get(
    '/admin/fee-dues/months',
    ...admin,
    validate({ query: feeMonthsQuerySchema }),
    async (req, res) => {
      sendData(res, await dues.feeMonths(validQuery<FeeMonthsQuery>(req)));
    },
  );

  router.post(
    '/admin/fee-dues/remind',
    ...admin,
    validate({ body: feeDueRemindSchema }),
    async (req, res) => {
      sendData(res, await reminders.remindUnpaid(validBody<FeeDueRemindInput>(req), actorOf(req)));
    },
  );

  router.get(
    '/admin/fee-dues/:id',
    ...admin,
    validate({ params: feeDueIdParamsSchema }),
    async (req, res) => {
      sendData(res, await dues.getDue(idOf(req)));
    },
  );

  router.patch(
    '/admin/fee-dues/:id',
    ...admin,
    validate({ params: feeDueIdParamsSchema, body: feeDueUpdateSchema }),
    async (req, res) => {
      sendData(
        res,
        await dues.updateDue(idOf(req), validBody<FeeDueUpdateInput>(req), actorOf(req)),
      );
    },
  );

  router.post(
    '/admin/fee-dues/:id/cancel',
    ...admin,
    validate({ params: feeDueIdParamsSchema, body: feeDueCancelSchema }),
    async (req, res) => {
      sendData(
        res,
        await dues.cancelDue(idOf(req), validBody<FeeDueCancelInput>(req), actorOf(req)),
      );
    },
  );

  router.post(
    '/admin/fee-dues/:id/cash',
    ...admin,
    validate({ params: feeDueIdParamsSchema, body: cashPaymentSchema }),
    async (req, res) => {
      sendData(
        res,
        await payments.recordCash(idOf(req), validBody<CashPaymentInput>(req), actorOf(req)),
        201,
      );
    },
  );

  // Cash for a fee nobody had asked for yet. The id is the student record's.
  router.post(
    '/admin/students/:id/cash-payments',
    ...admin,
    validate({ params: studentIdParamsSchema, body: cashWithDueSchema }),
    async (req, res) => {
      sendData(
        res,
        await payments.recordCashWithDue(idOf(req), validBody<CashWithDueInput>(req), actorOf(req)),
        201,
      );
    },
  );

  router.get(
    '/admin/students/:id/statement.pdf',
    ...admin,
    validate({ params: studentIdParamsSchema, query: statementQuerySchema }),
    async (req, res) => {
      sendPdf(res, await documents.statementForStudent(idOf(req), validQuery<StatementQuery>(req)));
    },
  );

  // ---------- Admin: payments ----------

  router.get(
    '/admin/payments',
    ...admin,
    validate({ query: adminPaymentListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await payments.listPayments(validQuery<AdminPaymentListQuery>(req));
      sendList(res, items, meta);
    },
  );

  // How many payments are waiting to be checked, for the badge on the menu.
  router.get('/admin/payments/count', ...admin, async (_req, res) => {
    sendData(res, await payments.paymentCount());
  });

  router.post(
    '/admin/payments/:id/verify',
    ...admin,
    validate({ params: paymentIdParamsSchema }),
    async (req, res) => {
      sendData(res, await payments.verifyPayment(idOf(req), actorOf(req)));
    },
  );

  router.post(
    '/admin/payments/:id/reject',
    ...admin,
    validate({ params: paymentIdParamsSchema, body: paymentRejectSchema }),
    async (req, res) => {
      sendData(
        res,
        await payments.rejectPayment(idOf(req), validBody<PaymentRejectInput>(req), actorOf(req)),
      );
    },
  );

  // ---------- The student's own fees ----------

  router.get(
    '/me/fee-dues',
    ...student,
    validate({ query: myFeeDueListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await dues.listMyDues(me(req), validQuery<MyFeeDueListQuery>(req));
      sendList(res, items, meta);
    },
  );

  router.get('/me/fee-summary', ...student, async (req, res) => {
    sendData(res, await dues.myFeeSummary(me(req)));
  });

  router.get(
    '/me/fee-dues/:id',
    ...student,
    validate({ params: feeDueIdParamsSchema }),
    async (req, res) => {
      sendData(res, await dues.getMyDue(me(req), idOf(req)));
    },
  );

  // "I have paid": the transaction ID, the day, and optionally a screenshot. It arrives
  // as a form with files, whose text fields are the body.
  router.post(
    '/me/fee-dues/:id/payments',
    ...student,
    imageUpload({ field: 'screenshot', maxFiles: 1, maxMegabytes: PAYMENT_SCREENSHOT_MAX_MB }),
    validate({ params: feeDueIdParamsSchema, body: paymentSubmitSchema }),
    async (req, res) => {
      sendData(
        res,
        await payments.submitPayment(
          me(req),
          idOf(req),
          validBody<PaymentSubmitInput>(req),
          uploadedFiles(req)[0],
        ),
        201,
      );
    },
  );

  router.get(
    '/me/payments',
    ...student,
    validate({ query: myPaymentListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await payments.listMyPayments(
        me(req),
        validQuery<MyPaymentListQuery>(req),
      );
      sendList(res, items, meta);
    },
  );

  router.get(
    '/me/statement.pdf',
    ...student,
    validate({ query: statementQuerySchema }),
    async (req, res) => {
      sendPdf(res, await documents.statementForUser(me(req), validQuery<StatementQuery>(req)));
    },
  );

  // ---------- Private files ----------

  // The academy's QR code as it is in Settings: for the admin only. A student sees the
  // copy that belongs to their own due.
  router.get('/files/settings/upi-qr', ...admin, async (_req, res) => {
    await sendPrivateImage(res, await upi.findUpiQrFile());
  });

  // The QR code of a fee due: for an admin, or the due's student.
  router.get(
    '/files/fee-dues/:id/qr',
    requireAuth(),
    validate({ params: feeDueIdParamsSchema }),
    async (req, res) => {
      await sendPrivateImage(res, await dues.findDueQr(idOf(req), viewerOf(req)));
    },
  );

  // A payment's screenshot and receipt: for an admin, or the student who paid.
  router.get(
    '/files/payments/:id/screenshot',
    requireAuth(),
    validate({ params: paymentIdParamsSchema }),
    async (req, res) => {
      await sendPrivateImage(res, await payments.findScreenshot(idOf(req), viewerOf(req)));
    },
  );

  router.get(
    '/files/payments/:id/receipt.pdf',
    requireAuth(),
    validate({ params: paymentIdParamsSchema }),
    async (req, res) => {
      sendPdf(res, await documents.receiptFor(idOf(req), viewerOf(req)));
    },
  );

  return router;
}
