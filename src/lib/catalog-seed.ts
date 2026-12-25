import prisma from './prisma';

/**
 * Production-safe, idempotent platform catalog initializer.
 * Populates Academic Sessions, Classes 4–9, Subjects, Exam Centres, all 6 Olympiads (₹600 fee),
 * Coupons, Certificate Templates, Resources, Announcements, Gallery, FAQs, CMS/Legal Pages,
 * Notification Templates, and System Settings.
 *
 * NEVER creates demo/weak user accounts, fake students, fake payments, or fake results.
 */
export async function seedProductionCatalog() {
  // 1. Academic Sessions
  await prisma.academicSession.upsert({
    where: { name: '2026-27' },
    update: { isActive: true },
    create: { name: '2026-27', startDate: new Date('2026-04-01'), endDate: new Date('2027-03-31'), isActive: true },
  });

  // 2. Class Levels 4–9
  for (const [idx, num] of ['4', '5', '6', '7', '8', '9'].entries()) {
    await prisma.classLevel.upsert({
      where: { code: num },
      update: {},
      create: { code: num, label: `Class ${num}`, sortOrder: idx + 1, isActive: true },
    });
  }

  // 3. Subjects
  const subjects = [
    { code: 'MATH', name: 'Mathematics', description: 'Logical reasoning, arithmetic, algebra, geometry, and problem solving.' },
    { code: 'SCI', name: 'Science', description: 'Conceptual physics, chemistry, biology, and scientific inquiry.' },
    { code: 'ENG', name: 'English', description: 'Comprehension, grammar, vocabulary, and scholastic communication.' },
    { code: 'COMP', name: 'Computing & Logic', description: 'Algorithmic thinking, digital literacy, coding logic, and cyber safety.' },
    { code: 'GK', name: 'General Knowledge', description: 'Current affairs, heritage, global awareness, and analytical trivia.' },
    { code: 'SST', name: 'Social Studies', description: 'History, geography, civics, and constitutional citizenship.' },
  ];
  for (const s of subjects) {
    await prisma.subject.upsert({ where: { code: s.code }, update: {}, create: s });
  }

  // 4. Exam Centres
  const centres = [
    { code: 'DEL-01', name: 'Imperial Heritage Examination Hall, New Delhi', address: 'Plot 14, Institutional Area, Vasant Kunj', city: 'New Delhi', district: 'South West Delhi', state: 'Delhi (NCT)', pinCode: '110070', capacity: 500 },
    { code: 'MUM-01', name: 'Western Scholastic Assessment Centre, Mumbai', address: 'Academic Tower B, Bandra Kurla Complex', city: 'Mumbai', district: 'Mumbai Suburban', state: 'Maharashtra', pinCode: '400051', capacity: 450 },
    { code: 'BLR-01', name: 'Deccan Olympiad Auditorium, Bengaluru', address: '22 Residency Knowledge Park, MG Road', city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', pinCode: '560001', capacity: 400 },
    { code: 'KOL-01', name: 'Eastern Academic Council Centre, Kolkata', address: '91 Salt Lake Sector V, Knowledge Hub', city: 'Kolkata', district: 'North 24 Parganas', state: 'West Bengal', pinCode: '700091', capacity: 350 },
    { code: 'LKO-01', name: 'Awadh Merit Examination Complex, Lucknow', address: 'Block C, Gomti Nagar Academic Extension', city: 'Lucknow', district: 'Lucknow', state: 'Uttar Pradesh', pinCode: '226010', capacity: 350 },
    { code: 'CHN-01', name: 'Coromandel Scholars Hall, Chennai', address: '18 Anna Salai Educational Campus', city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu', pinCode: '600002', capacity: 350 },
  ];
  for (const c of centres) {
    await prisma.examCentre.upsert({ where: { code: c.code }, update: {}, create: c });
  }

  // 5. Flagship Examinations (Uniform ₹600 fee)
  const examsData = [
    {
      code: 'IEMO', slug: 'imperial-mathematics-excellence-olympiad',
      title: 'Imperial Mathematics Excellence Olympiad', shortTitle: 'IEMO',
      description: 'A flagship national assessment testing quantitative intuition, logical deduction, algebraic fluency, and non-routine mathematical problem-solving for Classes 4 to 9.',
      subject: 'Mathematics', eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']), fee: 600,
      registrationOpenAt: new Date('2026-08-01'), registrationCloseAt: new Date('2027-02-28'), examDate: new Date('2027-03-14'),
      examTimeSlot: '10:00 AM - 11:00 AM IST', durationMinutes: 60, totalMarks: 100, totalQuestions: 50, negativeMarking: 0.25, passingPercentage: 40,
      examMode: 'HYBRID', patternSummary: 'Section A: Logical Reasoning (20 marks) | Section B: Core Mathematics (50 marks) | Section C: Achievers Challenge (30 marks).',
      guidelinesText: 'Candidates must report 30 minutes before start time with a printed Admit Card and school ID card. Calculators and smart devices are strictly prohibited.',
      answerKeyReleased: false, resultsPublished: false, admitCardsPublished: false, featured: true, colorAccent: '#0E244B',
    },
    {
      code: 'IESO', slug: 'imperial-science-excellence-olympiad',
      title: 'Imperial Science Excellence Olympiad', shortTitle: 'IESO',
      description: 'Evaluates conceptual clarity in physics, chemistry, biology, environmental stewardship, and experimental reasoning across Classes 4 to 9.',
      subject: 'Science', eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']), fee: 600,
      registrationOpenAt: new Date('2026-08-01'), registrationCloseAt: new Date('2027-02-28'), examDate: new Date('2027-03-21'),
      examTimeSlot: '10:00 AM - 11:00 AM IST', durationMinutes: 60, totalMarks: 100, totalQuestions: 50, negativeMarking: 0, passingPercentage: 40,
      examMode: 'HYBRID', patternSummary: 'Section A: Scientific Reasoning (20 marks) | Section B: Core Science (55 marks) | Section C: Experimental Analysis (25 marks).',
      guidelinesText: 'Blue or black ballpoint pen is mandatory for OMR mode. For online mode, ensure stable internet connectivity and do not switch browser tabs.',
      answerKeyReleased: false, resultsPublished: false, admitCardsPublished: false, featured: true, colorAccent: '#134E4A',
    },
    {
      code: 'IEEO', slug: 'imperial-english-excellence-olympiad',
      title: 'Imperial English Excellence Olympiad', shortTitle: 'IEEO',
      description: 'Assesses reading comprehension, precision grammar, enriched vocabulary, idioms, and structured expression for aspiring young communicators.',
      subject: 'English', eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']), fee: 600,
      registrationOpenAt: new Date('2026-08-01'), registrationCloseAt: new Date('2027-03-05'), examDate: new Date('2027-03-28'),
      examTimeSlot: '11:30 AM - 12:30 PM IST', durationMinutes: 60, totalMarks: 80, totalQuestions: 40, negativeMarking: 0, passingPercentage: 40,
      examMode: 'HYBRID', patternSummary: 'Section A: Word & Structure Knowledge (30 marks) | Section B: Reading Comprehension (30 marks) | Section C: Expression & Achievers (20 marks).',
      guidelinesText: 'Read each passage carefully before answering inferential questions. No negative marking applies.',
      answerKeyReleased: false, resultsPublished: false, admitCardsPublished: false, featured: true, colorAccent: '#581C3C',
    },
    {
      code: 'IECO', slug: 'imperial-computing-and-logic-olympiad',
      title: 'Imperial Computing & Logic Olympiad', shortTitle: 'IECO',
      description: 'Nurtures computational thinking, flowchart logic, algorithmic reasoning, cyber ethics, and foundational computer science aptitude.',
      subject: 'Computing & Logic', eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']), fee: 600,
      registrationOpenAt: new Date('2026-08-01'), registrationCloseAt: new Date('2027-03-10'), examDate: new Date('2027-04-04'),
      examTimeSlot: '10:00 AM - 11:00 AM IST', durationMinutes: 60, totalMarks: 100, totalQuestions: 50, negativeMarking: 0.25, passingPercentage: 40,
      examMode: 'ONLINE', patternSummary: 'Section A: Logical & Pattern Thinking (25 marks) | Section B: Computing Fundamentals (45 marks) | Section C: Algorithmic Challenge (30 marks).',
      guidelinesText: 'Conducted online through our secure examination browser. Auto-saves every response and auto-submits when the timer ends.',
      answerKeyReleased: false, resultsPublished: false, admitCardsPublished: false, featured: true, colorAccent: '#1E3A8A',
    },
    {
      code: 'IEGO', slug: 'imperial-general-knowledge-olympiad',
      title: 'Imperial General Knowledge Olympiad', shortTitle: 'IEGO',
      description: 'Builds informed global citizens by evaluating current affairs, Indian heritage, geography, sustainability, sports, and civic awareness.',
      subject: 'General Knowledge', eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']), fee: 600,
      registrationOpenAt: new Date('2026-08-01'), registrationCloseAt: new Date('2027-03-15'), examDate: new Date('2027-04-11'),
      examTimeSlot: '11:00 AM - 12:00 PM IST', durationMinutes: 50, totalMarks: 80, totalQuestions: 40, negativeMarking: 0, passingPercentage: 40,
      examMode: 'HYBRID', patternSummary: 'Section A: World & India (30 marks) | Section B: Science & Environment (25 marks) | Section C: Current Affairs & Life Skills (25 marks).',
      guidelinesText: 'Open to individual and school-nominated candidates from Classes 4 through 9.',
      answerKeyReleased: false, resultsPublished: false, admitCardsPublished: false, featured: false, colorAccent: '#7C4A10',
    },
    {
      code: 'IESSO', slug: 'imperial-social-studies-olympiad',
      title: 'Imperial Social Studies & Civics Olympiad', shortTitle: 'IESSO',
      description: 'Explores historical perspectives, economic literacy, constitutional democracy, and geographical systems tailored to middle-school scholars.',
      subject: 'Social Studies', eligibleClasses: JSON.stringify(['5', '6', '7', '8', '9']), fee: 600,
      registrationOpenAt: new Date('2026-08-01'), registrationCloseAt: new Date('2027-03-20'), examDate: new Date('2027-04-18'),
      examTimeSlot: '10:00 AM - 11:00 AM IST', durationMinutes: 60, totalMarks: 100, totalQuestions: 50, negativeMarking: 0, passingPercentage: 40,
      examMode: 'OFFLINE', patternSummary: 'Section A: History & Heritage (30 marks) | Section B: Geography & Resources (35 marks) | Section C: Civics & Economy (35 marks).',
      guidelinesText: 'Use map-reading skills and conceptual recall. Carry your verified Admit Card to the designated examination hall.',
      answerKeyReleased: false, resultsPublished: false, admitCardsPublished: false, featured: false, colorAccent: '#3F2E56',
    },
  ];
  const examMap: Record<string, string> = {};
  for (const e of examsData) {
    const rec = await prisma.examination.upsert({ where: { code: e.code }, update: {}, create: e });
    examMap[e.code] = rec.id;
  }

  // 6. Coupons
  for (const cp of [
    { code: 'IMPERIAL50', description: 'Early-bird ₹50 scholarship fee waiver', discountType: 'FIXED', discountValue: 50, minAmount: 200, maxUses: 1000, isActive: true },
    { code: 'MERIT20', description: '20% institutional merit discount', discountType: 'PERCENT', discountValue: 20, minAmount: 150, maxUses: 500, isActive: true },
    { code: 'SCHOOL10', description: '10% partner school bulk waiver', discountType: 'PERCENT', discountValue: 10, minAmount: 200, maxUses: 2000, isActive: true },
  ]) {
    await prisma.coupon.upsert({ where: { code: cp.code }, update: {}, create: cp });
  }

  // 7. Certificate Templates
  for (const t of [
    { name: 'Imperial Royal Gold - Excellence', category: 'EXCELLENCE', bodyTemplate: 'For demonstrating extraordinary analytical mastery and securing outstanding distinction in {{examination}}.', isDefault: true },
    { name: 'Academic Council Merit Certificate', category: 'MERIT', bodyTemplate: 'For commendable scholastic merit and disciplined preparation in {{examination}}.', isDefault: false },
    { name: 'National Participation Honour', category: 'PARTICIPATION', bodyTemplate: 'In appreciation of enthusiastic participation in {{examination}} conducted by The Imperial Express.', isDefault: false },
    { name: 'Institutional School Recognition', category: 'SCHOOL_RECOGNITION', bodyTemplate: 'For exemplary academic leadership and nurturing Olympiad scholars during Session {{session}}.', isDefault: false },
    { name: 'Educator Appreciation Honour', category: 'TEACHER_APPRECIATION', bodyTemplate: 'In sincere appreciation of dedicated mentorship and cooperation during Session {{session}}.', isDefault: false },
  ]) {
    const exists = await prisma.certificateTemplate.findFirst({ where: { name: t.name } });
    if (!exists) await prisma.certificateTemplate.create({ data: t });
  }

  // 8. Resources
  if ((await prisma.resource.count()) === 0) {
    await prisma.resource.createMany({
      data: [
        { title: 'IEMO Mathematics Complete Syllabus (Classes 4–9)', category: 'SYLLABUS', classLevel: '8', subject: 'Mathematics', examinationId: examMap.IEMO, fileUrl: '/api/resources/generated/iemo-syllabus', fileName: 'IEMO-Syllabus-2026-27.pdf', fileSize: '248 KB', description: 'Section-wise curriculum blueprint covering Logical Reasoning, Core Math, and Achievers topics.', accessLevel: 'PUBLIC' },
        { title: 'IESO Science Official Syllabus Blueprint', category: 'SYLLABUS', classLevel: '8', subject: 'Science', examinationId: examMap.IESO, fileUrl: '/api/resources/generated/ieso-syllabus', fileName: 'IESO-Syllabus-2026-27.pdf', fileSize: '215 KB', description: 'Topic weightage for Physics, Chemistry, Biology, and Experimental Inquiry.', accessLevel: 'PUBLIC' },
        { title: 'IEEO English Olympiad Curriculum Guide', category: 'SYLLABUS', classLevel: '6', subject: 'English', examinationId: examMap.IEEO, fileUrl: '/api/resources/generated/ieeo-syllabus', fileName: 'IEEO-Syllabus-2026-27.pdf', fileSize: '192 KB', description: 'Comprehension standards, grammar progression, and vocabulary tiers.', accessLevel: 'PUBLIC' },
        { title: 'IECO Computing & Logic Syllabus', category: 'SYLLABUS', classLevel: '8', subject: 'Computing & Logic', examinationId: examMap.IECO, fileUrl: '/api/resources/generated/ieco-syllabus', fileName: 'IECO-Syllabus-2026-27.pdf', fileSize: '204 KB', description: 'Algorithmic logic, binary systems, flowcharts, and cyber safety modules.', accessLevel: 'PUBLIC' },
        { title: 'IEMO Sample Question Paper – Set A', category: 'SAMPLE_PAPER', classLevel: '8', subject: 'Mathematics', examinationId: examMap.IEMO, fileUrl: '/api/resources/generated/iemo-sample-a', fileName: 'IEMO-Class8-Sample-A.pdf', fileSize: '310 KB', description: 'Full-length specimen paper mirroring the 2026-27 examination pattern.', accessLevel: 'PUBLIC' },
        { title: 'IESO Sample Question Paper – Set A', category: 'SAMPLE_PAPER', classLevel: '7', subject: 'Science', examinationId: examMap.IESO, fileUrl: '/api/resources/generated/ieso-sample-a', fileName: 'IESO-Class7-Sample-A.pdf', fileSize: '295 KB', description: 'Illustrative multiple-choice science questions with difficulty indicators.', accessLevel: 'PUBLIC' },
        { title: 'IECO Practice Workbook – Algorithmic Reasoning', category: 'PRACTICE_SET', classLevel: '8', subject: 'Computing & Logic', examinationId: examMap.IECO, fileUrl: '/api/resources/generated/ieco-practice', fileName: 'IECO-Practice-Set.pdf', fileSize: '275 KB', description: 'Targeted logic puzzles, dry-run tracing, and pattern recognition drills.', accessLevel: 'PUBLIC' },
        { title: 'Official Candidate Examination Guidelines 2026-27', category: 'GUIDELINE', subject: 'General', fileUrl: '/api/resources/generated/guidelines-2026', fileName: 'Imperial-Express-Guidelines.pdf', fileSize: '180 KB', description: 'Reporting schedules, OMR rules, online exam proctoring norms, and code of conduct.', accessLevel: 'PUBLIC' },
      ],
    });
  }

  // 9. Announcements
  for (const a of [
    { title: 'Registrations Open for Academic Session 2026–27 National Olympiads', slug: 'registrations-open-2026-27', category: 'EXAM', summary: 'Both individual students (Classes 4–9) and partner schools can now register online for all six Imperial Express assessments.', content: 'The Imperial Express Academic Council is pleased to announce the commencement of online registrations for the 2026–27 National Olympiad cycle. Six flagship assessments spanning Mathematics (IEMO), Science (IESO), English (IEEO), Computing & Logic (IECO), General Knowledge (IEGO), and Social Studies (IESSO) are open for Classes 4 to 9.', important: true, pinned: true },
    { title: 'School Partner Portal Now Live for Bulk Excel Registrations', slug: 'school-bulk-portal-live', category: 'SCHEDULE', summary: 'Approved partner schools can upload student rosters via Excel/CSV template and manage participation seamlessly.', content: 'Partner schools may apply via the Register Your School portal. Once verified and approved by the Super Admin, each institution receives a unique School Code and full bulk registration dashboard access.', important: true, pinned: false },
    { title: 'Annual Academic Felicitation & Top 5 Scholars Conclave Announced', slug: 'annual-felicitation-conclave-2027', category: 'AWARD', summary: 'National medalists, school toppers, and distinguished educators will be honoured in New Delhi.', content: 'The Imperial Express Annual Felicitation Ceremony will celebrate top rank holders from Classes 4 through 9 alongside Partner Schools of Excellence.', important: false, pinned: false },
  ]) {
    await prisma.announcement.upsert({ where: { slug: a.slug }, update: {}, create: a });
  }

  // 10. Gallery Items
  if ((await prisma.galleryItem.count()) === 0) {
    await prisma.galleryItem.createMany({
      data: [
        { title: 'National Felicitation Ceremony 2026', category: 'CEREMONY', imageUrl: '/images/gallery-ceremony.svg', caption: 'Top rank holders receiving the Imperial Gold Crest in New Delhi.', eventDate: 'May 2026', sortOrder: 1 },
        { title: 'Mathematics Olympiad Examination Hall', category: 'EXAMINATION', imageUrl: '/images/gallery-exam.svg', caption: 'Calm, structured examination halls upheld to international standards.', eventDate: 'November 2026', sortOrder: 2 },
        { title: 'Hall of Fame Medalist Showcase', category: 'WINNERS', imageUrl: '/images/gallery-winners.svg', caption: 'Honouring brilliance across Classes 4 to 9 nationwide.', eventDate: 'June 2026', sortOrder: 3 },
        { title: 'Partner School Principals Conclave', category: 'SCHOOLS', imageUrl: '/images/gallery-schools.svg', caption: 'Educational leaders collaborating on scholastic assessment benchmarks.', eventDate: 'August 2026', sortOrder: 4 },
        { title: 'Student Logic & STEM Workshop', category: 'WORKSHOPS', imageUrl: '/images/gallery-workshop.svg', caption: 'Interactive problem-solving clinics ahead of the Computing Olympiad.', eventDate: 'October 2026', sortOrder: 5 },
        { title: 'Regional Trophy Presentation', category: 'WINNERS', imageUrl: '/images/gallery-trophy.svg', caption: 'Celebrating institutional excellence awards for partner schools.', eventDate: 'December 2026', sortOrder: 6 },
      ],
    });
  }

  // 11. FAQs
  if ((await prisma.faq.count()) === 0) {
    await prisma.faq.createMany({
      data: [
        { category: 'Registration', question: 'Who can participate in The Imperial Express Olympiads?', answer: 'Students enrolled in Classes 4 to 9 across recognised CBSE, ICSE/CISCE, State Boards, IB, and Cambridge schools can participate either individually or through their school.', sortOrder: 1 },
        { category: 'Registration', question: 'Can a student register individually without a school nomination?', answer: 'Yes. Individual online registration is supported whenever enabled by the Academic Council. Students receive the same roll number, admit card, national ranking, and certificate eligibility.', sortOrder: 2 },
        { category: 'Schools', question: 'How does bulk school registration work?', answer: 'Approved schools can log in to the School Portal, download our structured Excel/CSV template, upload student rosters in bulk, review fee totals, and complete consolidated registration in minutes.', sortOrder: 3 },
        { category: 'Payments', question: 'What is the examination fee and are receipts issued?', answer: 'The uniform examination fee is ₹600 per Olympiad assessment. Every verified transaction generates a downloadable PDF receipt with a QR verification code.', sortOrder: 4 },
        { category: 'Examinations', question: 'Are Admit Cards mandatory for appearing in the examination?', answer: 'Yes. Printed Admit Cards containing your unique Roll Number, centre details, and QR token are required for offline centres. Online candidates also verify their Roll Number before launching the test.', sortOrder: 5 },
        { category: 'Results', question: 'How are rankings calculated when two students get the same marks?', answer: 'Our ranking engine supports administrator-configured tie-breaking rules across School, Class, District, State, and National tiers.', sortOrder: 6 },
        { category: 'Certificates', question: 'How can institutions or parents verify a certificate online?', answer: 'Every Imperial Express certificate includes a unique Certificate Number and Verification ID (plus QR code). Visit the Verify Certificate page for instant validation.', sortOrder: 7 },
      ],
    });
  }

  // 12. CMS & Legal Policy Pages
  for (const p of [
    { slug: 'about', title: 'About The Imperial Express', heroBadge: 'Institutional Profile', subtitle: 'Advancing rigorous scholastic assessment and intellectual curiosity for India’s rising generation of scholars.', content: 'Founded by educators, psychometricians, and Olympiad mentors, THE IMPERIAL EXPRESS is a national-level scholastic examination body dedicated to nurturing analytical depth beyond rote memorisation across Classes 4 through 9.' },
    { slug: 'vision-mission', title: 'Our Vision & Mission', heroBadge: 'Guiding Charter', subtitle: 'Building a trusted benchmark of academic distinction, fairness, and lifelong intellectual ambition.', content: 'OUR VISION\nTo stand as India’s most respected and student-centred scholastic assessment institution.\n\nOUR MISSION\n• Design fair, scientifically structured Olympiad examinations.\n• Provide equitable access through both school-based and individual digital participation.\n• Deliver transparent, multi-tiered rankings and verifiable digital certificates.' },
    { slug: 'terms', title: 'Terms & Conditions', heroBadge: 'Legal Governance', subtitle: 'Governing terms for candidates, parents, schools, and users.', content: 'By accessing THE IMPERIAL EXPRESS portal or submitting a registration, users agree to provide accurate academic and identity details. Registrations are confirmed solely upon verified payment confirmation.' },
    { slug: 'privacy', title: 'Privacy Policy & Minor Data Safeguards', heroBadge: 'Data Stewardship', subtitle: 'Strict privacy protections designed for school-age learners.', content: 'THE IMPERIAL EXPRESS collects only essential academic and contact data required for examination administration, admit card issuance, result publication, and certificate authentication. Registrations for minors require explicit parental or guardian consent.' },
    { slug: 'refund-policy', title: 'Refund & Cancellation Policy', heroBadge: 'Financial Policy', subtitle: 'Clear guidelines governing fee adjustments and cancellations.', content: 'Registration fees are generally non-refundable once confirmed. Verified duplicate transactions or cancelled examinations qualify for a full refund within 7–10 working days.' },
    { slug: 'exam-rules', title: 'Examination Rules & Integrity Code', heroBadge: 'Academic Honesty', subtitle: 'Standards ensuring every score reflects genuine merit.', content: 'Candidates must present a valid Admit Card and school identification. Electronic calculators, smartwatches, mobile phones, and external reference materials are strictly prohibited.' },
    { slug: 'student-guidelines', title: 'Student Participation Guidelines', heroBadge: 'Candidate Handbook', subtitle: 'Checklist for smooth registration and exam readiness.', content: '1. Verify your Class, Section, and School spelling.\n2. Download your syllabus blueprint and specimen papers.\n3. Save your Registration Number and Roll Number securely.' },
    { slug: 'school-guidelines', title: 'School Participation Guidelines', heroBadge: 'Institutional Handbook', subtitle: 'Participation norms for partner school coordinators.', content: 'Partner schools nominate an authorised Examination Coordinator who verifies student rosters, submits bulk registrations, and assists in distributing medals and certificates.' },
    { slug: 'data-protection', title: 'Data Protection Policy', heroBadge: 'Security Compliance', subtitle: 'Technical safeguards protecting student records.', content: 'All passwords are stored using salted bcrypt hashing. Sessions use signed HTTP-only cookies with strict role-based access enforcement. Card details are never stored on our servers.' },
  ]) {
    await prisma.cmsPage.upsert({ where: { slug: p.slug }, update: {}, create: p });
  }

  // 13. Notification Templates
  for (const nt of [
    { code: 'REG_CONFIRMED', name: 'Registration Confirmed', channel: 'EMAIL', subject: 'Registration Confirmed – {{regNumber}} | THE IMPERIAL EXPRESS', body: 'Dear {{name}},\n\nYour registration for {{examTitle}} (Session 2026-27) is confirmed.\nRegistration Number: {{regNumber}}\nFee Paid: INR {{amount}}' },
    { code: 'SCHOOL_APPROVED', name: 'School Account Approved', channel: 'EMAIL', subject: 'Partner School Approved – {{schoolCode}}', body: 'Dear {{name}},\n\nCongratulations! {{schoolName}} (Code: {{schoolCode}}) has been approved.' },
    { code: 'RESULT_PUBLISHED', name: 'Result Declaration', channel: 'EMAIL', subject: 'Results Published – {{examTitle}}', body: 'Dear {{name}},\n\nResults for {{examTitle}} have been declared. Log in to view your scorecard and ranks.' },
    { code: 'CERT_ISSUED', name: 'Certificate Available', channel: 'EMAIL', subject: 'Certificate Issued – {{certNumber}}', body: 'Dear {{name}},\n\nYour official {{category}} certificate ({{certNumber}}) is ready for download.' },
  ]) {
    await prisma.notificationTemplate.upsert({ where: { code: nt.code }, update: {}, create: nt });
  }

  // 14. System Settings
  for (const st of [
    { key: 'site_name', value: 'THE IMPERIAL EXPRESS', group: 'GENERAL', description: 'Official organisation brand title' },
    { key: 'contact_email', value: 'info@theimperialexpress.com', group: 'GENERAL', description: 'Official helpdesk email' },
    { key: 'contact_phone', value: '+91 11 4088 2200', group: 'GENERAL', description: 'Official helpline telephone' },
    { key: 'active_session', value: '2026-27', group: 'GENERAL', description: 'Current academic examination cycle' },
    { key: 'allow_individual_registration', value: 'true', group: 'REGISTRATION', description: 'Allow direct student online registrations' },
    { key: 'allow_school_bulk_registration', value: 'true', group: 'REGISTRATION', description: 'Allow school-based bulk CSV/Excel registrations' },
    { key: 'coupons_enabled', value: 'true', group: 'PAYMENT', description: 'Enable promotional scholarship coupon codes' },
  ]) {
    await prisma.systemSetting.upsert({ where: { key: st.key }, update: {}, create: st });
  }

  const [exams, resCount, faqs, announcements, cmsCount, centresCount] = await Promise.all([
    prisma.examination.count(),
    prisma.resource.count(),
    prisma.faq.count(),
    prisma.announcement.count(),
    prisma.cmsPage.count(),
    prisma.examCentre.count(),
  ]);

  return { exams, resources: resCount, faqs, announcements, cmsPages: cmsCount, examCentres: centresCount };
}
