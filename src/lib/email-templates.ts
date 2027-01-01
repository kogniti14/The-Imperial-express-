import prisma from './prisma';

export interface DefaultEmailTemplate {
  code: string;
  name: string;
  subject: string;
  body: string;
}

export const DEFAULT_EMAIL_TEMPLATES: DefaultEmailTemplate[] = [
  {
    code: 'STUDENT_ACCOUNT_CREATED',
    name: 'Student Account Created',
    subject: 'Your Student Account Has Been Successfully Created – THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nYour student account on THE IMPERIAL EXPRESS has been created successfully.\n\nRegistered Email: {{email}}\nStudent ID: {{studentUid}}\n\nPlease complete any pending profile steps to access your Student Portal.\nWebsite: https://theimperialexpress.com\nSupport: info@theimperialexpress.com',
  },
  {
    code: 'SCHOOL_ACCOUNT_CREATED',
    name: 'School Account Created',
    subject: 'Your School Account Has Been Successfully Created – THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nYour institutional account for {{schoolName}} has been created on THE IMPERIAL EXPRESS.\n\nSchool ID: {{schoolCode}}\nOfficial Email: {{email}}\nVerification Status: Pending Super Admin Review\n\nPlease complete your school profile and upload required verification documents.\nSupport: info@theimperialexpress.com',
  },
  {
    code: 'EMAIL_OTP',
    name: 'Email OTP Verification',
    subject: 'Your Login Verification Code – THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nYour One-Time Password (OTP) is: {{otp}}\n\nValid for {{expiryMinutes}} minutes. For your security, NEVER share this code with anyone.\nIf you did not request this OTP, please ignore this email.',
  },
  {
    code: 'PASSWORD_RESET',
    name: 'Password Reset / Recovery',
    subject: 'Password Reset Verification – THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nYour password reset verification code is: {{otp}}\n\nValid for {{expiryMinutes}} minutes. Do not share this code with anyone.',
  },
  {
    code: 'TICKET_CREATED_USER',
    name: 'Support Ticket Acknowledgement (User)',
    subject: 'Support Ticket Registered Successfully – {{ticketId}} | THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nYour support request has been successfully registered.\n\nTicket ID: {{ticketId}}\nSubject: {{subject}}\nCategory: {{category}}\nCurrent Status: Open\n\nTrack your ticket under My Support Tickets inside your dashboard.\nExpected Response Time: Approximately 24–48 hours.\n\nRegards,\nTHE IMPERIAL EXPRESS Support Team\ninfo@theimperialexpress.com',
  },
  {
    code: 'TICKET_CREATED_ADMIN',
    name: 'New Support Ticket Alert (Admin)',
    subject: 'New Support Ticket Received – {{ticketId}} | THE IMPERIAL EXPRESS',
    body: 'A new support ticket requires review.\n\nTicket ID: {{ticketId}}\nUser: {{name}} ({{email}})\nCategory: {{category}}\nSubject: {{subject}}\nDescription: {{message}}\n\nOpen Admin Dashboard to assign and respond.',
  },
  {
    code: 'TICKET_STATUS_UPDATED',
    name: 'Support Ticket Status Updated',
    subject: 'Update on Your Support Ticket – {{ticketId}} | THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nThere has been an update to your support request.\n\nTicket ID: {{ticketId}}\nSubject: {{subject}}\nPrevious Status: {{previousStatus}}\nCurrent Status: {{newStatus}}\nLatest Update: {{updateMessage}}\n\nLog in to your portal to view the full conversation.\n\nRegards,\nTHE IMPERIAL EXPRESS Support Team',
  },
  {
    code: 'TICKET_RESOLVED',
    name: 'Support Ticket Resolved',
    subject: 'Support Ticket Resolved – {{ticketId}} | THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nYour support ticket {{ticketId}} has been marked Resolved.\n\nResolution Note: {{updateMessage}}\n\nIf you need further help, you may reopen the ticket from My Support Tickets.',
  },
  {
    code: 'CONTACT_USER',
    name: 'Contact Us Acknowledgement (Visitor)',
    subject: 'Your Enquiry Has Been Successfully Registered – {{enquiryId}} | THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nThank you for contacting THE IMPERIAL EXPRESS.\n\nEnquiry ID: {{enquiryId}}\nSubject: {{subject}}\nCategory: {{category}}\n\nOur team will review your enquiry and contact you shortly.\nSupport: info@theimperialexpress.com',
  },
  {
    code: 'CONTACT_ADMIN',
    name: 'Contact Us Enquiry Alert (Admin)',
    subject: 'New Contact Enquiry Received – {{enquiryId}} | THE IMPERIAL EXPRESS',
    body: 'New Contact Us enquiry received.\n\nEnquiry ID: {{enquiryId}}\nName: {{name}}\nEmail: {{email}}\nMobile: {{phone}}\nCategory: {{category}}\nSubject: {{subject}}\nMessage: {{message}}',
  },
  {
    code: 'RESULT_PUBLISHED',
    name: 'Result Published Notification',
    subject: 'Examination Results Published – {{examTitle}} | THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nResults for {{examTitle}} have been officially published.\n\nPlease sign in to your dashboard to view authorised result details.\nWebsite: https://theimperialexpress.com',
  },
  {
    code: 'ADMIT_CARD_PUBLISHED',
    name: 'Admit Card Published Notification',
    subject: 'Your Admit Card Has Been Released – {{examTitle}} | THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\nAdmit Cards for {{examTitle}} are now available.\n\nPlease sign in to your portal to download the official Admit Card PDF.\nWebsite: https://theimperialexpress.com',
  },
  {
    code: 'CERTIFICATE_AVAILABLE',
    name: 'Certificate Available (Schools Only)',
    subject: 'School Certificates Available – {{examTitle}} | THE IMPERIAL EXPRESS',
    body: 'Dear {{schoolName}},\n\nCertificates for {{examTitle}} are now available in your School Portal.\n\nPlease log in to download authorised certificates.\n(Sent exclusively to registered schools.)',
  },
  {
    code: 'OFFICIAL_ANNOUNCEMENT',
    name: 'Official Announcement / Event',
    subject: '{{title}} | THE IMPERIAL EXPRESS',
    body: 'Dear {{name}},\n\n{{message}}\n\nWebsite: https://theimperialexpress.com\nSupport: info@theimperialexpress.com',
  },
];

/**
 * Additively seeds missing default email templates without ever overwriting
 * existing Super Admin customized templates.
 */
export async function ensureDefaultEmailTemplates() {
  for (const tpl of DEFAULT_EMAIL_TEMPLATES) {
    await prisma.notificationTemplate.upsert({
      where: { code: tpl.code },
      update: {},
      create: {
        code: tpl.code,
        name: tpl.name,
        channel: 'EMAIL',
        subject: tpl.subject,
        body: tpl.body,
        isActive: true,
      },
    });
  }
}
