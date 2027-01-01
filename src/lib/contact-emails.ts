import prisma from './prisma';
import { sendEmailNotification } from './notifications';
import {
  CONTACT_ADMIN_EMAIL,
  CONTACT_PHONE,
  ENQUIRY_CATEGORY_LABELS,
} from './contact-constants';

/**
 * Send BOTH required Contact Us emails:
 *   Email 1 -> info@theimperialexpress.com (complete enquiry details + full message)
 *   Email 2 -> visitor's submitted email address (official acknowledgement)
 *
 * Enquiry is ALREADY saved in DB before this runs; failures never delete it
 * and exact delivery statuses are saved for Admin follow-up & Retry.
 */
export async function dispatchContactEnquiryEmails(enquiryId: string) {
  const eq = await prisma.contactEnquiry.findUnique({ where: { id: enquiryId } });
  if (!eq) return null;

  const ref = eq.enquiryNumber || eq.id;
  const catLabel = ENQUIRY_CATEGORY_LABELS[eq.category] || eq.category;
  const submittedStr = new Date(eq.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';

  // Email 1: Administration Notification
  const adminSubject = `New Contact Enquiry Received – ${eq.subject} | THE IMPERIAL EXPRESS`;
  const adminBody = [
    `Dear Administration Team,`,
    ``,
    `A new enquiry has been submitted through the official Contact Us section of THE IMPERIAL EXPRESS website.`,
    ``,
    `Enquiry Details:`,
    `Enquiry ID: ${ref}`,
    `Full Name: ${eq.name}`,
    `Email Address: ${eq.email}`,
    `Mobile Number: ${eq.phone || 'Not provided'}`,
    ...(eq.school ? [`School / Institution: ${eq.school}`] : []),
    `Enquiry Category: ${catLabel}`,
    `Subject: ${eq.subject}`,
    `Message: ${eq.message}`,
    `Submission Date: ${submittedStr}`,
    ``,
    `Please review this enquiry and contact the visitor using the provided contact details.`,
  ].join('\n');

  // Email 2: Automatic Acknowledgement Email to Visitor
  const visitorSubject = `Your Enquiry Has Been Successfully Registered – THE IMPERIAL EXPRESS`;
  const visitorBody = [
    `Dear ${eq.name},`,
    ``,
    `Thank you for contacting THE IMPERIAL EXPRESS – Merit-Based Scholastic Assessment.`,
    ``,
    `We would like to inform you that your enquiry has been successfully received and registered with our team.`,
    ``,
    `Your Enquiry Details:`,
    `Enquiry ID: ${ref}`,
    `Subject: ${eq.subject}`,
    `Category: ${catLabel}`,
    `Submission Date: ${submittedStr}`,
    ``,
    `Our concerned team will review your enquiry and contact you shortly using the contact details provided.`,
    ``,
    `We appreciate your interest and patience.`,
    ``,
    `For any additional assistance, you may contact us at:`,
    `Email: ${CONTACT_ADMIN_EMAIL}`,
    `Phone: ${CONTACT_PHONE}`,
    ``,
    `Regards,`,
    `THE IMPERIAL EXPRESS`,
    `Merit-Based Scholastic Assessment`,
  ].join('\n');

  const [adminRes, visitorRes] = await Promise.all([
    sendEmailNotification({
      to: CONTACT_ADMIN_EMAIL,
      templateCode: 'CONTACT_ADMIN',
      eventType: 'CONTACT_ADMIN',
      userType: 'ADMIN',
      relatedEntity: 'ContactEnquiry',
      relatedId: ref,
      dedupeKey: `contact-admin:${eq.id}`,
      subject: `New Contact Enquiry Received – ${ref} | THE IMPERIAL EXPRESS`,
      message: adminBody,
    }).catch((err) => ({
      delivered: false,
      status: 'FAILED' as const,
      error: err instanceof Error ? err.message : 'Admin email failed',
    })),
    sendEmailNotification({
      to: eq.email,
      templateCode: 'CONTACT_USER',
      eventType: 'CONTACT_USER',
      userType: 'PUBLIC',
      relatedEntity: 'ContactEnquiry',
      relatedId: ref,
      dedupeKey: `contact-user:${eq.id}`,
      subject: `Your Enquiry Has Been Successfully Registered – ${ref} | THE IMPERIAL EXPRESS`,
      message: visitorBody,
    }).catch((err) => ({
      delivered: false,
      status: 'FAILED' as const,
      error: err instanceof Error ? err.message : 'Visitor email failed',
    })),
  ]);

  await prisma.contactEnquiry.update({
    where: { id: eq.id },
    data: {
      adminEmailStatus: adminRes.status,
      visitorEmailStatus: visitorRes.status,
      adminEmailError: 'error' in adminRes ? adminRes.error || null : null,
      visitorEmailError: 'error' in visitorRes ? visitorRes.error || null : null,
    },
  });

  return { admin: adminRes, visitor: visitorRes };
}

/** Send Admin response email to visitor when admin replies */
export async function dispatchEnquiryReplyEmail(params: {
  enquiryId: string;
  replyText: string;
}) {
  const eq = await prisma.contactEnquiry.findUnique({ where: { id: params.enquiryId } });
  if (!eq) return null;
  const ref = eq.enquiryNumber || eq.id;

  return sendEmailNotification({
    to: eq.email,
    subject: `Response to Your Enquiry [${ref}] – ${eq.subject} | THE IMPERIAL EXPRESS`,
    message: [
      `Dear ${eq.name},`,
      ``,
      `Thank you for contacting THE IMPERIAL EXPRESS – Merit-Based Scholastic Assessment.`,
      ``,
      `Response regarding your enquiry (${ref} – ${eq.subject}):`,
      ``,
      params.replyText,
      ``,
      `For any additional assistance, contact us at:`,
      `Email: ${CONTACT_ADMIN_EMAIL}`,
      `Phone: ${CONTACT_PHONE}`,
      ``,
      `Regards,`,
      `THE IMPERIAL EXPRESS`,
    ].join('\n'),
  }).catch((err) => ({
    delivered: false,
    status: 'FAILED' as const,
    error: err instanceof Error ? err.message : 'Reply email failed',
  }));
}
