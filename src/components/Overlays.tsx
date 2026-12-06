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
            ? 'bg-[#B42318] text-white border-[#911B12]'
            : isSuccess
            ? 'bg-[#1A1613] text-[#F6F3EE] border-[#332B25]'
            : 'bg-[#A16207] text-white border-[#854D0E]'
        }`}
      >
        <div className="shrink-0 mt-0.5">
          {isDenied ? (
            <ShieldAlert className="w-5 h-5" />
          ) : isSuccess ? (
            <CheckCircle2 className="w-5 h-5 text-[#E2B485]" />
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
      className="fixed inset-0 z-50 bg-[#1A1613]/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm bg-white border border-[#E6DFD5] rounded-2xl p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-lg font-semibold text-[#1A1613]">{dialog.title}</h3>
        <p className="text-sm text-[#6B6259] mt-2 leading-relaxed">{dialog.message}</p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-xl border border-[#E6DFD5] text-sm font-semibold text-[#4A423B] hover:bg-[#F6F3EE] transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmClick}
            className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap ${
              dialog.destructive
                ? 'bg-[#B42318] hover:bg-[#911B12]'
                : 'bg-[#B47B44] hover:bg-[#966332]'
            }`}
          >
            {dialog.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
