import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Input } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { Label } from '../components/ui/label';
import { 
  Search, Plus, Minus, Trash, IndianRupee, FileText, ShoppingCart, 
  Loader2, X, CheckCircle2, MessageCircle, Mic, Camera, Printer, 
  Barcode, Smartphone, Sparkles, User, AlertTriangle, UserCheck,
  RotateCcw, BadgePercent, Calculator,
  Coins, Globe, Clock, Flame, Gift, BarChart3, ChevronDown, ChevronUp, ShieldAlert, Share2
} from 'lucide-react';
import { CameraScanner } from '../components/CameraScanner';
import Tesseract from 'tesseract.js';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { usePlan } from '../contexts/PlanContext';
import type { Product, CartItem, Customer, SalesReturn } from '../types';
import { lookupProductByBarcode, type ExternalProductCandidate } from '../lib/externalProductLookup';
import { ProductDbSearchModal } from '../components/products/ProductDbSearchModal';
import { QuickCommerceProductCard } from '../components/products/QuickCommerceProductCard';
import { compressImage } from '../lib/imageCompressor';
import { getBillItemsReturnStatus, roundQty } from '../lib/salesReturnUtils';
import { printReceiptElementThermal, getConfiguredPaperSize, printReturnVoucherThermal } from '../lib/printThermalHtml';
import { POSShiftCloseModal } from '../components/pos/POSShiftCloseModal';
import { POSSalesReturnModal } from '../components/pos/POSSalesReturnModal';
import { saveReceiptOffline, cacheProductsOffline, getCachedProductsOffline, pruneOldReceipts } from '../lib/storage';
import { getShopJson, setShopJson, resolveShopGstEnabled } from '../lib/shopStorage';
import { formatWhatsAppBillText } from '../lib/whatsappBillText';
import { shareContentMobile } from '../lib/pwaInstall';
import JsBarcode from 'jsbarcode';
import { QRCodeSVG } from 'qrcode.react';

let _sharedAudioCtx: AudioContext | null = null;
function getSharedAudioCtx(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!_sharedAudioCtx || _sharedAudioCtx.state === 'closed') {
      _sharedAudioCtx = new AudioCtx();
    }
    if (_sharedAudioCtx.state === 'suspended') {
      _sharedAudioCtx.resume().catch(() => {});
    }
    return _sharedAudioCtx;
  } catch {
    return null;
  }
}

const playSoundboxAlert = (amount: number, method: string) => {
  try {
    const audioCtx = getSharedAudioCtx();
    if (audioCtx) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
      osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.1); // E5
      osc.frequency.setValueAtTime(783.99, audioCtx.currentTime + 0.2); // G5
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.45);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.45);
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const modeText = method === 'cash' ? 'Cash' : method === 'upi' ? 'UPI' : method === 'udhar' ? 'Udhar' : 'Order';
      const msg = new SpeechSynthesisUtterance(`${modeText} payment of ₹${Math.round(amount)} received.`);
      msg.rate = 1.05;
      window.speechSynthesis.speak(msg);
    }
  } catch {}
};

const cleanPhone = (val: string) => {
  let digits = String(val || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(-10);
};

function CartQtyInput({
  value,
  onChangeQty,
  title
}: {
  value: number;
  onChangeQty: (val: number) => void;
  title?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  return (
    <input
      type="text"
      inputMode="decimal"
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.target.select();
      }}
      onChange={(e) => {
        const cleaned = e.target.value.replace(/[^0-9.]/g, '');
        setDraft(cleaned);
        const parsed = parseFloat(cleaned);
        if (!isNaN(parsed) && parsed > 0 && !cleaned.endsWith('.')) {
          onChangeQty(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseFloat(draft);
        if (!isNaN(parsed) && parsed > 0) {
          const rounded = Math.round(parsed * 1000) / 1000;
          onChangeQty(rounded);
          setDraft(String(rounded));
        } else {
          setDraft(String(value));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
      }}
      className="w-16 h-8 text-center text-sm font-black bg-background text-foreground border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary select-all"
      title={title}
    />
  );
}

function CartGramsInput({
  currentKg,
  onSetGrams
}: {
  currentKg: number;
  onSetGrams: (grams: number) => void;
}) {
  const currentGrams = Math.round((Number(currentKg) || 0) * 1000);
  const [draft, setDraft] = useState(String(currentGrams));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(Math.round((Number(currentKg) || 0) * 1000)));
    }
  }, [currentKg, focused]);

  return (
    <div className="relative flex items-center" title="Direct entry in grams (e.g. 250, 500, 1500)">
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.target.select();
        }}
        onChange={(e) => {
          const cleaned = e.target.value.replace(/[^0-9.]/g, '');
          setDraft(cleaned);
          const parsed = parseFloat(cleaned);
          if (!isNaN(parsed) && parsed > 0 && !cleaned.endsWith('.')) {
            onSetGrams(parsed);
          }
        }}
        onBlur={() => {
          setFocused(false);
          const parsed = parseFloat(draft);
          if (!isNaN(parsed) && parsed > 0) {
            onSetGrams(parsed);
            setDraft(String(Math.round(parsed)));
          } else {
            setDraft(String(Math.round((Number(currentKg) || 0) * 1000)));
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
        }}
        placeholder="gm"
        className="w-20 h-7 pl-2 pr-6 text-xs font-black bg-background text-foreground border border-primary/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <span className="absolute right-1.5 text-[10px] font-bold text-muted-foreground pointer-events-none">
        gm
      </span>
    </div>
  );
}

export default function POS() {
  const { shopData } = useAuth();

  // Check if GST is active strictly for this shop
  const isGstActive = useMemo(() => resolveShopGstEnabled(shopData), [shopData]);

  const { canAccess, requireFeature } = usePlan();
  const [products, setProducts] = useState<Product[]>(() => {
    const cached = getShopJson<Product[]>('pos_products_cache', [], shopData?.shopId);
    return Array.isArray(cached) ? cached : [];
  });
  const [loading, setLoading] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [visibleProductLimit, setVisibleProductLimit] = useState(60);
  
  // Customer Selection & Auto-suggest State
  const [customers, setCustomers] = useState<Customer[]>(() => {
    const cached = getShopJson<Customer[]>('pos_customers_cache', [], shopData?.shopId);
    return Array.isArray(cached) ? cached : [];
  });
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false);
  const customerDropdownRef = useRef<HTMLDivElement>(null);
  const modalCustomerDropdownRef = useRef<HTMLDivElement>(null);

  // Stock Warning Notification
  const [stockWarning, setStockWarning] = useState<string>('');

  const [showMobileCart, setShowMobileCart] = useState(false);
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('flat');
  const [discountValue, setDiscountValue] = useState('');
  const [roundOffEnabled, setRoundOffEnabled] = useState(false);
  const [redeemPoints, setRedeemPoints] = useState(false);
  const [showLiveCounter, setShowLiveCounter] = useState<boolean>(() =>
    Boolean(getShopJson<boolean>('pos_show_live_counter', true, shopData?.shopId))
  );
  const [todaySummary, setTodaySummary] = useState<{
    date: string;
    bills: number;
    total: number;
    cash: number;
    upi: number;
    udhar: number;
  }>(() => {
    const todayKey = new Date().toDateString();
    const cached = getShopJson<any>('pos_today_summary', null, shopData?.shopId);
    if (cached && cached.date === todayKey) return cached;
    return { date: todayKey, bills: 0, total: 0, cash: 0, upi: 0, udhar: 0 };
  });
  const [topSellerCounts, setTopSellerCounts] = useState<Array<{ id: string; count: number }>>(() => {
    const cached = getShopJson<Array<{ id: string; count: number }>>('pos_top_seller_ids', [], shopData?.shopId);
    return Array.isArray(cached) ? cached : [];
  });
  const [heldBills, setHeldBills] = useState<Array<{
    id: string;
    label: string;
    createdAt: string;
    cart: CartItem[];
    customerName: string;
    customerPhone: string;
    selectedCustomer: Customer | null;
    discountType: 'flat' | 'percent';
    discountValue: string;
    pricingMode: 'retail' | 'wholesale';
    total: number;
  }>>(() => {
    const saved = getShopJson<any[]>('pos_held_bills', [], shopData?.shopId);
    return Array.isArray(saved) ? saved : [];
  });
  const [showHeldBillsModal, setShowHeldBillsModal] = useState(false);
  const [floatingNotification, setFloatingNotification] = useState('');
  const [liveWaStatus, setLiveWaStatus] = useState<string>('DISCONNECTED');
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  // Auto-scroll and visual feedback for newly added/updated cart items
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const [lastAddedInfo, setLastAddedInfo] = useState<{ id: string; name: string; price: number; qty: number; time: number } | null>(null);
  const cartContainerRef = useRef<HTMLDivElement>(null);
  const cartBottomRef = useRef<HTMLDivElement>(null);

  const playAddSound = useCallback(() => {
    try {
      const ctx = getSharedAudioCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } catch {}
  }, []);

  // Auto-scroll to newly added product so cashier instantly sees it
  useEffect(() => {
    if (!lastAddedId) return;
    const timer = setTimeout(() => {
      const el = document.getElementById(`cart-item-${lastAddedId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (cartBottomRef.current) {
        cartBottomRef.current.scrollIntoView({ behavior: 'smooth' });
      }
    }, 40);

    const clearHighlight = setTimeout(() => {
      setLastAddedId(null);
    }, 2500);

    return () => {
      clearTimeout(timer);
      clearTimeout(clearHighlight);
    };
  }, [cart, lastAddedId]);

  useEffect(() => {
    if (!lastAddedInfo) return;
    const bannerTimer = setTimeout(() => {
      setLastAddedInfo(null);
    }, 3500);
    return () => clearTimeout(bannerTimer);
  }, [lastAddedInfo]);



  const searchInputRef = useRef<HTMLInputElement>(null);

  // Voice Search State
  const [isListening, setIsListening] = useState(false);
  const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const voiceSupported = !!SpeechRecognition;

  // Quick Add State (with Automatic Open Food Facts Lookup)
  const navigate = useNavigate();
  const [quickAddBarcode, setQuickAddBarcode] = useState('');
  const quickAddBarcodeRef = useRef('');
  const [quickAddName, setQuickAddName] = useState('');
  const [quickAddPrice, setQuickAddPrice] = useState('');
  const [quickAddPurchasePrice, setQuickAddPurchasePrice] = useState('');
  const [quickAddMrp, setQuickAddMrp] = useState('');
  const [quickAddStock, setQuickAddStock] = useState('1');
  const [quickAddBrand, setQuickAddBrand] = useState('');
  const [quickAddCategory, setQuickAddCategory] = useState('Other');
  const [quickAddSubcategory, setQuickAddSubcategory] = useState('');
  const [quickAddUnit, setQuickAddUnit] = useState('pcs');
  const [quickAddWeight, setQuickAddWeight] = useState('');
  const [quickAddPackaging, setQuickAddPackaging] = useState('');
  const [quickAddImageUrl, setQuickAddImageUrl] = useState('');
  const [quickAddSource, setQuickAddSource] = useState<string>('manual');
  const [quickAddLookupStatus, setQuickAddLookupStatus] = useState<'idle' | 'loading' | 'found' | 'not_found' | 'offline' | 'error'>('idle');
  const [quickAddLookupMessage, setQuickAddLookupMessage] = useState('');
  const [showDbSearchModal, setShowDbSearchModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | 'barcoded' | 'loose'>('all');
  const [isQuickAdding, setIsQuickAdding] = useState(false);

  // Parchi Scanner State
  const [showParchiModal, setShowParchiModal] = useState(false);
  const [isParchiScanning, setIsParchiScanning] = useState(false);
  const [parchiText, setParchiText] = useState('');

  // Checkout Success State
  const [checkoutResult, setCheckoutResult] = useState<{ 
    id: string, 
    subtotal: number,
    discountAmount: number,
    total: number, 
    taxAmount?: number,
    paymentMethod?: string,
    splitAmounts?: { cash: number, upi: number, udhar: number },
    cashTendered?: number,
    changeReturn?: number,
    items: CartItem[], 
    customerName?: string,
    customerPhone: string,
    loyaltyPointsEarned?: number,
    createdAt?: string
  } | null>(null);

  // Non-blocking toast notification on bill complete
  const [checkoutToast, setCheckoutToast] = useState<{ id: string; total: number; paymentMethod: string } | null>(null);
  const [receiptBannerPaused, setReceiptBannerPaused] = useState(false);

  // Track pending print transaction ID so React commits DOM + SVG barcode before printing
  const pendingPrintTxRef = useRef<string | null>(null);
  const checkoutLockRef = useRef<boolean>(false);

  const [lastBill, setLastBill] = useState<any>(() => getShopJson<any>('pos_last_bill', null, shopData?.shopId));

  // Custom Amount Item State (for small / unlisted items)
  const [showCustomAmountModal, setShowCustomAmountModal] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemAmount, setCustomItemAmount] = useState('');
  const [customItemQty, setCustomItemQty] = useState('1');

  // Camera Scanner State
  const [showScanner, setShowScanner] = useState(false);
  const [showScannerMenu, setShowScannerMenu] = useState(false);
  const [showPhysicalScannerReady, setShowPhysicalScannerReady] = useState(false);

  // Split Payment & Credit Limit State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [splitAmounts, setSplitAmounts] = useState({ cash: 0, upi: 0, udhar: 0 });
  const [cashTendered, setCashTendered] = useState('');
  const [cartCashReceived, setCartCashReceived] = useState('');
  const [customerAadhar, setCustomerAadhar] = useState('');
  const [customerPhoto, setCustomerPhoto] = useState('');
  const [autoRemainderToUdhar, setAutoRemainderToUdhar] = useState(true);

  // D-Mart Enterprise Pricing Mode (Retail vs Wholesale)
  const [pricingMode, setPricingMode] = useState<'retail' | 'wholesale'>('retail');

  // D-Mart Sales Return & Exchange State
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnSearchTerm, setReturnSearchTerm] = useState('');
  const [returnAllTransactions, setReturnAllTransactions] = useState<any[]>([]);
  const [returnsHistory, setReturnsHistory] = useState<SalesReturn[]>([]);
  const [selectedReturnTx, setSelectedReturnTx] = useState<any | null>(null);
  const [selectedReturnItem, setSelectedReturnItem] = useState<{
    itemIndex: number;
    id: string;
    name: string;
    purchasedQty: number;
    maxQty: number;
    price: number;
  } | null>(null);
  const [returnQty, setReturnQty] = useState('1');
  const [returnReason, setReturnReason] = useState('Customer Exchange / Surplus');
  const [returnCondition, setReturnCondition] = useState<'resellable' | 'damaged'>('resellable');
  const [returnRefundMethod, setReturnRefundMethod] = useState<'cash' | 'udhar'>('cash');
  const [returnLoading, setReturnLoading] = useState(false);
  const [lastProcessedReturn, setLastProcessedReturn] = useState<SalesReturn | null>(null);

  // D-Mart Cash Counter Shift Closing (Z-Report) State
  const [showShiftCloseModal, setShowShiftCloseModal] = useState(false);
  const [openingCash, setOpeningCash] = useState('0');
  const [denominations, setDenominations] = useState({
    d500: 0,
    d200: 0,
    d100: 0,
    d50: 0,
    d20: 0,
    d10: 0,
    coins: 0
  });
  const [shiftClosingSaving, setShiftClosingSaving] = useState(false);
  const [shiftClosedSummary, setShiftClosedSummary] = useState<any | null>(null);

  // ⚖️ Weight & Loose Item Calculator Modal State (Grams, Pav, Adha, or ₹ Amount)
  const [showWeightModal, setShowWeightModal] = useState(false);
  const [weightModalItem, setWeightModalItem] = useState<CartItem | null>(null);
  const [weightMode, setWeightMode] = useState<'weight' | 'amount'>('weight'); // 'weight' (grams) or 'amount' (₹ rupees)
  const [weightInputGrams, setWeightInputGrams] = useState<string>('250');
  const [amountInputRupees, setAmountInputRupees] = useState<string>('20');

  const buildWhatsAppBillText = (
    txId: string, 
    billTotal: number, 
    phone: string, 
    itemsList: CartItem[] = checkoutResult?.items || [], 
    discount: number = checkoutResult?.discountAmount || 0,
    paymentMode: string = 'Paid',
    custName: string = ''
  ) => {
    return formatWhatsAppBillText({
      shopName: shopData?.shopName || shopData?.name,
      shopAddress: shopData?.address,
      shopPhone: shopData?.phone,
      gstNumber: shopData?.gstNumber,
      isGstActive,
      billId: txId,
      customerName: custName,
      customerPhone: phone,
      items: itemsList,
      discountAmount: discount,
      totalAmount: Number(billTotal || 0),
      paymentMethod: paymentMode
    });
  };

  const dispatchWhatsAppBill = async (phone: string, text: string, txId: string) => {
    const cleanPh = phone.replace(/[^0-9]/g, '').slice(-10);
    if (cleanPh.length !== 10) return;

    try {
      await api.whatsapp.sendBill(cleanPh, text, txId.slice(0, 8), shopData?.shopId);
      const successMsg = `WhatsApp bill sent (+91 ${cleanPh})! ✅`;
      if (isMountedRef.current) {
        setFloatingNotification(successMsg);
      }
    } catch (err: any) {
      console.warn('WhatsApp auto-send (silent background dispatch):', err?.message);
    }
  };

  // Poll WhatsApp Bot status for live indicator (lightweight 45s poll while tab is visible)
  useEffect(() => {
    const checkWa = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const data = await api.whatsapp.status(shopData?.shopId);
        setLiveWaStatus(data.status || 'DISCONNECTED');
      } catch {
        setLiveWaStatus('DISCONNECTED');
      }
    };
    checkWa();
    const interval = setInterval(checkWa, 45000);
    return () => clearInterval(interval);
  }, [shopData?.shopId]);

  // Reset shop-scoped local state whenever active shopId switches so another shop's cache never flashes
  useEffect(() => {
    const scopedLast = getShopJson<any>('pos_last_bill', null, shopData?.shopId);
    setLastBill(scopedLast);
    const scopedCusts = getShopJson<Customer[]>('pos_customers_cache', [], shopData?.shopId);
    setCustomers(Array.isArray(scopedCusts) ? scopedCusts : []);
    const scopedProds = getShopJson<Product[]>('pos_products_cache', [], shopData?.shopId);
    setProducts(Array.isArray(scopedProds) ? scopedProds : []);
  }, [shopData?.shopId]);

  // Fetch live products for fast POS search
  useEffect(() => {
    let isMounted = true;
    const activeSid = shopData?.shopId;
    if (!activeSid) return;

    // Prune stale receipts older than 30 days to keep device memory clean
    pruneOldReceipts(30).catch(() => {});

    getCachedProductsOffline(activeSid).then(cached => {
      if (isMounted && Array.isArray(cached) && cached.length > 0) {
        setProducts(prev => prev.length === 0 ? cached : prev);
      }
    }).catch(() => {});

    const fetchProducts = async () => {
      try {
        const prods = await api.products.list();
        if (Array.isArray(prods) && isMounted) {
          setProducts(prods);
          cacheProductsOffline(prods, activeSid).catch(() => {});
        }
      } catch (err) {
        console.error('Failed to load products in POS', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchProducts();
    return () => { isMounted = false; };
  }, [shopData?.shopId]);

  // Fetch live customers for fast POS autocomplete
  useEffect(() => {
    let isMounted = true;
    const activeSid = shopData?.shopId;
    if (!activeSid) return;
    const fetchCustomers = async () => {
      try {
        const custList = await api.customers.list();
        if (Array.isArray(custList) && isMounted) {
          setCustomers(custList);
          setShopJson('pos_customers_cache', custList, activeSid);
        }
      } catch (err) {
        console.warn('Failed to load customers for POS auto-complete', err);
      }
    };
    fetchCustomers();
    return () => { isMounted = false; };
  }, [shopData?.shopId]);

  // Background fetch of recent transactions for Live Today Counter + Top-Selling 1-Click Strip
  useEffect(() => {
    let isMounted = true;
    const activeSid = shopData?.shopId;
    if (!activeSid) return;
    const timer = setTimeout(async () => {
      try {
        const recentTxs = await api.transactions.list({ limit: 300 });
        if (!Array.isArray(recentTxs) || !isMounted) return;
        const todayKey = new Date().toDateString();
        let bills = 0;
        let totalSum = 0;
        let cashSum = 0;
        let upiSum = 0;
        let udharSum = 0;
        const freqMap = new Map<string, number>();

        for (const tx of recentTxs) {
          if (!tx || tx.isDeleted) continue;
          const dt = tx.createdAt ? new Date(tx.createdAt) : null;
          if (dt && dt.toDateString() === todayKey) {
            bills += 1;
            const amt = Number(tx.totalAmount || 0);
            totalSum += amt;
            if (tx.paymentMethod === 'split' && tx.splitAmounts) {
              cashSum += Number(tx.splitAmounts.cash || 0);
              upiSum += Number(tx.splitAmounts.upi || 0);
              udharSum += Number(tx.splitAmounts.udhar || 0);
            } else if (tx.paymentMethod === 'upi') {
              upiSum += amt;
            } else if (tx.paymentMethod === 'udhar') {
              udharSum += amt;
            } else {
              cashSum += amt;
            }
          }
          if (Array.isArray(tx.items)) {
            for (const it of tx.items) {
              if (!it?.id || it?.isCustom || String(it.id).startsWith('custom_')) continue;
              freqMap.set(it.id, (freqMap.get(it.id) || 0) + 1);
            }
          }
        }

        const nextSummary = {
          date: todayKey,
          bills,
          total: Number(totalSum.toFixed(2)),
          cash: Number(cashSum.toFixed(2)),
          upi: Number(upiSum.toFixed(2)),
          udhar: Number(udharSum.toFixed(2))
        };
        const ranked = Array.from(freqMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 15)
          .map(([id, count]) => ({ id, count }));

        if (isMounted) {
          setTodaySummary(nextSummary);
          setTopSellerCounts(ranked);
          setShopJson('pos_today_summary', nextSummary, activeSid);
          setShopJson('pos_top_seller_ids', ranked, activeSid);
        }
      } catch (err) {
        console.warn('POS summary background refresh skipped:', err);
      }
    }, 350);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [shopData?.shopId]);

  // Outside click dismiss listener for customer suggestion dropdowns
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        customerDropdownRef.current && 
        !customerDropdownRef.current.contains(e.target as Node) &&
        (!modalCustomerDropdownRef.current || !modalCustomerDropdownRef.current.contains(e.target as Node))
      ) {
        setShowCustomerSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Filter customer suggestions based on name or phone
  const customerSuggestions = useMemo(() => {
    const nameTerm = customerName.trim().toLowerCase();
    const phoneTerm = cleanPhone(customerPhone);
    
    // Search when at least 1 letter in name or 2 digits in phone
    if (!nameTerm && phoneTerm.length < 2) return [];

    return customers.filter(c => {
      const cName = (c.name || '').toLowerCase();
      const cPhone = cleanPhone(c.phone || '');
      const matchName = nameTerm.length > 0 && cName.includes(nameTerm);
      const matchPhone = phoneTerm.length >= 2 && cPhone.includes(phoneTerm);
      return matchName || matchPhone;
    }).slice(0, 6);
  }, [customers, customerName, customerPhone]);

  // Auto-match existing customer when 10 digits are typed
  useEffect(() => {
    const clean = cleanPhone(customerPhone);
    if (clean.length === 10) {
      const matched = customers.find(c => cleanPhone(c.phone || '') === clean);
      if (matched) {
        setSelectedCustomer(matched);
        if (!customerName || customerName === 'New Customer') {
          setCustomerName(matched.name || '');
        }
        setShowCustomerSuggestions(false);
      }
    }
  }, [customerPhone, customers, customerName]);

  const handleSelectCustomer = (cust: Customer) => {
    setSelectedCustomer(cust);
    setCustomerName(cust.name || '');
    setCustomerPhone(cleanPhone(cust.phone || ''));
    setShowCustomerSuggestions(false);
    setRedeemPoints(false);
  };

  const handleClearCustomer = () => {
    setSelectedCustomer(null);
    setCustomerName('');
    setCustomerPhone('');
    setShowCustomerSuggestions(false);
    setRedeemPoints(false);
  };

  // O(1) lookup maps so barcode scanning & pricing stay instant even with 10,000+ products
  const { productsByIdMap, productsByCodeMap } = useMemo(() => {
    const idMap = new Map<string, Product>();
    const codeMap = new Map<string, Product>();
    for (const p of products) {
      if (p.id) idMap.set(p.id, p);
      const bc = p.barcode ? String(p.barcode).trim().toLowerCase() : '';
      const sc = (p as any).shortCode ? String((p as any).shortCode).trim().toLowerCase() : '';
      const sku = p.sku ? String(p.sku).trim().toLowerCase() : '';
      if (bc && !codeMap.has(bc)) codeMap.set(bc, p);
      if (sc && !codeMap.has(sc)) codeMap.set(sc, p);
      if (sku && !codeMap.has(sku)) codeMap.set(sku, p);
    }
    return { productsByIdMap: idMap, productsByCodeMap: codeMap };
  }, [products]);

  // Stock Warning Beep and Notification Alert
  const playWarningBeep = useCallback(() => {
    try {
      const ctx = getSharedAudioCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, ctx.currentTime);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } catch {}
  }, []);

  const triggerStockAlert = useCallback((msg: string) => {
    setStockWarning(msg);
    playWarningBeep();
  }, [playWarningBeep]);

  // Auto-dismiss stock alert after 4.5 seconds
  useEffect(() => {
    if (!stockWarning) return;
    const timer = setTimeout(() => {
      setStockWarning('');
    }, 4500);
    return () => clearTimeout(timer);
  }, [stockWarning]);

  const resolveEffectivePricing = useCallback((item: Product | CartItem, qty: number, mode: 'retail' | 'wholesale' = pricingMode) => {
    const orig = productsByIdMap.get(item.id);
    const bulkMin = Number(orig?.bulkMinQty ?? item.bulkMinQty ?? 0);
    const bulkRate = Number(orig?.bulkPrice ?? item.bulkPrice ?? 0);
    const wholesaleRate = Number(orig?.wholesalePrice ?? (item as Product).wholesalePrice ?? 0);
    const singleRate = Number(orig?.sellingPrice ?? item.sellingPrice ?? 0);

    if (bulkMin > 0 && bulkRate > 0 && qty >= bulkMin) {
      return { sellingPrice: bulkRate, rateType: 'bulk' as const };
    }
    if (mode === 'wholesale' && wholesaleRate > 0) {
      return { sellingPrice: wholesaleRate, rateType: 'wholesale' as const };
    }
    return { sellingPrice: singleRate, rateType: 'retail' as const };
  }, [products, pricingMode]);

  const addToCart = useCallback((product: Product) => {
    const isLoose = Boolean((product as any).isLoose);
    const availableStock = Number(product.stock ?? 0);

    // If packaged product and stock is 0 or less, block adding
    if (!isLoose && availableStock <= 0) {
      triggerStockAlert(`⚠️ "${product.name}" is out of stock! (Available: 0)`);
      return;
    }

    setCart(prev => {
      const existing = prev.find(item => item.id === product.id);
      if (existing) {
        if (!isLoose && existing.qty >= availableStock) {
          triggerStockAlert(`⚠️ "${product.name}" has only ${availableStock} in stock! Cannot exceed available stock.`);
          return prev;
        }
        const newQty = existing.qty + 1;
        const pricing = resolveEffectivePricing(existing, newQty);

        setLastAddedId(product.id);
        setLastAddedInfo({
          id: product.id,
          name: product.name,
          price: Number(pricing.sellingPrice || product.sellingPrice || 0),
          qty: newQty,
          time: Date.now()
        });
        playAddSound();

        return prev.map(item => 
          item.id === product.id ? { ...item, qty: newQty, sellingPrice: pricing.sellingPrice, rateType: pricing.rateType } : item
        );
      }

      const initialPricing = resolveEffectivePricing(product, 1);

      setLastAddedId(product.id);
      setLastAddedInfo({
        id: product.id,
        name: product.name,
        price: Number(initialPricing.sellingPrice || product.sellingPrice || 0),
        qty: 1,
        time: Date.now()
      });
      playAddSound();

      const itemToAdd: CartItem = {
        ...product,
        sellingPrice: initialPricing.sellingPrice,
        purchasePrice: Number(product.purchasePrice) || 0,
        mrp: Number(product.mrp || product.sellingPrice) || 0,
        qty: 1,
        rateType: initialPricing.rateType
      };
      return [...prev, itemToAdd];
    });
  }, [triggerStockAlert, resolveEffectivePricing, playAddSound]);

  // Anti-double-scan guard for hardware barcode scanners (prevents duplicate qty on single scan)
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });

  const handleBarcodeScan = useCallback((code: string): boolean => {
    // If the quick add modal is open, don't trigger another scan
    if (quickAddBarcode) return false;

    const trimmed = code.trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();

    const now = Date.now();
    // Anti-double-scan guard:
    // 1. Same barcode scanned twice within 800ms -> hardware bounce/CRLF duplicate -> ignore
    if (lastScanRef.current.code === lower && (now - lastScanRef.current.time) < 800) {
      console.log('[Scanner] Debounce blocked duplicate scan of same barcode:', lower);
      return false;
    }
    // 2. Rapid-fire scan of any barcode within 250ms -> physical impossibility -> ignore
    if ((now - lastScanRef.current.time) < 250) {
      console.log('[Scanner] Throttle blocked rapid-fire scan within 250ms');
      return false;
    }
    lastScanRef.current = { code: lower, time: now };

    // Play supermarket scanner audio beep if enabled
    const scannerBeepEnabled = (shopData as any)?.settings?.scannerBeep !== false;
    if (scannerBeepEnabled) {
      try {
        const ctx = getSharedAudioCtx();
        if (ctx) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(1750, ctx.currentTime);
          gain.gain.setValueAtTime(0.12, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.08);
        }
      } catch (e) {}
    }

    // O(1) exact match on shortCode, barcode, or sku
    const product = productsByCodeMap.get(lower);

    if (product) {
      const isLoose = Boolean((product as any).isLoose);
      const availableStock = Number(product.stock ?? 0);
      const existingInCart = cart.find(c => c.id === product.id);
      const currentQty = existingInCart ? existingInCart.qty : 0;

      if (!isLoose && (availableStock <= 0 || currentQty >= availableStock)) {
        triggerStockAlert(`⚠️ "${product.name}" has only ${availableStock} in stock! Cannot add more.`);
        setShowPhysicalScannerReady(false);
        return false;
      }

      addToCart(product);
      setShowPhysicalScannerReady(false);
      setSearchTerm('');
      if (searchInputRef.current) {
        searchInputRef.current.value = '';
      }
      return true;
    } else {
      // Product not found in local POS database -> open Quick Add modal & auto-lookup Open Food Facts
      quickAddBarcodeRef.current = code;
      setQuickAddBarcode(code);
      setQuickAddName('');
      setQuickAddPrice('');
      setQuickAddPurchasePrice('');
      setQuickAddMrp('');
      setQuickAddStock('1');
      setQuickAddBrand('');
      setQuickAddCategory('Other');
      setQuickAddSubcategory('');
      setQuickAddUnit('pcs');
      setQuickAddWeight('');
      setQuickAddPackaging('');
      setQuickAddImageUrl('');
      setQuickAddSource('manual');
      setQuickAddLookupStatus('loading');
      setQuickAddLookupMessage('Searching Food, Gym DSLD, Beauty, Household & Pet DBs...');
      setShowPhysicalScannerReady(false);
      setShowScanner(false);

      lookupProductByBarcode(code, {
        localProducts: products,
        shopId: shopData?.shopId,
        skipLocalShopCheck: true
      }).then((res) => {
        if (quickAddBarcodeRef.current !== code) return;
        if (res.status === 'found_external' && res.product) {
          const c = res.product;
          setQuickAddName(c.name || '');
          setQuickAddBrand(c.brand || '');
          setQuickAddCategory(c.category || 'Other');
          setQuickAddSubcategory(c.subcategory || '');
          setQuickAddUnit(c.unit || 'pcs');
          setQuickAddWeight(c.weight || '');
          setQuickAddPackaging(c.packaging || '');
          setQuickAddImageUrl(c.imageUrl || '');
          if (c.mrp && c.mrp > 0) setQuickAddMrp(String(c.mrp));
          setQuickAddSource(c.source || 'openfoodfacts');
          setQuickAddLookupStatus('found');
          setQuickAddLookupMessage(res.message);
        } else if (res.status === 'offline') {
          setQuickAddLookupStatus('offline');
          setQuickAddLookupMessage(res.message);
        } else if (res.status === 'not_found') {
          setQuickAddLookupStatus('not_found');
          setQuickAddLookupMessage(res.message);
        } else {
          setQuickAddLookupStatus('error');
          setQuickAddLookupMessage(res.message);
        }
      });

      return false;
    }
  }, [products, quickAddBarcode, addToCart, shopData, cart, triggerStockAlert]);

  const barcodeBufferRef = useRef('');
  const barcodeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Global barcode listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // If we are typing in an input other than search, don't capture as barcode
      const activeElement = document.activeElement;
      if ((activeElement?.tagName === 'INPUT' || activeElement?.tagName === 'TEXTAREA') && activeElement !== searchInputRef.current) {
        return;
      }

      if (e.key === 'Enter') {
        if (barcodeBufferRef.current && barcodeBufferRef.current.length >= 3) {
          console.log('[Scanner] Enter key pressed! Full barcode:', barcodeBufferRef.current);
          const scannedCode = barcodeBufferRef.current;
          barcodeBufferRef.current = '';
          if (barcodeTimeoutRef.current) {
            clearTimeout(barcodeTimeoutRef.current);
          }
          // Prevent the Enter key from triggering <Input onKeyDown> or form submission
          e.preventDefault();
          e.stopPropagation();

          handleBarcodeScan(scannedCode);
          setSearchTerm('');
          if (searchInputRef.current) {
            searchInputRef.current.value = '';
          }
        } else {
          barcodeBufferRef.current = '';
        }
      } else if (e.key.length === 1) {
        // Accumulate characters
        barcodeBufferRef.current += e.key;
        
        // Reset the timeout
        if (barcodeTimeoutRef.current) {
          clearTimeout(barcodeTimeoutRef.current);
        }
        barcodeTimeoutRef.current = setTimeout(() => {
          barcodeBufferRef.current = '';
        }, 200);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (barcodeTimeoutRef.current) {
        clearTimeout(barcodeTimeoutRef.current);
      }
    };
  }, [handleBarcodeScan]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopData?.shopId || !quickAddName.trim() || !quickAddPrice) return;

    const cleanBarcode = quickAddBarcode.trim();
    if (cleanBarcode) {
      const duplicate = products.find(
        (p) => p.barcode && p.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase()
      );
      if (duplicate) {
        addToCart(duplicate);
        quickAddBarcodeRef.current = '';
        setQuickAddBarcode('');
        return;
      }
    }

    setIsQuickAdding(true);
    try {
      const stockNum = Math.min(100000, Math.max(0, Number(quickAddStock) || 1));
      const newProduct: Product = {
        id: crypto.randomUUID(),
        name: quickAddName.trim(),
        category: quickAddCategory || 'Other',
        subcategory: quickAddSubcategory.trim(),
        brand: quickAddBrand.trim(),
        unit: quickAddUnit || 'pcs',
        weight: quickAddWeight.trim(),
        packaging: quickAddPackaging.trim(),
        source: quickAddSource || 'manual',
        barcode: cleanBarcode,
        sku: '',
        purchasePrice: Number(quickAddPurchasePrice) || 0,
        sellingPrice: Number(quickAddPrice),
        mrp: Number(quickAddMrp) || Number(quickAddPrice),
        gst: 0,
        stock: stockNum,
        minStock: 5,
        imageUrl: quickAddImageUrl || undefined,
        createdAt: new Date().toISOString()
      };

      await api.products.create(newProduct);

      // Update local POS catalog immediately so subsequent scans find it locally
      setProducts((prev) => {
        const next = [newProduct, ...prev];
        cacheProductsOffline(next, shopData.shopId).catch(() => {});
        return next;
      });

      // Immediately add to cart
      addToCart(newProduct);

      // Close modal
      quickAddBarcodeRef.current = '';
      setQuickAddBarcode('');
    } catch (error: any) {
      console.error('Error quick adding product:', error);
      alert(error?.message || 'Failed to add product');
    } finally {
      setIsQuickAdding(false);
    }
  };

  const handleParchiScan = async (file: File) => {
    setIsParchiScanning(true);
    setParchiText('AI reading handwriting from image...');
    try {
      const { data: { text } } = await Tesseract.recognize(file, 'eng');
      setParchiText(text);

      const lines = text.toLowerCase().split(/[\n,;]+/).map(l => l.trim()).filter(l => l.length > 1);
      const matchedProducts: Product[] = [];

      for (const line of lines) {
        // Strip non-alphanumeric except space
        const cleanLine = line.replace(/[^a-z0-9\s]/g, '').trim();
        if (!cleanLine) continue;

        const wordsInLine = cleanLine.split(/\s+/).filter(w => w.length > 2);
        
        // Find best match among products
        const matched = products.find(p => {
          const pName = (p.name || '').toLowerCase();
          if (pName.includes(cleanLine) || cleanLine.includes(pName)) return true;
          return wordsInLine.some(w => pName.includes(w));
        });

        if (matched && !matchedProducts.some(mp => mp.id === matched.id)) {
          matchedProducts.push(matched);
        }
      }

      if (matchedProducts.length > 0) {
        matchedProducts.forEach(p => addToCart(p));
        alert(`🎉 AI Parchi Match: Added ${matchedProducts.length} items to cart:\n${matchedProducts.map(m => `• ${m.name}`).join('\n')}`);
        setShowParchiModal(false);
      } else {
        alert(`Extracted text:\n"${text.trim() || 'No clear text detected'}"\n\nNo matching products found in inventory. You can search or add products manually.`);
      }
    } catch (err) {
      console.error('OCR Error:', err);
      alert('Failed to process image. Please try again with clear handwriting.');
    } finally {
      setIsParchiScanning(false);
      setParchiText('');
    }
  };

  const isWeightItem = (item: CartItem) => {
    return Boolean((item as any).isLoose) || 
      item.unit === 'kg' || 
      item.unit === 'gm' || 
      item.unit === 'ltr' || 
      item.unit === 'ml';
  };

  const formatQuantityDisplay = (item: CartItem) => {
    const isWeight = isWeightItem(item);
    if (!isWeight) {
      return `${item.qty} ${item.unit || 'pcs'}`;
    }
    if (item.unit === 'kg' || Boolean((item as any).isLoose)) {
      if (Math.abs(item.qty - 0.25) < 0.001) return '250 gm (Quarter)';
      if (Math.abs(item.qty - 0.5) < 0.001) return '500 gm (Half)';
      if (Math.abs(item.qty - 0.75) < 0.001) return '750 gm (Three-quarter)';
      if (Math.abs(item.qty - 0.1) < 0.001) return '100 gm';
      if (Math.abs(item.qty - 0.05) < 0.001) return '50 gm';
      if (item.qty < 1) return `${Math.round(item.qty * 1000)} gm (${item.qty} kg)`;
      return `${item.qty} kg`;
    }
    return `${item.qty} ${item.unit || ''}`;
  };

  const updateQty = (id: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === id) {
        const isLoose = isWeightItem(item);
        const maxStock = Number(item.stock ?? 999999);

        // Smart stepping for weight/loose items
        let step = delta;
        if (isLoose && Math.abs(delta) === 1) {
          if (item.qty <= 0.25 && delta < 0) {
            step = -0.1;
          } else if (item.qty <= 1) {
            step = delta > 0 ? 0.25 : -0.25;
          }
        }

        const newQty = Math.round((item.qty + step) * 1000) / 1000;

        if (delta > 0 && !isLoose && newQty > maxStock) {
          triggerStockAlert(`⚠️ "${item.name}" has only ${maxStock} in stock! Cannot add more.`);
          return item;
        }

        if (newQty <= 0) return item;

        if (delta > 0) {
          setLastAddedId(id);
          playAddSound();
          setLastAddedInfo({
            id: item.id,
            name: item.name,
            price: Number(item.sellingPrice || 0),
            qty: newQty,
            time: Date.now()
          });
        }

        const pricing = resolveEffectivePricing(item, newQty);
        return { ...item, qty: newQty, sellingPrice: pricing.sellingPrice, rateType: pricing.rateType };
      }
      return item;
    }));
  };

  const setExactQty = (id: string, newQty: number) => {
    if (isNaN(newQty) || newQty <= 0) return;
    const cleanQty = Math.round(newQty * 1000) / 1000;
    setCart(prev => prev.map(item => {
      if (item.id === id) {
        const isLoose = isWeightItem(item);
        const maxStock = Number(item.stock ?? 999999);
        if (!isLoose && cleanQty > maxStock) {
          triggerStockAlert(`⚠️ "${item.name}" has only ${maxStock} in stock! Cannot exceed available stock.`);
          return item;
        }
        const pricing = resolveEffectivePricing(item, cleanQty);
        return { ...item, qty: cleanQty, sellingPrice: pricing.sellingPrice, rateType: pricing.rateType };
      }
      return item;
    }));
  };

  const addWeightQty = (id: string, addKg: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === id) {
        const nextQty = Math.round((Number(item.qty || 0) + addKg) * 1000) / 1000;
        if (nextQty <= 0) return item;
        const pricing = resolveEffectivePricing(item, nextQty);
        setLastAddedId(id);
        playAddSound();
        setLastAddedInfo({
          id: item.id,
          name: item.name,
          price: Number(pricing.sellingPrice || item.sellingPrice || 0),
          qty: nextQty,
          time: Date.now()
        });
        return { ...item, qty: nextQty, sellingPrice: pricing.sellingPrice, rateType: pricing.rateType };
      }
      return item;
    }));
  };

  const openWeightCalculator = (item: CartItem) => {
    setWeightModalItem(item);
    setWeightMode('weight');
    const currentGrams = Math.round((Number(item.qty) || 1) * 1000);
    setWeightInputGrams(currentGrams.toString());
    const currentAmount = Math.round((Number(item.qty) || 1) * Number(item.sellingPrice || 0));
    setAmountInputRupees(currentAmount > 0 ? currentAmount.toString() : '20');
    setShowWeightModal(true);
  };

  const applyWeightCalculator = () => {
    if (!weightModalItem) return;
    let finalQty = 1;
    if (weightMode === 'weight') {
      const g = parseFloat(weightInputGrams) || 0;
      finalQty = Math.max(0.01, Math.round((g / 1000) * 1000) / 1000);
    } else {
      const amt = parseFloat(amountInputRupees) || 0;
      const rate = Number(weightModalItem.sellingPrice) || 1;
      finalQty = Math.max(0.01, Math.round((amt / rate) * 1000) / 1000);
    }
    setExactQty(weightModalItem.id, finalQty);
    setShowWeightModal(false);
    setWeightModalItem(null);
  };

  const togglePricingMode = () => {
    const nextMode = pricingMode === 'retail' ? 'wholesale' : 'retail';
    setPricingMode(nextMode);
    setCart(prev => prev.map(item => {
      const pricing = resolveEffectivePricing(item, item.qty, nextMode);
      return {
        ...item,
        sellingPrice: pricing.sellingPrice,
        rateType: pricing.rateType
      };
    }));
  };

  const openCustomAmountModal = () => {
    setCustomItemName('');
    setCustomItemAmount('');
    setCustomItemQty('1');
    setShowCustomAmountModal(true);
  };

  const handleAddCustomAmount = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const amt = Math.round((parseFloat(customItemAmount) || 0) * 100) / 100;
    const qty = Math.max(1, Math.round((parseFloat(customItemQty) || 1) * 1000) / 1000);
    if (amt <= 0) {
      alert('Please enter a valid amount greater than ₹0.');
      return;
    }
    const itemName = customItemName.trim() || `General Item (₹${amt})`;
    const customId = `custom_${
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 8)
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    }`;
    const customCartItem: CartItem = {
      id: customId,
      name: itemName,
      category: 'Miscellaneous',
      brand: '',
      unit: 'pcs',
      purchasePrice: 0,
      sellingPrice: amt,
      mrp: amt,
      gst: 0,
      stock: 999999,
      minStock: 0,
      sku: '',
      barcode: '',
      isLoose: false,
      createdAt: new Date().toISOString(),
      qty,
      rateType: 'retail',
      originalPrice: amt
    };

    setCart(prev => [...prev, customCartItem]);
    setLastAddedId(customId);
    setLastAddedInfo({ id: customId, name: itemName, price: amt, qty, time: Date.now() });
    playAddSound();
    setShowCustomAmountModal(false);
    setCustomItemName('');
    setCustomItemAmount('');
    setCustomItemQty('1');
  };

  // Open Sales Return Modal
  const openReturnModal = async () => {
    setShowReturnModal(true);
    setLastProcessedReturn(null);
    setReturnLoading(true);
    try {
      const [txs, retList] = await Promise.all([
        api.transactions.list(),
        api.salesReturns.list()
      ]);
      const custMap = new Map(customers.map((c) => [c.id, c]));
      const enriched = (Array.isArray(txs) ? txs : []).map((tx: any) => {
        const c = tx.customerId ? custMap.get(tx.customerId) : undefined;
        return c
          ? { ...tx, customerName: tx.customerName || c.name, customerPhone: tx.customerPhone || c.phone }
          : tx;
      });
      setReturnAllTransactions(enriched);
      setReturnsHistory(Array.isArray(retList) ? retList : []);
    } catch (e) {
      console.error('Failed to load transactions for return', e);
    } finally {
      setReturnLoading(false);
    }
  };

  // Submit Sales Return
  const handleProcessSalesReturn = async () => {
    if (!selectedReturnTx || !selectedReturnItem) return;
    const qtyToReturn = roundQty(parseFloat(returnQty) || 0);
    if (qtyToReturn <= 0 || qtyToReturn > selectedReturnItem.maxQty + 0.0001) {
      alert(`Please enter a valid quantity between 0.01 and ${selectedReturnItem.maxQty}.`);
      return;
    }

    if (returnRefundMethod === 'udhar' && !selectedReturnTx.customerId) {
      alert('Customer Credit (Udhar) is only available for bills linked to a registered customer. Please choose Cash Refund.');
      return;
    }

    // Re-check latest line status before calling API
    const lineStatus = getBillItemsReturnStatus(selectedReturnTx, returnsHistory)[selectedReturnItem.itemIndex];
    if (lineStatus && (lineStatus.isFullyReturned || qtyToReturn > lineStatus.remainingQty + 0.0001)) {
      alert(
        lineStatus.isFullyReturned
          ? `"${selectedReturnItem.name}" is already returned on this bill.`
          : `Only ${lineStatus.remainingQty} remaining for "${selectedReturnItem.name}" on this bill.`
      );
      return;
    }

    setReturnLoading(true);
    try {
      const refundTotal = Number((qtyToReturn * selectedReturnItem.price).toFixed(2));
      const targetProd = products.find(p => p.id === selectedReturnItem.id || p.name === selectedReturnItem.name);

      const createRes = await api.salesReturns.create({
        id: `RET-${Date.now().toString().slice(-8)}`,
        originalBillId: selectedReturnTx.id || 'TX-RET',
        customerId: selectedReturnTx.customerId,
        customerName: selectedReturnTx.customerName || 'Walk-in Customer',
        customerPhone: selectedReturnTx.customerPhone || '',
        items: [{
          itemIndex: selectedReturnItem.itemIndex,
          productId: targetProd?.id || selectedReturnItem.id,
          productName: selectedReturnItem.name,
          qty: qtyToReturn,
          purchasedQty: selectedReturnItem.purchasedQty,
          sellingPrice: selectedReturnItem.price || 0,
          refundAmount: refundTotal,
          condition: returnCondition
        }],
        totalRefund: refundTotal,
        refundMethod: returnRefundMethod === 'udhar' ? 'credit_note' : 'cash',
        reason: returnReason,
        createdAt: new Date().toISOString()
      } as any);

      const savedReturnRecord: SalesReturn = (createRes as any)?.items
        ? (createRes as SalesReturn)
        : {
            id: `RET-${Date.now().toString().slice(-8)}`,
            originalBillId: selectedReturnTx.id || 'TX-RET',
            customerId: selectedReturnTx.customerId,
            customerName: selectedReturnTx.customerName || 'Walk-in Customer',
            customerPhone: selectedReturnTx.customerPhone || '',
            items: [{
              itemIndex: selectedReturnItem.itemIndex,
              productId: targetProd?.id || selectedReturnItem.id,
              productName: selectedReturnItem.name,
              qty: qtyToReturn,
              purchasedQty: selectedReturnItem.purchasedQty,
              sellingPrice: selectedReturnItem.price || 0,
              refundAmount: refundTotal,
              condition: returnCondition
            }],
            totalRefund: refundTotal,
            refundMethod: returnRefundMethod === 'udhar' ? 'credit_note' : 'cash',
            reason: returnReason,
            createdAt: new Date().toISOString()
          };

      const serverStockRestocked = Boolean((createRes as any)?.stockRestocked);
      const su = Array.isArray((createRes as any)?.stockUpdates) ? (createRes as any).stockUpdates[0] : null;

      if (targetProd) {
        if (returnCondition === 'resellable') {
          const prevStock = su ? su.previousStock : Number(targetProd.stock || 0);
          const newStock = su ? su.newStock : roundQty(prevStock + qtyToReturn);
          if (!serverStockRestocked) {
            await api.products.update(targetProd.id, { ...targetProd, stock: newStock });
          }
          await api.stockMovements.log({
            id: crypto.randomUUID(),
            productId: targetProd.id,
            productName: targetProd.name,
            qty: qtyToReturn,
            previousStock: prevStock,
            newStock,
            type: 'return_inward',
            reason: `Return from Invoice #${selectedReturnTx.id?.slice(-8).toUpperCase()}`,
            createdAt: new Date().toISOString()
          });
        } else {
          await api.damagedGoods.create({
            id: crypto.randomUUID(),
            productId: targetProd.id,
            productName: targetProd.name,
            qty: qtyToReturn,
            costPrice: targetProd.purchasePrice || 0,
            totalLoss: (targetProd.purchasePrice || selectedReturnItem.price || 0) * qtyToReturn,
            reason: 'other',
            notes: `Customer return: ${returnReason}`,
            createdAt: new Date().toISOString()
          });
        }
      }

      const [updatedProds, updatedReturns] = await Promise.all([
        api.products.list(),
        api.salesReturns.list()
      ]);
      setProducts(Array.isArray(updatedProds) ? updatedProds : []);
      setReturnsHistory(Array.isArray(updatedReturns) ? updatedReturns : []);

      setLastProcessedReturn(savedReturnRecord);
      setSelectedReturnItem(null);
      setReturnQty('1');
    } catch (err: any) {
      try {
        const latestReturns = await api.salesReturns.list();
        setReturnsHistory(Array.isArray(latestReturns) ? latestReturns : []);
      } catch {}
      alert('Return blocked: ' + (err.message || 'Error'));
    } finally {
      setReturnLoading(false);
    }
  };

  // Open Shift Close Modal
  const openShiftCloseModal = () => {
    setShowShiftCloseModal(true);
    setShiftClosedSummary(null);
  };

  // Calculate Shift Close Numbers
  const totalCountedCash = useMemo(() => {
    return (
      (denominations.d500 * 500) +
      (denominations.d200 * 200) +
      (denominations.d100 * 100) +
      (denominations.d50 * 50) +
      (denominations.d20 * 20) +
      (denominations.d10 * 10) +
      (Number(denominations.coins) || 0)
    );
  }, [denominations]);

  const handleSaveShiftClose = async () => {
    setShiftClosingSaving(true);
    try {
      const summary: any = {
        id: crypto.randomUUID(),
        closedAt: new Date().toISOString(),
        cashierName: shopData?.name || 'Cashier',
        openingCash: parseFloat(openingCash) || 0,
        cashSales: 0,
        cashReturns: 0,
        cashExpenses: 0,
        expectedCash: totalCountedCash,
        actualCountedCash: totalCountedCash,
        discrepancy: 0,
        notes: 'End of Shift Z-Report'
      };
      await api.cashCounter.closeShift(summary);
      setShiftClosedSummary(summary);
    } catch (e: any) {
      alert('Failed to save shift closing: ' + e.message);
    } finally {
      setShiftClosingSaving(false);
    }
  };

  const removeItem = (id: string) => {
    setCart(prev => prev.filter(item => item.id !== id));
  };

  const subtotal = cart.reduce((sum, item) => sum + (Math.round((item.sellingPrice || 0) * item.qty * 100) / 100), 0);
  const tax = isGstActive 
    ? cart.reduce((sum, item) => sum + ((Math.round((item.sellingPrice || 0) * item.qty * 100) / 100) * ((item.gst || 0) / 100)), 0)
    : 0;
  
  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.id, (map.get(item.id) || 0) + Number(item.qty || 0));
    }
    return map;
  }, [cart]);

  const topSellingProducts = useMemo(() => {
    const resolved: Product[] = [];
    for (const entry of topSellerCounts) {
      const p = productsByIdMap.get(entry.id);
      if (p) resolved.push(p);
    }
    return resolved.slice(0, 12);
  }, [topSellerCounts, productsByIdMap]);

  let discountAmount = 0;
  const numDiscount = Number(discountValue) || 0;
  if (discountType === 'flat') {
    discountAmount = numDiscount;
  } else {
    discountAmount = (subtotal * numDiscount) / 100;
  }

  const matchedCustomerForCredit = useMemo(() => {
    if (selectedCustomer) {
      return customers.find(c => c.id === selectedCustomer.id) || selectedCustomer;
    }
    const clean = cleanPhone(customerPhone);
    if (clean.length === 10) {
      return customers.find(c => cleanPhone(c.phone || '') === clean) || null;
    }
    return null;
  }, [selectedCustomer, customerPhone, customers]);

  const availableLoyaltyPoints = Math.max(0, Math.floor(Number(matchedCustomerForCredit?.loyaltyPoints || 0)));
  const preLoyaltyTotal = Math.max(0, subtotal + tax - discountAmount);
  const loyaltyPointsToRedeem =
    redeemPoints && matchedCustomerForCredit && availableLoyaltyPoints > 0
      ? Math.min(availableLoyaltyPoints, Math.floor(preLoyaltyTotal))
      : 0;
  const loyaltyDiscount = loyaltyPointsToRedeem;

  const preRoundTotal = Math.max(0, preLoyaltyTotal - loyaltyDiscount);
  const roundOffAmount = roundOffEnabled
    ? Number((preRoundTotal - Math.floor(preRoundTotal)).toFixed(2))
    : 0;
  const effectiveDiscountTotal = Number((discountAmount + loyaltyDiscount + roundOffAmount).toFixed(2));
  const total = Math.max(0, Number((preRoundTotal - roundOffAmount).toFixed(2)));

  const custCreditLimit = Number(matchedCustomerForCredit?.creditLimit || 0);
  const custCurrentBalance = Number(matchedCustomerForCredit?.balance || 0);
  const remainingCreditLimit = custCreditLimit > 0
    ? Math.max(0, Number((custCreditLimit - custCurrentBalance).toFixed(2)))
    : Infinity;
  const isCreditLimitReached = Boolean(matchedCustomerForCredit && custCreditLimit > 0 && remainingCreditLimit <= 0);
  const projectedUdharAfterTotal = custCurrentBalance + total;
  const isTotalUdharOverLimit = Boolean(
    matchedCustomerForCredit && custCreditLimit > 0 && projectedUdharAfterTotal > custCreditLimit
  );

  // Smart Quick Cash Suggestions (e.g. for bill ₹2589 -> ₹2600, ₹3000, ₹5000)
  const quickCashSuggestions = useMemo(() => {
    if (total <= 0) return [];
    const suggestions: number[] = [];
    const roundedUp10 = Math.ceil(total / 10) * 10;
    const roundedUp50 = Math.ceil(total / 50) * 50;
    const roundedUp100 = Math.ceil(total / 100) * 100;
    const roundedUp500 = Math.ceil(total / 500) * 500;

    if (roundedUp10 > total) suggestions.push(roundedUp10);
    if (roundedUp50 > total && !suggestions.includes(roundedUp50)) suggestions.push(roundedUp50);
    if (roundedUp100 > total && !suggestions.includes(roundedUp100)) suggestions.push(roundedUp100);
    if (roundedUp500 > total && !suggestions.includes(roundedUp500)) suggestions.push(roundedUp500);

    const commonNotes = [100, 200, 500, 1000, 2000, 3000, 5000];
    commonNotes.forEach(note => {
      if (note > total && !suggestions.includes(note)) {
        suggestions.push(note);
      }
    });

    return suggestions.sort((a, b) => a - b).slice(0, 4);
  }, [total]);

  const handleCheckout = async (
    paymentMethod: 'cash' | 'upi' | 'udhar' | 'split' = 'cash', 
    splitAmounts?: { cash: number, upi: number, udhar: number },
    cashTenderedVal?: number,
    changeReturnVal?: number
  ) => {
    if (!shopData?.shopId || cart.length === 0 || checkoutLockRef.current) return;

    const plannedUdharDelta =
      paymentMethod === 'udhar'
        ? total
        : paymentMethod === 'split' && splitAmounts?.udhar
        ? Number(splitAmounts.udhar) || 0
        : 0;
    if (
      plannedUdharDelta > 0 &&
      matchedCustomerForCredit &&
      custCreditLimit > 0 &&
      custCurrentBalance + plannedUdharDelta > custCreditLimit
    ) {
      triggerStockAlert(
        remainingCreditLimit <= 0
          ? `🚫 Credit Limit Ended: ${matchedCustomerForCredit.name} has reached their ₹${custCreditLimit} Udhar limit (Due: ₹${custCurrentBalance.toFixed(0)}). Collect payment or bill via Cash/UPI.`
          : `🚫 Udhar Blocked: ${matchedCustomerForCredit.name}'s credit limit is ₹${custCreditLimit}. Remaining Udhar allowed: ₹${remainingCreditLimit.toFixed(0)}.`
      );
      return;
    }

    checkoutLockRef.current = true;
    setCheckoutLoading(true);

    try {
      const nowIso = new Date().toISOString();
      const txId = crypto.randomUUID();
      const cartSnapshot = [...cart];

      // Strip heavy non-billing fields (base64 imageUrl / variants) so checkout payloads are tiny (~1-2 KB)
      const slimItems = cartSnapshot.map((it) => {
        const { imageUrl: _img, variants: _vars, ...rest } = it as any;
        return rest;
      });

      let finalCustomerId = selectedCustomer?.id || null;
      let newCustomerPayload: any = undefined;
      const phoneToSend = cleanPhone(customerPhone.trim() || selectedCustomer?.phone || '');
      const nameToSend = customerName.trim() || selectedCustomer?.name || '';
      const udharDelta =
        paymentMethod === 'udhar'
          ? total
          : paymentMethod === 'split' && splitAmounts?.udhar
          ? Number(splitAmounts.udhar) || 0
          : 0;

      // 1. Resolve or prepare customer without blocking checkout on network round-trips
      if (phoneToSend) {
        if (!finalCustomerId) {
          const matchedCust = customers.find(c => cleanPhone(c.phone || '') === phoneToSend);
          if (matchedCust) {
            finalCustomerId = matchedCust.id;
          }
        }

        if (finalCustomerId) {
          const existing = customers.find(c => c.id === finalCustomerId);
          if (existing) {
            const shouldUpdateName = nameToSend && (existing.name === 'New Customer' || !existing.name);
            if (shouldUpdateName || customerAadhar || customerPhoto) {
              const updatedCust = {
                ...existing,
                name: shouldUpdateName ? nameToSend : existing.name,
                aadharNumber: customerAadhar || existing.aadharNumber,
                photoUrl: customerPhoto || existing.photoUrl
              };
              api.customers.update(finalCustomerId, updatedCust).catch(() => {});
            }
          }
        } else {
          finalCustomerId = crypto.randomUUID();
          newCustomerPayload = {
            id: finalCustomerId,
            name: nameToSend || 'New Customer',
            phone: phoneToSend,
            aadharNumber: customerAadhar || null,
            photoUrl: customerPhoto || null,
            address: '',
            balance: 0,
            createdAt: nowIso
          };
        }
      }

      // Optimistically update local customers list & Udhar balance immediately
      const earnedPtsThisBill = Math.floor(total / 100);
      if (newCustomerPayload || finalCustomerId) {
        setCustomers((prev) => {
          let next = prev;
          if (newCustomerPayload) {
            next = [...prev, { ...newCustomerPayload, balance: udharDelta, loyaltyPoints: earnedPtsThisBill } as Customer];
          } else if (finalCustomerId) {
            next = prev.map((c) =>
              c.id === finalCustomerId
                ? {
                    ...c,
                    balance: Number(c.balance || 0) + udharDelta,
                    visits: Number(c.visits || 0) + 1,
                    loyaltyPoints: Math.max(0, Number(c.loyaltyPoints || 0) - loyaltyPointsToRedeem + earnedPtsThisBill)
                  }
                : c
            );
          }
          setShopJson('pos_customers_cache', next, shopData.shopId);
          return next;
        });
      }

      // Optimistically update Live Today Counter Summary & Top Sellers
      setTodaySummary((prev) => {
        const todayKey = new Date().toDateString();
        const base = prev.date === todayKey ? prev : { date: todayKey, bills: 0, total: 0, cash: 0, upi: 0, udhar: 0 };
        let addCash = 0;
        let addUpi = 0;
        let addUdhar = 0;
        if (paymentMethod === 'split' && splitAmounts) {
          addCash = Number(splitAmounts.cash || 0);
          addUpi = Number(splitAmounts.upi || 0);
          addUdhar = Number(splitAmounts.udhar || 0);
        } else if (paymentMethod === 'upi') {
          addUpi = total;
        } else if (paymentMethod === 'udhar') {
          addUdhar = total;
        } else {
          addCash = total;
        }
        const nextSum = {
          date: todayKey,
          bills: base.bills + 1,
          total: Number((base.total + total).toFixed(2)),
          cash: Number((base.cash + addCash).toFixed(2)),
          upi: Number((base.upi + addUpi).toFixed(2)),
          udhar: Number((base.udhar + addUdhar).toFixed(2))
        };
        setShopJson('pos_today_summary', nextSum, shopData.shopId);
        return nextSum;
      });
      setTopSellerCounts((prev) => {
        const map = new Map(prev.map((x) => [x.id, x.count]));
        for (const it of slimItems) {
          if (!it?.id || it?.isCustom || String(it.id).startsWith('custom_')) continue;
          map.set(it.id, (map.get(it.id) || 0) + 1);
        }
        const next = Array.from(map.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 15)
          .map(([id, count]) => ({ id, count }));
        setShopJson('pos_top_seller_ids', next, shopData.shopId);
        return next;
      });

      // Optimistically decrement local product stock so POS inventory reflects the sale immediately
      const qtyDecMap = new Map<string, number>();
      for (const it of slimItems) {
        if (it?.id && it?.qty) {
          qtyDecMap.set(it.id, (qtyDecMap.get(it.id) || 0) + Number(it.qty));
        }
      }
      if (qtyDecMap.size > 0) {
        setProducts((prev) =>
          prev.map((p) => {
            const dec = qtyDecMap.get(p.id);
            return dec ? { ...p, stock: Number(p.stock || 0) - dec } : p;
          })
        );
      }

      // Cache full receipt in IndexedDB for instant offline access
      try {
        const fullReceiptObj = {
          id: txId,
          subtotal,
          discountAmount: effectiveDiscountTotal,
          totalAmount: total,
          taxAmount: tax,
          loyaltyPointsRedeemed: loyaltyPointsToRedeem,
          roundOffAmount,
          items: slimItems,
          paymentMethod,
          splitAmounts,
          cashTendered: cashTenderedVal,
          changeReturn: changeReturnVal,
          customerId: finalCustomerId,
          customerName: nameToSend,
          customerPhone: phoneToSend,
          shopName: shopData?.shopName || shopData?.name || 'Kirana Store',
          shopPhone: shopData?.phone || '',
          shopAddress: shopData?.address || '',
          shopGstNumber: (isGstActive && shopData?.gstNumber) ? shopData.gstNumber : '',
          createdAt: nowIso
        };
        saveReceiptOffline(txId, fullReceiptObj).catch(() => {});
      } catch {}

      // Save result for the success modal & instant auto-print BEFORE waiting on cloud network
      const billDataToSave = {
        id: txId,
        subtotal,
        discountAmount: effectiveDiscountTotal,
        total,
        taxAmount: tax,
        paymentMethod: paymentMethod,
        splitAmounts: splitAmounts,
        cashTendered: cashTenderedVal,
        changeReturn: changeReturnVal,
        items: slimItems,
        customerName: nameToSend,
        customerPhone: phoneToSend,
        loyaltyPointsEarned: Math.floor(total / 100),
        createdAt: nowIso
      };
      setLastBill(billDataToSave);
      setShopJson('pos_last_bill', billDataToSave, shopData?.shopId);

      // Queue instant thermal auto-print once React commits #receipt-template + barcode SVG
      let shouldAutoPrint = true;
      const savedHw = getShopJson<any>('hardware_settings', null, shopData?.shopId);
      if (savedHw && savedHw.autoPrintReceipt === false) {
        shouldAutoPrint = false;
      } else if (!savedHw && (shopData as any)?.settings?.autoPrintReceipt === false) {
        shouldAutoPrint = false;
      }

      pendingPrintTxRef.current = shouldAutoPrint ? txId : null;
      setReceiptBannerPaused(false);
      setCheckoutResult(billDataToSave);
      setCheckoutToast({
        id: txId,
        total,
        paymentMethod: paymentMethod === 'split' ? 'Split Pay' : paymentMethod.toUpperCase()
      });
      setTimeout(() => setCheckoutToast(null), 4500);

      if (canAccess('audio_soundbox')) {
        playSoundboxAlert(total, paymentMethod);
      }

      // Auto-send WhatsApp bill silently after configured delay if customer phone is provided (10 digits).
      const billDelay = Math.max(0, Number((shopData as any)?.settings?.billDelaySeconds ?? 5));
      if (canAccess('whatsapp_bills') && phoneToSend.length === 10) {
        const billMsg = buildWhatsAppBillText(txId, total, phoneToSend, cartSnapshot, effectiveDiscountTotal, paymentMethod, nameToSend);
        if (billDelay === 0) {
          dispatchWhatsAppBill(phoneToSend, billMsg, txId);
        } else {
          setTimeout(() => {
            dispatchWhatsAppBill(phoneToSend, billMsg, txId);
          }, billDelay * 1000);
        }
      }

      // Clear cart immediately so cashier is ready for the next customer with 0ms wait
      setCart([]);
      setCashTendered('');
      setCartCashReceived('');
      setSearchTerm('');
      setCustomerName('');
      setCustomerPhone('');
      setSelectedCustomer(null);
      setShowCustomerSuggestions(false);
      setCustomerAadhar('');
      setCustomerPhoto('');
      setDiscountValue('');
      setRoundOffEnabled(false);
      setRedeemPoints(false);
      setShowMobileCart(false);

      // Persist transaction (and any new customer) to backend in the background with automatic offline queue fallback
      api.transactions.create({
        id: txId,
        subtotal: subtotal,
        discountAmount: effectiveDiscountTotal,
        totalAmount: total,
        taxAmount: tax,
        loyaltyPointsRedeemed: loyaltyPointsToRedeem,
        roundOffAmount,
        items: slimItems,
        paymentMethod: paymentMethod,
        splitAmounts: splitAmounts,
        cashTendered: cashTenderedVal,
        changeReturn: changeReturnVal,
        customerId: finalCustomerId,
        ...(newCustomerPayload ? { newCustomer: newCustomerPayload } : {}),
        createdAt: nowIso
      }).catch((err) => {
        console.warn('Background transaction sync notice:', err);
      });
    } catch (error: any) {
      console.error('Checkout failed:', error);
      alert('Checkout failed: ' + (error?.message || 'Please try again.'));
    } finally {
      setCheckoutLoading(false);
      setTimeout(() => {
        checkoutLockRef.current = false;
      }, 200);
    }
  };

  const saveHeldBills = useCallback((next: typeof heldBills) => {
    setHeldBills(next);
    setShopJson('pos_held_bills', next, shopData?.shopId);
  }, [shopData?.shopId]);

  const handleHoldCurrentBill = useCallback(() => {
    if (cart.length === 0) {
      if (heldBills.length > 0) setShowHeldBillsModal(true);
      return;
    }
    const newHeld = {
      id: `hold_${Date.now().toString(36)}`,
      label: customerName.trim() || selectedCustomer?.name || `Counter Bill #${heldBills.length + 1}`,
      createdAt: new Date().toISOString(),
      cart: [...cart],
      customerName,
      customerPhone,
      selectedCustomer,
      discountType,
      discountValue,
      pricingMode,
      total
    };
    const next = [newHeld, ...heldBills].slice(0, 15);
    saveHeldBills(next);
    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setSelectedCustomer(null);
    setDiscountValue('');
    setCartCashReceived('');
    setFloatingNotification(`⏸️ Bill parked (${newHeld.label}) — ready for next customer`);
  }, [cart, heldBills, customerName, selectedCustomer, customerPhone, discountType, discountValue, pricingMode, total, saveHeldBills]);

  const handleResumeHeldBill = useCallback((held: (typeof heldBills)[number]) => {
    // If current cart already has items, auto-park it so zero work is lost
    let remaining = heldBills.filter((b) => b.id !== held.id);
    if (cart.length > 0) {
      remaining = [
        {
          id: `hold_${Date.now().toString(36)}`,
          label: customerName.trim() || selectedCustomer?.name || `Counter Bill #${remaining.length + 1}`,
          createdAt: new Date().toISOString(),
          cart: [...cart],
          customerName,
          customerPhone,
          selectedCustomer,
          discountType,
          discountValue,
          pricingMode,
          total
        },
        ...remaining
      ].slice(0, 15);
    }
    saveHeldBills(remaining);
    setCart(held.cart || []);
    setCustomerName(held.customerName || '');
    setCustomerPhone(held.customerPhone || '');
    setSelectedCustomer(held.selectedCustomer || null);
    setDiscountType(held.discountType || 'flat');
    setDiscountValue(held.discountValue || '');
    setPricingMode(held.pricingMode || 'retail');
    setShowHeldBillsModal(false);
    playAddSound();
  }, [heldBills, cart, customerName, selectedCustomer, customerPhone, discountType, discountValue, pricingMode, total, saveHeldBills, playAddSound]);

  // Global POS Fast-Pay & Counter Keyboard Shortcuts (F2 Hold, F4 Cash, F8 UPI, F9 Udhar, Ctrl+K Search)
  useEffect(() => {
    const onPosKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      const modalOpen = Boolean(
        quickAddBarcode ||
        showPaymentModal ||
        showCustomAmountModal ||
        showWeightModal ||
        showHeldBillsModal ||
        showDbSearchModal ||
        showReturnModal ||
        showShiftCloseModal ||
        showParchiModal ||
        showScanner ||
        checkoutResult
      );
      if (modalOpen) return;

      if (e.key === 'F2') {
        e.preventDefault();
        handleHoldCurrentBill();
      } else if (e.key === 'F4' && cart.length > 0 && !checkoutLoading) {
        e.preventDefault();
        const tendered = parseFloat(cartCashReceived) || total;
        const chg = Math.max(0, tendered - total);
        handleCheckout('cash', undefined, tendered, chg);
      } else if (e.key === 'F8' && cart.length > 0 && !checkoutLoading) {
        e.preventDefault();
        handleCheckout('upi');
      } else if (e.key === 'F9' && cart.length > 0 && !checkoutLoading) {
        e.preventDefault();
        if (isCreditLimitReached) {
          triggerStockAlert(
            `🚫 Limit Ended: ${matchedCustomerForCredit?.name}'s Udhar limit (₹${custCreditLimit}) is full. Bill via Cash or UPI.`
          );
          setSplitAmounts({ cash: total, upi: 0, udhar: 0 });
          setShowPaymentModal(true);
        } else if (isTotalUdharOverLimit) {
          const allowedUdhar = remainingCreditLimit;
          setSplitAmounts({
            cash: Math.max(0, Number((total - allowedUdhar).toFixed(2))),
            upi: 0,
            udhar: allowedUdhar
          });
          setShowPaymentModal(true);
        } else if (selectedCustomer || cleanPhone(customerPhone).length === 10) {
          handleCheckout('udhar');
        } else {
          setSplitAmounts({ cash: 0, upi: 0, udhar: total });
          setShowPaymentModal(true);
        }
      }
    };
    window.addEventListener('keydown', onPosKeyDown);
    return () => window.removeEventListener('keydown', onPosKeyDown);
  }, [
    quickAddBarcode, showPaymentModal, showCustomAmountModal, showWeightModal,
    showHeldBillsModal, showDbSearchModal, showReturnModal, showShiftCloseModal,
    showParchiModal, showScanner, checkoutResult, cart.length, checkoutLoading,
    cartCashReceived, total, selectedCustomer, customerPhone, handleHoldCurrentBill, handleCheckout
  ]);

  useEffect(() => {
    setVisibleProductLimit(60);
  }, [searchTerm, activeTab]);

  const filteredProducts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const words = term ? term.split(/\s+/).filter(Boolean) : [];

    return products.filter(p => {
      if (!term) {
        if (activeTab === 'barcoded') return !(p as any).isLoose && !!p.barcode && p.barcode.trim() !== '';
        if (activeTab === 'loose') return (p as any).isLoose || !p.barcode || p.barcode.trim() === '' || !!(p as any).shortCode;
        return true;
      }

      const pName = (p.name || '').toLowerCase();
      const pBrand = (p.brand || '').toLowerCase();
      const pCategory = (p.category || '').toLowerCase();
      const pSubcategory = (p.subcategory || '').toLowerCase();
      const pBarcode = (p.barcode || '').toLowerCase();
      const pSku = (p.sku || '').toLowerCase();
      const pShortCode = ((p as any).shortCode ? String((p as any).shortCode) : '').toLowerCase();

      if (pShortCode === term || pBarcode === term) return true;
      if (pBrand && (pBrand === term || pBrand.includes(term))) return true;

      const combined = `${pName} ${pBrand} ${pCategory} ${pSubcategory} ${pBarcode} ${pSku} ${pShortCode}`;
      return words.every(w => combined.includes(w));
    });
  }, [products, searchTerm, activeTab]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleProductLimit),
    [filteredProducts, visibleProductLimit]
  );

  // Loose Items for quick buttons strip (Sugar, Peanuts, Rice etc.)
  const looseQuickItems = useMemo(
    () =>
      products.filter(p =>
        Boolean((p as any).isLoose) ||
        Boolean((p as any).shortCode) ||
        (!p.barcode || p.barcode.trim() === '')
      ),
    [products]
  );


  const handleWhatsAppBill = () => {
    if (!requireFeature('whatsapp_bills')) return;
    if (!checkoutResult) return;
    let targetPhone = checkoutResult.customerPhone ? cleanPhone(checkoutResult.customerPhone) : '';
    if (!targetPhone || targetPhone.length !== 10) {
      const input = window.prompt('Enter customer 10-digit WhatsApp number:');
      if (!input) return;
      targetPhone = cleanPhone(input);
      if (targetPhone.length !== 10) {
        alert('Please enter a valid 10-digit mobile number.');
        return;
      }
    }
    const text = buildWhatsAppBillText(
      checkoutResult.id, 
      checkoutResult.total, 
      targetPhone, 
      checkoutResult.items, 
      checkoutResult.discountAmount, 
      'Paid',
      checkoutResult.customerName || ''
    );
    dispatchWhatsAppBill(targetPhone, text, checkoutResult.id);
  };

  const handleShareReceiptMobile = async () => {
    if (!checkoutResult) return;
    const text = buildWhatsAppBillText(
      checkoutResult.id,
      checkoutResult.total,
      checkoutResult.customerPhone || '',
      checkoutResult.items,
      checkoutResult.discountAmount,
      'Paid',
      checkoutResult.customerName || ''
    );
    const receiptUrl = `${window.location.origin}/receipt/${checkoutResult.id}`;
    const res = await shareContentMobile({
      title: `Bill #${checkoutResult.id.slice(-8).toUpperCase()}`,
      text,
      url: receiptUrl
    });
    if (res === 'copied') {
      alert('Bill details & receipt link copied to clipboard!');
    }
  };

  const handlePrintReceipt = useCallback(() => {
    const paperSpec = getConfiguredPaperSize(shopData);
    const el = document.getElementById('receipt-template');
    const title = checkoutResult?.id ? `Bill #${checkoutResult.id.slice(-8).toUpperCase()}` : 'POS Receipt';
    printReceiptElementThermal(el, paperSpec, title);
  }, [shopData, checkoutResult?.id]);

  const handleOpenLastBillForPrint = useCallback(() => {
    if (!lastBill) return;
    pendingPrintTxRef.current = lastBill.id || '__last__';
    setCheckoutResult(lastBill);
  }, [lastBill]);

  // Execute queued auto-print once #receipt-template and barcode SVG are painted in DOM
  useEffect(() => {
    if (!checkoutResult) return;
    if (pendingPrintTxRef.current !== checkoutResult.id && pendingPrintTxRef.current !== '__last__') return;

    pendingPrintTxRef.current = null;
    let rafId = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        handlePrintReceipt();
      }, 90);
    });
    return () => {
      cancelAnimationFrame(rafId);
      if (timerId) clearTimeout(timerId);
    };
  }, [checkoutResult, handlePrintReceipt]);

  // Keyboard shortcut listener when Checkout Result Card is open (Enter/P -> Print, Esc -> Close)
  useEffect(() => {
    if (!checkoutResult) return;
    const handleModalKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === 'Escape') {
        setCheckoutResult(null);
      } else if (!isTyping && (e.key === 'Enter' || e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        handlePrintReceipt();
      } else if (!isTyping && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        setCheckoutResult(null);
      }
    };
    window.addEventListener('keydown', handleModalKeyDown);
    return () => window.removeEventListener('keydown', handleModalKeyDown);
  }, [checkoutResult, handlePrintReceipt]);

  // Auto-dismiss receipt notification banner in 4.5s (pauses while hovered/focused)
  useEffect(() => {
    if (!checkoutResult || receiptBannerPaused) return;
    const timer = setTimeout(() => {
      setCheckoutResult(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [checkoutResult, receiptBannerPaused]);

  // Unified 4s auto-dismiss for floating notifications
  useEffect(() => {
    if (!floatingNotification) return;
    const timer = setTimeout(() => {
      if (isMountedRef.current) setFloatingNotification('');
    }, 4000);
    return () => clearTimeout(timer);
  }, [floatingNotification]);

  const handleVoiceSearch = () => {
    if (!requireFeature('voice_billing')) return;
    if (!voiceSupported) {
      alert("Voice search is not supported in this browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN'; // Indian English, catches Hindi words better often
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      const speechResult = event.results[0][0].transcript;
      setSearchTerm(speechResult);
      // Auto-focus the input after listening
      if (searchInputRef.current) {
        searchInputRef.current.focus();
      }
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error', event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  return (
    <div className="flex flex-col md:flex-row h-full min-h-0 gap-4 relative print:block print:h-auto print:gap-0">
      {/* Non-blocking Checkout Success Toast */}
      {!checkoutResult && checkoutToast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[9999] max-w-md w-[92%] sm:w-auto bg-slate-900/95 backdrop-blur-md text-white px-4 py-3 pb-3.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-emerald-500/40 animate-in slide-in-from-top-4 fade-in duration-300 overflow-hidden print:hidden">
          <div className="h-8 w-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div className="flex-1 min-w-0 pr-2">
            <p className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider leading-tight">
              Bill Completed #{checkoutToast.id.slice(-6).toUpperCase()}
            </p>
            <p className="text-sm font-black text-white leading-tight mt-0.5">
              ₹{checkoutToast.total.toFixed(2)} • {checkoutToast.paymentMethod}
            </p>
          </div>
          <button 
            type="button"
            onClick={() => setCheckoutToast(null)} 
            className="text-white/60 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="toast-countdown-track">
            <div key={checkoutToast.id} className="toast-countdown-fill bg-emerald-400" style={{ animationDuration: '4.5s' }} />
          </div>
        </div>
      )}

      {/* Floating Notification for WhatsApp / Hold Bill */}
      {floatingNotification && (
        <div className="fixed top-5 right-4 sm:right-5 z-[9999] max-w-sm w-[calc(100%-2rem)] sm:w-full bg-emerald-600 text-white px-4 py-3 pb-3.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-emerald-400/40 animate-in slide-in-from-top-4 fade-in duration-300 overflow-hidden print:hidden">
          <CheckCircle2 className="h-5 w-5 text-white shrink-0" />
          <div className="flex-1 text-xs sm:text-sm font-semibold">
            {floatingNotification}
          </div>
          <button onClick={() => setFloatingNotification('')} className="text-white/80 hover:text-white p-1 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
          <div className="toast-countdown-track">
            <div key={floatingNotification} className="toast-countdown-fill bg-white/90" style={{ animationDuration: '4s' }} />
          </div>
        </div>
      )}



      {/* Floating Stock Limit Warning Notification */}
      {stockWarning && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[9999] max-w-md w-[92%] sm:w-auto bg-rose-600 text-white px-4 py-3 pb-3.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-rose-400 animate-in slide-in-from-top-4 duration-200 overflow-hidden print:hidden">
          <AlertTriangle className="h-5 w-5 text-amber-300 shrink-0 animate-bounce" />
          <p className="text-xs sm:text-sm font-bold flex-1">{stockWarning}</p>
          <button 
            type="button" 
            onClick={() => setStockWarning('')} 
            className="p-1 rounded-lg hover:bg-white/20 text-white/90 active:scale-90 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="toast-countdown-track">
            <div key={stockWarning} className="toast-countdown-fill bg-amber-300" style={{ animationDuration: '4.5s' }} />
          </div>
        </div>
      )}

      {/* Checkout Success Print Bar (Clean 2-Row Toast with Auto-Close & Countdown Line) */}
      {checkoutResult && (() => {
        const modalItems = checkoutResult.items || [];
        const modalTotalMrp = modalItems.reduce((sum, it) => {
          const sp = Number(it.sellingPrice || 0);
          const mrp = Number(it.mrp || 0);
          return sum + ((mrp > sp ? mrp : sp) * Number(it.qty || 1));
        }, 0);
        const modalProductSavings = modalItems.reduce((sum, it) => {
          const sp = Number(it.sellingPrice || 0);
          const mrp = Number(it.mrp || 0);
          return sum + (mrp > sp ? (mrp - sp) * Number(it.qty || 1) : 0);
        }, 0);
        const modalBillDiscount = Number(checkoutResult.discountAmount || 0);
        const modalTotalSavings = modalProductSavings + modalBillDiscount;

        return (
          <div
            id="receipt-modal"
            onMouseEnter={() => setReceiptBannerPaused(true)}
            onMouseLeave={() => setReceiptBannerPaused(false)}
            className="toast-pause-host fixed top-4 left-1/2 -translate-x-1/2 z-[165] w-[94%] max-w-lg bg-card text-foreground px-4 pt-3.5 pb-4 rounded-2xl shadow-2xl border-2 border-emerald-500 animate-in fade-in slide-in-from-top-4 duration-200 overflow-hidden no-print print:hidden"
          >
            <div className="space-y-3">
              {/* Row 1: Crisp Title + Price Badge + Close */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div className="p-2 rounded-xl bg-emerald-500 text-white shrink-0 shadow-sm mt-0.5">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-black text-sm text-foreground whitespace-nowrap">
                        Bill #{checkoutResult.id.slice(-8).toUpperCase()} Ready
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-black whitespace-nowrap">
                        ₹{checkoutResult.total.toFixed(2)} ({(checkoutResult.paymentMethod || 'Cash').toUpperCase()})
                      </span>
                      {Number(checkoutResult.changeReturn || 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-black whitespace-nowrap">
                          Change: ₹{Number(checkoutResult.changeReturn).toFixed(2)}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground font-medium mt-1 leading-snug">
                      {modalTotalSavings > 0
                        ? `Customer saved ₹${modalTotalSavings.toFixed(2)} (${modalTotalMrp > 0 ? Math.round((modalTotalSavings / modalTotalMrp) * 100) : 0}%) • `
                        : ''}
                      Auto-closing in 4.5s • Press Enter to print
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground rounded-xl shrink-0 cursor-pointer"
                  onClick={() => setCheckoutResult(null)}
                  title="Close (Esc)"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {/* Row 2: Clean Uncrowded Action Strip */}
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  onClick={handlePrintReceipt}
                  className="h-9 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs rounded-xl font-black shadow-md cursor-pointer"
                >
                  <Printer className="h-4 w-4 mr-1.5" /> Print Bill (Enter)
                </Button>
                <Link
                  to={`/receipt/${checkoutResult.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center h-9 px-3 rounded-xl border border-border bg-muted/50 hover:bg-muted text-xs font-bold text-foreground transition-colors"
                >
                  <FileText className="h-3.5 w-3.5 mr-1" /> Receipt
                </Link>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleShareReceiptMobile}
                  className="h-9 px-3 text-xs rounded-xl font-bold border-blue-500/40 text-blue-700 dark:text-blue-300 cursor-pointer"
                  title="Share Bill via Phone Apps"
                >
                  <Share2 className="h-3.5 w-3.5 mr-1" /> Share
                </Button>
                {canAccess('whatsapp_bills') && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleWhatsAppBill}
                    className="h-9 px-3 text-xs rounded-xl font-bold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                    title="Send on WhatsApp"
                  >
                    <MessageCircle className="h-3.5 w-3.5 mr-1" /> WhatsApp
                  </Button>
                )}
              </div>
            </div>

            {/* Shrinking Auto-Close Countdown Bar */}
            <div className="toast-countdown-track bg-emerald-500/15">
              <div
                key={checkoutResult.id}
                className="toast-countdown-fill bg-emerald-500"
                style={{ animationDuration: '4.5s' }}
              />
            </div>
          </div>
        );
      })()}
      {/* Quick Add Modal with Automatic Open Food Facts Lookup */}
      {quickAddBarcode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-card/95 backdrop-blur-xl text-card-foreground p-0 rounded-2xl border border-white/10 shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-primary to-purple-600 p-5 text-white relative overflow-hidden">
              <div className="flex justify-between items-start relative z-10">
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight">New Product Scanned!</h2>
                  <p className="text-white/80 text-xs mt-0.5">
                    Barcode auto-lookup checked Open Food Facts. Review details and set your price before saving.
                  </p>
                </div>
                <Button variant="ghost" size="icon" className="text-white hover:bg-white/20 rounded-full" onClick={() => { quickAddBarcodeRef.current = ''; setQuickAddBarcode(''); }}>
                  <X className="h-5 w-5" />
                </Button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4">
              <div className="bg-primary/5 border border-primary/20 rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-primary">
                  <Barcode className="h-4 w-4" />
                  <span className="text-xs font-semibold uppercase tracking-wider">Barcode</span>
                </div>
                <span className="font-mono font-bold text-base">{quickAddBarcode}</span>
              </div>

              {/* Lookup Status Banner */}
              {quickAddLookupStatus !== 'idle' && (
                <div className={`p-3 rounded-xl border text-xs flex items-center gap-3 ${
                  quickAddLookupStatus === 'found'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 text-emerald-900 dark:text-emerald-200'
                    : quickAddLookupStatus === 'loading'
                      ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 text-indigo-800 dark:text-indigo-200'
                      : 'bg-muted border-border text-muted-foreground'
                }`}>
                  {quickAddLookupStatus === 'loading' ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  ) : quickAddImageUrl ? (
                    <img
                      src={quickAddImageUrl}
                      alt={quickAddName || 'Product'}
                      className="h-10 w-10 rounded-lg border bg-white object-contain shrink-0"
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                    />
                  ) : (
                    <Globe className="h-4 w-4 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{quickAddLookupMessage}</p>
                    {quickAddLookupStatus === 'found' && (quickAddWeight || quickAddPackaging) && (
                      <p className="text-[11px] opacity-80 mt-0.5">
                        {[quickAddBrand, quickAddCategory, quickAddWeight, quickAddPackaging].filter(Boolean).join(' • ')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleQuickAdd} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground/80">Product Name *</label>
                  <Input 
                    required
                    autoFocus
                    value={quickAddName}
                    onChange={e => setQuickAddName(e.target.value)}
                    placeholder="e.g. Parle-G 100g" 
                    className="h-10 text-sm font-semibold bg-background"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground/80">Brand</label>
                    <Input
                      value={quickAddBrand}
                      onChange={e => setQuickAddBrand(e.target.value)}
                      placeholder="e.g. Parle, Amul"
                      className="h-9 text-xs bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground/80">Category</label>
                    <Input
                      value={quickAddCategory}
                      onChange={e => setQuickAddCategory(e.target.value)}
                      placeholder="e.g. Snacks, Dairy"
                      className="h-9 text-xs bg-background"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground/80">Selling Price (₹) *</label>
                    <Input 
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      value={quickAddPrice}
                      onChange={e => setQuickAddPrice(e.target.value)}
                      placeholder="0.00" 
                      className="h-10 text-sm font-bold bg-background border-primary/50"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground/80">Purchase (₹)</label>
                    <Input 
                      type="number"
                      min="0"
                      step="0.01"
                      value={quickAddPurchasePrice}
                      onChange={e => setQuickAddPurchasePrice(e.target.value)}
                      placeholder="0.00" 
                      className="h-10 text-sm bg-background"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground/80">Stock</label>
                    <Input 
                      type="number"
                      min="0"
                      max="100000"
                      step="1"
                      value={quickAddStock}
                      onChange={e => setQuickAddStock(e.target.value)}
                      placeholder="1" 
                      className="h-10 text-sm font-bold bg-background"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/50">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const cand: ExternalProductCandidate = {
                        barcode: quickAddBarcode,
                        name: quickAddName,
                        brand: quickAddBrand,
                        category: quickAddCategory,
                        subcategory: quickAddSubcategory,
                        unit: quickAddUnit,
                        weight: quickAddWeight,
                        packaging: quickAddPackaging,
                        imageUrl: quickAddImageUrl,
                        mrp: quickAddMrp ? Number(quickAddMrp) : null,
                        source: (quickAddSource as any) || 'openfoodfacts'
                      };
                      quickAddBarcodeRef.current = '';
                      setQuickAddBarcode('');
                      navigate('/products/new', { state: { prefillCandidate: cand } });
                    }}
                    className="h-9 text-xs font-bold text-indigo-700 border-indigo-300"
                  >
                    Open Full Add Product Form
                  </Button>
                  <div className="flex gap-2 ml-auto">
                    <Button type="button" variant="outline" size="sm" className="h-9 px-4" onClick={() => { quickAddBarcodeRef.current = ''; setQuickAddBarcode(''); }}>Cancel</Button>
                    <Button type="submit" disabled={isQuickAdding} size="sm" className="h-9 px-4 font-bold bg-gradient-to-r from-primary to-purple-600 hover:opacity-90">
                      {isQuickAdding ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Plus className="h-4 w-4 mr-1.5" />}
                      Add &amp; Bill
                    </Button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Products & Search Section */}
      <div className={`flex-1 flex flex-col gap-3 min-w-0 md:h-full md:overflow-hidden print:hidden ${cart.length > 0 ? 'pb-32' : 'pb-20'} md:pb-0`}>
        {/* Sticky Search & Actions Bar for Mobile & Desktop */}
        <div className="sticky top-0 bg-background/95 backdrop-blur-md pt-0.5 pb-2 z-20">
          <div className="flex items-center gap-2">
            <div className="relative flex items-center flex-1 min-w-0">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input 
              ref={searchInputRef}
              placeholder="Search item, brand, barcode, code... (e.g. Parle, Amul, Santoor)" 
              className="pl-10 pr-28 sm:pr-36 h-11 sm:h-12 md:h-14 text-sm md:text-base shadow-xs rounded-xl sm:rounded-2xl font-medium bg-background border-border/80"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const now = Date.now();
                  // Anti-double-scan guard: if a barcode scan was recently processed within 800ms, ignore this Enter key
                  if ((now - lastScanRef.current.time) < 800) {
                    e.preventDefault();
                    e.stopPropagation();
                    setSearchTerm('');
                    if (searchInputRef.current) searchInputRef.current.value = '';
                    return;
                  }

                  const term = searchTerm.trim().toLowerCase();
                  if (!term) return;

                  // 1. Exact match on shortCode, barcode, or sku
                  const exactMatch = products.find(p => 
                    ((p as any).shortCode && String((p as any).shortCode).trim().toLowerCase() === term) ||
                    (p.barcode && p.barcode.trim().toLowerCase() === term) ||
                    (p.sku && p.sku.trim().toLowerCase() === term)
                  );

                  if (exactMatch) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleBarcodeScan(exactMatch.barcode || (exactMatch as any).shortCode || exactMatch.sku || term);
                    setSearchTerm('');
                    if (searchInputRef.current) searchInputRef.current.value = '';
                    return;
                  }

                  // 2. If exactly one product matches, add it directly
                  if (filteredProducts.length === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleBarcodeScan(filteredProducts[0].barcode || (filteredProducts[0] as any).shortCode || filteredProducts[0].sku || filteredProducts[0].name);
                    setSearchTerm('');
                    if (searchInputRef.current) searchInputRef.current.value = '';
                    return;
                  }

                  // 3. If multiple items match (e.g. brand search like "Parle"), keep them displayed so cashier picks one
                }
              }}
              autoFocus
            />
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1 sm:gap-1.5">
              <Button
                variant="outline"
                size="icon"
                title="Scan Parchi (List)"
                className="rounded-lg sm:rounded-xl shadow-2xs hover:border-blue-500/50 text-blue-600 bg-blue-50/80 dark:bg-blue-900/20 dark:text-blue-400 h-8 w-8 sm:h-9 sm:w-9"
                onClick={() => setShowParchiModal(true)}
              >
                <FileText className="h-4 w-4" />
              </Button>
              <Button
                variant="default"
                size="icon"
                title="Barcode Scanner (Staff Mode)"
                className="rounded-lg sm:rounded-xl shadow-xs text-white bg-emerald-600 hover:bg-emerald-700 h-8 w-8 sm:h-9 sm:w-9"
                onClick={() => setShowScanner(true)}
              >
                <Barcode className="h-4 w-4" />
              </Button>
              {voiceSupported && (
                <Button
                  variant="ghost"
                  size="icon"
                  className={`rounded-lg sm:rounded-xl transition-all h-8 w-8 sm:h-9 sm:w-9 relative ${
                    isListening 
                      ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 animate-pulse' 
                      : 'text-muted-foreground hover:text-primary hover:bg-muted'
                  }`}
                  onClick={handleVoiceSearch}
                  title="Voice Billing"
                >
                  <Mic className="h-4 w-4" />
                </Button>
              )}
            </div>
            </div>
            <Button
              type="button"
              onClick={openCustomAmountModal}
              className="h-11 sm:h-12 md:h-14 px-3 sm:px-4 rounded-xl sm:rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs sm:text-sm shadow-xs shrink-0 flex items-center gap-1.5 whitespace-nowrap"
              title="Add custom amount item directly to bill"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Custom ₹</span>
            </Button>
          </div>
        </div>

        {/* Category Tabs & WhatsApp Bot Live Indicator */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 scrollbar-hide flex-nowrap touch-pan-x shrink-0">
          <div className="flex gap-1.5 sm:gap-2 shrink-0">
            <Button 
              variant={activeTab === 'all' ? 'default' : 'outline'} 
              className="rounded-xl px-3 sm:px-4 h-8 text-xs font-semibold whitespace-nowrap"
              onClick={() => setActiveTab('all')}
            >
              All Items ({products.length})
            </Button>
            <Button 
              variant={activeTab === 'loose' ? 'default' : 'outline'} 
              className="rounded-xl px-3 sm:px-4 h-8 text-xs font-semibold whitespace-nowrap flex items-center gap-1.5"
              onClick={() => setActiveTab('loose')}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              Loose Items
            </Button>
            <Button 
              variant={activeTab === 'barcoded' ? 'default' : 'outline'} 
              className="rounded-xl px-3 sm:px-4 h-8 text-xs font-semibold whitespace-nowrap"
              onClick={() => setActiveTab('barcoded')}
            >
              Barcoded
            </Button>

            {/* D-Mart Rate Toggle */}
            <Button
              variant={pricingMode === 'wholesale' ? 'default' : 'outline'}
              size="sm"
              onClick={togglePricingMode}
              className={`h-8 text-xs font-bold rounded-xl px-2.5 whitespace-nowrap transition-all ${
                pricingMode === 'wholesale' 
                  ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-xs' 
                  : 'text-purple-600 border-purple-300 dark:border-purple-800 hover:bg-purple-50 dark:hover:bg-purple-950/40'
              }`}
              title="Switch between Retail and Wholesale pricing"
            >
              <BadgePercent className="h-3.5 w-3.5 mr-1" />
              {pricingMode === 'wholesale' ? '📦 Wholesale Pricing' : '🛍️ Retail Pricing'}
            </Button>

            {/* D-Mart Sales Return */}
            <Button
              variant="outline"
              size="sm"
              onClick={openReturnModal}
              className="h-8 text-xs font-semibold rounded-xl px-2.5 whitespace-nowrap hover:bg-muted text-muted-foreground hover:text-foreground"
              title="Sales Return & Defective Exchange"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1 text-orange-500" />
              Return / Exchange
            </Button>

            {/* D-Mart Shift Register */}
            <Button
              variant="outline"
              size="sm"
              onClick={openShiftCloseModal}
              className="h-8 text-xs font-semibold rounded-xl px-2.5 whitespace-nowrap hover:bg-muted text-muted-foreground hover:text-foreground"
              title="Cash Counter Shift Closing Register (Z-Report)"
            >
              <Calculator className="h-3.5 w-3.5 mr-1 text-emerald-600" />
              Shift Register
            </Button>

            {/* Search Product Database (Open Food Facts + Indian FMCG) */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowDbSearchModal(true)}
              className="h-8 text-xs font-semibold rounded-xl px-2.5 whitespace-nowrap border-indigo-300 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
              title="Search Product Database (Open Food Facts + Indian FMCG)"
            >
              <Globe className="h-3.5 w-3.5 mr-1" />
              Search Product DB
            </Button>

            {/* Held / Parked Bills Drawer */}
            <Button
              variant={heldBills.length > 0 ? 'default' : 'outline'}
              size="sm"
              onClick={() => setShowHeldBillsModal(true)}
              className={`h-8 text-xs font-bold rounded-xl px-2.5 whitespace-nowrap ${
                heldBills.length > 0
                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="View or resume parked counter bills (F2 to hold active bill)"
            >
              <Clock className="h-3.5 w-3.5 mr-1" />
              Held Bills ({heldBills.length})
            </Button>
          </div>

          <div className="shrink-0 hidden sm:block">
            {liveWaStatus === 'CONNECTED' || liveWaStatus === 'AUTHENTICATED' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700 dark:bg-green-950/80 dark:text-green-300 border border-green-300 dark:border-green-800 shadow-2xs" title="Auto WhatsApp Bot is active.">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                <Smartphone className="w-3.5 h-3.5 text-green-600 dark:text-green-400" /> WhatsApp Active
              </span>
            ) : liveWaStatus === 'DISABLED' ? (
              <Link to="/settings" className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-400 hover:bg-amber-200 transition-colors shadow-2xs" title="WhatsApp is linked, but automatic checkout billing is turned OFF in Settings.">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <Smartphone className="w-3.5 h-3.5 text-amber-600" /> Auto-Send OFF (Enable)
              </Link>
            ) : (
              <Link to="/settings" className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 transition-colors shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <Smartphone className="w-3.5 h-3.5 text-amber-600" /> Bot Offline
              </Link>
            )}
          </div>
        </div>

        {/* Live Today's Counter Summary Strip (Collapsible) */}
        <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-xl px-3 py-1.5 shadow-xs shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !showLiveCounter;
                setShowLiveCounter(next);
                setShopJson('pos_show_live_counter', next, shopData?.shopId);
              }}
              className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-indigo-200 hover:text-white cursor-pointer"
            >
              <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Today Counter</span>
              {showLiveCounter ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
            {showLiveCounter ? (
              <div className="flex items-center gap-2 sm:gap-3 text-[11px] font-bold overflow-x-auto scrollbar-hide">
                <span className="px-2 py-0.5 rounded-md bg-white/10 whitespace-nowrap">
                  Bills: <strong className="text-white">{todaySummary.bills}</strong>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-200 whitespace-nowrap">
                  Cash: ₹{todaySummary.cash.toFixed(0)}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-200 whitespace-nowrap">
                  UPI: ₹{todaySummary.upi.toFixed(0)}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 whitespace-nowrap">
                  Udhar: ₹{todaySummary.udhar.toFixed(0)}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/15 text-white whitespace-nowrap hidden sm:inline-block">
                  Total: ₹{todaySummary.total.toFixed(0)}
                </span>
              </div>
            ) : (
              <span className="text-[11px] font-bold text-emerald-300">
                {todaySummary.bills} bills • ₹{todaySummary.total.toFixed(0)}
              </span>
            )}
          </div>
        </div>

        {/* Top-Selling / Best-Seller 1-Click Bar */}
        {topSellingProducts.length > 0 && (
          <div className="bg-orange-500/10 dark:bg-orange-950/30 border border-orange-300/40 dark:border-orange-800/40 rounded-xl px-2.5 py-2 shadow-2xs shrink-0">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-orange-950 dark:text-orange-200">
                <Flame className="h-3.5 w-3.5 text-orange-500" />
                <span>Best Sellers (1-Click Add):</span>
              </div>
              <span className="text-[10px] font-semibold text-orange-700 dark:text-orange-300">
                Top {topSellingProducts.length}
              </span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide flex-nowrap touch-pan-x">
              {topSellingProducts.map(item => {
                const isOutOfStock = !Boolean((item as any).isLoose) && Number(item.stock ?? 0) <= 0;
                return (
                  <button
                    key={`top-${item.id}`}
                    type="button"
                    onClick={() => {
                      if (isOutOfStock) {
                        triggerStockAlert(`⚠️ "${item.name}" is out of stock! (Available: 0)`);
                        return;
                      }
                      addToCart(item);
                    }}
                    className={`shrink-0 flex items-center gap-1.5 border rounded-lg px-2.5 py-1 shadow-2xs transition-all active:scale-95 text-left ${
                      isOutOfStock
                        ? 'opacity-50 border-rose-300 bg-rose-50 dark:bg-rose-950/20 cursor-not-allowed'
                        : 'bg-background hover:bg-orange-100/70 dark:hover:bg-orange-900/40 border-orange-200/80 dark:border-orange-800/80 cursor-pointer'
                    }`}
                  >
                    <span className="text-xs font-semibold text-foreground truncate max-w-[115px]">{item.name}</span>
                    <span className="text-xs font-black text-primary shrink-0">₹{item.sellingPrice}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Compact Quick Loose Items Strip */}
        {looseQuickItems.length > 0 && (
          <div className="bg-amber-500/10 dark:bg-amber-950/30 border border-amber-300/40 dark:border-amber-800/40 rounded-xl p-2.5 shadow-2xs shrink-0">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950 dark:text-amber-200">
                <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                <span>⚡ Quick Items (1-Click):</span>
              </div>
              <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                {looseQuickItems.length} items
              </span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide flex-nowrap touch-pan-x">
              {looseQuickItems.slice(0, 15).map(item => {
                const isOutOfStock = !Boolean((item as any).isLoose) && Number(item.stock ?? 0) <= 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (isOutOfStock) {
                        triggerStockAlert(`⚠️ "${item.name}" is out of stock! (Available: 0)`);
                        return;
                      }
                      addToCart(item);
                    }}
                    className={`shrink-0 flex items-center gap-1.5 border rounded-lg px-2.5 py-1.5 shadow-2xs transition-all active:scale-95 group text-left ${
                      isOutOfStock 
                        ? 'opacity-50 border-rose-300 bg-rose-50 dark:bg-rose-950/20 cursor-not-allowed' 
                        : 'bg-background hover:bg-amber-100/70 dark:hover:bg-amber-900/40 border-amber-200/80 dark:border-amber-800/80'
                    }`}
                    title={isOutOfStock ? 'Out of stock' : `Click to add or enter code ${(item as any).shortCode || item.barcode || ''}`}
                  >
                    {((item as any).shortCode) && (
                      <span className="bg-amber-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded font-mono">
                        {(item as any).shortCode}
                      </span>
                    )}
                    <span className="text-xs font-semibold text-foreground truncate max-w-[110px]">{item.name}</span>
                    <span className="text-xs font-bold text-primary shrink-0">₹{item.sellingPrice}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Zepto-Style Quick-Commerce Product Cards Grid */}
        <div className="smooth-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3 md:overflow-y-auto md:flex-1 md:min-h-0 pr-0.5 pb-28 md:pb-4">
          {loading ? (
            Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-border/50 bg-card p-2 space-y-2">
                <div className="aspect-square w-full rounded-xl skeleton-shimmer" />
                <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
                <div className="h-3 w-1/2 rounded skeleton-shimmer" />
              </div>
            ))
          ) : visibleProducts.map(product => {
            const isLoose = Boolean((product as any).isLoose);
            const availableStock = Number(product.stock ?? 0);
            const isOutOfStock = !isLoose && availableStock <= 0;
            const inCartQty = cartQtyMap.get(product.id) || 0;
            const effectivePricing = resolveEffectivePricing(product, Math.max(1, inCartQty || 1));

            const handlePosAdd = () => {
              if (isOutOfStock) {
                triggerStockAlert(`⚠️ "${product.name}" is out of stock! (Available: 0)`);
                return;
              }
              addToCart(product);
            };

            return (
              <QuickCommerceProductCard
                key={product.id}
                product={product}
                mode="pos"
                displayPrice={effectivePricing.sellingPrice}
                inCartQty={inCartQty}
                onCardClick={handlePosAdd}
                onAdd={handlePosAdd}
                onDecrement={() => {
                  if (inCartQty <= 0.15 || (!Boolean((product as any).isLoose) && inCartQty <= 1)) {
                    removeItem(product.id);
                  } else {
                    updateQty(product.id, -1);
                  }
                }}
              />
            );
          })}
          {filteredProducts.length > visibleProducts.length && (
            <div className="col-span-full flex flex-col items-center justify-center py-4 gap-2">
              <p className="text-xs text-muted-foreground">
                Showing {visibleProducts.length} of {filteredProducts.length} products
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVisibleProductLimit(prev => prev + 60)}
                className="rounded-xl font-bold text-xs px-5"
              >
                Show More Products (+60)
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Floating Cart Summary - Only visible when cart has items */}
      {cart.length > 0 && (
        <div className="md:hidden fixed bottom-[calc(62px+env(safe-area-inset-bottom))] left-2 right-2 sm:left-4 sm:right-4 p-2.5 sm:p-3 bg-card/95 backdrop-blur-xl border border-border/80 rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.25)] z-40 animate-in slide-in-from-bottom-3 duration-200">
          {lastAddedInfo && (
            <div className="mb-2 px-2.5 py-1.5 bg-emerald-600 text-white text-xs font-bold rounded-xl flex items-center justify-between animate-in slide-in-from-bottom-2 shadow-xs">
              <span className="truncate">✓ Added: {lastAddedInfo.name}</span>
              <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded font-mono ml-2 shrink-0">₹{lastAddedInfo.price}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 max-w-md mx-auto">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                <ShoppingCart className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide leading-tight">
                  {cart.reduce((s, i) => s + i.qty, 0)} Items
                </p>
                <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 leading-tight">
                  ₹{total.toFixed(2)}
                </p>
              </div>
            </div>
            <Button 
              className="h-11 px-5 text-sm font-bold shadow-md bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center gap-2 active:scale-95 transition-transform"
              onClick={() => setShowMobileCart(true)}
            >
              <span>View Bill</span>
              <span className="bg-white/20 text-white text-xs px-2 py-0.5 rounded-full font-bold">
                {cart.length}
              </span>
            </Button>
          </div>
        </div>
      )}

      {/* Parchi Scanner Modal */}
      {showParchiModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-md animate-in fade-in duration-200 p-4">
          <div className="bg-card text-card-foreground p-0 rounded-2xl border shadow-2xl w-full max-w-md overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 text-white relative">
              <div className="flex justify-between items-start relative z-10">
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <FileText className="h-5 w-5" /> AI Parchi Scanner
                  </h2>
                  <p className="text-white/80 text-xs mt-1">Upload a photo of handwritten list to auto-add items.</p>
                </div>
                <Button variant="ghost" size="icon" className="text-white hover:bg-white/20 rounded-full" onClick={() => setShowParchiModal(false)}>
                  <X className="h-5 w-5" />
                </Button>
              </div>
            </div>
            
            <div className="p-6 space-y-4">
              <div className="border-2 border-dashed border-muted-foreground/30 rounded-xl p-8 flex flex-col items-center justify-center bg-muted/10">
                {isParchiScanning ? (
                  <div className="flex flex-col items-center">
                    <div className="relative">
                      <FileText className="h-16 w-16 text-blue-500 opacity-50" />
                      <div className="absolute inset-0 bg-blue-500/20 animate-pulse rounded-lg"></div>
                      {/* Scanning laser line effect */}
                      <div className="absolute left-0 right-0 h-1 bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)] animate-[scan_1.5s_ease-in-out_infinite]"></div>
                    </div>
                    <p className="mt-4 font-bold text-blue-600 animate-pulse">{parchiText || 'Reading handwriting...'}</p>
                    <p className="text-xs text-muted-foreground mt-1">Matching items with inventory</p>
                  </div>
                ) : (
                  <>
                    <Camera className="h-12 w-12 text-muted-foreground mb-3" />
                    <div className="flex flex-col gap-2 w-full max-w-[240px]">
                      <label className="cursor-pointer">
                        <input 
                          type="file" 
                          accept="image/*" 
                          capture="environment"
                          className="hidden" 
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleParchiScan(file);
                          }}
                        />
                        <span className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity">
                          <Camera className="h-4 w-4" /> Camera Capture
                        </span>
                      </label>
                      <label className="cursor-pointer">
                        <input 
                          type="file" 
                          accept="image/*" 
                          className="hidden" 
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleParchiScan(file);
                          }}
                        />
                        <span className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg border border-border bg-card text-foreground font-medium text-sm hover:bg-muted transition-colors">
                          📁 Upload Parchi Photo
                        </span>
                      </label>
                    </div>
                    <p className="text-xs text-muted-foreground mt-3 text-center">Make sure the handwriting is clear and well-lit.</p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cart Section (Sidebar on Desktop, Full Overlay on Mobile) */}
      <div className={`
        fixed inset-0 z-[120] bg-background text-foreground flex flex-col print:hidden
        md:static md:w-[430px] lg:w-[470px] xl:w-[500px] md:bg-card md:text-card-foreground md:rounded-2xl md:border md:shadow-sm md:h-full md:min-h-0 md:overflow-hidden md:z-auto shrink-0
        transition-transform duration-300 ease-in-out
        ${showMobileCart ? 'translate-y-0' : 'translate-y-full md:translate-y-0'}
      `}>
        {/* Mobile Header for Cart Overlay */}
        <div className="md:hidden px-4 py-3 border-b border-border bg-card flex items-center justify-between shadow-xs">
          <h2 className="font-bold text-xl flex items-center gap-2">
            <ShoppingCart className="h-6 w-6 text-primary" /> Current Bill ({cart.length})
          </h2>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={openCustomAmountModal}
              className="text-xs h-8 px-2 border-amber-400 text-amber-700 bg-amber-50 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-300 dark:bg-amber-950/40 flex items-center gap-1 font-bold"
            >
              <Plus className="h-3.5 w-3.5" /> Custom ₹
            </Button>
            {cart.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleHoldCurrentBill}
                className="text-xs h-8 px-2 border-indigo-400 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:border-indigo-700 dark:text-indigo-300 dark:bg-indigo-950/40 font-bold"
                title="Park / Hold bill for later (F2)"
              >
                <Clock className="h-3.5 w-3.5 mr-1" /> Hold
              </Button>
            )}
            {lastBill && (
              <Button 
                variant="outline" 
                size="sm" 
                onClick={handleOpenLastBillForPrint}
                className="text-xs h-8 border-primary/40 text-primary hover:bg-primary/10 flex items-center gap-1 font-semibold"
              >
                <Printer className="h-3.5 w-3.5" /> Last Bill
              </Button>
            )}
            <Button variant="ghost" size="icon" onClick={() => setShowMobileCart(false)} className="rounded-full bg-muted">
              <X className="h-6 w-6" />
            </Button>
          </div>
        </div>

        {/* Desktop Header */}
        <div className="hidden md:flex px-4 py-2.5 border-b bg-muted/30 rounded-t-xl items-center justify-between shrink-0">
          <h2 className="font-bold text-lg flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-primary" /> Current Bill
            {cart.length > 0 && (
              <span className="text-xs font-black bg-primary/15 text-primary px-2 py-0.5 rounded-full">
                {cart.length} {cart.length === 1 ? 'item' : 'items'}
              </span>
            )}
          </h2>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={openCustomAmountModal}
              className="text-xs h-8 px-2.5 border-amber-400 text-amber-700 bg-amber-50 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-300 dark:bg-amber-950/40 flex items-center gap-1 font-bold"
              title="Add custom amount item to bill"
            >
              <Plus className="h-3.5 w-3.5" /> Custom ₹
            </Button>
            {cart.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleHoldCurrentBill}
                className="text-xs h-8 px-2 border-indigo-400 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:border-indigo-700 dark:text-indigo-300 dark:bg-indigo-950/40 font-bold"
                title="Hold / Park bill for next customer (F2)"
              >
                <Clock className="h-3.5 w-3.5 mr-1" /> Hold (F2)
              </Button>
            )}
            {lastBill && (
              <Button 
                variant="outline" 
                size="sm" 
                onClick={handleOpenLastBillForPrint}
                className="text-xs h-8 border-primary/40 text-primary hover:bg-primary/10 flex items-center gap-1.5 font-semibold"
                title="Reprint previous bill"
              >
                <Printer className="h-3.5 w-3.5" /> Print Last Bill
              </Button>
            )}
            <Button variant="ghost" size="sm" className="h-8" onClick={() => setCart([])} disabled={cart.length === 0}>
              Clear
            </Button>
          </div>
        </div>

        {/* Live Feedback: Just Added Item Confirmation Banner */}
        {lastAddedInfo && (
          <div className="mx-3 mt-2 mb-1 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-400 dark:border-emerald-700/80 rounded-xl flex items-center justify-between text-xs animate-in slide-in-from-top-2 duration-300 shadow-xs shrink-0">
            <div className="flex items-center gap-2 overflow-hidden">
              <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-ping shrink-0" />
              <span className="font-bold text-emerald-900 dark:text-emerald-100 truncate">
                ✓ Added: <strong>{lastAddedInfo.name}</strong>
              </span>
              <span className="text-[10px] bg-emerald-600 text-white font-black px-1.5 py-0.5 rounded shrink-0">
                ₹{lastAddedInfo.price} × {lastAddedInfo.qty}
              </span>
            </div>
            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap ml-2 shrink-0">
              {cart.length} {cart.length === 1 ? 'item' : 'items'}
            </span>
          </div>
        )}

        <div ref={cartContainerRef} className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5 space-y-2.5 overscroll-contain">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-muted-foreground space-y-2 py-12">
              <ShoppingCart className="h-12 w-12 opacity-20" />
              <p>Cart is empty</p>
              <p className="text-xs">Scan a barcode to add products</p>
              <Button
                variant="outline"
                size="sm"
                onClick={openCustomAmountModal}
                className="mt-2 text-xs font-bold border-amber-400 text-amber-700 bg-amber-50 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-300 dark:bg-amber-950/40 flex items-center gap-1.5 shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Add Custom Amount (₹)
              </Button>
              {heldBills.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowHeldBillsModal(true)}
                  className="mt-1 text-xs font-bold border-indigo-400 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:border-indigo-700 dark:text-indigo-300 dark:bg-indigo-950/40 flex items-center gap-1.5 shadow-xs"
                >
                  <Clock className="h-3.5 w-3.5" /> Resume Held Bill ({heldBills.length})
                </Button>
              )}
              {lastBill && (
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={handleOpenLastBillForPrint}
                  className="mt-2 text-xs font-semibold text-primary border-primary/40 hover:bg-primary/10 flex items-center gap-1.5 shadow-xs"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Last Bill (#{String(lastBill.id || '').slice(-6).toUpperCase()})
                </Button>
              )}
              <Button variant="outline" className="mt-4 md:hidden" onClick={() => setShowMobileCart(false)}>
                Go Back to Products
              </Button>
            </div>
          ) : (
            <>
              {cart.map(item => {
                const isRecentlyAdded = lastAddedId === item.id;
                const itemIsWeight = isWeightItem(item);
                const maxStock = Number(item.stock ?? 999999);
                const isMaxStockReached = !itemIsWeight && item.qty >= maxStock;
                const origProduct = products.find(p => p.id === item.id);
                const singleUnitPrice = Number(origProduct?.sellingPrice ?? item.sellingPrice ?? 0);
                const packMinQty = Number(origProduct?.bulkMinQty ?? item.bulkMinQty ?? 0);
                const packUnitPrice = Number(origProduct?.bulkPrice ?? item.bulkPrice ?? 0);
                const hasPackDeal = packMinQty > 0 && packUnitPrice > 0;
                const isPackRateActive = hasPackDeal && item.qty >= packMinQty;
                const packTotalPrice = hasPackDeal ? Math.round(packMinQty * packUnitPrice * 100) / 100 : 0;
                const lineTotal = Math.round((item.sellingPrice || 0) * item.qty * 100) / 100;

                return (
                  <div 
                    key={item.id} 
                    id={`cart-item-${item.id}`} 
                    className={`flex flex-col border-b border-border/70 pb-2.5 gap-1.5 transition-all duration-300 ${
                      isRecentlyAdded 
                        ? 'bg-emerald-500/15 dark:bg-emerald-500/20 border-emerald-500 ring-2 ring-emerald-500/40 rounded-xl p-2 shadow-sm' 
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-bold text-[15px] leading-tight text-foreground">{item.name}</p>
                          {isRecentlyAdded && (
                            <span className="text-[10px] bg-emerald-600 text-white font-bold px-1.5 py-0.5 rounded shadow-xs animate-pulse">
                              ✨ Just Added
                            </span>
                          )}
                          {itemIsWeight && (
                            <span className="text-[10px] bg-amber-500 text-white font-black px-2 py-0.5 rounded shadow-2xs">
                              Loose Item
                            </span>
                          )}
                          {String(item.id).startsWith('custom_') && (
                            <span className="text-[10px] bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-bold px-1.5 py-0.5 rounded">
                              Custom ₹
                            </span>
                          )}
                          {isPackRateActive && (
                            <span className="text-[10px] bg-emerald-600 text-white font-black px-2 py-0.5 rounded shadow-2xs">
                              📦 Pack Deal Applied!
                            </span>
                          )}
                        </div>
                      <p className="text-foreground/80 text-xs mt-1 font-medium">
                        ₹{Number((item.sellingPrice || 0).toFixed(2))}{item.unit ? `/${item.unit}` : ''} × <strong className="text-foreground font-black text-xs bg-muted px-1.5 py-0.5 rounded">{formatQuantityDisplay(item)}</strong>
                        {isPackRateActive && singleUnitPrice > packUnitPrice && (
                          <span className="ml-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                            (instead of Single ₹{singleUnitPrice})
                          </span>
                        )}
                      </p>
                      {hasPackDeal && !isPackRateActive && (
                        <p className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">
                          💡 Buy {Math.round((packMinQty - item.qty) * 100) / 100} more → ₹{Number(packUnitPrice.toFixed(2))}/{item.unit || 'pc'} (Pack ₹{packTotalPrice})
                        </p>
                      )}
                      {isMaxStockReached && (
                        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold block mt-0.5">
                          ⚠️ Stock Limit: {maxStock}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <p className="font-black text-base text-foreground">₹{lineTotal.toFixed(2)}</p>
                      <div className="flex items-center gap-1 bg-muted rounded-xl p-1 border border-border/40">
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg active:scale-90" onClick={() => updateQty(item.id, -1)}>
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <CartQtyInput
                          value={item.qty}
                          onChangeQty={(val) => setExactQty(item.id, val)}
                          title="Click to type exact weight (kg) or quantity directly"
                        />
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          disabled={isMaxStockReached}
                          className={`h-8 w-8 rounded-lg active:scale-90 ${
                            isMaxStockReached 
                              ? 'opacity-35 cursor-not-allowed text-muted-foreground' 
                              : 'text-primary hover:bg-primary/10'
                          }`} 
                          onClick={() => updateQty(item.id, 1)}
                          title={isMaxStockReached ? `Only ${maxStock} in stock` : 'Add more'}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-rose-500 hover:bg-rose-500/10 active:scale-90" onClick={() => removeItem(item.id)}>
                          <Trash className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Cumulative Quick Add Weight Chips (+100g, +250g, +500g, +1 kg) + Direct Grams Entry */}
                  {itemIsWeight && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                      <button
                        type="button"
                        onClick={() => addWeightQty(item.id, 0.1)}
                        className="px-2.5 py-1 rounded-lg text-xs font-black border bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-600 hover:text-white hover:border-emerald-700 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700 shadow-2xs transition-all active:scale-95 cursor-pointer"
                        title="Add 100 gm to current weight"
                      >
                        +100g
                      </button>
                      <button
                        type="button"
                        onClick={() => addWeightQty(item.id, 0.25)}
                        className="px-2.5 py-1 rounded-lg text-xs font-black border bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-600 hover:text-white hover:border-emerald-700 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700 shadow-2xs transition-all active:scale-95 cursor-pointer"
                        title="Add 250 gm to current weight"
                      >
                        +250g
                      </button>
                      <button
                        type="button"
                        onClick={() => addWeightQty(item.id, 0.5)}
                        className="px-2.5 py-1 rounded-lg text-xs font-black border bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-600 hover:text-white hover:border-emerald-700 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700 shadow-2xs transition-all active:scale-95 cursor-pointer"
                        title="Add 500 gm to current weight"
                      >
                        +500g
                      </button>
                      <button
                        type="button"
                        onClick={() => addWeightQty(item.id, 1)}
                        className="px-2.5 py-1 rounded-lg text-xs font-black border bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-600 hover:text-white text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 shadow-2xs transition-all active:scale-95 cursor-pointer"
                        title="Add 1 kg to current weight (1kg → 2kg → 3kg)"
                      >
                        +1 kg
                      </button>
                      <CartGramsInput
                        currentKg={item.qty}
                        onSetGrams={(grams) => setExactQty(item.id, Math.max(0.001, Math.round((grams / 1000) * 1000) / 1000))}
                      />
                      <button
                        type="button"
                        onClick={() => openWeightCalculator(item)}
                        className="ml-auto px-2.5 py-1 rounded-lg text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-700 shadow-xs flex items-center gap-1 cursor-pointer"
                        title="Open Weight & Rupees Calculator"
                      >
                        ⚖️ ₹ Calc
                      </button>
                    </div>
                  )}

                  {/* High-Contrast Quick Pack vs Single Chips (e.g. Santoor Soap: 1 Single ₹36 vs 6 Pack ₹180) */}
                  {hasPackDeal && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                      <button
                        type="button"
                        onClick={() => setExactQty(item.id, 1)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                          item.qty === 1
                            ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 shadow-sm'
                            : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700'
                        }`}
                      >
                        1 Single (₹{singleUnitPrice})
                      </button>
                      <button
                        type="button"
                        onClick={() => setExactQty(item.id, packMinQty)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                          item.qty === packMinQty
                            ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm ring-2 ring-emerald-500/30'
                            : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700'
                        }`}
                      >
                        📦 {packMinQty} Pack (₹{packTotalPrice})
                      </button>
                      {(itemIsWeight || maxStock >= packMinQty * 2) && (
                        <button
                          type="button"
                          onClick={() => setExactQty(item.id, packMinQty * 2)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                            item.qty === packMinQty * 2
                              ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm ring-2 ring-emerald-500/30'
                              : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700'
                          }`}
                        >
                          📦 {packMinQty * 2} (2 Pack)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={cartBottomRef} className="h-1" />
          </>
          )}
        </div>

        <div className="px-3.5 py-2.5 border-t border-border bg-card md:bg-muted/10 md:rounded-b-xl space-y-2 shrink-0 pb-safe shadow-[0_-4px_10px_rgba(0,0,0,0.05)] md:shadow-none">
          {/* Customer Details Box: Name + Phone with Instant Auto-suggest */}
          {selectedCustomer ? (
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-xs text-emerald-950 dark:text-emerald-100 leading-tight flex items-center gap-1 truncate">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    {selectedCustomer.name}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono pl-4">
                    +91 {cleanPhone(selectedCustomer.phone)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {Number(selectedCustomer.balance || 0) > 0 ? (
                    <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 bg-rose-100 dark:bg-rose-950/70 px-1.5 py-0.5 rounded border border-rose-200 dark:border-rose-800">
                      Due: ₹{Number(selectedCustomer.balance).toFixed(0)}
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/50 px-1.5 py-0.5 rounded">
                      ₹0
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleClearCustomer}
                    className="text-[11px] font-semibold text-rose-500 hover:text-rose-600 hover:underline flex items-center"
                    title="Change or remove customer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Loyalty Points Redemption Toggle + Credit Limit Indicator */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-emerald-200/70 dark:border-emerald-800/70">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                  <Gift className="h-3 w-3" /> {availableLoyaltyPoints} Loyalty Pts
                </span>
                {availableLoyaltyPoints > 0 && preLoyaltyTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => setRedeemPoints(prev => !prev)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black border transition-colors cursor-pointer ${
                      redeemPoints
                        ? 'bg-indigo-600 text-white border-indigo-700 shadow-2xs'
                        : 'bg-white dark:bg-zinc-900 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 hover:bg-indigo-50'
                    }`}
                  >
                    {redeemPoints
                      ? `✓ Redeemed -₹${loyaltyDiscount}`
                      : `Redeem (-₹${Math.min(availableLoyaltyPoints, Math.floor(preLoyaltyTotal))})`}
                  </button>
                )}
              </div>

              {custCreditLimit > 0 && (
                <div className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold flex items-center justify-between gap-1.5 border ${
                  isCreditLimitReached || isTotalUdharOverLimit
                    ? 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800'
                    : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                }`}>
                  <span className="flex items-center gap-1 truncate">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    {isCreditLimitReached
                      ? `🚫 Limit Ended (₹${custCreditLimit})`
                      : isTotalUdharOverLimit
                      ? `⚠️ Limit: ₹${custCreditLimit} • Left: ₹${remainingCreditLimit.toFixed(0)} (Bill over limit)`
                      : `Limit: ₹${custCreditLimit} • Left: ₹${remainingCreditLimit.toFixed(0)}`}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div ref={customerDropdownRef} className="relative flex flex-col gap-1.5 p-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-2xs">
              <div className="flex justify-between items-center">
                <span className="text-[11px] font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1">
                  <User className="h-3 w-3 text-primary" />
                  Customer (Name / Mobile)
                </span>
                {customerPhone ? (
                  <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full font-bold ${customerPhone.length === 10 ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600'}`}>
                    {customerPhone.length}/10
                  </span>
                ) : (
                  <span className="text-[10px] text-zinc-400 font-medium">Optional</span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {/* Customer Name */}
                <div className="relative">
                  <Input 
                    placeholder="Name (e.g. Rahul)"
                    type="text"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      setShowCustomerSuggestions(true);
                    }}
                    onFocus={() => setShowCustomerSuggestions(true)}
                    className="h-8.5 text-xs bg-white text-zinc-950 font-medium border border-zinc-300 dark:border-zinc-500 focus:border-primary rounded-lg placeholder:text-zinc-400"
                  />
                </div>

                {/* Customer Mobile */}
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-zinc-500 select-none">
                    +91
                  </span>
                  <Input 
                    placeholder="10-digit Mobile"
                    type="tel"
                    maxLength={10}
                    value={customerPhone}
                    onChange={(e) => {
                      const val = cleanPhone(e.target.value);
                      setCustomerPhone(val);
                      setShowCustomerSuggestions(true);
                    }}
                    onFocus={() => setShowCustomerSuggestions(true)}
                    className="h-8.5 pl-9 text-xs bg-white text-zinc-950 font-bold border border-zinc-300 dark:border-zinc-500 focus:border-primary rounded-lg font-mono tracking-tight placeholder:text-zinc-400"
                  />
                </div>
              </div>

              {/* Suggestions Dropdown - 100% Opaque Solid Surface */}
              {showCustomerSuggestions && customerSuggestions.length > 0 && (
                <div className="absolute bottom-full left-0 right-0 z-[70] mb-2 bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 border-2 border-indigo-400/70 rounded-2xl shadow-[0_14px_38px_-6px_rgba(15,23,42,0.28)] overflow-hidden">
                  <div className="px-3 py-2 bg-indigo-50 dark:bg-indigo-950 border-b border-indigo-200/80 dark:border-indigo-800 text-[10px] font-black text-indigo-700 dark:text-indigo-300 uppercase tracking-wider flex justify-between items-center">
                    <span>Registered Customers ({customerSuggestions.length})</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] font-semibold normal-case text-indigo-600/80 dark:text-indigo-300/80">Click to select</span>
                      <button
                        type="button"
                        onClick={() => setShowCustomerSuggestions(false)}
                        className="p-0.5 rounded-md hover:bg-indigo-200/60 dark:hover:bg-indigo-800 text-indigo-700 dark:text-indigo-300 cursor-pointer"
                        title="Close suggestions"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-52 overflow-y-auto bg-white dark:bg-zinc-900">
                    {customerSuggestions.map((cust) => (
                      <button
                        key={cust.id}
                        type="button"
                        onClick={() => handleSelectCustomer(cust)}
                        className="w-full px-3 py-2.5 text-left bg-white dark:bg-zinc-900 hover:bg-indigo-50/70 dark:hover:bg-zinc-800 flex items-center justify-between transition-colors group cursor-pointer"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-bold text-xs text-zinc-900 dark:text-zinc-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-400 flex items-center gap-1.5 truncate">
                            <User className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                            <span className="truncate">{cust.name}</span>
                          </p>
                          <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5 pl-5">
                            +91 {cleanPhone(cust.phone)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          {Number(cust.balance || 0) > 0 ? (
                            <span className="text-[10px] font-black text-rose-700 bg-rose-100 dark:bg-rose-950 px-2 py-0.5 rounded-md border border-rose-300">
                              Udhar: ₹{Number(cust.balance).toFixed(0)}
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 rounded-md border border-emerald-200">
                              Clear (₹0)
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Compact Discount + Subtotal Row */}
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-semibold text-muted-foreground mr-0.5">Disc:</span>
              <Button 
                variant={discountType === 'flat' ? 'default' : 'outline'}
                onClick={() => setDiscountType('flat')}
                className="w-7 h-7 px-0 text-xs"
              >
                ₹
              </Button>
              <Button 
                variant={discountType === 'percent' ? 'default' : 'outline'}
                onClick={() => setDiscountType('percent')}
                className="w-7 h-7 px-0 text-xs"
              >
                %
              </Button>
              <Input 
                placeholder="0" 
                type="number"
                min="0"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                className="h-7 w-16 text-xs font-bold bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-50"
              />
            </div>

            <div className="text-right text-xs">
              <span className="text-muted-foreground mr-1">Subtotal:</span>
              <span className="font-bold text-foreground">₹{subtotal.toFixed(2)}</span>
              {effectiveDiscountTotal > 0 && (
                <span className="ml-1.5 text-green-600 dark:text-green-400 font-bold">
                  (-₹{effectiveDiscountTotal.toFixed(2)})
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-lg font-black">
            <div className="flex items-center gap-2">
              <span>Total</span>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setRoundOffEnabled(prev => !prev)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-black border transition-colors cursor-pointer ${
                    roundOffEnabled
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-muted/60 text-muted-foreground border-border hover:text-foreground'
                  }`}
                  title="1-Tap Round Off to whole rupee"
                >
                  {roundOffEnabled
                    ? `Rounded (-₹${roundOffAmount.toFixed(2)})`
                    : `Round ₹${Math.floor(preRoundTotal)}`}
                </button>
              )}
            </div>
            <span className="text-primary text-xl">₹{total.toFixed(2)}</span>
          </div>

          {/* Quick Cash Given & Change Helper right in Cart */}
          {cart.length > 0 && total > 0 && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-2.5 py-1.5 flex items-center gap-1.5">
              <Coins className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <div className="relative flex-1 min-w-0">
                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-500">₹</span>
                <Input
                  type="number"
                  placeholder={`Cash e.g. ${quickCashSuggestions[0] || Math.ceil(total)}`}
                  value={cartCashReceived}
                  onChange={(e) => setCartCashReceived(e.target.value)}
                  className="h-7.5 pl-5 text-xs font-black bg-white text-zinc-950 border-emerald-300 dark:border-emerald-700"
                />
              </div>
              {quickCashSuggestions.slice(0, 2).map(amt => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setCartCashReceived(amt.toString())}
                  className="text-[10px] font-bold px-2 h-7.5 rounded-lg bg-white dark:bg-card border border-emerald-400/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 shrink-0"
                >
                  ₹{amt}
                </button>
              ))}
              {parseFloat(cartCashReceived) > 0 && parseFloat(cartCashReceived) >= total && (
                <span className="text-[10px] font-black text-emerald-800 dark:text-emerald-200 bg-emerald-200/80 dark:bg-emerald-900/80 px-1.5 py-1 rounded-md shrink-0">
                  Chg: ₹{(parseFloat(cartCashReceived) - total).toFixed(0)}
                </span>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            {cart.length > 0 && (
              <div className="grid grid-cols-3 gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  disabled={checkoutLoading}
                  onClick={() => {
                    const tendered = parseFloat(cartCashReceived) || total;
                    const chg = Math.max(0, tendered - total);
                    handleCheckout('cash', undefined, tendered, chg);
                  }}
                  className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl"
                  title="Instant Cash Checkout (F4)"
                >
                  💵 Cash (F4)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={checkoutLoading}
                  onClick={() => handleCheckout('upi')}
                  className="h-9 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl"
                  title="Instant UPI Checkout (F8)"
                >
                  📱 UPI (F8)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={checkoutLoading || isCreditLimitReached}
                  onClick={() => {
                    if (isCreditLimitReached) return;
                    const maxUdharForBill = custCreditLimit > 0 ? Math.min(total, remainingCreditLimit) : total;
                    const cashRemainder = Math.max(0, Number((total - maxUdharForBill).toFixed(2)));
                    setSplitAmounts({ cash: cashRemainder, upi: 0, udhar: maxUdharForBill });
                    setCashTendered('');
                    setShowPaymentModal(true);
                  }}
                  className={`h-9 font-bold text-xs rounded-xl ${
                    isCreditLimitReached
                      ? 'border-rose-300 bg-rose-50 text-rose-600 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 opacity-75 cursor-not-allowed'
                      : 'border-amber-400 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300'
                  }`}
                  title={
                    isCreditLimitReached
                      ? `Credit limit of ₹${custCreditLimit} reached — Cash or UPI only`
                      : 'Udhar / Split Payment (F9)'
                  }
                >
                  {isCreditLimitReached ? '🚫 Limit Ended' : '📝 Udhar (F9)'}
                </Button>
              </div>
            )}
            <Button 
              className="w-full h-11 text-base font-bold shadow-md bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl active:scale-98 transition-transform" 
              disabled={cart.length === 0 || checkoutLoading}
              onClick={() => {
                setSplitAmounts({ cash: total, upi: 0, udhar: 0 });
                setCashTendered(cartCashReceived || '');
                setShowPaymentModal(true);
              }}
            >
              {checkoutLoading ? (
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              ) : (
                <IndianRupee className="mr-2 h-5 w-5" />
              )}
              {parseFloat(cartCashReceived) >= total 
                ? `Pay & Return ₹${(parseFloat(cartCashReceived) - total).toFixed(0)} Change ↵` 
                : `Pay / Split ₹${total.toFixed(2)}`}
            </Button>
          </div>
        </div>
      </div>

      {showPaymentModal && (
        <div className="fixed inset-0 z-[150] flex flex-col justify-end sm:items-center sm:justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200 p-0 sm:p-4">
          <div className="bg-card text-card-foreground p-5 sm:p-6 rounded-t-3xl sm:rounded-3xl border shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[92dvh] animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200">
            {/* Header */}
            <div className="flex justify-between items-center mb-4">
              <div>
                <h2 className="text-xl font-black text-foreground">Payment Options</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Split across Cash, UPI, or Credit (Udhar)</p>
              </div>
              <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setShowPaymentModal(false)}>
                <X className="h-5 w-5" />
              </Button>
            </div>
            
            <div className="space-y-4 overflow-y-auto pr-1 flex-1">
              {/* Total Bill Banner & 1-Click Presets */}
              <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-4 rounded-2xl shadow-md space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-semibold text-blue-100 uppercase tracking-wider block">Total Bill Amount</span>
                  <span className="text-2xl font-black">₹{total.toFixed(2)}</span>
                </div>
                {/* 1-Click Quick Presets */}
                <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-white/20">
                  <button
                    type="button"
                    onClick={() => {
                      setSplitAmounts({ cash: total, upi: 0, udhar: 0 });
                      setCashTendered(cartCashReceived || '');
                    }}
                    className="text-[11px] font-bold bg-white/20 hover:bg-white/30 text-white py-1.5 px-1 rounded-xl transition-all text-center"
                  >
                    💵 All Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSplitAmounts({ cash: 0, upi: total, udhar: 0 });
                      setCashTendered('');
                    }}
                    className="text-[11px] font-bold bg-white/20 hover:bg-white/30 text-white py-1.5 px-1 rounded-xl transition-all text-center"
                  >
                    📱 All UPI
                  </button>
                  <button
                    type="button"
                    disabled={isCreditLimitReached}
                    onClick={() => {
                      if (isCreditLimitReached) return;
                      const maxUdhar = custCreditLimit > 0 ? Math.min(total, remainingCreditLimit) : total;
                      const remCash = Math.max(0, Number((total - maxUdhar).toFixed(2)));
                      setSplitAmounts({ cash: remCash, upi: 0, udhar: maxUdhar });
                      setCashTendered('');
                    }}
                    className={`text-[11px] font-bold py-1.5 px-1 rounded-xl transition-all text-center ${
                      isCreditLimitReached
                        ? 'bg-rose-500/40 text-rose-100 cursor-not-allowed opacity-80'
                        : 'bg-white/20 hover:bg-white/30 text-white cursor-pointer'
                    }`}
                  >
                    {isCreditLimitReached
                      ? '🚫 Limit Ended'
                      : isTotalUdharOverLimit
                      ? `📝 Max Udhar ₹${remainingCreditLimit.toFixed(0)}`
                      : '📝 All Udhar'}
                  </button>
                </div>
              </div>

              {/* D-MART CASH RECEIVED & CHANGE RETURN CALCULATOR */}
              {(splitAmounts.cash > 0 || (splitAmounts.upi === 0 && splitAmounts.udhar === 0)) && (
                <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border-2 border-emerald-500/40 dark:border-emerald-700/50 rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950 dark:text-emerald-200">
                      <Coins className="h-4 w-4 text-emerald-600" />
                      <span>Cash Received / Tendered</span>
                    </div>
                    {(() => {
                      const tenderedNum = parseFloat(cashTendered) || splitAmounts.cash || 0;
                      const cashNeeded = splitAmounts.cash > 0 ? splitAmounts.cash : Math.max(0, total - splitAmounts.upi - splitAmounts.udhar);
                      const changeDue = Math.max(0, tenderedNum - cashNeeded);
                      return changeDue > 0 ? (
                        <span className="text-[11px] font-black bg-emerald-600 text-white px-2 py-0.5 rounded-full animate-pulse shadow-xs">
                          Change: ₹{changeDue.toFixed(2)}
                        </span>
                      ) : null;
                    })()}
                  </div>

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base font-bold text-zinc-500">₹</span>
                      <Input
                        type="number"
                        placeholder={`e.g. ${quickCashSuggestions[0] || total}`}
                        value={cashTendered || (splitAmounts.cash > total ? splitAmounts.cash.toString() : '')}
                        onChange={(e) => {
                          const valStr = e.target.value;
                          setCashTendered(valStr);
                          const val = parseFloat(valStr) || 0;
                          if (val > 0) {
                            const maxNeeded = Math.max(0, total - splitAmounts.upi - splitAmounts.udhar);
                            setSplitAmounts(p => ({ ...p, cash: Math.min(val, maxNeeded) }));
                          }
                        }}
                        className="pl-7 h-11 text-lg font-black bg-white text-zinc-950 border-2 border-emerald-400 dark:border-emerald-600 rounded-xl shadow-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-11 px-3 text-xs font-bold border-emerald-400 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60"
                      onClick={() => {
                        const exact = Math.max(0, total - splitAmounts.upi - splitAmounts.udhar);
                        setCashTendered(exact.toString());
                        setSplitAmounts(p => ({ ...p, cash: exact }));
                      }}
                    >
                      Exact ₹{(total - splitAmounts.upi - splitAmounts.udhar).toFixed(0)}
                    </Button>
                  </div>

                  {/* Smart Quick Cash Chips based on bill total */}
                  {quickCashSuggestions.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold text-muted-foreground mr-0.5">Quick:</span>
                      {quickCashSuggestions.map((amt) => {
                        const tenderedNum = parseFloat(cashTendered) || 0;
                        const isSelected = tenderedNum === amt;
                        return (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => {
                              setCashTendered(amt.toString());
                              const maxNeeded = Math.max(0, total - splitAmounts.upi - splitAmounts.udhar);
                              setSplitAmounts(p => ({ ...p, cash: maxNeeded }));
                            }}
                            className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all ${
                              isSelected
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                : 'bg-white dark:bg-card border-emerald-300 dark:border-emerald-800 hover:border-emerald-500 text-foreground'
                            }`}
                          >
                            ₹{amt}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Change Return Result Highlight Card */}
                  {(() => {
                    const tenderedNum = parseFloat(cashTendered) || (splitAmounts.cash > total ? splitAmounts.cash : 0);
                    const cashNeeded = Math.max(0, total - splitAmounts.upi - splitAmounts.udhar);
                    const changeDue = tenderedNum - cashNeeded;

                    if (tenderedNum >= cashNeeded && tenderedNum > 0) {
                      return (
                        <div className="p-3 bg-white dark:bg-card border-2 border-emerald-500 rounded-xl flex items-center justify-between shadow-xs">
                          <div>
                            <span className="text-[11px] font-extrabold text-muted-foreground uppercase tracking-wider block">
                              Change Due to Customer
                            </span>
                            <p className="text-3xl font-black text-emerald-600 dark:text-emerald-400 leading-tight">
                              ₹{Math.max(0, changeDue).toFixed(2)}
                            </p>
                          </div>
                          <div className="text-right text-xs text-muted-foreground space-y-0.5">
                            <p>Tendered: <strong className="text-foreground">₹{tenderedNum.toFixed(2)}</strong></p>
                            <p>Bill: <strong className="text-foreground">₹{cashNeeded.toFixed(2)}</strong></p>
                          </div>
                        </div>
                      );
                    }
                    if (tenderedNum > 0 && changeDue < 0) {
                      return (
                        <div className="p-2.5 bg-amber-100 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-xl text-xs font-bold text-amber-900 dark:text-amber-200 flex justify-between items-center">
                          <span>Short Amount Remaining:</span>
                          <span className="text-rose-600 dark:text-rose-400 font-black">₹{Math.abs(changeDue).toFixed(2)}</span>
                        </div>
                      );
                    }
                    return null;
                  })()}
                </div>
              )}
              
              {/* Customer Mobile & Name for WhatsApp & Udhar */}
              {selectedCustomer ? (
                <div className="flex flex-col gap-1.5 bg-emerald-50/70 dark:bg-emerald-950/40 p-3 rounded-2xl border border-emerald-200 dark:border-emerald-800">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                      <UserCheck className="h-4 w-4 text-emerald-600" />
                      Customer: {selectedCustomer.name}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearCustomer}
                      className="text-[11px] font-semibold text-rose-500 hover:underline flex items-center gap-0.5"
                    >
                      <X className="h-3 w-3" /> Change
                    </button>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-mono text-emerald-700 dark:text-emerald-300">
                      +91 {cleanPhone(selectedCustomer.phone)}
                    </span>
                    {Number(matchedCustomerForCredit?.balance || 0) > 0 ? (
                      <span className="font-bold text-rose-600">
                        Previous Udhar: ₹{Number(matchedCustomerForCredit?.balance || 0).toFixed(2)}
                      </span>
                    ) : (
                      <span className="font-medium text-emerald-600">All Cleared</span>
                    )}
                  </div>
                  {custCreditLimit > 0 && (
                    <div className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border flex items-center justify-between ${
                      isCreditLimitReached
                        ? 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800'
                        : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                    }`}>
                      <span>Credit Limit: ₹{custCreditLimit.toFixed(0)}</span>
                      <span>{isCreditLimitReached ? '🚫 Limit Ended (₹0 left)' : `Remaining: ₹${remainingCreditLimit.toFixed(0)}`}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div ref={modalCustomerDropdownRef} className="relative flex flex-col gap-2 bg-muted/40 p-3 rounded-2xl border border-border">
                  <div className="flex justify-between items-center">
                    <Label className="text-xs font-bold text-foreground">
                      Customer Details {splitAmounts.udhar > 0 ? <span className="text-red-500 font-extrabold">* (Required for Udhar)</span> : '(Name & WhatsApp)'}
                    </Label>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${customerPhone.length === 10 ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300 font-bold' : 'text-muted-foreground'}`}>
                      {customerPhone.length}/10
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Input 
                      type="text" 
                      placeholder="Name (e.g. Rahul)"
                      value={customerName} 
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        setShowCustomerSuggestions(true);
                      }}
                      onFocus={() => setShowCustomerSuggestions(true)}
                      className="h-10 text-xs sm:text-sm bg-white text-zinc-950 font-medium border-2 border-zinc-300 dark:border-zinc-400 rounded-xl placeholder:text-zinc-400"
                    />

                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-500 select-none">
                        +91
                      </span>
                      <Input 
                        type="tel" 
                        placeholder="10-digit Mobile"
                        maxLength={10}
                        value={customerPhone} 
                        onChange={(e) => {
                          const val = cleanPhone(e.target.value);
                          setCustomerPhone(val);
                          setShowCustomerSuggestions(true);
                        }}
                        onFocus={() => setShowCustomerSuggestions(true)}
                        className={`h-10 pl-10 font-mono text-xs sm:text-sm bg-white text-zinc-950 font-bold border-2 border-zinc-300 dark:border-zinc-400 rounded-xl placeholder:text-zinc-400 ${splitAmounts.udhar > 0 && !customerPhone ? 'border-red-500 ring-2 ring-red-500/20' : ''}`}
                      />
                    </div>
                  </div>

                  {/* Modal suggestions dropdown */}
                  {showCustomerSuggestions && customerSuggestions.length > 0 && (
                    <div className="absolute top-full left-0 right-0 z-[70] mt-1.5 bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 border-2 border-indigo-400/70 rounded-xl shadow-[0_14px_38px_-6px_rgba(15,23,42,0.28)] overflow-hidden">
                      <div className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-950 border-b border-indigo-200/80 dark:border-indigo-800 text-[10px] font-black text-indigo-700 dark:text-indigo-300 uppercase tracking-wider flex justify-between items-center">
                        <span>Registered Customers ({customerSuggestions.length})</span>
                        <button
                          type="button"
                          onClick={() => setShowCustomerSuggestions(false)}
                          className="p-0.5 rounded hover:bg-indigo-200/60 dark:hover:bg-indigo-800 text-indigo-700 dark:text-indigo-300 cursor-pointer"
                          title="Close suggestions"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-48 overflow-y-auto bg-white dark:bg-zinc-900">
                        {customerSuggestions.map((cust) => (
                          <button
                            key={cust.id}
                            type="button"
                            onClick={() => handleSelectCustomer(cust)}
                            className="w-full px-3 py-2 text-left bg-white dark:bg-zinc-900 hover:bg-indigo-50/70 dark:hover:bg-zinc-800 flex items-center justify-between transition-colors group cursor-pointer"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="font-bold text-xs text-zinc-900 dark:text-zinc-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-400 truncate">
                                {cust.name}
                              </p>
                              <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                                +91 {cleanPhone(cust.phone)}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              {Number(cust.balance || 0) > 0 ? (
                                <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                                  Udhar: ₹{Number(cust.balance).toFixed(2)}
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                  Clear
                                </span>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Auto remainder checkbox */}
              <div className="flex items-center justify-between p-2.5 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300/60 dark:border-amber-800/60 rounded-xl text-xs">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="font-bold text-amber-950 dark:text-amber-200">
                    Auto-allocate remaining balance to Udhar
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={autoRemainderToUdhar}
                  onChange={(e) => setAutoRemainderToUdhar(e.target.checked)}
                  className="h-4 w-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                />
              </div>

              {/* Split Inputs */}
              <div className="space-y-3">
                {/* Cash Input */}
                <div className="flex items-center gap-2">
                  <Label className="w-16 font-bold text-sm text-foreground">Cash:</Label>
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground font-bold">₹</span>
                    <Input 
                      type="number" 
                      step="0.01"
                      placeholder="0.00"
                      value={splitAmounts.cash || ''} 
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        if (autoRemainderToUdhar && !isCreditLimitReached) {
                          const rem = Math.max(0, Number((total - val - splitAmounts.upi).toFixed(2)));
                          const cappedUdhar = custCreditLimit > 0 ? Math.min(rem, remainingCreditLimit) : rem;
                          setSplitAmounts({ cash: val, upi: splitAmounts.upi, udhar: cappedUdhar });
                        } else {
                          setSplitAmounts(p => ({ ...p, cash: val }));
                        }
                      }}
                      className="pl-7 font-black text-lg h-11 bg-background"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs h-11 px-2.5 shrink-0"
                    title="Allocate remaining to cash"
                    onClick={() => {
                      const rem = Math.max(0, Number((total - splitAmounts.upi - splitAmounts.udhar).toFixed(2)));
                      setSplitAmounts(p => ({ ...p, cash: rem }));
                    }}
                  >
                    Balance
                  </Button>
                </div>

                {/* UPI Input */}
                <div className="flex items-center gap-2">
                  <Label className="w-16 font-bold text-sm text-foreground">UPI:</Label>
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground font-bold">₹</span>
                    <Input 
                      type="number" 
                      step="0.01"
                      placeholder="0.00"
                      value={splitAmounts.upi || ''} 
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        if (autoRemainderToUdhar && !isCreditLimitReached) {
                          const rem = Math.max(0, Number((total - splitAmounts.cash - val).toFixed(2)));
                          const cappedUdhar = custCreditLimit > 0 ? Math.min(rem, remainingCreditLimit) : rem;
                          setSplitAmounts({ cash: splitAmounts.cash, upi: val, udhar: cappedUdhar });
                        } else {
                          setSplitAmounts(p => ({ ...p, upi: val }));
                        }
                      }}
                      className="pl-7 font-black text-lg h-11 bg-background"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs h-11 px-2.5 shrink-0"
                    title="Allocate remaining to UPI"
                    onClick={() => {
                      const rem = Math.max(0, Number((total - splitAmounts.cash - splitAmounts.udhar).toFixed(2)));
                      setSplitAmounts(p => ({ ...p, upi: rem }));
                    }}
                  >
                    Balance
                  </Button>
                </div>

                {/* On-screen Live UPI Payment QR for Counter Customers */}
                {splitAmounts.upi > 0 && (() => {
                  const rawUpiId = String((shopData as any)?.upiId || (shopData as any)?.settings?.upiId || '').trim();
                  const phoneDigits = String(shopData?.phone || '').replace(/\D/g, '').slice(-10);
                  const effectiveUpiId = rawUpiId || (phoneDigits ? `${phoneDigits}@upi` : '');
                  const merchantName = String(shopData?.shopName || shopData?.name || 'Kirana Store').trim();

                  if (!effectiveUpiId) {
                    return (
                      <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl text-xs text-amber-900 dark:text-amber-200">
                        <p className="font-bold">⚠️ UPI ID is not configured.</p>
                        <p className="text-[11px] mt-0.5">Please add your UPI ID in <strong>Settings → Store Profile</strong> to enable instant QR codes.</p>
                      </div>
                    );
                  }

                  const upiQrUri = `upi://pay?pa=${encodeURIComponent(effectiveUpiId)}&pn=${encodeURIComponent(merchantName)}&am=${splitAmounts.upi.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Bill POS')}`;

                  return (
                    <div className="bg-gradient-to-b from-indigo-50/90 to-blue-50/90 dark:from-indigo-950/40 dark:to-blue-950/40 border-2 border-indigo-400 dark:border-indigo-600 rounded-2xl p-4 flex flex-col items-center justify-center text-center shadow-sm animate-in zoom-in-95 duration-200">
                      <div className="flex items-center gap-1.5 mb-2">
                        <Smartphone className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        <span className="text-xs font-black text-indigo-950 dark:text-indigo-200 uppercase tracking-wide">
                          Customer Scan &amp; Pay via UPI
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded-2xl shadow-md border-2 border-indigo-200 dark:border-zinc-700">
                        <QRCodeSVG
                          value={upiQrUri}
                          size={155}
                          level="M"
                          includeMargin={false}
                        />
                      </div>
                      <p className="text-2xl font-black text-indigo-900 dark:text-indigo-100 mt-2">
                        ₹{splitAmounts.upi.toFixed(2)}
                      </p>
                      <p className="text-[11px] font-semibold text-muted-foreground mt-0.5">
                        Scan with GPay • PhonePe • Paytm • BHIM
                      </p>
                      <p className="text-[10px] font-mono text-zinc-500 mt-0.5">
                        UPI ID: {effectiveUpiId}
                      </p>
                    </div>
                  );
                })()}

                {/* Udhar Input */}
                <div className="flex items-center gap-2">
                  <Label className="w-16 font-bold text-sm text-orange-600 dark:text-orange-400">Udhar:</Label>
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground font-bold">₹</span>
                    <Input 
                      type="number" 
                      step="0.01"
                      min="0"
                      max={custCreditLimit > 0 ? remainingCreditLimit : undefined}
                      disabled={isCreditLimitReached}
                      placeholder={isCreditLimitReached ? 'Limit Ended' : '0.00'}
                      value={splitAmounts.udhar || ''} 
                      onChange={(e) => {
                        const raw = Math.max(0, parseFloat(e.target.value) || 0);
                        setSplitAmounts(p => ({ ...p, udhar: raw }));
                      }}
                      className={`pl-7 font-black text-lg h-11 bg-background border-orange-300 dark:border-orange-800 text-orange-600 dark:text-orange-400 ${
                        isCreditLimitReached ? 'opacity-50 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isCreditLimitReached}
                    className="text-xs h-11 px-2.5 shrink-0 border-orange-300 text-orange-600 hover:bg-orange-50 font-bold disabled:opacity-50"
                    title={isCreditLimitReached ? 'Credit limit ended' : 'Allocate remaining (up to credit limit) to Udhar'}
                    onClick={() => {
                      const rem = Math.max(0, Number((total - splitAmounts.cash - splitAmounts.upi).toFixed(2)));
                      const capped = custCreditLimit > 0 ? Math.min(rem, remainingCreditLimit) : rem;
                      setSplitAmounts(p => ({ ...p, udhar: capped }));
                    }}
                  >
                    {isCreditLimitReached ? 'Limit Ended' : '+ Udhar'}
                  </Button>
                </div>

                {/* Remaining Amount Box if difference exists */}
                {(() => {
                  const currentSum = Number((splitAmounts.cash + splitAmounts.upi + splitAmounts.udhar).toFixed(2));
                  const diff = Number((total - currentSum).toFixed(2));
                  if (Math.abs(diff) < 0.01) {
                    return (
                      <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-2xl flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>Amount matches! ({splitAmounts.cash > 0 ? `₹${splitAmounts.cash} Cash ` : ''}{splitAmounts.upi > 0 ? `+ ₹${splitAmounts.upi} UPI ` : ''}{splitAmounts.udhar > 0 ? `+ ₹${splitAmounts.udhar} Udhar ` : ''}= ₹{total.toFixed(2)})</span>
                      </div>
                    );
                  }
                  if (diff > 0) {
                    const maxUdharRoom = custCreditLimit > 0
                      ? Math.max(0, Number((remainingCreditLimit - splitAmounts.udhar).toFixed(2)))
                      : diff;
                    const canAddAnyUdhar = maxUdharRoom > 0;
                    const addUdharAmt = Math.min(diff, maxUdharRoom);
                    return (
                      <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-2xl space-y-2 text-xs">
                        <div className="flex justify-between items-center font-bold text-amber-950 dark:text-amber-200">
                          <span>Remaining Balance:</span>
                          <span className="text-base font-black text-red-600">₹{diff.toFixed(2)}</span>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={!canAddAnyUdhar}
                            className="flex-1 h-8 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50"
                            onClick={() => setSplitAmounts(p => ({ ...p, udhar: Number((p.udhar + addUdharAmt).toFixed(2)) }))}
                          >
                            {canAddAnyUdhar ? `+ Add ₹${addUdharAmt.toFixed(2)} to Udhar` : '🚫 Udhar Limit Ended'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs font-bold border-amber-300"
                            onClick={() => setSplitAmounts(p => ({ ...p, upi: Number((p.upi + diff).toFixed(2)) }))}
                          >
                            + To UPI
                          </Button>
                        </div>
                      </div>
                    );
                  }
                  const excessAmount = Math.abs(diff);
                  return (
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-500 rounded-2xl flex items-center justify-between shadow-xs">
                      <div>
                        <span className="text-[11px] font-extrabold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider block">
                          Change Due to Customer
                        </span>
                        <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 leading-tight">
                          ₹{excessAmount.toFixed(2)}
                        </p>
                      </div>
                      <div className="text-right text-xs text-muted-foreground font-semibold">
                        <p>Tendered: <strong className="text-foreground">₹{currentSum.toFixed(2)}</strong></p>
                        <p>Bill: <strong className="text-foreground">₹{total.toFixed(2)}</strong></p>
                      </div>
                    </div>
                  );
                })()}

                {/* Udhar Customer Details */}
                {splitAmounts.udhar > 0 && (
                  <div className="pt-2 border-t border-dashed mt-2 space-y-3">
                    <p className="text-xs text-orange-600 dark:text-orange-400 font-bold uppercase tracking-wider">
                      Udhar Customer Details
                    </p>
                    <div className="flex items-center gap-3">
                      <Label className="w-20 text-xs">Aadhar:</Label>
                      <Input 
                        placeholder="Aadhar Number (Optional)" 
                        value={customerAadhar} 
                        onChange={(e) => setCustomerAadhar(e.target.value)}
                        className="flex-1 text-sm h-9"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <Label className="w-20 text-xs">Photo:</Label>
                      <div className="flex-1 flex items-center gap-2">
                        {customerPhoto ? (
                          <div className="relative h-10 w-10 rounded border overflow-hidden">
                            <img src={customerPhoto} alt="Customer" className="h-full w-full object-cover" />
                            <div className="absolute inset-0 bg-black/50 flex items-center justify-center cursor-pointer" onClick={() => setCustomerPhoto('')}>
                              <X className="h-4 w-4 text-white" />
                            </div>
                          </div>
                        ) : (
                          <div className="relative h-9 flex-1 border rounded-lg bg-muted/50 flex items-center justify-center text-xs text-muted-foreground cursor-pointer overflow-hidden">
                            <Camera className="h-4 w-4 mr-1" /> Take Photo
                            <input 
                              type="file" 
                              accept="image/*" 
                              capture="environment"
                              className="absolute inset-0 opacity-0 cursor-pointer"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  try {
                                    const compressed = await compressImage(file, 600, 600, 0.7);
                                    setCustomerPhoto(compressed);
                                  } catch {
                                    const reader = new FileReader();
                                    reader.onloadend = () => setCustomerPhoto(reader.result as string);
                                    reader.readAsDataURL(file);
                                  }
                                }
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                
                {splitAmounts.udhar > 0 && !customerPhone && (
                  <p className="text-xs text-red-500 font-bold text-center bg-red-50 dark:bg-red-950/40 p-2 rounded-lg border border-red-200">
                    ⚠️ 10-digit customer mobile number is required for Udhar credit!
                  </p>
                )}

                {splitAmounts.udhar > 0 && matchedCustomerForCredit && custCreditLimit > 0 && (custCurrentBalance + splitAmounts.udhar) > custCreditLimit && (
                  <div className="text-xs font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-200 p-3 rounded-xl border-2 border-rose-400 dark:border-rose-700 space-y-1">
                    <p className="flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      <span>
                        Credit Limit Exceeded! Limit is ₹{custCreditLimit.toFixed(0)} (Current Due: ₹{custCurrentBalance.toFixed(0)}, Max New Udhar: ₹{remainingCreditLimit.toFixed(0)})
                      </span>
                    </p>
                    <p className="text-[11px] font-medium text-rose-600 dark:text-rose-300">
                      Reduce Udhar to ₹{remainingCreditLimit.toFixed(0)} or less and collect the rest via Cash / UPI.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-3 border-t mt-4 flex gap-2">
              <Button 
                variant="outline" 
                className="w-1/3 h-12 font-bold text-sm"
                onClick={() => setShowPaymentModal(false)}
              >
                Cancel
              </Button>
              <Button 
                className="w-2/3 h-12 text-base font-black bg-gradient-to-r from-emerald-600 to-teal-600 hover:opacity-90 text-white shadow-lg"
                onClick={() => {
                  setShowPaymentModal(false);
                  let mainMethod: 'cash' | 'upi' | 'udhar' | 'split' = 'split';
                  
                  const cashNeededForBill = Math.max(0, total - splitAmounts.upi - splitAmounts.udhar);
                  const actualCashPortion = Math.max(0, Math.min(splitAmounts.cash || 0, cashNeededForBill));
                  const tenderedNum = parseFloat(cashTendered) || 0;
                  const effectiveTendered = actualCashPortion > 0
                    ? (tenderedNum > 0 ? tenderedNum : actualCashPortion)
                    : 0;
                  
                  const actualSplit = {
                    cash: actualCashPortion,
                    upi: splitAmounts.upi,
                    udhar: splitAmounts.udhar
                  };
                  
                  const changeToReturn = actualCashPortion > 0
                    ? Math.max(0, effectiveTendered - actualCashPortion)
                    : 0;

                  if (Math.abs(actualCashPortion - total) < 0.01) mainMethod = 'cash';
                  else if (Math.abs(splitAmounts.upi - total) < 0.01) mainMethod = 'upi';
                  else if (Math.abs(splitAmounts.udhar - total) < 0.01) mainMethod = 'udhar';
                  
                  handleCheckout(mainMethod, actualSplit, effectiveTendered, changeToReturn);
                }}
                disabled={
                  checkoutLoading || 
                  (splitAmounts.udhar > 0 && !customerPhone) || 
                  (
                    splitAmounts.udhar > 0 &&
                    Boolean(matchedCustomerForCredit) &&
                    custCreditLimit > 0 &&
                    (custCurrentBalance + splitAmounts.udhar) > custCreditLimit
                  ) ||
                  (
                    Number((splitAmounts.cash + splitAmounts.upi + splitAmounts.udhar).toFixed(2)) < (total - 0.01) &&
                    (parseFloat(cashTendered) || 0) < (total - 0.01)
                  )
                }
              >
                {checkoutLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (() => {
                  const tenderedNum = parseFloat(cashTendered) || (splitAmounts.cash > total ? splitAmounts.cash : 0);
                  const cashNeeded = Math.max(0, total - splitAmounts.upi - splitAmounts.udhar);
                  const changeDue = tenderedNum - cashNeeded;
                  if (changeDue > 0) {
                    return `Complete & Print • Return ₹${changeDue.toFixed(0)} Change ↵`;
                  }
                  return `Complete & Print Bill (₹${total.toFixed(2)})`;
                })()}
              </Button>
            </div>
          </div>
        </div>
      )}

      {showScannerMenu && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-card text-card-foreground p-6 rounded-2xl border shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold">Select Scanner</h2>
              <Button variant="ghost" size="icon" onClick={() => setShowScannerMenu(false)}>
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="space-y-4">
              <Button 
                variant="outline" 
                className="w-full h-16 flex items-center justify-start gap-4 text-lg"
                onClick={() => {
                  setShowScannerMenu(false);
                  setShowPhysicalScannerReady(true);
                  // Focus the search input to catch barcode events reliably
                  setTimeout(() => searchInputRef.current?.focus(), 100);
                }}
              >
                <div className="bg-primary/10 p-2 rounded-lg text-primary">
                  <Barcode className="h-6 w-6" />
                </div>
                Physical Scanner
              </Button>
              <Button 
                variant="outline" 
                className="w-full h-16 flex items-center justify-start gap-4 text-lg"
                onClick={() => {
                  setShowScannerMenu(false);
                  setShowScanner(true);
                }}
              >
                <div className="bg-blue-500/10 p-2 rounded-lg text-blue-500">
                  <Smartphone className="h-6 w-6" />
                </div>
                Mobile Camera
              </Button>
            </div>
          </div>
        </div>
      )}

      {showPhysicalScannerReady && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-card text-card-foreground p-8 rounded-2xl border shadow-2xl w-full max-w-md text-center animate-in zoom-in-95 duration-200 relative overflow-hidden">
            <Button 
              variant="ghost" 
              size="icon" 
              className="absolute top-4 right-4"
              onClick={() => setShowPhysicalScannerReady(false)}
            >
              <X className="h-5 w-5" />
            </Button>
            
            <div className="mx-auto w-24 h-24 bg-primary/10 rounded-full flex items-center justify-center mb-6 relative">
              <Barcode className="h-12 w-12 text-primary" />
              <div className="absolute inset-0 border-4 border-primary rounded-full animate-ping opacity-20"></div>
              <div className="absolute top-1/2 left-0 w-full h-0.5 bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)] animate-[scan_2s_ease-in-out_infinite]"></div>
            </div>
            
            <h2 className="text-2xl font-bold mb-2">Scanner Ready!</h2>
            <p className="text-muted-foreground mb-6">
              Aim your physical barcode scanner at any product and press the trigger button.
            </p>
            <p className="text-xs text-muted-foreground bg-muted p-2 rounded">
              Tip: Keep this window open while scanning multiple items quickly.
            </p>
          </div>
        </div>
      )}

      {showScanner && (
        <CameraScanner 
          onScan={(code) => {
            handleBarcodeScan(code);
            setShowScanner(false);
          }}
          onClose={() => setShowScanner(false)}
        />
      )}

      {/* Hidden Receipt Template for Thermal Printing */}
      {checkoutResult && (() => {
        const activeShop = shopData || {
          shopId: 'default',
          shopName: 'SHIV SHAKATI',
          name: 'SHIV SHAKATI',
          address: 'samta coloni shivaji nagara waluj walyj.bk aurangabad -431133',
          phone: '9226345875',
          gstNumber: '27AABCS1429B1Z2'
        };
        const receiptItems = checkoutResult.items || [];
        const totalItemsCount = receiptItems.length;
        const totalQtyCount = receiptItems.reduce((acc, it) => acc + Number(it.qty || 1), 0);
        const totalMrpValue = receiptItems.reduce((acc, it) => {
          const sp = Number(it.sellingPrice || 0);
          const mrp = Number(it.mrp || 0);
          const effectiveMrp = mrp > sp ? mrp : sp;
          return acc + (effectiveMrp * Number(it.qty || 1));
        }, 0);
        const totalProductSavings = receiptItems.reduce((acc, it) => {
          const sp = Number(it.sellingPrice || 0);
          const mrp = Number(it.mrp || 0);
          return acc + (mrp > sp ? (mrp - sp) * Number(it.qty || 1) : 0);
        }, 0);
        const billDiscountAmount = Number(checkoutResult.discountAmount || 0);
        const grandTotalSavings = totalProductSavings + billDiscountAmount;
        const savingsPercentage = totalMrpValue > 0 ? Math.round((grandTotalSavings / totalMrpValue) * 100) : 0;
        const shopGst = (isGstActive && activeShop.gstNumber) ? activeShop.gstNumber : '';
        const formattedDate = new Date(checkoutResult.createdAt || Date.now()).toLocaleDateString('en-IN');
        const formattedTime = new Date(checkoutResult.createdAt || Date.now()).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
        const hwSettings = getShopJson<any>('hardware_settings', null, (activeShop as any)?.shopId || shopData?.shopId);
        const hwPaperSize = hwSettings?.paperSize;
        const showReturnBarcode = Boolean(
          hwSettings?.showReturnBarcode !== undefined
            ? hwSettings.showReturnBarcode
            : ((activeShop as any)?.settings?.showReturnBarcode ?? (shopData as any)?.settings?.showReturnBarcode ?? false)
        );
        const paperSpec: '58mm' | '80mm' =
          hwPaperSize === '58mm' || (activeShop as any)?.settings?.paperSize === '58mm' || (activeShop as any)?.receiptPaperSize === '58mm'
            ? '58mm'
            : '80mm';
        const printableWidth = paperSpec === '58mm' ? '58mm' : '80mm';
        const barcodeMaxWidth = '96%';
        const receiptCustomHeader = (activeShop as any)?.settings?.receiptHeader || (activeShop as any)?.receiptHeader;
        const receiptCustomFooter = (activeShop as any)?.settings?.receiptFooter || (activeShop as any)?.receiptFooter;

        return (
          <div 
            id="receipt-template"
            data-paper={paperSpec}
            className="hidden print:block bg-white text-black font-sans"
            style={{
              width: '100%',
              maxWidth: printableWidth,
              boxSizing: 'border-box',
              padding: '1.5mm 2mm',
              margin: '0 auto',
              color: '#000000',
              backgroundColor: '#ffffff',
              fontSize: paperSpec === '58mm' ? '11px' : '12px',
              lineHeight: '1.3',
              fontVariantNumeric: 'tabular-nums',
              fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
            }}
          >
            {/* STORE HEADER */}
            <div style={{ textAlign: 'center', marginBottom: '6px' }}>
              {receiptCustomHeader && (
                <p style={{ margin: '0 0 2px 0', fontSize: '11.5px', fontWeight: 'bold' }}>{receiptCustomHeader}</p>
              )}
              <h2 style={{ margin: '0 0 2px 0', fontSize: paperSpec === '58mm' ? '16px' : '19px', fontWeight: '900', letterSpacing: '0.3px', color: '#000', wordBreak: 'break-word' }}>
                {(activeShop.shopName || activeShop.name || 'KIRANA STORE').toUpperCase()}
              </h2>
              {activeShop.address && (
                <p style={{ margin: '1.5px 0', fontSize: '11px', fontWeight: '600', lineHeight: '1.25', wordBreak: 'break-word' }}>{activeShop.address}</p>
              )}
              {activeShop.phone && (
                <p style={{ margin: '1.5px 0', fontSize: '11.5px', fontWeight: 'bold' }}>Ph: {activeShop.phone}</p>
              )}
              {shopGst ? (
                <p style={{ margin: '2px 0', fontSize: '11.5px', fontWeight: '900' }}>
                  GSTIN: {shopGst}
                </p>
              ) : null}
              {(activeShop as any).fssaiNumber && (
                <p style={{ margin: '1.5px 0', fontSize: '11px', fontWeight: '600' }}>FSSAI Lic: {(activeShop as any).fssaiNumber}</p>
              )}
              <div style={{ margin: '5px 0 3px 0', fontWeight: '900', fontSize: '11.5px', borderTop: '1.5px dashed #000', borderBottom: '1.5px dashed #000', padding: '3px 0' }}>
                {shopGst ? '*** RETAIL TAX INVOICE ***' : '*** RETAIL INVOICE ***'}
              </div>
            </div>

            {/* INVOICE METADATA */}
            <div style={{ fontSize: '11.5px', fontWeight: '600', marginBottom: '5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px' }}>
                <span><strong>Inv:</strong> #{checkoutResult.id.slice(-8).toUpperCase()}</span>
                <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}><strong>Date:</strong> {formattedDate}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px' }}>
                <span style={{ whiteSpace: 'nowrap' }}><strong>Time:</strong> {formattedTime}</span>
                <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}><strong>Mode:</strong> {(checkoutResult.paymentMethod || 'CASH').toUpperCase()}</span>
              </div>
              {(checkoutResult.customerName || checkoutResult.customerPhone) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px' }}>
                  <span style={{ minWidth: 0, wordBreak: 'break-word' }}><strong>Cust:</strong> {checkoutResult.customerName || 'Walk-in'}</span>
                  {checkoutResult.customerPhone && (
                    <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>+91 {checkoutResult.customerPhone}</span>
                  )}
                </div>
              )}
            </div>

            <div style={{ borderBottom: '1.5px dashed #000', marginBottom: '4px' }}></div>

            {/* TABLE HEADER */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px', fontWeight: '900', fontSize: '11.5px', borderBottom: '1.5px solid #000', paddingBottom: '2px', marginBottom: '3px' }}>
              <span>ITEM (MRP &amp; RATE)</span>
              <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>AMOUNT</span>
            </div>

            {/* ITEMS LIST */}
            <div style={{ marginBottom: '4px' }}>
              {receiptItems.map((item, idx) => {
                const sp = Number(item.sellingPrice || 0);
                const mrp = Number(item.mrp || 0);
                const qty = Number(item.qty || 1);
                const itemTotal = sp * qty;
                const hasDiscount = mrp > sp;
                const unitStr = item.unit ? ` (${item.unit})` : '';
                const qtyLabel = (item.unit === 'kg' || Boolean((item as any).isLoose)) && qty < 1
                  ? `${Math.round(qty * 1000)}g`
                  : qty;

                return (
                  <div key={item.id || idx} style={{ padding: '3px 0', borderBottom: '1px dotted #888' }}>
                    <div style={{ fontWeight: 'bold', fontSize: '12px', wordBreak: 'break-word', lineHeight: '1.25', color: '#000' }}>
                      {idx + 1}. {item.name}{unitStr}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '4px', fontSize: '11.5px', fontWeight: '600', marginTop: '1px' }}>
                      <span style={{ color: '#000', flex: 1, minWidth: 0 }}>
                        {hasDiscount ? (
                          <>
                            <span style={{ marginRight: '4px' }}>
                              MRP:<span style={{ textDecoration: 'line-through' }}>₹{mrp.toFixed(2)}</span>
                            </span>
                            <span style={{ fontWeight: '900', color: '#000' }}>₹{sp.toFixed(2)}</span>
                          </>
                        ) : (
                          <span style={{ fontWeight: '900' }}>Rate: ₹{sp.toFixed(2)}</span>
                        )}
                        <span style={{ marginLeft: '5px', fontWeight: 'bold' }}>
                          × {qtyLabel}
                        </span>
                      </span>
                      <span style={{ fontWeight: '900', fontSize: '12.5px', whiteSpace: 'nowrap', flexShrink: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        ₹{itemTotal.toFixed(2)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ borderBottom: '1.5px dashed #000', margin: '4px 0' }}></div>

            {/* TOTAL ITEMS & SUMMARY */}
            <div style={{ fontSize: '11.5px', fontWeight: '600', lineHeight: '1.4' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px' }}>
                <span>Total Items / Qty:</span>
                <span style={{ fontWeight: 'bold', whiteSpace: 'nowrap', flexShrink: 0 }}>{totalItemsCount} items ({totalQtyCount} qty)</span>
              </div>

              {totalMrpValue > checkoutResult.total && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px' }}>
                  <span>Total MRP:</span>
                  <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>₹{totalMrpValue.toFixed(2)}</span>
                </div>
              )}

              {billDiscountAmount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', fontWeight: 'bold' }}>
                  <span>Special Discount:</span>
                  <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>-₹{billDiscountAmount.toFixed(2)}</span>
                </div>
              )}
            </div>

            <div style={{ borderBottom: '1.5px solid #000', margin: '4px 0' }}></div>

            {/* NET GRAND TOTAL */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px', fontWeight: '900', fontSize: paperSpec === '58mm' ? '14px' : '16.5px', padding: '2px 0' }}>
              <span>NET TOTAL:</span>
              <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>₹{checkoutResult.total.toFixed(2)}</span>
            </div>

            {/* CASH TENDERED & CHANGE RETURN */}
            {checkoutResult.cashTendered && Number(checkoutResult.cashTendered) > 0 ? (
              <div style={{ fontSize: '11.5px', padding: '3px 0', borderTop: '1px dashed #000', marginTop: '2px', fontWeight: '600' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px' }}>
                  <span>Cash Tendered:</span>
                  <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>₹{Number(checkoutResult.cashTendered).toFixed(2)}</span>
                </div>
                {Number(checkoutResult.changeReturn || 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', fontWeight: '900' }}>
                    <span>Change Return:</span>
                    <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>₹{Number(checkoutResult.changeReturn).toFixed(2)}</span>
                  </div>
                )}
              </div>
            ) : null}

            <div style={{ borderBottom: '1.5px solid #000', margin: '4px 0' }}></div>

            {/* SAVINGS - CLEAN & MINIMAL */}
            {grandTotalSavings > 0 && (
              <div style={{ 
                textAlign: 'center', 
                padding: '4px 0', 
                fontSize: '12px', 
                fontWeight: '900',
                borderBottom: '1.5px dashed #000'
              }}>
                ✨ You Saved: ₹{grandTotalSavings.toFixed(2)} ({savingsPercentage}% savings)
              </div>
            )}

            {/* DYNAMIC UPI PAYMENT QR CODE ON BILL */}
            {(() => {
              const isUpiBill = checkoutResult.paymentMethod === 'upi' || 
                (checkoutResult.splitAmounts && Number(checkoutResult.splitAmounts.upi || 0) > 0);
              const upiPayAmount = checkoutResult.splitAmounts && Number(checkoutResult.splitAmounts.upi || 0) > 0
                ? Number(checkoutResult.splitAmounts.upi)
                : Number(checkoutResult.total || (checkoutResult as any).totalAmount || 0);

              const rawUpiId = String((activeShop as any)?.upiId || (activeShop as any)?.settings?.upiId || (shopData as any)?.upiId || '').trim();
              const phoneDigits = String(activeShop?.phone || shopData?.phone || '').replace(/\D/g, '').slice(-10);
              const effectiveUpiId = rawUpiId || (phoneDigits ? `${phoneDigits}@upi` : '');
              const merchantName = String(activeShop?.shopName || activeShop?.name || 'Kirana Store').trim();
              const billInvId = String(checkoutResult.id || '').slice(-8).toUpperCase();

              if (!isUpiBill || !effectiveUpiId || upiPayAmount <= 0) return null;

              const upiQrUri = `upi://pay?pa=${encodeURIComponent(effectiveUpiId)}&pn=${encodeURIComponent(merchantName)}&am=${upiPayAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Bill ' + billInvId)}`;
              const qrDimension = paperSpec === '58mm' ? 100 : 120;

              return (
                <div style={{ textAlign: 'center', margin: '6px 0', borderTop: '1.5px dashed #000', borderBottom: '1.5px dashed #000', padding: '6px 0' }}>
                  <div style={{ fontSize: '11px', fontWeight: '900', marginBottom: '3px', letterSpacing: '0.2px', color: '#000' }}>
                    {isUpiBill ? `📱 UPI PAYMENT (₹${upiPayAmount.toFixed(2)})` : `📱 SCAN & PAY VIA UPI (₹${upiPayAmount.toFixed(2)})`}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', margin: '3px auto' }}>
                    <QRCodeSVG
                      value={upiQrUri}
                      size={qrDimension}
                      level="M"
                      includeMargin={false}
                    />
                  </div>
                  <div style={{ fontSize: '9px', fontWeight: 'bold', marginTop: '3px', color: '#000' }}>
                    Scan with GPay • PhonePe • Paytm • BHIM
                  </div>
                  <div style={{ fontSize: '8.5px', fontWeight: '600', color: '#222', marginTop: '1px' }}>
                    UPI: {effectiveUpiId}
                  </div>
                </div>
              );
            })()}

            {/* UNIQUE BILL BARCODE FOR RETURN / SCAN (Controlled via Settings) */}
            {showReturnBarcode && (
              <div style={{ textAlign: 'center', margin: '6px 0 3px 0', borderTop: '1px dashed #000', paddingTop: '5px' }}>
                <svg 
                  id="receipt-bill-barcode"
                  ref={(el) => {
                    if (el && checkoutResult?.id) {
                      try {
                        JsBarcode(el, checkoutResult.id.slice(-12).toUpperCase(), {
                          format: 'CODE128',
                          width: paperSpec === '58mm' ? 1.15 : 1.45,
                          height: 36,
                          displayValue: true,
                          fontSize: 10,
                          margin: 0,
                          textMargin: 2
                        });
                      } catch (err) {
                        console.warn('Bill barcode render notice:', err);
                      }
                    }
                  }}
                  style={{ width: '100%', maxWidth: barcodeMaxWidth, height: 'auto', margin: '0 auto', display: 'block' }}
                />
                <div style={{ fontSize: '9.5px', fontWeight: 'bold', marginTop: '2px', color: '#000' }}>
                  Scan Barcode for Return / Exchange
                </div>
              </div>
            )}

            {/* FOOTER */}
            <div style={{ textAlign: 'center', marginTop: '5px', paddingBottom: '2mm', fontSize: '11.5px', lineHeight: '1.3', fontWeight: 'bold' }}>
              {receiptCustomFooter && (
                <p style={{ margin: '2px 0 3px 0', fontWeight: '900' }}>{receiptCustomFooter}</p>
              )}
              <p style={{ margin: '2px 0', fontWeight: '900' }}>Thank You For Shopping!</p>
              <p style={{ margin: '1px 0' }}>Please Visit Again 🙏</p>
              <p style={{ margin: '3px 0 0 0', fontSize: '12.5px', fontWeight: '900', color: '#000', letterSpacing: '0.3px' }}>
                Software by Varuag Labs
              </p>
            </div>
          </div>
        );
      })()}
      {/* D-MART SALES RETURN & EXCHANGE MODAL */}
      <POSSalesReturnModal
        isOpen={showReturnModal}
        onClose={() => setShowReturnModal(false)}
        selectedReturnTx={selectedReturnTx}
        setSelectedReturnTx={setSelectedReturnTx}
        returnSearchTerm={returnSearchTerm}
        setReturnSearchTerm={setReturnSearchTerm}
        returnLoading={returnLoading}
        returnAllTransactions={returnAllTransactions}
        returnsHistory={returnsHistory}
        selectedReturnItem={selectedReturnItem}
        setSelectedReturnItem={setSelectedReturnItem}
        returnQty={returnQty}
        setReturnQty={setReturnQty}
        returnCondition={returnCondition}
        setReturnCondition={setReturnCondition}
        returnRefundMethod={returnRefundMethod}
        setReturnRefundMethod={setReturnRefundMethod}
        returnReason={returnReason}
        setReturnReason={setReturnReason}
        handleProcessSalesReturn={handleProcessSalesReturn}
        lastProcessedReturn={lastProcessedReturn}
        setLastProcessedReturn={setLastProcessedReturn}
        onPrintReturnSlip={(rec) => printReturnVoucherThermal(rec, shopData)}
      />

      {/* D-MART CASH COUNTER SHIFT CLOSE MODAL (Z-REPORT) */}
      <POSShiftCloseModal
        isOpen={showShiftCloseModal}
        onClose={() => setShowShiftCloseModal(false)}
        shiftClosedSummary={shiftClosedSummary}
        openingCash={openingCash}
        setOpeningCash={setOpeningCash}
        totalCountedCash={totalCountedCash}
        denominations={denominations}
        setDenominations={setDenominations}
        handleSaveShiftClose={handleSaveShiftClose}
        shiftClosingSaving={shiftClosingSaving}
      />

      {/* ⚖️ LOOSE WEIGHT & RUPEES CALCULATOR MODAL */}
      {showWeightModal && weightModalItem && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-card text-card-foreground border border-border rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="text-base font-black text-foreground flex items-center gap-2">
                  ⚖️ Loose Weight & Price Calculator
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5 font-medium">
                  Item: <strong className="text-foreground">{weightModalItem.name}</strong> • Rate: <strong className="text-primary font-bold">₹{Number(weightModalItem.sellingPrice || 0).toFixed(2)}/{weightModalItem.unit || 'kg'}</strong>
                </p>
              </div>
              <button
                onClick={() => { setShowWeightModal(false); setWeightModalItem(null); }}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            {/* Mode Switcher: By Weight vs By Rupee Amount */}
            <div className="grid grid-cols-2 gap-2 bg-muted/60 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setWeightMode('weight')}
                className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  weightMode === 'weight'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                ⚖️ By Weight (Grams / kg)
              </button>
              <button
                type="button"
                onClick={() => setWeightMode('amount')}
                className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  weightMode === 'amount'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                💰 By Amount (₹20, ₹50 Worth)
              </button>
            </div>

            {/* Mode A: By Weight */}
            {weightMode === 'weight' ? (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-foreground block mb-1">
                    Enter Weight (in Grams, e.g. 250 or 500):
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={weightInputGrams}
                      onChange={(e) => setWeightInputGrams(e.target.value)}
                      placeholder="e.g. 250"
                      className="w-full h-11 px-3 pr-20 text-lg font-mono font-black bg-background border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary"
                      autoFocus
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                      Grams (gm)
                    </span>
                  </div>
                </div>

                {/* Quick Gram Presets */}
                <div>
                  <span className="text-[11px] font-bold text-muted-foreground block mb-1.5">Quick Presets:</span>
                  <div className="grid grid-cols-4 gap-1.5 text-xs">
                    {[
                      { g: '50', label: '50 gm' },
                      { g: '100', label: '100 gm' },
                      { g: '200', label: '200 gm' },
                      { g: '250', label: '250 gm' },
                      { g: '500', label: '500 gm' },
                      { g: '750', label: '750 gm' },
                      { g: '1000', label: '1 kg' },
                      { g: '1500', label: '1.5 kg' },
                      { g: '2000', label: '2 kg' },
                      { g: '3000', label: '3 kg' },
                      { g: '5000', label: '5 kg' },
                      { g: '10000', label: '10 kg' },
                    ].map(preset => (
                      <button
                        key={preset.g}
                        type="button"
                        onClick={() => setWeightInputGrams(preset.g)}
                        className={`py-1.5 px-1 rounded-lg border text-center font-bold text-xs transition-colors cursor-pointer ${
                          weightInputGrams === preset.g
                            ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                            : 'bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground border-border'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* Mode B: By Rupee Amount */
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-foreground block mb-1">
                    Enter Amount (e.g. customer asked for ₹20 or ₹50):
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base font-black text-muted-foreground">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={amountInputRupees}
                      onChange={(e) => setAmountInputRupees(e.target.value)}
                      placeholder="e.g. 20"
                      className="w-full h-11 pl-8 pr-3 text-lg font-mono font-black bg-background border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary"
                      autoFocus
                    />
                  </div>
                </div>

                {/* Quick Rupee Presets */}
                <div>
                  <span className="text-[11px] font-bold text-muted-foreground block mb-1.5">Quick Rupees:</span>
                  <div className="grid grid-cols-4 gap-1.5 text-xs">
                    {['10', '20', '30', '40', '50', '60', '70', '80', '100', '150', '200', '500'].map(rupee => (
                      <button
                        key={rupee}
                        type="button"
                        onClick={() => setAmountInputRupees(rupee)}
                        className={`py-1.5 px-1 rounded-lg border text-center font-bold text-xs transition-colors cursor-pointer ${
                          amountInputRupees === rupee
                            ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                            : 'bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground border-border'
                        }`}
                      >
                        ₹{rupee}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Live Calculation Preview Banner */}
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 flex items-center justify-between text-xs">
              <div>
                <span className="text-muted-foreground block text-[11px] font-semibold">Selected Weight:</span>
                <span className="text-base font-black text-foreground">
                  {weightMode === 'weight'
                    ? `${weightInputGrams || 0} gm (${(parseFloat(weightInputGrams || '0') / 1000).toFixed(3)} kg)`
                    : `${Math.round((parseFloat(amountInputRupees || '0') / (Number(weightModalItem.sellingPrice) || 1)) * 1000)} gm (${((parseFloat(amountInputRupees || '0') / (Number(weightModalItem.sellingPrice) || 1))).toFixed(3)} kg)`
                  }
                </span>
              </div>
              <div className="text-right">
                <span className="text-muted-foreground block text-[11px] font-semibold">Total Amount:</span>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                  ₹{weightMode === 'weight'
                    ? ((parseFloat(weightInputGrams || '0') / 1000) * Number(weightModalItem.sellingPrice || 0)).toFixed(2)
                    : Number(amountInputRupees || 0).toFixed(2)
                  }
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => { setShowWeightModal(false); setWeightModalItem(null); }}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={applyWeightCalculator}
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-4"
              >
                Add to Bill ✅
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Amount Item Modal (Unlisted / Small Products) */}
      {showCustomAmountModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <form
            onSubmit={handleAddCustomAmount}
            className="bg-card text-foreground border border-border rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Coins className="h-4 w-4 text-amber-500" /> Add Custom Amount
                </h3>
                <p className="text-xs text-muted-foreground">
                  Quickly add small or unlisted items directly to the bill
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full"
                onClick={() => setShowCustomAmountModal(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold block">Amount per Item (₹) *</Label>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                autoFocus
                placeholder="e.g. 5, 10, 25"
                value={customItemAmount}
                onChange={(e) => setCustomItemAmount(e.target.value)}
                className="h-12 text-xl font-black"
                required
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[2, 5, 10, 15, 20, 30, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setCustomItemAmount(String(amt))}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors ${
                      Number(customItemAmount) === amt
                        ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                        : 'bg-muted hover:bg-amber-50 dark:hover:bg-amber-950/40 border-border text-foreground'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs font-semibold block">Item Name (Optional)</Label>
                <Input
                  type="text"
                  placeholder="General Item"
                  value={customItemName}
                  onChange={(e) => setCustomItemName(e.target.value)}
                  className="h-10 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold block">Quantity</Label>
                <Input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  value={customItemQty}
                  onChange={(e) => setCustomItemQty(e.target.value)}
                  className="h-10 text-sm font-bold text-center"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['General Item', 'Carry Bag', 'Loose Candy', 'Small Packet', 'Tea / Snack'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCustomItemName(preset)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                    customItemName === preset
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/60 hover:bg-muted border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex items-center justify-between text-xs">
              <span className="text-muted-foreground font-semibold">Line Total:</span>
              <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                ₹{((parseFloat(customItemAmount) || 0) * Math.max(1, parseFloat(customItemQty) || 1)).toFixed(2)}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowCustomAmountModal(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-4"
              >
                Add to Bill
              </Button>
            </div>
          </form>
        </div>
      )}

      <ProductDbSearchModal
        isOpen={showDbSearchModal}
        onClose={() => setShowDbSearchModal(false)}
        localProducts={products}
        onSelectCandidate={(cand) => {
          setShowDbSearchModal(false);
          navigate('/products/new', { state: { prefillCandidate: cand } });
        }}
        onSelectExisting={(prod) => {
          setShowDbSearchModal(false);
          addToCart(prod);
        }}
      />

      {/* Held / Parked Bills Modal */}
      {showHeldBillsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between bg-muted/30 shrink-0">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Clock className="h-4 w-4 text-indigo-600" /> Held / Parked Counter Bills ({heldBills.length})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Resume a paused bill or press F2 during billing to park the active cart.
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setShowHeldBillsModal(false)} className="rounded-full h-8 w-8">
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {heldBills.length === 0 ? (
                <div className="py-10 text-center text-muted-foreground text-sm">
                  No parked bills right now. Press <strong>F2</strong> or click <strong>Hold</strong> while items are in cart.
                </div>
              ) : (
                heldBills.map((hb) => (
                  <div key={hb.id} className="p-3 rounded-xl border border-border bg-background flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-foreground truncate">{hb.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {hb.cart.length} {hb.cart.length === 1 ? 'item' : 'items'} •{' '}
                        <strong className="text-emerald-600">₹{Number(hb.total || 0).toFixed(2)}</strong> •{' '}
                        {new Date(hb.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleResumeHeldBill(hb)}
                        className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                      >
                        Resume
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => saveHeldBills(heldBills.filter((b) => b.id !== hb.id))}
                        className="h-8 w-8 text-rose-500 hover:bg-rose-50"
                        title="Discard parked bill"
                      >
                        <Trash className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="px-5 py-3 border-t border-border bg-muted/30 flex justify-end shrink-0">
              <Button variant="outline" size="sm" onClick={() => setShowHeldBillsModal(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
