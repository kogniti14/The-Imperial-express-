import prisma from './prisma';
import { sendEmailNotification } from './notifications';
import {
  SUPPORT_ADMIN_EMAIL,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_PHONE,
  TICKET_STATUS_LABELS,
  USER_EMAIL_SLA_ACK,
} from './support-constants';

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://theimperialexpress.com').replace(/\/+$/, '');
}

/**
 * Send BOTH required notification emails when a support ticket is created:
 *   1. User Acknowledgement -> ticket.email
 *   2. Administration Alert -> info@theimperialexpress.com
 *
 * Guarantees ticket persistence even if email delivery fails, and stores exact
 * delivery status + error message on the SupportTicket record for Admin Retry.
 */
export async function dispatchTicketCreatedEmails(ticketId: string) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
  if (!ticket) return null;

  const base = appBaseUrl();
  const catLabel = SUPPORT_CATEGORY_LABELS[ticket.category] || ticket.category;
  const createdStr = new Date(ticket.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  // Email 1: User Acknowledgement
  const userSubject = `Support Ticket Created – ${ticket.ticketNumber} | THE IMPERIAL EXPRESS`;
  const userBody = [
    `Dear ${ticket.name},`,
    '',
    USER_EMAIL_SLA_ACK,
    '',
    `Ticket ID: ${ticket.ticketNumber}`,
    `Issue Subject: ${ticket.subject}`,
    `Issue Category: ${catLabel}`,
    `Created On: ${createdStr} IST`,
    `Expected Resolution Timeframe: Approximately 24 to 48 hours`,
    '',
    `Summary of Your Request:`,
    ticket.aiSummary || ticket.message,
    '',
    `How to Track Your Ticket:`,
    `• Log in to your Student or School Dashboard → My Support Tickets`,
    `• Or visit: ${base}/contact`,
    `• Keep Ticket ID ${ticket.ticketNumber} handy for reference.`,
    '',
    `Official Support Contact:`,
    `Email: ${SUPPORT_ADMIN_EMAIL}`,
    `Phone: ${SUPPORT_PHONE}`,
    `Website: ${base}`,
    '',
    `Warm regards,`,
    `THE IMPERIAL EXPRESS Support Team`,
  ].join('\n');

  // Email 2: Administration Notification
  const adminSubject = `New Support Ticket Received – ${ticket.ticketNumber} – ${catLabel}`;
  const adminTicketUrl = `${base}/admin?tab=tickets&ticket=${encodeURIComponent(ticket.ticketNumber)}`;
  const adminBody = [
    `A new support ticket has been registered on THE IMPERIAL EXPRESS.`,
    '',
    `Ticket ID: ${ticket.ticketNumber}`,
    `Priority: ${ticket.priority}`,
    `Status: ${TICKET_STATUS_LABELS[ticket.status] || ticket.status}`,
    `Created On: ${createdStr} IST`,
    '',
    `Applicant Details:`,
    `• Name: ${ticket.name}`,
    `• Email: ${ticket.email}`,
    `• Phone: ${ticket.phone || 'Not provided'}`,
    `• Category: ${ticket.userCategory} (Role: ${ticket.role})`,
    `• Student ID: ${ticket.studentCode || 'N/A'}`,
    `• School ID: ${ticket.schoolCode || 'N/A'}`,
    `• School Name: ${ticket.schoolName || 'N/A'}`,
    '',
    `Issue Category: ${catLabel}${ticket.subcategory ? ` / ${ticket.subcategory}` : ''}`,
    `Subject: ${ticket.subject}`,
    '',
    `Complaint Description:`,
    ticket.message,
    '',
    `AI Conversation Summary:`,
    ticket.aiSummary || 'Submitted directly via support form.',
    '',
    `Troubleshooting Already Attempted:`,
    ticket.troubleshootingSteps || 'None recorded.',
    '',
    `Escalation Reason: ${ticket.escalationReason || 'Direct ticket submission'}`,
    '',
    `Open Ticket in Admin Dashboard:`,
    adminTicketUrl,
  ].join('\n');

  const [userRes, adminRes] = await Promise.all([
    sendEmailNotification({
      to: ticket.email,
      templateCode: 'TICKET_CREATED_USER',
      eventType: 'TICKET_CREATED_USER',
      userType: ticket.userCategory === 'SCHOOL' ? 'SCHOOL' : ticket.userCategory === 'STUDENT' ? 'STUDENT' : 'PUBLIC',
      relatedEntity: 'SupportTicket',
      relatedId: ticket.ticketNumber,
      dedupeKey: `ticket-created-user:${ticket.id}`,
      subject: userSubject,
      message: userBody,
    }).catch((err) => ({
      delivered: false,
      status: 'FAILED' as const,
      error: err instanceof Error ? err.message : 'Email error',
    })),
    sendEmailNotification({
      to: SUPPORT_ADMIN_EMAIL,
      templateCode: 'TICKET_CREATED_ADMIN',
      eventType: 'TICKET_CREATED_ADMIN',
      userType: 'ADMIN',
      relatedEntity: 'SupportTicket',
      relatedId: ticket.ticketNumber,
      dedupeKey: `ticket-created-admin:${ticket.id}`,
      subject: adminSubject,
      message: adminBody,
    }).catch((err) => ({
      delivered: false,
      status: 'FAILED' as const,
      error: err instanceof Error ? err.message : 'Email error',
    })),
  ]);

  await prisma.supportTicket.update({
    where: { id: ticket.id },
    data: {
      userEmailStatus: userRes.status,
      adminEmailStatus: adminRes.status,
      userEmailError: 'error' in userRes ? (userRes.error || null) : null,
      adminEmailError: 'error' in adminRes ? (adminRes.error || null) : null,
    },
  });

  return { user: userRes, admin: adminRes };
}

/**
 * Notify the user when an administrator replies or updates an important status.
 */
export async function dispatchTicketUpdateEmail(params: {
  ticketId: string;
  eventTitle: string;
  message: string;
  previousStatus?: string;
  newStatus?: string;
}) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id: params.ticketId } });
  if (!ticket) return null;

  const base = appBaseUrl();
  const prevLabel = params.previousStatus ? (TICKET_STATUS_LABELS[params.previousStatus] || params.previousStatus) : null;
  const statusLabel = TICKET_STATUS_LABELS[params.newStatus || ticket.status] || ticket.status;
  const subject = `Update on Your Support Ticket – ${ticket.ticketNumber} [${statusLabel}] | THE IMPERIAL EXPRESS`;
  const body = [
    `Dear ${ticket.name},`,
    '',
    `There has been an update to your support request.`,
    '',
    `Ticket ID: ${ticket.ticketNumber}`,
    `Subject: ${ticket.subject}`,
    `Event: ${params.eventTitle}`,
    ...(prevLabel ? [`Previous Status: ${prevLabel}`] : []),
    `Current Status: ${statusLabel}`,
    '',
    `Latest Update:`,
    params.message,
    '',
    `You can log in to your portal (My Support Tickets) to view the complete conversation and track your ticket, or visit ${base}/contact.`,
    '',
    `If you need further assistance, reply to your ticket or contact ${SUPPORT_ADMIN_EMAIL} / ${SUPPORT_PHONE}.`,
    '',
    `Regards,`,
    `THE IMPERIAL EXPRESS Support Team`,
  ].join('\n');

  const isResolved = (params.newStatus || ticket.status) === 'RESOLVED';
  return sendEmailNotification({
    to: ticket.email,
    templateCode: isResolved ? 'TICKET_RESOLVED' : 'TICKET_STATUS_UPDATED',
    eventType: isResolved ? 'TICKET_RESOLVED' : 'TICKET_STATUS_UPDATED',
    userType: ticket.userCategory === 'SCHOOL' ? 'SCHOOL' : ticket.userCategory === 'STUDENT' ? 'STUDENT' : 'PUBLIC',
    relatedEntity: 'SupportTicket',
    relatedId: ticket.ticketNumber,
    subject,
    message: body,
  }).catch((err) => ({
    delivered: false,
    status: 'FAILED' as const,
    error: err instanceof Error ? err.message : 'Email error',
  }));
}
