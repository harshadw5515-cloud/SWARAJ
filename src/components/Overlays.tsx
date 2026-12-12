import React from 'react';
import { ShieldAlert, CheckCircle2, AlertTriangle, X } from 'lucide-react';

export interface AlertBannerState {
  type: 'denied' | 'success' | 'warning' | 'error';
  title: string;
  message?: string;
}

export function AlertOverlay({
  alert,
  onClose,
}: {
  alert: AlertBannerState | null;
  onClose: () => void;
}) {
  if (!alert) return null;

  const isDenied = alert.type === 'denied';
  const isSuccess = alert.type === 'success';

  if (isDenied) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-auto max-w-[calc(100%-2rem)]"
      >
        <div className="rounded-xl border border-[#B91C1C] bg-[#DC2626] text-white pl-4 pr-2.5 py-2.5 shadow-xl flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <p className="text-sm font-bold leading-none whitespace-nowrap">Access Denied</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close alert"
            className="shrink-0 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md"
    >
      <div
        className={`rounded-xl border px-4 py-3.5 shadow-xl flex items-start gap-3 ${
          isSuccess
            ? 'bg-gradient-to-r from-[#131C26] to-[#1E2D3D] text-[#F8FAFC] border-[#2A3B4D]'
            : 'bg-[#B45309] text-white border-[#92400E]'
        }`}
      >
        <div className="shrink-0 mt-0.5">
          {isSuccess ? (
            <CheckCircle2 className="w-5 h-5 text-[#E08A3C]" />
          ) : (
            <AlertTriangle className="w-5 h-5" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold leading-snug">{alert.title}</p>
          {alert.message && (
            <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{alert.message}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close alert"
          className="shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({
  dialog,
  onClose,
  onConfirm,
}: {
  dialog: ConfirmDialogState | null;
  onClose: () => void;
  onConfirm?: () => void;
  busy?: boolean;
}) {
  React.useEffect(() => {
    if (!dialog) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dialog, onClose]);

  if (!dialog) return null;

  const handleConfirmClick = () => {
    if (onConfirm) {
      onConfirm();
      return;
    }
    const action = dialog.onConfirm;
    onClose();
    void Promise.resolve(action());
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 pt-5 pb-4 bg-slate-50/85 border-b border-slate-200/80">
          <h3 className="text-lg font-bold text-[#0F172A] tracking-tight">{dialog.title}</h3>
        </div>
        <div className="px-6 py-4">
          <p className="text-sm text-[#475569] leading-relaxed">{dialog.message}</p>
        </div>
        <div className="px-6 py-4 bg-slate-50/85 border-t border-slate-200/80 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-lg border border-slate-200/90 bg-white text-sm font-semibold text-[#334155] hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmClick}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shadow-xs ${
              dialog.destructive
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#EA580C] hover:bg-[#C2410C]'
            }`}
          >
            {dialog.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
