import { useMemo, useState } from 'react';
import {
  Clock,
  LogIn,
  LogOut,
  AlertTriangle,
  Printer,
  TrendingUp,
  Calendar,
  Timer,
  Users,
  CheckCircle2,
  BellRing
} from 'lucide-react';
import {
  formatIstTime,
  formatMinutesOfDayTo12,
  formatTime24To12,
  formatWorkDuration,
  getIstDateKey,
  getIstMinutesOfDay,
  parseIstDateTimeMs
} from '../../lib/attendanceGeo';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import type { StaffAttendance, StaffMember } from '../../types';

interface StaffInsightsTabProps {
  staffList: StaffMember[];
  attendanceList: StaffAttendance[];
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  shopName?: string;
}

export interface ComputedStaffMonthlyStats {
  staff: StaffMember;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  paidLeaveDays: number;
  avgCheckInMins: number | null;
  avgCheckOutMins: number | null;
  avgWorkMinutes: number | null;
  totalWorkMinutes: number;
  totalEarlyOtMinutes: number;
  totalLateOtMinutes: number;
  totalOtMinutes: number;
  overtimeDays: number;
  earlyCheckInDays: number;
  lateArrivalDays: number;
  missedCheckOutDays: number;
  records: StaffAttendance[];
}

export function getTodayStaffAlerts(staffList: StaffMember[], attendanceList: StaffAttendance[]) {
  const todayIst = getIstDateKey();
  const nowMs = Date.now();
  const earlyCheckIns: Array<{ staff: StaffMember; record: StaffAttendance; earlyMins: number }> = [];
  const missedCheckOuts: Array<{ staff: StaffMember; record: StaffAttendance; shiftEnd: string }> = [];

  for (const rec of attendanceList) {
    if (rec.date !== todayIst) continue;
    const staff = staffList.find((s) => s.id === rec.staffId);
    if (!staff) continue;

    const shiftStart = rec.scheduledStart || staff.shiftStart || '09:00';
    const shiftEnd = rec.scheduledEnd || staff.shiftEnd || '21:00';

    const earlyMins = Number(rec.earlyOvertimeMinutes || 0);
    if (earlyMins > 0 || rec.earlyCheckIn) {
      earlyCheckIns.push({ staff, record: rec, earlyMins });
    }

    if (rec.checkInTime && !rec.checkOutTime) {
      const startMs = parseIstDateTimeMs(todayIst, shiftStart);
      let endMs = parseIstDateTimeMs(todayIst, shiftEnd);
      if (endMs !== null) {
        if (startMs !== null && endMs <= startMs) {
          endMs += 24 * 60 * 60 * 1000;
        }
        if (nowMs > endMs) {
          missedCheckOuts.push({ staff, record: rec, shiftEnd });
        }
      }
    }
  }

  return { earlyCheckIns, missedCheckOuts };
}

function calculateStaffStats(staff: StaffMember, attendanceList: StaffAttendance[]): ComputedStaffMonthlyStats {
  const records = attendanceList
    .filter((a) => a.staffId === staff.id)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const todayIst = getIstDateKey();
  const nowMs = Date.now();
  let presentDays = 0;
  let halfDays = 0;
  let absentDays = 0;
  let paidLeaveDays = 0;
  let inMinSum = 0;
  let inCount = 0;
  let outMinSum = 0;
  let outCount = 0;
  let totalWorkMinutes = 0;
  let workCount = 0;
  let totalEarlyOtMinutes = 0;
  let totalLateOtMinutes = 0;
  let overtimeDays = 0;
  let earlyCheckInDays = 0;
  let lateArrivalDays = 0;
  let missedCheckOutDays = 0;

  for (const r of records) {
    if (r.status === 'present') presentDays += 1;
    else if (r.status === 'half_day') halfDays += 1;
    else if (r.status === 'absent') absentDays += 1;
    else if (r.status === 'paid_leave') paidLeaveDays += 1;

    const inMin = getIstMinutesOfDay(r.checkInTime);
    if (inMin !== null) {
      inMinSum += inMin;
      inCount += 1;
    }

    const outMin = getIstMinutesOfDay(r.checkOutTime);
    if (outMin !== null) {
      outMinSum += outMin;
      outCount += 1;
    }

    if (typeof r.workMinutes === 'number' && Number.isFinite(r.workMinutes) && r.workMinutes > 0) {
      totalWorkMinutes += r.workMinutes;
      workCount += 1;
    }

    const shiftStart = r.scheduledStart || staff.shiftStart || '09:00';
    const shiftEnd = r.scheduledEnd || staff.shiftEnd || '21:00';

    // Support both stored backend OT values and legacy records computed dynamically
    let earlyOt = Math.max(0, Number(r.earlyOvertimeMinutes || 0));
    let lateOt = Math.max(0, Number(r.lateOvertimeMinutes || 0));
    let lateArr = Math.max(0, Number(r.lateArrivalMinutes || 0));

    if (r.checkInTime && r.earlyOvertimeMinutes === undefined) {
      const startMs = parseIstDateTimeMs(r.date, shiftStart);
      const inMs = new Date(r.checkInTime).getTime();
      if (startMs !== null && Number.isFinite(inMs)) {
        if (inMs < startMs) earlyOt = Math.round((startMs - inMs) / 60000);
        else lateArr = Math.round((inMs - startMs) / 60000);
      }
    }

    if (r.checkOutTime && r.lateOvertimeMinutes === undefined) {
      const startMs = parseIstDateTimeMs(r.date, shiftStart);
      let endMs = parseIstDateTimeMs(r.date, shiftEnd);
      const outMs = new Date(r.checkOutTime).getTime();
      if (endMs !== null && Number.isFinite(outMs)) {
        if (startMs !== null && endMs <= startMs) endMs += 24 * 60 * 60 * 1000;
        if (outMs > endMs) lateOt = Math.round((outMs - endMs) / 60000);
      }
    }

    totalEarlyOtMinutes += earlyOt;
    totalLateOtMinutes += lateOt;
    if (earlyOt > 0) earlyCheckInDays += 1;
    if (earlyOt + lateOt > 0) overtimeDays += 1;
    if (lateArr > 5) lateArrivalDays += 1;

    if (r.checkInTime && !r.checkOutTime) {
      if (r.date < todayIst) {
        missedCheckOutDays += 1;
      } else if (r.date === todayIst) {
        const startMs = parseIstDateTimeMs(todayIst, shiftStart);
        let endMs = parseIstDateTimeMs(todayIst, shiftEnd);
        if (endMs !== null) {
          if (startMs !== null && endMs <= startMs) endMs += 24 * 60 * 60 * 1000;
          if (nowMs > endMs) missedCheckOutDays += 1;
        }
      }
    }
  }

  return {
    staff,
    presentDays,
    halfDays,
    absentDays,
    paidLeaveDays,
    avgCheckInMins: inCount > 0 ? inMinSum / inCount : null,
    avgCheckOutMins: outCount > 0 ? outMinSum / outCount : null,
    avgWorkMinutes: workCount > 0 ? totalWorkMinutes / workCount : null,
    totalWorkMinutes,
    totalEarlyOtMinutes,
    totalLateOtMinutes,
    totalOtMinutes: totalEarlyOtMinutes + totalLateOtMinutes,
    overtimeDays,
    earlyCheckInDays,
    lateArrivalDays,
    missedCheckOutDays,
    records
  };
}

export function StaffInsightsTab({
  staffList,
  attendanceList,
  selectedMonth,
  onChangeMonth,
  shopName
}: StaffInsightsTabProps) {
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');

  const allStats = useMemo(
    () => staffList.map((s) => calculateStaffStats(s, attendanceList)),
    [staffList, attendanceList]
  );

  const activeStats = useMemo(() => {
    if (!allStats.length) return null;
    return allStats.find((st) => st.staff.id === selectedStaffId) || allStats[0];
  }, [allStats, selectedStaffId]);

  const { earlyCheckIns, missedCheckOuts } = useMemo(
    () => getTodayStaffAlerts(staffList, attendanceList),
    [staffList, attendanceList]
  );

  const handlePrintStaffReport = (stats: ComputedStaffMonthlyStats) => {
    const win = window.open('', '', 'width=720,height=760');
    if (!win) return;
    const rowsHtml = stats.records
      .map((r) => {
        const earlyOt = Math.max(0, Number(r.earlyOvertimeMinutes || 0));
        const lateOt = Math.max(0, Number(r.lateOvertimeMinutes || 0));
        const totOt = earlyOt + lateOt;
        return `
          <tr>
            <td>${r.date}</td>
            <td>${r.status.replace('_', ' ')}</td>
            <td>${formatIstTime(r.checkInTime)}</td>
            <td>${r.checkOutTime ? formatIstTime(r.checkOutTime) : (r.checkInTime ? 'Not Out' : '—')}</td>
            <td>${formatWorkDuration(r.workMinutes)}</td>
            <td>${earlyOt > 0 ? formatWorkDuration(earlyOt) : '—'}</td>
            <td>${lateOt > 0 ? formatWorkDuration(lateOt) : '—'}</td>
            <td><b>${totOt > 0 ? formatWorkDuration(totOt) : '—'}</b></td>
          </tr>`;
      })
      .join('');

    win.document.write(`
      <html>
        <head>
          <title>Staff Attendance Report - ${stats.staff.name}</title>
          <style>
            body { font-family: system-ui, sans-serif; padding: 24px; color: #111; font-size: 12px; }
            h1 { margin: 0 0 4px; font-size: 18px; }
            .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 14px 0; }
            .box { border: 1px solid #d1d5db; border-radius: 8px; padding: 8px 10px; }
            .label { font-size: 10px; color: #6b7280; text-transform: uppercase; font-weight: bold; }
            .val { font-size: 15px; font-weight: 800; margin-top: 2px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #e5e7eb; padding: 6px 8px; text-align: left; }
            th { background: #f3f4f6; font-size: 10px; text-transform: uppercase; }
          </style>
        </head>
        <body>
          <h1>${shopName || 'Store'} — Staff Attendance &amp; Overtime Report</h1>
          <div>Employee: <b>${stats.staff.name}</b> (${stats.staff.role}) • Shift: <b>${formatTime24To12(stats.staff.shiftStart || '09:00')} – ${formatTime24To12(stats.staff.shiftEnd || '21:00')}</b> • Month: <b>${selectedMonth}</b></div>
          <div class="grid">
            <div class="box"><div class="label">Present Days</div><div class="val">${stats.presentDays}</div></div>
            <div class="box"><div class="label">Half Days</div><div class="val">${stats.halfDays}</div></div>
            <div class="box"><div class="label">Absent Days</div><div class="val">${stats.absentDays}</div></div>
            <div class="box"><div class="label">Avg Work / Day</div><div class="val">${formatWorkDuration(stats.avgWorkMinutes)}</div></div>
            <div class="box"><div class="label">Avg Check-In</div><div class="val">${formatMinutesOfDayTo12(stats.avgCheckInMins)}</div></div>
            <div class="box"><div class="label">Avg Check-Out</div><div class="val">${formatMinutesOfDayTo12(stats.avgCheckOutMins)}</div></div>
            <div class="box"><div class="label">Early IN OT</div><div class="val">${formatWorkDuration(stats.totalEarlyOtMinutes)}</div></div>
            <div class="box"><div class="label">Total Overtime</div><div class="val">${formatWorkDuration(stats.totalOtMinutes)}</div></div>
          </div>
          <table>
            <thead><tr><th>Date</th><th>Status</th><th>IN</th><th>OUT</th><th>Worked</th><th>Early OT</th><th>Late OT</th><th>Total OT</th></tr></thead>
            <tbody>${rowsHtml || '<tr><td colspan="8">No records</td></tr>'}</tbody>
          </table>
          <script>window.onload = function(){ window.print(); window.close(); }</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  if (staffList.length === 0) {
    return (
      <div className="p-12 text-center border rounded-2xl bg-card text-muted-foreground space-y-2">
        <Users className="h-10 w-10 mx-auto opacity-30" />
        <p className="text-sm font-semibold text-foreground">No staff members added yet.</p>
        <p className="text-xs">Add staff members first to see average IN/OUT times, overtime, and monthly reports.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Live Admin Alerts for Today */}
      {(earlyCheckIns.length > 0 || missedCheckOuts.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {earlyCheckIns.length > 0 && (
            <div className="p-4 rounded-2xl border-2 border-blue-500/30 bg-blue-500/10 space-y-1.5">
              <p className="text-xs font-extrabold text-blue-800 dark:text-blue-200 flex items-center gap-1.5">
                <BellRing className="h-4 w-4 text-blue-600" />
                Early Check-Ins Today (Overtime Started)
              </p>
              <div className="space-y-1 text-xs text-blue-900 dark:text-blue-100">
                {earlyCheckIns.map(({ staff, record, earlyMins }) => (
                  <p key={record.id}>
                    <strong>{staff.name}</strong> checked IN early at{' '}
                    <strong className="font-mono">{formatIstTime(record.checkInTime)}</strong>{' '}
                    (Shift {formatTime24To12(record.scheduledStart || staff.shiftStart || '09:00')} •{' '}
                    <strong>{formatWorkDuration(earlyMins)} OT</strong>)
                  </p>
                ))}
              </div>
            </div>
          )}

          {missedCheckOuts.length > 0 && (
            <div className="p-4 rounded-2xl border-2 border-rose-500/35 bg-rose-500/10 space-y-1.5">
              <p className="text-xs font-extrabold text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                Missed Check-Out Alert (Shift Time Over!)
              </p>
              <div className="space-y-1 text-xs text-rose-900 dark:text-rose-100">
                {missedCheckOuts.map(({ staff, record, shiftEnd }) => (
                  <p key={record.id}>
                    <strong>{staff.name}</strong> shift ended at{' '}
                    <strong className="font-mono">{formatTime24To12(shiftEnd)}</strong> — still NOT checked OUT!
                    (IN: {formatIstTime(record.checkInTime)})
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Selector Bar */}
      <div className="p-4 rounded-2xl border bg-card shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-muted-foreground">Select Staff:</span>
            <select
              value={activeStats?.staff.id || ''}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-bold min-w-[190px]"
            >
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.role})
                </option>
              ))}
            </select>
            <Input
              type="month"
              value={selectedMonth}
              onChange={(e) => onChangeMonth(e.target.value)}
              className="w-36 h-9 text-xs font-mono font-bold"
            />
          </div>

          {activeStats && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handlePrintStaffReport(activeStats)}
              className="h-9 text-xs font-bold"
            >
              <Printer className="h-3.5 w-3.5 mr-1.5" /> Print Staff Report
            </Button>
          )}
        </div>

        {/* Quick Staff Pills */}
        <div className="flex flex-wrap gap-1.5">
          {staffList.map((s) => {
            const isSelected = activeStats?.staff.id === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedStaffId(s.id)}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                  isSelected
                    ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                    : 'bg-muted/40 text-foreground border-border hover:bg-muted'
                }`}
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Staff Detailed Report */}
      {activeStats && (
        <div className="space-y-4">
          {/* Header Strip */}
          <div className="p-4 rounded-2xl border bg-gradient-to-r from-primary/10 via-card to-emerald-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-foreground flex items-center gap-2">
                {activeStats.staff.name}
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary/15 text-primary font-bold">
                  {activeStats.staff.role}
                </span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Scheduled Shift:{' '}
                <strong className="text-foreground font-mono">
                  {formatTime24To12(activeStats.staff.shiftStart || '09:00')} – {formatTime24To12(activeStats.staff.shiftEnd || '21:00')}
                </strong>{' '}
                • Report Month: <strong className="font-mono text-foreground">{selectedMonth}</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                Early IN Days: {activeStats.earlyCheckInDays}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
                Late Days: {activeStats.lateArrivalDays}
              </span>
              {activeStats.missedCheckOutDays > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-300">
                  Missed OUT: {activeStats.missedCheckOutDays}
                </span>
              )}
            </div>
          </div>

          {/* KPI Bento Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl border bg-card shadow-xs">
              <p className="text-[11px] font-bold text-muted-foreground flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Present Days
              </p>
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {activeStats.presentDays}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                Half Day: <strong>{activeStats.halfDays}</strong> • Absent: <strong>{activeStats.absentDays}</strong>
              </p>
            </div>

            <div className="p-4 rounded-2xl border bg-card shadow-xs">
              <p className="text-[11px] font-bold text-muted-foreground flex items-center gap-1">
                <Timer className="h-3.5 w-3.5 text-primary" /> Avg Work / Day
              </p>
              <p className="text-2xl font-black text-foreground mt-1 font-mono">
                {formatWorkDuration(activeStats.avgWorkMinutes)}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                Total Month: <strong>{formatWorkDuration(activeStats.totalWorkMinutes)}</strong>
              </p>
            </div>

            <div className="p-4 rounded-2xl border bg-card shadow-xs">
              <p className="text-[11px] font-bold text-muted-foreground flex items-center gap-1">
                <LogIn className="h-3.5 w-3.5 text-emerald-600" /> Avg Check-In Time
              </p>
              <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-1 font-mono">
                {formatMinutesOfDayTo12(activeStats.avgCheckInMins)}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-1">
                <LogOut className="h-3 w-3 text-rose-500" /> Avg OUT: <strong>{formatMinutesOfDayTo12(activeStats.avgCheckOutMins)}</strong>
              </p>
            </div>

            <div className="p-4 rounded-2xl border bg-blue-500/5 border-blue-500/25 shadow-xs">
              <p className="text-[11px] font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1">
                <TrendingUp className="h-3.5 w-3.5" /> Total Overtime
              </p>
              <p className="text-2xl font-black text-blue-700 dark:text-blue-300 mt-1 font-mono">
                {formatWorkDuration(activeStats.totalOtMinutes)}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                Early IN: <strong>{formatWorkDuration(activeStats.totalEarlyOtMinutes)}</strong> • Late OUT:{' '}
                <strong>{formatWorkDuration(activeStats.totalLateOtMinutes)}</strong>
              </p>
            </div>
          </div>

          {/* Daily Overtime & Timing Log for Selected Staff */}
          <div className="rounded-2xl border bg-card overflow-hidden shadow-xs">
            <div className="p-4 border-b bg-muted/30 flex items-center justify-between">
              <h4 className="font-bold text-sm text-foreground flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary" />
                {activeStats.staff.name} — Daily Timings &amp; Overtime ({selectedMonth})
              </h4>
              <span className="text-xs text-muted-foreground font-semibold">
                OT Days: <strong className="text-blue-600">{activeStats.overtimeDays}</strong>
              </span>
            </div>

            {activeStats.records.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">
                No attendance logs recorded for {activeStats.staff.name} in {selectedMonth}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 text-muted-foreground uppercase text-[10px] font-bold border-b">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Check-In</th>
                      <th className="px-4 py-2.5">Check-Out</th>
                      <th className="px-4 py-2.5">Worked</th>
                      <th className="px-4 py-2.5">Early IN OT</th>
                      <th className="px-4 py-2.5">Late OUT OT</th>
                      <th className="px-4 py-2.5">Total OT</th>
                      <th className="px-4 py-2.5">Flags / Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {activeStats.records.map((r) => {
                      const earlyOt = Math.max(0, Number(r.earlyOvertimeMinutes || 0));
                      const lateOt = Math.max(0, Number(r.lateOvertimeMinutes || 0));
                      const totOt = earlyOt + lateOt;
                      const lateArr = Math.max(0, Number(r.lateArrivalMinutes || 0));
                      const missingOut = Boolean(r.checkInTime && !r.checkOutTime);

                      return (
                        <tr key={r.id} className="hover:bg-muted/20">
                          <td className="px-4 py-2.5 font-mono font-bold text-foreground whitespace-nowrap">
                            {r.date}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                r.status === 'present'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : r.status === 'half_day'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                    : r.status === 'absent'
                                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                      : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                              }`}
                            >
                              {r.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                            {formatIstTime(r.checkInTime)}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-bold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                            {r.checkOutTime
                              ? formatIstTime(r.checkOutTime)
                              : missingOut
                                ? <span className="text-[10px] font-sans text-rose-600 font-bold">Not Checked Out</span>
                                : '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-bold text-foreground whitespace-nowrap">
                            {formatWorkDuration(r.workMinutes)}
                          </td>
                          <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                            {earlyOt > 0 ? (
                              <span className="px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300 font-bold">
                                +{formatWorkDuration(earlyOt)}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                            {lateOt > 0 ? (
                              <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-bold">
                                +{formatWorkDuration(lateOt)}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-black text-blue-700 dark:text-blue-300 whitespace-nowrap">
                            {totOt > 0 ? formatWorkDuration(totOt) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-[11px] space-x-1">
                            {earlyOt > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold">
                                Early IN
                              </span>
                            )}
                            {lateArr > 5 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                                {formatWorkDuration(lateArr)} Late
                              </span>
                            )}
                            {missingOut && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold">
                                No OUT
                              </span>
                            )}
                            {r.notes && <span className="text-muted-foreground">{r.notes}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* All Staff Comparison Overview */}
      <div className="rounded-2xl border bg-card overflow-hidden shadow-xs">
        <div className="p-4 border-b bg-muted/30">
          <h4 className="font-bold text-sm text-foreground flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" /> All Staff Average Summary ({selectedMonth})
          </h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 text-muted-foreground uppercase text-[10px] font-bold border-b">
              <tr>
                <th className="px-4 py-2.5">Staff Member</th>
                <th className="px-4 py-2.5">Shift Time</th>
                <th className="px-4 py-2.5">Present</th>
                <th className="px-4 py-2.5">Half Day</th>
                <th className="px-4 py-2.5">Absent</th>
                <th className="px-4 py-2.5">Avg IN</th>
                <th className="px-4 py-2.5">Avg OUT</th>
                <th className="px-4 py-2.5">Avg Work</th>
                <th className="px-4 py-2.5">Total OT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {allStats.map((st) => (
                <tr
                  key={st.staff.id}
                  onClick={() => setSelectedStaffId(st.staff.id)}
                  className={`cursor-pointer transition-colors ${
                    activeStats?.staff.id === st.staff.id ? 'bg-primary/5' : 'hover:bg-muted/30'
                  }`}
                >
                  <td className="px-4 py-2.5 font-bold text-foreground whitespace-nowrap">
                    {st.staff.name}
                    <span className="block text-[10px] font-normal text-muted-foreground">{st.staff.role}</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                    {formatTime24To12(st.staff.shiftStart || '09:00')} – {formatTime24To12(st.staff.shiftEnd || '21:00')}
                  </td>
                  <td className="px-4 py-2.5 font-bold text-emerald-600">{st.presentDays}</td>
                  <td className="px-4 py-2.5 font-bold text-amber-600">{st.halfDays}</td>
                  <td className="px-4 py-2.5 font-bold text-rose-600">{st.absentDays}</td>
                  <td className="px-4 py-2.5 font-mono text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                    {formatMinutesOfDayTo12(st.avgCheckInMins)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-rose-700 dark:text-rose-300 whitespace-nowrap">
                    {formatMinutesOfDayTo12(st.avgCheckOutMins)}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-bold text-foreground whitespace-nowrap">
                    {formatWorkDuration(st.avgWorkMinutes)}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-black text-blue-700 dark:text-blue-300 whitespace-nowrap">
                    {st.totalOtMinutes > 0 ? formatWorkDuration(st.totalOtMinutes) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
