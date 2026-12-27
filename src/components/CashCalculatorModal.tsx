import { useNavigate } from 'react-router-dom';
import { Calculator, X, ExternalLink } from 'lucide-react';
import { CashCalculatorWorkspace } from './CashCalculatorWorkspace';

export interface CashCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'cash' | 'normal';
  expectedCashDefault?: number;
  onApplyTotal?: (totalAmount: number, breakdownNote?: string) => void;
  applyButtonLabel?: string;
}

export function CashCalculatorModal({
  isOpen,
  onClose,
  initialTab = 'cash',
  expectedCashDefault,
  onApplyTotal,
  applyButtonLabel
}: CashCalculatorModalProps) {
  const navigate = useNavigate();

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[210] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-150 no-print"
      onClick={onClose}
    >
      <div
        className="bg-card text-card-foreground border border-border rounded-t-3xl sm:rounded-3xl shadow-2xl w-full max-w-xl max-h-[94dvh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-border bg-muted/35 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#0C831F]/12 text-[#0C831F] dark:text-emerald-400 flex items-center justify-center">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-foreground leading-tight">Cash &amp; Store Calculator</h2>
              <p className="text-[11px] text-muted-foreground">Notes/Coins Galla Counter + Standard Calculator</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/calculator');
              }}
              className="px-2.5 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              title="Open full-screen Cash Calculator page"
            >
              <span>Full Page</span>
              <ExternalLink className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-full bg-muted hover:bg-muted/80 flex items-center justify-center text-foreground cursor-pointer"
              aria-label="Close calculator"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <CashCalculatorWorkspace
            variant="modal"
            initialTab={initialTab}
            expectedCashDefault={expectedCashDefault}
            onApplyTotal={onApplyTotal}
            applyButtonLabel={applyButtonLabel}
            onCloseModal={onClose}
            onOpenFullPage={() => {
              onClose();
              navigate('/calculator');
            }}
          />
        </div>
      </div>
    </div>
  );
}
