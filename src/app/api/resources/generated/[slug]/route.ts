import { NextResponse } from 'next/server';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import prisma from '@/lib/prisma';

const RESOURCE_CONTENT: Record<string, { title: string; subtitle: string; sections: Array<{ heading: string; bullets: string[] }> }> = {
  'iemo-syllabus': {
    title: 'IEMO – Mathematics Excellence Olympiad Syllabus',
    subtitle: 'Academic Session 2026–27  |  Classes 4 to 9',
    sections: [
      { heading: 'Section A – Logical Reasoning (20 Marks)', bullets: ['Number & letter series, analogies, and coding-decoding', 'Mirror images, spatial visualization, and embedded figures', 'Blood relations, direction sense, and syllogisms'] },
      { heading: 'Section B – Core Mathematics (50 Marks)', bullets: ['Number theory, fractions, decimals, ratios, and percentages', 'Algebraic identities, linear equations, and exponents', 'Euclidean geometry, triangles, circles, mensuration, and probability'] },
      { heading: 'Section C – Achievers Challenge (30 Marks)', bullets: ['Multi-step non-routine Olympiad problems', 'Higher-order combinatorics and pattern proofs'] },
    ],
  },
  'ieso-syllabus': {
    title: 'IESO – Science Excellence Olympiad Syllabus',
    subtitle: 'Academic Session 2026–27  |  Classes 4 to 9',
    sections: [
      { heading: 'Section A – Scientific Reasoning (20 Marks)', bullets: ['Hypothesis testing, graph interpretation, and observation skills'] },
      { heading: 'Section B – Core Science (55 Marks)', bullets: ['Physics: Force, pressure, light, sound, electricity, and motion', 'Chemistry: Matter, acids-bases-salts, metals, and chemical reactions', 'Biology: Cell structure, ecosystems, nutrition, and human systems'] },
      { heading: 'Section C – Experimental Analysis (25 Marks)', bullets: ['Laboratory setup analysis, data inference, and environmental science'] },
    ],
  },
  'iemo-sample-a': {
    title: 'IEMO Sample Question Paper – Set A',
    subtitle: 'Specimen Paper  |  Duration: 60 Minutes  |  Max Marks: 100',
    sections: [
      { heading: 'Sample Questions', bullets: [
        'Q1. Smallest positive integer leaving remainder 2 when divided by 3, 4, and 5? (A) 58  (B) 62  (C) 122  (D) 32',
        'Q2. Solve 3(x - 4) = 2x + 7. (A) 15  (B) 17  (C) 19  (D) 21',
        'Q3. Sum of interior angles of a regular octagon: (A) 720  (B) 900  (C) 1080  (D) 1260 degrees',
        'Q4. Next term in 2, 6, 12, 20, 30, __ : (A) 38  (B) 40  (C) 42  (D) 44',
        'Q5. Two dice rolled together: probability of sum 9? (A) 1/12  (B) 1/9  (C) 1/6  (D) 5/36',
      ] },
      { heading: 'Answer Key Hints', bullets: ['1-B (LCM 60+2=62) | 2-C (x=19) | 3-C (1080 deg) | 4-C (6x7=42) | 5-B (4/36=1/9)'] },
    ],
  },
};

export async function GET(_req: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const matchedRes = await prisma.resource.findFirst({ where: { fileUrl: { endsWith: slug } } });
    if (matchedRes) {
      await prisma.resource.update({ where: { id: matchedRes.id }, data: { downloads: { increment: 1 } } });
    }

    const meta = RESOURCE_CONTENT[slug] || {
      title: matchedRes?.title || 'THE IMPERIAL EXPRESS – Official Academic Resource',
      subtitle: `Session 2026–27  |  ${matchedRes?.subject || 'Scholastic Assessment'}`,
      sections: [
        {
          heading: 'Overview',
          bullets: [
            matchedRes?.description || 'Prepared by The Imperial Express Academic Council.',
            'Aligned with national and international Olympiad benchmarks for Classes 4 to 9.',
            'Use alongside the Student Dashboard practice examination module for timed readiness.',
          ],
        },
        {
          heading: 'Examination Day Guidelines',
          bullets: [
            'Carry your printed QR-verified Admit Card and valid school ID card.',
            'Report 30 minutes prior to the scheduled examination time slot.',
            'Electronic calculators, smartwatches, and reference materials are prohibited.',
          ],
        },
      ],
    };

    const doc = await PDFDocument.create();
    const page = doc.addPage([595.28, 841.89]);
    const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
    const sans = await doc.embedFont(StandardFonts.Helvetica);
    const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

    const navy = rgb(0.043, 0.09, 0.188);
    const gold = rgb(0.773, 0.608, 0.22);

    page.drawRectangle({ x: 0, y: 740, width: 595.28, height: 102, color: navy });
    page.drawRectangle({ x: 0, y: 736, width: 595.28, height: 4, color: gold });
    page.drawText('THE IMPERIAL EXPRESS', { x: 42, y: 800, size: 18, font: serifBold, color: rgb(0.95, 0.87, 0.65) });
    page.drawText(meta.title.replace(/[^\x20-\x7E]/g, ' ').slice(0, 62), { x: 42, y: 774, size: 13, font: sansBold, color: rgb(1, 1, 1) });
    page.drawText(meta.subtitle.replace(/[^\x20-\x7E]/g, ' '), { x: 42, y: 754, size: 9.5, font: sans, color: gold });

    let y = 698;
    for (const sec of meta.sections) {
      page.drawText(sec.heading.replace(/[^\x20-\x7E]/g, ' '), { x: 42, y, size: 12, font: sansBold, color: navy });
      page.drawLine({ start: { x: 42, y: y - 5 }, end: { x: 552, y: y - 5 }, thickness: 1, color: gold });
      y -= 24;
      for (const b of sec.bullets) {
        page.drawText(`- ${b.replace(/[^\x20-\x7E]/g, ' ').slice(0, 88)}`, { x: 50, y, size: 10, font: sans, color: rgb(0.15, 0.2, 0.28) });
        y -= 18;
      }
      y -= 14;
    }

    page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 44, color: navy });
    page.drawText('Official Academic Publication  |  THE IMPERIAL EXPRESS Assessment Council', {
      x: 42,
      y: 18,
      size: 8.5,
      font: sans,
      color: rgb(0.92, 0.85, 0.65),
    });

    const pdfBytes = await doc.save();
    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${matchedRes?.fileName || `${slug}.pdf`}"`,
      },
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Unable to generate resource PDF.' }, { status: 500 });
  }
}
