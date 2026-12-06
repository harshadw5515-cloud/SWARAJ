import React from 'react';
import { ShieldAlert, CheckCircle2, AlertTriangle, X } from 'lucide-react';

export interface AlertBannerState {
  type: 'denied' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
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

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md"
    >
      <div
        className={`rounded-xl border px-4 py-3.5 shadow-xl flex items-start gap-3 ${
          isDenied
            ? 'bg-[#DC2626] text-white border-[#B91C1C]'
            : isSuccess
            ? 'bg-gradient-to-r from-[#131C26] to-[#1E2D3D] text-[#F8FAFC] border-[#2A3B4D]'
            : 'bg-[#B45309] text-white border-[#92400E]'
        }`}
      >
        <div className="shrink-0 mt-0.5">
          {isDenied ? (
            <ShieldAlert className="w-5 h-5" />
          ) : isSuccess ? (
            <CheckCircle2 className="w-5 h-5 text-[#E08A3C]" />
          ) : (
            <AlertTriangle className="w-5 h-5" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold leading-snug">{alert.title}</p>
          <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{alert.message}</p>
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
        className={`w-full max-w-sm bg-white border border-[#CBD5E1] border-l-4 ${
          dialog.destructive ? 'border-l-[#DC2626]' : 'border-l-[#D97706]'
        } rounded-2xl overflow-hidden shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 pt-5 pb-4 bg-[#F8FAFC] border-b border-[#E2E8F0]">
          <h3 className="text-lg font-bold text-[#0F172A] tracking-tight">{dialog.title}</h3>
        </div>
        <div className="px-6 py-4">
          <p className="text-sm text-[#475569] leading-relaxed">{dialog.message}</p>
        </div>
        <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-xl border border-[#CBD5E1] bg-white text-sm font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmClick}
            className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shadow-xs ${
              dialog.destructive
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#D97706] hover:bg-[#B45309]'
            }`}
          >
            {dialog.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
