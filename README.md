# THE IMPERIAL EXPRESS — Complete Olympiad & Scholastic Assessment Platform

A full-stack, production-ready educational examination, registration, school portal, online examination, ranking, certificate verification, and enterprise administration platform built with **Next.js 14 (App Router)**, **TypeScript**, **Tailwind CSS**, **Prisma ORM**, **pdf-lib**, **QRCode**, **SheetJS (xlsx)**, and **Recharts**.

## Key Features
- **Complete Public Website (25+ pages + 7 legal/policy pages)**: Home, About, Vision & Mission, Assessments & Details, Exam Info, Schedule, Registration Hub, Student/School Registration, Syllabus, Sample Papers, Practice Papers, Guidelines, Exam Pattern, Fees, Awards, Hall of Fame, Results Lookup, Rankings, Certificates, QR Verification (`/verify/[code]`), News, Gallery, FAQ, Contact, and CMS-managed Policies.
- **5-Step Student Registration System**: Personal info + parental consent, Academic details, Examination selection, Review/Coupon/Server-side Payment verification, Confirmation with unique Registration Number, Student UID & QR-verified PDF receipt.
- **School Registration & Bulk Portal**: Admin-verified school onboarding, Excel/CSV template download, bulk student registration upload, student list export, consolidated payments, admit cards, school rankings, and support tickets.
- **Live Online Examination Engine**: Randomised questions & options, live countdown timer, auto-save, mark-for-review palette, auto-submit on expiry, negative marking, and protected answer-key release.
- **Result & Ranking Engine**: Manual or bulk Excel marks upload, audited mark corrections (`ResultAuditLog`), configurable tie-breaking rules, and automated School, Class, District, State & National ranking calculation.
- **Certificates & Public Verification**: Automated landscape prestige PDF certificates with scannable QR codes and instant public verification (`/verify/[code]`).
- **Central Admin Panel**: Analytics dashboard with real charts + 23 management tabs (Students, Schools, Staff Users, Examinations, Registrations, Payments/Refunds, Admit Cards, Question Bank, Results, Certificates, Awards, Resources, News, Gallery, CMS, FAQs, Enquiries, Tickets, Notification Templates/Logs, Reports XLSX/CSV/PDF, Settings/Coupons/Classes/Centres, Audit Logs).
- **AI Support Assistant**: Floating widget grounded in live database records with one-click escalation into a real `SupportTicket`.

## Quick Start
```bash
npm install
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
npm run dev
```

## Demo Accounts (Seeded)
| Role | Email | Password |
| :--- | :--- | :--- |
| Super Admin | `admin@imperialexpress.edu.in` | `Admin@123` |
| Exam Manager | `exams@imperialexpress.edu.in` | `Admin@123` |
| School Coordinator | `coordinator@stxavierdelhi.edu.in` | `School@123` |
| Student | `aarav.sharma@student.imperial.edu` | `Student@123` |

- **Demo Roll Numbers for Results Lookup**: `26IEMO080001`, `26IESO080002`
- **Demo Certificate Verification ID**: `IEV-2026-EXC-0001`
- **Demo Coupon Codes**: `IMPERIAL50`, `MERIT20`, `SCHOOL10`

## Production Configuration (`.env`)
Copy `.env.example` to `.env` and supply live credentials where needed:
- **PostgreSQL**: Change `provider = "postgresql"` in `prisma/schema.prisma` and set `DATABASE_URL` to your Postgres connection string, then run `npx prisma db push`.
- **Razorpay (India Payments)**: Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. When omitted, the platform explicitly operates in **Sandbox Verification Mode** (never pretending live money was collected).
- **SMTP Email**: Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. When omitted, dispatches are securely recorded in `NotificationLog` with status `LOGGED_NOT_CONFIGURED`.
- **SMS Provider**: Set `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID`.
- **Security**: Set a strong 64-character random `JWT_SECRET` and production `APP_URL`.
