import React, { useEffect, useRef, useState } from 'react';
import { Camera, QrCode, Search, X, AlertCircle, CheckCircle2 } from 'lucide-react';

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorInstance {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
}

export interface QrScannerModalProps {
  onCodeDetected: (code: string) => { ok: boolean; error?: string };
  onClose: () => void;
}

export function QrScannerModal({ onCodeDetected, onClose }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanAtRef = useRef<number>(0);

  const [manualCode, setManualCode] = useState('');
  const [cameraState, setCameraState] = useState<'starting' | 'scanning' | 'no-detector' | 'unavailable'>('starting');
  const [statusMessage, setStatusMessage] = useState('Starting camera scanner...');
  const [scanError, setScanError] = useState('');

  const stopCamera = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function initScanner() {
      const hasMediaDevices =
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices) &&
        typeof navigator.mediaDevices.getUserMedia === 'function';

      if (!hasMediaDevices) {
        if (!cancelled) {
          setCameraState('unavailable');
          setStatusMessage('Camera is unavailable on this browser. Enter the Order No or Sub-order ID below.');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        const DetectorCtor = (
          window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
        ).BarcodeDetector;

        if (!DetectorCtor) {
          setCameraState('no-detector');
          setStatusMessage(
            'Live camera preview is active, but automatic barcode detection is not supported on this browser. Type the printed code below to open the order.'
          );
          return;
        }

        const detector = new DetectorCtor({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a'],
        });

        setCameraState('scanning');
        setStatusMessage('Point the camera at a Main Order QR code to open the order');

        const scanLoop = async () => {
          if (cancelled) return;
          const now = Date.now();
          if (
            videoRef.current &&
            videoRef.current.readyState >= 2 &&
            now - lastScanAtRef.current >= 180
          ) {
            lastScanAtRef.current = now;
            try {
              const results = await detector.detect(videoRef.current);
              if (!cancelled && results.length > 0 && results[0].rawValue) {
                const raw = results[0].rawValue.trim();
                const outcome = onCodeDetected(raw);
                if (outcome.ok) {
                  stopCamera();
                  return;
                } else {
                  setScanError(outcome.error || `No matching order found for "${raw}".`);
                }
              }
            } catch {
              // Ignore single-frame detection errors and continue scanning
            }
          }
          if (!cancelled) {
            rafRef.current = window.requestAnimationFrame(() => {
              void scanLoop();
            });
          }
        };

        rafRef.current = window.requestAnimationFrame(() => {
          void scanLoop();
        });
      } catch {
        if (!cancelled) {
          setCameraState('unavailable');
          setStatusMessage(
            'Camera permission was denied or no camera was detected. Use manual code lookup below.'
          );
        }
      }
    }

    void initScanner();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [onCodeDetected]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    setScanError('');
    const outcome = onCodeDetected(cleaned);
    if (outcome.ok) {
      stopCamera();
    } else {
      setScanError(outcome.error || `No order or sub-order found matching "${cleaned}".`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/75 rounded-xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/85 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-orange-50 border border-orange-200/90 text-[#EA580C] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#0F172A]">
                Scan Order QR
              </h3>
              <p className="text-xs text-[#475569]">
                Scan an Order QR code to open it immediately
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close scanner"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/75 hover:text-[#0F172A] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Live Camera Viewfinder */}
          <div className="relative rounded-xl overflow-hidden bg-[#131C26] aspect-[4/3] flex items-center justify-center border border-[#2A3B4D]">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${
                cameraState === 'unavailable' ? 'hidden' : 'block'
              }`}
            />

            {cameraState === 'unavailable' && (
              <div className="px-6 text-center space-y-2">
                <Camera className="w-9 h-9 text-[#E08A3C] mx-auto opacity-90" />
                <p className="text-xs font-semibold text-[#F8FAFC]">Camera Preview Unavailable</p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Type or paste the Sub-order ID or Order No below to jump directly to the order.
                </p>
              </div>
            )}

            {/* Corner Reticle Overlay when Camera is Active */}
            {(cameraState === 'scanning' || cameraState === 'no-detector') && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-48 h-48 relative">
                  <span className="absolute top-0 left-0 w-6 h-6 border-t-3 border-l-3 border-[#E08A3C] rounded-tl-md" />
                  <span className="absolute top-0 right-0 w-6 h-6 border-t-3 border-r-3 border-[#E08A3C] rounded-tr-md" />
                  <span className="absolute bottom-0 left-0 w-6 h-6 border-b-3 border-l-3 border-[#E08A3C] rounded-bl-md" />
                  <span className="absolute bottom-0 right-0 w-6 h-6 border-b-3 border-r-3 border-[#E08A3C] rounded-br-md" />
                </div>
              </div>
            )}
          </div>

          {/* Scanner Status Strip */}
          <div className="rounded-lg bg-slate-50/90 border border-slate-200/85 px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#334155]">
            {cameraState === 'scanning' ? (
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
            )}
            <p className="leading-snug">{statusMessage}</p>
          </div>

          {scanError && (
            <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-[#B91C1C]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{scanError}</p>
            </div>
          )}

          {/* Manual Code Input Fallback */}
          <form onSubmit={handleManualSubmit} className="space-y-2 pt-3 border-t border-slate-200/80">
            <label className="block text-[11px] font-bold text-[#334155]">
              MANUAL CODE ENTRY (SUB-ORDER ID OR ORDER NO)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => {
                    setManualCode(e.target.value);
                    if (scanError) setScanError('');
                  }}
                  placeholder="e.g. 001-A or 001"
                  className="w-full h-11 pl-9 pr-3 rounded-lg border border-slate-200/90 bg-slate-50/75 focus:bg-white text-sm font-mono font-semibold text-[#0F172A] placeholder:text-[#94A3B8] placeholder:font-sans placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer transition-colors"
              >
                Open
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
