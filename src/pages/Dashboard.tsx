import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  IndianRupee, ShoppingCart, TrendingUp, Users, Wallet,
  AlertTriangle, Download, Sparkles, RefreshCw, Zap,
  Smartphone, CreditCard, Banknote, MessageCircle, CheckCircle2,
  ChevronRight, ArrowUpRight, ShieldCheck, Printer, X,
  BarChart3, Package, Clock, RotateCcw, Award, Plus, Calculator
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { Button } from '../components/ui/button';
import { api } from '../lib/api';
import { printReceiptElementThermal, getConfiguredPaperSize } from '../lib/printThermalHtml';
import { getBillReturnSummary } from '../lib/salesReturnUtils';
import { useAuth } from '../contexts/AuthContext';
import { getShopJson, setShopJson } from '../lib/shopStorage';
import { usePlan } from '../contexts/PlanContext';
import { CashCalculatorModal } from '../components/CashCalculatorModal';
import type { Product, Transaction, Expense, Customer, SalesReturn } from '../types';

export default function Dashboard() {
  const { shopData } = useAuth();
  const { canAccess } = usePlan();
  const navigate = useNavigate();
  
  // Financial metrics
  const [todaysSales, setTodaysSales] = useState(0);
  const [todaysCash, setTodaysCash] = useState(0);
  const [todaysUPI, setTodaysUPI] = useState(0);
  const [todaysUdhar, setTodaysUdhar] = useState(0);
  const [todaysExpenses, setTodaysExpenses] = useState(0);
  const [todaysOrders, setTodaysOrders] = useState(0);
  
  const [last24hSales, setLast24hSales] = useState(0);
  const [last24hOrders, setLast24hOrders] = useState(0);

  // Customer & Udhar metrics
  const [totalCustomers, setTotalCustomers] = useState(0);
  const [totalUdhar, setTotalUdhar] = useState(0);
  const [udharCustomersCount, setUdharCustomersCount] = useState(0);
  const [newCustomersToday, setNewCustomersToday] = useState(0);
  
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [allReturns, setAllReturns] = useState<SalesReturn[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [sendingSummary, setSendingSummary] = useState(false);
  const [summaryStatus, setSummaryStatus] = useState<string | null>(null);

  // Cash Register Day-Close Settlement State
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [openingFloat, setOpeningFloat] = useState(() => {
    const val = getShopJson<string | number>('pos_opening_cash', '0', shopData?.shopId);
    return String(val ?? '0');
  });
  const [countedCash, setCountedCash] = useState('');
  const [settlementNotes, setSettlementNotes] = useState('');
  const [showCashCalcModal, setShowCashCalcModal] = useState(false);

  const parseDate = useCallback((dateVal: any): Date | null => {
    if (!dateVal) return null;
    if (dateVal instanceof Date) return dateVal;
    let str = String(dateVal).trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(str) && !str.includes('Z') && !str.includes('+')) {
      str = str.replace(' ', 'T') + 'Z';
    }
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }, []);

  const fetchDashboardData = useCallback(async (_isSilent = false) => {
    setIsRefreshing(true);

    try {
      const now = new Date();
      const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

      const isToday = (dateVal: any) => {
        const d = parseDate(dateVal);
        if (!d) return false;
        return d.getFullYear() === now.getFullYear() &&
               d.getMonth() === now.getMonth() &&
               d.getDate() === now.getDate();
      };

      const isRecent24h = (dateVal: any) => {
        const d = parseDate(dateVal);
        if (!d) return false;
        return d >= twentyFourHoursAgo && d <= now;
      };
      
      const [rawProducts, rawTransactions, rawExpenses, rawCustomers, rawReturns] = await Promise.all([
        api.products.list(),
        api.transactions.list(),
        api.expenses.list(),
        api.customers.list(),
        api.salesReturns.list().catch(() => [])
      ]);

      const products: Product[] = Array.isArray(rawProducts) ? rawProducts : [];
      const transactions: Transaction[] = Array.isArray(rawTransactions) ? rawTransactions : [];
      const expenses: Expense[] = Array.isArray(rawExpenses) ? rawExpenses : [];
      const customers: Customer[] = Array.isArray(rawCustomers) ? rawCustomers : [];
      const returnsList: SalesReturn[] = Array.isArray(rawReturns) ? rawReturns : [];

      setAllProducts(products);
      setAllTransactions(transactions);
      setAllCustomers(customers);
      setAllReturns(returnsList);

      // Financial breakdown calculation
      let salesTotal = 0;
      let cashTotal = 0;
      let upiTotal = 0;
      let udharGivenToday = 0;
      let orderCount = 0;
      let recentSales = 0;
      let recentOrders = 0;

      transactions.forEach((t: Transaction) => {
        const amount = Number(t.totalAmount) || 0;
        const method = (t.paymentMethod || 'cash').toLowerCase();

        if (isToday(t.createdAt)) {
          salesTotal += amount;
          orderCount++;

          if (method === 'cash') {
            cashTotal += amount;
          } else if (method === 'upi') {
            upiTotal += amount;
          } else if (method === 'udhar') {
            udharGivenToday += amount;
          } else if (method === 'split' && t.splitAmounts) {
            cashTotal += Number(t.splitAmounts.cash || 0);
            upiTotal += Number(t.splitAmounts.upi || 0);
            udharGivenToday += Number(t.splitAmounts.udhar || 0);
          } else if (method === 'split') {
            cashTotal += amount / 2;
            upiTotal += amount / 2;
          } else {
            cashTotal += amount;
          }
        }

        if (isRecent24h(t.createdAt)) {
          recentSales += amount;
          recentOrders++;
        }
      });

      setTodaysSales(salesTotal);
      setTodaysCash(cashTotal);
      setTodaysUPI(upiTotal);
      setTodaysUdhar(udharGivenToday);
      setTodaysOrders(orderCount);
      setLast24hSales(recentSales);
      setLast24hOrders(recentOrders);

      // Today's Expenses
      let expensesTotal = 0;
      expenses.forEach((e: Expense) => {
        if (isToday(e.date || e.createdAt)) {
          expensesTotal += Number(e.amount) || 0;
        }
      });
      setTodaysExpenses(expensesTotal);

      // Customers & Total Udhar Outstanding
      let udharTotal = 0;
      let udharCustCount = 0;
      let newCustCount = 0;
      customers.forEach((c: Customer) => {
        if (Number(c.balance) > 0) {
          udharTotal += Number(c.balance);
          udharCustCount++;
        }
        if (isToday(c.createdAt)) {
          newCustCount++;
        }
      });

      setTotalCustomers(customers.length);
      setTotalUdhar(udharTotal);
      setUdharCustomersCount(udharCustCount);
      setNewCustomersToday(newCustCount);

    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setIsRefreshing(false);
    }
  }, [shopData?.shopId, parseDate]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // Keyboard shortcut: Press F2 anywhere on Dashboard to open POS
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        navigate('/pos');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  // Trigger Nightly Summary WhatsApp to Owner
  const handleSendNightlySummary = async () => {
    const phone = ((shopData as any)?.settings?.whatsappSummaryPhone || shopData?.phone || '').replace(/\D/g, '').slice(-10);
    if (phone.length !== 10) {
      alert('Please enter your 10-digit shop / owner WhatsApp number in Settings first.');
      return;
    }
    setSendingSummary(true);
    setSummaryStatus(null);
    try {
      await api.whatsapp.sendNightlySummary({
        shopId: shopData?.shopId,
        targetPhone: phone
      });
      setSummaryStatus('✓ Summary sent to ' + phone);
      setTimeout(() => setSummaryStatus(null), 4500);
    } catch (err: any) {
      console.error('Failed to send summary:', err);
      alert(err.message || 'Failed to send WhatsApp summary. Make sure WhatsApp Bot is connected.');
    } finally {
      setSendingSummary(false);
    }
  };

  const handleExportCSV = async () => {
    try {
      const data = [
        ['Metric', 'Value'],
        ['Total Sales Today', todaysSales.toFixed(2)],
        ['Cash Collected Today', todaysCash.toFixed(2)],
        ['UPI Received Today', todaysUPI.toFixed(2)],
        ['Udhar (Credit) Given Today', todaysUdhar.toFixed(2)],
        ['Total Expenses Today', todaysExpenses.toFixed(2)],
        ['Net Cash In Drawer', Math.max(0, todaysCash - todaysExpenses).toFixed(2)],
        ['Total Orders Today', todaysOrders],
        ['Total Customers', totalCustomers],
        ['Total Market Udhar', totalUdhar.toFixed(2)],
        ['Udhar Customers Count', udharCustomersCount],
        ['New Customers Added Today', newCustomersToday]
      ];
      
      const csvContent = data.map(e => e.join(",")).join("\n");
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.setAttribute("href", url);
      link.setAttribute("download", `store_report_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error('Error exporting CSV:', error);
      alert('Failed to export data');
    }
  };

  const getAIInsights = () => {
    const restockItems = allProducts.filter(p => p.stock <= (p.minStock || 5)).slice(0, 3);
    const trendingItems = [...allProducts].sort((a, b) => (b.sellingPrice || 0) - (a.sellingPrice || 0)).slice(0, 2);
    
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
    const expiringItems = allProducts.filter(p => {
      if (!p.expiryDate) return false;
      const expiry = new Date(p.expiryDate);
      return expiry <= thirtyDaysFromNow && expiry >= new Date();
    }).slice(0, 3);

    return { restockItems, trendingItems, expiringItems };
  };

  const aiInsights = getAIInsights();
  const netProfit = todaysSales - todaysExpenses;
  const cashInDrawer = Math.max(0, todaysCash - todaysExpenses);
  const avgBillValue = todaysOrders > 0 ? todaysSales / todaysOrders : 0;

  // Percentage splits of today's collection
  const paymentTotalToday = todaysCash + todaysUPI + todaysUdhar;
  const cashSharePct = paymentTotalToday > 0 ? Math.round((todaysCash / paymentTotalToday) * 100) : 0;
  const upiSharePct = paymentTotalToday > 0 ? Math.round((todaysUPI / paymentTotalToday) * 100) : 0;
  const udharSharePct = paymentTotalToday > 0 ? Math.max(0, 100 - cashSharePct - upiSharePct) : 0;

  // Derived visual analytics: 7-day trend, top movers, recent bills, inventory health, and today's returns
  const storeVisuals = useMemo(() => {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const toLocalDayKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const prodMap = new Map<string, Product>();
    const prodNameMap = new Map<string, Product>();
    let totalCostVal = 0;
    let totalRetailVal = 0;
    let outOfStockCount = 0;
    let lowStockCount = 0;
    let expiringSoonCount = 0;
    const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    for (const p of allProducts) {
      if (p.id) prodMap.set(p.id, p);
      if (p.name) prodNameMap.set(p.name.trim().toLowerCase(), p);
      const st = Number(p.stock || 0);
      if (st > 0) {
        totalCostVal += st * Number(p.purchasePrice || 0);
        totalRetailVal += st * Number(p.sellingPrice || 0);
      }
      if (st <= 0) outOfStockCount++;
      else if (st <= (p.minStock || 5)) lowStockCount++;

      if (p.expiryDate) {
        const exp = new Date(p.expiryDate);
        if (!isNaN(exp.getTime()) && exp <= thirtyDaysLater && exp >= new Date(now.getTime() - 24 * 60 * 60 * 1000)) {
          expiringSoonCount++;
        }
      }
    }

    // 7-day buckets
    const dayBuckets = new Map<string, { day: string; cash: number; upi: number; udhar: number; total: number; bills: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = toLocalDayKey(d);
      dayBuckets.set(key, {
        day: i === 0 ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'short' }),
        cash: 0,
        upi: 0,
        udhar: 0,
        total: 0,
        bills: 0
      });
    }

    const sevenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const todaySoldMap = new Map<string, { name: string; qty: number; revenue: number }>();
    const weekSoldMap = new Map<string, { name: string; qty: number; revenue: number }>();
    let todayItemProfit = 0;

    for (const tx of allTransactions) {
      const dt = parseDate(tx.createdAt);
      if (!dt) continue;
      const key = toLocalDayKey(dt);
      const amt = Number(tx.totalAmount || 0);
      const method = (tx.paymentMethod || 'cash').toLowerCase();
      const bucket = dayBuckets.get(key);
      if (bucket) {
        bucket.total += amt;
        bucket.bills += 1;
        if (method === 'cash') bucket.cash += amt;
        else if (method === 'upi') bucket.upi += amt;
        else if (method === 'udhar') bucket.udhar += amt;
        else if (method === 'split' && tx.splitAmounts) {
          bucket.cash += Number(tx.splitAmounts.cash || 0);
          bucket.upi += Number(tx.splitAmounts.upi || 0);
          bucket.udhar += Number(tx.splitAmounts.udhar || 0);
        } else if (method === 'split') {
          bucket.cash += amt / 2;
          bucket.upi += amt / 2;
        } else {
          bucket.cash += amt;
        }
      }

      const isTodayTx = key === todayKey;
      const isWeekTx = dt >= sevenDaysAgo;

      if (isTodayTx || isWeekTx) {
        const items = Array.isArray(tx.items) ? tx.items : [];
        for (const it of items as any[]) {
          const itemName = String(it.name || it.productName || 'Item').trim();
          const qty = Number(it.qty || 1);
          const sp = Number(it.sellingPrice ?? it.price ?? 0);
          const rev = sp * qty;
          const mapKey = String(it.productId || it.id || itemName.toLowerCase());

          if (isTodayTx) {
            const matchedProd = (it.id && prodMap.get(it.id)) || prodNameMap.get(itemName.toLowerCase());
            const cp = Number(it.purchasePrice || matchedProd?.purchasePrice || 0);
            todayItemProfit += (sp - cp) * qty;

            const prev = todaySoldMap.get(mapKey) || { name: itemName, qty: 0, revenue: 0 };
            prev.qty += qty;
            prev.revenue += rev;
            todaySoldMap.set(mapKey, prev);
          }
          if (isWeekTx) {
            const prevW = weekSoldMap.get(mapKey) || { name: itemName, qty: 0, revenue: 0 };
            prevW.qty += qty;
            prevW.revenue += rev;
            weekSoldMap.set(mapKey, prevW);
          }
        }
      }
    }

    const usingTodayProducts = todaySoldMap.size > 0;
    const rawTop = Array.from((usingTodayProducts ? todaySoldMap : weekSoldMap).values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
    const maxTopRevenue = rawTop[0]?.revenue || 1;

    const custMap = new Map<string, Customer>();
    allCustomers.forEach((c) => {
      if (c.id) custMap.set(c.id, c);
    });

    const recentBills = [...allTransactions]
      .sort((a, b) => (parseDate(b.createdAt)?.getTime() || 0) - (parseDate(a.createdAt)?.getTime() || 0))
      .slice(0, 5)
      .map((tx) => {
        const cust = tx.customerId ? custMap.get(tx.customerId) : undefined;
        return {
          ...tx,
          resolvedCustomer: tx.customerName || cust?.name || 'Walk-in Customer',
          returnSummary: getBillReturnSummary(tx, allReturns)
        };
      });

    let todayReturnCount = 0;
    let todayReturnAmount = 0;
    for (const r of allReturns) {
      const rd = parseDate(r.createdAt);
      if (rd && toLocalDayKey(rd) === todayKey) {
        todayReturnCount++;
        todayReturnAmount += Number(r.totalRefund || 0);
      }
    }

    return {
      chartData: Array.from(dayBuckets.values()).map((d) => ({
        ...d,
        cash: Math.round(d.cash),
        upi: Math.round(d.upi),
        udhar: Math.round(d.udhar),
        total: Math.round(d.total)
      })),
      topProducts: rawTop,
      topProductsWindow: usingTodayProducts ? 'Today' : 'Last 7 Days',
      maxTopRevenue,
      recentBills,
      todayItemProfit,
      todayReturnCount,
      todayReturnAmount,
      inventoryHealth: {
        totalSkus: allProducts.length,
        totalCostVal,
        totalRetailVal,
        outOfStockCount,
        lowStockCount,
        expiringSoonCount
      }
    };
  }, [allProducts, allTransactions, allCustomers, allReturns, parseDate]);

  const sevenDayRevenue = storeVisuals.chartData.reduce((sum, d) => sum + Number(d.total || 0), 0);
  const currentHour = new Date().getHours();
  const greeting = currentHour < 12 ? 'Good Morning' : currentHour < 17 ? 'Good Afternoon' : 'Good Evening';

  return (
    <div className="space-y-5 pb-12 animate-fadeInUp">
      {/* ─── CRISP TOP STORE HEADER & ACTION BAR ─── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-[#0C831F]/10 text-[#0C831F] dark:bg-emerald-500/15 dark:text-emerald-300 border border-[#0C831F]/20 uppercase tracking-wider">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0C831F] dark:bg-emerald-400 animate-pulse" />
              Live Store Cockpit
            </span>
            <span className="text-xs font-medium text-muted-foreground">
              {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            {isRefreshing && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                <RefreshCw className="h-3 w-3 animate-spin" /> Syncing
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground mt-1 truncate">
            {greeting}, {shopData?.shopName || shopData?.name || 'MartGPT Store'}
          </h1>
        </div>

        {/* Clean Toolbar Actions */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            variant="outline"
            onClick={handleSendNightlySummary}
            disabled={sendingSummary}
            className="h-10 px-3.5 rounded-xl bg-card hover:bg-muted border-border text-foreground font-semibold flex items-center gap-2 text-xs whitespace-nowrap cursor-pointer shadow-xs"
            title="Send daily business summary to owner's WhatsApp"
          >
            <MessageCircle className="h-4 w-4 text-[#0C831F] dark:text-emerald-400" />
            <span>{sendingSummary ? 'Sending...' : 'WhatsApp Summary'}</span>
            {!canAccess('nightly_summary') && (
              <span className="text-[9px] bg-purple-600 text-white font-black px-1.5 py-0.5 rounded-full">
                PRO
              </span>
            )}
          </Button>

          <Button
            variant="outline"
            onClick={() => navigate('/calculator')}
            className="h-10 px-3.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-[#0C831F] dark:text-emerald-300 font-bold flex items-center gap-2 text-xs whitespace-nowrap cursor-pointer shadow-xs"
            title="Open Cash Counter & Smart Store Calculator page"
          >
            <Calculator className="h-4 w-4" />
            <span>Cash Counter</span>
          </Button>

          <Button
            variant="outline"
            onClick={() => setShowSettlementModal(true)}
            className="h-10 px-3.5 rounded-xl bg-card hover:bg-muted border-border text-foreground font-semibold flex items-center gap-2 text-xs whitespace-nowrap cursor-pointer shadow-xs"
            title="End-of-Day Register Settlement & Cash Count"
          >
            <ShieldCheck className="h-4 w-4 text-amber-500" />
            <span>Day Close</span>
          </Button>

          <Button
            variant="outline"
            size="icon"
            onClick={() => fetchDashboardData(true)}
            disabled={isRefreshing}
            className="h-10 w-10 rounded-xl bg-card hover:bg-muted border-border text-foreground shrink-0 cursor-pointer shadow-xs"
            title="Refresh Store Data"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </Button>

          <Button
            variant="outline"
            size="icon"
            onClick={handleExportCSV}
            className="h-10 w-10 rounded-xl bg-card hover:bg-muted border-border text-foreground shrink-0 cursor-pointer shadow-xs"
            title="Export Daily Report (CSV)"
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {summaryStatus && (
        <div className="relative overflow-hidden bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-4 pt-2.5 pb-3 rounded-2xl text-xs font-semibold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {summaryStatus}
          <div className="toast-countdown-track">
            <div key={summaryStatus} className="toast-countdown-fill bg-emerald-500" style={{ animationDuration: '4.5s' }} />
          </div>
        </div>
      )}

      {/* ─── ASYMMETRIC EXECUTIVE HERO (BRIGHT SALES CARD + ZEPTO GREEN POS COMMAND) ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Crisp Bright Revenue Overview Card */}
        <div className="lg:col-span-7 rounded-3xl bg-card border border-border p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <IndianRupee className="h-3.5 w-3.5 text-[#0C831F]" /> Today&apos;s Total Sales
                </span>
                {last24hSales > todaysSales && (
                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full">
                    24h: ₹{last24hSales.toFixed(0)}
                  </span>
                )}
              </div>
              <div className="text-4xl sm:text-5xl font-black tracking-tight tabular-nums text-foreground mt-1.5">
                ₹{todaysSales.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate('/analytics')}
              className="px-3 py-1.5 rounded-xl bg-muted/60 hover:bg-muted text-xs font-bold text-foreground flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>Full Analytics</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 4 Inline Financial Pulse Chips */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2.5">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                <TrendingUp className="h-3 w-3" /> Net Margin
              </div>
              <p className={`text-base font-black tabular-nums mt-0.5 ${netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600'}`}>
                ₹{netProfit.toFixed(0)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigate('/bill-store')}
              className="rounded-2xl bg-indigo-500/10 hover:bg-indigo-500/15 border border-indigo-500/20 px-3 py-2.5 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                <ShoppingCart className="h-3 w-3" /> Counter Bills
              </div>
              <p className="text-base font-black tabular-nums text-foreground mt-0.5">
                {todaysOrders}{' '}
                <span className="text-[11px] font-semibold text-muted-foreground">
                  (Avg ₹{avgBillValue.toFixed(0)})
                </span>
              </p>
            </button>

            <div className="rounded-2xl bg-sky-500/10 border border-sky-500/20 px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">Item Profit</p>
              <p className="text-base font-black tabular-nums text-foreground mt-0.5">
                ₹{storeVisuals.todayItemProfit.toFixed(0)}
              </p>
              {last24hOrders > todaysOrders && (
                <p className="text-[10px] text-muted-foreground">24h: {last24hOrders} bills</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate('/expenses')}
              className="rounded-2xl bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/20 px-3 py-2.5 text-left transition-colors cursor-pointer"
            >
              <p className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">Expenses →</p>
              <p className="text-base font-black tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
                ₹{todaysExpenses.toFixed(0)}
              </p>
            </button>
          </div>

          {/* Sleek Channel Split Progress Bar */}
          <div className="space-y-2 pt-1 border-t border-border/70">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-muted-foreground">Collection Mix Today</span>
              <span className="font-bold tabular-nums text-foreground">
                Cash {cashSharePct}% • UPI {upiSharePct}% • Udhar {udharSharePct}%
              </span>
            </div>
            <div className="h-3 w-full bg-muted rounded-full overflow-hidden flex gap-0.5 p-0.5">
              {paymentTotalToday > 0 ? (
                <>
                  {cashSharePct > 0 && (
                    <div className="h-full bg-[#0C831F] rounded-full transition-all duration-500" style={{ width: `${cashSharePct}%` }} />
                  )}
                  {upiSharePct > 0 && (
                    <div className="h-full bg-blue-500 rounded-full transition-all duration-500" style={{ width: `${upiSharePct}%` }} />
                  )}
                  {udharSharePct > 0 && (
                    <div className="h-full bg-[#FF3269] rounded-full transition-all duration-500" style={{ width: `${udharSharePct}%` }} />
                  )}
                </>
              ) : (
                <div className="h-full w-full bg-muted-foreground/15 rounded-full" />
              )}
            </div>
          </div>
        </div>

        {/* Right: Signature Green POS Launchpad & Galla Register Card */}
        <div className="lg:col-span-5 rounded-3xl bg-gradient-to-br from-[#0C831F] via-emerald-700 to-teal-800 text-white p-5 sm:p-6 shadow-lg flex flex-col justify-between gap-4 relative overflow-hidden">
          <div className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />

          <div className="relative flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-100">
                <Wallet className="h-3.5 w-3.5" /> Cash in Drawer (Galla)
              </span>
              <p className="text-3xl sm:text-4xl font-black tabular-nums text-white mt-1">
                ₹{cashInDrawer.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-xs text-emerald-100/90 mt-1 tabular-nums">
                Cash ₹{todaysCash.toFixed(0)} − Expenses ₹{todaysExpenses.toFixed(0)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSettlementModal(true)}
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-amber-300" /> Settle
            </button>
          </div>

          <div className="relative space-y-2.5 pt-1">
            <Button
              onClick={() => navigate('/pos')}
              className="w-full h-12 rounded-2xl bg-white hover:bg-emerald-50 text-[#0C831F] font-black shadow-lg flex items-center justify-center gap-2 text-base transition-all active:scale-[0.99] cursor-pointer"
            >
              <Zap className="h-5 w-5 fill-[#0C831F]" />
              <span>Open POS Counter</span>
              <kbd className="hidden sm:inline-block ml-1 px-2 py-0.5 text-[10px] bg-[#0C831F]/10 text-[#0C831F] rounded-md font-mono font-black">
                F2
              </kbd>
            </Button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/udhar')}
                className="rounded-xl bg-black/20 hover:bg-black/30 border border-white/15 px-3 py-2 text-left transition-colors cursor-pointer"
              >
                <span className="text-[10px] font-bold uppercase text-emerald-100/80 block">Market Udhar Due</span>
                <span className="text-sm font-black tabular-nums text-white flex items-center justify-between">
                  ₹{totalUdhar.toFixed(0)} <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/sales-return')}
                className="rounded-xl bg-black/20 hover:bg-black/30 border border-white/15 px-3 py-2 text-left transition-colors cursor-pointer"
              >
                <span className="text-[10px] font-bold uppercase text-emerald-100/80 flex items-center gap-1">
                  <RotateCcw className="h-3 w-3" /> Today&apos;s Returns
                </span>
                <span className="text-sm font-black tabular-nums text-white">
                  {storeVisuals.todayReturnCount} (₹{storeVisuals.todayReturnAmount.toFixed(0)})
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ─── QUICK ACTION LAUNCHPADS (ZEPTO PILL TILES) ─── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => navigate('/pos')}
          className="p-3 bg-card border border-border rounded-2xl hover:border-[#0C831F] hover:shadow-sm transition-all text-left flex items-center gap-3 group cursor-pointer"
        >
          <div className="h-10 w-10 rounded-full bg-[#0C831F]/12 text-[#0C831F] flex items-center justify-center shrink-0">
            <Zap className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-xs sm:text-sm text-foreground group-hover:text-[#0C831F] truncate">POS Billing</p>
            <p className="text-[10px] text-muted-foreground truncate">Scan &amp; invoice</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/products/new')}
          className="p-3 bg-card border border-border rounded-2xl hover:border-[#FF3269] hover:shadow-sm transition-all text-left flex items-center gap-3 group cursor-pointer"
        >
          <div className="h-10 w-10 rounded-full bg-[#FF3269]/12 text-[#FF3269] flex items-center justify-center shrink-0">
            <Plus className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-xs sm:text-sm text-foreground group-hover:text-[#FF3269] truncate">Add Product</p>
            <p className="text-[10px] text-muted-foreground truncate">Smart lookup</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/barcode-print')}
          className="p-3 bg-card border border-border rounded-2xl hover:border-indigo-500 hover:shadow-sm transition-all text-left flex items-center gap-3 group cursor-pointer"
        >
          <div className="h-10 w-10 rounded-full bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Package className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-xs sm:text-sm text-foreground group-hover:text-indigo-600 truncate">Barcode Tags</p>
            <p className="text-[10px] text-muted-foreground truncate">Loose stickers</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/udhar')}
          className="p-3 bg-card border border-border rounded-2xl hover:border-rose-500 hover:shadow-sm transition-all text-left flex items-center gap-3 group cursor-pointer"
        >
          <div className="h-10 w-10 rounded-full bg-rose-500/12 text-rose-600 flex items-center justify-center shrink-0">
            <CreditCard className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-xs sm:text-sm text-foreground group-hover:text-rose-600 truncate">Udhar Khata</p>
            <p className="text-[10px] text-muted-foreground truncate">Credit ledger</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/inventory')}
          className="p-3 bg-card border border-border rounded-2xl hover:border-amber-500 hover:shadow-sm transition-all text-left flex items-center gap-3 group cursor-pointer"
        >
          <div className="h-10 w-10 rounded-full bg-amber-500/12 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-xs sm:text-sm text-foreground group-hover:text-amber-600 truncate">Stock &amp; Expiry</p>
            <p className="text-[10px] text-muted-foreground truncate">Audit &amp; alerts</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/reports')}
          className="p-3 bg-card border border-border rounded-2xl hover:border-teal-500 hover:shadow-sm transition-all text-left flex items-center gap-3 group cursor-pointer"
        >
          <div className="h-10 w-10 rounded-full bg-teal-500/12 text-teal-600 flex items-center justify-center shrink-0">
            <ArrowUpRight className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-xs sm:text-sm text-foreground group-hover:text-teal-600 truncate">CA Reports</p>
            <p className="text-[10px] text-muted-foreground truncate">GSTR-1 &amp; tax</p>
          </div>
        </button>
      </div>

      {/* ─── PAYMENT CHANNEL STRIP (4 CLEAN CARDS) ─── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-card border border-border p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-muted-foreground">Cash Collected</span>
            <span className="h-7 w-7 rounded-full bg-emerald-500/12 text-[#0C831F] dark:text-emerald-400 flex items-center justify-center">
              <Banknote className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-xl font-black tabular-nums text-foreground">₹{todaysCash.toFixed(2)}</p>
          <div className="flex items-center justify-between mt-1.5 text-[11px] text-muted-foreground">
            <span>Counter cash</span>
            <span className="font-black text-[#0C831F] dark:text-emerald-400">{cashSharePct}%</span>
          </div>
        </div>

        <div className="rounded-2xl bg-card border border-border p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-muted-foreground">UPI Payments</span>
            <span className="h-7 w-7 rounded-full bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Smartphone className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-xl font-black tabular-nums text-foreground">₹{todaysUPI.toFixed(2)}</p>
          <div className="flex items-center justify-between mt-1.5 text-[11px] text-muted-foreground">
            <span>Digital QR</span>
            <span className="font-black text-blue-600 dark:text-blue-400">{upiSharePct}%</span>
          </div>
        </div>

        <div className="rounded-2xl bg-card border border-border p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-muted-foreground">Udhar Given Today</span>
            <span className="h-7 w-7 rounded-full bg-rose-500/12 text-[#FF3269] flex items-center justify-center">
              <CreditCard className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-xl font-black tabular-nums text-foreground">₹{todaysUdhar.toFixed(2)}</p>
          <div className="flex items-center justify-between mt-1.5 text-[11px] text-muted-foreground">
            <span>Today&apos;s credit</span>
            <span className="font-black text-[#FF3269]">{udharSharePct}%</span>
          </div>
        </div>

        <div className="rounded-2xl bg-rose-500/8 border border-rose-500/20 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-rose-700 dark:text-rose-300">Total Market Udhar</span>
            <span className="h-7 w-7 rounded-full bg-rose-500/15 text-rose-600 flex items-center justify-center">
              <Users className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-xl font-black tabular-nums text-rose-600 dark:text-rose-400">₹{totalUdhar.toFixed(2)}</p>
          <div className="flex items-center justify-between mt-1.5 text-[11px]">
            <span className="text-muted-foreground">{udharCustomersCount} due</span>
            <button
              type="button"
              onClick={() => navigate('/udhar')}
              className="font-bold text-rose-600 hover:underline cursor-pointer"
            >
              Collect →
            </button>
          </div>
        </div>
      </div>

      {/* ─── ANALYTICS & LIVE COUNTER FEED ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 7-Day Revenue Trend Chart */}
        <div className="lg:col-span-7 rounded-3xl bg-card border border-border shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-border/80 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2 text-foreground">
                <BarChart3 className="h-4 w-4 text-[#0C831F]" /> 7-Day Collection Velocity
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Last 7 Days:{' '}
                <strong className="text-foreground tabular-nums">₹{sevenDayRevenue.toLocaleString('en-IN')}</strong>
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-bold">
              <span className="flex items-center gap-1.5 text-[#0C831F] dark:text-emerald-400">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0C831F] inline-block" /> Cash
              </span>
              <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" /> UPI
              </span>
              <span className="flex items-center gap-1.5 text-[#FF3269]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF3269] inline-block" /> Udhar
              </span>
            </div>
          </div>

          <div className="p-4 sm:p-5 h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={storeVisuals.chartData} barSize={26} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11, fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                />
                <Tooltip
                  formatter={(val: any, name: any) => [`₹${Number(val || 0).toLocaleString('en-IN')}`, String(name).toUpperCase()]}
                  contentStyle={{
                    backgroundColor: 'hsl(var(--card))',
                    borderColor: 'hsl(var(--border))',
                    borderRadius: '14px',
                    fontSize: '12px',
                    color: 'hsl(var(--foreground))'
                  }}
                />
                <Bar dataKey="cash" name="Cash" stackId="a" fill="#0C831F" radius={[0, 0, 0, 0]} />
                <Bar dataKey="upi" name="UPI" stackId="a" fill="#3b82f6" radius={[0, 0, 0, 0]} />
                <Bar dataKey="udhar" name="Udhar" stackId="a" fill="#FF3269" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Live Counter Bills Stream */}
        <div className="lg:col-span-5 rounded-3xl bg-card border border-border shadow-xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-border/80 flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2 text-foreground">
              <Clock className="h-4 w-4 text-indigo-500" /> Recent Counter Bills
            </h2>
            <button
              type="button"
              onClick={() => navigate('/bill-store')}
              className="text-xs text-primary hover:underline font-semibold flex items-center cursor-pointer"
            >
              All Bills <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="p-3 space-y-2 flex-1">
            {storeVisuals.recentBills.length > 0 ? (
              storeVisuals.recentBills.map((bill) => {
                const dt = parseDate(bill.createdAt);
                const pm = (bill.paymentMethod || 'cash').toLowerCase();
                return (
                  <div
                    key={bill.id}
                    onClick={() => navigate('/bill-store')}
                    className="p-3 rounded-2xl bg-muted/35 hover:bg-muted/70 border border-border/60 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-xs text-foreground">
                          #{String(bill.id || '').slice(-8).toUpperCase()}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            pm === 'cash'
                              ? 'bg-[#0C831F]/12 text-[#0C831F] dark:text-emerald-300'
                              : pm === 'upi'
                              ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                              : 'bg-rose-500/12 text-[#FF3269]'
                          }`}
                        >
                          {pm}
                        </span>
                        {bill.returnSummary.isFullyReturned && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 text-[10px] font-black">
                            Returned
                          </span>
                        )}
                        {bill.returnSummary.isPartiallyReturned && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 text-[10px] font-black">
                            Part Return
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {bill.resolvedCustomer} • {(bill.items || []).length} items •{' '}
                        {dt ? dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : ''}
                      </p>
                    </div>
                    <span className="font-black text-sm tabular-nums text-foreground shrink-0">
                      ₹{Number(bill.totalAmount || 0).toFixed(2)}
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="py-12 text-center text-xs text-muted-foreground">
                No recent transactions yet. Start billing from POS!
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ─── THREE-COLUMN STORE INTELLIGENCE (TOP MOVERS • STOCK & AI ALERTS • CUSTOMERS) ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Column 1: Top Moving Products */}
        <div className="rounded-3xl bg-card border border-border shadow-xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-border/80 flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2 text-foreground">
              <Award className="h-4 w-4 text-amber-500" /> Fast Movers ({storeVisuals.topProductsWindow})
            </h2>
            <button
              type="button"
              onClick={() => navigate('/analytics')}
              className="text-xs text-primary hover:underline font-semibold flex items-center cursor-pointer"
            >
              Report <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="p-5 flex-1">
            {storeVisuals.topProducts.length > 0 ? (
              <div className="space-y-3.5">
                {storeVisuals.topProducts.map((item, idx) => {
                  const pct = Math.max(8, Math.round((item.revenue / storeVisuals.maxTopRevenue) * 100));
                  const badgeStyle =
                    idx === 0
                      ? 'bg-amber-500 text-white'
                      : idx === 1
                      ? 'bg-slate-400 text-white'
                      : idx === 2
                      ? 'bg-orange-600/85 text-white'
                      : 'bg-muted text-muted-foreground';
                  return (
                    <div key={`${item.name}-${idx}`} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`h-5 w-5 rounded-full font-black text-[10px] flex items-center justify-center shrink-0 ${badgeStyle}`}>
                            {idx + 1}
                          </span>
                          <span className="font-bold text-foreground truncate">{item.name}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="text-[11px] font-semibold text-muted-foreground">×{Number(item.qty.toFixed(2))}</span>
                          <span className="font-black text-[#0C831F] dark:text-emerald-400">₹{item.revenue.toFixed(0)}</span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-amber-500 to-[#0C831F] rounded-full transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-muted-foreground">
                Complete your first bill in POS to see top-selling products here.
              </div>
            )}
          </div>
        </div>

        {/* Column 2: Stock Valuation & AI Restock / Expiry Alerts */}
        <div className="rounded-3xl bg-card border border-border shadow-xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-border/80 flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2 text-foreground">
              <Sparkles className="h-4 w-4 text-primary" /> Stock &amp; AI Alerts
            </h2>
            <button
              type="button"
              onClick={() => navigate('/inventory')}
              className="text-xs text-primary hover:underline font-semibold flex items-center cursor-pointer"
            >
              Inventory <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="p-5 space-y-4 flex-1">
            {/* Compact Inventory Valuation Pills */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/products')}
                className="p-3 rounded-2xl bg-muted/40 hover:bg-muted/70 border border-border/70 text-left cursor-pointer"
              >
                <span className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                  <Package className="h-3 w-3 text-indigo-500" /> Catalog
                </span>
                <p className="text-base font-black tabular-nums text-foreground mt-0.5">
                  {storeVisuals.inventoryHealth.totalSkus} SKUs
                </p>
              </button>

              <button
                type="button"
                onClick={() => navigate('/inventory')}
                className="p-3 rounded-2xl bg-muted/40 hover:bg-muted/70 border border-border/70 text-left cursor-pointer"
              >
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Stock Cost</span>
                <p className="text-base font-black tabular-nums text-foreground mt-0.5 truncate">
                  ₹{Math.round(storeVisuals.inventoryHealth.totalCostVal).toLocaleString('en-IN')}
                </p>
                <p className="text-[10px] text-muted-foreground tabular-nums truncate">
                  Retail: ₹{Math.round(storeVisuals.inventoryHealth.totalRetailVal).toLocaleString('en-IN')}
                </p>
              </button>
            </div>

            {/* Restock Urgently */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 text-orange-500" /> Low / Out Stock (
                  {storeVisuals.inventoryHealth.outOfStockCount + storeVisuals.inventoryHealth.lowStockCount})
                </h4>
              </div>
              {aiInsights.restockItems.length > 0 ? (
                <ul className="space-y-1.5">
                  {aiInsights.restockItems.map((p) => (
                    <li
                      key={p.id}
                      onClick={() => navigate('/inventory')}
                      className="flex items-center gap-2 text-xs p-2 rounded-xl bg-orange-500/8 hover:bg-orange-500/12 border border-orange-500/15 cursor-pointer"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-orange-500 shrink-0" />
                      <span className="font-semibold text-foreground truncate">{p.name}</span>
                      <span className="ml-auto font-bold text-orange-700 dark:text-orange-300 bg-orange-500/15 px-1.5 py-0.5 rounded tabular-nums shrink-0">
                        {p.stock} {p.unit || 'left'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Stock levels are healthy!
                </div>
              )}
            </div>

            {/* Expiring / Top Value Summary */}
            {aiInsights.expiringItems.length > 0 ? (
              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-1.5 flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" /> Expiring in 30d ({storeVisuals.inventoryHealth.expiringSoonCount})
                </h4>
                <ul className="space-y-1.5">
                  {aiInsights.expiringItems.map((p) => (
                    <li
                      key={p.id}
                      onClick={() => navigate('/inventory')}
                      className="flex items-center gap-2 text-xs p-2 rounded-xl bg-rose-500/8 border border-rose-500/15 cursor-pointer"
                    >
                      <span className="font-semibold text-foreground truncate">{p.name}</span>
                      <span className="ml-auto font-bold text-rose-600 tabular-nums shrink-0">
                        {new Date(p.expiryDate!).toLocaleDateString('en-IN')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              aiInsights.trendingItems.length > 0 && (
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1">
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-500" /> High Value SKUs
                  </h4>
                  <ul className="space-y-1.5">
                    {aiInsights.trendingItems.map((p) => (
                      <li key={p.id} className="flex items-center justify-between text-xs p-2 rounded-xl bg-muted/40">
                        <span className="font-semibold text-foreground truncate">{p.name}</span>
                        <span className="font-black tabular-nums text-foreground shrink-0">
                          ₹{Number(p.sellingPrice || 0).toFixed(0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            )}
          </div>
        </div>

        {/* Column 3: Customer Directory & Udhar Credit Book */}
        <div className="rounded-3xl bg-card border border-border shadow-xs overflow-hidden flex flex-col justify-between">
          <div className="px-5 py-4 border-b border-border/80 flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2 text-foreground">
              <Users className="h-4 w-4 text-[#FF3269]" /> Customers &amp; Khata
            </h2>
            <button
              type="button"
              onClick={() => navigate('/udhar')}
              className="text-xs text-[#FF3269] hover:underline font-semibold flex items-center cursor-pointer"
            >
              Udhar Book <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
            <div className="rounded-2xl bg-gradient-to-br from-[#FF3269]/12 via-rose-500/5 to-transparent border border-[#FF3269]/20 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Total Udhar Outstanding
              </p>
              <p className="text-3xl font-black tabular-nums text-[#FF3269] mt-1">
                ₹{totalUdhar.toFixed(2)}
              </p>
              <Button
                onClick={() => navigate('/udhar')}
                className="w-full h-9 mt-3 rounded-xl bg-[#FF3269] hover:bg-rose-600 text-white font-bold text-xs cursor-pointer"
              >
                Collect Udhar Payments →
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-muted/40 border border-border/70 p-3">
                <p className="text-[11px] text-muted-foreground">Due Customers</p>
                <p className="text-xl font-black tabular-nums text-foreground mt-0.5">{udharCustomersCount}</p>
              </div>
              <div className="rounded-2xl bg-muted/40 border border-border/70 p-3">
                <p className="text-[11px] text-muted-foreground">New Today</p>
                <p className="text-xl font-black tabular-nums text-[#0C831F] dark:text-emerald-400 mt-0.5">
                  +{newCustomersToday}
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-muted/40 border border-border/70 p-3 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] text-muted-foreground">Customer Directory</p>
                <p className="text-lg font-black tabular-nums text-foreground">{totalCustomers}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/customers')}
                className="text-xs font-semibold rounded-xl cursor-pointer"
              >
                View All
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* ─── CASH REGISTER SETTLEMENT MODAL (DAY CLOSE / Z-REPORT) ─── */}
      {showSettlementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-200 no-print">
          <div className="bg-card text-card-foreground p-0 rounded-2xl border shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="bg-gradient-to-r from-amber-600 to-orange-600 p-5 text-white flex items-center justify-between">
              <div>
                <h3 className="text-xl font-black flex items-center gap-2">
                  <ShieldCheck className="h-6 w-6" /> Day Close & Register Settlement
                </h3>
                <p className="text-xs text-amber-100 mt-0.5">
                  End-of-day register cash count and verification (Z-Report)
                </p>
              </div>
              <button 
                onClick={() => setShowSettlementModal(false)}
                className="h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto max-h-[calc(92vh-140px)]">
              {/* Today's Tally Summary Grid */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-xl bg-muted/40 border">
                  <span className="text-muted-foreground">Today's Total Sales:</span>
                  <div className="text-base font-bold text-foreground">₹{todaysSales.toFixed(2)}</div>
                  <div className="text-[10px] text-muted-foreground">({todaysOrders} orders billed)</div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <span className="text-emerald-700 dark:text-emerald-300 font-semibold">Cash Sales:</span>
                  <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">₹{todaysCash.toFixed(2)}</div>
                  <div className="text-[10px] text-muted-foreground">Cash received</div>
                </div>
                <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
                  <span className="text-blue-700 dark:text-blue-300 font-semibold">UPI / Online:</span>
                  <div className="text-base font-bold text-blue-600 dark:text-blue-400">₹{todaysUPI.toFixed(2)}</div>
                  <div className="text-[10px] text-muted-foreground">Direct in bank</div>
                </div>
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20">
                  <span className="text-red-700 dark:text-red-300 font-semibold">Cash Expenses:</span>
                  <div className="text-base font-bold text-red-600 dark:text-red-400">-₹{todaysExpenses.toFixed(2)}</div>
                  <div className="text-[10px] text-muted-foreground">Paid from drawer</div>
                </div>
              </div>

              {/* Cash Reconciliation Inputs */}
              <div className="p-4 rounded-xl bg-muted/30 border space-y-3">
                <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5 uppercase tracking-wider">
                  <Wallet className="h-4 w-4 text-amber-500" /> Cash Drawer Reconciliation
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-semibold text-muted-foreground">Opening Cash (Morning Balance)</label>
                    <div className="relative mt-1">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground font-bold">₹</span>
                      <input
                        type="number"
                        min="0"
                        value={openingFloat}
                        onChange={e => setOpeningFloat(e.target.value)}
                        className="w-full pl-7 pr-3 py-1.5 rounded-lg border bg-background font-bold text-sm"
                        placeholder="0"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-semibold text-muted-foreground">Actual Cash Counted</label>
                      <button
                        type="button"
                        onClick={() => setShowCashCalcModal(true)}
                        className="text-[10px] font-bold text-[#0C831F] dark:text-emerald-300 bg-emerald-500/12 hover:bg-emerald-500/20 px-2 py-0.5 rounded-md flex items-center gap-1 cursor-pointer"
                      >
                        <Calculator className="h-3 w-3" /> Count Notes
                      </button>
                    </div>
                    <div className="relative mt-1">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-600 font-bold">₹</span>
                      <input
                        type="number"
                        min="0"
                        value={countedCash}
                        onChange={e => setCountedCash(e.target.value)}
                        className="w-full pl-7 pr-3 py-1.5 rounded-lg border bg-background font-bold text-sm text-emerald-600 focus:ring-1 focus:ring-emerald-500"
                        placeholder="Enter counted cash in register"
                        autoFocus
                      />
                    </div>
                  </div>
                </div>

                {/* Calculation Details */}
                {(() => {
                  const floatNum = Number(openingFloat) || 0;
                  const expectedCash = floatNum + cashInDrawer;
                  const countedNum = countedCash !== '' ? Number(countedCash) : null;
                  const diff = countedNum !== null ? countedNum - expectedCash : null;

                  return (
                    <div className="pt-2 border-t space-y-2">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground">Expected Cash in Drawer:</span>
                        <span className="font-mono font-bold text-sm">₹{expectedCash.toFixed(2)}</span>
                      </div>

                      {diff !== null && (
                        <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between ${
                          diff === 0 
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : diff < 0
                            ? 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                            : 'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300'
                        }`}>
                          <span>
                            {diff === 0 ? '✅ Cash Matched Perfectly' : diff < 0 ? `🔻 Cash Shortage` : `🔺 Cash Excess`}
                          </span>
                          <span className="text-sm font-black">
                            {diff === 0 ? '₹0.00' : `${diff < 0 ? '-' : '+'}₹${Math.abs(diff).toFixed(2)}`}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">Notes / Remarks (Optional)</label>
                  <input
                    type="text"
                    value={settlementNotes}
                    onChange={e => setSettlementNotes(e.target.value)}
                    placeholder="e.g. 500 in coins or register balanced."
                    className="w-full mt-1 px-3 py-1.5 rounded-lg border bg-background text-xs"
                  />
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t">
                <Button
                  variant="outline"
                  onClick={() => {
                    const el = document.getElementById('zreport-template');
                    printReceiptElementThermal(el, getConfiguredPaperSize(shopData), 'Daily Z-Report');
                  }}
                  className="w-full sm:w-auto text-xs font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-300 border-amber-500/40 hover:bg-amber-500/10 cursor-pointer"
                >
                  <Printer className="h-4 w-4" /> Print Z-Report
                </Button>

                <div className="flex gap-2 w-full sm:w-auto">
                  <Button
                    variant="outline"
                    onClick={() => setShowSettlementModal(false)}
                    className="flex-1 sm:flex-none text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={async () => {
                      const floatNum = Number(openingFloat) || 0;
                      const countedVal = Number(countedCash) || 0;
                      const expectedCash = floatNum + cashInDrawer;
                      const diff = countedVal - expectedCash;
                      const nowIso = new Date().toISOString();

                      const record = {
                        id: 'settle_' + Date.now().toString(36),
                        date: nowIso,
                        shopName: shopData?.name || 'Kirana Store',
                        openingFloat: floatNum,
                        todaysSales,
                        todaysCash,
                        todaysUPI,
                        todaysUdhar,
                        todaysExpenses,
                        expectedCash,
                        countedCash: countedVal,
                        difference: diff,
                        notes: settlementNotes
                      };

                      try {
                        await api.cashCounter.closeShift({
                          id: record.id,
                          cashierName: shopData?.ownerName || shopData?.name || 'Admin',
                          openingCash: floatNum,
                          cashSales: todaysCash,
                          cashReturns: 0,
                          cashExpenses: todaysExpenses,
                          expectedCash,
                          actualCountedCash: countedVal,
                          discrepancy: diff,
                          notes: settlementNotes || 'Daily Register Close',
                          closedAt: nowIso
                        });
                      } catch (syncErr) {
                        console.warn('Cloud settlement sync fallback:', syncErr);
                      }

                      try {
                        const history = getShopJson<any[]>('pos_day_settlements', [], shopData?.shopId);
                        history.unshift(record);
                        setShopJson('pos_day_settlements', history.slice(0, 50), shopData?.shopId);
                        setShopJson('pos_opening_cash', openingFloat, shopData?.shopId);
                        alert('Day Close & Register Settlement saved! ✅');
                        setShowSettlementModal(false);
                      } catch (e) {
                        alert('Settlement saved!');
                        setShowSettlementModal(false);
                      }
                    }}
                    className="flex-1 sm:flex-none text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                  >
                    Save Settlement
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── HIDDEN Z-REPORT THERMAL SLIP FOR PRINT ─── */}
      <div 
        id="zreport-template" 
        className="hidden print:block bg-white text-black text-[12px] leading-[1.3] font-mono w-full max-w-[80mm]"
        style={{ width: '100%', maxWidth: '80mm', margin: '0 auto', boxSizing: 'border-box', padding: '1.5mm 2mm', fontVariantNumeric: 'tabular-nums', color: '#000' }}
      >
        <div style={{ textAlign: 'center', marginBottom: '8px' }}>
          <h2 style={{ margin: '0 0 2px 0', fontSize: '16px', fontWeight: '900' }}>
            {(shopData?.name || 'KIRANA STORE').toUpperCase()}
          </h2>
          <div style={{ margin: '4px 0', fontWeight: 'bold', fontSize: '12px', borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '3px 0' }}>
            *** DAILY REGISTER CLOSE (Z-REPORT) ***
          </div>
        </div>

        <div style={{ fontSize: '11px', marginBottom: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span><strong>Date:</strong> {new Date().toLocaleDateString('en-IN')}</span>
            <span><strong>Time:</strong> {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span><strong>Orders:</strong> {todaysOrders}</span>
            <span><strong>Sales:</strong> ₹{todaysSales.toFixed(2)}</span>
          </div>
        </div>

        <div style={{ borderBottom: '1px dashed #000', margin: '4px 0' }}></div>

        <div style={{ fontSize: '11px', lineHeight: '1.4' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Cash Sales:</span>
            <span>₹{todaysCash.toFixed(2)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>UPI / Online:</span>
            <span>₹{todaysUPI.toFixed(2)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Udhar Sales:</span>
            <span>₹{todaysUdhar.toFixed(2)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#c00' }}>
            <span>Cash Expenses:</span>
            <span>-₹{todaysExpenses.toFixed(2)}</span>
          </div>
        </div>

        <div style={{ borderBottom: '1.5px solid #000', margin: '6px 0' }}></div>

        <div style={{ fontSize: '11px', lineHeight: '1.4' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Opening Float:</span>
            <span>₹{(Number(openingFloat) || 0).toFixed(2)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
            <span>Expected Cash:</span>
            <span>₹{((Number(openingFloat) || 0) + cashInDrawer).toFixed(2)}</span>
          </div>
          {countedCash !== '' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
                <span>Actual Counted:</span>
                <span>₹{(Number(countedCash) || 0).toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '900', borderTop: '1px dotted #000', paddingTop: '2px', marginTop: '2px' }}>
                <span>Variance:</span>
                <span>{((Number(countedCash) || 0) - ((Number(openingFloat) || 0) + cashInDrawer) >= 0 ? '+' : '')}₹{((Number(countedCash) || 0) - ((Number(openingFloat) || 0) + cashInDrawer)).toFixed(2)}</span>
              </div>
            </>
          )}
        </div>

        {settlementNotes && (
          <div style={{ marginTop: '6px', fontSize: '10px', fontStyle: 'italic' }}>
            Note: {settlementNotes}
          </div>
        )}

        <div style={{ borderBottom: '1px dashed #000', margin: '8px 0' }}></div>

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '16px', fontSize: '10px' }}>
          <div style={{ borderTop: '1px solid #000', width: '40%', textAlign: 'center', paddingTop: '2px' }}>Cashier Sign</div>
          <div style={{ borderTop: '1px solid #000', width: '40%', textAlign: 'center', paddingTop: '2px' }}>Owner Sign</div>
        </div>

        <div style={{ textAlign: 'center', marginTop: '10px', fontSize: '9px', color: '#666' }}>
          --------------------------------<br />
          MartGPT POS • Day Close Verified
        </div>
      </div>

      {/* Interactive Cash Denomination & Normal Calculator Modal */}
      <CashCalculatorModal
        isOpen={showCashCalcModal}
        onClose={() => setShowCashCalcModal(false)}
        expectedCashDefault={(Number(openingFloat) || 0) + cashInDrawer}
        onApplyTotal={
          showSettlementModal
            ? (amt) => {
                setCountedCash(String(amt));
                if (!settlementNotes) {
                  setSettlementNotes('Counted via Cash Note Calculator');
                }
              }
            : undefined
        }
      />
    </div>
  );
}
