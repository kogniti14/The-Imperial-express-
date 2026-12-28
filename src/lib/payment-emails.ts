import { sendEmailNotification } from './notifications';
import { formatCurrency, formatDate } from './utils';

const ADMIN_EMAIL = 'info@theimperialexpress.com';

export async function sendPaymentConfirmationEmails(params: {
  recipientEmail: string;
  studentName: string;
  studentCode?: string | null;
  schoolName?: string | null;
  paymentMode: 'ONLINE' | 'CASH';
  amount: number;
  paymentDate: Date;
  referenceNumber: string;
  status: string;
  collectedByName?: string | null;
}) {
  const dateStr = formatDate(params.paymentDate);
  const refLabel = params.paymentMode === 'CASH' ? 'Cash Receipt Number' : 'Transaction ID / Reference';

  const userLines = [
    `Dear ${params.studentName},`,
    '',
    params.paymentMode === 'CASH'
      ? `Your school-collected cash payment has been confirmed with THE IMPERIAL EXPRESS.`
      : `Your online payment has been successfully verified with THE IMPERIAL EXPRESS.`,
    '',
    `Student Name        : ${params.studentName}`,
    `Student ID          : ${params.studentCode || 'As per Registration'}`,
    `School Name         : ${params.schoolName || 'Individual Registration'}`,
    `Payment Mode        : ${params.paymentMode}`,
    `Amount Paid         : ${formatCurrency(params.amount)}`,
    `Payment Date        : ${dateStr}`,
    `${refLabel.padEnd(20)}: ${params.referenceNumber}`,
    `Payment Status      : ${params.status}`,
    ...(params.collectedByName ? [`Collected By        : ${params.collectedByName}`] : []),
    '',
    `Your receipt is available inside your dashboard. For assistance, contact ${ADMIN_EMAIL}.`,
    '',
    `Warm regards,`,
    `THE IMPERIAL EXPRESS – Assessment Council`,
  ];

  const adminLines = [
    `Payment recorded on THE IMPERIAL EXPRESS.`,
    '',
    `Payment Mode        : ${params.paymentMode}`,
    `Status              : ${params.status}`,
    `Amount              : ${formatCurrency(params.amount)}`,
    `Reference           : ${params.referenceNumber}`,
    `Date                : ${dateStr}`,
    `Student / Payer     : ${params.studentName} (${params.studentCode || 'Batch/School'})`,
    `School              : ${params.schoolName || 'Individual'}`,
    ...(params.collectedByName ? [`Collected By        : ${params.collectedByName}`] : []),
  ];

  const [userRes, adminRes] = await Promise.all([
    sendEmailNotification({
      to: params.recipientEmail,
      subject: `Payment ${params.status} (${params.paymentMode}) – ${params.referenceNumber} | THE IMPERIAL EXPRESS`,
      message: userLines.join('\n'),
    }).catch(() => ({ delivered: false, status: 'FAILED' as const })),
    sendEmailNotification({
      to: ADMIN_EMAIL,
      subject: `[Payment ${params.paymentMode}] ${formatCurrency(params.amount)} – ${params.referenceNumber} | THE IMPERIAL EXPRESS`,
      message: adminLines.join('\n'),
    }).catch(() => ({ delivered: false, status: 'FAILED' as const })),
  ]);

  return { user: userRes, admin: adminRes };
}
