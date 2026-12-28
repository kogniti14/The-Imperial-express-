export const OFFICIAL_POLICY_META = {
  version: '2026-12-28',
  effectiveDate: '28 December 2026',
  operator: 'THE IMPERIAL EXPRESS',
  programme: 'Merit-Based Scholastic Assessment 2027',
  phone: '+91 9217106881',
  email: 'info@theimperialexpress.com',
  address: 'Greater Noida West, Uttar Pradesh – 201306',
  intro:
    'These policies govern access to and use of the THE IMPERIAL EXPRESS website, registration services, educational assessment programmes, examination facilities, results, certificates and other associated services. By accessing the website, creating an account, registering a school or student, or using any of the services, the user agrees to comply with the applicable provisions of these policies.',
} as const;

export interface PolicyBlock {
  type: 'p' | 'ul' | 'note';
  text?: string;
  items?: string[];
  subheading?: string;
}

export interface PolicySection {
  number: string;
  title: string;
  blocks: PolicyBlock[];
}

export interface OfficialPolicyDoc {
  key: 'terms' | 'privacy' | 'refund-policy' | 'data-protection';
  href: string;
  shortTitle: string;
  title: string;
  badge: string;
  subtitle: string;
  sections: PolicySection[];
}

const CONTACT_BLOCK = (extraIntro?: string): PolicyBlock[] => [
  ...(extraIntro ? [{ type: 'p' as const, text: extraIntro }] : []),
  {
    type: 'ul',
    items: [
      `Organisation: ${OFFICIAL_POLICY_META.operator}`,
      `Email: ${OFFICIAL_POLICY_META.email}`,
      `Phone: ${OFFICIAL_POLICY_META.phone}`,
      `Address: ${OFFICIAL_POLICY_META.address}`,
    ],
  },
];

export const OFFICIAL_POLICIES: Record<OfficialPolicyDoc['key'], OfficialPolicyDoc> = {
  terms: {
    key: 'terms',
    href: '/terms',
    shortTitle: 'Terms & Conditions',
    title: 'Terms and Conditions',
    badge: 'Policy 1 of 4 • Official Legal Terms',
    subtitle:
      'Governing access to and use of THE IMPERIAL EXPRESS website, registrations, assessments, results, certificates, and related educational services.',
    sections: [
      {
        number: '1',
        title: 'Acceptance of Terms',
        blocks: [
          { type: 'p', text: 'These Terms and Conditions constitute the terms governing the relationship between THE IMPERIAL EXPRESS and every person or institution accessing or using its website and services.' },
          { type: 'p', text: 'Users must read and understand these Terms and Conditions before proceeding.' },
          { type: 'p', text: 'For registration, users must provide their express acceptance through the designated, unchecked-by-default acceptance checkbox. Registration will not be processed unless the required acceptance is recorded.' },
          { type: 'p', text: 'Where a student is below eighteen years of age, the parent or lawful guardian must provide the required permission and consent in accordance with applicable law.' },
        ],
      },
      {
        number: '2',
        title: 'Definitions',
        blocks: [
          { type: 'p', text: 'For the purpose of these policies:' },
          {
            type: 'ul',
            items: [
              '"THE IMPERIAL EXPRESS", "Organisation", "we", "our" or "us" means the operator of the THE IMPERIAL EXPRESS website and assessment programme.',
              '"Website" means the official website and associated digital platforms operated by THE IMPERIAL EXPRESS.',
              '"User" means any visitor, student, parent, guardian, school, teacher, administrator or other person using the services.',
              '"Student" means an individual registered for an assessment.',
              '"School" means an educational institution registered on the platform.',
              '"Assessment" means any examination, test, competition, merit-based assessment or educational programme conducted by THE IMPERIAL EXPRESS.',
              '"Services" includes registration, examination, attendance, result publication, merit lists, certificates and related educational services.',
            ],
          },
        ],
      },
      {
        number: '3',
        title: 'Eligibility and Authority',
        blocks: [
          {
            type: 'ul',
            items: [
              'Students must satisfy the eligibility conditions announced for the relevant assessment.',
              'A school representative registering an institution must be authorised to act on behalf of that institution.',
              'Parents or lawful guardians are responsible for providing the required consent for students below eighteen years of age.',
              'THE IMPERIAL EXPRESS may request additional documents to verify identity, age, school affiliation or eligibility.',
              'Registration may be suspended or rejected where material information is incomplete, misleading, false or unverifiable.',
            ],
          },
        ],
      },
      {
        number: '4',
        title: 'Registration and Accuracy of Information',
        blocks: [
          { type: 'p', text: 'Users must provide accurate, complete and current information. This may include:' },
          {
            type: 'ul',
            items: [
              'Student name and date of birth.',
              'Parent or guardian details.',
              'School name and institutional information.',
              'Contact number and email address.',
              'Passport-size photograph.',
              'School logo and institutional photographs.',
              'Required identity, eligibility or supporting documents.',
            ],
          },
          { type: 'p', text: 'The user or authorised school representative is responsible for checking the information before submission.' },
          { type: 'p', text: 'THE IMPERIAL EXPRESS shall not be responsible for errors arising from incorrect information supplied by the user, except to the extent liability cannot lawfully be excluded.' },
        ],
      },
      {
        number: '5',
        title: 'School Registration and Verification',
        blocks: [
          {
            type: 'ul',
            items: [
              'Schools must provide genuine institutional details.',
              'UDISE codes, recognition details and other institutional credentials must be accurate.',
              'School photographs, logos and supporting documents must relate to the institution being registered.',
              'Submission of an application does not guarantee approval.',
              'THE IMPERIAL EXPRESS may verify submitted information directly or through appropriate verification methods.',
              'Applications may be kept pending, rejected or suspended if verification is unsuccessful.',
              "A school must not submit another institution's logo, documents or credentials without lawful authority.",
            ],
          },
        ],
      },
      {
        number: '6',
        title: 'Student Registration',
        blocks: [
          {
            type: 'ul',
            items: [
              'A student registration must be completed using genuine and accurate information.',
              'The uploaded photograph must clearly identify the student and comply with the prescribed file requirements.',
              'Parent or guardian details must be genuine.',
              'Duplicate, fraudulent or unauthorised registrations may be rejected.',
              'Registration is considered complete only after successful submission and any required payment or verification.',
              'An application acknowledgement is not necessarily confirmation of final eligibility.',
            ],
          },
        ],
      },
      {
        number: '7',
        title: 'Examination Rules and Conduct',
        blocks: [
          { type: 'p', text: 'Students must:' },
          {
            type: 'ul',
            items: [
              'Follow all examination instructions.',
              'Join or report at the announced time.',
              'Maintain appropriate conduct.',
              'Avoid cheating, impersonation or unauthorised assistance.',
              'Avoid using prohibited materials or devices.',
              'Not share examination questions, answer keys or confidential assessment material without permission.',
              'Follow instructions issued by authorised examination personnel.',
            ],
          },
          { type: 'p', text: 'THE IMPERIAL EXPRESS may investigate suspected examination misconduct and, after appropriate review, take proportionate action, including:' },
          {
            type: 'ul',
            items: [
              'Issuing a warning.',
              'Withholding a result pending investigation.',
              'Cancelling an examination attempt where misconduct is established.',
              'Invalidating a result obtained through proven unfair means.',
              'Disqualifying a student from the relevant assessment.',
              'Suspending an account in serious or repeated cases.',
            ],
          },
          { type: 'p', text: 'Where reasonably practicable, the affected student or guardian will be informed of the concern and given an opportunity to respond before a final adverse decision.' },
        ],
      },
      {
        number: '8',
        title: 'Examination Schedule and Changes',
        blocks: [
          { type: 'p', text: 'THE IMPERIAL EXPRESS may modify examination dates, timings, format, syllabus, eligibility conditions or examination arrangements where reasonably necessary. Reasons may include:' },
          {
            type: 'ul',
            items: [
              'Administrative requirements.',
              'Technical failures.',
              'Security concerns.',
              'Government restrictions.',
              'Unforeseen circumstances.',
              'Force majeure events.',
            ],
          },
          { type: 'p', text: 'Material changes will be communicated through available official communication channels.' },
          { type: 'p', text: 'Where an examination is cancelled or materially changed, the applicable refund, rescheduling or alternative-arrangement provisions in the Refund and Cancellation Policy will apply.' },
        ],
      },
      {
        number: '9',
        title: 'Results, Merit Lists and Certificates',
        blocks: [
          {
            type: 'ul',
            items: [
              'Results will be prepared using the assessment and evaluation process announced for the relevant examination.',
              'Merit lists will be based on the applicable scoring and tie-breaking rules.',
              'THE IMPERIAL EXPRESS may correct clerical, technical or calculation errors discovered after publication.',
              'Certificates are issued subject to successful verification of student details and eligibility.',
              'A certificate must not be altered, forged, duplicated for fraudulent purposes or misrepresented.',
              'Publication of a result or certificate does not authorise any person to falsely claim affiliation, employment or endorsement by THE IMPERIAL EXPRESS.',
              'Any challenge to a result must be submitted through the official support channel within the announced review period, if one is provided.',
            ],
          },
        ],
      },
      {
        number: '10',
        title: 'Fees and Payments',
        blocks: [
          {
            type: 'ul',
            items: [
              'Applicable registration or assessment fees will be displayed before payment.',
              'Users must verify the amount and registration details before completing a transaction.',
              'Payments must be made only through authorised payment methods displayed on the official website.',
              'Payment confirmation is subject to confirmation by the payment gateway or financial institution.',
              'Users must not share passwords, one-time passwords, payment credentials or confidential banking information with unauthorised persons.',
              'A payment receipt or transaction reference should be retained for future correspondence.',
              'Refunds, where legally or contractually due, will be processed under the Refund and Cancellation Policy.',
            ],
          },
        ],
      },
      {
        number: '11',
        title: 'Prohibited Activities',
        blocks: [
          { type: 'p', text: 'Users must not:' },
          {
            type: 'ul',
            items: [
              'Attempt unauthorised access to the website, database or administration panel.',
              'Introduce malware, malicious scripts or harmful files.',
              'Manipulate marks, attendance, results or certificates.',
              "Access or disclose another student's confidential information.",
              'Impersonate students, parents, teachers or school representatives.',
              'Submit forged or misleading documents.',
              'Copy, reproduce, sell or distribute confidential examination material.',
              'Interfere with website operations or security controls.',
              'Use the platform for unlawful, abusive, fraudulent or misleading activities.',
            ],
          },
          { type: 'p', text: 'THE IMPERIAL EXPRESS may investigate suspected violations and take proportionate legal or administrative action.' },
        ],
      },
      {
        number: '12',
        title: 'Intellectual Property',
        blocks: [
          { type: 'p', text: "Unless otherwise stated, the website's name, logo, branding, text, assessment content, question papers, designs, graphics, software, databases and other original materials are owned by or lawfully licensed to THE IMPERIAL EXPRESS." },
          { type: 'p', text: 'Users may not reproduce, modify, distribute, commercially exploit or publicly display protected material without prior written permission, except where permitted by applicable law.' },
          { type: 'p', text: 'School logos and third-party materials remain the property of their respective owners. Their submission does not transfer ownership to THE IMPERIAL EXPRESS.' },
        ],
      },
      {
        number: '13',
        title: 'User-Submitted Content and Permissions',
        blocks: [
          { type: 'p', text: 'By submitting photographs, school logos, institutional photographs or documents, the user or authorised representative confirms that:' },
          {
            type: 'ul',
            items: [
              'They have the necessary rights and authority to submit the material.',
              'The material is genuine and not knowingly misleading.',
              "Its submission does not unlawfully infringe another person's rights.",
            ],
          },
          { type: 'p', text: 'The user grants THE IMPERIAL EXPRESS a limited, non-exclusive permission to store, display, reproduce and process the submitted material only for legitimate registration, verification, examination, identification, result, certificate, administration and related operational purposes.' },
          { type: 'p', text: "Public promotional use of an identifiable student's photograph or other personal information requires a separate appropriate permission where required by law." },
        ],
      },
      {
        number: '14',
        title: 'Third-Party Services',
        blocks: [
          { type: 'p', text: 'The website may use third-party services, including payment gateways, hosting providers, email services, analytics providers and advertising services.' },
          { type: 'p', text: 'These services may be subject to their own terms and privacy policies. THE IMPERIAL EXPRESS will take reasonable steps to use appropriate service providers and protect information shared with them.' },
          { type: 'p', text: 'THE IMPERIAL EXPRESS is not responsible for independent third-party actions beyond its reasonable control, except where liability arises under applicable law or from its own breach of duty.' },
        ],
      },
      {
        number: '15',
        title: 'Suspension and Termination',
        blocks: [
          { type: 'p', text: 'THE IMPERIAL EXPRESS may restrict, suspend or terminate access where:' },
          {
            type: 'ul',
            items: [
              'A user materially breaches these policies.',
              'Fraud or impersonation is reasonably suspected.',
              'Unauthorised access or misuse occurs.',
              'A user submits forged or materially false documents.',
              'Continued access creates a genuine security, legal or operational risk.',
            ],
          },
          { type: 'p', text: 'Where appropriate, notice and an opportunity to respond will be provided.' },
          { type: 'p', text: 'Suspension or termination will not extinguish rights or obligations that accrued before the action.' },
        ],
      },
      {
        number: '16',
        title: 'Disclaimer and Limitation of Liability',
        blocks: [
          { type: 'p', text: 'The website and services are provided with reasonable care and skill. However, uninterrupted or error-free availability cannot be guaranteed. THE IMPERIAL EXPRESS does not guarantee:' },
          {
            type: 'ul',
            items: [
              'Continuous availability of the website.',
              'Uninterrupted access during maintenance or technical incidents.',
              'A particular examination result, rank or award.',
              'Acceptance of a registration that does not satisfy eligibility requirements.',
              'The availability of third-party networks, hosting or payment services.',
            ],
          },
          { type: 'p', text: 'To the maximum extent permitted by applicable law, THE IMPERIAL EXPRESS will not be liable for indirect or consequential losses arising from events outside its reasonable control.' },
          { type: 'p', text: 'Nothing in these Terms excludes or limits liability for fraud, wilful misconduct, negligence where exclusion is prohibited, breach of statutory obligations, or any other liability that cannot legally be excluded.' },
        ],
      },
      {
        number: '17',
        title: 'Indemnity',
        blocks: [
          { type: 'p', text: "To the extent permitted by law, a user may be responsible for direct losses, costs or claims arising from that user's fraud, wilful misconduct, infringement of third-party rights or material breach of these Terms." },
          { type: 'p', text: "This provision does not require a consumer or student to indemnify THE IMPERIAL EXPRESS for the organisation's own unlawful conduct or negligence." },
        ],
      },
      {
        number: '18',
        title: 'Force Majeure',
        blocks: [
          { type: 'p', text: 'THE IMPERIAL EXPRESS will not be treated as being in breach solely because performance is delayed or prevented by events beyond its reasonable control, including natural disasters, severe network failures, government restrictions, public emergencies, civil disturbances or other comparable events.' },
          { type: 'p', text: 'Reasonable efforts will be made to notify affected users and provide rescheduling or other appropriate arrangements.' },
        ],
      },
      {
        number: '19',
        title: 'Governing Law and Jurisdiction',
        blocks: [
          { type: 'p', text: 'These Terms shall be governed by the laws of India.' },
          { type: 'p', text: 'Subject to mandatory consumer protection laws and the jurisdiction of competent statutory authorities and consumer commissions, disputes shall be brought before courts of competent jurisdiction at the appropriate place in Uttar Pradesh.' },
          { type: 'p', text: "Nothing in this clause restricts a consumer's statutory right to approach a competent consumer commission or other legally authorised forum." },
        ],
      },
      {
        number: '20',
        title: 'Changes to Terms',
        blocks: [
          { type: 'p', text: 'THE IMPERIAL EXPRESS may update these Terms to reflect changes in law, services, technology or operational requirements.' },
          { type: 'p', text: 'Updated versions will be published on the website with a revised effective date. Where a material change requires renewed consent, users will be asked to provide fresh acceptance.' },
        ],
      },
      {
        number: '21',
        title: 'Contact',
        blocks: CONTACT_BLOCK('For questions, complaints or requests relating to these Terms:'),
      },
    ],
  },

  privacy: {
    key: 'privacy',
    href: '/privacy',
    shortTitle: 'Privacy Policy',
    title: 'Privacy Policy',
    badge: 'Policy 2 of 4 • Privacy & Children’s Data',
    subtitle:
      'Explaining how personal information of students, parents, guardians, schools, teachers, and visitors is collected, used, protected, and governed.',
    sections: [
      {
        number: '1',
        title: 'Introduction',
        blocks: [
          { type: 'p', text: 'THE IMPERIAL EXPRESS respects the privacy of students, parents, guardians, schools, teachers and website visitors.' },
          { type: 'p', text: 'This Privacy Policy explains what personal information may be collected, why it is collected, how it is used, with whom it may be shared, how it is protected and what rights users may exercise under applicable law.' },
          { type: 'p', text: 'This Policy should be read with the Data Protection Policy.' },
        ],
      },
      {
        number: '2',
        title: 'Information We Collect',
        blocks: [
          { type: 'p', text: 'Depending on the service used, we may collect the following information.' },
          {
            type: 'ul',
            subheading: 'A. Student Information',
            items: ['Full name.', 'Date of birth and age.', 'Class, school and academic details.', 'Student photograph.', 'Student registration number.', 'Examination attendance.', 'Marks, scores, ranks and results.', 'Certificate and award details.', 'Other information reasonably necessary to conduct the assessment.'],
          },
          {
            type: 'ul',
            subheading: 'B. Parent or Guardian Information',
            items: ['Name.', 'Relationship with the student.', 'Mobile number.', 'Email address.', 'Consent and verification records.', 'Communication preferences.'],
          },
          {
            type: 'ul',
            subheading: 'C. School Information',
            items: ['School name and address.', 'UDISE code and recognition information.', 'School registration details.', 'School logo.', 'Building, entrance and classroom photographs.', 'Institutional documents.', 'Authorised representative details.', 'School account and administrative information.'],
          },
          {
            type: 'p',
            subheading: 'D. Payment Information',
            text: 'We may receive transaction references, payment status, amount, date and payment gateway confirmation. Card numbers, banking passwords, one-time passwords and other sensitive payment credentials should be handled by the authorised payment service provider. THE IMPERIAL EXPRESS does not intend to collect or store such credentials on its own systems.',
          },
          {
            type: 'ul',
            subheading: 'E. Technical Information',
            items: ['IP address.', 'Browser and device information.', 'Operating system.', 'Access timestamps.', 'Website activity and log information.', 'Cookies and similar technologies.', 'Security and diagnostic records.'],
          },
        ],
      },
      {
        number: '3',
        title: 'Purposes of Collection and Use',
        blocks: [
          {
            type: 'ul',
            items: [
              'Creating and managing student and school registrations.',
              'Verifying identity, age, eligibility and institutional details.',
              'Obtaining and recording parental or guardian consent where required.',
              'Conducting examinations and recording attendance.',
              'Preparing marks, results and merit lists.',
              'Generating and verifying certificates.',
              'Managing payments and transaction records.',
              'Communicating examination schedules, announcements and updates.',
              'Preventing fraud, impersonation and examination misconduct.',
              'Maintaining website security and technical operations.',
              'Responding to complaints and support requests.',
              'Meeting legal, regulatory and accounting obligations.',
              'Improving website performance and user experience.',
              'Displaying advertising where permitted and appropriately configured.',
            ],
          },
          { type: 'p', text: 'Information will not knowingly be used for unrelated purposes without an appropriate legal basis or required consent.' },
        ],
      },
      {
        number: '4',
        title: 'Information Relating to Children',
        blocks: [
          { type: 'p', text: 'THE IMPERIAL EXPRESS recognises that students may be below eighteen years of age. For students who are children under applicable Indian law:' },
          {
            type: 'ul',
            items: [
              'Appropriate consent from a parent or lawful guardian will be obtained before processing personal data where required.',
              "The website may collect the guardian's name, contact information and consent verification record.",
              'Student information will be used only for legitimate educational assessment and related purposes.',
              'Reasonable measures will be taken to prevent unauthorised access, disclosure or misuse.',
              'Student personal data will not knowingly be sold or used for targeted advertising or behavioural profiling.',
              "Separate permission will be obtained where required for public promotional use of an identifiable student's photograph or testimonial.",
              'THE IMPERIAL EXPRESS will not knowingly permit behavioural tracking or targeted advertising directed at children.',
            ],
          },
        ],
      },
      {
        number: '5',
        title: 'Legal Basis and Consent',
        blocks: [
          { type: 'p', text: 'Personal information will be processed on an appropriate lawful basis under applicable law, including valid consent where required, fulfilment of requested services and compliance with legal obligations. Where consent is required:' },
          {
            type: 'ul',
            items: [
              'It must be clear and informed.',
              'It must relate to a specified purpose.',
              'It must be given through an affirmative action.',
              'It must not be obtained through a pre-selected checkbox.',
              'It must be capable of being withdrawn through an appropriate process, subject to applicable law.',
            ],
          },
          { type: 'p', text: 'Withdrawal of consent may affect the ability to continue providing a service where the relevant information is necessary for that service.' },
        ],
      },
      {
        number: '6',
        title: 'Sharing of Information',
        blocks: [
          { type: 'p', text: 'Information may be shared only where reasonably necessary with:' },
          {
            type: 'ul',
            items: [
              'Authorised school representatives.',
              'Examination administrators and evaluators.',
              'Hosting and cloud infrastructure providers.',
              'Payment gateway providers.',
              'Email and communication service providers.',
              'Website security and technical service providers.',
              'Certificate and document processing service providers.',
              'Government authorities, regulators or law enforcement agencies where legally required.',
            ],
          },
          { type: 'p', text: 'Such sharing will be limited to the relevant purpose and subject to appropriate safeguards.' },
          { type: 'p', text: "THE IMPERIAL EXPRESS does not sell students' personal information to third parties." },
        ],
      },
      {
        number: '7',
        title: 'Public Disclosure',
        blocks: [
          { type: 'p', text: "Certain information, such as a student's name, school, rank, marks or award, may be published in results, merit lists or award announcements where this is part of the announced assessment process and is supported by an appropriate lawful basis and applicable permissions." },
          { type: 'p', text: 'The organisation will take reasonable steps to avoid publishing unnecessary personal information.' },
          { type: 'p', text: 'Sensitive identifiers, personal contact details, residential addresses and private documents will not be included in public result pages.' },
          { type: 'p', text: 'A parent or guardian may contact the organisation regarding a genuine privacy concern.' },
        ],
      },
      {
        number: '8',
        title: 'Cookies, Analytics and Advertising',
        blocks: [
          { type: 'p', text: 'The website may use cookies, web beacons, IP addresses, device identifiers and similar technologies for:' },
          {
            type: 'ul',
            items: ['Essential website functionality.', 'Login and session management.', 'Security.', 'Analytics.', 'Performance measurement.', 'Advertising, where enabled.'],
          },
          { type: 'p', text: "The website may use Google AdSense or other advertising services. Third-party advertising providers may place or read cookies on users' browsers or use web beacons, IP addresses or other identifiers as a result of ad serving." },
          { type: 'p', text: 'Users should review the relevant third-party privacy policies and available advertising controls. Where applicable, the website will provide an appropriate consent mechanism for cookies and advertising technologies.' },
          { type: 'p', text: 'Advertising must not interfere with examination activities, mislead students or encourage accidental clicks. Student login, examination, answer submission and other sensitive assessment screens do not display advertising.' },
          { type: 'note', text: 'How Google uses data when you use partner sites or apps: https://policies.google.com/technologies/partner-sites' },
        ],
      },
      {
        number: '9',
        title: 'Data Retention',
        blocks: [
          { type: 'p', text: 'Personal information will be retained only for as long as reasonably necessary for the purposes for which it was collected, or as required by applicable law. Retention periods may differ for:' },
          {
            type: 'ul',
            items: ['Registration and eligibility records.', 'Examination attendance and results.', 'Certificates and verification records.', 'Payment and accounting records.', 'Consent and policy acceptance records.', 'Security logs.', 'Complaints and dispute records.'],
          },
          { type: 'p', text: 'After the applicable retention period, information will be securely deleted, anonymised or otherwise disposed of, unless retention is legally required or necessary for a lawful claim or investigation.' },
        ],
      },
      {
        number: '10',
        title: 'Data Security',
        blocks: [
          {
            type: 'ul',
            items: ['Access controls and role-based permissions.', 'Secure authentication.', 'Encryption in transit where appropriate.', 'Secure storage of documents and photographs.', 'Regular backups.', 'Security monitoring.', 'Administrative access restrictions.', 'Reasonable procedures for responding to security incidents.'],
          },
          { type: 'p', text: 'No internet-based system can guarantee absolute security. Users should protect their login credentials and immediately report suspected unauthorised access.' },
        ],
      },
      {
        number: '11',
        title: 'User Rights and Requests',
        blocks: [
          {
            type: 'ul',
            items: ['Access to relevant personal information.', 'Correction of inaccurate or incomplete information.', 'Erasure of information where legally permissible.', 'Withdrawal of consent where consent is the applicable basis.', 'Information about grievance procedures.', 'Other rights available under applicable data protection law.'],
          },
          { type: 'p', text: 'Requests may be submitted to info@theimperialexpress.com. THE IMPERIAL EXPRESS may request reasonable verification of identity or authority before acting on a request. Certain records may need to be retained for examination integrity, certificate verification, legal compliance, accounting or legitimate dispute resolution.' },
        ],
      },
      {
        number: '12',
        title: 'Third-Party Websites',
        blocks: [
          { type: 'p', text: 'The website may contain links to third-party websites, payment services or external platforms. THE IMPERIAL EXPRESS does not control the privacy practices of independent third-party websites. Users should review their respective privacy policies before providing personal information.' },
        ],
      },
      {
        number: '13',
        title: 'International Processing',
        blocks: [
          { type: 'p', text: 'Some service providers may process information using infrastructure located outside India. Where applicable, such processing will be subject to the restrictions, safeguards and requirements imposed by Indian law and any relevant government notification.' },
        ],
      },
      {
        number: '14',
        title: 'Changes to this Policy',
        blocks: [
          { type: 'p', text: 'This Privacy Policy may be updated from time to time. The latest version and effective date will be displayed on the website. Material changes requiring fresh consent will be presented to affected users appropriately.' },
        ],
      },
      {
        number: '15',
        title: 'Privacy Contact',
        blocks: CONTACT_BLOCK(),
      },
    ],
  },

  'refund-policy': {
    key: 'refund-policy',
    href: '/refund-policy',
    shortTitle: 'Refund & Cancellation Policy',
    title: 'Refund and Cancellation Policy',
    badge: 'Policy 3 of 4 • Fees, Disputes & Remedies',
    subtitle:
      'Clear guidelines governing examination registration fees, duplicate or failed payments, postponements, cancellations, and statutory consumer remedies.',
    sections: [
      {
        number: '1',
        title: 'General Policy',
        blocks: [
          { type: 'p', text: 'THE IMPERIAL EXPRESS incurs administrative, technical, examination, verification and operational expenses in providing registration and assessment services.' },
          { type: 'p', text: 'Accordingly, registration and examination fees are ordinarily non-refundable once the payment has been successfully processed and the registration has been confirmed.' },
          { type: 'p', text: 'Users must carefully review the assessment details, student information, eligibility conditions, fee amount and examination schedule before completing payment.' },
        ],
      },
      {
        number: '2',
        title: 'Non-Refundable Situations',
        blocks: [
          { type: 'p', text: 'Subject to applicable law, the following situations will ordinarily not qualify for a refund:' },
          {
            type: 'ul',
            items: [
              'A student or school changes its mind after successful registration.',
              'A student decides not to participate.',
              'A student fails to attend the examination.',
              'A student joins late or misses the examination.',
              'A registration is submitted with incorrect information by the user.',
              'A student is found ineligible due to information supplied by the user.',
              'A student is disqualified for proven examination misconduct.',
              'A parent or school representative requests cancellation after successful registration.',
              'A user fails to follow published instructions or deadlines.',
              'A user is dissatisfied with a result, rank, award or certificate outcome, where the service was properly provided.',
            ],
          },
          { type: 'p', text: 'A refund will not be denied where applicable law requires otherwise.' },
        ],
      },
      {
        number: '3',
        title: 'Duplicate Payments',
        blocks: [
          { type: 'p', text: 'If a user is charged more than once for the same registration due to a verified technical or payment processing error, the duplicate amount will be investigated.' },
          { type: 'p', text: 'Where a duplicate payment is confirmed, the excess amount will be refunded through the original payment channel or another lawful method. Users must provide the relevant transaction references and payment evidence.' },
        ],
      },
      {
        number: '4',
        title: 'Failed Transactions',
        blocks: [
          { type: 'p', text: 'If an amount is debited but the registration or payment is not successfully confirmed:' },
          {
            type: 'ul',
            items: [
              'The user should first check the payment status.',
              'The user should contact support with the transaction reference.',
              'THE IMPERIAL EXPRESS will verify the payment with its payment service provider.',
              'If the transaction is confirmed as failed and the amount has been received or settled to THE IMPERIAL EXPRESS, the amount will be refunded or the payment issue will be resolved appropriately.',
              "If the payment provider has not transferred the amount, the user may need to follow the provider's dispute or reversal process.",
            ],
          },
        ],
      },
      {
        number: '5',
        title: 'Cancellation by THE IMPERIAL EXPRESS',
        blocks: [
          { type: 'p', text: 'THE IMPERIAL EXPRESS may cancel, postpone or modify an assessment due to administrative, technical, legal, safety or unforeseen circumstances.' },
          { type: 'p', text: 'If an assessment is cancelled without an alternative date or equivalent service being offered, affected users will be informed of the available remedy. Depending on the circumstances and applicable law, the organisation may offer:' },
          {
            type: 'ul',
            items: [
              'A rescheduled examination.',
              'Transfer of registration to a future assessment, with appropriate consent.',
              'A refund of the applicable fee.',
            ],
          },
          { type: 'p', text: 'A refund will be provided where required by law or where the organisation determines that a refund is the appropriate remedy.' },
        ],
      },
      {
        number: '6',
        title: 'Postponement and Rescheduling',
        blocks: [
          {
            type: 'ul',
            items: [
              'The revised schedule will be communicated through official channels.',
              'Existing registrations may be carried forward to the revised date.',
              'Users will be informed of any available alternative arrangements.',
              'Where the revised arrangement materially changes the service and a refund or other remedy is legally required, the applicable remedy will be provided.',
            ],
          },
        ],
      },
      {
        number: '7',
        title: 'Refund Request Procedure',
        blocks: [
          { type: 'p', text: 'A refund or payment investigation request must be sent to info@theimperialexpress.com or +91 9217106881, and should include:' },
          {
            type: 'ul',
            items: [
              'Student or school registration ID.',
              'Applicant name.',
              'Registered mobile number.',
              'Transaction reference.',
              'Payment date and amount.',
              'Reason for the request.',
              'Supporting payment evidence.',
            ],
          },
          { type: 'p', text: 'Incomplete requests may require additional verification.' },
        ],
      },
      {
        number: '8',
        title: 'Refund Verification and Processing',
        blocks: [
          {
            type: 'ul',
            items: [
              'Every refund request will be reviewed on its merits.',
              'Payment gateway records may be checked.',
              'Duplicate or failed transactions may require confirmation from the payment provider.',
              'Approved refunds will ordinarily be sent through the original payment method, where feasible.',
              'Processing time may depend on the payment provider and banking institution.',
              'Any applicable statutory refund timeline will prevail over an indicative internal timeline.',
              'THE IMPERIAL EXPRESS will not ask users to disclose their banking password, card PIN or one-time password to process a refund.',
            ],
          },
        ],
      },
      {
        number: '9',
        title: 'Refunds Not Covered by This Policy',
        blocks: [
          { type: 'p', text: 'Nothing in this Policy shall:' },
          {
            type: 'ul',
            items: [
              'Exclude a remedy required by the Consumer Protection Act, 2019.',
              'Exclude a remedy for a service not provided as promised where the law requires a refund.',
              'Authorise retention of duplicate or mistaken payments.',
              "Restrict a user's right to approach a competent consumer authority.",
              'Override a binding direction issued by a court, consumer commission, regulator or other competent authority.',
            ],
          },
        ],
      },
      {
        number: '10',
        title: 'Chargebacks and Payment Disputes',
        blocks: [
          { type: 'p', text: 'Users are encouraged to contact THE IMPERIAL EXPRESS before raising a payment dispute so that genuine issues may be investigated promptly.' },
          { type: 'p', text: "However, this request does not restrict a user's lawful right to approach their bank, card issuer, payment provider or competent authority. Fraudulent or knowingly false payment claims may be investigated and addressed through lawful procedures." },
        ],
      },
      {
        number: '11',
        title: 'Contact for Refunds',
        blocks: CONTACT_BLOCK(),
      },
    ],
  },

  'data-protection': {
    key: 'data-protection',
    href: '/data-protection',
    shortTitle: 'Data Protection Policy',
    title: 'Data Protection and Information Security Policy',
    badge: 'Policy 4 of 4 • Security & DPDP Act 2023',
    subtitle:
      'Principles and operational safeguards protecting student records, school documents, logos, examination data, backups, and security incidents.',
    sections: [
      {
        number: '1',
        title: 'Purpose',
        blocks: [
          { type: 'p', text: 'This Policy establishes the principles and operational safeguards used by THE IMPERIAL EXPRESS to protect personal information, school records, student records, examination data and other confidential information.' },
          { type: 'p', text: 'It is intended to support compliance with applicable Indian data protection, information technology and cybersecurity requirements, including the Digital Personal Data Protection Act, 2023 and applicable rules as they come into force.' },
        ],
      },
      {
        number: '2',
        title: 'Data Protection Principles',
        blocks: [
          {
            type: 'ul',
            items: [
              'Lawful and transparent processing.',
              'Collection for specified purposes.',
              'Collection of information reasonably necessary for the relevant service.',
              'Accuracy and correction of information.',
              'Reasonable security safeguards.',
              'Controlled access to personal information.',
              'Retention only as required.',
              'Accountability for authorised processing.',
              'Respect for applicable individual rights.',
            ],
          },
        ],
      },
      {
        number: '3',
        title: 'Access Control',
        blocks: [
          {
            type: 'ul',
            items: [
              'Access to student and school information will be restricted to authorised personnel.',
              'Administrative permissions will be assigned according to job responsibilities.',
              'Staff must not access records without a legitimate operational reason.',
              'Shared administrator accounts should be avoided.',
              'Access should be removed promptly when a staff member no longer requires it.',
              'Administrative activity should be logged where technically feasible.',
            ],
          },
        ],
      },
      {
        number: '4',
        title: 'Protection of Student Records',
        blocks: [
          { type: 'p', text: 'Student records may include personal details, photographs, school information, examination attendance, marks, results and certificates. THE IMPERIAL EXPRESS will:' },
          {
            type: 'ul',
            items: [
              'Restrict access to authorised personnel.',
              'Prevent unauthorised public exposure.',
              'Use Student IDs to associate records with the correct student.',
              'Avoid exposing private student documents through public URLs.',
              'Use appropriate access controls for downloads and modifications.',
              'Maintain reasonable safeguards against alteration or deletion.',
              'Verify authorised requests before disclosing student information.',
            ],
          },
        ],
      },
      {
        number: '5',
        title: 'School Records and Institutional Documents',
        blocks: [
          { type: 'p', text: 'School logos, UDISE information, recognition documents, photographs and institutional records will be associated with the correct school account. The organisation will take reasonable measures to prevent:' },
          {
            type: 'ul',
            items: [
              'Cross-school document exposure.',
              'Incorrect logo assignment.',
              'Unauthorised document replacement.',
              'Unauthorised modification of school information.',
              'Public disclosure of confidential institutional documents.',
            ],
          },
          { type: 'p', text: "A school's logo may be used for its students' relevant examination documents only in accordance with the approved school mapping and the applicable permissions." },
        ],
      },
      {
        number: '6',
        title: 'Data Storage and Backups',
        blocks: [
          {
            type: 'ul',
            items: [
              'Secure data storage.',
              'Regular database backups.',
              'Appropriate backup access restrictions.',
              'Recovery procedures.',
              'Protection of uploaded documents and photographs.',
              'Monitoring for unauthorised changes.',
            ],
          },
          { type: 'p', text: 'Backups will be retained according to a reasonable retention schedule and securely disposed of when no longer required.' },
        ],
      },
      {
        number: '7',
        title: 'Security Incidents and Data Breaches',
        blocks: [
          { type: 'p', text: 'A suspected or confirmed security incident will be assessed promptly. Depending on the nature and seriousness of the incident, THE IMPERIAL EXPRESS may:' },
          {
            type: 'ul',
            items: [
              'Restrict affected accounts or systems.',
              'Prevent further unauthorised access.',
              'Preserve relevant logs and evidence.',
              'Investigate the cause and scope.',
              'Restore affected services and information.',
              'Notify affected persons and competent authorities where required by applicable law.',
              'Implement corrective measures to reduce the possibility of recurrence.',
            ],
          },
        ],
      },
      {
        number: '8',
        title: 'Staff and Service Provider Responsibilities',
        blocks: [
          {
            type: 'ul',
            items: [
              'Use information only for authorised purposes.',
              'Maintain confidentiality.',
              'Protect login credentials.',
              'Avoid unauthorised copying or disclosure.',
              'Report suspected data leaks or security weaknesses.',
              'Follow applicable security instructions.',
            ],
          },
          { type: 'p', text: 'Where appropriate, written confidentiality and data-processing obligations will be imposed on service providers.' },
        ],
      },
      {
        number: '9',
        title: 'Data Sharing Restrictions',
        blocks: [
          { type: 'p', text: 'Student, parent and school information must not be:' },
          {
            type: 'ul',
            items: [
              'Sold for commercial purposes.',
              'Shared with unauthorised individuals.',
              'Used for unrelated marketing without an appropriate legal basis and required consent.',
              'Disclosed publicly without a legitimate purpose and appropriate authority.',
              'Used for targeted advertising or behavioural profiling of children.',
            ],
          },
          { type: 'p', text: 'Information may be disclosed when required by law or shared with authorised service providers for legitimate operational purposes under appropriate safeguards.' },
        ],
      },
      {
        number: '10',
        title: 'Retention and Secure Disposal',
        blocks: [
          { type: 'p', text: 'Information will be retained for a defined operational, legal or legitimate purpose. When retention is no longer necessary, the information will be securely deleted, anonymised or otherwise disposed of, subject to applicable legal retention requirements and legitimate dispute or investigation needs.' },
        ],
      },
      {
        number: '11',
        title: "Children's Information and Guardian Consent",
        blocks: [
          { type: 'p', text: "THE IMPERIAL EXPRESS recognises the enhanced protection required for children's personal information." },
          { type: 'p', text: "Before processing children's personal information where required by law, appropriate verifiable consent from a parent or lawful guardian must be obtained." },
          { type: 'p', text: 'The organisation will not knowingly engage in prohibited tracking, behavioural monitoring or targeted advertising of children.' },
          { type: 'p', text: "A parent or lawful guardian may contact the organisation to request information or raise a concern about a child's personal information." },
        ],
      },
      {
        number: '12',
        title: 'Privacy and Data Protection Requests',
        blocks: [
          { type: 'p', text: 'Requests relating to correction, access, erasure, withdrawal of consent or other applicable data protection rights may be submitted to info@theimperialexpress.com.' },
          { type: 'p', text: 'THE IMPERIAL EXPRESS may verify the identity and authority of the person submitting the request before processing it. Requests will be handled in accordance with applicable legal requirements and prescribed timelines.' },
        ],
      },
      {
        number: '13',
        title: 'Policy Review',
        blocks: [
          { type: 'p', text: 'This Policy may be reviewed periodically and updated in response to changes in law, security practices, technology or organisational operations. The updated Policy will be published on the website with its revised effective date.' },
        ],
      },
      {
        number: '14',
        title: 'Contact',
        blocks: CONTACT_BLOCK(),
      },
    ],
  },
};

export const OFFICIAL_POLICY_LIST: OfficialPolicyDoc[] = [
  OFFICIAL_POLICIES.terms,
  OFFICIAL_POLICIES.privacy,
  OFFICIAL_POLICIES['refund-policy'],
  OFFICIAL_POLICIES['data-protection'],
];
