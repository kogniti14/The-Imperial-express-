import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function hash(pw: string) {
  return bcrypt.hash(pw, 10);
}

async function main() {
  console.log('Seeding THE IMPERIAL EXPRESS database...');

  // 1. Academic Sessions
  await prisma.academicSession.upsert({
    where: { name: '2025-26' },
    update: {},
    create: {
      name: '2025-26',
      startDate: new Date('2025-04-01'),
      endDate: new Date('2026-03-31'),
      isActive: false,
    },
  });
  await prisma.academicSession.upsert({
    where: { name: '2026-27' },
    update: { isActive: true },
    create: {
      name: '2026-27',
      startDate: new Date('2026-04-01'),
      endDate: new Date('2027-03-31'),
      isActive: true,
    },
  });

  // 2. Class Levels (4 to 9 initially, admin-configurable)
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
  const centreRecords = [];
  for (const c of centres) {
    const rec = await prisma.examCentre.upsert({ where: { code: c.code }, update: {}, create: c });
    centreRecords.push(rec);
  }

  // 5. Examinations (6 original Imperial Express Olympiads)
  const examsData = [
    {
      code: 'IEMO',
      slug: 'imperial-mathematics-excellence-olympiad',
      title: 'Imperial Mathematics Excellence Olympiad',
      shortTitle: 'IEMO',
      description: 'A flagship national assessment testing quantitative intuition, logical deduction, algebraic fluency, and non-routine mathematical problem-solving for Classes 4 to 9.',
      subject: 'Mathematics',
      eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']),
      fee: 600,
      registrationOpenAt: new Date('2026-08-01'),
      registrationCloseAt: new Date('2027-02-28'),
      examDate: new Date('2027-03-14'),
      examTimeSlot: '10:00 AM - 11:00 AM IST',
      durationMinutes: 60,
      totalMarks: 100,
      totalQuestions: 50,
      negativeMarking: 0.25,
      passingPercentage: 40,
      examMode: 'HYBRID',
      patternSummary: 'Section A: Logical Reasoning (20 marks) | Section B: Core Mathematics (50 marks) | Section C: Achievers Challenge (30 marks).',
      guidelinesText: 'Candidates must report 30 minutes before start time with a printed Admit Card and school ID card. Calculators and smart devices are strictly prohibited. Attempt all sections carefully as negative marking of 0.25 applies to incorrect MCQs.',
      answerKeyReleased: true,
      resultsPublished: true,
      admitCardsPublished: true,
      featured: true,
      colorAccent: '#0E244B',
    },
    {
      code: 'IESO',
      slug: 'imperial-science-excellence-olympiad',
      title: 'Imperial Science Excellence Olympiad',
      shortTitle: 'IESO',
      description: 'Evaluates conceptual clarity in physics, chemistry, biology, environmental stewardship, and experimental reasoning across Classes 4 to 9.',
      subject: 'Science',
      eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']),
      fee: 600,
      registrationOpenAt: new Date('2026-08-01'),
      registrationCloseAt: new Date('2027-02-28'),
      examDate: new Date('2027-03-21'),
      examTimeSlot: '10:00 AM - 11:00 AM IST',
      durationMinutes: 60,
      totalMarks: 100,
      totalQuestions: 50,
      negativeMarking: 0,
      passingPercentage: 40,
      examMode: 'HYBRID',
      patternSummary: 'Section A: Scientific Reasoning (20 marks) | Section B: Core Science (55 marks) | Section C: Experimental Analysis (25 marks).',
      guidelinesText: 'Blue or black ballpoint pen is mandatory for OMR mode. For online mode, ensure stable internet connectivity and do not switch browser tabs.',
      answerKeyReleased: false,
      resultsPublished: true,
      admitCardsPublished: true,
      featured: true,
      colorAccent: '#134E4A',
    },
    {
      code: 'IEEO',
      slug: 'imperial-english-excellence-olympiad',
      title: 'Imperial English Excellence Olympiad',
      shortTitle: 'IEEO',
      description: 'Assesses reading comprehension, precision grammar, enriched vocabulary, idioms, and structured expression for aspiring young communicators.',
      subject: 'English',
      eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']),
      fee: 600,
      registrationOpenAt: new Date('2026-08-01'),
      registrationCloseAt: new Date('2027-03-05'),
      examDate: new Date('2027-03-28'),
      examTimeSlot: '11:30 AM - 12:30 PM IST',
      durationMinutes: 60,
      totalMarks: 80,
      totalQuestions: 40,
      negativeMarking: 0,
      passingPercentage: 40,
      examMode: 'HYBRID',
      patternSummary: 'Section A: Word & Structure Knowledge (30 marks) | Section B: Reading Comprehension (30 marks) | Section C: Expression & Achievers (20 marks).',
      guidelinesText: 'Read each passage carefully before answering inferential questions. No negative marking applies.',
      answerKeyReleased: false,
      resultsPublished: false,
      admitCardsPublished: true,
      featured: true,
      colorAccent: '#581C3C',
    },
    {
      code: 'IECO',
      slug: 'imperial-computing-and-logic-olympiad',
      title: 'Imperial Computing & Logic Olympiad',
      shortTitle: 'IECO',
      description: 'Nurtures computational thinking, flowchart logic, algorithmic reasoning, cyber ethics, and foundational computer science aptitude.',
      subject: 'Computing & Logic',
      eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']),
      fee: 600,
      registrationOpenAt: new Date('2026-08-01'),
      registrationCloseAt: new Date('2027-03-10'),
      examDate: new Date('2027-04-04'),
      examTimeSlot: '10:00 AM - 11:00 AM IST',
      durationMinutes: 60,
      totalMarks: 100,
      totalQuestions: 50,
      negativeMarking: 0.25,
      passingPercentage: 40,
      examMode: 'ONLINE',
      patternSummary: 'Section A: Logical & Pattern Thinking (25 marks) | Section B: Computing Fundamentals (45 marks) | Section C: Algorithmic Challenge (30 marks).',
      guidelinesText: 'Conducted online through our secure examination browser. Auto-saves every response and auto-submits when the timer ends.',
      answerKeyReleased: false,
      resultsPublished: false,
      admitCardsPublished: false,
      featured: true,
      colorAccent: '#1E3A8A',
    },
    {
      code: 'IEGO',
      slug: 'imperial-general-knowledge-olympiad',
      title: 'Imperial General Knowledge Olympiad',
      shortTitle: 'IEGO',
      description: 'Builds informed global citizens by evaluating current affairs, Indian heritage, geography, sustainability, sports, and civic awareness.',
      subject: 'General Knowledge',
      eligibleClasses: JSON.stringify(['4', '5', '6', '7', '8', '9']),
      fee: 600,
      registrationOpenAt: new Date('2026-08-01'),
      registrationCloseAt: new Date('2027-03-15'),
      examDate: new Date('2027-04-11'),
      examTimeSlot: '11:00 AM - 12:00 PM IST',
      durationMinutes: 50,
      totalMarks: 80,
      totalQuestions: 40,
      negativeMarking: 0,
      passingPercentage: 40,
      examMode: 'HYBRID',
      patternSummary: 'Section A: World & India (30 marks) | Section B: Science & Environment (25 marks) | Section C: Current Affairs & Life Skills (25 marks).',
      guidelinesText: 'Open to individual and school-nominated candidates from Classes 4 through 9.',
      answerKeyReleased: false,
      resultsPublished: false,
      admitCardsPublished: false,
      featured: false,
      colorAccent: '#7C4A10',
    },
    {
      code: 'IESSO',
      slug: 'imperial-social-studies-olympiad',
      title: 'Imperial Social Studies & Civics Olympiad',
      shortTitle: 'IESSO',
      description: 'Explores historical perspectives, economic literacy, constitutional democracy, and geographical systems tailored to middle-school scholars.',
      subject: 'Social Studies',
      eligibleClasses: JSON.stringify(['5', '6', '7', '8', '9']),
      fee: 600,
      registrationOpenAt: new Date('2026-08-01'),
      registrationCloseAt: new Date('2027-03-20'),
      examDate: new Date('2027-04-18'),
      examTimeSlot: '10:00 AM - 11:00 AM IST',
      durationMinutes: 60,
      totalMarks: 100,
      totalQuestions: 50,
      negativeMarking: 0,
      passingPercentage: 40,
      examMode: 'OFFLINE',
      patternSummary: 'Section A: History & Heritage (30 marks) | Section B: Geography & Resources (35 marks) | Section C: Civics & Economy (35 marks).',
      guidelinesText: 'Use map-reading skills and conceptual recall. Carry your verified Admit Card to the designated examination hall.',
      answerKeyReleased: false,
      resultsPublished: false,
      admitCardsPublished: false,
      featured: false,
      colorAccent: '#3F2E56',
    },
  ];

  const examRecords = [];
  for (const e of examsData) {
    const rec = await prisma.examination.upsert({ where: { code: e.code }, update: {}, create: e });
    examRecords.push(rec);
  }
  const [iemo, ieso, ieeo, ieco] = examRecords;

  // 6. Coupons
  const coupons = [
    { code: 'IMPERIAL50', description: 'Early-bird ₹50 scholarship fee waiver', discountType: 'FIXED', discountValue: 50, minAmount: 200, maxUses: 1000, isActive: true },
    { code: 'MERIT20', description: '20% institutional merit discount', discountType: 'PERCENT', discountValue: 20, minAmount: 150, maxUses: 500, isActive: true },
    { code: 'SCHOOL10', description: '10% partner school bulk waiver', discountType: 'PERCENT', discountValue: 10, minAmount: 200, maxUses: 2000, isActive: true },
  ];
  for (const cp of coupons) {
    await prisma.coupon.upsert({ where: { code: cp.code }, update: {}, create: cp });
  }

  // 7. Users: Super Admin, Admin, Exam Manager, Teacher, Schools, Students
  const adminPw = await hash('Admin@123');
  const schoolPw = await hash('School@123');
  const studentPw = await hash('Student@123');

  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL || 'controller@theimperialexpress.com';
  const superAdminRawPw = process.env.SUPER_ADMIN_PASSWORD || '';
  if (superAdminRawPw) {
    const superAdminPw = await hash(superAdminRawPw);
    await prisma.user.upsert({
      where: { email: superAdminEmail },
      update: { role: 'SUPER_ADMIN', isActive: true },
      create: {
        email: superAdminEmail,
        mobile: '9810000000',
        passwordHash: superAdminPw,
        name: 'Controller & Super Administrator',
        role: 'SUPER_ADMIN',
        emailVerified: true,
      },
    });
  }

  await prisma.user.upsert({
    where: { email: 'admin@imperialexpress.edu.in' },
    update: {},
    create: {
      email: 'admin@imperialexpress.edu.in',
      mobile: '9810000001',
      passwordHash: adminPw,
      name: 'Dr. Raghavendra Kulkarni',
      role: 'SUPER_ADMIN',
      emailVerified: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'exams@imperialexpress.edu.in' },
    update: {},
    create: {
      email: 'exams@imperialexpress.edu.in',
      mobile: '9810000002',
      passwordHash: adminPw,
      name: 'Prof. Meenakshi Nair',
      role: 'EXAM_MANAGER',
      emailVerified: true,
    },
  });

  // Schools
  const schoolsSeed = [
    {
      email: 'coordinator@stxavierdelhi.edu.in',
      userName: 'Anjali Deshmukh',
      schoolCode: 'IE-SCH-DL-1042',
      schoolName: "St. Xavier's Imperial Academy",
      principalName: 'Dr. Fr. Thomas Mathew',
      schoolContactNumber: '9811223344',
      schoolAddress: '4, Civil Lines Institutional Boulevard',
      city: 'New Delhi',
      district: 'Central Delhi',
      state: 'Delhi (NCT)',
      pinCode: '110054',
      schoolWebsite: 'https://stxavierdelhi.example.edu',
      schoolBoard: 'CBSE',
      totalStudentStrength: 2400,
      status: 'APPROVED',
      verifiedAt: new Date('2026-08-10'),
    },
    {
      email: 'olympiad@vidyamandirmumbai.edu.in',
      userName: 'Rajeshwari Patil',
      schoolCode: 'IE-SCH-MH-2088',
      schoolName: 'Vidya Mandir Global Public School',
      principalName: 'Mrs. Sunita Gokhale',
      schoolContactNumber: '9820445566',
      schoolAddress: '17, Powai Heritage Campus',
      city: 'Mumbai',
      district: 'Mumbai Suburban',
      state: 'Maharashtra',
      pinCode: '400076',
      schoolWebsite: 'https://vidyamandir.example.edu',
      schoolBoard: 'ICSE / CISCE',
      totalStudentStrength: 1850,
      status: 'APPROVED',
      verifiedAt: new Date('2026-08-14'),
    },
    {
      email: 'principal@greenwoodblr.edu.in',
      userName: 'Karthik Rao',
      schoolCode: 'IE-SCH-KA-3051',
      schoolName: 'Greenwood Scholars International',
      principalName: 'Dr. Arvind Subramanian',
      schoolContactNumber: '9845778899',
      schoolAddress: '88, Sarjapur Academic Corridor',
      city: 'Bengaluru',
      district: 'Bengaluru Urban',
      state: 'Karnataka',
      pinCode: '560035',
      schoolWebsite: 'https://greenwoodblr.example.edu',
      schoolBoard: 'IB',
      totalStudentStrength: 1620,
      status: 'APPROVED',
      verifiedAt: new Date('2026-08-18'),
    },
    {
      email: 'desk@heritagekolkata.edu.in',
      userName: 'Debolina Sen',
      schoolCode: 'IE-SCH-WB-4019',
      schoolName: 'Heritage Academy of Sciences',
      principalName: 'Prof. Soumitra Chatterjee',
      schoolContactNumber: '9830112233',
      schoolAddress: '52, Ballygunge Circular Road',
      city: 'Kolkata',
      district: 'Kolkata',
      state: 'West Bengal',
      pinCode: '700019',
      schoolWebsite: 'https://heritagekolkata.example.edu',
      schoolBoard: 'CBSE',
      totalStudentStrength: 1480,
      status: 'PENDING',
    },
  ];

  const schoolRecords = [];
  for (const s of schoolsSeed) {
    const u = await prisma.user.upsert({
      where: { email: s.email },
      update: {},
      create: {
        email: s.email,
        mobile: s.schoolContactNumber,
        passwordHash: schoolPw,
        name: s.userName,
        role: 'SCHOOL_COORDINATOR',
        emailVerified: true,
      },
    });
    const rec = await prisma.school.upsert({
      where: { schoolCode: s.schoolCode },
      update: {},
      create: {
        userId: u.id,
        schoolCode: s.schoolCode,
        schoolName: s.schoolName,
        principalName: s.principalName,
        schoolEmail: s.email,
        schoolContactNumber: s.schoolContactNumber,
        schoolAddress: s.schoolAddress,
        city: s.city,
        district: s.district,
        state: s.state,
        pinCode: s.pinCode,
        schoolWebsite: s.schoolWebsite,
        schoolBoard: s.schoolBoard,
        totalStudentStrength: s.totalStudentStrength,
        status: s.status,
        verifiedAt: s.verifiedAt || null,
      },
    });
    schoolRecords.push(rec);
  }

  // Students (8 realistic scholars across classes 4-9)
  const studentsSeed = [
    { email: 'aarav.sharma@student.imperial.edu', uid: 'IE-STU-26-A10001', name: 'Aarav Sharma', gender: 'Male', dob: '2013-05-14', parent: 'Vikram Sharma', mobile: '9876543210', cls: '8', sec: 'A', schoolIdx: 0, marksImxo: 96, marksIsxo: 92 },
    { email: 'ananya.iyer@student.imperial.edu', uid: 'IE-STU-26-A10002', name: 'Ananya Iyer', gender: 'Female', dob: '2013-08-22', parent: 'Suresh Iyer', mobile: '9876543211', cls: '8', sec: 'B', schoolIdx: 2, marksImxo: 94, marksIsxo: 95 },
    { email: 'kabir.mehta@student.imperial.edu', uid: 'IE-STU-26-A10003', name: 'Kabir Mehta', gender: 'Male', dob: '2014-01-10', parent: 'Nikhil Mehta', mobile: '9876543212', cls: '7', sec: 'A', schoolIdx: 1, marksImxo: 91, marksIsxo: 88 },
    { email: 'diya.verma@student.imperial.edu', uid: 'IE-STU-26-A10004', name: 'Diya Verma', gender: 'Female', dob: '2012-11-05', parent: 'Sanjay Verma', mobile: '9876543213', cls: '9', sec: 'A', schoolIdx: 0, marksImxo: 95, marksIsxo: 90 },
    { email: 'rohan.kulkarni@student.imperial.edu', uid: 'IE-STU-26-A10005', name: 'Rohan Kulkarni', gender: 'Male', dob: '2015-03-19', parent: 'Prakash Kulkarni', mobile: '9876543214', cls: '6', sec: 'C', schoolIdx: 1, marksImxo: 89, marksIsxo: 91 },
    { email: 'meera.nair@student.imperial.edu', uid: 'IE-STU-26-A10006', name: 'Meera Nair', gender: 'Female', dob: '2016-07-02', parent: 'Gopal Nair', mobile: '9876543215', cls: '5', sec: 'A', schoolIdx: 2, marksImxo: 92, marksIsxo: 86 },
    { email: 'vihaan.joshi@student.imperial.edu', uid: 'IE-STU-26-A10007', name: 'Vihaan Joshi', gender: 'Male', dob: '2017-02-28', parent: 'Deepak Joshi', mobile: '9876543216', cls: '4', sec: 'B', schoolIdx: 0, marksImxo: 87, marksIsxo: 89 },
    { email: 'ishita.bose@student.imperial.edu', uid: 'IE-STU-26-A10008', name: 'Ishita Bose', gender: 'Female', dob: '2013-09-12', parent: 'Subrata Bose', mobile: '9876543217', cls: '8', sec: 'A', schoolIdx: 1, marksImxo: 90, marksIsxo: 93 },
  ];

  const studentRecords = [];
  for (let i = 0; i < studentsSeed.length; i++) {
    const s = studentsSeed[i];
    const sch = schoolRecords[s.schoolIdx];
    const u = await prisma.user.upsert({
      where: { email: s.email },
      update: {},
      create: {
        email: s.email,
        mobile: s.mobile,
        passwordHash: studentPw,
        name: s.name,
        role: 'STUDENT',
        emailVerified: true,
      },
    });
    const prof = await prisma.studentProfile.upsert({
      where: { studentUid: s.uid },
      update: {},
      create: {
        userId: u.id,
        studentUid: s.uid,
        schoolId: sch.id,
        fullName: s.name,
        dateOfBirth: new Date(s.dob),
        gender: s.gender,
        parentName: s.parent,
        parentMobile: s.mobile,
        currentClass: s.cls,
        section: s.sec,
        academicSession: '2026-27',
        schoolName: sch.schoolName,
        board: sch.schoolBoard,
        schoolAddress: sch.schoolAddress,
        city: sch.city,
        district: sch.district,
        state: sch.state,
        pinCode: sch.pinCode,
        parentConsentGiven: true,
      },
    });
    studentRecords.push({ prof, meta: s, sch });
  }

  // Registrations, Payments, Admit Cards, Results, Certificates
  for (let i = 0; i < studentRecords.length; i++) {
    const { prof, meta, sch } = studentRecords[i];

    // IEMO Registration
    const iemoRegNum = `IE26-IEMO-C${meta.cls}-S00${i + 1}`;
    const regImxo = await prisma.registration.upsert({
      where: { regNumber: iemoRegNum },
      update: {},
      create: {
        regNumber: iemoRegNum,
        studentId: prof.id,
        examinationId: iemo.id,
        schoolId: sch.id,
        classLevel: meta.cls,
        section: meta.sec,
        academicSession: '2026-27',
        mode: i % 2 === 0 ? 'INDIVIDUAL' : 'SCHOOL_BULK',
        baseFee: 250,
        discountAmount: 0,
        finalFee: 250,
        status: 'APPROVED',
        paymentStatus: 'PAID',
        approvedAt: new Date('2026-09-05'),
      },
    });

    await prisma.payment.upsert({
      where: { orderRef: `ORD-IEMO-SEED-${i + 1}` },
      update: {},
      create: {
        orderRef: `ORD-IEMO-SEED-${i + 1}`,
        transactionRef: `TXN_IMP_${100400 + i}`,
        registrationId: regImxo.id,
        schoolId: sch.id,
        payerName: meta.parent,
        payerEmail: meta.email,
        amount: 250,
        currency: 'INR',
        gateway: 'SANDBOX',
        method: i % 3 === 0 ? 'UPI' : i % 3 === 1 ? 'CARD' : 'NETBANKING',
        status: 'SUCCESS',
        verifiedAt: new Date('2026-09-04'),
      },
    });

    const iemoRoll = `26IEMO0${meta.cls}000${i + 1}`;
    await prisma.admitCard.upsert({
      where: { rollNumber: iemoRoll },
      update: {},
      create: {
        rollNumber: iemoRoll,
        registrationId: regImxo.id,
        studentId: prof.id,
        examinationId: iemo.id,
        centreId: centreRecords[i % centreRecords.length].id,
        seatNumber: `A-${12 + i}`,
        qrCodeToken: `IEQ-IEMO-00${i + 1}`,
        published: true,
      },
    });

    const iemoRes = await prisma.result.upsert({
      where: { registrationId: regImxo.id },
      update: {},
      create: {
        registrationId: regImxo.id,
        studentId: prof.id,
        examinationId: iemo.id,
        schoolId: sch.id,
        rollNumber: iemoRoll,
        classLevel: meta.cls,
        marksObtained: meta.marksImxo,
        totalMarks: 100,
        percentage: meta.marksImxo,
        subjectBreakdown: JSON.stringify([
          { topic: 'Logical Reasoning', obtained: Math.min(20, Math.round(meta.marksImxo * 0.2)), total: 20 },
          { topic: 'Core Mathematics', obtained: Math.min(50, Math.round(meta.marksImxo * 0.5)), total: 50 },
          { topic: 'Achievers Challenge', obtained: Math.min(30, meta.marksImxo - Math.round(meta.marksImxo * 0.7)), total: 30 },
        ]),
        schoolRank: 1,
        classRank: i === 0 ? 1 : i === 1 ? 2 : 1,
        districtRank: 1,
        stateRank: 1,
        nationalRank: meta.marksImxo >= 95 ? 1 : meta.marksImxo >= 92 ? 2 : 3,
        achievementCategory: meta.marksImxo >= 94 ? 'National Medalist' : meta.marksImxo >= 90 ? 'Certificate of Excellence' : 'Certificate of Merit',
        status: meta.marksImxo >= 90 ? 'DISTINCTION' : 'MERIT',
        published: true,
        publishedAt: new Date('2026-11-20'),
      },
    });

    // IESO Registration for first 5 students
    if (i < 5) {
      const iesoRegNum = `IE26-IESO-C${meta.cls}-S00${i + 1}`;
      const regIsxo = await prisma.registration.upsert({
        where: { regNumber: iesoRegNum },
        update: {},
        create: {
          regNumber: iesoRegNum,
          studentId: prof.id,
          examinationId: ieso.id,
          schoolId: sch.id,
          classLevel: meta.cls,
          section: meta.sec,
          academicSession: '2026-27',
          mode: 'INDIVIDUAL',
          baseFee: 250,
          discountAmount: 0,
          finalFee: 250,
          status: 'APPROVED',
          paymentStatus: 'PAID',
          approvedAt: new Date('2026-09-12'),
        },
      });
      await prisma.payment.upsert({
        where: { orderRef: `ORD-IESO-SEED-${i + 1}` },
        update: {},
        create: {
          orderRef: `ORD-IESO-SEED-${i + 1}`,
          transactionRef: `TXN_IMP_${200400 + i}`,
          registrationId: regIsxo.id,
          schoolId: sch.id,
          payerName: meta.parent,
          payerEmail: meta.email,
          amount: 250,
          currency: 'INR',
          gateway: 'SANDBOX',
          method: 'UPI',
          status: 'SUCCESS',
          verifiedAt: new Date('2026-09-12'),
        },
      });
      const iesoRoll = `26IESO0${meta.cls}000${i + 1}`;
      await prisma.admitCard.upsert({
        where: { rollNumber: iesoRoll },
        update: {},
        create: {
          rollNumber: iesoRoll,
          registrationId: regIsxo.id,
          studentId: prof.id,
          examinationId: ieso.id,
          centreId: centreRecords[(i + 1) % centreRecords.length].id,
          seatNumber: `B-${20 + i}`,
          qrCodeToken: `IEQ-IESO-00${i + 1}`,
          published: true,
        },
      });
      await prisma.result.upsert({
        where: { registrationId: regIsxo.id },
        update: {},
        create: {
          registrationId: regIsxo.id,
          studentId: prof.id,
          examinationId: ieso.id,
          schoolId: sch.id,
          rollNumber: iesoRoll,
          classLevel: meta.cls,
          marksObtained: meta.marksIsxo,
          totalMarks: 100,
          percentage: meta.marksIsxo,
          subjectBreakdown: JSON.stringify([
            { topic: 'Scientific Reasoning', obtained: Math.round(meta.marksIsxo * 0.2), total: 20 },
            { topic: 'Core Science', obtained: Math.round(meta.marksIsxo * 0.55), total: 55 },
            { topic: 'Experimental Analysis', obtained: meta.marksIsxo - Math.round(meta.marksIsxo * 0.75), total: 25 },
          ]),
          schoolRank: 1,
          classRank: i === 1 ? 1 : 2,
          districtRank: 1,
          stateRank: 1,
          nationalRank: meta.marksIsxo >= 94 ? 1 : 2,
          achievementCategory: meta.marksIsxo >= 90 ? 'Certificate of Excellence' : 'Certificate of Merit',
          status: meta.marksIsxo >= 90 ? 'DISTINCTION' : 'MERIT',
          published: true,
          publishedAt: new Date('2026-11-28'),
        },
      });
    }

    // Certificates for top IEMO students
    if (i < 4) {
      await prisma.certificate.upsert({
        where: { verificationCode: `IEV-2026-EXC-000${i + 1}` },
        update: {},
        create: {
          certificateNumber: `IE/2026/EXC/000${i + 1}`,
          verificationCode: `IEV-2026-EXC-000${i + 1}`,
          studentId: prof.id,
          schoolId: sch.id,
          examinationId: iemo.id,
          resultId: iemoRes.id,
          category: 'EXCELLENCE',
          recipientName: meta.name,
          schoolName: sch.schoolName,
          classLevel: meta.cls,
          examinationTitle: iemo.title,
          achievementText: `For demonstrating extraordinary analytical mastery and securing ${meta.marksImxo}% in the Imperial Mathematics Excellence Olympiad (Session 2026-27).`,
          rankText: `National Rank #${meta.marksImxo >= 95 ? 1 : meta.marksImxo >= 92 ? 2 : 3}  •  Distinction Honour`,
          academicSession: '2026-27',
        },
      });
    }
  }

  // Register Aarav for IECO (Online Exam Ready!)
  const aarav = studentRecords[0];
  await prisma.registration.upsert({
    where: { regNumber: 'IE26-IECO-C8-S001' },
    update: {},
    create: {
      regNumber: 'IE26-IECO-C8-S001',
      studentId: aarav.prof.id,
      examinationId: ieco.id,
      schoolId: aarav.sch.id,
      classLevel: '8',
      section: 'A',
      academicSession: '2026-27',
      mode: 'INDIVIDUAL',
      baseFee: 275,
      discountAmount: 0,
      finalFee: 275,
      status: 'APPROVED',
      paymentStatus: 'PAID',
      approvedAt: new Date('2026-10-01'),
    },
  });

  // Also register Ananya for IEEO pending approval for admin queue demo
  await prisma.registration.upsert({
    where: { regNumber: 'IE26-IEEO-C8-S002' },
    update: {},
    create: {
      regNumber: 'IE26-IEEO-C8-S002',
      studentId: studentRecords[1].prof.id,
      examinationId: ieeo.id,
      schoolId: studentRecords[1].sch.id,
      classLevel: '8',
      section: 'B',
      academicSession: '2026-27',
      mode: 'INDIVIDUAL',
      baseFee: 225,
      discountAmount: 0,
      finalFee: 225,
      status: 'PENDING_APPROVAL',
      paymentStatus: 'PAID',
    },
  });

  // 8. Certificate Templates
  const templates = [
    {
      name: 'Imperial Royal Gold - Excellence',
      category: 'EXCELLENCE',
      bodyTemplate: 'For demonstrating extraordinary analytical mastery and securing outstanding distinction in {{examination}}.',
      isDefault: true,
    },
    {
      name: 'Academic Council Merit Certificate',
      category: 'MERIT',
      bodyTemplate: 'For commendable scholastic merit and disciplined preparation in {{examination}}.',
      isDefault: false,
    },
    {
      name: 'National Participation Honour',
      category: 'PARTICIPATION',
      bodyTemplate: 'In appreciation of enthusiastic participation in {{examination}} conducted by The Imperial Express.',
      isDefault: false,
    },
    {
      name: 'Institutional School Recognition',
      category: 'SCHOOL_RECOGNITION',
      bodyTemplate: 'For exemplary academic leadership and nurturing Olympiad scholars during Session {{session}}.',
      isDefault: false,
    },
  ];
  for (const t of templates) {
    const exists = await prisma.certificateTemplate.findFirst({ where: { name: t.name } });
    if (!exists) await prisma.certificateTemplate.create({ data: t });
  }

  // 9. Question Bank (30+ crisp Olympiad MCQs linked to IEMO, IESO, IECO)
  const existingQCount = await prisma.question.count();
  if (existingQCount === 0) {
    const questionsData = [
      // Mathematics
      { subject: 'Mathematics', classLevel: '8', topic: 'Number Theory', difficulty: 'MEDIUM', questionText: 'What is the smallest positive integer that leaves a remainder of 2 when divided by 3, 4, and 5?', options: ['58', '62', '122', '32'], correctOption: 1, explanation: 'LCM(3,4,5) = 60. Adding remainder 2 gives 62.', marks: 2, negativeMarks: 0.25, examId: iemo.id },
      { subject: 'Mathematics', classLevel: '8', topic: 'Algebra', difficulty: 'EASY', questionText: 'If 3(x - 4) = 2x + 7, what is the value of x?', options: ['15', '17', '19', '21'], correctOption: 2, explanation: '3x - 12 = 2x + 7 => x = 19.', marks: 2, negativeMarks: 0.25, examId: iemo.id },
      { subject: 'Mathematics', classLevel: '8', topic: 'Geometry', difficulty: 'MEDIUM', questionText: 'The sum of interior angles of a regular octagon is:', options: ['720°', '900°', '1080°', '1260°'], correctOption: 2, explanation: '(n - 2) × 180° = 6 × 180° = 1080°.', marks: 2, negativeMarks: 0.25, examId: iemo.id },
      { subject: 'Mathematics', classLevel: '8', topic: 'Logical Reasoning', difficulty: 'MEDIUM', questionText: 'Find the missing number in the sequence: 2, 6, 12, 20, 30, __', options: ['38', '40', '42', '44'], correctOption: 2, explanation: 'Pattern is n(n+1): 1×2, 2×3, 3×4, 4×5, 5×6, 6×7 = 42.', marks: 2, negativeMarks: 0.25, examId: iemo.id },
      { subject: 'Mathematics', classLevel: '8', topic: 'Percentages', difficulty: 'EASY', questionText: 'A book marked at ₹400 is sold at a 15% discount. What is the selling price?', options: ['₹340', '₹350', '₹360', '₹385'], correctOption: 0, explanation: '15% of 400 is 60. 400 - 60 = ₹340.', marks: 2, negativeMarks: 0.25, examId: iemo.id },
      { subject: 'Mathematics', classLevel: '8', topic: 'Probability', difficulty: 'HARD', questionText: 'Two fair six-sided dice are rolled simultaneously. What is the probability of getting a sum of 9?', options: ['1/12', '1/9', '1/6', '5/36'], correctOption: 1, explanation: 'Favourable pairs: (3,6),(4,5),(5,4),(6,3) = 4 out of 36 = 1/9.', marks: 3, negativeMarks: 0.5, examId: iemo.id },
      { subject: 'Mathematics', classLevel: '8', topic: 'Mensuration', difficulty: 'MEDIUM', questionText: 'If the radius of a cylinder is doubled and its height is halved, how does its volume change?', options: ['Remains same', 'Doubles', 'Becomes four times', 'Halves'], correctOption: 1, explanation: 'V_new = π(2r)²(h/2) = 2πr²h = 2V.', marks: 2, negativeMarks: 0.25, examId: iemo.id },
      { subject: 'Mathematics', classLevel: '8', topic: 'Exponents', difficulty: 'MEDIUM', questionText: 'Evaluate: (2³ × 2⁵) ÷ 2⁶', options: ['2', '4', '8', '16'], correctOption: 1, explanation: '2^(3+5-6) = 2² = 4.', marks: 2, negativeMarks: 0.25, examId: iemo.id },
      // Science
      { subject: 'Science', classLevel: '8', topic: 'Force & Pressure', difficulty: 'EASY', questionText: 'Which unit is used to measure atmospheric pressure in the SI system?', options: ['Newton', 'Pascal', 'Joule', 'Watt'], correctOption: 1, explanation: 'Pressure = Force / Area, SI unit is Pascal (N/m²).', marks: 2, negativeMarks: 0, examId: ieso.id },
      { subject: 'Science', classLevel: '8', topic: 'Cell Biology', difficulty: 'EASY', questionText: 'Which organelle is popularly known as the powerhouse of the cell?', options: ['Ribosome', 'Golgi Body', 'Mitochondria', 'Lysosome'], correctOption: 2, explanation: 'Mitochondria generate ATP via cellular respiration.', marks: 2, negativeMarks: 0, examId: ieso.id },
      { subject: 'Science', classLevel: '8', topic: 'Light', difficulty: 'MEDIUM', questionText: 'If a light ray strikes a plane mirror making an angle of 35° with the mirror surface, what is the angle of reflection?', options: ['35°', '55°', '70°', '90°'], correctOption: 1, explanation: 'Angle with normal = 90° - 35° = 55°.', marks: 2, negativeMarks: 0, examId: ieso.id },
      { subject: 'Science', classLevel: '8', topic: 'Chemistry', difficulty: 'MEDIUM', questionText: 'Which gas is released when zinc reacts with dilute hydrochloric acid?', options: ['Oxygen', 'Nitrogen', 'Hydrogen', 'Carbon Dioxide'], correctOption: 2, explanation: 'Zn + 2HCl → ZnCl₂ + H₂↑.', marks: 2, negativeMarks: 0, examId: ieso.id },
      { subject: 'Science', classLevel: '8', topic: 'Sound', difficulty: 'MEDIUM', questionText: 'The loudness of a sound wave is primarily determined by its:', options: ['Frequency', 'Amplitude', 'Wavelength', 'Speed'], correctOption: 1, explanation: 'Loudness is proportional to the square of amplitude.', marks: 2, negativeMarks: 0, examId: ieso.id },
      { subject: 'Science', classLevel: '8', topic: 'Astronomy', difficulty: 'EASY', questionText: 'Which planet in our solar system has the highest surface temperature?', options: ['Mercury', 'Venus', 'Mars', 'Jupiter'], correctOption: 1, explanation: 'Runaway greenhouse effect makes Venus hotter than Mercury.', marks: 2, negativeMarks: 0, examId: ieso.id },
      // Computing & Logic
      { subject: 'Computing & Logic', classLevel: '8', topic: 'Number Systems', difficulty: 'EASY', questionText: 'What is the decimal equivalent of the binary number 10110?', options: ['20', '22', '24', '26'], correctOption: 1, explanation: '16 + 0 + 4 + 2 + 0 = 22.', marks: 2, negativeMarks: 0.25, examId: ieco.id },
      { subject: 'Computing & Logic', classLevel: '8', topic: 'Algorithms', difficulty: 'MEDIUM', questionText: 'Which searching algorithm requires the input array to be sorted beforehand?', options: ['Linear Search', 'Binary Search', 'Random Search', 'Sequential Scan'], correctOption: 1, explanation: 'Binary search halves a sorted search interval repeatedly.', marks: 2, negativeMarks: 0.25, examId: ieco.id },
      { subject: 'Computing & Logic', classLevel: '8', topic: 'Data Structures', difficulty: 'MEDIUM', questionText: 'A Stack follows which principle for inserting and removing elements?', options: ['FIFO', 'LIFO', 'Priority First', 'Random Access'], correctOption: 1, explanation: 'Stacks operate on Last-In, First-Out (LIFO).', marks: 2, negativeMarks: 0.25, examId: ieco.id },
      { subject: 'Computing & Logic', classLevel: '8', topic: 'Cyber Security', difficulty: 'EASY', questionText: 'Which protocol encrypts communication between a web browser and server?', options: ['HTTP', 'FTP', 'HTTPS', 'Telnet'], correctOption: 2, explanation: 'HTTPS uses TLS/SSL encryption.', marks: 2, negativeMarks: 0.25, examId: ieco.id },
      { subject: 'Computing & Logic', classLevel: '8', topic: 'Logic Gates', difficulty: 'HARD', questionText: 'An AND gate outputs 1 only when:', options: ['At least one input is 1', 'All inputs are 0', 'All inputs are 1', 'Inputs differ'], correctOption: 2, explanation: 'Logical conjunction requires all inputs to be true (1).', marks: 3, negativeMarks: 0.25, examId: ieco.id },
      { subject: 'Computing & Logic', classLevel: '8', topic: 'Flowcharts', difficulty: 'EASY', questionText: 'In standard flowchart notation, which shape represents a decision/condition?', options: ['Rectangle', 'Oval', 'Diamond', 'Parallelogram'], correctOption: 2, explanation: 'A diamond denotes a branching condition.', marks: 2, negativeMarks: 0.25, examId: ieco.id },
      // English
      { subject: 'English', classLevel: '8', topic: 'Vocabulary', difficulty: 'MEDIUM', questionText: 'Choose the closest synonym for the word "METICULOUS":', options: ['Careless', 'Thorough', 'Hasty', 'Ambiguous'], correctOption: 1, explanation: 'Meticulous means showing great attention to detail; thorough.', marks: 2, negativeMarks: 0, examId: ieeo.id },
      { subject: 'English', classLevel: '8', topic: 'Grammar', difficulty: 'EASY', questionText: 'Neither the coach nor the players _____ aware of the revised schedule.', options: ['is', 'was', 'were', 'has been'], correctOption: 2, explanation: 'Verb agrees with the nearer plural subject "players".', marks: 2, negativeMarks: 0, examId: ieeo.id },
      { subject: 'English', classLevel: '8', topic: 'Idioms', difficulty: 'MEDIUM', questionText: 'What does the idiom "burn the midnight oil" signify?', options: ['Waste valuable resources', 'Work or study late into the night', 'Create unnecessary conflict', 'Travel after sunset'], correctOption: 1, explanation: 'It refers to staying up late working or studying diligently.', marks: 2, negativeMarks: 0, examId: ieeo.id },
      { subject: 'English', classLevel: '8', topic: 'Figures of Speech', difficulty: 'MEDIUM', questionText: '"The classroom fell silent as a sleeping library." This sentence contains a:', options: ['Metaphor', 'Simile', 'Oxymoron', 'Hyperbole'], correctOption: 1, explanation: 'Direct comparison using "as" is a simile.', marks: 2, negativeMarks: 0, examId: ieeo.id },
    ];

    for (let i = 0; i < questionsData.length; i++) {
      const q = questionsData[i];
      const created = await prisma.question.create({
        data: {
          subject: q.subject,
          classLevel: q.classLevel,
          topic: q.topic,
          difficulty: q.difficulty,
          questionText: q.questionText,
          options: JSON.stringify(q.options),
          correctOption: q.correctOption,
          explanation: q.explanation,
          marks: q.marks,
          negativeMarks: q.negativeMarks,
          isActive: true,
        },
      });
      await prisma.examQuestion.create({
        data: {
          examinationId: q.examId,
          questionId: created.id,
          sortOrder: i + 1,
          sectionLabel: q.difficulty === 'HARD' ? 'Achievers Section' : 'Core Section',
        },
      });
    }
  }

  // 10. Awards & Hall of Fame
  const existingAwards = await prisma.award.count();
  if (existingAwards === 0) {
    await prisma.award.createMany({
      data: [
        { title: 'National Gold Scholar', studentName: 'Aarav Sharma', studentId: studentRecords[0].prof.id, schoolName: schoolRecords[0].schoolName, schoolId: schoolRecords[0].id, classLevel: '8', examinationId: iemo.id, examinationName: 'IEMO 2026-27', category: 'NATIONAL_TOPPER', rank: 'National Rank 1', medal: 'GOLD', academicSession: '2026-27', achievementText: 'Scored 96/100 in the Imperial Mathematics Excellence Olympiad.', approved: true, featured: true },
        { title: 'National Gold Scholar', studentName: 'Ananya Iyer', studentId: studentRecords[1].prof.id, schoolName: schoolRecords[2].schoolName, schoolId: schoolRecords[2].id, classLevel: '8', examinationId: ieso.id, examinationName: 'IESO 2026-27', category: 'NATIONAL_TOPPER', rank: 'National Rank 1', medal: 'GOLD', academicSession: '2026-27', achievementText: 'Topped Science Experimental Reasoning nationwide with 95/100.', approved: true, featured: true },
        { title: 'Senior Division Champion', studentName: 'Diya Verma', studentId: studentRecords[3].prof.id, schoolName: schoolRecords[0].schoolName, schoolId: schoolRecords[0].id, classLevel: '9', examinationId: iemo.id, examinationName: 'IEMO 2026-27', category: 'TOP_5', rank: 'National Rank 1 (Class 9)', medal: 'GOLD', academicSession: '2026-27', achievementText: 'Distinguished performance across Algebra and Combinatorics.', approved: true, featured: true },
        { title: 'State Silver Medalist', studentName: 'Kabir Mehta', studentId: studentRecords[2].prof.id, schoolName: schoolRecords[1].schoolName, schoolId: schoolRecords[1].id, classLevel: '7', examinationId: iemo.id, examinationName: 'IEMO 2026-27', category: 'STATE_TOPPER', rank: 'State Rank 1 (Maharashtra)', medal: 'SILVER', academicSession: '2026-27', achievementText: 'Achieved 91% in Class 7 National Mathematics tier.', approved: true, featured: true },
        { title: 'Young Scientist Laureate', studentName: 'Rohan Kulkarni', studentId: studentRecords[4].prof.id, schoolName: schoolRecords[1].schoolName, schoolId: schoolRecords[1].id, classLevel: '6', examinationId: ieso.id, examinationName: 'IESO 2026-27', category: 'CLASS_TOPPER', rank: 'Class Rank 1', medal: 'GOLD', academicSession: '2026-27', achievementText: 'Highest score in Scientific Reasoning across western zone.', approved: true, featured: true },
        { title: 'School of Academic Excellence', studentName: "St. Xavier's Imperial Academy", schoolName: "St. Xavier's Imperial Academy", schoolId: schoolRecords[0].id, classLevel: 'All', examinationName: 'Annual Council Trophy', category: 'SCHOOL_EXCELLENCE', rank: 'Best Performing Institution', medal: 'TROPHY', academicSession: '2026-27', achievementText: 'Honoured for highest cumulative distinction rate across 4 Olympiads.', approved: true, featured: true },
      ],
    });
  }

  // 11. Resources (Syllabus, Sample Papers, Practice Sets, Guidelines, Answer Keys)
  const existingRes = await prisma.resource.count();
  if (existingRes === 0) {
    await prisma.resource.createMany({
      data: [
        { title: 'IEMO Mathematics Complete Syllabus (Classes 4–9)', category: 'SYLLABUS', classLevel: '8', subject: 'Mathematics', examinationId: iemo.id, fileUrl: '/api/resources/generated/iemo-syllabus', fileName: 'IEMO-Syllabus-2026-27.pdf', fileSize: '248 KB', description: 'Section-wise curriculum blueprint covering Logical Reasoning, Core Math, and Achievers topics.', accessLevel: 'PUBLIC', downloads: 142 },
        { title: 'IESO Science Official Syllabus Blueprint', category: 'SYLLABUS', classLevel: '8', subject: 'Science', examinationId: ieso.id, fileUrl: '/api/resources/generated/ieso-syllabus', fileName: 'IESO-Syllabus-2026-27.pdf', fileSize: '215 KB', description: 'Topic weightage for Physics, Chemistry, Biology, and Experimental Inquiry.', accessLevel: 'PUBLIC', downloads: 118 },
        { title: 'IEEO English Olympiad Curriculum Guide', category: 'SYLLABUS', classLevel: '6', subject: 'English', examinationId: ieeo.id, fileUrl: '/api/resources/generated/ieeo-syllabus', fileName: 'IEEO-Syllabus-2026-27.pdf', fileSize: '192 KB', description: 'Comprehension standards, grammar progression, and vocabulary tiers.', accessLevel: 'PUBLIC', downloads: 86 },
        { title: 'IECO Computing & Logic Syllabus', category: 'SYLLABUS', classLevel: '8', subject: 'Computing & Logic', examinationId: ieco.id, fileUrl: '/api/resources/generated/ieco-syllabus', fileName: 'IECO-Syllabus-2026-27.pdf', fileSize: '204 KB', description: 'Algorithmic logic, binary systems, flowcharts, and cyber safety modules.', accessLevel: 'PUBLIC', downloads: 94 },
        { title: 'IEMO Sample Question Paper – Set A', category: 'SAMPLE_PAPER', classLevel: '8', subject: 'Mathematics', examinationId: iemo.id, fileUrl: '/api/resources/generated/iemo-sample-a', fileName: 'IEMO-Class8-Sample-A.pdf', fileSize: '310 KB', description: 'Full-length specimen paper mirroring the 2026-27 examination pattern.', accessLevel: 'PUBLIC', downloads: 215 },
        { title: 'IESO Sample Question Paper – Set A', category: 'SAMPLE_PAPER', classLevel: '7', subject: 'Science', examinationId: ieso.id, fileUrl: '/api/resources/generated/ieso-sample-a', fileName: 'IESO-Class7-Sample-A.pdf', fileSize: '295 KB', description: 'Illustrative multiple-choice science questions with difficulty indicators.', accessLevel: 'PUBLIC', downloads: 163 },
        { title: 'IECO Practice Workbook – Algorithmic Reasoning', category: 'PRACTICE_SET', classLevel: '8', subject: 'Computing & Logic', examinationId: ieco.id, fileUrl: '/api/resources/generated/ieco-practice', fileName: 'IECO-Practice-Set.pdf', fileSize: '275 KB', description: 'Targeted logic puzzles, dry-run tracing, and pattern recognition drills.', accessLevel: 'PUBLIC', downloads: 129 },
        { title: 'Official Candidate Examination Guidelines 2026-27', category: 'GUIDELINE', subject: 'General', fileUrl: '/api/resources/generated/guidelines-2026', fileName: 'Imperial-Express-Guidelines.pdf', fileSize: '180 KB', description: 'Reporting schedules, OMR rules, online exam proctoring norms, and code of conduct.', accessLevel: 'PUBLIC', downloads: 304 },
        { title: 'IEMO 2026-27 Provisional Answer Key', category: 'ANSWER_KEY', classLevel: '8', subject: 'Mathematics', examinationId: iemo.id, fileUrl: '/api/resources/generated/iemo-key', fileName: 'IEMO-Answer-Key-2026.pdf', fileSize: '142 KB', description: 'Verified answer key released by the Academic Evaluation Board.', accessLevel: 'PUBLIC', downloads: 178 },
      ],
    });
  }

  // 12. Announcements / News
  const announcements = [
    {
      title: 'Registrations Open for Academic Session 2026–27 National Olympiads',
      slug: 'registrations-open-2026-27',
      category: 'EXAM',
      summary: 'Both individual students (Classes 4–9) and partner schools can now register online for all six Imperial Express assessments.',
      content: 'The Imperial Express Academic Council is pleased to announce the commencement of online registrations for the 2026–27 National Olympiad cycle. Six flagship assessments spanning Mathematics (IEMO), Science (IESO), English (IEEO), Computing & Logic (IECO), General Knowledge (IEGO), and Social Studies (IESSO) are open for Classes 4 to 9. Schools may utilise the dedicated Bulk Registration Portal with Excel template upload support.',
      important: true,
      pinned: true,
    },
    {
      title: 'IEMO & IESO Provisional Results Declared with National Rankings',
      slug: 'iemo-ieso-results-declared',
      category: 'RESULT',
      summary: 'Students and schools can download detailed scorecards, subject breakdowns, and digital Certificates of Excellence.',
      content: 'Evaluation for the early cohort of the Imperial Mathematics Excellence Olympiad (IEMO) and Imperial Science Excellence Olympiad (IESO) has been completed. Verified scorecards displaying School, Class, District, State, and National ranks are now live on the Results portal. Certificates carry scannable QR verification IDs.',
      important: true,
      pinned: true,
    },
    {
      title: 'Admit Cards Published for Delhi, Mumbai, Bengaluru & Kolkata Centres',
      slug: 'admit-cards-published-major-centres',
      category: 'SCHEDULE',
      summary: 'Registered candidates can download QR-verified PDF Hall Tickets from their Student or School Dashboards.',
      content: 'Approved candidates with confirmed fee payments can now download their official Admit Cards directly from their dashboard. Please verify your Roll Number, candidate name, examination slot, and reporting centre details at least 7 days prior to the examination.',
      important: false,
      pinned: false,
    },
    {
      title: 'Annual Academic Felicitation & Top 5 Scholars Conclave Announced',
      slug: 'annual-felicitation-conclave-2027',
      category: 'AWARD',
      summary: 'National medalists, school toppers, and distinguished educators will be honoured in New Delhi.',
      content: 'The Imperial Express Annual Felicitation Ceremony will celebrate top rank holders from Classes 4 through 9 alongside Partner Schools of Excellence. Gold, Silver, and Bronze medals, scholarship citations, and Teacher Appreciation Honours will be conferred by eminent academicians.',
      important: false,
      pinned: false,
    },
  ];
  for (const a of announcements) {
    await prisma.announcement.upsert({ where: { slug: a.slug }, update: {}, create: a });
  }

  // 13. Gallery Items (curated SVG/geometric architectural art banners generated via API or clean data URIs — let's use crisp public API route URLs or clean static SVGs in /public/gallery)
  const existingGallery = await prisma.galleryItem.count();
  if (existingGallery === 0) {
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

  // 14. FAQs
  const existingFaqs = await prisma.faq.count();
  if (existingFaqs === 0) {
    await prisma.faq.createMany({
      data: [
        { category: 'Registration', question: 'Who can participate in The Imperial Express Olympiads?', answer: 'Students enrolled in Classes 4 to 9 across recognised CBSE, ICSE/CISCE, State Boards, IB, and Cambridge schools can participate either individually or through their school.', sortOrder: 1 },
        { category: 'Registration', question: 'Can a student register individually without a school nomination?', answer: 'Yes. Individual online registration is supported whenever enabled by the Academic Council. Students receive the same roll number, admit card, national ranking, and certificate eligibility.', sortOrder: 2 },
        { category: 'Schools', question: 'How does bulk school registration work?', answer: 'Approved schools can log in to the School Portal, download our structured Excel/CSV template, upload student rosters in bulk, review fee totals, and complete consolidated registration in minutes.', sortOrder: 3 },
        { category: 'Payments', question: 'What payment methods are accepted and are receipts issued?', answer: 'We support UPI, Debit/Credit Cards, and Net Banking through our configurable Indian payment gateway. Every verified transaction generates a downloadable PDF receipt with a QR verification code.', sortOrder: 4 },
        { category: 'Examinations', question: 'Are Admit Cards mandatory for appearing in the examination?', answer: 'Yes. Printed Admit Cards containing your unique Roll Number, centre details, and QR token are required for offline centres. Online candidates also verify their Roll Number before launching the test.', sortOrder: 5 },
        { category: 'Results', question: 'How are rankings calculated when two students get the same marks?', answer: 'Our ranking engine supports administrator-configured tie-breaking rules, including percentage precision, age/date-of-birth tie-breakers, and standard competition ranking across School, Class, District, State, and National tiers.', sortOrder: 6 },
        { category: 'Certificates', question: 'How can institutions or parents verify a certificate online?', answer: 'Every Imperial Express certificate includes a unique Certificate Number and Verification ID (plus QR code). Visit the Verify Certificate page and enter the code for instant authenticity validation.', sortOrder: 7 },
      ],
    });
  }

  // 15. CMS Pages
  const cmsPages = [
    {
      slug: 'about',
      title: 'About The Imperial Express',
      heroBadge: 'Institutional Profile',
      subtitle: 'Advancing rigorous scholastic assessment and intellectual curiosity for India’s rising generation of scholars.',
      content: 'Founded by a coalition of veteran educators, assessment psychometricians, and Olympiad mentors, THE IMPERIAL EXPRESS is a national-level scholastic examination body dedicated to nurturing analytical depth beyond rote memorisation.\n\nOur examination framework blends conceptual mastery, applied logic, and international benchmarking across Classes 4 through 9 — empowering students to discover their academic strengths and empowering schools with actionable diagnostic insights.\n\nEvery examination is crafted by an independent Academic Council, evaluated through transparent grading protocols, and certified with cryptographically verifiable digital credentials.',
      metaTitle: 'About Us | THE IMPERIAL EXPRESS',
      metaDescription: 'Learn about The Imperial Express National Olympiad & Scholastic Assessment Council.',
    },
    {
      slug: 'vision-mission',
      title: 'Our Vision & Mission',
      heroBadge: 'Guiding Charter',
      subtitle: 'Building a trusted benchmark of academic distinction, fairness, and lifelong intellectual ambition.',
      content: 'OUR VISION\nTo stand as India’s most respected and student-centred scholastic assessment institution — inspiring every learner to think critically, compete honourably, and achieve global academic standards.\n\nOUR MISSION\n• Design fair, scientifically structured Olympiad examinations that reward deep conceptual thinking.\n• Provide equitable access through both school-based and individual digital participation.\n• Deliver transparent, multi-tiered rankings and diagnostic performance analytics to students, parents, and teachers.\n• Celebrate excellence through scholarships, national medals, verifiable digital certificates, and institutional recognition.',
      metaTitle: 'Vision & Mission | THE IMPERIAL EXPRESS',
      metaDescription: 'The guiding vision and mission of The Imperial Express assessment platform.',
    },
    {
      slug: 'terms',
      title: 'Terms & Conditions',
      heroBadge: 'Legal Governance',
      subtitle: 'Governing terms for candidates, parents, schools, and users of The Imperial Express platform.',
      content: 'By accessing THE IMPERIAL EXPRESS portal or submitting a registration, users agree to provide accurate academic and identity details. Registrations are confirmed solely upon verified payment confirmation and council approval.\n\nThe Academic Council reserves the right to reschedule examinations due to unforeseen administrative or safety contingencies, with timely official notice to all registered candidates.',
    },
    {
      slug: 'privacy',
      title: 'Privacy Policy & Minor Data Safeguards',
      heroBadge: 'Data Stewardship',
      subtitle: 'Strict privacy protections designed specifically for school-age learners and participating institutions.',
      content: 'THE IMPERIAL EXPRESS collects only essential academic and contact data required for examination administration, admit card issuance, result publication, and certificate authentication.\n\nPARENTAL CONSENT FOR MINORS\nRegistrations for students under 18 require explicit parental or guardian consent (or verified school authorisation). Student contact details, addresses, and personal records are never displayed publicly or sold to third parties. Public result lookups require verification credentials.',
    },
    {
      slug: 'refund-policy',
      title: 'Refund & Cancellation Policy',
      heroBadge: 'Financial Policy',
      subtitle: 'Clear guidelines governing registration fee adjustments, duplicate payments, and cancellations.',
      content: 'Registration fees are generally non-refundable once an examination slot has been confirmed and question logistics initiated. However, verified duplicate transactions or cancelled examinations qualify for a full refund to the original payment source within 7–10 working days via the Admin Refund Management workflow.',
    },
    {
      slug: 'exam-rules',
      title: 'Examination Rules & Integrity Code',
      heroBadge: 'Academic Honesty',
      subtitle: 'Standards ensuring every score reflects genuine merit and effort.',
      content: 'Candidates must present a valid Admit Card and school identification. Electronic calculators, smartwatches, mobile phones, and external reference materials are strictly prohibited. Any form of impersonation, answer-sharing, or tab-switching tampering in online mode results in immediate disqualification.',
    },
    {
      slug: 'student-guidelines',
      title: 'Student Participation Guidelines',
      heroBadge: 'Candidate Handbook',
      subtitle: 'Checklist for smooth registration, preparation, and examination day readiness.',
      content: '1. Verify your Class, Section, and School spelling before completing registration.\n2. Download your syllabus blueprint and specimen papers from the Academic Resources section.\n3. Attempt practice tests to build time management confidence.\n4. Save your Registration Number and Roll Number securely for Admit Cards, Results, and Certificates.',
    },
    {
      slug: 'school-guidelines',
      title: 'School Participation Guidelines',
      heroBadge: 'Institutional Handbook',
      subtitle: 'End-to-end participation norms for partner school coordinators and principals.',
      content: 'Partner schools nominate an authorised Examination Coordinator who verifies student rosters, ensures accurate Class mapping, submits bulk registrations through our Excel template, and assists in distributing physical medals, certificates, and institutional recognition awards.',
    },
    {
      slug: 'data-protection',
      title: 'Data Protection Policy',
      heroBadge: 'Security Compliance',
      subtitle: 'Technical safeguards protecting student records, assessment integrity, and financial metadata.',
      content: 'All passwords are stored using salted bcrypt hashing. Sessions use signed HTTP-only cookies with role-based access enforcement across seven distinct permission tiers. Payment card details are never stored on our servers; payment verification occurs strictly server-side through signed gateway webhooks. Administrative modifications to results maintain an immutable audit trail.',
    },
  ];
  for (const p of cmsPages) {
    await prisma.cmsPage.upsert({ where: { slug: p.slug }, update: {}, create: p });
  }

  // 16. Notification Templates
  const templatesNotif = [
    { code: 'REG_CONFIRMED', name: 'Registration Confirmed', channel: 'EMAIL', subject: 'Registration Confirmed – {{regNumber}} | THE IMPERIAL EXPRESS', body: 'Dear {{name}},\n\nYour registration for {{examTitle}} (Session 2026-27) has been received.\nRegistration Number: {{regNumber}}\nFee Paid: INR {{amount}}\n\nYou can track your status and download your receipt from the Student Dashboard.\n\nWarm regards,\nThe Imperial Express Academic Council' },
    { code: 'PAYMENT_SUCCESS', name: 'Payment Confirmation', channel: 'EMAIL', subject: 'Payment Receipt – {{orderRef}}', body: 'Dear {{name}},\n\nWe have verified your payment of INR {{amount}} (Ref: {{transactionRef}}).\nThank you for enrolling with THE IMPERIAL EXPRESS.' },
    { code: 'REG_APPROVED', name: 'Registration Approved', channel: 'EMAIL', subject: 'Registration Approved – {{regNumber}}', body: 'Dear {{name}},\n\nYour registration {{regNumber}} for {{examTitle}} is now APPROVED. Your Admit Card will be published prior to the examination date.' },
    { code: 'SCHOOL_APPROVED', name: 'School Account Approved', channel: 'EMAIL', subject: 'Partner School Approved – {{schoolCode}}', body: 'Dear {{name}},\n\nCongratulations! {{schoolName}} (Code: {{schoolCode}}) has been approved. You may now log in to the School Portal to register students individually or in bulk.' },
    { code: 'ADMIT_READY', name: 'Admit Card Available', channel: 'EMAIL', subject: 'Admit Card Ready – Roll No {{rollNumber}}', body: 'Dear {{name}},\n\nYour Admit Card for {{examTitle}} is now live. Roll Number: {{rollNumber}}. Please log in and print your Hall Ticket.' },
    { code: 'RESULT_PUBLISHED', name: 'Result Declaration', channel: 'EMAIL', subject: 'Results Published – {{examTitle}}', body: 'Dear {{name}},\n\nResults for {{examTitle}} have been declared. Log in to view your scorecard, National/State/School ranks, and downloadable Certificate.' },
    { code: 'CERT_ISSUED', name: 'Certificate Available', channel: 'EMAIL', subject: 'Certificate Issued – {{certNumber}}', body: 'Dear {{name}},\n\nYour official {{category}} certificate ({{certNumber}}) is ready for download. Verification ID: {{verifyCode}}.' },
    { code: 'EXAM_REMINDER_SMS', name: 'Examination Reminder SMS', channel: 'SMS', body: 'IMPEXP Reminder: {{examCode}} exam is scheduled on {{examDate}}. Carry printed Admit Card (Roll: {{rollNumber}}).' },
  ];
  for (const nt of templatesNotif) {
    await prisma.notificationTemplate.upsert({ where: { code: nt.code }, update: {}, create: nt });
  }

  // 17. System Settings
  const settings = [
    { key: 'site_name', value: 'THE IMPERIAL EXPRESS', group: 'GENERAL', description: 'Official organisation brand title' },
    { key: 'site_tagline', value: 'National Olympiad & Scholastic Assessment Council', group: 'GENERAL', description: 'Subtitle shown across portal headers and PDFs' },
    { key: 'contact_email', value: 'info@theimperialexpress.com', group: 'GENERAL', description: 'Official helpdesk email' },
    { key: 'contact_phone', value: '+91 11 4088 2200', group: 'GENERAL', description: 'Official helpline telephone' },
    { key: 'office_address', value: 'Imperial Academic Bhawan, Plot 14, Institutional Area, Vasant Kunj, New Delhi – 110070', group: 'GENERAL', description: 'Registered office address' },
    { key: 'active_session', value: '2026-27', group: 'GENERAL', description: 'Current academic examination cycle' },
    { key: 'allow_individual_registration', value: 'true', group: 'REGISTRATION', description: 'Allow direct student online registrations' },
    { key: 'allow_school_bulk_registration', value: 'true', group: 'REGISTRATION', description: 'Allow school-based bulk CSV/Excel registrations' },
    { key: 'coupons_enabled', value: 'true', group: 'PAYMENT', description: 'Enable promotional scholarship coupon codes during checkout' },
    { key: 'ranking_tie_breaker', value: 'dob_younger', group: 'RANKING', description: 'Tie-breaker policy: dob_younger or standard' },
  ];
  for (const st of settings) {
    await prisma.systemSetting.upsert({ where: { key: st.key }, update: {}, create: st });
  }

  // 18. Sample Contact Enquiry & Support Ticket
  const existingTickets = await prisma.supportTicket.count();
  if (existingTickets === 0) {
    const t = await prisma.supportTicket.create({
      data: {
        ticketNumber: 'TKT-26DEMO01',
        userId: aarav.prof.userId,
        role: 'STUDENT',
        name: 'Aarav Sharma',
        email: aarav.meta.email,
        category: 'ADMIT_CARD',
        priority: 'LOW',
        subject: 'Question regarding exam centre reporting time',
        message: 'Could you please confirm if parents are allowed inside the main campus waiting area during IEMO?',
        status: 'RESOLVED',
      },
    });
    await prisma.supportTicketReply.create({
      data: {
        ticketId: t.id,
        senderName: 'Imperial Express Helpdesk',
        senderRole: 'ADMIN',
        message: 'Yes, designated parent seating is available outside the examination hall block. Candidates should report 30 minutes prior to start time.',
      },
    });
  }

  const existingEnquiries = await prisma.contactEnquiry.count();
  if (existingEnquiries === 0) {
    await prisma.contactEnquiry.create({
      data: {
        name: 'Dr. Kavita Rao',
        email: 'kavita.rao@sunriseschool.edu.in',
        phone: '9822334455',
        school: 'Sunrise Valley Public School, Pune',
        subject: 'Institutional affiliation for 180 students',
        message: 'We would like to register Classes 4 to 9 for IEMO and IESO in the 2026–27 cycle. Please share coordination timelines.',
        status: 'NEW',
      },
    });
  }

  console.log('Seed complete! Demo accounts:');
  console.log('  Super Admin: admin@imperialexpress.edu.in / Admin@123');
  console.log('  Exam Manager: exams@imperialexpress.edu.in / Admin@123');
  console.log('  School Coordinator: coordinator@stxavierdelhi.edu.in / School@123');
  console.log('  Student: aarav.sharma@student.imperial.edu / Student@123');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
