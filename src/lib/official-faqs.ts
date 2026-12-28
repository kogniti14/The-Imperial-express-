/**
 * Official Frequently Asked Questions — THE IMPERIAL EXPRESS
 * Merit-Based Scholastic Assessment
 *
 * 9 Sections, 57 Verbatim Official FAQs (Q1–Q57) + Important Note.
 * Rendered directly from code so /faq and the support assistant are always
 * complete and accurate regardless of database seeding state, while preserving
 * any additional custom FAQs added via the Admin CMS.
 */

export interface OfficialFaqItem {
  id: string;
  number: number;
  sectionId: string;
  sectionTitle: string;
  category: string;
  question: string;
  answer: string;
  /** Optional structured bullets rendered cleanly below intro paragraph */
  bullets?: string[];
  /** Optional trailing paragraph after bullets */
  afterBullets?: string;
  /** Optional clickable official policy links */
  policyLinks?: Array<{ label: string; href: string }>;
  /** Optional structured official contact block */
  contactBlock?: boolean;
}

export interface OfficialFaqSection {
  id: string;
  number: number;
  title: string;
  shortTitle: string;
}

export const FAQ_SECTIONS: OfficialFaqSection[] = [
  { id: 'general-information', number: 1, title: 'Section 1: General Information', shortTitle: 'General' },
  { id: 'school-registration', number: 2, title: 'Section 2: School Registration', shortTitle: 'School Registration' },
  { id: 'student-registration', number: 3, title: 'Section 3: Student Registration', shortTitle: 'Student Registration' },
  { id: 'assessment-examination', number: 4, title: 'Section 4: Assessment and Examination', shortTitle: 'Assessment & Exam' },
  { id: 'fees-payments', number: 5, title: 'Section 5: Registration Fees and Payments', shortTitle: 'Fees & Payments' },
  { id: 'results-rankings-recognition', number: 6, title: 'Section 6: Results, Rankings and Recognition', shortTitle: 'Results & Awards' },
  { id: 'technical-support', number: 7, title: 'Section 7: Technical Support and Website', shortTitle: 'Technical Support' },
  { id: 'privacy-data-policies', number: 8, title: 'Section 8: Privacy, Data and Policies', shortTitle: 'Privacy & Policies' },
  { id: 'contact-assistance', number: 9, title: 'Section 9: Contact and Assistance', shortTitle: 'Contact' },
];

export const FAQ_IMPORTANT_NOTE =
  'All assessment-related dates, eligibility conditions, examination arrangements, fees, awards, and other operational details will be governed by the latest official announcements and applicable policies published by THE IMPERIAL EXPRESS.';

export const OFFICIAL_FAQS: OfficialFaqItem[] = [
  // Section 1: General Information
  {
    id: 'faq-q1',
    number: 1,
    sectionId: 'general-information',
    sectionTitle: 'Section 1: General Information',
    category: 'General Information',
    question: 'What is THE IMPERIAL EXPRESS – Merit-Based Scholastic Assessment?',
    answer:
      'THE IMPERIAL EXPRESS – Merit-Based Scholastic Assessment is an educational initiative designed to identify, evaluate, and recognise students based on their academic knowledge, logical reasoning, analytical ability, and problem-solving skills.',
  },
  {
    id: 'faq-q2',
    number: 2,
    sectionId: 'general-information',
    sectionTitle: 'Section 1: General Information',
    category: 'General Information',
    question: 'What is the main objective of this assessment?',
    answer:
      'The primary objective is to encourage academic excellence, develop competitive learning skills, identify talented students, and provide recognition to deserving participants.',
  },
  {
    id: 'faq-q3',
    number: 3,
    sectionId: 'general-information',
    sectionTitle: 'Section 1: General Information',
    category: 'General Information',
    question: 'Who can participate in the assessment?',
    answer:
      'Students who meet the eligibility criteria announced for the respective assessment can participate through their registered schools.',
  },
  {
    id: 'faq-q4',
    number: 4,
    sectionId: 'general-information',
    sectionTitle: 'Section 1: General Information',
    category: 'General Information',
    question: 'Can individual students register directly?',
    answer:
      'Registration arrangements will be communicated through the official website. Where school-based registration is applicable, students must complete registration through their respective schools.',
  },
  {
    id: 'faq-q5',
    number: 5,
    sectionId: 'general-information',
    sectionTitle: 'Section 1: General Information',
    category: 'General Information',
    question: 'Is this assessment conducted by a school or an independent organisation?',
    answer:
      'THE IMPERIAL EXPRESS is the assessment initiative responsible for organising and managing the assessment process in coordination with participating schools.',
  },
  {
    id: 'faq-q6',
    number: 6,
    sectionId: 'general-information',
    sectionTitle: 'Section 1: General Information',
    category: 'General Information',
    question: 'Is this assessment a school examination?',
    answer:
      'No. It is a separate merit-based scholastic assessment intended to evaluate students beyond their regular school examinations.',
  },
  {
    id: 'faq-q7',
    number: 7,
    sectionId: 'general-information',
    sectionTitle: 'Section 1: General Information',
    category: 'General Information',
    question: 'What makes this assessment different from regular school examinations?',
    answer:
      'The assessment focuses on knowledge, reasoning, analytical thinking, conceptual understanding, and problem-solving abilities rather than only textbook-based learning.',
  },

  // Section 2: School Registration
  {
    id: 'faq-q8',
    number: 8,
    sectionId: 'school-registration',
    sectionTitle: 'Section 2: School Registration',
    category: 'School Registration',
    question: 'How can a school register for the assessment?',
    answer:
      'Schools can visit the official website and complete the School Registration Form by submitting the required institutional details and documents.',
  },
  {
    id: 'faq-q9',
    number: 9,
    sectionId: 'school-registration',
    sectionTitle: 'Section 2: School Registration',
    category: 'School Registration',
    question: 'What information is required during school registration?',
    answer: 'Schools may be required to provide:',
    bullets: [
      'Official school name',
      'School address and contact details',
      'School UDISE Code',
      'School recognition or registration details',
      'Principal or authorised representative details',
      'School logo',
      'School building photographs',
      'Other documents requested in the registration form',
    ],
  },
  {
    id: 'faq-q10',
    number: 10,
    sectionId: 'school-registration',
    sectionTitle: 'Section 2: School Registration',
    category: 'School Registration',
    question: 'Is the UDISE Code mandatory?',
    answer:
      'Yes. Where requested in the registration form, the school must provide its valid 11-digit UDISE Code for institutional identification and verification.',
  },
  {
    id: 'faq-q11',
    number: 11,
    sectionId: 'school-registration',
    sectionTitle: 'Section 2: School Registration',
    category: 'School Registration',
    question: 'Why are school photographs required?',
    answer:
      'School photographs help the assessment administration team verify the institution and maintain reliable institutional records.',
  },
  {
    id: 'faq-q12',
    number: 12,
    sectionId: 'school-registration',
    sectionTitle: 'Section 2: School Registration',
    category: 'School Registration',
    question: 'Which school photographs must be uploaded?',
    answer: 'The mandatory photographs may include:',
    bullets: [
      'School building exterior',
      'School entrance or name board',
      'At least two classroom photographs',
    ],
    afterBullets:
      'Additional photographs of laboratories, libraries, playgrounds, and other facilities may also be submitted where applicable.',
  },
  {
    id: 'faq-q13',
    number: 13,
    sectionId: 'school-registration',
    sectionTitle: 'Section 2: School Registration',
    category: 'School Registration',
    question: 'Is uploading the school logo mandatory?',
    answer:
      'Yes. Schools must upload their official logo wherever required. The approved logo may be used on relevant student documents, admit cards, certificates, and other official records.',
  },
  {
    id: 'faq-q14',
    number: 14,
    sectionId: 'school-registration',
    sectionTitle: 'Section 2: School Registration',
    category: 'School Registration',
    question: 'Can a school update its registration details later?',
    answer:
      'Schools may request changes to their registration details through the available account or by contacting the official support team. Certain changes may require administrative verification.',
  },
  {
    id: 'faq-q15',
    number: 15,
    sectionId: 'school-registration',
    sectionTitle: 'Section 2: School Registration',
    category: 'School Registration',
    question: 'How will a school know whether its registration has been approved?',
    answer:
      'The school can check its registration status through the website or receive an update through its registered contact details, subject to the available notification system.',
  },

  // Section 3: Student Registration
  {
    id: 'faq-q16',
    number: 16,
    sectionId: 'student-registration',
    sectionTitle: 'Section 3: Student Registration',
    category: 'Student Registration',
    question: 'How can students register for the assessment?',
    answer:
      'Eligible students can register through their participating school or the registration method officially announced on the website.',
  },
  {
    id: 'faq-q17',
    number: 17,
    sectionId: 'student-registration',
    sectionTitle: 'Section 3: Student Registration',
    category: 'Student Registration',
    question: 'What details are required for student registration?',
    answer: 'Students may be required to provide:',
    bullets: [
      'Full name',
      'Class and section',
      'Date of birth',
      'Gender, where required',
      'Parent or guardian details',
      'School details',
      'Contact information',
      'Passport-size photograph',
      'Other information requested in the registration form',
    ],
  },
  {
    id: 'faq-q18',
    number: 18,
    sectionId: 'student-registration',
    sectionTitle: 'Section 3: Student Registration',
    category: 'Student Registration',
    question: 'Is a student photograph mandatory?',
    answer:
      'Yes. A recent passport-size photograph is required wherever specified in the registration form. The photograph must meet the file format and size requirements displayed on the website.',
  },
  {
    id: 'faq-q19',
    number: 19,
    sectionId: 'student-registration',
    sectionTitle: 'Section 3: Student Registration',
    category: 'Student Registration',
    question: 'Can a student change their photograph after registration?',
    answer:
      'A photograph correction or replacement may be requested through the school or support team. Changes may be subject to verification and administrative approval.',
  },
  {
    id: 'faq-q20',
    number: 20,
    sectionId: 'student-registration',
    sectionTitle: 'Section 3: Student Registration',
    category: 'Student Registration',
    question: 'Can a student edit registration details after submission?',
    answer:
      'Students or authorised school representatives may request corrections. Changes to important information may require verification before approval.',
  },
  {
    id: 'faq-q21',
    number: 21,
    sectionId: 'student-registration',
    sectionTitle: 'Section 3: Student Registration',
    category: 'Student Registration',
    question: 'Will every registered student receive a Student ID?',
    answer:
      'A unique Student ID may be generated for successfully registered students. It can be used for identification and accessing relevant assessment-related services.',
  },
  {
    id: 'faq-q22',
    number: 22,
    sectionId: 'student-registration',
    sectionTitle: 'Section 3: Student Registration',
    category: 'Student Registration',
    question: 'Can a student participate without school verification?',
    answer:
      "Where school verification is mandatory, the student's registration must be associated with a verified participating school before final approval.",
  },

  // Section 4: Assessment and Examination
  {
    id: 'faq-q23',
    number: 23,
    sectionId: 'assessment-examination',
    sectionTitle: 'Section 4: Assessment and Examination',
    category: 'Assessment and Examination',
    question: 'What subjects are covered in the assessment?',
    answer: 'The assessment may include subjects and skill areas such as:',
    bullets: [
      'Mathematics',
      'Science',
      'English',
      'General Knowledge',
      'Logical Reasoning',
      'Analytical and Problem-Solving Skills',
    ],
    afterBullets: 'The exact subjects and syllabus will be communicated through the official assessment guidelines.',
  },
  {
    id: 'faq-q24',
    number: 24,
    sectionId: 'assessment-examination',
    sectionTitle: 'Section 4: Assessment and Examination',
    category: 'Assessment and Examination',
    question: 'What is the examination pattern?',
    answer:
      'The examination pattern, number of questions, marks distribution, duration, and section-wise structure will be announced through the official website or assessment instructions.',
  },
  {
    id: 'faq-q25',
    number: 25,
    sectionId: 'assessment-examination',
    sectionTitle: 'Section 4: Assessment and Examination',
    category: 'Assessment and Examination',
    question: 'Will the assessment contain multiple-choice questions?',
    answer:
      'The assessment may include multiple-choice questions and other question formats, depending on the officially announced examination pattern.',
  },
  {
    id: 'faq-q26',
    number: 26,
    sectionId: 'assessment-examination',
    sectionTitle: 'Section 4: Assessment and Examination',
    category: 'Assessment and Examination',
    question: 'How can students prepare for the assessment?',
    answer:
      'Students should revise their academic syllabus, practise logical reasoning, improve conceptual understanding, solve sample questions, and attend preparation sessions wherever available.',
  },
  {
    id: 'faq-q27',
    number: 27,
    sectionId: 'assessment-examination',
    sectionTitle: 'Section 4: Assessment and Examination',
    category: 'Assessment and Examination',
    question: 'Will study material or practice questions be provided?',
    answer:
      'Preparation material, practice sets, sample questions, and learning resources may be provided through official communication or the website, depending on availability.',
  },
  {
    id: 'faq-q28',
    number: 28,
    sectionId: 'assessment-examination',
    sectionTitle: 'Section 4: Assessment and Examination',
    category: 'Assessment and Examination',
    question: 'Will online classes or preparation sessions be conducted?',
    answer:
      'Online preparation sessions may be organised to help students understand important topics and improve their assessment readiness. Details will be communicated through official channels.',
  },
  {
    id: 'faq-q29',
    number: 29,
    sectionId: 'assessment-examination',
    sectionTitle: 'Section 4: Assessment and Examination',
    category: 'Assessment and Examination',
    question: 'What happens if a student is unable to attend the examination?',
    answer:
      'Students should immediately inform their school or the assessment support team. Any request for rescheduling or alternative arrangements will be considered according to the applicable assessment rules.',
  },
  {
    id: 'faq-q30',
    number: 30,
    sectionId: 'assessment-examination',
    sectionTitle: 'Section 4: Assessment and Examination',
    category: 'Assessment and Examination',
    question: 'Are electronic devices allowed during the examination?',
    answer:
      'Electronic devices and other materials are permitted only if expressly allowed in the official examination instructions. Students must follow all examination rules.',
  },

  // Section 5: Registration Fees and Payments
  {
    id: 'faq-q31',
    number: 31,
    sectionId: 'fees-payments',
    sectionTitle: 'Section 5: Registration Fees and Payments',
    category: 'Registration Fees and Payments',
    question: 'Is there any registration fee?',
    answer:
      'If a registration or participation fee is applicable, the amount and payment instructions will be displayed on the official website or communicated through authorised school representatives.',
  },
  {
    id: 'faq-q32',
    number: 32,
    sectionId: 'fees-payments',
    sectionTitle: 'Section 5: Registration Fees and Payments',
    category: 'Registration Fees and Payments',
    question: 'How can the registration fee be paid?',
    answer:
      'Where online payment is enabled, participants may pay through the available payment methods displayed on the website.',
  },
  {
    id: 'faq-q33',
    number: 33,
    sectionId: 'fees-payments',
    sectionTitle: 'Section 5: Registration Fees and Payments',
    category: 'Registration Fees and Payments',
    question: 'How can I confirm whether my payment was successful?',
    answer:
      'After successful payment, the website may generate a payment confirmation or registration acknowledgement. Participants should retain the transaction reference for future communication.',
  },
  {
    id: 'faq-q34',
    number: 34,
    sectionId: 'fees-payments',
    sectionTitle: 'Section 5: Registration Fees and Payments',
    category: 'Registration Fees and Payments',
    question: 'What should I do if money is deducted but registration is not confirmed?',
    answer:
      'Please wait for the payment status to update. If the registration is still not confirmed, contact the support team with the transaction reference, payment date, and registered details.',
  },
  {
    id: 'faq-q35',
    number: 35,
    sectionId: 'fees-payments',
    sectionTitle: 'Section 5: Registration Fees and Payments',
    category: 'Registration Fees and Payments',
    question: 'Is the registration fee refundable?',
    answer:
      'Refunds are governed by the published Refund and Cancellation Policy. Eligibility depends on the circumstances, including duplicate payments, failed transactions, cancellation by the organisation, and applicable legal requirements.',
    policyLinks: [{ label: 'Refund and Cancellation Policy', href: '/refund-policy' }],
  },
  {
    id: 'faq-q36',
    number: 36,
    sectionId: 'fees-payments',
    sectionTitle: 'Section 5: Registration Fees and Payments',
    category: 'Registration Fees and Payments',
    question: 'Can I transfer my registration fee to another student?',
    answer:
      'Registration fees and registrations are generally non-transferable unless an exception is expressly approved by the assessment administration.',
  },

  // Section 6: Results, Rankings and Recognition
  {
    id: 'faq-q37',
    number: 37,
    sectionId: 'results-rankings-recognition',
    sectionTitle: 'Section 6: Results, Rankings and Recognition',
    category: 'Results, Rankings and Recognition',
    question: 'When will the assessment results be announced?',
    answer:
      'The result declaration schedule will be communicated through the official website and other authorised communication channels.',
  },
  {
    id: 'faq-q38',
    number: 38,
    sectionId: 'results-rankings-recognition',
    sectionTitle: 'Section 6: Results, Rankings and Recognition',
    category: 'Results, Rankings and Recognition',
    question: 'How can students check their results?',
    answer:
      'Students may check their results through the official website using the login credentials, Student ID, or other verification details made available for result access.',
  },
  {
    id: 'faq-q39',
    number: 39,
    sectionId: 'results-rankings-recognition',
    sectionTitle: 'Section 6: Results, Rankings and Recognition',
    category: 'Results, Rankings and Recognition',
    question: 'Will students receive a merit ranking?',
    answer:
      'Merit rankings may be prepared based on the approved evaluation criteria, marks obtained, and applicable tie-breaking rules.',
  },
  {
    id: 'faq-q40',
    number: 40,
    sectionId: 'results-rankings-recognition',
    sectionTitle: 'Section 6: Results, Rankings and Recognition',
    category: 'Results, Rankings and Recognition',
    question: 'How will ties between students be resolved?',
    answer:
      'Tie-breaking decisions will follow the official assessment rules. These may consider specified subject-wise performance or other predefined evaluation criteria.',
  },
  {
    id: 'faq-q41',
    number: 41,
    sectionId: 'results-rankings-recognition',
    sectionTitle: 'Section 6: Results, Rankings and Recognition',
    category: 'Results, Rankings and Recognition',
    question: 'Will students receive certificates?',
    answer:
      'Eligible students may receive certificates or other forms of recognition according to their performance and the official award criteria.',
  },
  {
    id: 'faq-q42',
    number: 42,
    sectionId: 'results-rankings-recognition',
    sectionTitle: 'Section 6: Results, Rankings and Recognition',
    category: 'Results, Rankings and Recognition',
    question: 'Will top-performing students receive awards or prizes?',
    answer:
      'Awards, prizes, and recognition may be provided to deserving students according to the categories and criteria announced by THE IMPERIAL EXPRESS.',
  },
  {
    id: 'faq-q43',
    number: 43,
    sectionId: 'results-rankings-recognition',
    sectionTitle: 'Section 6: Results, Rankings and Recognition',
    category: 'Results, Rankings and Recognition',
    question: 'Can students download their certificates online?',
    answer:
      'Where digital certificate facilities are available, eligible students may download their certificates through the official website.',
  },
  {
    id: 'faq-q44',
    number: 44,
    sectionId: 'results-rankings-recognition',
    sectionTitle: 'Section 6: Results, Rankings and Recognition',
    category: 'Results, Rankings and Recognition',
    question: 'What should I do if there is an error in my result or certificate?',
    answer:
      'Contact the official support team with your Student ID, school details, and a description of the error. The request will be reviewed and corrected where appropriate.',
  },

  // Section 7: Technical Support and Website
  {
    id: 'faq-q45',
    number: 45,
    sectionId: 'technical-support',
    sectionTitle: 'Section 7: Technical Support and Website',
    category: 'Technical Support and Website',
    question: 'What should I do if I cannot register on the website?',
    answer:
      'Check your internet connection, ensure all mandatory fields are completed, and verify that uploaded documents meet the specified requirements. If the problem continues, contact the support team.',
  },
  {
    id: 'faq-q46',
    number: 46,
    sectionId: 'technical-support',
    sectionTitle: 'Section 7: Technical Support and Website',
    category: 'Technical Support and Website',
    question: 'What if I forget my login password?',
    answer:
      'Use the Forgot Password option, if available, and follow the instructions to reset your password through the registered contact details.',
  },
  {
    id: 'faq-q47',
    number: 47,
    sectionId: 'technical-support',
    sectionTitle: 'Section 7: Technical Support and Website',
    category: 'Technical Support and Website',
    question: 'What should I do if the website is not working properly?',
    answer:
      'Refresh the page, try another browser, clear the browser cache, or check your internet connection. If the issue persists, report it to the support team with a screenshot and description.',
  },
  {
    id: 'faq-q48',
    number: 48,
    sectionId: 'technical-support',
    sectionTitle: 'Section 7: Technical Support and Website',
    category: 'Technical Support and Website',
    question: 'How can I raise a technical support request?',
    answer:
      'You can contact the official support team through the contact details provided on the website. If an online support or ticket system is available, you may submit your issue through that facility.',
  },

  // Section 8: Privacy, Data and Policies
  {
    id: 'faq-q49',
    number: 49,
    sectionId: 'privacy-data-policies',
    sectionTitle: 'Section 8: Privacy, Data and Policies',
    category: 'Privacy, Data and Policies',
    question: "Is students' personal information kept secure?",
    answer:
      'THE IMPERIAL EXPRESS takes reasonable technical and organisational measures to protect personal information against unauthorised access, misuse, alteration, or disclosure, in accordance with applicable laws and its published policies.',
  },
  {
    id: 'faq-q50',
    number: 50,
    sectionId: 'privacy-data-policies',
    sectionTitle: 'Section 8: Privacy, Data and Policies',
    category: 'Privacy, Data and Policies',
    question: 'Why does the website collect student and school information?',
    answer:
      'Information is collected for registration, verification, assessment administration, communication, result preparation, certificate generation, and other legitimate assessment-related purposes described in the Privacy Policy.',
  },
  {
    id: 'faq-q51',
    number: 51,
    sectionId: 'privacy-data-policies',
    sectionTitle: 'Section 8: Privacy, Data and Policies',
    category: 'Privacy, Data and Policies',
    question: 'Will student information be shared with third parties?',
    answer:
      'Personal information may be shared with authorised service providers, participating institutions, or other parties where necessary for legitimate operational purposes or where required by law, subject to the published Privacy Policy.',
  },
  {
    id: 'faq-q52',
    number: 52,
    sectionId: 'privacy-data-policies',
    sectionTitle: 'Section 8: Privacy, Data and Policies',
    category: 'Privacy, Data and Policies',
    question: "Will students' names or photographs be published publicly?",
    answer:
      'Certain information, such as names, school details, rankings, or photographs, may be published for assessment-related recognition only where permitted by the applicable policies and required consent has been obtained. Promotional use of photographs requires separate consent where applicable.',
  },
  {
    id: 'faq-q53',
    number: 53,
    sectionId: 'privacy-data-policies',
    sectionTitle: 'Section 8: Privacy, Data and Policies',
    category: 'Privacy, Data and Policies',
    question: 'How can parents or students request correction of personal information?',
    answer:
      'Parents, guardians, or authorised representatives may contact the support team with the relevant Student ID and correction request. Identity and authority may be verified before changes are made.',
  },
  {
    id: 'faq-q54',
    number: 54,
    sectionId: 'privacy-data-policies',
    sectionTitle: 'Section 8: Privacy, Data and Policies',
    category: 'Privacy, Data and Policies',
    question: 'Where can I read the official policies?',
    answer: 'The official policies are available through the website:',
    policyLinks: [
      { label: 'Terms and Conditions', href: '/terms' },
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Refund and Cancellation Policy', href: '/refund-policy' },
      { label: 'Data Protection and Information Security Policy', href: '/data-protection' },
    ],
    afterBullets: 'Participants and authorised representatives should read the applicable policies before completing registration.',
  },

  // Section 9: Contact and Assistance
  {
    id: 'faq-q55',
    number: 55,
    sectionId: 'contact-assistance',
    sectionTitle: 'Section 9: Contact and Assistance',
    category: 'Contact and Assistance',
    question: 'How can schools contact THE IMPERIAL EXPRESS?',
    answer: 'Schools can contact the official team through the email address or phone number listed below.',
  },
  {
    id: 'faq-q56',
    number: 56,
    sectionId: 'contact-assistance',
    sectionTitle: 'Section 9: Contact and Assistance',
    category: 'Contact and Assistance',
    question: 'Whom should parents contact for assistance?',
    answer:
      'Parents and guardians can contact the support team for registration, examination, payment, result, certificate, and other assessment-related queries.',
  },
  {
    id: 'faq-q57',
    number: 57,
    sectionId: 'contact-assistance',
    sectionTitle: 'Section 9: Contact and Assistance',
    category: 'Contact and Assistance',
    question: 'What are the official contact details?',
    answer:
      'THE IMPERIAL EXPRESS – Merit-Based Scholastic Assessment\nEmail: info@theimperialexpress.com\nPhone: +91 9217106881\nAddress: Greater Noida West, Uttar Pradesh – 201306\nWebsite: https://theimperialexpress.com',
    contactBlock: true,
    afterBullets:
      "For assistance, please mention the student's name, Student ID (if available), school name, and a clear description of your query.",
  },
];

/** Flatten an official FAQ into a clean plain-text answer (for assistant, SEO JSON-LD, and homepage preview). */
export function getFaqPlainText(faq: OfficialFaqItem): string {
  const parts: string[] = [faq.answer];
  if (faq.bullets?.length) {
    parts.push(faq.bullets.map((b) => `• ${b}`).join('\n'));
  }
  if (faq.policyLinks?.length && !faq.contactBlock && faq.id === 'faq-q54') {
    parts.push(faq.policyLinks.map((l) => `• ${l.label}`).join('\n'));
  }
  if (faq.afterBullets) {
    parts.push(faq.afterBullets);
  }
  return parts.join('\n\n');
}

/** Curated 6 FAQs shown on the homepage preview strip. */
export const HOMEPAGE_FEATURED_FAQ_IDS = [
  'faq-q1',
  'faq-q3',
  'faq-q10',
  'faq-q13',
  'faq-q18',
  'faq-q38',
];
