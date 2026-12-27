import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, Calendar, Trash2, Edit, Printer,
  UserPlus, Banknote, Check, X, Loader2,
  ShieldCheck, Key, Lock, Eye, EyeOff, MapPin, QrCode, CheckCircle2,
  Clock, LogIn, LogOut, AlertTriangle, BellRing
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { APP_PERMISSIONS, STAFF_ROLE_PRESETS } from '../lib/permissions';
import {
  getIstDateKey,
  formatIstTime,
  formatTime24To12,
  formatWorkDuration
} from '../lib/attendanceGeo';
import { ShopAttendanceQrPanel } from '../components/staff/ShopAttendanceQrPanel';
import { StaffInsightsTab, getTodayStaffAlerts } from '../components/staff/StaffInsightsTab';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import type { StaffMember, StaffAttendance, StaffSalaryPayment } from '../types';

export default function StaffManagement() {
  const { shopData, userData } = useAuth();
  const navigate = useNavigate();
  const isAdmin = userData?.role === 'admin';
  const [activeTab, setActiveTab] = useState<'directory' | 'attendance' | 'insights' | 'salary' | 'permissions'>('directory');
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [attendanceList, setAttendanceList] = useState<StaffAttendance[]>([]);
  const [paymentsList, setPaymentsList] = useState<StaffSalaryPayment[]>([]);
  const [loading, setLoading] = useState(true);

  // Date selectors (IST aligned)
  const [attendanceDate, setAttendanceDate] = useState<string>(() => getIstDateKey());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getIstDateKey().slice(0, 7));
  const [logStaffFilter, setLogStaffFilter] = useState<string>('all');
  const todayIst = getIstDateKey();

  // Modals state
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState<{
    staff: StaffMember;
    type: 'salary' | 'advance';
    suggestedAmount?: number;
  } | null>(null);

  const defaultCashierPerms = useMemo(
    () => STAFF_ROLE_PRESETS.find(p => p.id === 'cashier')?.permissions || ['pos', 'bill_store', 'customers'],
    []
  );

  // Form State for Add/Edit Staff (Includes Login Credentials + Permissions)
  const [staffForm, setStaffForm] = useState({
    name: '',
    phone: '',
    role: 'Cashier',
    salaryType: 'monthly',
    salary: '',
    shiftStart: '09:00',
    shiftEnd: '21:00',
    joinDate: getIstDateKey(),
    address: '',
    status: 'active',
    enableLogin: true,
    loginId: '',
    password: '',
    permissions: ['pos', 'bill_store', 'customers'] as string[]
  });
  const [showPassword, setShowPassword] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);

  // Form State for Payout / Advance
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    paymentMethod: 'Cash',
    notes: '',
    paymentDate: new Date().toISOString().slice(0, 10)
  });

  // Daily attendance state (key = staffId, value = status)
  const [dailyAttendanceState, setDailyAttendanceState] = useState<Record<string, { status: string; notes: string; record?: StaffAttendance }>>({});

  const fetchAllData = async () => {
    setLoading(true);
    try {
      const [members, attRes, payRes] = await Promise.all([
        api.staffMembers.list(),
        api.staffAttendance.list({ month: selectedMonth }),
        api.staffSalary.list({ monthYear: selectedMonth })
      ]);
      setStaffList(Array.isArray(members) ? members : []);
      setAttendanceList(Array.isArray(attRes) ? attRes : []);
      setPaymentsList(Array.isArray(payRes) ? payRes : []);
    } catch (err) {
      console.error('Failed to load staff data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, [shopData?.shopId, selectedMonth]);

  // Sync daily attendance for selected date
  useEffect(() => {
    const recordsForDate = attendanceList.filter(a => a.date === attendanceDate);
    const map: Record<string, { status: string; notes: string; record?: StaffAttendance }> = {};

    staffList.forEach(s => {
      const found = recordsForDate.find(r => r.staffId === s.id);
      map[s.id] = {
        status: found?.status || 'present',
        notes: found?.notes || '',
        record: found
      };
    });

    setDailyAttendanceState(map);
  }, [attendanceDate, attendanceList, staffList]);

  const resetStaffModalForm = () => {
    setShowPassword(false);
    setStaffForm({
      name: '',
      phone: '',
      role: 'Cashier',
      salaryType: 'monthly',
      salary: '',
      shiftStart: '09:00',
      shiftEnd: '21:00',
      joinDate: getIstDateKey(),
      address: '',
      status: 'active',
      enableLogin: true,
      loginId: '',
      password: '',
      permissions: [...defaultCashierPerms]
    });
  };

  const openEditStaffModal = (staff: StaffMember) => {
    setEditingStaff(staff);
    setShowPassword(false);
    const existingPerms = Array.isArray(staff.permissions) && (staff.permissions.length > 0 || staff.permissionsConfigured)
      ? [...staff.permissions]
      : [...defaultCashierPerms];
    setStaffForm({
      name: staff.name,
      phone: staff.phone || '',
      role: staff.role,
      salaryType: staff.salaryType,
      salary: staff.salary?.toString() || '',
      shiftStart: staff.shiftStart || '09:00',
      shiftEnd: staff.shiftEnd || '21:00',
      joinDate: staff.joinDate || getIstDateKey(),
      address: staff.address || '',
      status: staff.status,
      enableLogin: Boolean(staff.loginId || staff.uid),
      loginId: staff.loginId || '',
      password: '',
      permissions: existingPerms
    });
    setShowAddStaffModal(true);
  };

  // Add / Edit Staff Handler
  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForm.name.trim()) return alert('Please enter staff name.');

    const cleanLoginId = staffForm.loginId.trim().toLowerCase();
    const cleanPass = staffForm.password.trim();

    if (isAdmin && staffForm.enableLogin) {
      if (!cleanLoginId || cleanLoginId.length < 3 || /\s/.test(cleanLoginId)) {
        return alert('Please enter a valid Login ID (minimum 3 characters, no spaces).');
      }
      const needsPassword = !editingStaff || (!editingStaff.uid && !editingStaff.loginId);
      if (needsPassword && cleanPass.length < 4) {
        return alert('Please set a Password (minimum 4 characters) for staff login.');
      }
      if (cleanPass && cleanPass.length < 4) {
        return alert('Password must be at least 4 characters.');
      }
    }

    setSavingStaff(true);
    try {
      const payload: Record<string, any> = {
        name: staffForm.name.trim(),
        phone: staffForm.phone.trim(),
        role: staffForm.role,
        salaryType: staffForm.salaryType,
        salary: parseFloat(staffForm.salary) || 0,
        shiftStart: staffForm.shiftStart || '09:00',
        shiftEnd: staffForm.shiftEnd || '21:00',
        joinDate: staffForm.joinDate,
        address: staffForm.address.trim(),
        status: staffForm.status
      };

      if (isAdmin) {
        payload.permissions = staffForm.permissions;
        if (staffForm.enableLogin) {
          payload.createLogin = true;
          payload.loginId = cleanLoginId;
          if (cleanPass) {
            payload.password = cleanPass;
          }
        }
      }

      if (editingStaff) {
        await api.staffMembers.update(editingStaff.id, payload);
      } else {
        await api.staffMembers.create(payload);
      }

      setShowAddStaffModal(false);
      setEditingStaff(null);
      resetStaffModalForm();
      await fetchAllData();
    } catch (err: any) {
      alert('Error: ' + (err.message || 'Failed to save staff member'));
    } finally {
      setSavingStaff(false);
    }
  };

  const handleDeleteStaff = async (staff: StaffMember) => {
    if (!window.confirm(`Are you sure you want to delete "${staff.name}" and all attendance & salary records?`)) {
      return;
    }
    try {
      await api.staffMembers.delete(staff.id);
      await fetchAllData();
    } catch (err: any) {
      alert('Error deleting staff: ' + err.message);
    }
  };

  // Mark all present for today
  const handleMarkAllPresent = () => {
    const updated: Record<string, { status: string; notes: string; record?: StaffAttendance }> = {};
    staffList.forEach(s => {
      updated[s.id] = {
        status: 'present',
        notes: dailyAttendanceState[s.id]?.notes || '',
        record: dailyAttendanceState[s.id]?.record
      };
    });
    setDailyAttendanceState(updated);
  };

  // Save Attendance to Backend
  const handleSaveAttendance = async () => {
    try {
      const records = Object.entries(dailyAttendanceState).map(([staffId, val]) => ({
        staffId,
        date: attendanceDate,
        status: val.status,
        notes: val.notes
      }));

      await api.staffAttendance.mark({ records });
      alert('Attendance saved successfully! ✅');
      await fetchAllData();
    } catch (err: any) {
      alert('Failed to save attendance: ' + err.message);
    }
  };

  // Process Salary / Advance Payment
  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showPaymentModal) return;
    const amt = parseFloat(paymentForm.amount);
    if (!amt || amt <= 0) return alert('Please enter a valid amount.');

    try {
      await api.staffSalary.create({
        staffId: showPaymentModal.staff.id,
        amount: amt,
        type: showPaymentModal.type,
        monthYear: selectedMonth,
        paymentDate: paymentForm.paymentDate,
        paymentMethod: paymentForm.paymentMethod,
        notes: paymentForm.notes.trim()
      });

      alert(`${showPaymentModal.type === 'advance' ? 'Advance' : 'Salary'} payment recorded successfully! 💵`);
      setShowPaymentModal(null);
      setPaymentForm({
        amount: '',
        paymentMethod: 'Cash',
        notes: '',
        paymentDate: new Date().toISOString().slice(0, 10)
      });
      await fetchAllData();
    } catch (err: any) {
      alert('Payment failed: ' + err.message);
    }
  };

  // Delete Payment Record
  const handleDeletePayment = async (paymentId: string) => {
    if (!window.confirm('Are you sure you want to delete this payment record?')) return;
    try {
      await api.staffSalary.delete(paymentId);
      await fetchAllData();
    } catch (err: any) {
      alert('Failed: ' + err.message);
    }
  };

  // Print Salary Slip
  const printSalarySlip = (staff: StaffMember, calc: any) => {
    const printWindow = window.open('', '', 'width=420,height=600');
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head>
          <title>Salary Slip - ${staff.name}</title>
          <style>
            body { font-family: sans-serif; padding: 20px; font-size: 13px; color: #111; }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .line { border-bottom: 1px dashed #444; margin: 10px 0; }
            .row { display: flex; justify-content: space-between; margin: 5px 0; }
          </style>
        </head>
        <body>
          <div class="center">
            <h2 style="margin:0;font-size:18px;">${shopData?.name || 'Retail Store'}</h2>
            <p style="margin:2px 0;font-size:11px;">Salary Voucher / Payslip</p>
            <p style="margin:2px 0;font-size:11px;">Month: ${selectedMonth}</p>
          </div>
          <div class="line"></div>
          <div class="row"><span>Employee Name:</span><span class="bold">${staff.name}</span></div>
          <div class="row"><span>Role / Designation:</span><span>${staff.role}</span></div>
          <div class="row"><span>Phone:</span><span>${staff.phone || '—'}</span></div>
          <div class="line"></div>
          <div class="row"><span>Monthly Base Salary:</span><span>₹${staff.salary}</span></div>
          <div class="row"><span>Present Days:</span><span>${calc.presentDays} days</span></div>
          <div class="row"><span>Absent Days:</span><span>${calc.absentDays} days</span></div>
          <div class="row bold"><span>Earned Salary:</span><span>₹${calc.earnedSalary.toFixed(2)}</span></div>
          <div class="line"></div>
          <div class="row"><span>Advance Deductions:</span><span style="color:red;">-₹${calc.totalAdvance.toFixed(2)}</span></div>
          <div class="row bold" style="font-size:15px;color:green;"><span>Net Payable:</span><span>₹${calc.netPayable.toFixed(2)}</span></div>
          <div class="row"><span>Salary Paid:</span><span>₹${calc.totalSalaryPaid.toFixed(2)}</span></div>
          <div class="row bold"><span>Remaining Balance:</span><span>₹${calc.balance.toFixed(2)}</span></div>
          <div class="line"></div>
          <br><br>
          <div style="display:flex;justify-content:space-between;margin-top:20px;">
            <span>Employee Signature: _______</span>
            <span>Authorized Signature: _______</span>
          </div>
          <script>
            window.onload = function() { window.print(); window.close(); }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Staff Salary Calculations per Employee
  const staffSalaryCalculations = useMemo(() => {
    const daysInMonth = 30; // standard commercial month
    const result: Record<string, {
      presentDays: number;
      absentDays: number;
      halfDays: number;
      earnedSalary: number;
      totalAdvance: number;
      totalSalaryPaid: number;
      netPayable: number;
      balance: number;
    }> = {};

    staffList.forEach(staff => {
      // 1. Calculate attendance for this month
      const staffAtt = attendanceList.filter(a => a.staffId === staff.id);
      let presentCount = 0;
      let absentCount = 0;
      let halfDayCount = 0;

      staffAtt.forEach(a => {
        if (a.status === 'present' || a.status === 'paid_leave') presentCount += 1;
        else if (a.status === 'half_day') halfDayCount += 1;
        else if (a.status === 'absent') absentCount += 1;
      });

      const effectivePresent = presentCount + (halfDayCount * 0.5);
      const dailyRate = staff.salaryType === 'daily' ? staff.salary : (staff.salary / daysInMonth);
      const earnedSalary = staff.salaryType === 'daily' 
        ? dailyRate * effectivePresent 
        : (effectivePresent > 0 ? dailyRate * effectivePresent : (staffAtt.length === 0 ? staff.salary : 0));

      // 2. Calculate payments (advances vs salary)
      const staffPays = paymentsList.filter(p => p.staffId === staff.id);
      let advanceSum = 0;
      let salaryPaidSum = 0;

      staffPays.forEach(p => {
        if (p.type === 'advance') advanceSum += Number(p.amount) || 0;
        else if (p.type === 'salary') salaryPaidSum += Number(p.amount) || 0;
      });

      const netPayable = Math.max(0, earnedSalary - advanceSum);
      const balance = Math.max(0, netPayable - salaryPaidSum);

      result[staff.id] = {
        presentDays: effectivePresent,
        absentDays: absentCount,
        halfDays: halfDayCount,
        earnedSalary,
        totalAdvance: advanceSum,
        totalSalaryPaid: salaryPaidSum,
        netPayable,
        balance
      };
    });

    return result;
  }, [staffList, attendanceList, paymentsList]);

  const [savingPermissionsStaffId, setSavingPermissionsStaffId] = useState<string | null>(null);

  const resolveStaffPermissions = (staff: StaffMember): string[] => {
    if (Array.isArray(staff.permissions) && (staff.permissions.length > 0 || staff.permissionsConfigured)) {
      return staff.permissions;
    }
    return defaultCashierPerms;
  };

  const handleTogglePermission = async (staff: StaffMember, permId: string) => {
    if (!isAdmin) return alert('Only Shop Admin can modify staff permissions.');
    const current = resolveStaffPermissions(staff);
    const updated = current.includes(permId) ? current.filter(p => p !== permId) : [...current, permId];

    setStaffList(prev => prev.map(s => s.id === staff.id ? { ...s, permissions: updated, permissionsConfigured: true } : s));
    setSavingPermissionsStaffId(staff.id);
    try {
      await api.staffMembers.update(staff.id, { permissions: updated });
    } catch (err: any) {
      console.error('Failed to update permissions:', err);
      alert(err?.message || 'Failed to update permissions.');
    } finally {
      setTimeout(() => setSavingPermissionsStaffId(null), 600);
    }
  };

  const handleApplyPreset = async (staff: StaffMember, presetPerms: string[]) => {
    if (!isAdmin) return alert('Only Shop Admin can modify staff permissions.');
    setStaffList(prev => prev.map(s => s.id === staff.id ? { ...s, permissions: presetPerms, permissionsConfigured: true } : s));
    setSavingPermissionsStaffId(staff.id);
    try {
      await api.staffMembers.update(staff.id, { permissions: presetPerms });
    } catch (err: any) {
      console.error('Failed to apply preset:', err);
      alert(err?.message || 'Failed to apply preset.');
    } finally {
      setTimeout(() => setSavingPermissionsStaffId(null), 600);
    }
  };

  const todayAlerts = useMemo(
    () => getTodayStaffAlerts(staffList, attendanceList),
    [staffList, attendanceList]
  );

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" /> Staff & Salary Management
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Employee directory, daily attendance tracking, advances, and monthly salary disbursement slips.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/attendance')}
            className="text-xs font-bold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
          >
            <QrCode className="h-3.5 w-3.5 mr-1.5" /> Scan QR Attendance
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingStaff(null);
              resetStaffModalForm();
              setShowAddStaffModal(true);
            }}
            className="text-xs bg-primary hover:bg-primary/90 font-bold"
          >
            <UserPlus className="h-3.5 w-3.5 mr-1.5" /> + Add New Staff
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b overflow-x-auto">
        {[
          { id: 'directory', label: '👥 Staff Directory', count: staffList.length },
          { id: 'attendance', label: '📅 Daily Attendance & QR' },
          { id: 'insights', label: '📊 Staff Report & OT' },
          { id: 'salary', label: '💵 Salary & Advances' },
          ...(isAdmin ? [{ id: 'permissions', label: '🛡️ Login & Permissions' }] : [])
        ].map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === tab.id
                ? 'border-primary text-primary font-black'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-muted font-mono">{tab.count}</span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-16 flex flex-col items-center justify-center text-muted-foreground border rounded-2xl bg-card">
          <Loader2 className="h-8 w-8 animate-spin text-primary mb-2" />
          <p className="text-xs font-semibold">Loading staff records & attendance...</p>
        </div>
      ) : (
        <>
          {/* TAB 1: STAFF DIRECTORY */}
      {activeTab === 'directory' && (
        <div className="space-y-4">
          {staffList.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground border rounded-2xl bg-card space-y-3">
              <Users className="h-12 w-12 mx-auto text-muted-foreground/30" />
              <p className="font-semibold text-sm">No staff members added yet.</p>
              <Button size="sm" onClick={() => setShowAddStaffModal(true)}>
                <UserPlus className="h-4 w-4 mr-1.5" /> Add First Staff Member
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {staffList.map(staff => (
                <div key={staff.id} className="p-5 rounded-2xl border bg-card shadow-xs space-y-3 hover:border-primary/50 transition-colors">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-bold text-base text-foreground">{staff.name}</h3>
                      <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-primary/10 text-primary mt-1">
                        {staff.role}
                      </span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      staff.status === 'active' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-muted text-muted-foreground'
                    }`}>
                      {staff.status === 'active' ? '● Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="text-xs space-y-1.5 text-muted-foreground border-t pt-2">
                    <p>📞 Phone: <strong className="text-foreground font-mono">{staff.phone || '—'}</strong></p>
                    <p>💰 Salary: <strong className="text-emerald-600 dark:text-emerald-400 font-bold">₹{staff.salary}</strong> / {staff.salaryType === 'monthly' ? 'month' : 'day'}</p>
                    <p>⏰ Shift: <strong className="text-foreground font-mono">{formatTime24To12(staff.shiftStart || '09:00')} – {formatTime24To12(staff.shiftEnd || '21:00')}</strong></p>
                    <p>📅 Joined: <strong className="text-foreground">{staff.joinDate || '—'}</strong></p>
                    {(() => {
                      const todayRec = attendanceList.find(a => a.staffId === staff.id && a.date === todayIst);
                      if (!todayRec?.checkInTime && !todayRec?.checkOutTime) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {todayRec.checkInTime && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                              <LogIn className="h-2.5 w-2.5" /> IN: {formatIstTime(todayRec.checkInTime)}
                            </span>
                          )}
                          {todayRec.checkOutTime ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20">
                              <LogOut className="h-2.5 w-2.5" /> OUT: {formatIstTime(todayRec.checkOutTime)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                              <Clock className="h-2.5 w-2.5" /> On Duty
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {staff.loginId ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20">
                            <Key className="h-2.5 w-2.5" /> Login: {staff.loginId}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                            No Login ID
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                          <ShieldCheck className="h-2.5 w-2.5" /> {resolveStaffPermissions(staff).length} modules
                        </span>
                      </div>
                    )}
                    {staff.address && <p>🏠 Address: <span className="text-foreground">{staff.address}</span></p>}
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEditStaffModal(staff)}
                      className="h-7 text-xs"
                    >
                      <Edit className="h-3 w-3 mr-1" /> {isAdmin ? 'Edit / Login & Access' : 'Edit'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteStaff(staff)}
                      className="h-7 text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3 w-3 mr-1" /> Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DAILY ATTENDANCE */}
      {activeTab === 'attendance' && (
        <div className="space-y-4">
          {isAdmin && (todayAlerts.earlyCheckIns.length > 0 || todayAlerts.missedCheckOuts.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {todayAlerts.earlyCheckIns.length > 0 && (
                <div className="p-3.5 rounded-xl border border-blue-500/35 bg-blue-500/10 text-xs space-y-1">
                  <p className="font-extrabold text-blue-800 dark:text-blue-200 flex items-center gap-1.5">
                    <BellRing className="h-4 w-4 text-blue-600" /> Early Check-In Alert (Overtime)
                  </p>
                  {todayAlerts.earlyCheckIns.map(({ staff, record, earlyMins }) => (
                    <p key={record.id} className="text-blue-900 dark:text-blue-100">
                      <strong>{staff.name}</strong> checked IN early at <strong className="font-mono">{formatIstTime(record.checkInTime)}</strong> ({formatWorkDuration(earlyMins)} OT).
                    </p>
                  ))}
                </div>
              )}
              {todayAlerts.missedCheckOuts.length > 0 && (
                <div className="p-3.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs space-y-1">
                  <p className="font-extrabold text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-rose-600" /> Missed Check-Out Alert
                  </p>
                  {todayAlerts.missedCheckOuts.map(({ staff, record, shiftEnd }) => (
                    <p key={record.id} className="text-rose-900 dark:text-rose-100">
                      <strong>{staff.name}</strong> shift ended at <strong className="font-mono">{formatTime24To12(shiftEnd)}</strong> — still NOT checked OUT!
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {isAdmin && <ShopAttendanceQrPanel shopName={shopData?.name} />}

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-xl border bg-card">
            <div className="flex items-center gap-3">
              <Label className="text-xs font-bold text-muted-foreground shrink-0">Attendance Date:</Label>
              <Input
                type="date"
                value={attendanceDate}
                onChange={(e) => setAttendanceDate(e.target.value)}
                className="w-40 text-xs font-bold"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleMarkAllPresent}
                className="text-xs text-emerald-600 border-emerald-300 dark:border-emerald-800"
              >
                <Check className="h-3.5 w-3.5 mr-1" /> Mark All Present
              </Button>
              <Button
                size="sm"
                onClick={handleSaveAttendance}
                className="text-xs bg-primary hover:bg-primary/90 font-bold"
              >
                💾 Save Attendance
              </Button>
            </div>
          </div>

          {staffList.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8">Please add staff members in the 'Staff Directory' first.</p>
          ) : (
            <div className="rounded-2xl border bg-card overflow-x-auto shadow-xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted text-muted-foreground uppercase text-[10px] font-bold border-b">
                  <tr>
                    <th className="px-4 py-3">Employee Name</th>
                    <th className="px-4 py-3">Role &amp; Method</th>
                    <th className="px-4 py-3">Check-In (IN)</th>
                    <th className="px-4 py-3">Check-Out (OUT)</th>
                    <th className="px-4 py-3">Total Time</th>
                    <th className="px-4 py-3">Attendance Status</th>
                    <th className="px-4 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {staffList.map(staff => {
                    const currentStatus = dailyAttendanceState[staff.id]?.status || 'present';
                    const currentNotes = dailyAttendanceState[staff.id]?.notes || '';
                    const attRec = dailyAttendanceState[staff.id]?.record;

                    return (
                      <tr key={staff.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-bold text-foreground text-sm">{staff.name}</p>
                          <p className="text-[10px] text-muted-foreground font-mono">
                            {staff.loginId ? `ID: ${staff.loginId}` : (staff.phone || '')}
                          </p>
                        </td>

                        <td className="px-4 py-3 text-muted-foreground">
                          <span className="font-semibold text-foreground block">{staff.role}</span>
                          {attRec?.method === 'qr_gps' ? (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                              <MapPin className="h-2.5 w-2.5" /> QR + GPS ({attRec.distanceMeters ?? 0}m)
                            </span>
                          ) : attRec ? (
                            <span className="inline-block mt-1 text-[10px] text-muted-foreground">Manual Entry</span>
                          ) : null}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          {attRec?.checkInTime ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                              <LogIn className="h-3 w-3" /> {formatIstTime(attRec.checkInTime)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          {attRec?.checkOutTime ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20">
                              <LogOut className="h-3 w-3" /> {formatIstTime(attRec.checkOutTime)}
                            </span>
                          ) : attRec?.checkInTime ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                              <Clock className="h-3 w-3" /> Working...
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap font-mono font-bold text-foreground">
                          {attRec?.workMinutes !== undefined && attRec?.workMinutes !== null
                            ? formatWorkDuration(attRec.workMinutes)
                            : attRec?.checkInTime && !attRec?.checkOutTime
                              ? 'In Progress'
                              : '—'}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            {[
                              { id: 'present', label: '🟢 Present', activeClass: 'bg-emerald-500 text-white font-bold' },
                              { id: 'absent', label: '🔴 Absent', activeClass: 'bg-rose-500 text-white font-bold' },
                              { id: 'half_day', label: '🟡 Half Day', activeClass: 'bg-amber-500 text-white font-bold' },
                              { id: 'paid_leave', label: '🔵 Paid Leave', activeClass: 'bg-blue-500 text-white font-bold' }
                            ].map(st => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => {
                                  setDailyAttendanceState(prev => ({
                                    ...prev,
                                    [staff.id]: {
                                      status: st.id,
                                      notes: prev[staff.id]?.notes || '',
                                      record: prev[staff.id]?.record
                                    }
                                  }));
                                }}
                                className={`px-2.5 py-1 rounded-lg text-xs transition-all border ${
                                  currentStatus === st.id
                                    ? `${st.activeClass} border-transparent shadow-2xs`
                                    : 'bg-background hover:bg-muted text-muted-foreground border-border'
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <Input
                            placeholder="e.g. 2 hours late, medical..."
                            value={currentNotes}
                            onChange={(e) => {
                              const text = e.target.value;
                              setDailyAttendanceState(prev => ({
                                ...prev,
                                [staff.id]: {
                                  status: prev[staff.id]?.status || 'present',
                                  notes: text,
                                  record: prev[staff.id]?.record
                                }
                              }));
                            }}
                            className="h-8 text-xs max-w-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Monthly Check-In & Check-Out Log (All Staff) */}
          <div className="rounded-2xl border bg-card overflow-hidden shadow-xs">
            <div className="p-4 border-b bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" />
                  All Staff Check-In &amp; Check-Out History ({selectedMonth})
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Complete daily IN / OUT timings, working hours, and GPS verification for every staff member.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={logStaffFilter}
                  onChange={(e) => setLogStaffFilter(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                >
                  <option value="all">All Staff ({staffList.length})</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <Input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-36 h-8 text-xs font-mono font-bold"
                />
              </div>
            </div>

            {(() => {
              const filteredLogs = attendanceList
                .filter((rec) => logStaffFilter === 'all' || rec.staffId === logStaffFilter)
                .sort((a, b) => {
                  const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
                  if (dateCmp !== 0) return dateCmp;
                  return String(b.checkInTime || b.createdAt || '').localeCompare(String(a.checkInTime || a.createdAt || ''));
                });

              if (filteredLogs.length === 0) {
                return (
                  <p className="text-xs text-muted-foreground text-center py-8">
                    No check-in / check-out records found for {selectedMonth}.
                  </p>
                );
              }

              return (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/60 text-muted-foreground uppercase text-[10px] font-bold border-b">
                      <tr>
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5">Staff Member</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Check-In (IN)</th>
                        <th className="px-4 py-2.5">Check-Out (OUT)</th>
                        <th className="px-4 py-2.5">Total Hours</th>
                        <th className="px-4 py-2.5">Location / Method</th>
                        <th className="px-4 py-2.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredLogs.map((rec) => {
                        const staffObj = staffList.find((s) => s.id === rec.staffId);
                        return (
                          <tr key={rec.id} className="hover:bg-muted/20">
                            <td className="px-4 py-2.5 font-mono font-bold text-foreground whitespace-nowrap">
                              {rec.date}
                            </td>
                            <td className="px-4 py-2.5 font-bold text-foreground whitespace-nowrap">
                              {staffObj?.name || rec.staffName || 'Staff'}
                              {staffObj?.role && (
                                <span className="block text-[10px] font-normal text-muted-foreground">{staffObj.role}</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  rec.status === 'present'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : rec.status === 'absent'
                                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                      : rec.status === 'half_day'
                                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                        : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                                }`}
                              >
                                {rec.status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap font-mono font-bold text-emerald-700 dark:text-emerald-300">
                              {rec.checkInTime ? formatIstTime(rec.checkInTime) : '—'}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap font-mono font-bold text-rose-700 dark:text-rose-300">
                              {rec.checkOutTime
                                ? formatIstTime(rec.checkOutTime)
                                : rec.checkInTime
                                  ? <span className="text-amber-600 dark:text-amber-400 font-sans text-[10px]">On Duty</span>
                                  : '—'}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap font-mono font-bold text-foreground">
                              {formatWorkDuration(rec.workMinutes)}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              {rec.method === 'qr_gps' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                                  <MapPin className="h-2.5 w-2.5" />
                                  IN: {rec.distanceMeters ?? 0}m
                                  {rec.checkOutDistanceMeters !== undefined && ` • OUT: ${rec.checkOutDistanceMeters}m`}
                                </span>
                              ) : (
                                <span className="text-[11px] text-muted-foreground">Manual</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-muted-foreground max-w-xs truncate">
                              {rec.notes || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 3: DEDICATED STAFF REPORT, AVG IN/OUT & OVERTIME INSIGHTS */}
      {activeTab === 'insights' && (
        <StaffInsightsTab
          staffList={staffList}
          attendanceList={attendanceList}
          selectedMonth={selectedMonth}
          onChangeMonth={setSelectedMonth}
          shopName={shopData?.name}
        />
      )}

      {/* TAB 4: SALARY & ADVANCES */}
      {activeTab === 'salary' && (
        <div className="space-y-5">
          {/* Month Selector */}
          <div className="flex items-center justify-between p-4 rounded-xl border bg-card">
            <div className="flex items-center gap-3">
              <Label className="text-xs font-bold text-muted-foreground">Select Month:</Label>
              <Input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-40 text-xs font-bold font-mono"
              />
            </div>
            <p className="text-xs text-muted-foreground font-semibold">
              📅 Period: {selectedMonth}
            </p>
          </div>

          {/* Salary Summary Table */}
          <div className="rounded-2xl border bg-card overflow-hidden shadow-xs">
            <div className="p-4 border-b bg-muted/40 flex items-center justify-between">
              <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                <Banknote className="h-4 w-4 text-emerald-500" /> Monthly Salary Sheet
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/70 text-muted-foreground uppercase text-[10px] font-bold border-b">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Base Salary (₹)</th>
                    <th className="px-4 py-3">Present Days</th>
                    <th className="px-4 py-3">Earned Salary</th>
                    <th className="px-4 py-3 text-rose-600">Advances (Adv.)</th>
                    <th className="px-4 py-3 font-black text-emerald-600">Net Payable</th>
                    <th className="px-4 py-3">Salary Paid</th>
                    <th className="px-4 py-3 font-bold">Balance</th>
                    <th className="px-4 py-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {staffList.map(staff => {
                    const calc = staffSalaryCalculations[staff.id] || {
                      presentDays: 0,
                      absentDays: 0,
                      halfDays: 0,
                      earnedSalary: staff.salary,
                      totalAdvance: 0,
                      totalSalaryPaid: 0,
                      netPayable: staff.salary,
                      balance: staff.salary
                    };

                    return (
                      <tr key={staff.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3 font-bold text-foreground">
                          {staff.name}
                          <span className="block text-[10px] text-muted-foreground font-normal">{staff.role}</span>
                        </td>

                        <td className="px-4 py-3 font-semibold">
                          ₹{staff.salary}
                        </td>

                        <td className="px-4 py-3">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">{calc.presentDays} days</span>
                          {calc.absentDays > 0 && <span className="text-[10px] text-rose-500 ml-1">({calc.absentDays} abs.)</span>}
                        </td>

                        <td className="px-4 py-3 font-bold">
                          ₹{calc.earnedSalary.toFixed(0)}
                        </td>

                        <td className="px-4 py-3 font-bold text-rose-600 dark:text-rose-400">
                          ₹{calc.totalAdvance.toFixed(0)}
                        </td>

                        <td className="px-4 py-3 font-black text-emerald-600 dark:text-emerald-400 text-sm">
                          ₹{calc.netPayable.toFixed(0)}
                        </td>

                        <td className="px-4 py-3 font-semibold">
                          ₹{calc.totalSalaryPaid.toFixed(0)}
                        </td>

                        <td className="px-4 py-3 font-black text-foreground">
                          ₹{calc.balance.toFixed(0)}
                        </td>

                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setShowPaymentModal({
                                  staff,
                                  type: 'advance',
                                  suggestedAmount: 500
                                });
                                setPaymentForm({
                                  amount: '500',
                                  paymentMethod: 'Cash',
                                  notes: 'Advance Payout',
                                  paymentDate: new Date().toISOString().slice(0, 10)
                                });
                              }}
                              className="h-7 text-xs text-rose-600 border-rose-300 dark:border-rose-800 hover:bg-rose-50"
                            >
                              Pay Advance
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setShowPaymentModal({
                                  staff,
                                  type: 'salary',
                                  suggestedAmount: Math.round(calc.balance)
                                });
                                setPaymentForm({
                                  amount: String(Math.round(calc.balance)),
                                  paymentMethod: 'Cash',
                                  notes: `${selectedMonth} Salary`,
                                  paymentDate: new Date().toISOString().slice(0, 10)
                                });
                              }}
                              className="h-7 text-xs text-emerald-600 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50 font-bold"
                            >
                              Pay Salary
                            </Button>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => printSalarySlip(staff, calc)}
                              className="h-7 text-xs text-primary hover:bg-primary/10"
                              title="Print Payslip"
                            >
                              <Printer className="h-3.5 w-3.5" /> Slip
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payment History Ledger */}
          <div className="rounded-2xl border bg-card p-4 shadow-xs space-y-3">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary" /> Payment & Advance History ({selectedMonth})
            </h3>

            {paymentsList.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-6">No advance or salary payments recorded for this month.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 text-muted-foreground uppercase text-[10px] font-bold border-b">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Employee</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Amount (₹)</th>
                      <th className="px-3 py-2">Method</th>
                      <th className="px-3 py-2">Notes</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {paymentsList.map(pay => {
                      const staff = staffList.find(s => s.id === pay.staffId);
                      return (
                        <tr key={pay.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-3 py-2 font-mono text-muted-foreground">{pay.paymentDate}</td>
                          <td className="px-3 py-2 font-bold text-foreground">{staff?.name || 'Staff'}</td>
                          <td className="px-3 py-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              pay.type === 'advance' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            }`}>
                              {pay.type === 'advance' ? 'Advance' : 'Salary'}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-black text-foreground">₹{pay.amount}</td>
                          <td className="px-3 py-2 text-muted-foreground">{pay.paymentMethod}</td>
                          <td className="px-3 py-2 text-muted-foreground">{pay.notes || '—'}</td>
                          <td className="px-3 py-2 text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeletePayment(pay.id)}
                              className="h-7 w-7 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Delete Record"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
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

      {/* TAB 4: UNIFIED ROLE-BASED ACCESS & LOGIN PERMISSIONS */}
      {activeTab === 'permissions' && isAdmin && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Top Banner */}
          <div className="bg-gradient-to-r from-blue-600/10 via-primary/10 to-transparent border border-blue-500/20 rounded-2xl p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" /> Staff App Login &amp; Module Access Control
                </h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-2xl leading-relaxed">
                  Control exactly which pages &amp; features each staff member can open after logging in with their Login ID and Password. QR Attendance is always enabled for all staff.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs bg-card border px-3 py-1.5 rounded-xl font-bold text-emerald-600 shadow-xs">
                <Lock className="h-4 w-4" /> Real-Time Login Enforcement
              </div>
            </div>
          </div>

          {/* Staff Permissions Cards */}
          {staffList.length === 0 ? (
            <div className="text-center py-12 border rounded-2xl bg-card text-muted-foreground">
              <Users className="h-10 w-10 mx-auto opacity-30 mb-2" />
              <p className="text-sm font-semibold">No staff members registered yet.</p>
              <p className="text-xs mt-1">Add staff members using "+ Add New Staff" to set their Login ID, Password and Permissions.</p>
            </div>
          ) : (
            <div className="grid gap-6">
              {staffList.map((staff) => {
                const currentPerms = resolveStaffPermissions(staff);
                const isSaving = savingPermissionsStaffId === staff.id;

                return (
                  <div key={staff.id} className="rounded-2xl border bg-card p-5 shadow-xs space-y-4">
                    {/* Staff Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-black text-base uppercase">
                          {staff.name.charAt(0)}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-bold text-foreground text-base">{staff.name}</h4>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-muted text-muted-foreground">
                              {staff.role}
                            </span>
                            {staff.loginId ? (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20">
                                🔑 {staff.loginId}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openEditStaffModal(staff)}
                                className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25"
                              >
                                + Set Login ID &amp; Password
                              </button>
                            )}
                            {isSaving && (
                              <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1 animate-pulse">
                                <Check className="h-3.5 w-3.5" /> Saved
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            📞 {staff.phone || 'No phone'} • Allowed Modules: <strong>{currentPerms.length} / {APP_PERMISSIONS.length}</strong>
                          </p>
                        </div>
                      </div>

                      {/* Role Preset Quick Buttons */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs text-muted-foreground mr-1 font-semibold">Preset:</span>
                        {STAFF_ROLE_PRESETS.map((preset) => (
                          <Button
                            key={preset.id}
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleApplyPreset(staff, preset.permissions)}
                            className="h-7 text-xs px-2.5 font-bold hover:bg-muted"
                          >
                            {preset.name.split(' (')[0]}
                          </Button>
                        ))}
                      </div>
                    </div>

                    {/* Permissions Grid */}
                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                      {APP_PERMISSIONS.map((perm) => {
                        const hasAccess = currentPerms.includes(perm.id);
                        const Icon = perm.icon;

                        return (
                          <div
                            key={perm.id}
                            onClick={() => handleTogglePermission(staff, perm.id)}
                            className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-2.5 ${
                              hasAccess
                                ? 'bg-primary/5 border-primary/40 shadow-xs'
                                : 'bg-muted/20 border-border hover:bg-muted/40 opacity-75'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={hasAccess}
                              onChange={() => {}}
                              className="mt-1 h-4 w-4 rounded text-primary focus:ring-primary cursor-pointer"
                            />
                            <div className="space-y-0.5 select-none min-w-0">
                              <p className={`text-xs font-bold leading-tight flex items-center gap-1.5 ${hasAccess ? 'text-foreground' : 'text-muted-foreground'}`}>
                                <Icon className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{perm.name}</span>
                              </p>
                              <p className="text-[11px] text-muted-foreground leading-snug">
                                {perm.description}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      </>
      )}

      {/* Modal: Add/Edit Staff (with Login Credentials + Module Permissions) */}
      {showAddStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-2xl max-h-[92vh] bg-card border rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b px-5 py-4 shrink-0 bg-muted/30">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-primary" />
                {editingStaff ? 'Edit Staff Member, Login & Permissions' : 'Add New Staff Member (Login ID & Permissions)'}
              </h3>
              <Button variant="ghost" size="icon" onClick={() => setShowAddStaffModal(false)} className="h-8 w-8 rounded-full">
                <X className="h-4 w-4" />
              </Button>
            </div>

            <form onSubmit={handleSaveStaff} className="flex flex-col flex-1 min-h-0">
              <div className="overflow-y-auto p-5 space-y-5 text-xs">
                {/* 1. Basic Profile & Salary */}
                <div className="space-y-3">
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                    1. Staff Profile &amp; Salary
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Full Name *</Label>
                      <Input
                        value={staffForm.name}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, name: e.target.value }))}
                        placeholder="e.g. Rahul Patil"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Phone Number</Label>
                      <Input
                        value={staffForm.phone}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, phone: e.target.value }))}
                        placeholder="98xxxxxxxx"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <Label>Role / Position</Label>
                      <select
                        value={staffForm.role}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, role: e.target.value }))}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs h-9"
                      >
                        <option value="Cashier">Cashier</option>
                        <option value="Helper">Helper / Store Assistant</option>
                        <option value="Sales">Salesperson</option>
                        <option value="Delivery">Delivery Person</option>
                        <option value="Manager">Manager</option>
                        <option value="Cleaner">Cleaning Staff</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label>Salary Type</Label>
                      <select
                        value={staffForm.salaryType}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, salaryType: e.target.value }))}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs h-9"
                      >
                        <option value="monthly">Monthly</option>
                        <option value="daily">Daily Wage</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label>Salary Amount (₹) *</Label>
                      <Input
                        type="number"
                        value={staffForm.salary}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, salary: e.target.value }))}
                        placeholder="e.g. 12000"
                        className="h-9"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Status</Label>
                      <select
                        value={staffForm.status}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, status: e.target.value }))}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs h-9"
                      >
                        <option value="active">Active</option>
                        <option value="inactive">Inactive (Login Blocked)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Shift Check-In Time (IN) *</Label>
                      <Input
                        type="time"
                        value={staffForm.shiftStart}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, shiftStart: e.target.value }))}
                        className="h-9 font-mono font-bold"
                        required
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Checking IN before this counts as Early Overtime &amp; alerts Admin.
                      </p>
                    </div>
                    <div className="space-y-1">
                      <Label>Shift Check-Out Time (OUT) *</Label>
                      <Input
                        type="time"
                        value={staffForm.shiftEnd}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, shiftEnd: e.target.value }))}
                        className="h-9 font-mono font-bold"
                        required
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Staying after this counts as OT; missing OUT alerts Admin.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Join Date</Label>
                      <Input
                        type="date"
                        value={staffForm.joinDate}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, joinDate: e.target.value }))}
                        className="h-9"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Address (Optional)</Label>
                      <Input
                        value={staffForm.address}
                        onChange={(e) => setStaffForm(prev => ({ ...prev, address: e.target.value }))}
                        placeholder="Address or locality..."
                        className="h-9"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Staff Login Credentials & Permissions (Admin Only) */}
                {isAdmin && (
                  <>
                    <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                            <Key className="h-3.5 w-3.5" /> 2. App Login ID &amp; Password
                          </h4>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            Staff can log in directly using this Login ID &amp; Password on the login screen.
                          </p>
                        </div>
                        {!editingStaff?.uid && !editingStaff?.loginId && (
                          <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold select-none">
                            <input
                              type="checkbox"
                              checked={staffForm.enableLogin}
                              onChange={(e) => setStaffForm(prev => ({ ...prev, enableLogin: e.target.checked }))}
                              className="h-4 w-4 rounded text-primary"
                            />
                            Enable Login
                          </label>
                        )}
                      </div>

                      {staffForm.enableLogin && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div className="space-y-1">
                            <Label>Staff Login ID *</Label>
                            <Input
                              value={staffForm.loginId}
                              onChange={(e) => setStaffForm(prev => ({ ...prev, loginId: e.target.value }))}
                              placeholder="e.g. rahul01 or 9876543210"
                              className="font-mono bg-background"
                              required={staffForm.enableLogin}
                            />
                            <p className="text-[10px] text-muted-foreground">No spaces, min 3 chars (ID or Email).</p>
                          </div>

                          <div className="space-y-1">
                            <Label>
                              {editingStaff && (editingStaff.uid || editingStaff.loginId)
                                ? 'Reset Password (Optional)'
                                : 'Login Password *'}
                            </Label>
                            <div className="relative">
                              <Input
                                type={showPassword ? 'text' : 'password'}
                                value={staffForm.password}
                                onChange={(e) => setStaffForm(prev => ({ ...prev, password: e.target.value }))}
                                placeholder={
                                  editingStaff && (editingStaff.uid || editingStaff.loginId)
                                    ? 'Leave blank to keep old password'
                                    : 'Min 4 characters'
                                }
                                className="pr-9 bg-background"
                                required={staffForm.enableLogin && !(editingStaff && (editingStaff.uid || editingStaff.loginId))}
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword(p => !p)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                title={showPassword ? 'Hide Password' : 'Show Password'}
                              >
                                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 3. Feature Permissions */}
                    <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                            <ShieldCheck className="h-4 w-4 text-primary" />
                            3. Give Permissions ({staffForm.permissions.length} selected)
                          </h4>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            Choose what this staff member can access. QR Attendance is automatically allowed for all staff.
                          </p>
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setStaffForm(prev => ({ ...prev, permissions: APP_PERMISSIONS.map(p => p.id) }))}
                            className="text-primary font-bold hover:underline"
                          >
                            Select All
                          </button>
                          <span className="text-muted-foreground">•</span>
                          <button
                            type="button"
                            onClick={() => setStaffForm(prev => ({ ...prev, permissions: [] }))}
                            className="text-muted-foreground font-semibold hover:underline"
                          >
                            Clear All
                          </button>
                        </div>
                      </div>

                      {/* Quick Presets */}
                      <div className="flex flex-wrap gap-1.5">
                        {STAFF_ROLE_PRESETS.map(preset => (
                          <Button
                            key={preset.id}
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setStaffForm(prev => ({ ...prev, permissions: [...preset.permissions] }))}
                            className="h-7 text-[11px] font-bold bg-card"
                          >
                            ⚡ {preset.name} ({preset.permissions.length})
                          </Button>
                        ))}
                      </div>

                      {/* Permission Checkboxes */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                        {APP_PERMISSIONS.map(perm => {
                          const isChecked = staffForm.permissions.includes(perm.id);
                          const Icon = perm.icon;
                          return (
                            <div
                              key={perm.id}
                              onClick={() =>
                                setStaffForm(prev => ({
                                  ...prev,
                                  permissions: isChecked
                                    ? prev.permissions.filter(id => id !== perm.id)
                                    : [...prev.permissions, perm.id]
                                }))
                              }
                              className={`p-2.5 rounded-lg border cursor-pointer transition-all flex items-start gap-2 select-none ${
                                isChecked
                                  ? 'bg-primary/5 border-primary/40 shadow-2xs'
                                  : 'bg-card border-border opacity-75 hover:opacity-100'
                              }`}
                            >
                              <div
                                className={`h-4 w-4 rounded mt-0.5 flex items-center justify-center shrink-0 border ${
                                  isChecked ? 'bg-primary text-primary-foreground border-primary' : 'border-muted-foreground/40'
                                }`}
                              >
                                {isChecked && <CheckCircle2 className="h-3 w-3" />}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="font-bold text-[11px] text-foreground flex items-center gap-1 truncate">
                                  <Icon className={`h-3.5 w-3.5 shrink-0 ${isChecked ? 'text-primary' : 'text-muted-foreground'}`} />
                                  {perm.name}
                                </p>
                                <p className="text-[10px] text-muted-foreground line-clamp-1">{perm.description}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2 px-5 py-3.5 border-t bg-muted/20 shrink-0">
                <Button type="button" variant="outline" onClick={() => setShowAddStaffModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={savingStaff} className="font-bold">
                  {savingStaff ? (
                    <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Saving...</>
                  ) : editingStaff ? (
                    'Save Changes'
                  ) : (
                    'Add Staff & Create Login'
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Pay Salary or Advance */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm bg-card border rounded-2xl shadow-2xl p-5 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-base font-bold text-foreground">
                {showPaymentModal.type === 'advance' ? 'Give Advance' : 'Pay Salary'}
              </h3>
              <Button variant="ghost" size="icon" onClick={() => setShowPaymentModal(null)} className="h-8 w-8 rounded-full">
                <X className="h-4 w-4" />
              </Button>
            </div>

            <form onSubmit={handleSavePayment} className="space-y-3 text-xs">
              <div className="p-3 bg-muted/40 rounded-xl">
                <p className="text-muted-foreground">Employee:</p>
                <p className="font-bold text-sm text-foreground">{showPaymentModal.staff.name}</p>
                <p className="text-[11px] text-muted-foreground">{showPaymentModal.staff.role}</p>
              </div>

              <div className="space-y-1">
                <Label>Amount (₹) *</Label>
                <Input
                  type="number"
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm(prev => ({ ...prev, amount: e.target.value }))}
                  placeholder="e.g. 2000"
                  className="font-black text-lg text-primary"
                  required
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label>Date</Label>
                  <Input
                    type="date"
                    value={paymentForm.paymentDate}
                    onChange={(e) => setPaymentForm(prev => ({ ...prev, paymentDate: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Payment Method</Label>
                  <select
                    value={paymentForm.paymentMethod}
                    onChange={(e) => setPaymentForm(prev => ({ ...prev, paymentMethod: e.target.value }))}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-semibold"
                  >
                    <option value="Cash">💵 Cash</option>
                    <option value="UPI">📱 UPI / GPay / PhonePe</option>
                    <option value="Bank">🏦 Bank Transfer</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <Label>Notes / Reason</Label>
                <Input
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="e.g. Festival advance, monthly salary..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <Button type="button" variant="outline" onClick={() => setShowPaymentModal(null)}>
                  Cancel
                </Button>
                <Button type="submit" className={showPaymentModal.type === 'advance' ? 'bg-rose-600 hover:bg-rose-700 font-bold' : 'bg-emerald-600 hover:bg-emerald-700 font-bold'}>
                  {showPaymentModal.type === 'advance' ? 'Record Advance' : 'Record Salary'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
