import type { MailMessage } from './mailer.js';

// Branded emails. Mail apps ignore most modern CSS, so the layout is a plain table
// with inline styles, and the colours are written out here instead of using the web tokens.
const COLOR = {
  page: '#F3EAF8',
  card: '#FFFFFF',
  ink: '#140A1C',
  muted: '#5D4D6B',
  plum: '#492472',
  violet: '#6D3FC0',
  leaf: '#CEE286',
  line: '#E6DCEB',
};
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

// Names and other text people typed must never be read as HTML.
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

interface LayoutInput {
  // Shown by mail apps beside the subject, before the email is opened.
  preview: string;
  heading: string;
  // Paragraphs of plain text. They are escaped here.
  paragraphs: string[];
  button?: { label: string; url: string };
  // Smaller text under the button.
  notes?: string[];
}

function layout({ preview, heading, paragraphs, button, notes = [] }: LayoutInput): string {
  const paragraphHtml = paragraphs
    .map(
      (text) =>
        `<p style="margin:0 0 16px;font-size:16px;line-height:26px;color:${COLOR.ink};">${escapeHtml(text)}</p>`,
    )
    .join('');
  const buttonHtml = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td style="border-radius:14px;background:${COLOR.leaf};">
        <a href="${escapeHtml(button.url)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:600;color:${COLOR.ink};text-decoration:none;">${escapeHtml(button.label)}</a>
      </td></tr></table>
      <p style="margin:0 0 16px;font-size:13px;line-height:20px;color:${COLOR.muted};">If the button does not work, copy this link into your browser:<br><a href="${escapeHtml(button.url)}" style="color:${COLOR.violet};word-break:break-all;">${escapeHtml(button.url)}</a></p>`
    : '';
  const notesHtml = notes
    .map(
      (text) =>
        `<p style="margin:0 0 12px;font-size:14px;line-height:22px;color:${COLOR.muted};">${escapeHtml(text)}</p>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${COLOR.page};font-family:${FONT};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.page};">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
      <tr><td style="padding:0 8px 20px;font-family:${FONT};font-size:20px;font-weight:700;letter-spacing:-0.2px;color:${COLOR.plum};">
        The Study Shack
      </td></tr>
      <tr><td style="background:${COLOR.card};border:1px solid ${COLOR.line};border-radius:20px;padding:32px 28px;font-family:${FONT};">
        <div style="height:4px;width:56px;border-radius:4px;background:${COLOR.violet};margin:0 0 20px;"></div>
        <h1 style="margin:0 0 16px;font-size:24px;line-height:32px;color:${COLOR.ink};">${escapeHtml(heading)}</h1>
        ${paragraphHtml}
        ${buttonHtml}
        ${notesHtml}
      </td></tr>
      <tr><td style="padding:20px 8px 0;font-family:${FONT};font-size:13px;line-height:20px;color:${COLOR.muted};">
        This is an automatic message from The Study Shack. Please do not reply to it.
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function plainText({ heading, paragraphs, button, notes = [] }: LayoutInput): string {
  return [
    heading,
    '',
    ...paragraphs,
    ...(button ? ['', `${button.label}: ${button.url}`] : []),
    ...(notes.length > 0 ? ['', ...notes] : []),
    '',
    'The Study Shack',
  ].join('\n');
}

function build(to: string[], subject: string, input: LayoutInput): MailMessage {
  return { to, subject, html: layout(input), text: plainText(input) };
}

export function passwordResetEmail(input: {
  to: string[];
  name: string;
  username: string;
  link: string;
  minutes: number;
}): MailMessage {
  return build(input.to, 'Reset your Study Shack password', {
    preview: `Use this link within ${input.minutes} minutes to choose a new password.`,
    heading: 'Reset your password',
    paragraphs: [
      `Hello ${input.name},`,
      `Someone asked to reset the password for the Study Shack account "${input.username}". If that was you, choose a new password with the button below.`,
    ],
    button: { label: 'Choose a new password', url: input.link },
    notes: [
      `The link works once and stops working after ${input.minutes} minutes.`,
      'If you did not ask for this, you can ignore this email. Your password stays the same.',
    ],
  });
}

export function passwordChangedEmail(input: {
  to: string[];
  name: string;
  username: string;
  // Already formatted for people, in IST.
  when: string;
}): MailMessage {
  return build(input.to, 'Your Study Shack password was changed', {
    preview: 'If this was not you, reset your password now.',
    heading: 'Your password was changed',
    paragraphs: [
      `Hello ${input.name},`,
      `The password for the Study Shack account "${input.username}" was changed on ${input.when}. Every other device was signed out.`,
    ],
    notes: [
      'If you made this change, there is nothing more to do.',
      'If you did not, use "Forgot password?" on the sign-in page straight away, then tell the academy.',
    ],
  });
}

// Text a person typed, split into paragraphs at each blank line or line break.
function paragraphsOf(text: string): string[] {
  return text
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

// Sent to someone straight after they use the Contact us form.
export function contactReceivedEmail(input: {
  to: string[];
  name: string;
  subject: string;
}): MailMessage {
  return build(input.to, 'We got your message', {
    preview: 'Thank you for writing to The Study Shack. We will reply soon.',
    heading: 'We got your message',
    paragraphs: [
      `Hello ${input.name},`,
      `Thank you for writing to The Study Shack about "${input.subject}". Your message has reached the teacher, who will reply by email or phone, usually within two working days.`,
    ],
    notes: ['If it is urgent, please call your nearest branch. The numbers are on our website.'],
  });
}

// Tells the admin that a new message is waiting in the portal.
export function contactAdminEmail(input: {
  to: string[];
  name: string;
  phone: string;
  email: string;
  branchName: string | null;
  subject: string;
  message: string;
  link: string;
}): MailMessage {
  return build(input.to, `New message: ${input.subject}`, {
    preview: `${input.name} wrote through the Contact us page.`,
    heading: 'A new message from the website',
    paragraphs: [
      `From: ${input.name} (${input.phone}, ${input.email})`,
      ...(input.branchName ? [`Branch: ${input.branchName}`] : []),
      `Subject: ${input.subject}`,
      ...paragraphsOf(input.message),
    ],
    button: { label: 'Open Messages', url: input.link },
  });
}

// The admin's reply to a contact message.
export function contactReplyEmail(input: {
  to: string[];
  name: string;
  subject: string;
  reply: string;
  originalMessage: string;
}): MailMessage {
  return build(input.to, `Re: ${input.subject}`, {
    preview: 'A reply from The Study Shack.',
    heading: 'A reply from The Study Shack',
    paragraphs: [`Hello ${input.name},`, ...paragraphsOf(input.reply)],
    notes: ['You wrote:', ...paragraphsOf(input.originalMessage).slice(0, 12)],
  });
}

// ---------- Appointments ----------

// What every appointment email says about the meeting itself.
export interface AppointmentMailDetails {
  // Already in words, in India's time: "Saturday 12 December 2026 at 4:30 pm".
  when: string;
  branchName: string;
  branchAddress: string;
  branchPhone: string;
}

function meetingLines(details: AppointmentMailDetails): string[] {
  return [
    `When: ${details.when}`,
    `Where: The Study Shack, ${details.branchName} (${details.branchAddress})`,
    `Branch phone: ${details.branchPhone}`,
  ];
}

// Sent to the visitor straight after they book. The meeting is not confirmed yet.
export function appointmentRequestedEmail(input: {
  to: string[];
  name: string;
  details: AppointmentMailDetails;
  manageLink: string;
}): MailMessage {
  return build(input.to, 'We got your appointment request', {
    preview: `Your request for ${input.details.when} has reached the teacher.`,
    heading: 'We got your appointment request',
    paragraphs: [
      `Hello ${input.name},`,
      'Thank you for asking to meet the teacher. The teacher will confirm the time, and you will get another email when that happens.',
      ...meetingLines(input.details),
    ],
    button: { label: 'View or cancel your booking', url: input.manageLink },
    notes: [
      'Keep this email. The link above is private to you and is the way to cancel if your plans change.',
    ],
  });
}

// Tells the admin that a booking is waiting to be confirmed.
export function appointmentAdminEmail(input: {
  to: string[];
  visitorName: string;
  visitorPhone: string;
  visitorEmail: string;
  relation: string;
  studentDetails: string | null;
  purpose: string;
  message: string;
  details: AppointmentMailDetails;
  link: string;
}): MailMessage {
  return build(input.to, `New appointment request: ${input.details.when}`, {
    preview: `${input.visitorName} asked to meet you at ${input.details.branchName}.`,
    heading: 'A new appointment request',
    paragraphs: [
      `From: ${input.visitorName} (${input.relation}; ${input.visitorPhone}, ${input.visitorEmail})`,
      ...(input.studentDetails ? [`Student: ${input.studentDetails}`] : []),
      `About: ${input.purpose}`,
      `When: ${input.details.when}`,
      `Where: ${input.details.branchName}`,
      ...paragraphsOf(input.message),
    ],
    button: { label: 'Open Appointments', url: input.link },
    notes: ['The time is held for this visitor until you confirm or cancel it.'],
  });
}

export function appointmentConfirmedEmail(input: {
  to: string[];
  name: string;
  details: AppointmentMailDetails;
  manageLink: string;
}): MailMessage {
  return build(input.to, 'Your appointment is confirmed', {
    preview: `See you on ${input.details.when}.`,
    heading: 'Your appointment is confirmed',
    paragraphs: [
      `Hello ${input.name},`,
      'The teacher has confirmed your meeting.',
      ...meetingLines(input.details),
    ],
    button: { label: 'View or cancel your booking', url: input.manageLink },
    notes: [
      'If you cannot come, please cancel with the link above so someone else can have the time.',
    ],
  });
}

// Sent to the visitor when a booking is cancelled, by them or by the admin.
export function appointmentCancelledEmail(input: {
  to: string[];
  name: string;
  details: AppointmentMailDetails;
  cancelledBy: 'visitor' | 'admin';
  reason: string | null;
  bookLink: string;
}): MailMessage {
  return build(input.to, 'Your appointment is cancelled', {
    preview: `The meeting on ${input.details.when} will not take place.`,
    heading: 'Your appointment is cancelled',
    paragraphs: [
      `Hello ${input.name},`,
      input.cancelledBy === 'admin'
        ? 'We are sorry: the teacher has had to cancel your meeting.'
        : 'Your meeting has been cancelled, as you asked.',
      ...(input.reason ? [`Reason: ${input.reason}`] : []),
      ...meetingLines(input.details),
    ],
    button: { label: 'Book another time', url: input.bookLink },
  });
}

// Tells the admin that a visitor cancelled.
export function appointmentCancelledAdminEmail(input: {
  to: string[];
  visitorName: string;
  details: AppointmentMailDetails;
  reason: string | null;
  link: string;
}): MailMessage {
  return build(input.to, `Appointment cancelled: ${input.details.when}`, {
    preview: `${input.visitorName} cancelled. The time is free again.`,
    heading: 'A visitor cancelled their appointment',
    paragraphs: [
      `${input.visitorName} cancelled the meeting at ${input.details.branchName} on ${input.details.when}.`,
      ...(input.reason ? [`Reason: ${input.reason}`] : []),
      'The time is free again for others to book.',
    ],
    button: { label: 'Open Appointments', url: input.link },
  });
}

// Sent about a day before a confirmed meeting.
export function appointmentReminderEmail(input: {
  to: string[];
  name: string;
  details: AppointmentMailDetails;
  manageLink: string;
}): MailMessage {
  return build(input.to, 'Reminder: your appointment at The Study Shack', {
    preview: `Your meeting is on ${input.details.when}.`,
    heading: 'Your appointment is coming up',
    paragraphs: [
      `Hello ${input.name},`,
      'This is a reminder of your meeting with the teacher.',
      ...meetingLines(input.details),
    ],
    button: { label: 'View or cancel your booking', url: input.manageLink },
    notes: ['If you cannot come, please cancel so someone else can have the time.'],
  });
}

// ---------- Registration and student accounts ----------

// Sent to the family straight after they register. The account cannot sign in yet.
export function registrationReceivedEmail(input: {
  to: string[];
  studentName: string;
  username: string;
  branchName: string;
}): MailMessage {
  return build(input.to, 'We got your registration', {
    preview: 'The teacher will look at it and email you when it is approved.',
    heading: 'We got your registration',
    paragraphs: [
      `Thank you for registering ${input.studentName} at The Study Shack, ${input.branchName}.`,
      'The teacher will look at the registration. You will get another email when it is approved, and from then on the username below can sign in.',
      `Username: ${input.username}`,
    ],
    notes: [
      'Until it is approved, signing in shows "waiting for approval". That is expected.',
      'If you did not register, please tell the academy so the request can be removed.',
    ],
  });
}

// Tells the admin that a registration is waiting.
export function registrationAdminEmail(input: {
  to: string[];
  studentName: string;
  board: string;
  classLevel: string;
  branchName: string;
  parentName: string;
  parentPhone: string;
  link: string;
}): MailMessage {
  return build(input.to, `New registration: ${input.studentName}`, {
    preview: `${input.studentName} (${input.board}, class ${input.classLevel}) asked to join ${input.branchName}.`,
    heading: 'A new registration is waiting',
    paragraphs: [
      `Student: ${input.studentName} (${input.board}, class ${input.classLevel})`,
      `Branch: ${input.branchName}`,
      `Parent or guardian: ${input.parentName} (${input.parentPhone})`,
    ],
    button: { label: 'Review the registration', url: input.link },
    notes: ['The student cannot sign in until you approve the registration.'],
  });
}

export function registrationApprovedEmail(input: {
  to: string[];
  studentName: string;
  username: string;
  admissionNo: string;
  branchName: string;
  // "CBSE-10-Mathematics (₹1,500 a month)", one for each course given on approval.
  courses: string[];
  signInLink: string;
}): MailMessage {
  return build(input.to, 'Your registration is approved', {
    preview: `Welcome to The Study Shack. ${input.studentName} can sign in now.`,
    heading: 'Welcome to The Study Shack',
    paragraphs: [
      `${input.studentName}'s registration at ${input.branchName} has been approved.`,
      `Admission number: ${input.admissionNo}`,
      `Username: ${input.username}`,
      ...(input.courses.length > 0 ? ['Courses:', ...input.courses] : []),
      'Sign in with the username above and the password you chose when you registered.',
    ],
    button: { label: 'Sign in', url: input.signInLink },
    notes: [
      'Parents use the same login as the student.',
      'If you have forgotten the password, use "Forgot password?" on the sign-in page.',
    ],
  });
}

export function registrationRejectedEmail(input: {
  to: string[];
  studentName: string;
  reason: string;
  contactLink: string;
}): MailMessage {
  return build(input.to, 'About your registration', {
    preview: 'The registration was not approved this time.',
    heading: 'Your registration was not approved',
    paragraphs: [
      `We are sorry: the registration for ${input.studentName} at The Study Shack was not approved.`,
      `Reason: ${input.reason}`,
      'If you think this is a mistake, or something has changed, please write to us or call your nearest branch.',
    ],
    button: { label: 'Contact the academy', url: input.contactLink },
  });
}

// Sent when the admin adds a student, or resets a student's password, and chooses to
// email the temporary password.
export function temporaryPasswordEmail(input: {
  to: string[];
  studentName: string;
  username: string;
  temporaryPassword: string;
  // "added" for a new account, "reset" for a password reset.
  kind: 'added' | 'reset';
  signInLink: string;
}): MailMessage {
  const added = input.kind === 'added';
  return build(
    input.to,
    added ? 'Your Study Shack account is ready' : 'Your Study Shack password was reset',
    {
      preview: 'Sign in with the temporary password, then choose your own.',
      heading: added ? 'Your account is ready' : 'Your password was reset',
      paragraphs: [
        added
          ? `The teacher has created a Study Shack account for ${input.studentName}.`
          : `The teacher has reset the password of ${input.studentName}'s Study Shack account. Every device was signed out.`,
        `Username: ${input.username}`,
        `Temporary password: ${input.temporaryPassword}`,
        'At the first sign-in you will be asked to choose a password of your own. The temporary one stops working then.',
      ],
      button: { label: 'Sign in', url: input.signInLink },
      notes: [
        'Parents use the same login as the student.',
        'If you were not expecting this, please tell the academy.',
      ],
    },
  );
}

// A message the teacher sent from the admin portal, when she also asked for an email.
// It goes to the student's address and the parent's.
export function announcementEmail(input: {
  to: string[];
  studentName: string;
  title: string;
  body: string;
  // A link the teacher added to the message, if any.
  link: string | null;
  photoCount: number;
  // The student's notifications page.
  inboxLink: string;
}): MailMessage {
  const photos =
    input.photoCount === 0
      ? []
      : [
          input.photoCount === 1
            ? 'This message has 1 photo. Sign in to see it.'
            : `This message has ${input.photoCount} photos. Sign in to see them.`,
        ];
  return build(input.to, `${input.title} | The Study Shack`, {
    preview: input.body.slice(0, 120),
    heading: input.title,
    paragraphs: [
      `Hello ${input.studentName},`,
      ...paragraphsOf(input.body),
      ...(input.link ? [`Link: ${input.link}`] : []),
    ],
    button: { label: 'Open in the student portal', url: input.inboxLink },
    notes: [...photos, 'You can read every message from the academy under Notifications.'],
  });
}

// ---------- Fees ----------

// A fee to pay, sent with a fee reminder when the teacher also asked for an email.
export function feeReminderEmail(input: {
  to: string[];
  studentName: string;
  // "Monthly fee for December 2026"
  label: string;
  // Already formatted: "₹1,500".
  amount: string;
  // "10 December 2026"
  dueDate: string;
  // The teacher's own words, if she wrote any.
  message: string;
  // True when this is a second or later reminder for the same fee.
  again: boolean;
  payLink: string;
}): MailMessage {
  return build(input.to, `${input.again ? 'Reminder: ' : ''}${input.label} | The Study Shack`, {
    preview: `${input.amount} is due by ${input.dueDate}.`,
    heading: input.again ? `Reminder: ${input.label}` : input.label,
    paragraphs: [
      `Hello ${input.studentName},`,
      input.again
        ? `This fee is still waiting to be paid: ${input.amount}, due by ${input.dueDate}.`
        : `${input.amount} is due by ${input.dueDate}.`,
      ...paragraphsOf(input.message),
      'Open the student portal to see the QR code and the UPI ID. After paying, enter the transaction ID there so the teacher can confirm it.',
    ],
    button: { label: 'Pay this fee', url: input.payLink },
    notes: [
      'If you have already paid in cash, the teacher will record it and you can ignore this email.',
    ],
  });
}

// Sent to the family when the teacher marks a student absent, if she has turned that on.
export function absentEmail(input: {
  to: string[];
  studentName: string;
  courseName: string;
  // "8 December 2026"
  date: string;
  link: string;
}): MailMessage {
  return build(input.to, `Marked absent on ${input.date} | The Study Shack`, {
    preview: `${input.studentName} was marked absent from ${input.courseName}.`,
    heading: 'Marked absent',
    paragraphs: [
      'Hello,',
      `${input.studentName} was marked absent from ${input.courseName} on ${input.date}.`,
      'If they were at the class, or you had told the teacher they would be away, please let the teacher know so the record can be put right.',
    ],
    button: { label: 'See the attendance', url: input.link },
  });
}

// Tells the teacher that a student has reported a UPI payment.
export function paymentSubmittedAdminEmail(input: {
  to: string[];
  studentName: string;
  admissionNo: string | null;
  label: string;
  amount: string;
  transactionId: string;
  paidOn: string;
  link: string;
}): MailMessage {
  const who = input.admissionNo ? `${input.studentName} (${input.admissionNo})` : input.studentName;
  return build(input.to, `Payment to check: ${input.studentName}`, {
    preview: `${input.amount} for ${input.label}, transaction ${input.transactionId}.`,
    heading: 'A payment is waiting to be checked',
    paragraphs: [
      `${who} says they have paid ${input.amount} for "${input.label}".`,
      `Transaction ID: ${input.transactionId}`,
      `Paid on: ${input.paidOn}`,
      'Look for this transaction in your bank or UPI app, then verify or reject the payment.',
    ],
    button: { label: 'Open the payments to check', url: input.link },
  });
}

// The payment is accepted: a UPI payment the teacher verified, or cash she recorded.
export function paymentVerifiedEmail(input: {
  to: string[];
  studentName: string;
  label: string;
  amount: string;
  receiptNo: string;
  mode: 'upi' | 'cash';
  link: string;
}): MailMessage {
  return build(input.to, `Payment received: ${input.label} | The Study Shack`, {
    preview: `Receipt ${input.receiptNo} for ${input.amount}.`,
    heading: 'Payment received',
    paragraphs: [
      `Hello ${input.studentName},`,
      input.mode === 'cash'
        ? `We have received ${input.amount} in cash for "${input.label}". Thank you.`
        : `Your payment of ${input.amount} for "${input.label}" has been verified. Thank you.`,
      `Receipt number: ${input.receiptNo}`,
    ],
    button: { label: 'See the receipt', url: input.link },
    notes: ['The receipt can be downloaded from the Fees page of the student portal.'],
  });
}

// The teacher could not match the payment, and says why.
export function paymentRejectedEmail(input: {
  to: string[];
  studentName: string;
  label: string;
  amount: string;
  reason: string;
  link: string;
}): MailMessage {
  return build(input.to, `Payment not confirmed: ${input.label} | The Study Shack`, {
    preview: `Please check the payment for ${input.label} and send it again.`,
    heading: 'We could not confirm your payment',
    paragraphs: [
      `Hello ${input.studentName},`,
      `The payment you reported for "${input.label}" (${input.amount}) could not be confirmed.`,
      `Reason: ${input.reason}`,
      'Please check the transaction ID in your UPI app and send it again. If the money has left your account, talk to the teacher: nothing is lost.',
    ],
    button: { label: 'Open this fee', url: input.link },
  });
}
