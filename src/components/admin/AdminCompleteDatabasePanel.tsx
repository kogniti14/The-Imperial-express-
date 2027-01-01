'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2, Download, Eye, FileSpreadsheet, FileText, Search, Users, X, RefreshCw, ShieldCheck,
} from 'lucide-react';

export function AdminCompleteDatabasePanel() {
  const [subTab, setSubTab] = useState<'students' | 'schools'>('students');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<any>({});
  const [schools, setSchools] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 50, total: 0, totalPages: 1 });

  const [q, setQ] = useState('');
  const [classLevel, setClassLevel] = useState('');
  const [filterSchoolId, setFilterSchoolId] = useState('');
  const [regStatus, setRegStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [resultStatus, setResultStatus] = useState('');
  const [certStatus, setCertStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [studentModal, setStudentModal] = useState<{ student: any; activity: any[] } | null>(null);
  const [schoolModal, setSchoolModal] = useState<any>(null);
  const [modalLoading, setModalLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q) sp.set('q', q);
      if (classLevel) sp.set('classLevel', classLevel);
      if (filterSchoolId) sp.set('filterSchoolId', filterSchoolId);
      if (regStatus) sp.set('regStatus', regStatus);
      if (paymentStatus) sp.set('paymentStatus', paymentStatus);
      if (resultStatus) sp.set('resultStatus', resultStatus);
      if (certStatus) sp.set('certStatus', certStatus);
      if (dateFrom) sp.set('dateFrom', dateFrom);
      if (dateTo) sp.set('dateTo', dateTo);
      sp.set('page', String(page));
      sp.set('limit', '50');
      const res = await fetch(`/api/admin/database?${sp.toString()}`);
      const d = await res.json();
      if (res.ok) {
        setSummary(d.summary || {});
        setSchools(Array.isArray(d.schools) ? d.schools : []);
        setStudents(Array.isArray(d.students) ? d.students : []);
        setPagination(d.pagination || { page: 1, limit: 50, total: 0, totalPages: 1 });
      }
    } finally {
      setLoading(false);
    }
  }, [q, classLevel, filterSchoolId, regStatus, paymentStatus, resultStatus, certStatus, dateFrom, dateTo, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function openStudent(studentId: string) {
    setModalLoading(true);
    try {
      const r = await fetch(`/api/admin/database?studentId=${encodeURIComponent(studentId)}`);
      const d = await r.json();
      if (r.ok) setStudentModal({ student: d.student, activity: Array.isArray(d.activity) ? d.activity : [] });
    } finally {
      setModalLoading(false);
    }
  }

  async function openSchool(schoolId: string) {
    setModalLoading(true);
    try {
      const r = await fetch(`/api/admin/database?schoolId=${encodeURIComponent(schoolId)}`);
      const d = await r.json();
      if (r.ok) setSchoolModal(d.school);
    } finally {
      setModalLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-gold-600" /> Complete School &amp; Student Database
          </h2>
          <p className="text-sm text-imperial-600">
            Super Admin authorised access to every registered school, individual student profile, payment, exam, admit card, result &amp; certificate record.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/api/admin/database?export=all-students-xlsx" className="btn-secondary text-xs inline-flex items-center gap-1.5">
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" /> All Students Excel
          </a>
          <a href="/api/admin/database?export=all-students-pdf" className="btn-secondary text-xs inline-flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-rose-700" /> All Students PDF
          </a>
          <a href="/api/admin/database?export=all-schools-xlsx" className="btn-primary text-xs inline-flex items-center gap-1.5">
            <Download className="h-4 w-4" /> Consolidated Excel (20 Sheets)
          </a>
          <a href="/api/admin/database?export=all-schools-pdf" className="btn-secondary text-xs inline-flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-imperial-800" /> Consolidated PDF
          </a>
        </div>
      </div>

      {/* KPI Strip (Clickable) */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setSubTab('schools')}
          className={`card p-4 text-left cursor-pointer hover:border-gold-400 hover:shadow-md transition ${subTab === 'schools' ? 'ring-2 ring-gold-500 border-gold-500' : ''}`}
        >
          <div className="text-xs text-imperial-500 font-semibold uppercase">Schools</div>
          <div className="text-2xl font-bold text-imperial-950 mt-1">{summary.totalSchools ?? 0}</div>
          <div className="text-[11px] text-emerald-700">{summary.approvedSchools ?? 0} Approved • View →</div>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('students')}
          className={`card p-4 text-left cursor-pointer hover:border-gold-400 hover:shadow-md transition ${subTab === 'students' ? 'ring-2 ring-gold-500 border-gold-500' : ''}`}
        >
          <div className="text-xs text-imperial-500 font-semibold uppercase">Students</div>
          <div className="text-2xl font-bold text-imperial-950 mt-1">{summary.totalStudents ?? 0}</div>
          <div className="text-[11px] text-imperial-600">{summary.newStudentsToday ?? 0} New Today • View →</div>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('students')}
          className="card p-4 text-left cursor-pointer hover:border-gold-400 hover:shadow-md transition"
        >
          <div className="text-xs text-imperial-500 font-semibold uppercase">Total Collected</div>
          <div className="text-xl font-bold text-emerald-800 mt-1">₹{Number(summary.totalCollected ?? 0).toLocaleString('en-IN')}</div>
          <div className="text-[11px] text-imperial-600">Pending: ₹{Number(summary.totalPendingAmount ?? 0).toLocaleString('en-IN')}</div>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('students')}
          className="card p-4 text-left cursor-pointer hover:border-gold-400 hover:shadow-md transition"
        >
          <div className="text-xs text-imperial-500 font-semibold uppercase">Admit Released</div>
          <div className="text-2xl font-bold text-imperial-950 mt-1">{summary.admitCardsReleased ?? 0}</div>
          <div className="text-[11px] text-imperial-600">Generated: {summary.admitCardsGenerated ?? 0}</div>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('students')}
          className="card p-4 text-left cursor-pointer hover:border-gold-400 hover:shadow-md transition"
        >
          <div className="text-xs text-imperial-500 font-semibold uppercase">Certs Issued</div>
          <div className="text-2xl font-bold text-imperial-950 mt-1">{summary.certificatesIssued ?? 0}</div>
          <div className="text-[11px] text-imperial-600">Published Results: {summary.resultsPublished ?? 0}</div>
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-imperial-200 pb-2">
        <button
          onClick={() => setSubTab('students')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 ${
            subTab === 'students' ? 'bg-imperial-950 text-gold-300' : 'text-imperial-700 hover:bg-imperial-100'
          }`}
        >
          <Users className="h-4 w-4" /> All Registered Students ({pagination.total})
        </button>
        <button
          onClick={() => setSubTab('schools')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 ${
            subTab === 'schools' ? 'bg-imperial-950 text-gold-300' : 'text-imperial-700 hover:bg-imperial-100'
          }`}
        >
          <Building2 className="h-4 w-4" /> All Registered Schools ({schools.length})
        </button>
        <button onClick={loadData} className="ml-auto btn-secondary text-xs inline-flex items-center gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {subTab === 'students' && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="card p-4 grid grid-cols-1 md:grid-cols-4 lg:grid-cols-5 gap-3">
            <div className="md:col-span-2 relative">
              <Search className="h-4 w-4 text-imperial-400 absolute left-3 top-2.5" />
              <input
                className="input pl-9 text-sm"
                placeholder="Search Name, Student ID, School, School ID, UDISE..."
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(1); }}
              />
            </div>
            <select className="input text-sm" value={filterSchoolId} onChange={(e) => { setFilterSchoolId(e.target.value); setPage(1); }}>
              <option value="">All Schools</option>
              <option value="UNASSIGNED">Independent / Direct</option>
              {schools.map((sc) => (
                <option key={sc.id} value={sc.id}>{sc.schoolName} ({sc.schoolCode})</option>
              ))}
            </select>
            <select className="input text-sm" value={classLevel} onChange={(e) => { setClassLevel(e.target.value); setPage(1); }}>
              <option value="">All Classes</option>
              {['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => <option key={c} value={c}>Class {c}</option>)}
            </select>
            <select className="input text-sm" value={paymentStatus} onChange={(e) => { setPaymentStatus(e.target.value); setPage(1); }}>
              <option value="">All Payment Status</option>
              <option value="PAID">Paid</option>
              <option value="UNPAID">Unpaid</option>
              <option value="FAILED">Failed</option>
              <option value="REFUNDED">Refunded</option>
            </select>
            <select className="input text-sm" value={regStatus} onChange={(e) => { setRegStatus(e.target.value); setPage(1); }}>
              <option value="">All Reg Status</option>
              <option value="APPROVED">Approved</option>
              <option value="PENDING_PAYMENT">Pending Payment</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <select className="input text-sm" value={resultStatus} onChange={(e) => { setResultStatus(e.target.value); setPage(1); }}>
              <option value="">All Result Status</option>
              <option value="PUBLISHED">Published</option>
              <option value="SAVED_UNPUBLISHED">Saved (Unpublished)</option>
              <option value="NOT_AVAILABLE">Not Available</option>
            </select>
            <select className="input text-sm" value={certStatus} onChange={(e) => { setCertStatus(e.target.value); setPage(1); }}>
              <option value="">All Certificate Status</option>
              <option value="ISSUED">Issued</option>
              <option value="NOT_ISSUED">Not Issued</option>
            </select>
            <input type="date" className="input text-sm" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} />
            <input type="date" className="input text-sm" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} />
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-white uppercase tracking-wider">
                <tr>
                  <th className="p-3">Student ID</th>
                  <th className="p-3">Student Name</th>
                  <th className="p-3">School (ID)</th>
                  <th className="p-3">Class</th>
                  <th className="p-3">Parent / Mobile</th>
                  <th className="p-3">Payment</th>
                  <th className="p-3">Admit Card</th>
                  <th className="p-3">Result</th>
                  <th className="p-3">Certificate</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-imperial-100">
                {loading && (
                  <tr><td colSpan={10} className="p-6 text-center text-imperial-500">Loading student database...</td></tr>
                )}
                {!loading && students.length === 0 && (
                  <tr><td colSpan={10} className="p-6 text-center text-imperial-500">No students match the selected filters.</td></tr>
                )}
                {!loading && students.map((s) => (
                  <tr key={s.studentId} className="hover:bg-imperial-50/60">
                    <td className="p-3 font-mono font-semibold text-imperial-900">{s.studentUid}</td>
                    <td className="p-3 font-semibold text-imperial-950">{s.fullName}</td>
                    <td className="p-3">
                      <div className="font-medium text-imperial-900">{s.schoolName}</div>
                      <div className="text-[10px] font-mono text-imperial-500">{s.schoolCode}</div>
                    </td>
                    <td className="p-3">Class {s.currentClass}</td>
                    <td className="p-3">
                      <div>{s.parentName}</div>
                      <div className="text-[10px] text-imperial-500">{s.parentMobile}</div>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full font-semibold ${s.paymentStatus === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        {s.paymentStatus}
                      </span>
                      <div className="text-[10px] text-imperial-500 mt-0.5">₹{s.amountPaid} paid</div>
                    </td>
                    <td className="p-3">
                      <div className="font-mono text-[10px]">{s.admitCardNumber}</div>
                      <div className="text-[10px] text-imperial-500">{s.admitCardReleaseStatus}</div>
                    </td>
                    <td className="p-3">
                      <div>{s.marksObtained !== null ? `${s.marksObtained}/${s.totalMarks}` : 'Not Entered'}</div>
                      <div className="text-[10px] text-imperial-500">{s.resultPublishedStatus}</div>
                    </td>
                    <td className="p-3 font-mono text-[10px]">{s.certificateId}</td>
                    <td className="p-3 text-right whitespace-nowrap space-x-1">
                      <button onClick={() => openStudent(s.studentId)} className="px-2 py-1 rounded bg-imperial-900 text-white hover:bg-imperial-800 inline-flex items-center gap-1">
                        <Eye className="h-3 w-3" /> Profile
                      </button>
                      <a href={`/api/admin/database?export=student-pdf&studentId=${encodeURIComponent(s.studentId)}`} className="px-2 py-1 rounded border border-imperial-300 text-imperial-800 hover:bg-imperial-100">PDF</a>
                      <a href={`/api/admin/database?export=student-xlsx&studentId=${encodeURIComponent(s.studentId)}`} className="px-2 py-1 rounded border border-emerald-300 text-emerald-800 hover:bg-emerald-50">XLSX</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-imperial-600">
            <div>Page {pagination.page} of {pagination.totalPages} ({pagination.total} students)</div>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="btn-secondary text-xs disabled:opacity-40">Previous</button>
              <button disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="btn-secondary text-xs disabled:opacity-40">Next</button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'schools' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-imperial-950 text-white uppercase tracking-wider">
              <tr>
                <th className="p-3">School ID</th>
                <th className="p-3">School Name</th>
                <th className="p-3">UDISE</th>
                <th className="p-3">Official Email / Phone</th>
                <th className="p-3">Status / Logo</th>
                <th className="p-3">Students</th>
                <th className="p-3">Collected / Pending</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-imperial-100">
              {schools.length === 0 && (
                <tr><td colSpan={8} className="p-6 text-center text-imperial-500">No registered schools found.</td></tr>
              )}
              {schools.map((sc) => (
                <tr key={sc.id} className="hover:bg-imperial-50/60">
                  <td className="p-3 font-mono font-semibold">{sc.schoolCode}</td>
                  <td className="p-3 font-semibold text-imperial-950">{sc.schoolName}</td>
                  <td className="p-3 font-mono">{sc.udiseCode}</td>
                  <td className="p-3">
                    <div>{sc.schoolEmail}</div>
                    <div className="text-[10px] text-imperial-500">{sc.schoolContactNumber}</div>
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${sc.verificationStatus === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {sc.verificationStatus}
                    </span>
                    <div className="text-[10px] text-imperial-500 mt-0.5">Logo: {sc.logoStatus}</div>
                  </td>
                  <td className="p-3 font-bold">{sc.summary?.totalStudents ?? 0}</td>
                  <td className="p-3">
                    <div className="text-emerald-700 font-semibold">₹{Number(sc.summary?.totalCollected ?? 0).toLocaleString('en-IN')}</div>
                    <div className="text-[10px] text-amber-700">₹{Number(sc.summary?.totalPendingAmount ?? 0).toLocaleString('en-IN')} pend</div>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-1">
                    <button onClick={() => openSchool(sc.id)} className="px-2 py-1 rounded bg-imperial-900 text-white hover:bg-imperial-800 inline-flex items-center gap-1">
                      <Eye className="h-3 w-3" /> View
                    </button>
                    <a href={`/api/admin/database?export=school-pdf&schoolId=${encodeURIComponent(sc.id)}`} className="px-2 py-1 rounded border border-imperial-300 text-imperial-800 hover:bg-imperial-100">PDF</a>
                    <a href={`/api/admin/database?export=school-xlsx&schoolId=${encodeURIComponent(sc.id)}`} className="px-2 py-1 rounded border border-emerald-300 text-emerald-800 hover:bg-emerald-50">XLSX</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Full Individual Student Profile Modal */}
      {(studentModal || modalLoading) && studentModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">{studentModal.student.fullName}</h3>
                <p className="text-xs font-mono text-imperial-600">Student ID: {studentModal.student.studentUid} &bull; School ID: {studentModal.student.schoolCode}</p>
              </div>
              <div className="flex items-center gap-2">
                <a href={`/api/admin/database?export=student-pdf&studentId=${encodeURIComponent(studentModal.student.studentId)}`} className="btn-secondary text-xs">PDF</a>
                <a href={`/api/admin/database?export=student-xlsx&studentId=${encodeURIComponent(studentModal.student.studentId)}`} className="btn-primary text-xs">Excel</a>
                <button onClick={() => setStudentModal(null)} className="p-1.5 rounded-lg hover:bg-imperial-100"><X className="h-5 w-5" /></button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-imperial-50/70 space-y-1.5">
                <div className="font-bold text-imperial-950 uppercase tracking-wide mb-2">Personal &amp; Registration</div>
                <div><strong>Class / Section:</strong> Class {studentModal.student.currentClass} / {studentModal.student.section}</div>
                <div><strong>DOB / Gender:</strong> {studentModal.student.dateOfBirth} / {studentModal.student.gender}</div>
                <div><strong>Registration Date:</strong> {studentModal.student.registrationDate}</div>
                <div><strong>Type / Status:</strong> {studentModal.student.registrationType} / {studentModal.student.registrationStatus}</div>
                <div><strong>Photo Status:</strong> {studentModal.student.photoStatus}</div>
                <div><strong>Address:</strong> {studentModal.student.city}, {studentModal.student.district}, {studentModal.student.state} - {studentModal.student.pinCode}</div>
              </div>
              <div className="p-4 rounded-xl bg-imperial-50/70 space-y-1.5">
                <div className="font-bold text-imperial-950 uppercase tracking-wide mb-2">Parent / Guardian &amp; School</div>
                <div><strong>Parent / Guardian:</strong> {studentModal.student.parentName} ({studentModal.student.parentRelationship})</div>
                <div><strong>Mobile:</strong> {studentModal.student.parentMobile}</div>
                <div><strong>Email:</strong> {studentModal.student.parentEmail}</div>
                <div><strong>School:</strong> {studentModal.student.schoolName} ({studentModal.student.schoolCode})</div>
                <div><strong>UDISE Code:</strong> {studentModal.student.udiseCode}</div>
                <div><strong>School Contact:</strong> {studentModal.student.schoolOfficialEmail} / {studentModal.student.schoolContactNumber}</div>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50/60 space-y-1.5">
                <div className="font-bold text-emerald-900 uppercase tracking-wide mb-2">Payment Details</div>
                <div><strong>Status:</strong> {studentModal.student.paymentStatus} ({studentModal.student.paymentMode})</div>
                <div><strong>Fee / Paid / Pending:</strong> ₹{studentModal.student.regFee} / ₹{studentModal.student.amountPaid} / ₹{studentModal.student.amountPending}</div>
                <div><strong>Online Tx ID:</strong> {studentModal.student.onlineTransactionId}</div>
                <div><strong>Cash Receipt:</strong> {studentModal.student.cashReceiptNumber}</div>
                <div><strong>Payment Date:</strong> {studentModal.student.paymentDate}</div>
                <div><strong>Refund Status:</strong> {studentModal.student.refundStatus}</div>
              </div>
              <div className="p-4 rounded-xl bg-amber-50/60 space-y-1.5">
                <div className="font-bold text-amber-900 uppercase tracking-wide mb-2">Exam, Result &amp; Certificate</div>
                <div><strong>Examination:</strong> {studentModal.student.examTitle} ({studentModal.student.examEligibility})</div>
                <div><strong>Admit Card:</strong> {studentModal.student.admitCardNumber} ({studentModal.student.admitCardReleaseStatus})</div>
                <div><strong>Attendance:</strong> {studentModal.student.attendanceStatus}</div>
                <div><strong>Marks / % / Grade:</strong> {studentModal.student.marksObtained !== null ? `${studentModal.student.marksObtained}/${studentModal.student.totalMarks} (${studentModal.student.percentage?.toFixed(2)}%)` : 'Not Entered'} / {studentModal.student.grade}</div>
                <div><strong>Report Card:</strong> {studentModal.student.reportCardStatus}</div>
                <div><strong>Certificate:</strong> {studentModal.student.certificateId} ({studentModal.student.certificateStatus}, {studentModal.student.certificateIssueDate})</div>
              </div>
            </div>

            {studentModal.activity.length > 0 && (
              <div>
                <h4 className="font-bold text-xs uppercase text-imperial-800 mb-2">Recent Activity History</h4>
                <div className="border rounded-lg divide-y text-xs max-h-48 overflow-y-auto">
                  {studentModal.activity.map((ev) => (
                    <div key={ev.id} className="p-2.5 flex justify-between gap-3">
                      <div>
                        <span className="font-semibold text-imperial-900">{ev.action}</span>
                        <span className="text-imperial-600 ml-2">{ev.details}</span>
                      </div>
                      <span className="text-[10px] text-imperial-400 whitespace-nowrap">{new Date(ev.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Individual School Profile Modal */}
      {schoolModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">{schoolModal.school.schoolName}</h3>
                <p className="text-xs font-mono text-imperial-600">School ID: {schoolModal.school.schoolCode} &bull; UDISE: {schoolModal.school.udiseCode}</p>
              </div>
              <div className="flex items-center gap-2">
                <a href={`/api/admin/database?export=school-pdf&schoolId=${encodeURIComponent(schoolModal.school.id)}`} className="btn-secondary text-xs">Download PDF</a>
                <a href={`/api/admin/database?export=school-xlsx&schoolId=${encodeURIComponent(schoolModal.school.id)}`} className="btn-primary text-xs">Download 12-Sheet Excel</a>
                <button onClick={() => setSchoolModal(null)} className="p-1.5 rounded-lg hover:bg-imperial-100"><X className="h-5 w-5" /></button>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-imperial-50 rounded-lg"><strong>Students:</strong> {schoolModal.summary.totalStudents}</div>
              <div className="p-3 bg-emerald-50 rounded-lg"><strong>Collected:</strong> ₹{schoolModal.summary.totalCollected}</div>
              <div className="p-3 bg-amber-50 rounded-lg"><strong>Pending:</strong> ₹{schoolModal.summary.totalPendingAmount}</div>
              <div className="p-3 bg-imperial-50 rounded-lg"><strong>Logo Status:</strong> {schoolModal.school.logoStatus}</div>
            </div>
            <div className="border rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-imperial-900 text-white">
                  <tr>
                    <th className="p-2.5">Student ID</th>
                    <th className="p-2.5">Name</th>
                    <th className="p-2.5">Class</th>
                    <th className="p-2.5">Payment</th>
                    <th className="p-2.5">Admit Card</th>
                    <th className="p-2.5">Result</th>
                    <th className="p-2.5">Certificate</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {schoolModal.students.length === 0 && (
                    <tr><td colSpan={7} className="p-4 text-center text-imperial-500">No students registered under this school.</td></tr>
                  )}
                  {schoolModal.students.map((st: any) => (
                    <tr key={st.studentId}>
                      <td className="p-2.5 font-mono">{st.studentUid}</td>
                      <td className="p-2.5 font-semibold">{st.fullName}</td>
                      <td className="p-2.5">Class {st.currentClass}</td>
                      <td className="p-2.5">{st.paymentStatus} (₹{st.amountPaid})</td>
                      <td className="p-2.5">{st.admitCardNumber}</td>
                      <td className="p-2.5">{st.resultPublishedStatus}</td>
                      <td className="p-2.5 font-mono">{st.certificateId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
