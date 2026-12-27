import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calculator, ArrowLeft, Wallet, Zap } from 'lucide-react';
import { Button } from '../components/ui/button';
import { CashCalculatorWorkspace } from '../components/CashCalculatorWorkspace';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';

export default function CashCalculator() {
  const { shopData } = useAuth();
  const navigate = useNavigate();
  const [liveGallaCash, setLiveGallaCash] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const loadTodayGalla = async () => {
      try {
        const [txs, exps] = await Promise.all([
          api.transactions.list({ limit: 300 }).catch(() => []),
          api.expenses.list().catch(() => [])
        ]);
        if (!active) return;

        const now = new Date();
        const isToday = (val: any) => {
          if (!val) return false;
          let str = String(val).trim();
          if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(str) && !str.includes('Z') && !str.includes('+')) {
            str = str.replace(' ', 'T') + 'Z';
          }
          const d = new Date(str);
          return (
            !isNaN(d.getTime()) &&
            d.getFullYear() === now.getFullYear() &&
            d.getMonth() === now.getMonth() &&
            d.getDate() === now.getDate()
          );
        };

        let cashSalesToday = 0;
        if (Array.isArray(txs)) {
          for (const tx of txs) {
            if (!tx || tx.isDeleted || !isToday(tx.createdAt)) continue;
            const method = String(tx.paymentMethod || 'cash').toLowerCase();
            if (method === 'split' && tx.splitAmounts) {
              cashSalesToday += Number(tx.splitAmounts.cash || 0);
            } else if (method === 'cash') {
              cashSalesToday += Number(tx.totalAmount || 0);
            }
          }
        }

        let expensesToday = 0;
        if (Array.isArray(exps)) {
          for (const ex of exps) {
            if (ex && isToday(ex.createdAt || ex.date)) {
              expensesToday += Number(ex.amount || 0);
            }
          }
        }

        setLiveGallaCash(Math.max(0, cashSalesToday - expensesToday));
      } catch {}
    };

    loadTodayGalla();
    return () => {
      active = false;
    };
  }, [shopData?.shopId]);

  return (
    <div className="space-y-5 pb-12 animate-fadeInUp">
      {/* Crisp Page Header */}
      <div className="rounded-3xl bg-card border border-border p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#0C831F]/10 text-[#0C831F] dark:text-emerald-300 border border-[#0C831F]/20 uppercase tracking-wider">
              <Calculator className="h-3 w-3" /> Cash &amp; Math Tools
            </span>
            {liveGallaCash !== null && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 tabular-nums">
                <Wallet className="h-3 w-3" /> Today&apos;s System Galla: ₹{Math.round(liveGallaCash).toLocaleString('en-IN')}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground mt-1.5">
            Cash Counter &amp; Store Calculator
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Count currency notes (₹500 to ₹10) &amp; coins, verify drawer balance, or calculate GST &amp; wholesale margins.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate('/pos')}
            className="h-10 px-4 rounded-xl bg-[#0C831F] hover:bg-emerald-700 text-white border-0 font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Zap className="h-3.5 w-3.5 fill-white" /> POS Billing
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate(-1)}
            className="h-10 px-3.5 rounded-xl font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Button>
        </div>
      </div>

      {/* Interactive Dual Workspace */}
      <CashCalculatorWorkspace variant="page" liveGallaCash={liveGallaCash} />
    </div>
  );
}
