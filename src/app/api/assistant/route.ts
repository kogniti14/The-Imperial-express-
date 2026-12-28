import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { formatDate } from '@/lib/utils';
import { OFFICIAL_FAQS, getFaqPlainText } from '@/lib/official-faqs';

const schema = z.object({
  message: z.string().min(1).max(600),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Ask a question to start.' }, { status: 400 });
    }

    const q = parsed.data.message.toLowerCase();

    // Ground responses in real live database records
    if (q.includes('fee') || q.includes('cost') || q.includes('price') || q.includes('coupon')) {
      const exams = await prisma.examination.findMany({
        where: { status: 'PUBLISHED' },
        select: { shortTitle: true, title: true, fee: true },
        orderBy: { examDate: 'asc' },
      });
      const lines = exams.map((e) => `• ${e.shortTitle} (${e.title}): ₹${e.fee}`).join('\n');
      return NextResponse.json({
        reply: `Here are the official 2026–27 examination fees:\n${lines}\n\nEarly-bird or institutional coupon codes (like IMPERIAL50) can be applied at checkout if active.`,
        links: [{ label: 'View Registration Fees', href: '/fees' }, { label: 'Register Now', href: '/register/student' }],
        canEscalate: false,
      });
    }

    if (q.includes('date') || q.includes('schedule') || q.includes('when') || q.includes('deadline')) {
      const exams = await prisma.examination.findMany({
        where: { status: 'PUBLISHED' },
        select: { shortTitle: true, examDate: true, registrationCloseAt: true, examTimeSlot: true },
        orderBy: { examDate: 'asc' },
      });
      const lines = exams
        .map((e) => `• ${e.shortTitle}: Exam on ${formatDate(e.examDate)} (${e.examTimeSlot}) | Last date: ${formatDate(e.registrationCloseAt)}`)
        .join('\n');
      return NextResponse.json({
        reply: `Official Examination Schedule (Session 2026–27):\n${lines}`,
        links: [{ label: 'Full Exam Schedule', href: '/schedule' }],
        canEscalate: false,
      });
    }

    if (q.includes('register') || q.includes('enroll') || q.includes('school')) {
      const settings = await prisma.systemSetting.findMany({
        where: { key: { in: ['allow_individual_registration', 'allow_school_bulk_registration'] } },
      });
      const indiv = settings.find((s) => s.key === 'allow_individual_registration')?.value !== 'false';
      const bulk = settings.find((s) => s.key === 'allow_school_bulk_registration')?.value !== 'false';
      return NextResponse.json({
        reply: `Current Registration Modes:\n• Individual Student Registration: ${indiv ? 'OPEN' : 'Currently Closed'}\n• School Bulk Registration: ${bulk ? 'OPEN' : 'Currently Closed'}\n\nStudents complete a 5-step verified registration. Schools register for approval and can upload rosters via Excel/CSV.`,
        links: [
          { label: 'Register as Student', href: '/register/student' },
          { label: 'Register Your School', href: '/register/school' },
        ],
        canEscalate: false,
      });
    }

    if (q.includes('result') || q.includes('rank') || q.includes('scorecard') || q.includes('marks')) {
      const published = await prisma.examination.findMany({ where: { resultsPublished: true }, select: { shortTitle: true, title: true } });
      const list = published.length
        ? published.map((e) => `• ${e.shortTitle} – ${e.title}`).join('\n')
        : 'Results are currently under evaluation.';
      return NextResponse.json({
        reply: `Published Results currently live:\n${list}\n\nEnter your Roll Number or Registration Number on the Results portal to view scorecards and School, Class, District, State & National ranks.`,
        links: [{ label: 'Check Results', href: '/results' }, { label: 'View Rankings', href: '/rankings' }],
        canEscalate: false,
      });
    }

    if (q.includes('certificate') || q.includes('verify') || q.includes('qr')) {
      return NextResponse.json({
        reply: 'Every certificate issued by THE IMPERIAL EXPRESS carries a unique Certificate Number, Verification ID, and scannable QR code. Anyone can authenticate it immediately on the Verify Certificate page.',
        links: [{ label: 'Verify Certificate', href: '/verify' }, { label: 'Certificates Overview', href: '/certificates' }],
        canEscalate: false,
      });
    }

    if (q.includes('admit') || q.includes('roll')) {
      return NextResponse.json({
        reply: 'Once your registration payment is verified and your admit card is published, you can download your QR-verified PDF Admit Card with your assigned Roll Number directly from your Student Dashboard or School Portal.',
        links: [{ label: 'Student Login', href: '/login/student' }, { label: 'School Login', href: '/login/school' }],
        canEscalate: false,
      });
    }

    if (q.includes('syllabus') || q.includes('sample') || q.includes('paper') || q.includes('practice')) {
      return NextResponse.json({
        reply: 'Class-wise syllabi, sample question papers, practice sets, and examination guidelines are available as instant PDF downloads in the Academic Resources section.',
        links: [{ label: 'Syllabus', href: '/syllabus' }, { label: 'Sample Papers', href: '/sample-papers' }],
        canEscalate: false,
      });
    }

    // Try FAQ keyword matching (DB FAQs first, then official 57-question FAQ corpus)
    const keywords = q.split(/\s+/).filter((w) => w.length > 3);
    const faqs = await prisma.faq.findMany({ where: { published: true } });
    const match = faqs.find((f) => {
      const hay = `${f.question} ${f.answer}`.toLowerCase();
      return keywords.some((w) => hay.includes(w));
    });
    if (match) {
      return NextResponse.json({
        reply: `${match.question}\n\n${match.answer}`,
        links: [{ label: 'View All FAQs', href: '/faq' }],
        canEscalate: true,
      });
    }

    const officialMatch = OFFICIAL_FAQS.map((f) => {
      const plain = getFaqPlainText(f);
      const hay = `${f.category} ${f.question} ${plain}`.toLowerCase();
      const score = keywords.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
      return { faq: f, plain, score };
    })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)[0];

    if (officialMatch) {
      return NextResponse.json({
        reply: `${officialMatch.faq.question}\n\n${officialMatch.plain}`,
        links: [{ label: 'View All FAQs', href: `/faq#${officialMatch.faq.id}` }],
        canEscalate: true,
      });
    }

    return NextResponse.json({
      reply: 'I could not locate a specific verified answer for that question. Would you like me to escalate this directly to our human support desk as a Support Ticket?',
      links: [{ label: 'Contact Support', href: '/contact' }],
      canEscalate: true,
    });
  } catch {
    return NextResponse.json({ error: 'Support assistant temporarily unavailable.' }, { status: 500 });
  }
}
