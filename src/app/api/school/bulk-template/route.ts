import { NextResponse } from 'next/server';
import { buildXlsxBuffer } from '@/lib/excel';

export async function GET() {
  const headers = [
    'full_name',
    'email',
    'parent_name',
    'parent_mobile',
    'date_of_birth',
    'gender',
    'current_class',
    'section',
  ];
  const sampleRows = [
    ['Riya Sharma', 'riya.sharma@example.edu', 'Rajesh Sharma', '9876501234', '2014-05-12', 'Female', '7', 'A'],
    ['Arjun Patel', 'arjun.patel@example.edu', 'Suresh Patel', '9876505678', '2013-11-20', 'Male', '8', 'B'],
  ];

  const buffer = await buildXlsxBuffer('Students', headers, sampleRows);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="Imperial-Express-Bulk-Student-Template.xlsx"',
    },
  });
}
