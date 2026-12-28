import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { 
  Search, Loader2, IndianRupee, History, TrendingUp, TrendingDown, 
  MessageCircle, BookOpen, X, Printer, Phone, Calendar, CalendarClock, BellRing,
  CheckCircle2, Send, ShieldCheck, ShieldAlert, Plus, UserPlus, User
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { usePlan } from '../contexts/PlanContext';
import { sendOrFallbackWhatsApp, tryAutoSendWhatsAppSilently } from '../lib/whatsappDispatch';
import type { Customer, UdharFollowUp } from '../types';

interface LedgerEntry {
  id: string;
  amount: number;
  type?: 'credit' | 'payment';
  notes?: string;
  paymentMethod?: string;
  items?: any;
  transactionDate?: string | null;
  dueDate?: string | null;
  createdAt: string;
  entryType: 'sale' | 'udhar';
}

function getTodayIst(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function addDaysToIso(baseIso: string, days: number): string {
  const parts = /^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? baseIso.split('-').map(Number) : getTodayIst().split('-').map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return d.toISOString().slice(0, 10);
}

function formatShortDate(iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

function getDueStatus(customer: Customer, todayIso: string): {
  state: 'overdue' | 'today' | 'upcoming' | 'none' | 'settled';
  diffDays: number;
  label: string;
} {
  const bal = Number(customer.balance || 0);
  if (bal <= 0) return { state: 'settled', diffDays: 9999, label: 'Settled' };
  const due = customer.nextDueDate;
  if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return { state: 'none', diffDays: 999, label: 'No due date' };
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const [dy, dm, dd] = due.split('-').map(Number);
  const diffDays = Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(ty, tm - 1, td)) / 86400000);
  if (diffDays < 0) return { state: 'overdue', diffDays, label: `Overdue ${Math.abs(diffDays)}d (${formatShortDate(due)})` };
  if (diffDays === 0) return { state: 'today', diffDays, label: `Due Today (${formatShortDate(due)})` };
  return { state: 'upcoming', diffDays, label: `Due in ${diffDays}d (${formatShortDate(due)})` };
}

const FOLLOWUP_QUICK_NOTES = [
  'Promised to pay soon',
  'Will send via UPI',
  'Phone switched off / No answer',
  'Asked for 1 week time',
  'Shop visit done'
];

export default function Udhar() {
  const { shopData } = useAuth();
  const { canAccess, requireFeature } = usePlan();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [txDate, setTxDate] = useState(getTodayIst());
  const [txDueDate, setTxDueDate] = useState('');
  const [transactionType, setTransactionType] = useState<'credit' | 'payment'>('payment');
  const [processing, setProcessing] = useState(false);

  // Follow-up filters, sort & modal
  const [dueFilter, setDueFilter] = useState<'all' | 'pending' | 'overdue' | 'today' | 'upcoming' | 'settled'>('all');
  const [sortBy, setSortBy] = useState<'balance_desc' | 'overdue_first' | 'due_soonest' | 'name_asc'>('balance_desc');
  const [followUpCustomer, setFollowUpCustomer] = useState<Customer | null>(null);
  const [followUpChannel, setFollowUpChannel] = useState<UdharFollowUp['channel']>('call');
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpPromisedDate, setFollowUpPromisedDate] = useState('');
  const [followUpSaving, setFollowUpSaving] = useState(false);

  // Bulk WhatsApp Reminder State
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<{
    sent: number;
    failed: number;
    total: number;
    completed?: boolean;
    error?: string;
  } | null>(null);
  const [botConnected, setBotConnected] = useState<boolean | null>(null);

  // Ledger / Statement Modal State
  const [ledgerCustomer, setLedgerCustomer] = useState<Customer | null>(null);
  const [previewAadhaar, setPreviewAadhaar] = useState<{ title: string; url: string } | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);

  // Direct Udhari Entry Modal State (Add new customer + udhari in one step)
  const [showDirectModal, setShowDirectModal] = useState(false);
  const [directName, setDirectName] = useState('');
  const [directPhone, setDirectPhone] = useState('');
  const [directAddress, setDirectAddress] = useState('');
  const [directCreditLimit, setDirectCreditLimit] = useState('');
  const [directAmount, setDirectAmount] = useState('');
  const [directNotes, setDirectNotes] = useState('');
  const [directTxDate, setDirectTxDate] = useState(getTodayIst());
  const [directDueDate, setDirectDueDate] = useState('');
  const [directType, setDirectType] = useState<'credit' | 'payment'>('credit');
  const [directMatchedCustomer, setDirectMatchedCustomer] = useState<Customer | null>(null);
  const [showDirectSuggestions, setShowDirectSuggestions] = useState(false);
  const [directSaving, setDirectSaving] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [editingLimitCustomer, setEditingLimitCustomer] = useState<Customer | null>(null);
  const [limitDraft, setLimitDraft] = useState('');
  const [limitSaving, setLimitSaving] = useState(false);

  const normalizeDigits = (val?: string) => String(val || '').replace(/\D/g, '').slice(-10);

  const openDirectModal = (prefillText?: string) => {
    const trimmed = (prefillText || '').trim();
    const onlyDigits = /^\d+$/.test(trimmed);
    setDirectMatchedCustomer(null);
    setDirectName(onlyDigits ? '' : trimmed);
    setDirectPhone(onlyDigits ? trimmed.slice(0, 10) : '');
    setDirectAddress('');
    setDirectCreditLimit('');
    setDirectAmount('');
    setDirectNotes('');
    setDirectTxDate(getTodayIst());
    setDirectDueDate('');
    setDirectType('credit');
    setShowDirectSuggestions(false);
    setShowDirectModal(true);
  };

  const directSuggestions = useMemo(() => {
    if (directMatchedCustomer) return [];
    const q = directName.trim().toLowerCase();
    const p = normalizeDigits(directPhone);
    if (!q && !p) return [];
    return customers
      .filter((c) => {
        const nameMatch = q ? (c.name || '').toLowerCase().includes(q) : false;
        const phoneMatch = p ? normalizeDigits(c.phone).includes(p) : false;
        return nameMatch || phoneMatch;
      })
      .slice(0, 5);
  }, [customers, directName, directPhone, directMatchedCustomer]);

  const phoneMatchedCustomer = useMemo(() => {
    if (directMatchedCustomer) return null;
    const cleaned = normalizeDigits(directPhone);
    if (cleaned.length !== 10) return null;
    return customers.find((c) => normalizeDigits(c.phone) === cleaned) || null;
  }, [customers, directPhone, directMatchedCustomer]);

  const selectDirectCustomer = (cust: Customer) => {
    setDirectMatchedCustomer(cust);
    setDirectName(cust.name || '');
    setDirectPhone(normalizeDigits(cust.phone));
    setDirectAddress(cust.address || '');
    setShowDirectSuggestions(false);
  };

  const showToastBanner = (msg: string) => {
    setSuccessBanner(msg);
    setTimeout(() => {
      setSuccessBanner((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const handleDirectUdharSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopData?.shopId) return;

    const trimmedName = directName.trim();
    const cleanedPhone = normalizeDigits(directPhone);
    const numAmount = Number(directAmount);

    if (!directMatchedCustomer && !trimmedName) {
      alert('Please enter customer name.');
      return;
    }
    if (!numAmount || numAmount <= 0) {
      alert('Please enter a valid amount.');
      return;
    }
    if (directPhone.trim() && cleanedPhone.length !== 10) {
      alert('Please enter a valid 10-digit mobile number or leave it blank.');
      return;
    }

    const effectiveLimit = directMatchedCustomer
      ? Number(directMatchedCustomer.creditLimit || 0)
      : (directCreditLimit.trim() ? Number(directCreditLimit) : 0);
    const currentDueBal = directMatchedCustomer ? Number(directMatchedCustomer.balance || 0) : 0;
    if (directType === 'credit' && effectiveLimit > 0 && (currentDueBal + numAmount) > effectiveLimit) {
      const remainingAllowed = Math.max(0, effectiveLimit - currentDueBal);
      alert(
        remainingAllowed <= 0
          ? `🚫 Credit Limit Ended for ${directMatchedCustomer?.name || trimmedName}! Limit is ₹${effectiveLimit} and current due is already ₹${currentDueBal.toFixed(0)}.`
          : `🚫 Credit Limit Exceeded! Limit is ₹${effectiveLimit}. Maximum new Udhar allowed: ₹${remainingAllowed.toFixed(0)}.`
      );
      return;
    }

    setDirectSaving(true);
    try {
      let targetCustomer = directMatchedCustomer;
      let targetCustomerId = targetCustomer?.id || '';
      let isNewCustomer = false;

      if (!targetCustomer) {
        targetCustomerId = crypto.randomUUID();
        isNewCustomer = true;
        await api.customers.create({
          id: targetCustomerId,
          shopId: shopData.shopId,
          name: trimmedName,
          phone: cleanedPhone,
          address: directAddress.trim(),
          creditLimit: directCreditLimit.trim() ? Number(directCreditLimit) : null,
          balance: 0,
          createdAt: new Date().toISOString()
        });
      }

      const defaultNote = directType === 'credit' ? 'Direct Udhar Entry' : 'Received Payment';
      await api.udhar.create({
        id: crypto.randomUUID(),
        customerId: targetCustomerId,
        amount: numAmount,
        type: directType,
        notes: directNotes.trim() || defaultNote,
        transactionDate: directTxDate || getTodayIst(),
        dueDate: directType === 'credit' && directDueDate ? directDueDate : null
      });

      const custDisplayName = targetCustomer?.name || trimmedName;
      const custPhoneToSend = cleanedPhone || normalizeDigits(targetCustomer?.phone);
      const prevBal = Number(targetCustomer?.balance || 0);
      const updatedBal = directType === 'payment' ? prevBal - numAmount : prevBal + numAmount;
      const shopName = shopData?.shopName || shopData?.name || 'Our Store';
      const dueLine = directType === 'credit' && directDueDate ? `\nPromised Payment Date: *${formatShortDate(directDueDate)}*` : '';

      const waMsg =
        directType === 'payment'
          ? `🙏 *Payment Received - ${shopName}*\n\nHello ${custDisplayName},\nWe have received your payment of *₹${numAmount.toFixed(2)}*.\nUpdated Udhar Balance: *₹${Math.max(0, updatedBal).toFixed(2)}*\n\nThank you! 💐`
          : `📝 *Udhar Entry Recorded - ${shopName}*\n\nHello ${custDisplayName},\n*₹${numAmount.toFixed(2)}* has been added to your Udhar account.\nTotal Outstanding Balance: *₹${updatedBal.toFixed(2)}*${dueLine}\n\nThank you! 🙏`;

      let waAutoSent = false;
      if (custPhoneToSend.length === 10) {
        const waRes = await tryAutoSendWhatsAppSilently({
          phone: custPhoneToSend,
          message: waMsg,
          shopId: shopData.shopId
        });
        waAutoSent = waRes.method === 'auto' && waRes.success;
      }

      await fetchCustomers();
      setShowDirectModal(false);
      setDirectMatchedCustomer(null);
      setDirectName('');
      setDirectPhone('');
      setDirectAddress('');
      setDirectCreditLimit('');
      setDirectAmount('');
      setDirectNotes('');

      const actionLabel = directType === 'credit' ? 'Udhar' : 'Payment';
      const newBadge = isNewCustomer ? ' (New customer profile created)' : '';
      const waNote = waAutoSent ? ' • WhatsApp sent ✅' : '';
      showToastBanner(`${actionLabel} of ₹${numAmount.toFixed(2)} recorded for ${custDisplayName}${newBadge}!${waNote}`);
    } catch (err: any) {
      console.error('Failed to add direct udhar:', err);
      alert('Failed to save Udhar entry: ' + (err?.message || 'Unknown error'));
    } finally {
      setDirectSaving(false);
    }
  };

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const data = await api.customers.list();
      const safeData = Array.isArray(data) ? [...data] : [];
      safeData.sort((a: Customer, b: Customer) => (b.balance || 0) - (a.balance || 0));
      setCustomers(safeData);
    } catch (err) {
      console.error('Failed to load customers', err);
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, [shopData?.shopId]);

  const openTransactionModal = (customer: Customer, type: 'credit' | 'payment') => {
    setSelectedCustomer(customer);
    setTransactionType(type);
    setAmount('');
    setNotes('');
    setTxDate(getTodayIst());
    setTxDueDate(type === 'credit' ? (customer.nextDueDate || '') : '');
  };

  const openFollowUpModal = (customer: Customer) => {
    setFollowUpCustomer(customer);
    setFollowUpChannel('call');
    setFollowUpNote('');
    setFollowUpPromisedDate(customer.nextDueDate || '');
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpCustomer) return;
    if (!followUpNote.trim() && !followUpPromisedDate) {
      alert('Please enter a follow-up note or pick a promised payment date.');
      return;
    }
    setFollowUpSaving(true);
    try {
      await api.customers.addFollowUp(followUpCustomer.id, {
        channel: followUpChannel,
        note: followUpNote.trim(),
        promisedDate: followUpPromisedDate || null
      });
      await fetchCustomers();
      const name = followUpCustomer.name;
      setFollowUpCustomer(null);
      setFollowUpNote('');
      setFollowUpPromisedDate('');
      showToastBanner(`Follow-up saved for ${name}${followUpPromisedDate ? ` • Next due: ${formatShortDate(followUpPromisedDate)}` : ''}!`);
    } catch (err: any) {
      alert('Failed to save follow-up: ' + (err?.message || 'Unknown error'));
    } finally {
      setFollowUpSaving(false);
    }
  };

  const handleTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopData?.shopId || !selectedCustomer || !amount) return;

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      alert('Please enter a valid amount.');
      return;
    }

    const prevBal = Number(selectedCustomer.balance || 0);
    const custLimit = Number(selectedCustomer.creditLimit || 0);
    if (transactionType === 'credit' && custLimit > 0 && (prevBal + numAmount) > custLimit) {
      const remainingAllowed = Math.max(0, custLimit - prevBal);
      alert(
        remainingAllowed <= 0
          ? `🚫 Credit Limit Ended for ${selectedCustomer.name}! Limit is ₹${custLimit}. Collect payment first.`
          : `🚫 Credit Limit Exceeded! Maximum new Udhar allowed for ${selectedCustomer.name} is ₹${remainingAllowed.toFixed(0)}.`
      );
      return;
    }

    setProcessing(true);
    try {
      await api.udhar.create({
        id: crypto.randomUUID(),
        customerId: selectedCustomer.id,
        amount: numAmount,
        type: transactionType,
        notes: notes || (transactionType === 'credit' ? 'Gave Udhar' : 'Received Payment'),
        transactionDate: txDate || getTodayIst(),
        dueDate: transactionType === 'credit' && txDueDate ? txDueDate : (transactionType === 'payment' && txDueDate ? txDueDate : null)
      });

      const updatedBal = transactionType === 'payment' ? prevBal - numAmount : prevBal + numAmount;
      const shopName = shopData?.shopName || shopData?.name || 'Our Store';
      const dueLine = transactionType === 'credit' && txDueDate ? `\nPromised Payment Date: *${formatShortDate(txDueDate)}*` : '';
      const waMsg = transactionType === 'payment'
        ? `🙏 *Payment Received - ${shopName}*\n\nHello ${selectedCustomer.name},\nWe have received your payment of *₹${numAmount.toFixed(2)}*.\nUpdated Udhar Balance: *₹${Math.max(0, updatedBal).toFixed(2)}*\n\nThank you! 💐`
        : `📝 *Udhar Entry Recorded - ${shopName}*\n\nHello ${selectedCustomer.name},\n*₹${numAmount.toFixed(2)}* has been added to your Udhar account.\nTotal Outstanding Balance: *₹${updatedBal.toFixed(2)}*${dueLine}\n\nThank you! 🙏`;

      let waAutoSent = false;
      if (selectedCustomer.phone) {
        const waRes = await tryAutoSendWhatsAppSilently({
          phone: selectedCustomer.phone,
          message: waMsg,
          shopId: shopData.shopId
        });
        waAutoSent = waRes.method === 'auto' && waRes.success;
      }

      await fetchCustomers();

      setAmount('');
      setNotes('');
      setSelectedCustomer(null);
      showToastBanner(
        waAutoSent
          ? `Recorded ₹${numAmount.toFixed(2)} for ${selectedCustomer.name} & sent WhatsApp confirmation! ✅`
          : `Recorded ₹${numAmount.toFixed(2)} for ${selectedCustomer.name} successfully! ✅`
      );
    } catch (error) {
      console.error('Error processing transaction:', error);
      alert('Failed to process transaction.');
    } finally {
      setProcessing(false);
    }
  };

  const handleOpenLedger = async (customer: Customer) => {
    setLedgerCustomer(customer);
    setLoadingLedger(true);
    setLedgerEntries([]);
    try {
      const data = await api.customers.getLedger(customer.id);
      setLedgerEntries(data);
    } catch (err) {
      console.error('Error fetching ledger', err);
    } finally {
      setLoadingLedger(false);
    }
  };

  const handleWhatsAppReminder = async (customer: Customer) => {
    if (!requireFeature('whatsapp_reminders')) return;
    if (!customer.phone) {
      alert('Customer mobile number is not available.');
      return;
    }
    const shopName = shopData?.shopName || shopData?.name || 'Our Store';
    const dueLine = customer.nextDueDate ? `\nPromised Payment Date: *${formatShortDate(customer.nextDueDate)}*` : '';
    const text = `🙏 *Hello ${customer.name},*\n\nThis is a gentle reminder from *${shopName}*:\nYour outstanding balance is: *₹${Number(customer.balance || 0).toFixed(2)}*.${dueLine}\n\nPlease clear the balance at your earliest convenience. Feel free to contact us for any queries.\n\nThank you! 💐`;

    const res = await sendOrFallbackWhatsApp({
      phone: customer.phone,
      message: text,
      shopId: shopData?.shopId,
      openFallback: true
    });

    if (res.method === 'auto' && res.success) {
      alert(`✅ WhatsApp payment reminder sent to ${customer.name}!`);
    } else if (res.method === 'invalid') {
      alert(res.error || 'Customer mobile number is invalid.');
    }
  };

  const pendingCustomers = customers.filter(c => Number(c.balance || 0) > 0);

  const handleOpenBulkModal = async () => {
    if (!requireFeature('whatsapp_reminders')) return;
    setShowBulkModal(true);
    setBulkStatus(null);
    try {
      const res = await api.whatsapp.status(shopData?.shopId);
      setBotConnected(res.status === 'CONNECTED' || res.status === 'AUTHENTICATED');
    } catch (e) {
      setBotConnected(false);
    }
  };

  const handleStartBulkReminder = async () => {
    if (pendingCustomers.length === 0) return;
    setBulkSending(true);
    setBulkStatus({ sent: 0, failed: 0, total: pendingCustomers.length });

    try {
      const shopName = shopData?.shopName || shopData?.name || 'Our Store';
      const res = await api.whatsapp.sendBulkReminder(pendingCustomers, shopName, shopData?.shopId);
      if (res.results) {
        setBulkStatus({
          sent: res.results.sent,
          failed: res.results.failed,
          total: res.results.total,
          completed: true
        });
        await fetchCustomers();
      } else {
        setBulkStatus({
          sent: 0,
          failed: pendingCustomers.length,
          total: pendingCustomers.length,
          completed: true,
          error: res.error || 'Failed to send message.'
        });
      }
    } catch (err: any) {
      console.error('Bulk send error', err);
      setBulkStatus({
        sent: 0,
        failed: pendingCustomers.length,
        total: pendingCustomers.length,
        completed: true,
        error: err.message || 'Error occurred while sending'
      });
    } finally {
      setBulkSending(false);
    }
  };

  const todayIst = getTodayIst();
  const followUpSummary = useMemo(() => {
    const out = { overdueCount: 0, overdueAmt: 0, todayCount: 0, todayAmt: 0, upcomingCount: 0, upcomingAmt: 0, settledCount: 0 };
    for (const c of customers) {
      const bal = Number(c.balance || 0);
      const ds = getDueStatus(c, todayIst);
      if (ds.state === 'overdue') { out.overdueCount++; out.overdueAmt += bal; }
      else if (ds.state === 'today') { out.todayCount++; out.todayAmt += bal; }
      else if (ds.state === 'upcoming') { out.upcomingCount++; out.upcomingAmt += bal; }
      else if (ds.state === 'settled') { out.settledCount++; }
    }
    return out;
  }, [customers, todayIst]);

  const filteredCustomers = useMemo(() => {
    const q = searchTerm.toLowerCase();
    const list = customers.filter((c) => {
      const matchesSearch = (c.name || '').toLowerCase().includes(q) || (c.phone && c.phone.includes(searchTerm));
      if (!matchesSearch) return false;
      const bal = Number(c.balance || 0);
      const ds = getDueStatus(c, todayIst);
      if (dueFilter === 'pending') return bal > 0;
      if (dueFilter === 'overdue') return ds.state === 'overdue';
      if (dueFilter === 'today') return ds.state === 'today';
      if (dueFilter === 'upcoming') return ds.state === 'upcoming';
      if (dueFilter === 'settled') return bal <= 0;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'overdue_first' || sortBy === 'due_soonest') {
        const da = getDueStatus(a, todayIst).diffDays;
        const db = getDueStatus(b, todayIst).diffDays;
        if (da !== db) return da - db;
      }
      return Number(b.balance || 0) - Number(a.balance || 0);
    });
  }, [customers, searchTerm, dueFilter, sortBy, todayIst]);

  const totalUdhar = customers.reduce((sum, c) => sum + (Number(c.balance) > 0 ? Number(c.balance) : 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
            <History className="h-8 w-8 text-primary" /> Customer Credit Ledger (Udhar Book)
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track customer balances, send WhatsApp reminders, and view passbook statements.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Direct Add Udhari Button */}
          <Button
            onClick={() => openDirectModal()}
            className="h-14 px-5 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-lg shadow-primary/20 flex items-center gap-2.5 transition-all active:scale-95"
          >
            <Plus className="h-5 w-5" />
            <div className="text-left leading-tight">
              <div className="text-[10px] uppercase tracking-wider opacity-85 font-extrabold">
                Direct Entry
              </div>
              <div className="text-sm font-black">
                Add New Udhari
              </div>
            </div>
          </Button>

          {/* Bulk WhatsApp Reminder Button */}
          <Button
            onClick={handleOpenBulkModal}
            disabled={pendingCustomers.length === 0}
            className="h-14 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-lg shadow-emerald-600/20 flex items-center gap-2.5 transition-all active:scale-95 disabled:opacity-50 relative"
          >
            <MessageCircle className="h-5 w-5 fill-white/20" />
            <div className="text-left leading-tight">
              <div className="text-[10px] uppercase tracking-wider text-emerald-200 font-extrabold flex items-center gap-1">
                Auto Reminder {!canAccess('whatsapp_reminders') && <span className="bg-amber-400 text-slate-950 px-1 rounded text-[9px] font-black">🔒 PLUS</span>}
              </div>
              <div className="text-sm font-black flex items-center gap-1.5">
                Send Bulk WhatsApp
                <span className="bg-emerald-800 text-white text-[11px] px-2 py-0.5 rounded-full font-black">
                  {pendingCustomers.length}
                </span>
              </div>
            </div>
          </Button>

          <div className="bg-orange-500/10 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300 px-5 py-3 rounded-2xl border border-orange-500/20 shadow-sm flex items-center gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Market Udhar</p>
              <p className="text-3xl font-black flex items-center text-orange-600 dark:text-orange-400 mt-0.5">
                <IndianRupee className="h-6 w-6 mr-1" /> {totalUdhar.toFixed(2)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Success Feedback Toast Banner */}
      {successBanner && (
        <div className="relative overflow-hidden bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 px-4 pt-3 pb-3.5 rounded-2xl flex items-center justify-between gap-3 shadow-sm animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5 text-sm font-bold">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{successBanner}</span>
          </div>
          <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full cursor-pointer" onClick={() => setSuccessBanner(null)}>
            <X className="h-4 w-4" />
          </Button>
          <div className="toast-countdown-track">
            <div key={successBanner} className="toast-countdown-fill bg-emerald-500" style={{ animationDuration: '4.5s' }} />
          </div>
        </div>
      )}

      {/* Smart Follow-Up KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setDueFilter(dueFilter === 'overdue' ? 'all' : 'overdue')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            dueFilter === 'overdue' ? 'bg-rose-500/15 border-rose-500 ring-2 ring-rose-500/20' : 'bg-card border-border hover:border-rose-400/50'
          }`}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1">
            <BellRing className="h-3.5 w-3.5" /> Overdue Follow-ups
          </p>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-black text-rose-600 dark:text-rose-400 tabular-nums">{followUpSummary.overdueCount}</span>
            <span className="text-xs font-bold text-muted-foreground tabular-nums">₹{followUpSummary.overdueAmt.toFixed(0)}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDueFilter(dueFilter === 'today' ? 'all' : 'today')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            dueFilter === 'today' ? 'bg-amber-500/15 border-amber-500 ring-2 ring-amber-500/20' : 'bg-card border-border hover:border-amber-400/50'
          }`}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1">
            <CalendarClock className="h-3.5 w-3.5" /> Due Today
          </p>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-black text-amber-600 dark:text-amber-400 tabular-nums">{followUpSummary.todayCount}</span>
            <span className="text-xs font-bold text-muted-foreground tabular-nums">₹{followUpSummary.todayAmt.toFixed(0)}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDueFilter(dueFilter === 'upcoming' ? 'all' : 'upcoming')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            dueFilter === 'upcoming' ? 'bg-blue-500/15 border-blue-500 ring-2 ring-blue-500/20' : 'bg-card border-border hover:border-blue-400/50'
          }`}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" /> Upcoming Promised
          </p>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-black text-blue-600 dark:text-blue-400 tabular-nums">{followUpSummary.upcomingCount}</span>
            <span className="text-xs font-bold text-muted-foreground tabular-nums">₹{followUpSummary.upcomingAmt.toFixed(0)}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDueFilter('pending')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            dueFilter === 'pending' ? 'bg-emerald-500/15 border-emerald-500 ring-2 ring-emerald-500/20' : 'bg-card border-border hover:border-emerald-400/50'
          }`}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Pending Customers</p>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-black text-foreground tabular-nums">{pendingCustomers.length}</span>
            <span className="text-xs font-bold text-emerald-600 tabular-nums">{followUpSummary.settledCount} settled</span>
          </div>
        </button>
      </div>

      {/* Filter Chips, Search & Sort */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {([
            { k: 'all', label: `All (${customers.length})` },
            { k: 'pending', label: `Pending (${pendingCustomers.length})` },
            { k: 'overdue', label: `Overdue (${followUpSummary.overdueCount})` },
            { k: 'today', label: `Due Today (${followUpSummary.todayCount})` },
            { k: 'upcoming', label: `Upcoming (${followUpSummary.upcomingCount})` },
            { k: 'settled', label: `Settled (${followUpSummary.settledCount})` }
          ] as const).map((tab) => (
            <button
              key={tab.k}
              type="button"
              onClick={() => setDueFilter(tab.k)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                dueFilter === tab.k
                  ? tab.k === 'overdue'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 bg-card border rounded-xl px-2.5 h-10 shadow-sm flex-1 lg:w-64">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <Input 
              className="border-0 shadow-none focus-visible:ring-0 text-sm bg-transparent h-8 px-1" 
              placeholder="Search name or phone..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-10 rounded-xl border bg-card px-2.5 text-xs font-bold text-foreground cursor-pointer"
          >
            <option value="balance_desc">Highest Due</option>
            <option value="overdue_first">Overdue First</option>
            <option value="due_soonest">Due Date Soonest</option>
            <option value="name_asc">Name A–Z</option>
          </select>
        </div>
      </div>

      {/* Customer Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="col-span-full text-center py-12 text-muted-foreground bg-card border rounded-2xl p-8 space-y-3">
            <History className="h-10 w-10 mx-auto opacity-20" />
            <p className="font-semibold">
              {searchTerm.trim()
                ? `No customer found matching "${searchTerm.trim()}".`
                : 'No customers found yet.'}
            </p>
            <Button
              type="button"
              onClick={() => openDirectModal(searchTerm)}
              className="font-bold rounded-xl gap-2"
            >
              <UserPlus className="h-4 w-4" />
              {searchTerm.trim()
                ? `Add "${searchTerm.trim()}" & Give Udhari`
                : 'Add New Customer & Udhari'}
            </Button>
          </div>
        ) : (
          filteredCustomers.map((customer) => (
            <div key={customer.id} className="bg-card border rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-2">
                  <div className="flex items-start gap-3">
                    {customer.photoUrl ? (
                      <img 
                        src={customer.photoUrl} 
                        alt={customer.name} 
                        className="h-11 w-11 rounded-full object-cover border-2 border-primary/30 shrink-0" 
                      />
                    ) : (
                      <div className="h-11 w-11 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center shrink-0">
                        {customer.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <h3 className="font-bold text-lg text-foreground">{customer.name}</h3>
                      <p className="text-sm text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Phone className="h-3 w-3" /> {customer.phone || 'No phone'}
                      </p>
                      {customer.aadharPhotoUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewAadhaar({ title: `Aadhaar Card: ${customer.name}`, url: customer.aadharPhotoUrl! })}
                          className="mt-1.5 text-[11px] text-emerald-600 hover:text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" /> View Aadhaar Card
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`font-black text-xl ${Number(customer.balance) > 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                      ₹{Number(customer.balance || 0).toFixed(2)}
                    </p>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Balance</p>
                    {Number(customer.creditLimit || 0) > 0 ? (() => {
                      const limitNum = Number(customer.creditLimit || 0);
                      const balNum = Number(customer.balance || 0);
                      const leftNum = Math.max(0, limitNum - balNum);
                      const limitEnded = balNum >= limitNum;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLimitCustomer(customer);
                            setLimitDraft(String(customer.creditLimit || ''));
                          }}
                          className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                            limitEnded
                              ? 'bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800'
                              : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                          }`}
                          title="Edit Credit Limit"
                        >
                          <ShieldAlert className="h-3 w-3" />
                          {limitEnded ? `🚫 Limit Ended (₹${limitNum.toFixed(0)})` : `Limit: ₹${limitNum.toFixed(0)} • Left: ₹${leftNum.toFixed(0)}`}
                        </button>
                      );
                    })() : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLimitCustomer(customer);
                          setLimitDraft('');
                        }}
                        className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-primary/50 cursor-pointer"
                      >
                        + Credit Limit
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {(() => {
                    const ds = getDueStatus(customer, todayIst);
                    if (ds.state === 'overdue') {
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 border border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800">
                          <BellRing className="h-3 w-3" /> {ds.label}
                        </span>
                      );
                    }
                    if (ds.state === 'today') {
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800">
                          <CalendarClock className="h-3 w-3" /> {ds.label}
                        </span>
                      );
                    }
                    if (ds.state === 'upcoming') {
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-200 dark:border-blue-800">
                          <Calendar className="h-3 w-3" /> {ds.label}
                        </span>
                      );
                    }
                    return null;
                  })()}
                  {customer.lastUdharDate && Number(customer.balance || 0) > 0 && (
                    <span className="text-[10px] font-semibold text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                      Given: {formatShortDate(customer.lastUdharDate)}
                    </span>
                  )}
                </div>
                {customer.lastFollowUpAt && customer.lastFollowUpNote && (
                  <p className="mt-2 text-[11px] bg-muted/50 border border-border/60 rounded-lg px-2.5 py-1.5 text-muted-foreground line-clamp-2">
                    <strong className="text-foreground capitalize">{customer.lastFollowUpChannel || 'Note'}:</strong> {customer.lastFollowUpNote}{' '}
                    <span className="text-[10px]">({new Date(customer.lastFollowUpAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })})</span>
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t space-y-2">
                {(() => {
                  const limitNum = Number(customer.creditLimit || 0);
                  const balNum = Number(customer.balance || 0);
                  const isLimitEnded = limitNum > 0 && balNum >= limitNum;
                  return (
                    <div className="grid grid-cols-2 gap-2">
                      <Button 
                        size="sm" 
                        variant="outline" 
                        className="w-full font-bold text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 border-emerald-200"
                        onClick={() => openTransactionModal(customer, 'payment')}
                      >
                        Receive Pay
                      </Button>
                      <Button 
                        size="sm" 
                        variant="outline" 
                        disabled={isLimitEnded}
                        className={`w-full font-bold ${
                          isLimitEnded
                            ? 'text-rose-500 border-rose-200 bg-rose-50/70 dark:bg-rose-950/30 dark:border-rose-900 opacity-75 cursor-not-allowed'
                            : 'text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30 border-red-200'
                        }`}
                        title={isLimitEnded ? `Credit limit of ₹${limitNum} ended. Receive payment first.` : 'Give Udhar'}
                        onClick={() => {
                          if (!isLimitEnded) openTransactionModal(customer, 'credit');
                        }}
                      >
                        {isLimitEnded ? '🚫 Limit Ended' : 'Give Udhar'}
                      </Button>
                    </div>
                  );
                })()}

                <div className="flex flex-wrap gap-1.5">
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    className="flex-1 text-xs text-primary hover:bg-primary/10 px-2"
                    onClick={() => handleOpenLedger(customer)}
                  >
                    <BookOpen className="h-3.5 w-3.5 mr-1" /> Passbook
                  </Button>
                  {Number(customer.balance || 0) > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-xs text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 px-2"
                      onClick={() => openFollowUpModal(customer)}
                      title="Log Follow-Up & Next Due Date"
                    >
                      <CalendarClock className="h-3.5 w-3.5 mr-1" /> Follow-Up
                    </Button>
                  )}
                  {customer.balance > 0 && customer.phone && (
                    <>
                      <a
                        href={`tel:${customer.phone}`}
                        title="Call Customer"
                        className="inline-flex items-center justify-center h-8 w-8 rounded-md text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                      >
                        <Phone className="h-3.5 w-3.5" />
                      </a>
                      <Button 
                        size="sm" 
                        variant="ghost" 
                        className="text-xs text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 px-2"
                        onClick={() => handleWhatsAppReminder(customer)}
                        title="Send WhatsApp Reminder"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* PASSBOOK / LEDGER STATEMENT MODAL */}
      {ledgerCustomer && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card text-card-foreground border shadow-2xl rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b flex justify-between items-center bg-muted/30">
              <div className="flex items-center gap-3">
                {ledgerCustomer.photoUrl && (
                  <img src={ledgerCustomer.photoUrl} alt="Customer" className="h-11 w-11 rounded-full object-cover border-2 border-primary/30 shrink-0" />
                )}
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <BookOpen className="h-5 w-5 text-primary" /> {ledgerCustomer.name} - Statement
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                    <span>Phone: {ledgerCustomer.phone || 'N/A'}</span>
                    <span>•</span>
                    <span>Udhar Balance: <strong className="text-red-500">₹{Number(ledgerCustomer.balance || 0).toFixed(2)}</strong></span>
                    {ledgerCustomer.aadharPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewAadhaar({ title: `Aadhaar Card: ${ledgerCustomer.name}`, url: ledgerCustomer.aadharPhotoUrl! })}
                        className="text-[11px] text-emerald-700 bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 rounded font-semibold flex items-center gap-1 cursor-pointer hover:bg-emerald-200 transition-colors"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> View Aadhaar Card
                      </button>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => window.print()} className="print:hidden">
                  <Printer className="h-4 w-4 mr-1" /> Print
                </Button>
                <Button variant="ghost" size="icon" onClick={() => setLedgerCustomer(null)}>
                  <X className="h-5 w-5" />
                </Button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-3">
              {loadingLedger ? (
                <div className="flex justify-center p-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : ledgerEntries.length === 0 ? (
                <p className="text-center text-muted-foreground py-12">No transactions recorded for this customer yet.</p>
              ) : (
                <div className="border rounded-xl overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm text-left">
                    <thead className="bg-muted text-muted-foreground uppercase text-[10px] sm:text-xs">
                      <tr>
                        <th className="p-3">Date</th>
                        <th className="p-3">Type / Description</th>
                        <th className="p-3 text-right">Debit (Udhar)</th>
                        <th className="p-3 text-right">Credit (Paid)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {ledgerEntries.map((entry) => {
                        const isCreditPaid = entry.entryType === 'udhar' && entry.type === 'payment';
                        const isDebitUdhar = (entry.entryType === 'udhar' && entry.type === 'credit') || (entry.entryType === 'sale' && entry.paymentMethod === 'udhar');

                        return (
                          <tr key={entry.id} className="hover:bg-muted/30">
                            <td className="p-3 text-muted-foreground whitespace-nowrap">
                              {entry.transactionDate
                                ? formatShortDate(entry.transactionDate)
                                : new Date(entry.createdAt).toLocaleDateString('en-IN')}
                            </td>
                            <td className="p-3">
                              <span className="font-medium text-foreground block">
                                {entry.entryType === 'sale' ? `POS Bill #${entry.id.slice(-6).toUpperCase()}` : (entry.notes || 'Udhar Transaction')}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                {entry.paymentMethod && <span className="text-[10px] text-muted-foreground uppercase">{entry.paymentMethod}</span>}
                                {entry.dueDate && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                                    Due: {formatShortDate(entry.dueDate)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3 text-right font-bold text-red-600">
                              {isDebitUdhar ? `+₹${Number(entry.amount || 0).toFixed(2)}` : '-'}
                            </td>
                            <td className="p-3 text-right font-bold text-emerald-600">
                              {isCreditPaid ? `-₹${Number(entry.amount || 0).toFixed(2)}` : '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Follow-Up History inside Passbook */}
              {Array.isArray(ledgerCustomer.followUps) && ledgerCustomer.followUps.length > 0 && (
                <div className="pt-2 space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <CalendarClock className="h-3.5 w-3.5 text-amber-500" /> Follow-Up History ({ledgerCustomer.followUps.length})
                  </h3>
                  <div className="space-y-1.5">
                    {ledgerCustomer.followUps.slice(0, 10).map((fu) => (
                      <div key={fu.id} className="p-2.5 rounded-xl bg-muted/40 border text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold capitalize text-foreground">{fu.channel}</span>
                          <span className="text-muted-foreground"> • {fu.note}</span>
                          {fu.byName && <span className="text-[10px] text-muted-foreground"> ({fu.byName})</span>}
                        </div>
                        <div className="text-right text-[10px] text-muted-foreground">
                          <div>{new Date(fu.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</div>
                          {fu.promisedDate && <div className="font-bold text-amber-700 dark:text-amber-300">Promised: {formatShortDate(fu.promisedDate)}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t bg-muted/20 flex justify-between items-center text-sm font-semibold">
              <span>Closing Pending Balance:</span>
              <span className="text-red-500 font-extrabold text-base">₹{Number(ledgerCustomer.balance || 0).toFixed(2)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Bulk WhatsApp Reminder Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-card text-card-foreground rounded-3xl border shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="bg-gradient-to-r from-emerald-600 to-teal-700 p-6 text-white relative">
              <div className="flex justify-between items-start">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="h-6 w-6" />
                    <h2 className="text-xl font-black">Send Bulk WhatsApp Reminders</h2>
                  </div>
                  <p className="text-xs text-emerald-100 font-medium">
                    Send automated payment reminders to all customers with pending balance in one click.
                  </p>
                </div>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="text-white hover:bg-white/20 rounded-full"
                  onClick={() => setShowBulkModal(false)}
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto space-y-4">
              {/* Bot Connection Status */}
              <div className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-semibold ${
                botConnected 
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300' 
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              }`}>
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${botConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                  <span>
                    {botConnected 
                      ? 'WhatsApp Bot Active 🟢 (Direct Delivery)' 
                      : 'WhatsApp Bot Offline (Scan QR in Settings)'}
                  </span>
                </div>
                {!botConnected && (
                  <Link to="/settings" className="underline font-bold text-amber-900 dark:text-amber-200">
                    Connect Bot →
                  </Link>
                )}
              </div>

              {/* Summary Stats */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-muted/40 p-3.5 rounded-2xl border text-center">
                  <p className="text-xs text-muted-foreground font-semibold">Customers with Pending Udhar</p>
                  <p className="text-2xl font-black text-foreground mt-0.5">{pendingCustomers.length}</p>
                </div>
                <div className="bg-muted/40 p-3.5 rounded-2xl border text-center">
                  <p className="text-xs text-muted-foreground font-semibold">Total Outstanding Udhar</p>
                  <p className="text-2xl font-black text-orange-600 dark:text-orange-400 mt-0.5">₹{totalUdhar.toFixed(2)}</p>
                </div>
              </div>

              {/* Message Preview */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Message Preview:</label>
                <div className="bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-3.5 text-xs text-foreground font-mono whitespace-pre-wrap leading-relaxed">
{`🙏 *Hello [Customer Name],*

This is a gentle reminder from *${shopData?.shopName || shopData?.name || 'Our Store'}*:
Your outstanding balance is: *₹[Pending Amount]*.

Please clear the balance at your earliest convenience. Feel free to contact us for any queries.

Thank you! 💐`}
                </div>
              </div>

              {/* Customer List */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  Target Customers ({pendingCustomers.length}):
                </label>
                <div className="max-h-40 overflow-y-auto border rounded-2xl divide-y text-xs">
                  {pendingCustomers.map((c) => (
                    <div key={c.id} className="p-2.5 flex items-center justify-between hover:bg-muted/30">
                      <div>
                        <p className="font-bold text-foreground">{c.name}</p>
                        <p className="text-[11px] text-muted-foreground">{c.phone ? `+91 ${c.phone}` : '⚠️ No phone number'}</p>
                      </div>
                      <span className="font-black text-red-600">₹{Number(c.balance || 0).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sending / Status feedback */}
              {bulkStatus && (
                <div className={`p-4 rounded-2xl border text-xs space-y-2 animate-in fade-in duration-200 ${
                  bulkStatus.completed 
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-200' 
                    : 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 text-blue-800 dark:text-blue-200'
                }`}>
                  <div className="flex items-center gap-2 font-bold">
                    {bulkStatus.completed ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    ) : (
                      <Loader2 className="h-5 w-5 text-blue-600 animate-spin shrink-0" />
                    )}
                    <span>
                      {bulkStatus.completed 
                        ? `Completed! WhatsApp reminder sent to ${bulkStatus.sent} customers successfully.`
                        : `Sending reminders... Please wait.`}
                    </span>
                  </div>
                  {bulkStatus.failed > 0 && (
                    <p className="text-amber-700 dark:text-amber-300 font-semibold">
                      ⚠️ Could not send to {bulkStatus.failed} customer(s) (missing/invalid phone or delivery error).
                    </p>
                  )}
                  {bulkStatus.error && (
                    <p className="text-red-600 font-bold">{bulkStatus.error}</p>
                  )}
                </div>
              )}
            </div>

            {/* Footer Buttons */}
            <div className="p-4 border-t bg-muted/20 flex gap-2 justify-end">
              <Button 
                variant="outline" 
                onClick={() => setShowBulkModal(false)}
                disabled={bulkSending}
              >
                Close
              </Button>
              <Button
                onClick={handleStartBulkReminder}
                disabled={bulkSending || pendingCustomers.length === 0}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 shadow-md"
              >
                {bulkSending ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Sending...</>
                ) : (
                  <><Send className="h-4 w-4 mr-2" /> 🚀 Send All Reminders Now</>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Record Transaction Popup Modal */}
      {selectedCustomer && (
        <div
          className="fixed inset-0 z-[170] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200"
          onClick={() => !processing && setSelectedCustomer(null)}
        >
          <div
            className="bg-card text-card-foreground border shadow-2xl rounded-3xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b flex items-center justify-between bg-muted/30">
              <div>
                <h2 className="text-xl font-black text-foreground flex items-center gap-2">
                  {transactionType === 'payment' ? (
                    <TrendingDown className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <TrendingUp className="h-5 w-5 text-red-600" />
                  )}
                  {selectedCustomer.name}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2">
                  <span>{selectedCustomer.phone || 'No phone'}</span>
                  <span>•</span>
                  <span>
                    Current Balance:{' '}
                    <strong className={Number(selectedCustomer.balance) > 0 ? 'text-red-500' : 'text-emerald-500'}>
                      ₹{Number(selectedCustomer.balance || 0).toFixed(2)}
                    </strong>
                  </span>
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="rounded-full"
                disabled={processing}
                onClick={() => setSelectedCustomer(null)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            <form onSubmit={handleTransaction} className="p-5 overflow-y-auto space-y-4">
              {(() => {
                const limitNum = Number(selectedCustomer.creditLimit || 0);
                const balNum = Number(selectedCustomer.balance || 0);
                const remLimit = limitNum > 0 ? Math.max(0, limitNum - balNum) : Infinity;
                const isEnded = limitNum > 0 && remLimit <= 0;
                const amtNum = Number(amount) || 0;
                const overLimit = transactionType === 'credit' && limitNum > 0 && (balNum + amtNum) > limitNum;
                return (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-sm font-semibold">Transaction Type *</label>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          variant={transactionType === 'payment' ? 'default' : 'outline'}
                          className={`font-bold h-11 ${transactionType === 'payment' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}`}
                          onClick={() => setTransactionType('payment')}
                        >
                          <TrendingDown className="mr-1.5 h-4 w-4" /> Receive Pay
                        </Button>
                        <Button
                          type="button"
                          disabled={isEnded}
                          variant={transactionType === 'credit' ? 'default' : 'outline'}
                          className={`font-bold h-11 ${
                            isEnded
                              ? 'opacity-50 cursor-not-allowed text-rose-500 border-rose-300'
                              : transactionType === 'credit'
                              ? 'bg-red-600 hover:bg-red-700 text-white'
                              : ''
                          }`}
                          onClick={() => {
                            if (!isEnded) setTransactionType('credit');
                          }}
                        >
                          <TrendingUp className="mr-1.5 h-4 w-4" /> {isEnded ? '🚫 Limit Ended' : 'Give Udhar'}
                        </Button>
                      </div>
                    </div>

                    {limitNum > 0 && (
                      <div className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                        isEnded || overLimit
                          ? 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-700'
                          : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                      }`}>
                        <span className="flex items-center gap-1.5">
                          <ShieldAlert className="h-4 w-4 shrink-0" />
                          {isEnded
                            ? `Credit Limit Ended (Limit: ₹${limitNum.toFixed(0)}). Collect payment first.`
                            : overLimit
                            ? `Exceeds Limit! Max New Udhar Allowed: ₹${remLimit.toFixed(0)}`
                            : `Credit Limit: ₹${limitNum.toFixed(0)} • Available: ₹${remLimit.toFixed(0)}`}
                        </span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-sm font-bold">Amount (₹) *</label>
                        {Number(amount) > 0 && (() => {
                          const next = transactionType === 'payment' ? balNum - Number(amount) : balNum + Number(amount);
                          return (
                            <span className="text-xs font-bold text-muted-foreground">
                              New Balance:{' '}
                              <strong className={next > 0 ? 'text-red-600' : 'text-emerald-600'}>
                                ₹{next.toFixed(2)}
                              </strong>
                            </span>
                          );
                        })()}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base font-black text-muted-foreground">
                          ₹
                        </span>
                        <Input
                          required
                          autoFocus
                          type="number"
                          min="0.01"
                          step="0.01"
                          max={transactionType === 'credit' && limitNum > 0 ? remLimit : undefined}
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                          placeholder="0.00"
                          className={`pl-7 h-12 text-xl font-black ${overLimit ? 'border-rose-500 ring-2 ring-rose-500/20' : ''}`}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-primary" /> {transactionType === 'payment' ? 'Payment Date' : 'Udhar Given Date'}
                        </label>
                        <Input
                          type="date"
                          value={txDate}
                          onChange={(e) => setTxDate(e.target.value)}
                          className="h-10 text-xs font-semibold"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5 text-amber-500" /> Promised Return Date
                        </label>
                        <Input
                          type="date"
                          value={txDueDate}
                          onChange={(e) => setTxDueDate(e.target.value)}
                          className="h-10 text-xs font-semibold"
                        />
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {[3, 7, 15, 30].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setTxDueDate(addDaysToIso(txDate || getTodayIst(), d))}
                              className="px-1.5 py-0.5 rounded bg-muted hover:bg-amber-100 dark:hover:bg-amber-950/60 text-[10px] font-bold cursor-pointer"
                            >
                              +{d}d
                            </button>
                          ))}
                          {txDueDate && (
                            <button type="button" onClick={() => setTxDueDate('')} className="px-1.5 py-0.5 rounded text-[10px] font-bold text-rose-500 hover:bg-rose-50 cursor-pointer">
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-sm font-semibold">Notes / Details (Optional)</label>
                      <Input
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="e.g. Paid via UPI, or Bought 5kg Atta & Oil"
                        className="h-11"
                      />
                    </div>

                    <div className="flex justify-end gap-2 pt-3 border-t">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={processing}
                        onClick={() => setSelectedCustomer(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        disabled={processing || (transactionType === 'credit' && (isEnded || overLimit))}
                        className={`font-bold px-6 ${
                          transactionType === 'payment'
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-red-600 hover:bg-red-700 text-white disabled:opacity-50'
                        }`}
                      >
                        {processing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {transactionType === 'payment' ? 'Save Payment' : isEnded ? 'Limit Ended' : 'Save Udhar'}
                      </Button>
                    </div>
                  </>
                );
              })()}
            </form>
          </div>
        </div>
      )}

      {/* Log Follow-Up & Next Promised Date Modal */}
      {followUpCustomer && (
        <div className="fixed inset-0 z-[165] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-card text-card-foreground border shadow-2xl rounded-3xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 border-b flex items-center justify-between bg-amber-500/10">
              <div>
                <h2 className="text-lg font-black flex items-center gap-2 text-foreground">
                  <CalendarClock className="h-5 w-5 text-amber-600" /> Udhar Follow-Up
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {followUpCustomer.name} • Pending:{' '}
                  <strong className="text-red-500">₹{Number(followUpCustomer.balance || 0).toFixed(2)}</strong>
                </p>
              </div>
              <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setFollowUpCustomer(null)}>
                <X className="h-5 w-5" />
              </Button>
            </div>

            <form onSubmit={handleSaveFollowUp} className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold text-sm">Follow-Up Method</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {([
                    { k: 'call', label: 'Call' },
                    { k: 'whatsapp', label: 'WhatsApp' },
                    { k: 'visit', label: 'Visit' },
                    { k: 'other', label: 'Note' }
                  ] as const).map((ch) => (
                    <button
                      key={ch.k}
                      type="button"
                      onClick={() => setFollowUpChannel(ch.k)}
                      className={`py-2 rounded-xl border font-bold cursor-pointer transition-colors ${
                        followUpChannel === ch.k
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-sm">Next Follow-Up / Promised Payment Date</label>
                <Input
                  type="date"
                  value={followUpPromisedDate}
                  onChange={(e) => setFollowUpPromisedDate(e.target.value)}
                  className="h-10 font-semibold"
                />
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {[1, 3, 7, 15, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setFollowUpPromisedDate(addDaysToIso(getTodayIst(), d))}
                      className="px-2 py-0.5 rounded-full bg-muted hover:bg-amber-100 dark:hover:bg-amber-950/60 text-[11px] font-bold cursor-pointer"
                    >
                      +{d}d
                    </button>
                  ))}
                  {followUpPromisedDate && (
                    <button type="button" onClick={() => setFollowUpPromisedDate('')} className="px-2 py-0.5 rounded-full text-[11px] font-bold text-rose-500 hover:bg-rose-50 cursor-pointer">
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-sm">Note / Customer Response</label>
                <div className="flex flex-wrap gap-1 pb-1">
                  {FOLLOWUP_QUICK_NOTES.map((qn) => (
                    <button
                      key={qn}
                      type="button"
                      onClick={() => setFollowUpNote(qn)}
                      className="px-2 py-1 rounded-full bg-muted/70 hover:bg-primary/10 hover:text-primary border border-border/60 text-[10px] font-semibold cursor-pointer"
                    >
                      {qn}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={followUpNote}
                  onChange={(e) => setFollowUpNote(e.target.value)}
                  placeholder="e.g. Customer said he will pay ₹2000 on Monday evening"
                  className="w-full rounded-xl border border-input bg-background p-2.5 text-xs font-medium"
                />
              </div>

              {Array.isArray(followUpCustomer.followUps) && followUpCustomer.followUps.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">Recent Follow-Ups</p>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {followUpCustomer.followUps.slice(0, 5).map((fu) => (
                      <div key={fu.id} className="p-2 rounded-lg bg-muted/40 flex justify-between gap-2 text-[11px]">
                        <span><strong className="capitalize">{fu.channel}:</strong> {fu.note}</span>
                        <span className="text-muted-foreground shrink-0">{new Date(fu.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button type="button" variant="outline" size="sm" onClick={() => setFollowUpCustomer(null)}>Cancel</Button>
                <Button type="submit" size="sm" disabled={followUpSaving} className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-5">
                  {followUpSaving ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}
                  Save Follow-Up
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Add Udhari Modal */}
      {showDirectModal && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-card text-card-foreground border shadow-2xl rounded-3xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b flex items-center justify-between bg-muted/30">
              <div>
                <h2 className="text-xl font-black flex items-center gap-2 text-foreground">
                  <UserPlus className="h-5 w-5 text-primary" /> Direct Udhari Entry
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Add Udhar directly by entering customer name and amount — new customers are saved automatically.
                </p>
              </div>
              <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setShowDirectModal(false)}>
                <X className="h-5 w-5" />
              </Button>
            </div>

            <form onSubmit={handleDirectUdharSubmit} className="p-5 overflow-y-auto space-y-4">
              {/* Customer Name with Live Autocomplete */}
              <div className="space-y-1.5 relative">
                <label className="text-sm font-bold flex items-center justify-between">
                  <span>Customer Name *</span>
                  {directMatchedCustomer ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDirectMatchedCustomer(null);
                        setDirectType('credit');
                        setDirectName('');
                        setDirectPhone('');
                        setDirectAddress('');
                      }}
                      className="text-xs text-primary hover:underline font-semibold"
                    >
                      Create New / Change
                    </button>
                  ) : directName.trim() ? (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      ✨ New customer will be saved automatically
                    </span>
                  ) : null}
                </label>
                <Input
                  required
                  autoFocus
                  value={directName}
                  onChange={(e) => {
                    setDirectName(e.target.value);
                    if (directMatchedCustomer) {
                      setDirectMatchedCustomer(null);
                      setDirectType('credit');
                    }
                    setShowDirectSuggestions(true);
                  }}
                  onFocus={() => setShowDirectSuggestions(true)}
                  placeholder="e.g. Ramesh Patil (or pick existing customer)"
                  className="h-11 font-semibold"
                />

                {/* Autocomplete Suggestions */}
                {showDirectSuggestions && directSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-card border-2 border-primary/40 rounded-xl shadow-xl overflow-hidden">
                    <div className="px-3 py-1.5 bg-muted/60 text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex justify-between items-center">
                      <span>Existing Customers ({directSuggestions.length})</span>
                      <button
                        type="button"
                        onClick={() => setShowDirectSuggestions(false)}
                        className="text-xs hover:text-foreground"
                      >
                        Close
                      </button>
                    </div>
                    <div className="divide-y max-h-44 overflow-y-auto">
                      {directSuggestions.map((cust) => (
                        <button
                          key={cust.id}
                          type="button"
                          onClick={() => selectDirectCustomer(cust)}
                          className="w-full px-3 py-2 text-left hover:bg-muted/50 flex items-center justify-between transition-colors"
                        >
                          <div>
                            <p className="font-bold text-sm text-foreground flex items-center gap-1.5">
                              <User className="h-3.5 w-3.5 text-primary" /> {cust.name}
                            </p>
                            <p className="text-xs text-muted-foreground pl-5">
                              {cust.phone ? `+91 ${normalizeDigits(cust.phone)}` : 'No phone'}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-black px-2 py-0.5 rounded-full ${
                              Number(cust.balance || 0) > 0
                                ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            }`}
                          >
                            ₹{Number(cust.balance || 0).toFixed(0)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {directMatchedCustomer && (
                  <div className="space-y-1.5">
                    <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs flex items-center justify-between gap-2">
                      <span className="font-semibold text-blue-800 dark:text-blue-200">
                        ✅ Existing customer selected: <strong>{directMatchedCustomer.name}</strong>
                      </span>
                      <span className="font-black text-red-600 dark:text-red-400">
                        Current Balance: ₹{Number(directMatchedCustomer.balance || 0).toFixed(2)}
                      </span>
                    </div>
                    {Number(directMatchedCustomer.creditLimit || 0) > 0 && (() => {
                      const dLimit = Number(directMatchedCustomer.creditLimit || 0);
                      const dBal = Number(directMatchedCustomer.balance || 0);
                      const dLeft = Math.max(0, dLimit - dBal);
                      const dEnded = dLeft <= 0;
                      return (
                        <div className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-between ${
                          dEnded
                            ? 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-700'
                            : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                        }`}>
                          <span className="flex items-center gap-1.5">
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            {dEnded
                              ? `🚫 Credit Limit Ended (₹${dLimit.toFixed(0)} max)`
                              : `Credit Limit: ₹${dLimit.toFixed(0)} • Available: ₹${dLeft.toFixed(0)}`}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* Mobile & Address */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-semibold">Mobile Number (Optional)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                      +91
                    </span>
                    <Input
                      type="tel"
                      maxLength={10}
                      disabled={Boolean(directMatchedCustomer)}
                      value={directPhone}
                      onChange={(e) => {
                        setDirectPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                        setShowDirectSuggestions(true);
                      }}
                      placeholder="10-digit number (optional)"
                      className="pl-10 h-11 font-mono"
                    />
                  </div>
                </div>

                {!directMatchedCustomer && (
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold">Address / Village (Optional)</label>
                    <Input
                      value={directAddress}
                      onChange={(e) => setDirectAddress(e.target.value)}
                      placeholder="Village / Area / Landmark"
                      className="h-11"
                    />
                  </div>
                )}
              </div>

              {!directMatchedCustomer && (
                <div className="space-y-1.5">
                  <label className="text-sm font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-500" /> Udhar Credit Limit (₹ Optional)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={directCreditLimit}
                    onChange={(e) => setDirectCreditLimit(e.target.value)}
                    placeholder="e.g. 5000 (Leave blank for no limit)"
                    className="h-10"
                  />
                </div>
              )}

              {/* Duplicate Phone Helper */}
              {phoneMatchedCustomer && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-xs flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-900 dark:text-amber-200">
                    ⚠️ This number is already saved for <strong>{phoneMatchedCustomer.name}</strong> (₹{Number(phoneMatchedCustomer.balance || 0).toFixed(0)}).
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs font-bold border-amber-400 shrink-0"
                    onClick={() => selectDirectCustomer(phoneMatchedCustomer)}
                  >
                    Use Existing Account
                  </Button>
                </div>
              )}

              {/* Transaction Type */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold">Transaction Type *</label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={directType === 'credit' ? 'default' : 'outline'}
                    className={`font-bold h-11 ${directType === 'credit' ? 'bg-red-600 hover:bg-red-700 text-white' : ''}`}
                    onClick={() => setDirectType('credit')}
                  >
                    <TrendingUp className="mr-1.5 h-4 w-4" /> Gave Udhar (Debit)
                  </Button>
                  <Button
                    type="button"
                    variant={directType === 'payment' ? 'default' : 'outline'}
                    disabled={!directMatchedCustomer}
                    title={!directMatchedCustomer ? 'Select an existing customer to record payment' : ''}
                    className={`font-bold h-11 ${directType === 'payment' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}`}
                    onClick={() => setDirectType('payment')}
                  >
                    <TrendingDown className="mr-1.5 h-4 w-4" /> Received Payment (Credit)
                  </Button>
                </div>
              </div>

              {/* Amount & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-bold">Amount (₹) *</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base font-black text-muted-foreground">
                      ₹
                    </span>
                    <Input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={directAmount}
                      onChange={(e) => setDirectAmount(e.target.value)}
                      placeholder="0.00"
                      className="pl-7 h-12 text-xl font-black"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold">Notes / Details (Optional)</label>
                  <Input
                    value={directNotes}
                    onChange={(e) => setDirectNotes(e.target.value)}
                    placeholder="e.g. 5kg Atta, Oil or Old Balance"
                    className="h-12"
                  />
                </div>
              </div>

              {/* Given Date & Promised Repayment / Due Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-muted/30 border">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-primary" />
                    {directType === 'credit' ? 'Udhar Given Date' : 'Payment Date'}
                  </label>
                  <Input
                    type="date"
                    value={directTxDate}
                    onChange={(e) => setDirectTxDate(e.target.value)}
                    className="h-10 text-xs font-semibold bg-background"
                  />
                </div>

                {directType === 'credit' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold flex items-center gap-1">
                      <CalendarClock className="h-3.5 w-3.5 text-amber-500" /> Promised Return Date
                    </label>
                    <Input
                      type="date"
                      value={directDueDate}
                      onChange={(e) => setDirectDueDate(e.target.value)}
                      className="h-10 text-xs font-semibold bg-background"
                    />
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {[3, 7, 15, 30].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDirectDueDate(addDaysToIso(directTxDate || getTodayIst(), d))}
                          className="px-2 py-0.5 rounded bg-background border hover:border-amber-400 text-[10px] font-bold cursor-pointer"
                        >
                          +{d} days
                        </button>
                      ))}
                      {directDueDate && (
                        <button type="button" onClick={() => setDirectDueDate('')} className="px-1.5 py-0.5 rounded text-[10px] font-bold text-rose-500 hover:bg-rose-50 cursor-pointer">
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {(() => {
                const effLimit = directMatchedCustomer
                  ? Number(directMatchedCustomer.creditLimit || 0)
                  : (directCreditLimit.trim() ? Number(directCreditLimit) : 0);
                const curBal = directMatchedCustomer ? Number(directMatchedCustomer.balance || 0) : 0;
                const amtVal = Number(directAmount) || 0;
                const remAllowed = effLimit > 0 ? Math.max(0, effLimit - curBal) : Infinity;
                const directLimitEnded = Boolean(directMatchedCustomer && effLimit > 0 && remAllowed <= 0);
                const directOverLimit = directType === 'credit' && effLimit > 0 && (curBal + amtVal) > effLimit;

                return (
                  <>
                    {directOverLimit && (
                      <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-400 dark:border-rose-700 text-xs font-bold text-rose-700 dark:text-rose-200 flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        <span>
                          {directLimitEnded
                            ? `🚫 Credit Limit Ended (₹${effLimit.toFixed(0)}). Only Payment entry allowed.`
                            : `🚫 Exceeds Credit Limit (₹${effLimit.toFixed(0)})! Max new Udhar allowed: ₹${remAllowed.toFixed(0)}.`}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-3 border-t">
                      <Button type="button" variant="outline" onClick={() => setShowDirectModal(false)} disabled={directSaving}>
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        disabled={directSaving || directOverLimit || (directType === 'credit' && directLimitEnded)}
                        className="font-bold px-6 disabled:opacity-50"
                      >
                        {directSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                        {directType === 'credit' && directLimitEnded
                          ? 'Limit Ended'
                          : directMatchedCustomer
                          ? 'Save Udhar Entry'
                          : 'Create Customer & Save Udhar'}
                      </Button>
                    </div>
                  </>
                );
              })()}
            </form>
          </div>
        </div>
      )}

      {/* Aadhaar Image Lightbox Modal */}
      {previewAadhaar && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-card text-card-foreground p-0 rounded-2xl border shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-4 border-b bg-muted/40">
              <h3 className="font-bold text-base flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                {previewAadhaar.title}
              </h3>
              <Button variant="ghost" size="icon" onClick={() => setPreviewAadhaar(null)}>
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="p-4 flex justify-center bg-black/5 dark:bg-black/40">
              <img 
                src={previewAadhaar.url} 
                alt="Aadhaar Preview" 
                className="max-h-[70vh] w-auto object-contain rounded-lg border shadow-md"
              />
            </div>
            <div className="p-3 border-t bg-muted/20 flex justify-between items-center text-xs text-muted-foreground">
              <span>Verified customer identity record</span>
              <Button size="sm" variant="outline" onClick={() => setPreviewAadhaar(null)}>
                Close Preview
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Credit Limit Edit Modal */}
      {editingLimitCustomer && (
        <div className="fixed inset-0 z-[260] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card text-card-foreground border shadow-2xl rounded-2xl w-full max-w-sm p-5 space-y-4 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-base flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4 text-amber-500" /> Udhar Credit Limit
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {editingLimitCustomer.name} (Current Balance: ₹{Number(editingLimitCustomer.balance || 0).toFixed(0)})
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setEditingLimitCustomer(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold">Maximum Allowed Udhar (₹)</label>
              <Input
                type="number"
                min="0"
                value={limitDraft}
                onChange={(e) => setLimitDraft(e.target.value)}
                placeholder="e.g. 5000 (blank or 0 removes limit)"
                className="h-11 text-base font-bold"
              />
              <p className="text-[11px] text-muted-foreground">
                POS will alert & block new Udhar bills if customer balance exceeds this amount.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditingLimitCustomer(null)} disabled={limitSaving}>
                Cancel
              </Button>
              <Button
                disabled={limitSaving}
                onClick={async () => {
                  setLimitSaving(true);
                  try {
                    const parsed = limitDraft.trim() === '' || Number(limitDraft) <= 0 ? null : Number(limitDraft);
                    await api.customers.update(editingLimitCustomer.id, { creditLimit: parsed });
                    await fetchCustomers();
                    showToastBanner(
                      parsed
                        ? `Credit limit for ${editingLimitCustomer.name} set to ₹${parsed}.`
                        : `Credit limit removed for ${editingLimitCustomer.name}.`
                    );
                    setEditingLimitCustomer(null);
                  } catch (err: any) {
                    alert(err.message || 'Failed to update credit limit.');
                  } finally {
                    setLimitSaving(false);
                  }
                }}
              >
                {limitSaving ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : null}
                Save Limit
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
