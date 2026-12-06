import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { LogOut } from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import {
  auth,
  ensureWorkspaceExists,
  loadUserSessionPreference,
  saveUserSessionPreference,
  signInWithGoogleDevice,
  signOutGoogleDevice,
  subscribeFactoryData,
} from './firebase';
import {
  canOpenScreen,
  FACTORY_ACCOUNTS,
  type AppScreen,
  type AssemblyLog,
  type FactorySession,
  type MachineItem,
  type MachineNote,
  type MaterialPart,
  type MaterialTemplate,
  type OrderItem,
  type StockItem,
  type StockLog,
  type SubOrderItem,
  type TimelineEvent,
  type WorkerItem,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  AlertOverlay,
  ConfirmDialog,
  type AlertBannerState,
  type ConfirmDialogState,
} from './components/Overlays';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/DashboardView';
import { ProductionView } from './components/ProductionView';
import { StockInventoryView } from './components/StockInventoryView';
import { OrderTrackingView } from './components/OrderTrackingView';
import { AnalyticsView } from './components/AnalyticsView';
import { MaterialCalculatorView } from './components/MaterialCalculatorView';
import {
  readStoredAgingThreshold,
  saveStoredAgingThreshold,
} from './utils/stageAging';

const SESSION_STORAGE_KEY = 'swaraj_factory_session_v1';

function readStoredSession(): FactorySession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FactorySession>;
    if (!parsed.email || !parsed.role) return null;
    const validAccount = FACTORY_ACCOUNTS.find(
      (a) => a.email.toLowerCase() === parsed.email?.toLowerCase()
    );
    if (!validAccount) return null;
    return {
      email: validAccount.email,
      role: validAccount.role,
      label: validAccount.label,
      rememberMe: Boolean(parsed.rememberMe),
    };
  } catch {
    return null;
  }
}

function SwarajFactoryApp() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [workspaceReady, setWorkspaceReady] = useState(false);

  const [session, setSession] = useState<FactorySession | null>(() => readStoredSession());
  const [screen, setScreen] = useState<AppScreen>('dashboard');
  const [agingThresholdHours, setAgingThresholdHours] = useState<number>(() =>
    readStoredAgingThreshold()
  );
  const [orderJumpTarget, setOrderJumpTarget] = useState<{
    orderId: string;
    subOrderId?: string;
  } | null>(null);

  // Live Firestore collections
  const [machines, setMachines] = useState<MachineItem[]>([]);
  const [machineNotes, setMachineNotes] = useState<MachineNote[]>([]);
  const [workers, setWorkers] = useState<WorkerItem[]>([]);
  const [assemblyLogs, setAssemblyLogs] = useState<AssemblyLog[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [stockLogs, setStockLogs] = useState<StockLog[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [subOrders, setSubOrders] = useState<SubOrderItem[]>([]);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);
  const [materialTemplates, setMaterialTemplates] = useState<MaterialTemplate[]>([]);
  const [materialParts, setMaterialParts] = useState<MaterialPart[]>([]);

  // Global alerts & confirm dialog
  const [alertBanner, setAlertBanner] = useState<AlertBannerState | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const alertTimerRef = useRef<number | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const showAlert = useCallback((next: AlertBannerState, durationMs = 3600) => {
    setAlertBanner(next);
    if (alertTimerRef.current) {
      window.clearTimeout(alertTimerRef.current);
    }
    alertTimerRef.current = window.setTimeout(() => {
      setAlertBanner(null);
    }, durationMs);
  }, []);

  const showDenied = useCallback(
    (reason: string) => {
      showAlert({
        type: 'denied',
        title: 'Access Denied',
        message: reason,
      });
    },
    [showAlert]
  );

  const showSuccess = useCallback(
    (msg: string) => {
      showAlert({
        type: 'success',
        title: 'Saved',
        message: msg,
      });
    },
    [showAlert]
  );

  const showWarning = useCallback(
    (title: string, message: string) => {
      showAlert(
        {
          type: 'warning',
          title,
          message,
        },
        5200
      );
    },
    [showAlert]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthLoading(false);

      if (!user) {
        setWorkspaceReady(false);
        return;
      }

      try {
        await ensureWorkspaceExists(user.uid);
        setWorkspaceReady(true);
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
        return;
      }

      try {
        const pref = await loadUserSessionPreference(user.uid);
        if (pref && pref.lastFactoryEmail && pref.rememberMe && !readStoredSession()) {
          const matched = FACTORY_ACCOUNTS.find(
            (a) => a.email.toLowerCase() === pref.lastFactoryEmail.toLowerCase()
          );
          if (matched) {
            const restored: FactorySession = {
              email: matched.email,
              role: matched.role,
              label: matched.label,
              rememberMe: true,
            };
            setSession(restored);
            localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(restored));
          }
        }
      } catch {
        // Non-blocking preference lookup; local session & live sync continue normally
      }
    });

    return () => unsub();
  }, []);

  // Live Firestore real-time subscriptions once Google Auth & Workspace are ready
  useEffect(() => {
    if (!firebaseUser || !workspaceReady) return;

    const unsub = subscribeFactoryData({
      onMachines: setMachines,
      onMachineNotes: setMachineNotes,
      onWorkers: setWorkers,
      onAssemblyLogs: setAssemblyLogs,
      onStockItems: setStockItems,
      onStockLogs: setStockLogs,
      onOrders: setOrders,
      onSubOrders: setSubOrders,
      onTimelineEvents: setTimelineEvents,
      onMaterialTemplates: setMaterialTemplates,
      onMaterialParts: setMaterialParts,
      onError: (err) => setFatalError(err),
    });

    return () => unsub();
  }, [firebaseUser, workspaceReady]);

  const handleGoogleSignIn = async () => {
    await signInWithGoogleDevice();
  };

  const handleGoogleSignOut = async () => {
    setConfirmDialog(null);
    await signOutGoogleDevice();
    setSession(null);
    setScreen('dashboard');
    localStorage.removeItem(SESSION_STORAGE_KEY);
  };

  const handleFactoryLogin = async (nextSession: FactorySession) => {
    setSession(nextSession);
    setScreen('dashboard');
    if (nextSession.rememberMe) {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
    if (firebaseUser) {
      try {
        await saveUserSessionPreference(
          firebaseUser.uid,
          nextSession.email,
          nextSession.role,
          nextSession.rememberMe
        );
      } catch {
        // Non-blocking preference sync
      }
    }
  };

  const handleFactoryLogout = async () => {
    setConfirmDialog(null);
    setSession(null);
    setScreen('dashboard');
    localStorage.removeItem(SESSION_STORAGE_KEY);
    if (firebaseUser) {
      try {
        await saveUserSessionPreference(firebaseUser.uid, '', '', false);
      } catch {
        // Non-blocking preference clear
      }
    }
  };

  const handleNavigate = (target: AppScreen) => {
    if (!session) return;
    setConfirmDialog(null);
    if (!canOpenScreen(session.role, target)) {
      const moduleNames: Record<AppScreen, string> = {
        dashboard: 'Dashboard',
        production: 'Production',
        stock: 'Stock Inventory',
        orders: 'Order Tracking & Handover',
        analytics: 'Analytics & Reports',
        materials: 'Material Calculator',
      };
      showDenied(
        `Denied: ${session.role} role does not have permission to open ${moduleNames[target]}.`
      );
      return;
    }
    setScreen(target);
  };

  const handleChangeAgingThreshold = useCallback((hours: number) => {
    const safe = Math.max(1, Math.min(720, Math.floor(hours) || 24));
    setAgingThresholdHours(safe);
    saveStoredAgingThreshold(safe);
  }, []);

  const handleOpenOrderFromDashboard = useCallback(
    (orderId: string, subOrderId?: string) => {
      if (!session) return;
      setConfirmDialog(null);
      if (!canOpenScreen(session.role, 'orders')) {
        showDenied(
          `Denied: ${session.role} role does not have permission to open Order Tracking & Handover.`
        );
        return;
      }
      setOrderJumpTarget({ orderId, subOrderId });
      setScreen('orders');
    },
    [session, showDenied]
  );

  const handleConfirmExecute = useCallback(() => {
    if (!confirmDialog) return;
    const action = confirmDialog.onConfirm;
    // Close modal immediately & synchronously before running async Firestore work
    setConfirmDialog(null);
    void Promise.resolve()
      .then(() => action())
      .catch((err) => {
        showAlert(
          {
            type: 'error',
            title: 'Action Failed',
            message: err instanceof Error ? err.message : 'Unable to complete action. Please try again.',
          },
          5000
        );
      });
  }, [confirmDialog, showAlert]);

  // Show Login View if Google device sync isn't connected OR factory role account isn't signed in
  if (!firebaseUser || !session) {
    return (
      <>
        <AlertOverlay alert={alertBanner} onClose={() => setAlertBanner(null)} />
        <LoginView
          firebaseUser={firebaseUser}
          authLoading={authLoading}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSignOut={handleGoogleSignOut}
          onFactoryLogin={handleFactoryLogin}
        />
      </>
    );
  }

  const isExecutiveScreen = screen === 'dashboard' || screen === 'analytics';

  return (
    <div
      className={`min-h-screen flex flex-col ${
        isExecutiveScreen
          ? 'bg-[#F4F6F9] text-slate-900'
          : 'bg-[#F6F3EE] text-[#1A1613]'
      }`}
    >
      <AlertOverlay alert={alertBanner} onClose={() => setAlertBanner(null)} />
      <ConfirmDialog
        dialog={confirmDialog}
        onClose={() => setConfirmDialog(null)}
        onConfirm={handleConfirmExecute}
      />

      {/* Sleek High-Contrast Executive Top Bar */}
      <header
        className={`sticky top-0 z-30 backdrop-blur-md border-b transition-colors ${
          isExecutiveScreen
            ? 'bg-[#0B1120]/96 border-slate-800/90'
            : 'bg-[#1A1613]/96 border-[#2E2722]'
        }`}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setConfirmDialog(null);
              setScreen('dashboard');
            }}
            className={`flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer ${
              isExecutiveScreen ? 'font-sans' : 'font-display font-semibold text-[#F6F3EE]'
            }`}
          >
            <BrandMark className="w-7 h-7 text-white" />
            <span>SWARAJ FURNITURE</span>
          </button>

          <nav
            className={`hidden md:flex items-center gap-7 text-sm font-medium ${
              isExecutiveScreen ? 'text-slate-400' : 'text-[#BFB5A9]'
            }`}
          >
            {(
              [
                { id: 'dashboard', label: 'Dashboard' },
                { id: 'production', label: 'Production' },
                { id: 'stock', label: 'Stock' },
                { id: 'orders', label: 'Orders' },
                { id: 'analytics', label: 'Analytics' },
                ...(session.role === 'Admin'
                  ? [{ id: 'materials' as AppScreen, label: 'Materials' }]
                  : []),
              ] as { id: AppScreen; label: string }[]
            ).map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => handleNavigate(nav.id)}
                className={`py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  screen === nav.id
                    ? isExecutiveScreen
                      ? 'text-white font-semibold border-b-2 border-indigo-400'
                      : 'text-white font-semibold border-b-2 border-[#B47B44]'
                    : 'hover:text-white'
                }`}
              >
                {nav.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {screen === 'dashboard' ? (
              <span className="text-xs font-semibold text-slate-300 whitespace-nowrap">
                {session.role}
              </span>
            ) : (
              <>
                <span
                  className={`hidden sm:inline-block text-xs font-semibold whitespace-nowrap ${
                    isExecutiveScreen ? 'text-indigo-300' : 'text-[#D4A373]'
                  }`}
                >
                  {session.role}
                </span>
                <button
                  type="button"
                  onClick={handleFactoryLogout}
                  aria-label="Logout"
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isExecutiveScreen
                      ? 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white'
                      : 'bg-[#2A231E] hover:bg-[#3A312A] border border-[#433830] text-[#F6F3EE]'
                  }`}
                >
                  <LogOut
                    className={`w-3.5 h-3.5 ${
                      isExecutiveScreen ? 'text-indigo-300' : 'text-[#D4A373]'
                    }`}
                  />
                  <span>Logout</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 pb-10">
        {screen === 'dashboard' && (
          <DashboardView
            session={session}
            googleEmail={firebaseUser.email || ''}
            machines={machines}
            workers={workers}
            stockItems={stockItems}
            orders={orders}
            subOrders={subOrders}
            timelineEvents={timelineEvents}
            materialTemplatesCount={materialTemplates.length}
            agingThresholdHours={agingThresholdHours}
            onChangeAgingThreshold={handleChangeAgingThreshold}
            onOpenOrderItem={handleOpenOrderFromDashboard}
            onNavigate={handleNavigate}
            onLogout={handleFactoryLogout}
          />
        )}

        {screen === 'production' && (
          <ProductionView
            uid={firebaseUser.uid}
            session={session}
            machines={machines}
            machineNotes={machineNotes}
            workers={workers}
            assemblyLogs={assemblyLogs}
            stockItems={stockItems}
            onBack={() => setScreen('dashboard')}
            onDenied={showDenied}
            onSuccess={showSuccess}
            onNotice={showWarning}
            onConfirm={setConfirmDialog}
          />
        )}

        {screen === 'stock' && (
          <StockInventoryView
            uid={firebaseUser.uid}
            session={session}
            stockItems={stockItems}
            stockLogs={stockLogs}
            onBack={() => setScreen('dashboard')}
            onDenied={showDenied}
            onSuccess={showSuccess}
            onConfirm={setConfirmDialog}
          />
        )}

        {screen === 'orders' && (
          <OrderTrackingView
            uid={firebaseUser.uid}
            session={session}
            orders={orders}
            subOrders={subOrders}
            timelineEvents={timelineEvents}
            agingThresholdHours={agingThresholdHours}
            initialJumpTarget={orderJumpTarget}
            onClearJumpTarget={() => setOrderJumpTarget(null)}
            onBack={() => setScreen('dashboard')}
            onDenied={showDenied}
            onSuccess={showSuccess}
            onConfirm={setConfirmDialog}
          />
        )}

        {screen === 'analytics' && (
          <AnalyticsView
            orders={orders}
            subOrders={subOrders}
            stockItems={stockItems}
            stockLogs={stockLogs}
            machines={machines}
            machineNotes={machineNotes}
            workers={workers}
            assemblyLogs={assemblyLogs}
            materialTemplates={materialTemplates}
            materialParts={materialParts}
            onBack={() => setScreen('dashboard')}
          />
        )}

        {screen === 'materials' && session.role === 'Admin' && (
          <MaterialCalculatorView
            uid={firebaseUser.uid}
            session={session}
            templates={materialTemplates}
            parts={materialParts}
            onBack={() => setScreen('dashboard')}
            onDenied={showDenied}
            onSuccess={showSuccess}
            onConfirm={setConfirmDialog}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SwarajFactoryApp />
    </ErrorBoundary>
  );
}
