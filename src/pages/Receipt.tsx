import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Printer, Download, Store, IndianRupee, ArrowLeft, Loader2, Smartphone, Share2, Check } from 'lucide-react';
import { Button } from '../components/ui/button';
import { getReceiptOffline } from '../lib/storage';
import { shareContentMobile } from '../lib/pwaInstall';
import { QRCodeSVG } from 'qrcode.react';

export default function Receipt() {
  const { id } = useParams();
  const [receipt, setReceipt] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sharedCopied, setSharedCopied] = useState(false);

  useEffect(() => {
    const fetchReceipt = async () => {
      const cleanId = String(id || '').trim();
      if (!cleanId) {
        setError('Invalid receipt ID');
        setLoading(false);
        return;
      }

      // Helper to parse items safely
      const normalizeData = (data: any) => {
        if (!data) return null;
        let items = data.items;
        if (typeof items === 'string') {
          try { items = JSON.parse(items); } catch (e) { items = []; }
        }
        if (!Array.isArray(items)) items = [];
        return { ...data, items };
      };

      // 1. Try MongoDB Backend API first
      try {
        const API_URL = import.meta.env.VITE_API_URL || '/api';
        const res = await fetch(`${API_URL}/public/receipt/${cleanId}`);
        if (res.ok) {
          const data = await res.json();
          if (data && (data.id || data.totalAmount || data.total)) {
            setReceipt(normalizeData(data));
            setLoading(false);
            return;
          }
        }
      } catch (backendErr) {
        console.warn('Backend receipt fetch failed, checking offline cache...', backendErr);
      }

      // 2. Offline Storage Fallback (IndexedDB + LocalStorage)
      try {
        const offlineData = await getReceiptOffline(cleanId);
        if (offlineData) {
          setReceipt(normalizeData(offlineData));
          setLoading(false);
          return;
        }
      } catch (offlineErr) {
        console.warn('Offline storage fetch error:', offlineErr);
      }

      setError('Receipt not found');
      setLoading(false);
    };

    if (id) fetchReceipt();
  }, [id]);

  const handlePrint = () => {
    window.print();
  };

  const handleShareReceipt = async () => {
    if (!receipt) return;
    const totalVal = Number(receipt.totalAmount || receipt.total || 0);
    const inv = String(receipt.id || '').slice(-8).toUpperCase();
    const shopName = receipt.shopName || 'MartGPT Store';
    const text = `🧾 *${shopName}*\nBill #${inv}\nTotal: ₹${totalVal.toFixed(2)} (${(receipt.paymentMethod || 'CASH').toUpperCase()})\nView Digital Receipt:`;
    const result = await shareContentMobile({
      title: `Receipt #${inv} - ${shopName}`,
      text,
      url: window.location.href
    });
    if (result === 'copied') {
      setSharedCopied(true);
      setTimeout(() => setSharedCopied(false), 2500);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-zinc-50 dark:bg-zinc-950 p-4 text-center">
        <Store className="h-16 w-16 text-muted-foreground mb-4 opacity-50" />
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100 mb-2">Receipt Not Found</h1>
        <p className="text-muted-foreground mb-6">The receipt you are looking for might have been deleted or doesn't exist.</p>
        <Link to="/">
          <Button variant="outline">
            <ArrowLeft className="mr-2 h-4 w-4" /> Return to Home
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100 dark:bg-zinc-950 flex justify-center p-4 sm:p-8 font-sans">
      <div className="w-full max-w-md print:max-w-none print:w-full print:p-0">
        
        {/* Controls - Hidden in print */}
        <div className="flex flex-wrap gap-2 justify-between sm:justify-end mb-4 print:hidden">
          <Button type="button" variant="outline" size="sm" className="bg-white dark:bg-zinc-900 shadow-sm cursor-pointer" onClick={handleShareReceipt}>
            {sharedCopied ? <Check className="mr-2 h-4 w-4 text-emerald-600" /> : <Share2 className="mr-2 h-4 w-4 text-emerald-600" />}
            {sharedCopied ? 'Copied Link!' : 'Share Bill'}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="bg-white dark:bg-zinc-900 shadow-sm cursor-pointer" onClick={handlePrint}>
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white shadow-sm cursor-pointer" onClick={handlePrint}>
              <Download className="mr-2 h-4 w-4" /> Save as PDF
            </Button>
          </div>
        </div>

        {/* Receipt Paper */}
        <div id="receipt-paper" className="bg-white dark:bg-zinc-900 shadow-xl print:shadow-none rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 relative pb-10">
          
          {/* Header */}
          <div className="pt-8 pb-6 px-6 text-center border-b border-dashed border-zinc-300 dark:border-zinc-700 bg-gradient-to-b from-zinc-50/50 to-white dark:from-zinc-950/40 dark:to-zinc-900">
            <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-1">
              {receipt.shopName || 'KIRANA STORE'}
            </h1>
            {receipt.shopAddress && <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 max-w-[280px] mx-auto leading-tight">{receipt.shopAddress}</p>}
            {receipt.shopPhone && <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">Ph: {receipt.shopPhone}</p>}
            
            {(receipt.shopGstNumber || receipt.gstNumber) && (
              <div className="inline-block mt-2 px-3 py-1 bg-zinc-100 dark:bg-zinc-800 rounded-full border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                GSTIN: {receipt.shopGstNumber || receipt.gstNumber}
              </div>
            )}

            <div className="mt-3 text-[11px] font-bold text-zinc-500 uppercase tracking-widest border-t border-b border-dashed border-zinc-200 dark:border-zinc-800 py-1">
              *** Retail Tax Invoice ***
            </div>
          </div>

          {/* Meta Info */}
          <div className="py-4 px-6 border-b border-dashed border-zinc-300 dark:border-zinc-700 text-xs space-y-1.5 text-zinc-600 dark:text-zinc-400 bg-zinc-50/30 dark:bg-zinc-950/20">
            <div className="flex justify-between">
              <span>Date & Time:</span>
              <span className="font-medium text-zinc-900 dark:text-zinc-100">{new Date(receipt.createdAt || Date.now()).toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span>Invoice No:</span>
              <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100">#{String(receipt.id || '').slice(-8).toUpperCase()}</span>
            </div>
            {receipt.customerName && (
              <div className="flex justify-between">
                <span>Customer:</span>
                <span className="font-medium text-zinc-900 dark:text-zinc-100">{receipt.customerName} {receipt.customerPhone ? `(${receipt.customerPhone})` : ''}</span>
              </div>
            )}
            <div className="flex justify-between items-center">
              <span>Payment Mode:</span>
              <span className="font-bold text-zinc-900 dark:text-zinc-100 uppercase px-2 py-0.5 bg-zinc-200 dark:bg-zinc-800 rounded text-[10px]">
                {receipt.paymentMethod || 'CASH'}
              </span>
            </div>
          </div>

          {/* Items */}
          <div className="py-4 px-6">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-left text-zinc-500 dark:text-zinc-400">
                  <th className="pb-2 font-bold w-1/2">Item</th>
                  <th className="pb-2 font-bold text-center">Qty</th>
                  <th className="pb-2 font-bold text-right">Rate</th>
                  <th className="pb-2 font-bold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                {(receipt.items || []).map((item: any, idx: number) => {
                  const price = Number(item.sellingPrice ?? item.price ?? 0);
                  const mrp = Number(item.mrp ?? 0);
                  const qty = Number(item.qty ?? 1);
                  const total = Number(item.total ?? (price * qty));
                  const hasDiscount = mrp > price;
                  const unitStr = item.unit ? ` (${item.unit})` : '';

                  return (
                    <tr key={idx} className="align-middle">
                      <td className="py-2.5 pr-2">
                        <div className="font-medium text-zinc-900 dark:text-zinc-100 leading-snug">
                          {idx + 1}. {item.name}{unitStr}
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-2">
                          {hasDiscount && (
                            <span className="line-through text-zinc-400">MRP: ₹{mrp.toFixed(2)}</span>
                          )}
                          <span className="font-semibold text-zinc-800 dark:text-zinc-200">Rate: ₹{price.toFixed(2)}</span>
                        </div>
                      </td>
                      <td className="py-2.5 text-center font-medium text-zinc-800 dark:text-zinc-200">
                        {qty}
                      </td>
                      <td className="py-2.5 text-right text-zinc-600 dark:text-zinc-400">
                        ₹{price.toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right font-bold text-zinc-900 dark:text-zinc-100">
                        ₹{total.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Totals & Calculations */}
          {(() => {
            const items = receipt.items || [];
            const totalQty = items.reduce((acc: number, it: any) => acc + Number(it.qty || 1), 0);
            const totalMrpValue = items.reduce((acc: number, it: any) => {
              const sp = Number(it.sellingPrice ?? it.price ?? 0);
              const mrp = Number(it.mrp ?? 0);
              const effectiveMrp = mrp > sp ? mrp : sp;
              return acc + (effectiveMrp * Number(it.qty || 1));
            }, 0);
            const totalProductSavings = items.reduce((acc: number, it: any) => {
              const sp = Number(it.sellingPrice ?? it.price ?? 0);
              const mrp = Number(it.mrp ?? 0);
              return acc + (mrp > sp ? (mrp - sp) * Number(it.qty || 1) : 0);
            }, 0);
            const billDiscount = Number(receipt.discountAmount || 0);
            const grandTotalSavings = totalProductSavings + billDiscount;
            const savingsPercent = totalMrpValue > 0 ? Math.round((grandTotalSavings / totalMrpValue) * 100) : 0;
            const finalTotal = Number(receipt.totalAmount || receipt.total || 0);

            return (
              <>
                <div className="bg-zinc-50 dark:bg-zinc-950/60 py-3 px-6 space-y-1.5 text-xs border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex justify-between text-zinc-500">
                    <span>Total Items / Qty:</span>
                    <span>{items.length} items ({totalQty} qty)</span>
                  </div>

                  {billDiscount > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                      <span>Discount:</span>
                      <span>- ₹{billDiscount.toFixed(2)}</span>
                    </div>
                  )}

                  <div className="flex justify-between items-center pt-2.5 mt-2 border-t border-zinc-900 dark:border-zinc-100 text-base font-black text-zinc-900 dark:text-zinc-100">
                    <span>NET PAYABLE</span>
                    <span className="flex items-center text-lg"><IndianRupee className="h-4 w-4 mr-0.5" />{finalTotal.toFixed(2)}</span>
                  </div>

                  {receipt.cashTendered && Number(receipt.cashTendered) > 0 && (
                    <div className="flex justify-between text-xs text-zinc-600 dark:text-zinc-400 pt-1.5 border-t border-dashed">
                      <span>Cash Tendered:</span>
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">₹{Number(receipt.cashTendered).toFixed(2)}</span>
                    </div>
                  )}
                  {Number(receipt.changeReturn || 0) > 0 && (
                    <div className="flex justify-between text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <span>Change Return:</span>
                      <span>₹{Number(receipt.changeReturn).toFixed(2)}</span>
                    </div>
                  )}
                </div>

                {/* Savings Banner - Clean & Minimal */}
                {grandTotalSavings > 0 && (
                  <div className="mx-6 my-3 py-2 px-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-lg text-center font-bold text-xs text-emerald-700 dark:text-emerald-300">
                    ✨ You Saved: ₹{grandTotalSavings.toFixed(2)} ({savingsPercent}% savings)
                  </div>
                )}
              </>
            );
          })()}

          {/* Dynamic UPI Payment QR Code (Shown only for UPI / Split-UPI payments) */}
          {(() => {
            const isUpiBill =
              receipt.paymentMethod === 'upi' ||
              (receipt.splitAmounts && Number(receipt.splitAmounts.upi || 0) > 0);
            const rawUpiId = String(receipt.shopUpiId || '').trim();
            const phoneDigits = String(receipt.shopPhone || '').replace(/\D/g, '').slice(-10);
            const effectiveUpiId = rawUpiId || (phoneDigits ? `${phoneDigits}@upi` : '');
            const finalTotal = Number(receipt.totalAmount || receipt.total || 0);
            const upiPayAmount =
              receipt.splitAmounts && Number(receipt.splitAmounts.upi || 0) > 0
                ? Number(receipt.splitAmounts.upi)
                : finalTotal;
            const billId = String(receipt.id || '').slice(-8).toUpperCase();
            const shopName = String(receipt.shopName || 'Kirana Store').trim();

            if (!isUpiBill || !effectiveUpiId || upiPayAmount <= 0) return null;

            const upiUri = `upi://pay?pa=${encodeURIComponent(effectiveUpiId)}&pn=${encodeURIComponent(shopName)}&am=${upiPayAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Bill ' + billId)}`;

            return (
              <div className="mx-6 my-4 p-4 rounded-2xl bg-gradient-to-b from-indigo-50/70 to-blue-50/70 dark:from-indigo-950/40 dark:to-blue-950/40 border border-indigo-200 dark:border-indigo-800 text-center flex flex-col items-center">
                <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950 dark:text-indigo-200 mb-2.5">
                  <Smartphone className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Scan to Pay ₹{upiPayAmount.toFixed(2)} via UPI</span>
                </div>
                <div className="bg-white p-3 rounded-2xl shadow-sm border border-indigo-100">
                  <QRCodeSVG
                    value={upiUri}
                    size={140}
                    level="M"
                    includeMargin={false}
                  />
                </div>
                <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mt-2">
                  Google Pay • PhonePe • Paytm • Any UPI App
                </p>
                <p className="text-[10px] font-mono text-zinc-500 mt-0.5">
                  UPI ID: {effectiveUpiId}
                </p>
              </div>
            );
          })()}

          {/* Footer */}
          <div className="pt-4 pb-2 px-6 text-center space-y-1 border-t border-zinc-100 dark:border-zinc-800">
            <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100">Thank You For Shopping!</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Please visit again 🙏</p>
            <p className="text-[10px] text-zinc-400 mt-2">Nayashi Kirana Smart POS</p>
          </div>
          
          {/* Decorative Zigzag Bottom */}
          <div className="absolute -bottom-2 left-0 right-0 h-4 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMCIgaGVpZ2h0PSIxMCI+PHBvbHlnb24gcG9pbnRzPSIwLDEwIDEwLDAgMjAsMTAiIGZpbGw9IiNmMTRiNTciLz48L3N2Zz4=')] opacity-5 dark:opacity-10 print:hidden"></div>
        </div>
      </div>
    </div>
  );
}
