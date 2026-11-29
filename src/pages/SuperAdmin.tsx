import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Store, 
  Users, 
  Package, 
  TrendingUp, 
  Search, 
  Crown, 
  Zap, 
  Star, 
  Calendar, 
  ExternalLink, 
  Trash2, 
  RefreshCw, 
  Lock, 
  Key, 
  Check, 
  Copy, 
  Phone, 
  Mail, 
  MapPin, 
  Sparkles,
  ArrowRight,
  Loader2,
  Plus,
  MessageCircle,
  Edit,
  Eye,
  EyeOff,
  FileSpreadsheet
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';

interface ShopRecord {
  shopId: string;
  shopName: string;
  ownerName: string;
  phone: string;
  email: string;
  address?: string | null;
  gstNumber?: string | null;
  upiId?: string | null;
  plan: string;
  planExpiry: string | null;
  createdAt: string;
  productCount: number;
  userCount: number;
  transactionCount: number;
  totalSalesVolume: number;
  status?: string;
  subscriptionStatus?: string;
  daysRemaining?: number | null;
  hasWhatsApp?: boolean;
  whatsAppProvider?: string;
}

interface SuperAdminStats {
  totalShops: number;
  totalUsers: number;
  totalProducts: number;
  totalTransactions: number;
  totalSalesVolume: number;
  activeSubscriptions?: number;
  activePaidSubscriptions?: number;
  planCounts: {
    free: number;
    plus: number;
    pro: number;
    ultra_pro: number;
  };
  estimatedMonthlyRevenue?: number;
  estimatedAnnualRevenue?: number;
  expiringSoon?: number;
}

export default function SuperAdmin() {
  const { userData, login } = useAuth();
  const navigate = useNavigate();

  // Authentication State
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [authenticating, setAuthenticating] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    const savedKey = sessionStorage.getItem('martgpt_superadmin_key');
    return Boolean(savedKey && savedKey.length >= 4);
  });

  // Data State
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [shops, setShops] = useState<ShopRecord[]>([]);
  const [stats, setStats] = useState<SuperAdminStats | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlanFilter, setSelectedPlanFilter] = useState<'all' | 'ultra_pro' | 'pro' | 'plus' | 'free' | 'whatsapp' | 'expiring'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'sales' | 'products' | 'name'>('newest');

  // Plan Upgrade Modal
  const [selectedShopForPlan, setSelectedShopForPlan] = useState<ShopRecord | null>(null);
  const [newPlan, setNewPlan] = useState<string>('ultra_pro');
  const [planDuration, setPlanDuration] = useState<string>('365'); // days, 'lifetime', or 'custom'
  const [customExpiryDate, setCustomExpiryDate] = useState<string>('');
  const [updatingPlan, setUpdatingPlan] = useState(false);

  // Edit Shop Modal
  const [editingShop, setEditingShop] = useState<ShopRecord | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    ownerName: '',
    phone: '',
    email: '',
    address: '',
    gstNumber: '',
    upiId: ''
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Create Shop Modal
  const [isCreatingShop, setIsCreatingShop] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    ownerName: '',
    phone: '',
    email: '',
    address: '',
    plan: 'ultra_pro',
    durationDays: '365',
    password: ''
  });
  const [savingCreate, setSavingCreate] = useState(false);
  const [createdResult, setCreatedResult] = useState<any | null>(null);

  // Impersonation State
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);

  // Check if current logged-in user is recognized as Super Admin via JWT or default key
  useEffect(() => {
    if (isAuthenticated) return;
    let cancelled = false;
    const activeKey = sessionStorage.getItem('martgpt_superadmin_key') || '5145';
    api.superadmin
      .getStats(activeKey)
      .then((res) => {
        if (!cancelled && res && res.stats) {
          sessionStorage.setItem('martgpt_superadmin_key', activeKey);
          setIsAuthenticated(true);
          setStats(res.stats);
        }
      })
      .catch(() => {
        // Fallback: try empty key if authenticated via JWT token
        if (userData?.email) {
          api.superadmin.getStats('').then((res) => {
            if (!cancelled && res && res.stats) {
              sessionStorage.setItem('martgpt_superadmin_key', '5145');
              setIsAuthenticated(true);
              setStats(res.stats);
            }
          }).catch(() => {});
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, userData?.email]);

  // Handle PIN / Master Password Submit
  const handlePinSubmit = async (e?: React.FormEvent, directPin?: string) => {
    if (e) e.preventDefault();
    const enteredKey = (directPin ?? pinInput).trim();
    if (!enteredKey) {
      setPinError('Please enter the master password.');
      return;
    }

    setAuthenticating(true);
    setPinError('');
    try {
      const res = await api.superadmin.getStats(enteredKey);
      if (res && res.stats) {
        sessionStorage.setItem('martgpt_superadmin_key', enteredKey);
        setIsAuthenticated(true);
        setStats(res.stats);
      } else {
        setPinError('Incorrect password! Default key is 5145.');
      }
    } catch (err: any) {
      setPinError(err?.message || 'Incorrect password! Default key is 5145.');
    } finally {
      setAuthenticating(false);
    }
  };

  // Fetch Shops and Stats
  const fetchData = async () => {
    const activeKey = sessionStorage.getItem('martgpt_superadmin_key') || '5145';
    setRefreshing(true);
    setErrorMsg('');
    try {
      const [statsRes, shopsRes] = await Promise.all([
        api.superadmin.getStats(activeKey).catch(e => {
          console.warn('Superadmin stats fetch warn:', e);
          return null;
        }),
        api.superadmin.getShops(activeKey).catch(e => {
          console.warn('Superadmin shops fetch warn:', e);
          return null;
        })
      ]);

      if (statsRes?.stats) {
        setStats(statsRes.stats);
      }
      if (shopsRes?.shops && Array.isArray(shopsRes.shops)) {
        setShops(shopsRes.shops);
      } else if (Array.isArray(shopsRes)) {
        setShops(shopsRes);
      } else {
        setErrorMsg('Could not load stores. Please check master password or network connection.');
      }
    } catch (err: any) {
      console.error('Superadmin data load error:', err);
      setErrorMsg(err.message || 'Failed to load shops. Please check network connection.');
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchData();
    }
  }, [isAuthenticated]);

  // Copy Shop ID helper
  const handleCopy = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // 1-Click Login / Impersonate as Shopkeeper
  const handleImpersonate = async (shop: ShopRecord) => {
    if (!confirm(`🚀 Log into "${shop.shopName || shop.shopId}" as Store Admin?\n\nYou will be able to view and manage their POS billing, products, and ledger directly.`)) {
      return;
    }

    setImpersonatingId(shop.shopId);
    try {
      const masterKey = sessionStorage.getItem('martgpt_superadmin_key') || '5145';
      const res = await api.superadmin.impersonate(shop.shopId, masterKey);
      if (res?.success && res.token && res.user) {
        login(res.token, res.user, res.shop);
        alert(`Logged into ${shop.shopName || shop.shopId} successfully! Redirecting to POS... 🚀`);
        navigate('/pos');
      } else {
        alert('Impersonation failed: ' + (res?.error || 'Unknown error'));
      }
    } catch (err: any) {
      alert('Error entering store: ' + (err.message || 'Network error'));
    } finally {
      setImpersonatingId(null);
    }
  };

  // Save Plan Upgrade
  const handleSavePlan = async () => {
    if (!selectedShopForPlan) return;
    setUpdatingPlan(true);
    try {
      const masterKey = sessionStorage.getItem('martgpt_superadmin_key') || '5145';
      let durationDays: number | null = null;
      let customExpiry: string | null = null;

      if (planDuration === 'lifetime') {
        durationDays = 3650; // 10 years
      } else if (planDuration === 'custom') {
        customExpiry = customExpiryDate ? new Date(customExpiryDate).toISOString() : null;
      } else {
        durationDays = parseInt(planDuration, 10) || 30;
      }

      const res = await api.superadmin.updatePlan(
        selectedShopForPlan.shopId,
        {
          plan: newPlan,
          durationDays,
          customExpiry
        },
        masterKey
      );

      if (res?.success) {
        alert(`✅ Plan for "${selectedShopForPlan.shopName || selectedShopForPlan.shopId}" updated to ${newPlan.toUpperCase()} successfully!`);
        setSelectedShopForPlan(null);
        fetchData();
      } else {
        alert('Plan update failed: ' + (res?.error || 'Unknown error'));
      }
    } catch (err: any) {
      alert('Error updating plan: ' + (err.message || 'Server error'));
    } finally {
      setUpdatingPlan(false);
    }
  };

  // Save Edit Shop Info
  const handleSaveEdit = async () => {
    if (!editingShop) return;
    setSavingEdit(true);
    try {
      const masterKey = sessionStorage.getItem('martgpt_superadmin_key') || '5145';
      const res = await api.superadmin.updateShopDetails(editingShop.shopId, editForm, masterKey);
      if (res?.success) {
        alert('Store details updated successfully!');
        setEditingShop(null);
        fetchData();
      } else {
        alert('Update failed: ' + (res?.error || 'Unknown error'));
      }
    } catch (err: any) {
      alert('Error updating shop: ' + (err.message || 'Server error'));
    } finally {
      setSavingEdit(false);
    }
  };

  // Create New Shop
  const handleCreateShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name.trim()) {
      alert('Please enter a store name.');
      return;
    }

    setSavingCreate(true);
    try {
      const masterKey = sessionStorage.getItem('martgpt_superadmin_key') || '5145';
      const res = await api.superadmin.createShop(
        {
          ...createForm,
          durationDays: parseInt(createForm.durationDays, 10) || 365
        },
        masterKey
      );

      if (res?.success) {
        setCreatedResult(res);
        fetchData();
      } else {
        alert('Failed to create shop: ' + (res?.error || 'Unknown error'));
      }
    } catch (err: any) {
      alert('Error creating shop: ' + (err.message || 'Server error'));
    } finally {
      setSavingCreate(false);
    }
  };

  // Delete Shop
  const handleDeleteShop = async (shop: ShopRecord) => {
    const confirmation = prompt(`⚠️ CAUTION: Deleting this store will delete all associated products, bills, and customers!\n\nTo confirm, type the store name: "${shop.shopName || shop.shopId}"`);
    if (confirmation !== (shop.shopName || shop.shopId)) {
      if (confirmation !== null) alert('Store name did not match. Deletion cancelled.');
      return;
    }

    try {
      const masterKey = sessionStorage.getItem('martgpt_superadmin_key') || '5145';
      const res = await api.superadmin.deleteShop(shop.shopId, masterKey);
      if (res?.success) {
        alert(`Shop ${shop.shopName} (${shop.shopId}) has been deleted.`);
        fetchData();
      } else {
        alert('Delete failed: ' + (res?.error || 'Unknown error'));
      }
    } catch (err: any) {
      alert('Error deleting shop: ' + (err.message || 'Server error'));
    }
  };

  // Export Shops to CSV
  const handleExportCSV = () => {
    if (!shops.length) return;
    const headers = ['Shop ID', 'Shop Name', 'Owner Name', 'Phone', 'Email', 'Plan', 'Status', 'Days Left', 'Products', 'Transactions', 'Sales Volume (INR)', 'WhatsApp Enabled', 'Joined Date', 'Address'];
    const rows = filteredShops.map(s => [
      `"${s.shopId}"`,
      `"${(s.shopName || '').replace(/"/g, '""')}"`,
      `"${(s.ownerName || '').replace(/"/g, '""')}"`,
      `"${s.phone || ''}"`,
      `"${s.email || ''}"`,
      `"${s.plan || 'free'}"`,
      `"${s.subscriptionStatus || 'free'}"`,
      s.daysRemaining ?? '',
      s.productCount || 0,
      s.transactionCount || 0,
      s.totalSalesVolume || 0,
      s.hasWhatsApp ? 'Yes' : 'No',
      `"${s.createdAt ? new Date(s.createdAt).toLocaleDateString('en-IN') : ''}"`,
      `"${(s.address || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `martgpt_stores_export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered & Sorted Shops
  const filteredShops = useMemo(() => {
    let result = [...shops];

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(s => 
        (s.shopName && String(s.shopName).toLowerCase().includes(q)) ||
        (s.ownerName && String(s.ownerName).toLowerCase().includes(q)) ||
        (s.phone && String(s.phone).includes(q)) ||
        (s.email && String(s.email).toLowerCase().includes(q)) ||
        (s.shopId && String(s.shopId).toLowerCase().includes(q)) ||
        (s.address && String(s.address).toLowerCase().includes(q))
      );
    }

    // Plan Filter
    if (selectedPlanFilter !== 'all') {
      if (selectedPlanFilter === 'expiring') {
        result = result.filter(s => s.daysRemaining !== null && s.daysRemaining !== undefined && s.daysRemaining <= 7 && s.daysRemaining >= 0);
      } else if (selectedPlanFilter === 'whatsapp') {
        result = result.filter(s => s.hasWhatsApp);
      } else {
        result = result.filter(s => (s.plan || 'free').toLowerCase() === selectedPlanFilter);
      }
    }

    // Sorting
    result.sort((a, b) => {
      if (sortBy === 'sales') {
        return (b.totalSalesVolume || 0) - (a.totalSalesVolume || 0);
      }
      if (sortBy === 'products') {
        return (b.productCount || 0) - (a.productCount || 0);
      }
      if (sortBy === 'name') {
        return (a.shopName || '').localeCompare(b.shopName || '');
      }
      if (sortBy === 'oldest') {
        return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      }
      // default: newest
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    return result;
  }, [shops, searchQuery, selectedPlanFilter, sortBy]);

  // Plan Badge Helper
  const renderPlanBadge = (plan: string, daysRemaining?: number | null) => {
    const p = (plan || 'free').toLowerCase();
    let badgeClass = 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300';
    let icon = <Store className="h-3.5 w-3.5 mr-1" />;
    let label = 'Free Tier';

    if (p === 'ultra_pro') {
      badgeClass = 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/40 font-bold';
      icon = <Crown className="h-3.5 w-3.5 mr-1 text-purple-500" />;
      label = 'Ultra Pro 👑';
    } else if (p === 'pro') {
      badgeClass = 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/40 font-bold';
      icon = <Zap className="h-3.5 w-3.5 mr-1 text-blue-500" />;
      label = 'Pro ⚡';
    } else if (p === 'plus') {
      badgeClass = 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-bold';
      icon = <Star className="h-3.5 w-3.5 mr-1 text-emerald-500" />;
      label = 'Plus 🌟';
    }

    return (
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs border ${badgeClass}`}>
          {icon}
          {label}
        </span>
        {daysRemaining !== null && daysRemaining !== undefined && daysRemaining >= 0 && daysRemaining <= 3650 ? (
          <span className={`text-[11px] px-2 py-0.5 rounded-md border font-medium ${
            daysRemaining <= 7 
              ? 'bg-rose-500/10 text-rose-600 border-rose-300 animate-pulse' 
              : 'bg-muted text-muted-foreground border-border'
          }`}>
            ⏳ {daysRemaining} days left
          </span>
        ) : daysRemaining !== null && daysRemaining !== undefined && daysRemaining < 0 ? (
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 border border-rose-300 font-bold">
            ⚠️ Expired
          </span>
        ) : p !== 'free' ? (
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-600 border border-purple-200 font-semibold">
            ♾️ Lifetime
          </span>
        ) : null}
      </div>
    );
  };

  // Lock Screen if not authorized
  if (!isAuthenticated) {
    return (
      <div className="min-h-[85vh] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-card border border-border shadow-2xl rounded-3xl p-6 sm:p-8 text-center space-y-6">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shadow-inner">
            <Lock className="w-8 h-8" />
          </div>

          <div>
            <h1 className="text-2xl font-black text-foreground tracking-tight">Super Admin Portal</h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Restricted Area: Enter Master PIN to manage store network, subscriptions, and shop databases.
            </p>
          </div>

          <form onSubmit={handlePinSubmit} className="space-y-4">
            <div className="relative">
              <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
              <Input
                type={showPin ? 'text' : 'password'}
                maxLength={24}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter Master Password"
                className="pl-11 pr-11 h-12 text-center text-lg tracking-widest font-mono font-bold"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowPin(!showPin)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {pinError && (
              <p className="text-xs text-rose-500 font-semibold bg-rose-500/10 py-2 px-3 rounded-lg border border-rose-500/20">
                {pinError}
              </p>
            )}

            <Button 
              type="submit" 
              disabled={authenticating} 
              className="w-full h-12 font-bold text-base bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/25 cursor-pointer"
            >
              {authenticating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Unlock Super Admin <ArrowRight className="ml-2 h-4 w-4" />
            </Button>

            {/* Quick 1-Click Key Button for Admin Owner */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => handlePinSubmit(undefined, '5145')}
                className="text-xs text-amber-600 dark:text-amber-400 hover:underline font-semibold flex items-center justify-center gap-1 mx-auto"
              >
                <Key className="h-3 w-3" /> Quick Unlock with Master Key (5145)
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground p-3 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 pb-20">
      {/* Top Header Banner */}
      <div className="bg-gradient-to-r from-amber-500/15 via-purple-500/10 to-primary/10 border border-amber-500/30 rounded-3xl p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-lg shadow-amber-500/30 font-black text-xl">
              👑
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">Super Admin Central</h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40">
                  Network Commander
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 font-semibold border border-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                  MongoDB Live
                </span>
              </div>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Full network visibility: Monitor all {shops.length} stores, manage licenses, and 1-click access any store.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-stretch sm:self-auto">
            <Button
              variant="default"
              size="sm"
              onClick={() => setIsCreatingShop(true)}
              className="bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-sm cursor-pointer"
            >
              <Plus className="h-4 w-4 mr-1" /> Add New Shop
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={() => navigate('/pos')}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
            >
              🏪 Go to POS
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/')}
              className="border-border text-xs font-semibold"
            >
              📊 Dashboard
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchData}
              disabled={refreshing}
              className="border-border text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                sessionStorage.removeItem('martgpt_superadmin_key');
                setIsAuthenticated(false);
              }}
              className="text-muted-foreground hover:text-foreground text-xs"
            >
              <Lock className="h-3.5 w-3.5 mr-1" /> Lock
            </Button>
          </div>
        </div>
      </div>

      {/* Error Alert Banner if fetch failed */}
      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 p-4 rounded-2xl flex items-center justify-between text-xs font-semibold">
          <span>⚠️ {errorMsg}</span>
          <Button size="sm" variant="outline" onClick={fetchData} className="h-7 text-xs border-rose-400">
            Retry Now
          </Button>
        </div>
      )}

      {/* High-level Network Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Registered Shops */}
        <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-semibold">Total Registered Shops</p>
            <h3 className="text-2xl sm:text-3xl font-black text-foreground mt-1">
              {stats?.totalShops ?? shops.length}
            </h3>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 mt-0.5">
              ● {shops.length} Cloud Synchronized
            </span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
            <Store className="h-6 w-6" />
          </div>
        </div>

        {/* Active Paid Subscriptions */}
        <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-semibold">Active Paid Subscriptions</p>
            <h3 className="text-2xl sm:text-3xl font-black text-purple-600 dark:text-purple-400 mt-1">
              {stats?.activePaidSubscriptions ?? stats?.activeSubscriptions ?? shops.filter(s => ['pro', 'ultra_pro', 'plus'].includes((s.plan || '').toLowerCase())).length}
            </h3>
            <span className="text-[11px] text-muted-foreground mt-0.5 block">
              Ultra Pro, Pro & Plus Stores
            </span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-purple-500/10 text-purple-500 flex items-center justify-center shrink-0">
            <Crown className="h-6 w-6" />
          </div>
        </div>

        {/* Total Products Listed */}
        <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-semibold">Total Catalog Products</p>
            <h3 className="text-2xl sm:text-3xl font-black text-foreground mt-1">
              {stats?.totalProducts ?? shops.reduce((acc, s) => acc + (s.productCount || 0), 0)}
            </h3>
            <span className="text-[11px] text-muted-foreground mt-0.5 block">
              Across all kirana stores
            </span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
            <Package className="h-6 w-6" />
          </div>
        </div>

        {/* Network Sales Volume */}
        <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-semibold">Network Sales Volume</p>
            <h3 className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              ₹{(stats?.totalSalesVolume ?? shops.reduce((acc, s) => acc + (s.totalSalesVolume || 0), 0)).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
            </h3>
            <span className="text-[11px] text-muted-foreground mt-0.5 block">
              {stats?.totalTransactions ?? shops.reduce((acc, s) => acc + (s.transactionCount || 0), 0)} Invoices Generated
            </span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
            <TrendingUp className="h-6 w-6" />
          </div>
        </div>
      </div>

      {/* Plan Distribution Mini Bar */}
      <div className="bg-card border border-border rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4 text-xs">
        <span className="font-bold text-foreground flex items-center gap-1.5 shrink-0">
          <Sparkles className="h-4 w-4 text-amber-500" /> Plan Distribution:
        </span>
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <span className="px-3 py-1 rounded-xl bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-300 font-bold flex items-center gap-1">
            👑 Ultra Pro: {shops.filter(s => (s.plan || '').toLowerCase() === 'ultra_pro').length}
          </span>
          <span className="px-3 py-1 rounded-xl bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-300 font-bold flex items-center gap-1">
            ⚡ Pro: {shops.filter(s => (s.plan || '').toLowerCase() === 'pro').length}
          </span>
          <span className="px-3 py-1 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-300 font-bold flex items-center gap-1">
            🌟 Plus: {shops.filter(s => (s.plan || '').toLowerCase() === 'plus').length}
          </span>
          <span className="px-3 py-1 rounded-xl bg-slate-500/10 text-slate-700 dark:text-slate-300 border border-slate-300 font-medium flex items-center gap-1">
            ⚪ Free: {shops.filter(s => !(s.plan) || s.plan.toLowerCase() === 'free').length}
          </span>
          <span className="px-3 py-1 rounded-xl bg-green-500/10 text-green-700 dark:text-green-300 border border-green-300 font-medium flex items-center gap-1">
            💬 WhatsApp Active: {shops.filter(s => s.hasWhatsApp).length}
          </span>
        </div>
      </div>

      {/* Controls: Search, Plan Filters, Sorting, Export */}
      <div className="bg-card border border-border rounded-2xl p-4 shadow-sm space-y-3.5">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search store name, owner name, mobile, email, shop ID, or address..."
              className="pl-10 h-11 text-xs sm:text-sm rounded-xl"
            />
          </div>

          {/* Sort Dropdown */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-muted-foreground font-semibold hidden sm:inline">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="h-11 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground focus:outline-none cursor-pointer"
            >
              <option value="newest">📅 Newest Stores First</option>
              <option value="oldest">📅 Oldest Stores First</option>
              <option value="sales">💰 Highest Sales Volume</option>
              <option value="products">📦 Most Products</option>
              <option value="name">🔤 Store Name (A-Z)</option>
            </select>

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              className="h-11 border-border text-xs font-semibold px-3 cursor-pointer shrink-0"
              title="Export filtered stores to CSV"
            >
              <FileSpreadsheet className="h-4 w-4 mr-1 text-emerald-600" /> Export CSV
            </Button>
          </div>
        </div>

        {/* Plan Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          {[
            { id: 'all', label: `All Stores (${shops.length})` },
            { id: 'ultra_pro', label: `👑 Ultra Pro (${shops.filter(s => (s.plan || '').toLowerCase() === 'ultra_pro').length})` },
            { id: 'pro', label: `⚡ Pro (${shops.filter(s => (s.plan || '').toLowerCase() === 'pro').length})` },
            { id: 'plus', label: `🌟 Plus (${shops.filter(s => (s.plan || '').toLowerCase() === 'plus').length})` },
            { id: 'free', label: `⚪ Free (${shops.filter(s => !s.plan || s.plan.toLowerCase() === 'free').length})` },
            { id: 'whatsapp', label: `💬 WhatsApp (${shops.filter(s => s.hasWhatsApp).length})` },
            { id: 'expiring', label: '⏳ Expiring Soon (≤7d)' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedPlanFilter(tab.id as any)}
              className={`px-3.5 py-2 rounded-xl font-bold transition-all whitespace-nowrap cursor-pointer text-xs ${
                selectedPlanFilter === tab.id
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Stores List / Cards */}
      {loading ? (
        <div className="py-20 text-center">
          <RefreshCw className="h-10 w-10 animate-spin mx-auto text-primary" />
          <p className="text-sm text-muted-foreground mt-3 font-semibold">Loading store network database...</p>
        </div>
      ) : filteredShops.length === 0 ? (
        <div className="bg-card border border-border rounded-3xl p-12 text-center space-y-4">
          <Store className="h-14 w-14 mx-auto text-muted-foreground opacity-40" />
          <h3 className="text-xl font-bold text-foreground">No shops found</h3>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
            {searchQuery 
              ? `No store matches "${searchQuery}". Check the shop ID or owner name.` 
              : 'No shops registered under this plan filter.'}
          </p>
          {searchQuery && (
            <Button size="sm" variant="outline" onClick={() => setSearchQuery('')} className="rounded-xl">
              Clear Search Query
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground px-1 font-semibold">
            <span>Showing {filteredShops.length} of {shops.length} total stores registered in database</span>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            {filteredShops.map((shop) => (
              <div
                key={shop.shopId}
                className="bg-card border border-border hover:border-primary/50 rounded-3xl p-4 sm:p-5 shadow-xs transition-all hover:shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
              >
                {/* Store Info */}
                <div className="space-y-2.5 flex-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary font-bold flex items-center justify-center shrink-0 text-sm">
                      🏪
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-foreground truncate">
                      {shop.shopName || 'Unnamed Kirana Store'}
                    </h3>
                    {renderPlanBadge(shop.plan, shop.daysRemaining)}
                    {shop.hasWhatsApp && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-green-500/10 text-green-700 dark:text-green-300 border border-green-300 font-semibold">
                        <MessageCircle className="h-3 w-3" /> WhatsApp Auto-Billing
                      </span>
                    )}
                  </div>

                  {/* ID & Owner Details */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                    <button
                      onClick={() => handleCopy(shop.shopId)}
                      title="Click to copy Shop ID"
                      className="inline-flex items-center gap-1 font-mono font-bold text-primary hover:underline cursor-pointer bg-primary/10 px-2.5 py-0.5 rounded-lg"
                    >
                      <span>ID: {shop.shopId}</span>
                      {copiedId === shop.shopId ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    </button>

                    {shop.ownerName && (
                      <span className="flex items-center gap-1 text-foreground font-semibold">
                        👤 {shop.ownerName}
                      </span>
                    )}

                    {shop.phone && (
                      <div className="flex items-center gap-1.5">
                        <a
                          href={`tel:${shop.phone}`}
                          className="flex items-center gap-1 hover:text-primary transition-colors font-medium"
                        >
                          <Phone className="h-3 w-3" />
                          <span>{shop.phone}</span>
                        </a>
                        <a
                          href={`https://wa.me/91${shop.phone.replace(/\D/g, '').slice(-10)}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Chat with shopkeeper on WhatsApp"
                          className="text-green-600 hover:text-green-700 p-0.5"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    )}

                    {shop.email && (
                      <a
                        href={`mailto:${shop.email}`}
                        className="flex items-center gap-1 hover:text-primary transition-colors font-medium"
                      >
                        <Mail className="h-3 w-3" />
                        <span className="truncate max-w-[200px]">{shop.email}</span>
                      </a>
                    )}

                    {shop.address && (
                      <span className="flex items-center gap-1 truncate max-w-[220px]" title={shop.address}>
                        <MapPin className="h-3 w-3" />
                        <span className="truncate">{shop.address}</span>
                      </span>
                    )}

                    {shop.createdAt && (
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        <span>Joined: {new Date(shop.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      </span>
                    )}
                  </div>

                  {/* Key Metrics Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span className="px-3 py-1 rounded-lg bg-muted text-foreground text-xs font-bold flex items-center gap-1.5 border border-border">
                      <Package className="h-3.5 w-3.5 text-blue-500" />
                      <span>{shop.productCount || 0} Products</span>
                    </span>

                    <span className="px-3 py-1 rounded-lg bg-muted text-foreground text-xs font-bold flex items-center gap-1.5 border border-border">
                      <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                      <span>{shop.transactionCount || 0} Bills (₹{(shop.totalSalesVolume || 0).toLocaleString('en-IN')})</span>
                    </span>

                    <span className="px-3 py-1 rounded-lg bg-muted text-foreground text-xs font-bold flex items-center gap-1.5 border border-border">
                      <Users className="h-3.5 w-3.5 text-cyan-500" />
                      <span>{shop.userCount || 1} Staff</span>
                    </span>

                    {shop.gstNumber && (
                      <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-mono">
                        GST: {shop.gstNumber}
                      </span>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-2 w-full md:w-auto shrink-0 pt-2.5 md:pt-0 border-t md:border-t-0 border-border">
                  {/* 1-Click Login to Store */}
                  <Button
                    size="sm"
                    onClick={() => handleImpersonate(shop)}
                    disabled={impersonatingId === shop.shopId}
                    className="flex-1 md:flex-none bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-10 px-3.5 rounded-xl shadow-xs cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                    {impersonatingId === shop.shopId ? 'Entering...' : 'Login to Store'}
                  </Button>

                  {/* Change / Upgrade Plan */}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedShopForPlan(shop);
                      setNewPlan(shop.plan || 'ultra_pro');
                      setPlanDuration('365');
                    }}
                    className="flex-1 md:flex-none border-primary/40 text-primary hover:bg-primary/10 font-bold text-xs h-10 px-3.5 rounded-xl cursor-pointer"
                  >
                    <Zap className="h-3.5 w-3.5 mr-1 text-amber-500" />
                    Change Plan
                  </Button>

                  {/* Edit Shop Details */}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingShop(shop);
                      setEditForm({
                        name: shop.shopName || '',
                        ownerName: shop.ownerName || '',
                        phone: shop.phone || '',
                        email: shop.email || '',
                        address: shop.address || '',
                        gstNumber: shop.gstNumber || '',
                        upiId: shop.upiId || ''
                      });
                    }}
                    title="Edit Store Profile"
                    className="h-10 w-10 p-0 text-muted-foreground hover:text-foreground rounded-xl cursor-pointer"
                  >
                    <Edit className="h-4 w-4" />
                  </Button>

                  {/* Delete Shop */}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDeleteShop(shop)}
                    title="Delete Shop"
                    className="h-10 w-10 p-0 text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 rounded-xl cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Plan Upgrade / Duration Modal */}
      {selectedShopForPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-card border border-border rounded-3xl w-full max-w-lg shadow-2xl p-6 space-y-5 animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                  <Crown className="h-5 w-5 text-amber-500" /> Upgrade / Change Store Plan
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Store: <span className="font-bold text-foreground">{selectedShopForPlan.shopName || selectedShopForPlan.shopId}</span>
                </p>
              </div>
              <button
                onClick={() => setSelectedShopForPlan(null)}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Select Plan */}
              <div>
                <label className="font-bold text-foreground block mb-2">Select Subscription Plan:</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'ultra_pro', title: 'Ultra Pro 👑', desc: 'All AI features, WhatsApp, multi-counter, priority', border: 'border-purple-500' },
                    { id: 'pro', title: 'Pro ⚡', desc: 'Unlimited products, thermal billing, analytics', border: 'border-blue-500' },
                    { id: 'plus', title: 'Plus 🌟', desc: 'Basic cloud sync, up to 500 products', border: 'border-emerald-500' },
                    { id: 'free', title: 'Free ⚪', desc: 'Single register, basic inventory', border: 'border-slate-400' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setNewPlan(p.id)}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        newPlan === p.id 
                          ? `${p.border} bg-primary/10 shadow-xs ring-1 ring-primary` 
                          : 'border-border bg-muted/40 hover:bg-muted'
                      }`}
                    >
                      <div className="font-bold text-foreground text-sm">{p.title}</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5 leading-tight">{p.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Select Duration */}
              {newPlan !== 'free' && (
                <div>
                  <label className="font-bold text-foreground block mb-2">Select Plan Duration / Validity:</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: '30', label: '+30 Days (1 Mo)' },
                      { id: '90', label: '+90 Days (3 Mo)' },
                      { id: '180', label: '+180 Days (6 Mo)' },
                      { id: '365', label: '+365 Days (1 Yr)' },
                      { id: 'lifetime', label: '♾️ Lifetime' },
                      { id: 'custom', label: '📅 Custom Date' },
                    ].map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setPlanDuration(d.id)}
                        className={`py-2 px-2 rounded-xl border text-center font-bold cursor-pointer ${
                          planDuration === d.id
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>

                  {planDuration === 'custom' && (
                    <div className="mt-3">
                      <label className="font-medium text-muted-foreground block mb-1">Set Expiry Date:</label>
                      <Input
                        type="date"
                        value={customExpiryDate}
                        onChange={(e) => setCustomExpiryDate(e.target.value)}
                        className="h-10 text-xs rounded-xl"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-3.5 text-amber-700 dark:text-amber-300">
                <p className="font-bold flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 shrink-0" /> Immediate Activation:
                </p>
                <p className="text-[11px] mt-0.5 opacity-90 leading-relaxed">
                  Changing the plan instantly unlocks premium features for this shop and sends an in-app notification to the shopkeeper.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedShopForPlan(null)}
                disabled={updatingPlan}
                className="rounded-xl"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleSavePlan}
                disabled={updatingPlan}
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl"
              >
                {updatingPlan ? 'Saving Plan...' : 'Activate Plan Now 🚀'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Shop Details Modal */}
      {editingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-card border border-border rounded-3xl w-full max-w-lg shadow-2xl p-6 space-y-4 animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                  <Edit className="h-5 w-5 text-primary" /> Edit Store Profile
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Shop ID: <span className="font-mono font-bold">{editingShop.shopId}</span></p>
              </div>
              <button onClick={() => setEditingShop(null)} className="text-muted-foreground hover:text-foreground p-1">
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-foreground block mb-1">Store Name *</label>
                <Input
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  placeholder="e.g. Ramesh Kirana Store"
                  className="rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-foreground block mb-1">Owner Name</label>
                  <Input
                    value={editForm.ownerName}
                    onChange={(e) => setEditForm({ ...editForm, ownerName: e.target.value })}
                    placeholder="Owner Full Name"
                    className="rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-foreground block mb-1">Mobile Number</label>
                  <Input
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    placeholder="10-digit Mobile"
                    className="rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-foreground block mb-1">Email Address</label>
                <Input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  placeholder="store@example.com"
                  className="rounded-xl"
                />
              </div>

              <div>
                <label className="font-bold text-foreground block mb-1">Address / Location</label>
                <Input
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  placeholder="Shop Address, City, Pin"
                  className="rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-foreground block mb-1">GST Number</label>
                  <Input
                    value={editForm.gstNumber}
                    onChange={(e) => setEditForm({ ...editForm, gstNumber: e.target.value })}
                    placeholder="27ABCDE1234F1Z5"
                    className="rounded-xl font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="font-bold text-foreground block mb-1">UPI ID</label>
                  <Input
                    value={editForm.upiId}
                    onChange={(e) => setEditForm({ ...editForm, upiId: e.target.value })}
                    placeholder="user@upi"
                    className="rounded-xl font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button variant="outline" size="sm" onClick={() => setEditingShop(null)} disabled={savingEdit} className="rounded-xl">
                Cancel
              </Button>
              <Button size="sm" onClick={handleSaveEdit} disabled={savingEdit} className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl">
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Create New Shop Modal */}
      {isCreatingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-card border border-border rounded-3xl w-full max-w-lg shadow-2xl p-6 space-y-4 animate-in fade-in-50 zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                  <Plus className="h-5 w-5 text-amber-500" /> Register New Store
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Quickly provision a new store and admin account</p>
              </div>
              <button 
                onClick={() => { setIsCreatingShop(false); setCreatedResult(null); }} 
                className="text-muted-foreground hover:text-foreground p-1"
              >
                ✕
              </button>
            </div>

            {createdResult ? (
              <div className="space-y-4 text-xs py-2">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <Check className="h-5 w-5 text-emerald-600" /> Store Created Successfully!
                  </div>
                  <p>Store Name: <strong>{createdResult.shop?.name}</strong></p>
                  <p>Shop ID: <strong className="font-mono bg-emerald-500/20 px-2 py-0.5 rounded">{createdResult.shop?.shopId}</strong></p>
                  <div className="mt-3 p-3 bg-card/60 rounded-xl border border-emerald-500/20 space-y-1">
                    <p className="font-bold text-foreground">Login Credentials for Shopkeeper:</p>
                    <p>Email: <span className="font-mono text-foreground">{createdResult.defaultCredentials?.email}</span></p>
                    <p>Password: <span className="font-mono text-foreground font-bold">{createdResult.defaultCredentials?.password}</span></p>
                  </div>
                </div>

                <Button
                  onClick={() => { setIsCreatingShop(false); setCreatedResult(null); }}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl"
                >
                  Done
                </Button>
              </div>
            ) : (
              <form onSubmit={handleCreateShop} className="space-y-3 text-xs">
                <div>
                  <label className="font-bold text-foreground block mb-1">Store Name *</label>
                  <Input
                    required
                    value={createForm.name}
                    onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                    placeholder="e.g. Balaji Supermarket"
                    className="rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-foreground block mb-1">Owner Name</label>
                    <Input
                      value={createForm.ownerName}
                      onChange={(e) => setCreateForm({ ...createForm, ownerName: e.target.value })}
                      placeholder="e.g. Ramesh Patil"
                      className="rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-foreground block mb-1">Mobile Number</label>
                    <Input
                      value={createForm.phone}
                      onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                      placeholder="10-digit mobile"
                      className="rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-foreground block mb-1">Email Address</label>
                    <Input
                      type="email"
                      value={createForm.email}
                      onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      placeholder="owner@example.com"
                      className="rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-foreground block mb-1">Admin Password</label>
                    <Input
                      type="text"
                      value={createForm.password}
                      onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                      placeholder="Default: 123456"
                      className="rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-foreground block mb-1">Address / Location</label>
                  <Input
                    value={createForm.address}
                    onChange={(e) => setCreateForm({ ...createForm, address: e.target.value })}
                    placeholder="Shop Address, City"
                    className="rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-foreground block mb-1">Plan</label>
                    <select
                      value={createForm.plan}
                      onChange={(e) => setCreateForm({ ...createForm, plan: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
                    >
                      <option value="ultra_pro">👑 Ultra Pro</option>
                      <option value="pro">⚡ Pro</option>
                      <option value="plus">🌟 Plus</option>
                      <option value="free">⚪ Free</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-foreground block mb-1">Validity</label>
                    <select
                      value={createForm.durationDays}
                      onChange={(e) => setCreateForm({ ...createForm, durationDays: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
                    >
                      <option value="365">1 Year (365 Days)</option>
                      <option value="180">6 Months (180 Days)</option>
                      <option value="90">3 Months (90 Days)</option>
                      <option value="30">1 Month (30 Days)</option>
                      <option value="3650">Lifetime (10 Years)</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                  <Button type="button" variant="outline" size="sm" onClick={() => setIsCreatingShop(false)} className="rounded-xl">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={savingCreate} className="bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl">
                    {savingCreate ? 'Creating...' : 'Register Store Now 🚀'}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
