import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  onSnapshot,
  persistentLocalCache,
  persistentSingleTabManager,
  query,
  serverTimestamp,
  setDoc,
  setLogLevel,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  buildFabricSummary,
  canModifyExistingOrder,
  deriveStageFromCounts,
  formatTodayDate,
  getSubOrderStageCounts,
  isPhotoRequiredForTransition,
  normalizeFabricValue,
  normalizePanelShift,
  type AssemblyLog,
  type FactoryRole,
  type FactorySession,
  type MachineDivision,
  type MachineItem,
  type MachineNote,
  type MachineType,
  type MaterialPart,
  type MaterialScaleMode,
  type MaterialTemplate,
  type MeasurementUnit,
  type OrderItem,
  type OrderStatus,
  type PanelShift,
  type ProductionDivision,
  getStockBucket,
  getStockSizeEntries,
  hasNamedStockSizes,
  normalizeProductCode,
  normalizeStockCategoryName,
  normalizeStockSizeLabel,
  sanitizeStockSizeCounts,
  STOCK_GENERAL_SIZE,
  type StockBucket,
  type StockCategory,
  type StockItem,
  type StockLog,
  type StockLogAction,
  type SubOrderBatchBucket,
  type SubOrderItem,
  type SubOrderStage,
  type SubOrderStageCounts,
  type TimelineEvent,
  type WorkerItem,
} from './types';

export const WORKSPACE_ID = 'swaraj-main';

// Silence Firestore SDK's internal transient offline/reconnect console.error chatter;
// real permission, validation, and write errors are still caught and surfaced via handleFirestoreError.
setLogLevel('silent');

const app = initializeApp(firebaseConfig);
function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager({ forceOwnership: true }),
        }),
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 20 },
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
          experimentalForceLongPolling: true,
          experimentalLongPollingOptions: { timeoutSeconds: 20 },
          ignoreUndefinedProperties: true,
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
}
export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isOfflineOrUnavailableError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code).toLowerCase()
      : '';
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('network-request-failed') ||
    msg.includes('failed to get document because the client is offline')
  );
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void enableNetwork(db).catch(() => {
      // Ignore transient reconnect errors while network stabilizes
    });
  });
}

async function testConnection() {
  try {
    // Wait until Firebase Auth settles so Firestore opens a single authenticated stream
    await auth.authStateReady();
  } catch {
    // Proceed cleanly if authStateReady is unavailable
  }
  if (!auth.currentUser) {
    return;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      // Retry once after a brief delay for scale-to-zero / mobile network wake-up
      await new Promise((resolve) => setTimeout(resolve, 2500));
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return;
      }
      try {
        await enableNetwork(db);
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (isOfflineOrUnavailableError(retryError)) {
          console.warn(
            'Cloud Firestore is temporarily unreachable; operating with local cache until connection recovers.'
          );
        }
      }
    }
  }
}
void testConnection();

export async function signInWithGoogleDevice(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogleDevice(): Promise<void> {
  await signOut(auth);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function parseTimestamp(val: unknown): Date {
  if (val instanceof Timestamp) return val.toDate();
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: unknown }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate();
  }
  return new Date();
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function sanitizeDate(val: string): string {
  const trimmed = val.trim();
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(trimmed)) return trimmed;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function ensureWorkspaceExists(uid: string): Promise<void> {
  const wsPath = `workspaces/${WORKSPACE_ID}`;
  const wsRef = doc(db, 'workspaces', WORKSPACE_ID);
  try {
    const snap = await getDoc(wsRef);
    if (!snap.exists()) {
      await setDoc(wsRef, {
        workspaceId: WORKSPACE_ID,
        name: 'Swaraj Factory',
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      console.warn('Firestore momentarily offline during workspace check; live listeners will sync automatically.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

export async function saveUserSessionPreference(
  uid: string,
  lastFactoryEmail: string,
  lastFactoryRole: FactoryRole | '',
  rememberMe: boolean
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    const existing = await getDoc(userRef);
    if (!existing.exists()) {
      await setDoc(userRef, {
        uid,
        lastFactoryEmail: clampString(lastFactoryEmail, 120),
        lastFactoryRole,
        rememberMe,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        lastFactoryEmail: clampString(lastFactoryEmail, 120),
        lastFactoryRole,
        rememberMe,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      console.warn('Firestore momentarily offline while saving session preference.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function loadUserSessionPreference(
  uid: string
): Promise<{ lastFactoryEmail: string; lastFactoryRole: FactoryRole | ''; rememberMe: boolean } | null> {
  const userPath = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      lastFactoryEmail: typeof d.lastFactoryEmail === 'string' ? d.lastFactoryEmail : '',
      lastFactoryRole: (typeof d.lastFactoryRole === 'string' ? d.lastFactoryRole : '') as FactoryRole | '',
      rememberMe: Boolean(d.rememberMe),
    };
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      console.warn('Firestore momentarily offline while loading session preference.');
      return null;
    }
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

// --- Real-Time Listeners ---

export interface FactoryCollectionsCallbacks {
  onMachines: (items: MachineItem[]) => void;
  onMachineNotes: (items: MachineNote[]) => void;
  onWorkers: (items: WorkerItem[]) => void;
  onAssemblyLogs: (items: AssemblyLog[]) => void;
  onStockCategories: (items: StockCategory[]) => void;
  onStockItems: (items: StockItem[]) => void;
  onStockLogs: (items: StockLog[]) => void;
  onOrders: (items: OrderItem[]) => void;
  onSubOrders: (items: SubOrderItem[]) => void;
  onTimelineEvents: (items: TimelineEvent[]) => void;
  onMaterialTemplates: (items: MaterialTemplate[]) => void;
  onMaterialParts: (items: MaterialPart[]) => void;
  onError: (err: Error) => void;
}

export function subscribeFactoryData(cb: FactoryCollectionsCallbacks): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  const attach = <T>(
    colName: string,
    mapper: (id: string, d: Record<string, unknown>) => T,
    onData: (items: T[]) => void
  ) => {
    const path = `workspaces/${WORKSPACE_ID}/${colName}`;
    const q = query(
      collection(db, 'workspaces', WORKSPACE_ID, colName),
      where('workspaceId', '==', WORKSPACE_ID)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((docSnap) => mapper(docSnap.id, docSnap.data()));
        onData(rows);
      },
      (error) => {
        if (isOfflineOrUnavailableError(error)) {
          console.warn(`Firestore listener momentarily offline on ${path}; reconnecting...`);
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
    unsubs.push(unsub);
  };

  attach<MachineItem>(
    'machines',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      division: (d.division === 'Solidwood' ? 'Solidwood' : 'Particle') as MachineDivision,
      name: String(d.name ?? ''),
      type: d.type === 'Operator' ? 'Operator' : 'Machine',
      description: String(d.description ?? ''),
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) => cb.onMachines(items.sort((a, b) => a.name.localeCompare(b.name)))
  );

  attach<MachineNote>(
    'machineNotes',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      machineId: String(d.machineId ?? ''),
      date: String(d.date ?? ''),
      note: String(d.note ?? ''),
      operatorName: typeof d.operatorName === 'string' ? d.operatorName : '',
      shift: normalizePanelShift(d.shift),
      ...(typeof d.project === 'string' && d.project.trim() ? { project: d.project.trim() } : {}),
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) => cb.onMachineNotes(items.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.getTime() - a.createdAt.getTime()))
  );

  attach<WorkerItem>(
    'workers',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      division: (d.division === 'Solidwood' || d.division === 'Cushion' || d.division === 'Polish'
        ? d.division
        : 'Particle') as ProductionDivision,
      name: String(d.name ?? ''),
      roleNote: String(d.roleNote ?? ''),
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) => cb.onWorkers(items.sort((a, b) => a.name.localeCompare(b.name)))
  );

  attach<AssemblyLog>(
    'assemblyLogs',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      workerId: String(d.workerId ?? ''),
      date: String(d.date ?? ''),
      units: typeof d.units === 'number' ? d.units : 0,
      itemBreakdown: String(d.itemBreakdown ?? ''),
      size:
        typeof d.size === 'string' && d.size.trim().length > 0
          ? d.size.trim()
          : undefined,
      polish:
        typeof d.polish === 'string' && d.polish.trim().length > 0
          ? d.polish.trim()
          : undefined,
      customerName:
        typeof d.customerName === 'string' && d.customerName.trim().length > 0
          ? d.customerName.trim()
          : undefined,
      shift: normalizePanelShift(d.shift),
      manpower:
        typeof d.manpower === 'number' && Number.isFinite(d.manpower) && d.manpower > 0
          ? d.manpower
          : undefined,
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) => cb.onAssemblyLogs(items.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.getTime() - a.createdAt.getTime()))
  );

  attach<StockCategory>(
    'stockCategories',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      name: normalizeStockCategoryName(typeof d.name === 'string' ? d.name : ''),
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) =>
      cb.onStockCategories(
        items
          .filter((c) => c.name.length > 0)
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      )
  );

  attach<StockItem>(
    'stockItems',
    (id, d) => {
      const cleanSizeCounts = sanitizeStockSizeCounts(d.sizeCounts);
      const cleanProductCode =
        typeof d.productCode === 'string' ? normalizeProductCode(d.productCode) : '';
      const cleanCategoryId =
        typeof d.categoryId === 'string' && /^[a-zA-Z0-9_\-]+$/.test(d.categoryId.trim())
          ? d.categoryId.trim()
          : '';
      return {
        id,
        workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
        name: String(d.name ?? ''),
        ...(cleanProductCode ? { productCode: cleanProductCode } : {}),
        ...(cleanCategoryId ? { categoryId: cleanCategoryId } : {}),
        quantity: typeof d.quantity === 'number' ? d.quantity : 0,
        stockBucket: d.stockBucket === 'polish' ? 'polish' : 'row',
        ...(cleanSizeCounts ? { sizeCounts: cleanSizeCounts } : {}),
        createdByUid: String(d.createdByUid ?? ''),
        createdAt: parseTimestamp(d.createdAt),
        updatedAt: parseTimestamp(d.updatedAt),
      };
    },
    (items) => cb.onStockItems(items.sort((a, b) => a.name.localeCompare(b.name)))
  );

  attach<StockLog>(
    'stockLogs',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      stockItemId: String(d.stockItemId ?? ''),
      itemName: String(d.itemName ?? ''),
      action: d.action === 'dispatch' ? 'dispatch' : 'add',
      ...(d.stockBucket === 'polish' || d.stockBucket === 'row'
        ? { stockBucket: d.stockBucket as StockBucket }
        : {}),
      ...(typeof d.size === 'string' && d.size.trim() ? { size: d.size.trim() } : {}),
      ...(typeof d.sizePreviousQty === 'number' && Number.isFinite(d.sizePreviousQty)
        ? { sizePreviousQty: Math.max(0, Math.floor(d.sizePreviousQty)) }
        : {}),
      ...(typeof d.sizeNewQty === 'number' && Number.isFinite(d.sizeNewQty)
        ? { sizeNewQty: Math.max(0, Math.floor(d.sizeNewQty)) }
        : {}),
      changeAmount: typeof d.changeAmount === 'number' ? d.changeAmount : 0,
      previousQty: typeof d.previousQty === 'number' ? d.previousQty : 0,
      newQty: typeof d.newQty === 'number' ? d.newQty : 0,
      note: String(d.note ?? ''),
      actorEmail: String(d.actorEmail ?? ''),
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) => cb.onStockLogs(items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()))
  );

  attach<OrderItem>(
    'orders',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      orderNo: String(d.orderNo ?? ''),
      customerName: String(d.customerName ?? ''),
      targetDate: String(d.targetDate ?? ''),
      status: (d.status === 'Completed' || d.status === 'Delivered' ? d.status : 'Active') as OrderStatus,
      itemCount: typeof d.itemCount === 'number' ? d.itemCount : 0,
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) => cb.onOrders(items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()))
  );

  attach<SubOrderItem>(
    'subOrders',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      orderId: String(d.orderId ?? ''),
      orderNo: String(d.orderNo ?? ''),
      customerName: String(d.customerName ?? ''),
      subOrderCode: String(d.subOrderCode ?? ''),
      productId: typeof d.productId === 'string' ? d.productId : '',
      itemName: String(d.itemName ?? ''),
      size: typeof d.size === 'string' ? d.size : '',
      woodType: typeof d.woodType === 'string' ? d.woodType : '',
      quantity: typeof d.quantity === 'number' ? d.quantity : 1,
      stage: (['Awaiting', 'Assembly', 'Polish', 'Cushion', 'Completed', 'Delivered'].includes(String(d.stage))
        ? String(d.stage)
        : 'Awaiting') as SubOrderStage,
      stageDoneQty:
        typeof d.stageDoneQty === 'number' && Number.isFinite(d.stageDoneQty)
          ? Math.max(0, Math.floor(d.stageDoneQty))
          : 0,
      stageCounts:
        d.stageCounts && typeof d.stageCounts === 'object'
          ? {
              Awaiting: Math.max(0, Math.floor(Number((d.stageCounts as Record<string, unknown>).Awaiting) || 0)),
              Assembly: Math.max(0, Math.floor(Number((d.stageCounts as Record<string, unknown>).Assembly) || 0)),
              PolishPending: Math.max(0, Math.floor(Number((d.stageCounts as Record<string, unknown>).PolishPending) || 0)),
              Polish: Math.max(0, Math.floor(Number((d.stageCounts as Record<string, unknown>).Polish) || 0)),
              CushionPending: Math.max(0, Math.floor(Number((d.stageCounts as Record<string, unknown>).CushionPending) || 0)),
              Cushion: Math.max(0, Math.floor(Number((d.stageCounts as Record<string, unknown>).Cushion) || 0)),
              Completed: Math.max(0, Math.floor(Number((d.stageCounts as Record<string, unknown>).Completed) || 0)),
              Delivered: Math.max(0, Math.floor(Number((d.stageCounts as Record<string, unknown>).Delivered) || 0)),
            }
          : undefined,
      history: Array.isArray(d.history) ? d.history.map((h) => String(h)) : [],
      polishSpec: typeof d.polishSpec === 'string' ? d.polishSpec : '',
      cushionSpec: typeof d.cushionSpec === 'string' ? d.cushionSpec : '',
      fabricBody: typeof d.fabricBody === 'string' ? d.fabricBody : '',
      fabricSeat: typeof d.fabricSeat === 'string' ? d.fabricSeat : '',
      fabricPillow: typeof d.fabricPillow === 'string' ? d.fabricPillow : '',
      fabricLoad: typeof d.fabricLoad === 'string' ? d.fabricLoad : '',
      specialNote: typeof d.specialNote === 'string' ? d.specialNote : '',
      referencePhoto: typeof d.referencePhoto === 'string' ? d.referencePhoto : '',
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) => cb.onSubOrders(items.sort((a, b) => a.subOrderCode.localeCompare(b.subOrderCode)))
  );

  attach<TimelineEvent>(
    'timelineEvents',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      orderId: String(d.orderId ?? ''),
      subOrderId: String(d.subOrderId ?? ''),
      subOrderCode: String(d.subOrderCode ?? ''),
      stage: (['Awaiting', 'Assembly', 'Polish', 'Cushion', 'Completed', 'Delivered'].includes(String(d.stage))
        ? String(d.stage)
        : 'Awaiting') as SubOrderStage,
      eventTitle: String(d.eventTitle ?? ''),
      timestampText: String(d.timestampText ?? ''),
      actorName: String(d.actorName ?? ''),
      actorEmail: String(d.actorEmail ?? ''),
      actorRole: (['Admin', 'Office', 'Production', 'Polish', 'Cushion', 'Dispatch', 'Marketing'].includes(String(d.actorRole))
        ? String(d.actorRole)
        : 'Admin') as FactoryRole,
      note: typeof d.note === 'string' ? d.note : '',
      handoverPhoto: typeof d.handoverPhoto === 'string' ? d.handoverPhoto : '',
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) =>
      cb.onTimelineEvents(
        items.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
      )
  );

  attach<MaterialTemplate>(
    'materialTemplates',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      itemName: String(d.itemName ?? ''),
      category: String(d.category ?? ''),
      standardSize: String(d.standardSize ?? ''),
      baseDim1:
        typeof d.baseDim1 === 'number' && Number.isFinite(d.baseDim1) && d.baseDim1 > 0
          ? d.baseDim1
          : undefined,
      baseDim1Unit:
        d.baseDim1Unit === 'ft' || d.baseDim1Unit === 'inch' || d.baseDim1Unit === 'mm'
          ? (d.baseDim1Unit as MeasurementUnit)
          : undefined,
      baseDim2:
        typeof d.baseDim2 === 'number' && Number.isFinite(d.baseDim2) && d.baseDim2 > 0
          ? d.baseDim2
          : undefined,
      baseDim2Unit:
        d.baseDim2Unit === 'ft' || d.baseDim2Unit === 'inch' || d.baseDim2Unit === 'mm'
          ? (d.baseDim2Unit as MeasurementUnit)
          : undefined,
      dimUnit: typeof d.dimUnit === 'string' && d.dimUnit.trim() ? d.dimUnit.trim() : undefined,
      notes: String(d.notes ?? ''),
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) => cb.onMaterialTemplates(items.sort((a, b) => a.itemName.localeCompare(b.itemName)))
  );

  attach<MaterialPart>(
    'materialParts',
    (id, d) => ({
      id,
      workspaceId: String(d.workspaceId ?? WORKSPACE_ID),
      templateId: String(d.templateId ?? ''),
      partName: String(d.partName ?? ''),
      materialName: String(d.materialName ?? ''),
      sizeSpec: String(d.sizeSpec ?? ''),
      cutDim1:
        typeof d.cutDim1 === 'number' && Number.isFinite(d.cutDim1) && d.cutDim1 > 0
          ? d.cutDim1
          : undefined,
      cutDim1Unit:
        d.cutDim1Unit === 'ft' || d.cutDim1Unit === 'inch' || d.cutDim1Unit === 'mm'
          ? (d.cutDim1Unit as MeasurementUnit)
          : undefined,
      cutDim2:
        typeof d.cutDim2 === 'number' && Number.isFinite(d.cutDim2) && d.cutDim2 > 0
          ? d.cutDim2
          : undefined,
      cutDim2Unit:
        d.cutDim2Unit === 'ft' || d.cutDim2Unit === 'inch' || d.cutDim2Unit === 'mm'
          ? (d.cutDim2Unit as MeasurementUnit)
          : undefined,
      qtyPerUnit: typeof d.qtyPerUnit === 'number' ? d.qtyPerUnit : 1,
      unit: String(d.unit ?? 'pcs'),
      scaleMode: (['length', 'width', 'both', 'fixed'].includes(String(d.scaleMode))
        ? String(d.scaleMode)
        : 'fixed') as MaterialScaleMode,
      sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 0,
      createdByUid: String(d.createdByUid ?? ''),
      createdAt: parseTimestamp(d.createdAt),
      updatedAt: parseTimestamp(d.updatedAt),
    }),
    (items) =>
      cb.onMaterialParts(
        items.sort((a, b) => a.sortOrder - b.sortOrder || a.partName.localeCompare(b.partName))
      )
  );

  return () => {
    unsubs.forEach((fn) => fn());
  };
}

// --- CRUD Mutations ---

export async function addMachine(
  uid: string,
  name: string,
  type: MachineType,
  description: string,
  division: MachineDivision = 'Particle'
): Promise<void> {
  const id = makeDocId('mach');
  const path = `workspaces/${WORKSPACE_ID}/machines/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'machines', id), {
      workspaceId: WORKSPACE_ID,
      division,
      name: clampString(name, 100),
      type,
      description: clampString(description, 300),
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMachineWithNotes(machineId: string, noteIds: string[]): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/machines/${machineId}`;
  try {
    const batch = writeBatch(db);
    noteIds.forEach((nid) => {
      batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'machineNotes', nid));
    });
    batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'machines', machineId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const DEFAULT_PARTICLE_MACHINES: ReadonlyArray<{
  id: string;
  name: string;
  normalizedNames: string[];
  type: MachineType;
  description: string;
}> = [
  {
    id: 'mach_particle_hot_press',
    name: 'Hot Press',
    normalizedNames: ['hot press', 'hotpress'],
    type: 'Machine',
    description: 'Size, thickness & 1/2 side laminate pressing log',
  },
  {
    id: 'mach_particle_edge_banding',
    name: 'Edge Banding',
    normalizedNames: ['edge banding', 'edgebanding'],
    type: 'Machine',
    description: 'JADE-340, KDT-665J & Machine 3 · Running meter (R.Mtr) log',
  },
  {
    id: 'mach_particle_beam_saw',
    name: 'Beam Saw',
    normalizedNames: ['beam saw', 'beamsaw'],
    type: 'Machine',
    description: 'Plain sheet cutting · Size, mm & sheets cut log',
  },
];

type EdgeBandingMigrationSlot = 'JADE-340' | 'KDT-665J' | 'Machine 3';

function detectSeparateEdgeBandingSlot(name: string): EdgeBandingMigrationSlot | null {
  const normalized = (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^(?:edge\s*banding\s*[-:·/]?\s*)?jade[\s\-_]*340$/i.test(normalized)) {
    return 'JADE-340';
  }
  if (/^(?:edge\s*banding\s*[-:·/]?\s*)?kdt[\s\-_]*665\s*j$/i.test(normalized)) {
    return 'KDT-665J';
  }
  const match =
    /^edge\s*banding(?:\s*[-:·/]?\s*(?:machine\s*|eb\s*|m)?)([123])$/i.exec(normalized);
  if (!match) return null;
  if (match[1] === '1') return 'JADE-340';
  if (match[1] === '2') return 'KDT-665J';
  if (match[1] === '3') return 'Machine 3';
  return null;
}

function tagMigratedEdgeBandingNote(noteText: string, subMachine: EdgeBandingMigrationSlot): string {
  const lines = (noteText || '').split(/\r?\n/);
  const tagged = lines.map((raw) => {
    const stripped = raw.replace(/^\s*\*\s*/, '').trim();
    if (!stripped) return '';
    if (
      /^(?:edge\s*banding\s*[-:|/]?\s*)?(?:jade[\s\-_]*340|kdt[\s\-_]*665\s*j|(?:machine\s*|eb\s*|m)[123])(?=$|[\s|:\-=,/])/i.test(
        stripped
      )
    ) {
      return `* ${stripped}`;
    }
    return `* ${subMachine} | ${stripped}`;
  }).filter(Boolean);
  return clampString(tagged.join('\n') || `* ${subMachine}`, 2000);
}

export async function ensureDefaultParticleMachines(
  uid: string,
  existingMachines: MachineItem[]
): Promise<void> {
  const particleMachines = existingMachines.filter((m) => m.division === 'Particle');
  const existingIds = new Set(particleMachines.map((m) => m.id));
  const existingNames = new Set(
    particleMachines.map((m) => m.name.trim().toLowerCase().replace(/\s+/g, ' '))
  );

  const missing = DEFAULT_PARTICLE_MACHINES.filter(
    (spec) =>
      !existingIds.has(spec.id) &&
      !spec.normalizedNames.some((n) => existingNames.has(n))
  );

  // Also detect any separate Edge Banding 1/2/3 cards that should be consolidated into the single Edge Banding card
  const separateEdgeBandingCards = particleMachines
    .map((machine) => ({ machine, slot: detectSeparateEdgeBandingSlot(machine.name) }))
    .filter(
      (entry): entry is { machine: MachineItem; slot: EdgeBandingMigrationSlot } =>
        entry.slot !== null
    );

  if (missing.length === 0 && separateEdgeBandingCards.length === 0) return;

  try {
    const toCreate: typeof missing = [];
    for (const spec of missing) {
      const ref = doc(db, 'workspaces', WORKSPACE_ID, 'machines', spec.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        toCreate.push(spec);
      }
    }

    if (toCreate.length > 0) {
      const batch = writeBatch(db);
      toCreate.forEach((spec) => {
        batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'machines', spec.id), {
          workspaceId: WORKSPACE_ID,
          division: 'Particle',
          name: spec.name,
          type: spec.type,
          description: spec.description,
          createdByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }

    if (separateEdgeBandingCards.length > 0) {
      const canonicalEdgeBanding = particleMachines.find((m) => {
        const norm = m.name.trim().toLowerCase().replace(/\s+/g, ' ');
        return m.id === 'mach_particle_edge_banding' || norm === 'edge banding' || norm === 'edgebanding';
      });
      const targetMachineId = canonicalEdgeBanding?.id || 'mach_particle_edge_banding';

      const batch = writeBatch(db);
      for (const { machine, slot } of separateEdgeBandingCards) {
        if (machine.id === targetMachineId) continue;
        const notesSnap = await getDocs(
          query(
            collection(db, 'workspaces', WORKSPACE_ID, 'machineNotes'),
            where('machineId', '==', machine.id)
          )
        );
        notesSnap.docs.forEach((noteDoc) => {
          const data = noteDoc.data() as Record<string, unknown>;
          const migratedNoteText = tagMigratedEdgeBandingNote(
            typeof data.note === 'string' ? data.note : '',
            slot
          );
          const cleanOperator =
            typeof data.operatorName === 'string' ? clampString(data.operatorName, 100) : '';
          const newId = makeDocId('mnote');
          const newPayload: Record<string, unknown> = {
            workspaceId: WORKSPACE_ID,
            machineId: targetMachineId,
            date: typeof data.date === 'string' ? data.date : formatTodayDate(),
            note: migratedNoteText,
            createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : uid,
            createdAt: data.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (cleanOperator) {
            newPayload.operatorName = cleanOperator;
          }
          const cleanShift = normalizePanelShift(data.shift);
          if (cleanShift) {
            newPayload.shift = cleanShift;
          }
          batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'machineNotes', newId), newPayload);
          batch.delete(noteDoc.ref);
        });
        batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'machines', machine.id));
      }
      await batch.commit();
    }
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      console.warn('Firestore momentarily offline while ensuring default Particle machines.');
      return;
    }
    console.warn('Could not auto-create or consolidate default Particle machines:', error);
  }
}

export async function addMachineNote(
  uid: string,
  machineId: string,
  date: string,
  note: string,
  operatorName = '',
  shift?: PanelShift | '',
  project?: string
): Promise<void> {
  const id = makeDocId('mnote');
  const path = `workspaces/${WORKSPACE_ID}/machineNotes/${id}`;
  const cleanOperator = clampString(operatorName, 100);
  const cleanShift = normalizePanelShift(shift);
  const cleanProject = clampString(project || '', 100);
  const payload: Record<string, unknown> = {
    workspaceId: WORKSPACE_ID,
    machineId,
    date: sanitizeDate(date),
    note: clampString(note, 2000),
    createdByUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanOperator) {
    payload.operatorName = cleanOperator;
  }
  if (cleanShift) {
    payload.shift = cleanShift;
  }
  if (cleanProject) {
    payload.project = cleanProject;
  }
  try {
    await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'machineNotes', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMachineNote(
  noteId: string,
  date: string,
  note: string,
  operatorName?: string,
  shift?: PanelShift | '',
  project?: string
): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/machineNotes/${noteId}`;
  const payload: Record<string, unknown> = {
    date: sanitizeDate(date),
    note: clampString(note, 2000),
    updatedAt: serverTimestamp(),
  };
  if (operatorName !== undefined) {
    payload.operatorName = clampString(operatorName, 100);
  }
  if (shift !== undefined) {
    const cleanShift = normalizePanelShift(shift);
    payload.shift = cleanShift ? cleanShift : deleteField();
  }
  if (project !== undefined) {
    const cleanProject = clampString(project, 100);
    payload.project = cleanProject ? cleanProject : deleteField();
  }
  try {
    await updateDoc(doc(db, 'workspaces', WORKSPACE_ID, 'machineNotes', noteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMachineNote(noteId: string): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/machineNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', WORKSPACE_ID, 'machineNotes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addWorker(
  uid: string,
  name: string,
  roleNote = '',
  division: ProductionDivision = 'Particle'
): Promise<void> {
  const id = makeDocId('wrk');
  const path = `workspaces/${WORKSPACE_ID}/workers/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'workers', id), {
      workspaceId: WORKSPACE_ID,
      division,
      name: clampString(name, 100),
      roleNote: clampString(roleNote, 200),
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteWorkerWithLogs(workerId: string, logIds: string[]): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/workers/${workerId}`;
  try {
    const batch = writeBatch(db);
    logIds.forEach((lid) => {
      batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', lid));
    });
    batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'workers', workerId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeManpower(manpower?: number): number | undefined {
  if (typeof manpower !== 'number' || !Number.isFinite(manpower) || manpower <= 0) {
    return undefined;
  }
  const rounded = Math.round(manpower * 100) / 100;
  return rounded > 0 ? Math.min(1000, rounded) : undefined;
}

export async function addAssemblyLog(
  uid: string,
  workerId: string,
  date: string,
  units: number,
  itemBreakdown: string,
  manpower?: number,
  syncSameDateLogIds?: string[]
): Promise<void> {
  const id = makeDocId('alog');
  const path = `workspaces/${WORKSPACE_ID}/assemblyLogs/${id}`;
  const cleanManpower = sanitizeManpower(manpower);
  const idsToSync = cleanManpower !== undefined && syncSameDateLogIds ? syncSameDateLogIds : [];
  try {
    const newDocData = {
      workspaceId: WORKSPACE_ID,
      workerId,
      date: sanitizeDate(date),
      units: Math.max(0, Math.min(100000, Math.floor(units))),
      itemBreakdown: clampString(itemBreakdown, 300),
      ...(cleanManpower !== undefined ? { manpower: cleanManpower } : {}),
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (idsToSync.length > 0 && cleanManpower !== undefined) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', id), newDocData);
      idsToSync.forEach((existingId) => {
        batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', existingId), {
          manpower: cleanManpower,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      return;
    }

    await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', id), newDocData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface SolidwoodStockSyncResult {
  previousQty: number;
  newQty: number;
  addedQty: number;
}

/**
 * Atomically logs a Solidwood Assembly entry and performs a ONE-WAY addition
 * to the matched Stock Inventory item + records a Stock History log entry.
 * Deleting or editing assembly logs never subtracts from Stock Inventory.
 */
export async function addSolidwoodAssemblyLogWithStockSync(
  uid: string,
  workerId: string,
  workerName: string,
  date: string,
  units: number,
  itemBreakdown: string,
  matchedStockItem: StockItem,
  actorEmail: string,
  manpower?: number,
  syncSameDateLogIds?: string[]
): Promise<SolidwoodStockSyncResult> {
  const cleanDate = sanitizeDate(date);
  const cleanUnits = Math.max(0, Math.min(100000, Math.floor(units)));
  const cleanManpower = sanitizeManpower(manpower);
  const idsToSync = cleanManpower !== undefined && syncSameDateLogIds ? syncSameDateLogIds : [];
  const previousQty = Math.max(0, Math.floor(matchedStockItem.quantity));
  const nextQty = Math.min(1000000, previousQty + cleanUnits);
  const addedQty = Math.max(0, nextQty - previousQty);

  const alogId = makeDocId('alog');
  const path = `workspaces/${WORKSPACE_ID}/assemblyLogs/${alogId}`;

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', alogId), {
      workspaceId: WORKSPACE_ID,
      workerId,
      date: cleanDate,
      units: cleanUnits,
      itemBreakdown: clampString(itemBreakdown, 300),
      ...(cleanManpower !== undefined ? { manpower: cleanManpower } : {}),
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (idsToSync.length > 0 && cleanManpower !== undefined) {
      idsToSync.forEach((existingId) => {
        batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', existingId), {
          manpower: cleanManpower,
          updatedAt: serverTimestamp(),
        });
      });
    }

    if (addedQty >= 1) {
      const slogId = makeDocId('slog');
      const cleanWorker = workerName.trim();
      const noteText = cleanWorker
        ? `Solidwood Assembly (${cleanDate}) · ${cleanWorker} · +${addedQty} unit${addedQty === 1 ? '' : 's'}`
        : `Solidwood Assembly (${cleanDate}) · +${addedQty} unit${addedQty === 1 ? '' : 's'}`;

      batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', matchedStockItem.id), {
        quantity: nextQty,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'stockLogs', slogId), {
        workspaceId: WORKSPACE_ID,
        stockItemId: matchedStockItem.id,
        itemName: clampString(matchedStockItem.name, 100),
        action: 'add',
        changeAmount: addedQty,
        previousQty,
        newQty: nextQty,
        note: clampString(noteText, 300),
        actorEmail: clampString(actorEmail, 120),
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { previousQty, newQty: nextQty, addedQty };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAssemblyDateManpower(
  logIds: string[],
  manpower?: number
): Promise<void> {
  if (logIds.length === 0) return;
  const cleanManpower = sanitizeManpower(manpower);
  const path = `workspaces/${WORKSPACE_ID}/assemblyLogs/${logIds[0]}`;
  try {
    const batch = writeBatch(db);
    logIds.forEach((logId) => {
      batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', logId), {
        manpower: cleanManpower !== undefined ? cleanManpower : deleteField(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface AssemblyLogBatchItem {
  itemBreakdown: string;
  size?: string;
  polish?: string;
  customerName?: string;
  units: number;
  matchedStockItem?: StockItem | null;
  addToStock?: boolean;
  deductFromStock?: boolean;
  rowStockSize?: string;
  matchedPolishStockItem?: StockItem | null;
  addToPolishStock?: boolean;
  polishStockSize?: string;
}

export interface AssemblyBatchStockUpdate {
  stockItemName: string;
  stockBucket: StockBucket;
  action: StockLogAction;
  previousQty: number;
  newQty: number;
  addedQty: number;
  deductedQty: number;
  size?: string;
  sizePreviousQty?: number;
  sizeNewQty?: number;
  createdNew?: boolean;
}

export interface AddAssemblyLogsBatchResult {
  savedCount: number;
  totalUnits: number;
  stockUpdates: AssemblyBatchStockUpdate[];
}

/**
 * Atomically logs one or more Assembly / Polish output item rows under a single date & date-wise
 * manpower, syncing same-date manpower across existing records and performing optional:
 * - Row Stock additions (Solidwood Assembly)
 * - Row Stock deductions (Polish)
 * - Polish Stock additions (Polish — updating existing item or creating a new Polish Stock item)
 * in a single Firestore batch.
 */
export async function addAssemblyLogsBatch(params: {
  uid: string;
  workerId: string;
  workerName: string;
  date: string;
  items: AssemblyLogBatchItem[];
  actorEmail: string;
  manpower?: number;
  shift?: PanelShift | '';
  syncSameDateLogIds?: string[];
}): Promise<AddAssemblyLogsBatchResult> {
  const {
    uid,
    workerId,
    workerName,
    date,
    items,
    actorEmail,
    manpower,
    shift,
    syncSameDateLogIds,
  } = params;

  const cleanDate = sanitizeDate(date);
  const cleanManpower = sanitizeManpower(manpower);
  const cleanShift = normalizePanelShift(shift);
  const validItems = items
    .map((item) => ({
      itemBreakdown: clampString(item.itemBreakdown, 300),
      size: clampString(item.size || '', 100),
      polish: clampString(item.polish || '', 100),
      customerName: clampString(item.customerName || '', 120),
      units: Math.max(0, Math.min(100000, Math.floor(item.units))),
      matchedStockItem: item.matchedStockItem || null,
      addToStock: Boolean(item.addToStock),
      deductFromStock: Boolean(item.deductFromStock),
      rowStockSize: clampString(item.rowStockSize || '', 40),
      matchedPolishStockItem: item.matchedPolishStockItem || null,
      addToPolishStock: Boolean(item.addToPolishStock),
      polishStockSize: clampString(item.polishStockSize || '', 40),
    }))
    .filter((item) => item.itemBreakdown.length > 0);

  if (validItems.length === 0) {
    return { savedCount: 0, totalUnits: 0, stockUpdates: [] };
  }

  const idsToSync = cleanManpower !== undefined && syncSameDateLogIds ? syncSameDateLogIds : [];
  const firstId = makeDocId('alog0');
  const path = `workspaces/${WORKSPACE_ID}/assemblyLogs/${firstId}`;

  try {
    const batch = writeBatch(db);
    let totalUnits = 0;

    // Aggregate Row Stock additions/deductions by stockItem.id (preserving size-level deltas)
    const rowStockTotalsById = new Map<
      string,
      {
        item: StockItem;
        addUnits: number;
        deductUnits: number;
        sizeDeltas: Map<string, number>;
        lastNamedSize: string;
      }
    >();

    // Aggregate Polish Stock additions by existing item id OR lowercase name for new items
    const polishStockAddsByKey = new Map<
      string,
      {
        item: StockItem | null;
        itemName: string;
        productCode: string;
        categoryId: string;
        addUnits: number;
        sizeDeltas: Map<string, number>;
        lastNamedSize: string;
      }
    >();

    validItems.forEach((entry, idx) => {
      const alogId = idx === 0 ? firstId : makeDocId(`alog${idx}`);
      totalUnits += entry.units;
      const entrySize = normalizeStockSizeLabel(entry.size);
      const hasNamedEntrySize = Boolean(entrySize && entrySize !== STOCK_GENERAL_SIZE);

      batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', alogId), {
        workspaceId: WORKSPACE_ID,
        workerId,
        date: cleanDate,
        units: entry.units,
        itemBreakdown: entry.itemBreakdown,
        ...(entry.size ? { size: entry.size } : {}),
        ...(entry.polish ? { polish: entry.polish } : {}),
        ...(entry.customerName ? { customerName: entry.customerName } : {}),
        ...(cleanShift ? { shift: cleanShift } : {}),
        ...(cleanManpower !== undefined ? { manpower: cleanManpower } : {}),
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (entry.matchedStockItem && entry.units > 0 && (entry.addToStock || entry.deductFromStock)) {
        const existing = rowStockTotalsById.get(entry.matchedStockItem.id);
        const addDelta = entry.addToStock ? entry.units : 0;
        const deductDelta = !entry.addToStock && entry.deductFromStock ? entry.units : 0;
        const rowTargetSize = normalizeStockSizeLabel(entry.rowStockSize) || entrySize;
        const hasNamedRowSize = Boolean(rowTargetSize && rowTargetSize !== STOCK_GENERAL_SIZE);
        const targetSizeKey = hasNamedRowSize ? rowTargetSize : STOCK_GENERAL_SIZE;
        if (existing) {
          existing.addUnits += addDelta;
          existing.deductUnits += deductDelta;
          existing.sizeDeltas.set(
            targetSizeKey,
            (existing.sizeDeltas.get(targetSizeKey) ?? 0) + (addDelta > 0 ? addDelta : -deductDelta)
          );
          if (hasNamedRowSize) existing.lastNamedSize = rowTargetSize;
        } else {
          const sizeDeltas = new Map<string, number>();
          sizeDeltas.set(targetSizeKey, addDelta > 0 ? addDelta : -deductDelta);
          rowStockTotalsById.set(entry.matchedStockItem.id, {
            item: entry.matchedStockItem,
            addUnits: addDelta,
            deductUnits: deductDelta,
            sizeDeltas,
            lastNamedSize: hasNamedRowSize ? rowTargetSize : '',
          });
        }
      }

      if (entry.addToPolishStock && entry.units > 0) {
        const polishName = clampString(
          entry.matchedPolishStockItem?.name || entry.itemBreakdown,
          100
        );
        const pKey = entry.matchedPolishStockItem
          ? `id:${entry.matchedPolishStockItem.id}`
          : `new:${polishName.toLowerCase()}`;
        const polishTargetSize = normalizeStockSizeLabel(entry.polishStockSize) || entrySize;
        const hasNamedPolishSize = Boolean(
          polishTargetSize && polishTargetSize !== STOCK_GENERAL_SIZE
        );
        const targetSizeKey = hasNamedPolishSize ? polishTargetSize : STOCK_GENERAL_SIZE;
        const sourceCode =
          normalizeProductCode(entry.matchedPolishStockItem?.productCode) ||
          normalizeProductCode(entry.matchedStockItem?.productCode);
        const sourceCategoryId =
          entry.matchedPolishStockItem?.categoryId || entry.matchedStockItem?.categoryId || '';
        const existingPolish = polishStockAddsByKey.get(pKey);
        if (existingPolish) {
          existingPolish.addUnits += entry.units;
          if (!existingPolish.productCode && sourceCode) {
            existingPolish.productCode = sourceCode;
          }
          if (!existingPolish.categoryId && sourceCategoryId) {
            existingPolish.categoryId = sourceCategoryId;
          }
          existingPolish.sizeDeltas.set(
            targetSizeKey,
            (existingPolish.sizeDeltas.get(targetSizeKey) ?? 0) + entry.units
          );
          if (hasNamedPolishSize) existingPolish.lastNamedSize = polishTargetSize;
        } else {
          const sizeDeltas = new Map<string, number>();
          sizeDeltas.set(targetSizeKey, entry.units);
          polishStockAddsByKey.set(pKey, {
            item: entry.matchedPolishStockItem,
            itemName: polishName,
            productCode: sourceCode,
            categoryId: sourceCategoryId,
            addUnits: entry.units,
            sizeDeltas,
            lastNamedSize: hasNamedPolishSize ? polishTargetSize : '',
          });
        }
      }
    });

    if (idsToSync.length > 0 && cleanManpower !== undefined) {
      idsToSync.forEach((existingId) => {
        batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', existingId), {
          manpower: cleanManpower,
          updatedAt: serverTimestamp(),
        });
      });
    }

    const stockUpdates: AssemblyBatchStockUpdate[] = [];
    let stockIdx = 0;
    const cleanWorker = workerName.trim();

    const applyBatchSizeUpdates = (
      item: StockItem | null,
      previousQty: number,
      sizeDeltas: Map<string, number>,
      lastNamedSize: string,
      direction: 'add' | 'dispatch'
    ): {
      nextSizeCounts?: Record<string, number>;
      logSize?: string;
      sizePreviousQty?: number;
      sizeNewQty?: number;
      nextQtyOverride?: number;
    } => {
      const itemHasSizes = Boolean(item && hasNamedStockSizes(item));
      const hasNamedDelta = Boolean(lastNamedSize);
      if (!itemHasSizes && !hasNamedDelta) return {};

      const workingCounts: Record<string, number> = {};
      if (item && itemHasSizes) {
        getStockSizeEntries(item).forEach((entry) => {
          workingCounts[entry.label] = entry.quantity;
        });
      } else if (item && previousQty > 0) {
        workingCounts[STOCK_GENERAL_SIZE] = previousQty;
      }

      let singleLogSize: string | undefined;
      let singlePrev: number | undefined;
      let singleNext: number | undefined;
      const deltaEntries = Array.from(sizeDeltas.entries());

      deltaEntries.forEach(([szKey, rawDelta]) => {
        const mag = Math.abs(rawDelta);
        if (mag <= 0) return;
        const prevSz = Math.max(0, Math.floor(workingCounts[szKey] ?? 0));
        const nextSz =
          direction === 'add'
            ? Math.min(1000000, prevSz + mag)
            : Math.max(0, prevSz - mag);
        if (szKey === STOCK_GENERAL_SIZE && nextSz === 0) {
          delete workingCounts[STOCK_GENERAL_SIZE];
        } else {
          workingCounts[szKey] = nextSz;
        }
        if (deltaEntries.length === 1) {
          singleLogSize = szKey;
          singlePrev = prevSz;
          singleNext = nextSz;
        }
      });

      const compacted = sanitizeStockSizeCounts(workingCounts);
      if (!compacted || !hasNamedStockSizes({ sizeCounts: compacted })) {
        return {};
      }
      const sumTotal = Math.max(
        0,
        Math.min(
          1000000,
          Object.values(compacted).reduce((sum, q) => sum + q, 0)
        )
      );
      return {
        nextSizeCounts: compacted,
        logSize: singleLogSize,
        sizePreviousQty: singlePrev,
        sizeNewQty: singleNext,
        nextQtyOverride: sumTotal,
      };
    };

    // 1. Apply Row Stock updates (Assembly add / Polish deduct)
    rowStockTotalsById.forEach(
      ({ item: matchedStockItem, addUnits, deductUnits, sizeDeltas, lastNamedSize }) => {
        const previousQty = Math.max(0, Math.floor(matchedStockItem.quantity));

        if (addUnits > 0) {
          const szUpdate = applyBatchSizeUpdates(
            matchedStockItem,
            previousQty,
            sizeDeltas,
            lastNamedSize,
            'add'
          );
          const nextQty =
            szUpdate.nextQtyOverride !== undefined
              ? szUpdate.nextQtyOverride
              : Math.min(1000000, previousQty + addUnits);
          const addedQty = Math.max(0, nextQty - previousQty);

          if (addedQty >= 1) {
            const slogId = makeDocId(`slog${stockIdx}`);
            stockIdx += 1;
            const noteText = cleanWorker
              ? `Solidwood Assembly (${cleanDate}) · ${cleanWorker} · +${addedQty} unit${addedQty === 1 ? '' : 's'}${szUpdate.logSize ? ` [${szUpdate.logSize}]` : ''} (Row Stock)`
              : `Solidwood Assembly (${cleanDate}) · +${addedQty} unit${addedQty === 1 ? '' : 's'}${szUpdate.logSize ? ` [${szUpdate.logSize}]` : ''} (Row Stock)`;

            batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', matchedStockItem.id), {
              quantity: nextQty,
              stockBucket: 'row',
              ...(szUpdate.nextSizeCounts ? { sizeCounts: szUpdate.nextSizeCounts } : {}),
              updatedAt: serverTimestamp(),
            });

            batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'stockLogs', slogId), {
              workspaceId: WORKSPACE_ID,
              stockItemId: matchedStockItem.id,
              itemName: clampString(matchedStockItem.name, 100),
              action: 'add',
              stockBucket: 'row',
              ...(szUpdate.logSize ? { size: clampString(szUpdate.logSize, 40) } : {}),
              ...(szUpdate.sizePreviousQty !== undefined
                ? { sizePreviousQty: szUpdate.sizePreviousQty }
                : {}),
              ...(szUpdate.sizeNewQty !== undefined ? { sizeNewQty: szUpdate.sizeNewQty } : {}),
              changeAmount: addedQty,
              previousQty,
              newQty: nextQty,
              note: clampString(noteText, 300),
              actorEmail: clampString(actorEmail, 120),
              createdByUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            stockUpdates.push({
              stockItemName: matchedStockItem.name,
              stockBucket: 'row',
              action: 'add',
              previousQty,
              newQty: nextQty,
              addedQty,
              deductedQty: 0,
              ...(szUpdate.logSize ? { size: szUpdate.logSize } : {}),
              ...(szUpdate.sizePreviousQty !== undefined
                ? { sizePreviousQty: szUpdate.sizePreviousQty }
                : {}),
              ...(szUpdate.sizeNewQty !== undefined ? { sizeNewQty: szUpdate.sizeNewQty } : {}),
            });
          }
          return;
        }

        if (deductUnits > 0) {
          const szUpdate = applyBatchSizeUpdates(
            matchedStockItem,
            previousQty,
            sizeDeltas,
            lastNamedSize,
            'dispatch'
          );
          const nextQty =
            szUpdate.nextQtyOverride !== undefined
              ? szUpdate.nextQtyOverride
              : Math.max(0, previousQty - deductUnits);
          const deductedQty = Math.max(0, previousQty - nextQty);

          if (deductedQty >= 1) {
            const slogId = makeDocId(`slog${stockIdx}`);
            stockIdx += 1;
            const noteText = cleanWorker
              ? `Polish (${cleanDate}) · ${cleanWorker} · -${deductedQty} unit${deductedQty === 1 ? '' : 's'}${szUpdate.logSize ? ` [${szUpdate.logSize}]` : ''} (from Row Stock)`
              : `Polish (${cleanDate}) · -${deductedQty} unit${deductedQty === 1 ? '' : 's'}${szUpdate.logSize ? ` [${szUpdate.logSize}]` : ''} (from Row Stock)`;

            batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', matchedStockItem.id), {
              quantity: nextQty,
              stockBucket: 'row',
              ...(szUpdate.nextSizeCounts ? { sizeCounts: szUpdate.nextSizeCounts } : {}),
              updatedAt: serverTimestamp(),
            });

            batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'stockLogs', slogId), {
              workspaceId: WORKSPACE_ID,
              stockItemId: matchedStockItem.id,
              itemName: clampString(matchedStockItem.name, 100),
              action: 'dispatch',
              stockBucket: 'row',
              ...(szUpdate.logSize ? { size: clampString(szUpdate.logSize, 40) } : {}),
              ...(szUpdate.sizePreviousQty !== undefined
                ? { sizePreviousQty: szUpdate.sizePreviousQty }
                : {}),
              ...(szUpdate.sizeNewQty !== undefined ? { sizeNewQty: szUpdate.sizeNewQty } : {}),
              changeAmount: deductedQty,
              previousQty,
              newQty: nextQty,
              note: clampString(noteText, 300),
              actorEmail: clampString(actorEmail, 120),
              createdByUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            stockUpdates.push({
              stockItemName: matchedStockItem.name,
              stockBucket: 'row',
              action: 'dispatch',
              previousQty,
              newQty: nextQty,
              addedQty: 0,
              deductedQty,
              ...(szUpdate.logSize ? { size: szUpdate.logSize } : {}),
              ...(szUpdate.sizePreviousQty !== undefined
                ? { sizePreviousQty: szUpdate.sizePreviousQty }
                : {}),
              ...(szUpdate.sizeNewQty !== undefined ? { sizeNewQty: szUpdate.sizeNewQty } : {}),
            });
          }
        }
      }
    );

    // 2. Apply Polish Stock additions (existing item update OR new Polish Stock item create)
    polishStockAddsByKey.forEach(
      ({
        item: existingPolishItem,
        itemName,
        productCode,
        categoryId,
        addUnits,
        sizeDeltas,
        lastNamedSize,
      }) => {
        if (existingPolishItem) {
          const previousQty = Math.max(0, Math.floor(existingPolishItem.quantity));
          const szUpdate = applyBatchSizeUpdates(
            existingPolishItem,
            previousQty,
            sizeDeltas,
            lastNamedSize,
            'add'
          );
          const nextQty =
            szUpdate.nextQtyOverride !== undefined
              ? szUpdate.nextQtyOverride
              : Math.min(1000000, previousQty + addUnits);
          const addedQty = Math.max(0, nextQty - previousQty);
          if (addedQty < 1) return;

          const slogId = makeDocId(`slog${stockIdx}`);
          stockIdx += 1;
          const noteText = cleanWorker
            ? `Polish (${cleanDate}) · ${cleanWorker} · +${addedQty} unit${addedQty === 1 ? '' : 's'}${szUpdate.logSize ? ` [${szUpdate.logSize}]` : ''} (Polish Stock)`
            : `Polish (${cleanDate}) · +${addedQty} unit${addedQty === 1 ? '' : 's'}${szUpdate.logSize ? ` [${szUpdate.logSize}]` : ''} (Polish Stock)`;

          batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', existingPolishItem.id), {
            quantity: nextQty,
            stockBucket: 'polish',
            ...(szUpdate.nextSizeCounts ? { sizeCounts: szUpdate.nextSizeCounts } : {}),
            updatedAt: serverTimestamp(),
          });

          batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'stockLogs', slogId), {
            workspaceId: WORKSPACE_ID,
            stockItemId: existingPolishItem.id,
            itemName: clampString(existingPolishItem.name, 100),
            action: 'add',
            stockBucket: 'polish',
            ...(szUpdate.logSize ? { size: clampString(szUpdate.logSize, 40) } : {}),
            ...(szUpdate.sizePreviousQty !== undefined
              ? { sizePreviousQty: szUpdate.sizePreviousQty }
              : {}),
            ...(szUpdate.sizeNewQty !== undefined ? { sizeNewQty: szUpdate.sizeNewQty } : {}),
            changeAmount: addedQty,
            previousQty,
            newQty: nextQty,
            note: clampString(noteText, 300),
            actorEmail: clampString(actorEmail, 120),
            createdByUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          stockUpdates.push({
            stockItemName: existingPolishItem.name,
            stockBucket: 'polish',
            action: 'add',
            previousQty,
            newQty: nextQty,
            addedQty,
            deductedQty: 0,
            ...(szUpdate.logSize ? { size: szUpdate.logSize } : {}),
            ...(szUpdate.sizePreviousQty !== undefined
              ? { sizePreviousQty: szUpdate.sizePreviousQty }
              : {}),
            ...(szUpdate.sizeNewQty !== undefined ? { sizeNewQty: szUpdate.sizeNewQty } : {}),
          });
        } else {
          const szUpdate = applyBatchSizeUpdates(null, 0, sizeDeltas, lastNamedSize, 'add');
          const nextQty =
            szUpdate.nextQtyOverride !== undefined
              ? szUpdate.nextQtyOverride
              : Math.max(1, Math.min(1000000, addUnits));
          const newItemId = makeDocId(`stk${stockIdx}`);
          const slogId = makeDocId(`slog${stockIdx}`);
          stockIdx += 1;
          const noteText = cleanWorker
            ? `Polish (${cleanDate}) · ${cleanWorker} · +${nextQty} unit${nextQty === 1 ? '' : 's'}${szUpdate.logSize ? ` [${szUpdate.logSize}]` : ''} (New Polish Stock)`
            : `Polish (${cleanDate}) · +${nextQty} unit${nextQty === 1 ? '' : 's'}${szUpdate.logSize ? ` [${szUpdate.logSize}]` : ''} (New Polish Stock)`;

          batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', newItemId), {
            workspaceId: WORKSPACE_ID,
            name: itemName,
            ...(productCode ? { productCode } : {}),
            ...(categoryId ? { categoryId } : {}),
            quantity: nextQty,
            stockBucket: 'polish',
            ...(szUpdate.nextSizeCounts ? { sizeCounts: szUpdate.nextSizeCounts } : {}),
            createdByUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'stockLogs', slogId), {
            workspaceId: WORKSPACE_ID,
            stockItemId: newItemId,
            itemName,
            action: 'add',
            stockBucket: 'polish',
            ...(szUpdate.logSize ? { size: clampString(szUpdate.logSize, 40) } : {}),
            ...(szUpdate.sizePreviousQty !== undefined
              ? { sizePreviousQty: szUpdate.sizePreviousQty }
              : {}),
            ...(szUpdate.sizeNewQty !== undefined ? { sizeNewQty: szUpdate.sizeNewQty } : {}),
            changeAmount: nextQty,
            previousQty: 0,
            newQty: nextQty,
            note: clampString(noteText, 300),
            actorEmail: clampString(actorEmail, 120),
            createdByUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          stockUpdates.push({
            stockItemName: itemName,
            stockBucket: 'polish',
            action: 'add',
            previousQty: 0,
            newQty: nextQty,
            addedQty: nextQty,
            deductedQty: 0,
            ...(szUpdate.logSize ? { size: szUpdate.logSize } : {}),
            ...(szUpdate.sizePreviousQty !== undefined
              ? { sizePreviousQty: szUpdate.sizePreviousQty }
              : {}),
            ...(szUpdate.sizeNewQty !== undefined ? { sizeNewQty: szUpdate.sizeNewQty } : {}),
            createdNew: true,
          });
        }
      }
    );

    await batch.commit();
    return {
      savedCount: validItems.length,
      totalUnits,
      stockUpdates,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAssemblyLog(logId: string): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/assemblyLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', WORKSPACE_ID, 'assemblyLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addStockGroupCategory(uid: string, name: string): Promise<string> {
  const id = makeDocId('stkcat');
  const path = `workspaces/${WORKSPACE_ID}/stockCategories/${id}`;
  const cleanName = normalizeStockCategoryName(name);
  try {
    await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'stockCategories', id), {
      workspaceId: WORKSPACE_ID,
      name: cleanName,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameStockGroupCategory(categoryId: string, name: string): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/stockCategories/${categoryId}`;
  const cleanName = normalizeStockCategoryName(name);
  try {
    await updateDoc(doc(db, 'workspaces', WORKSPACE_ID, 'stockCategories', categoryId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStockGroupCategory(
  categoryId: string,
  assignedItemIds: string[]
): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/stockCategories/${categoryId}`;
  try {
    const batch = writeBatch(db);
    assignedItemIds.forEach((itemId) => {
      batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', itemId), {
        categoryId: deleteField(),
        updatedAt: serverTimestamp(),
      });
    });
    batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'stockCategories', categoryId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addStockCategory(
  uid: string,
  name: string,
  quantity: number,
  stockBucket: StockBucket = 'row',
  sizeCounts?: Record<string, number>,
  productCode?: string,
  categoryId?: string
): Promise<void> {
  const id = makeDocId('stk');
  const path = `workspaces/${WORKSPACE_ID}/stockItems/${id}`;
  const cleanProductCode = normalizeProductCode(productCode);
  const cleanCategoryId =
    categoryId && /^[a-zA-Z0-9_\-]+$/.test(categoryId.trim()) ? categoryId.trim() : '';
  const cleanSizes = sanitizeStockSizeCounts(sizeCounts);
  const useSizes = Boolean(cleanSizes && hasNamedStockSizes({ sizeCounts: cleanSizes }));
  const finalQty = useSizes
    ? Math.max(
        0,
        Math.min(
          1000000,
          Object.values(cleanSizes!).reduce((sum, q) => sum + q, 0)
        )
      )
    : Math.max(0, Math.min(1000000, Math.floor(quantity)));

  try {
    await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', id), {
      workspaceId: WORKSPACE_ID,
      name: clampString(name, 100),
      ...(cleanProductCode ? { productCode: cleanProductCode } : {}),
      ...(cleanCategoryId ? { categoryId: cleanCategoryId } : {}),
      quantity: finalQty,
      stockBucket: stockBucket === 'polish' ? 'polish' : 'row',
      ...(useSizes && cleanSizes ? { sizeCounts: cleanSizes } : {}),
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStockItem(
  itemId: string,
  name: string,
  quantity: number,
  sizeCounts?: Record<string, number> | null,
  productCode?: string,
  categoryId?: string
): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/stockItems/${itemId}`;
  const payload: Record<string, unknown> = {
    name: clampString(name, 100),
    quantity: Math.max(0, Math.min(1000000, Math.floor(quantity))),
    updatedAt: serverTimestamp(),
  };

  if (productCode !== undefined) {
    const cleanCode = normalizeProductCode(productCode);
    payload.productCode = cleanCode ? cleanCode : deleteField();
  }

  if (categoryId !== undefined) {
    const cleanCategoryId = categoryId.trim();
    payload.categoryId =
      cleanCategoryId && /^[a-zA-Z0-9_\-]+$/.test(cleanCategoryId)
        ? cleanCategoryId
        : deleteField();
  }

  if (sizeCounts === null) {
    payload.sizeCounts = deleteField();
  } else if (sizeCounts !== undefined) {
    const cleanSizes = sanitizeStockSizeCounts(sizeCounts);
    if (cleanSizes && hasNamedStockSizes({ sizeCounts: cleanSizes })) {
      // Remove empty General / Unspecified bucket to keep card tidy
      const compacted: Record<string, number> = {};
      for (const [label, q] of Object.entries(cleanSizes)) {
        if (label === STOCK_GENERAL_SIZE && q <= 0) continue;
        compacted[label] = Math.max(0, Math.min(1000000, Math.floor(q)));
      }
      payload.sizeCounts = compacted;
      payload.quantity = Math.max(
        0,
        Math.min(
          1000000,
          Object.values(compacted).reduce((sum, q) => sum + q, 0)
        )
      );
    } else {
      payload.sizeCounts = deleteField();
    }
  }

  try {
    await updateDoc(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', itemId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adjustStockWithLog(
  uid: string,
  item: StockItem,
  action: StockLogAction,
  amount: number,
  note: string,
  actorEmail: string,
  sizeLabel?: string
): Promise<number> {
  const cleanAmount = Math.max(1, Math.min(1000000, Math.floor(amount)));
  const previousQty = Math.max(0, Math.floor(item.quantity));
  const normalizedInputSize = normalizeStockSizeLabel(sizeLabel);
  const itemHasSizes = hasNamedStockSizes(item);
  const useSizeTracking =
    itemHasSizes || (normalizedInputSize !== '' && normalizedInputSize !== STOCK_GENERAL_SIZE);

  let nextQty =
    action === 'add'
      ? Math.min(1000000, previousQty + cleanAmount)
      : Math.max(0, previousQty - cleanAmount);
  let actualDelta = action === 'add' ? nextQty - previousQty : previousQty - nextQty;

  let nextSizeCounts: Record<string, number> | undefined;
  let loggedSize: string | undefined;
  let sizePreviousQty: number | undefined;
  let sizeNewQty: number | undefined;

  if (useSizeTracking) {
    const workingCounts: Record<string, number> = {};
    if (itemHasSizes) {
      getStockSizeEntries(item).forEach((entry) => {
        workingCounts[entry.label] = entry.quantity;
      });
    } else if (previousQty > 0) {
      workingCounts[STOCK_GENERAL_SIZE] = previousQty;
    }

    const targetSize = normalizedInputSize || STOCK_GENERAL_SIZE;
    const prevTarget = Math.max(0, Math.floor(workingCounts[targetSize] ?? 0));
    const nextTarget =
      action === 'add'
        ? Math.min(1000000, prevTarget + cleanAmount)
        : Math.max(0, prevTarget - cleanAmount);
    const sizeDelta = action === 'add' ? nextTarget - prevTarget : prevTarget - nextTarget;
    if (sizeDelta < 1) {
      return previousQty;
    }

    if (targetSize === STOCK_GENERAL_SIZE && nextTarget === 0) {
      delete workingCounts[STOCK_GENERAL_SIZE];
    } else {
      workingCounts[targetSize] = nextTarget;
    }

    actualDelta = sizeDelta;
    nextQty = Math.max(
      0,
      Math.min(
        1000000,
        Object.values(workingCounts).reduce((sum, q) => sum + q, 0)
      )
    );
    nextSizeCounts = workingCounts;
    loggedSize = targetSize;
    sizePreviousQty = prevTarget;
    sizeNewQty = nextTarget;
  }

  if (actualDelta < 1) {
    return previousQty;
  }

  const bucket = getStockBucket(item);
  const logId = makeDocId('slog');
  const path = `workspaces/${WORKSPACE_ID}/stockLogs/${logId}`;
  try {
    const batch = writeBatch(db);
    const itemUpdate: Record<string, unknown> = {
      quantity: nextQty,
      stockBucket: bucket,
      updatedAt: serverTimestamp(),
    };
    if (nextSizeCounts) {
      itemUpdate.sizeCounts = nextSizeCounts;
    }
    batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', item.id), itemUpdate);
    batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'stockLogs', logId), {
      workspaceId: WORKSPACE_ID,
      stockItemId: item.id,
      itemName: clampString(item.name, 100),
      action,
      stockBucket: bucket,
      ...(loggedSize ? { size: clampString(loggedSize, 40) } : {}),
      ...(sizePreviousQty !== undefined ? { sizePreviousQty } : {}),
      ...(sizeNewQty !== undefined ? { sizeNewQty } : {}),
      changeAmount: actualDelta,
      previousQty,
      newQty: nextQty,
      note: clampString(note, 300),
      actorEmail: clampString(actorEmail, 120),
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return nextQty;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStockItemWithLogs(itemId: string, logIds: string[]): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/stockItems/${itemId}`;
  try {
    const batch = writeBatch(db);
    logIds.forEach((lid) => {
      batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'stockLogs', lid));
    });
    batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'stockItems', itemId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteStockLog(logId: string): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/stockLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', WORKSPACE_ID, 'stockLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface NewSubOrderDraft {
  productId: string;
  itemName: string;
  size: string;
  woodType: string;
  quantity: number;
  polishSpec: string;
  fabricBody: string;
  fabricSeat: string;
  fabricPillow: string;
  fabricLoad: string;
  cushionSpec?: string;
  specialNote: string;
  referencePhoto: string;
}

function sanitizeSubOrderSpecs(draft: NewSubOrderDraft) {
  const fabricBody = clampString(normalizeFabricValue(draft.fabricBody), 120);
  const fabricSeat = clampString(normalizeFabricValue(draft.fabricSeat), 120);
  const fabricPillow = clampString(normalizeFabricValue(draft.fabricPillow), 120);
  const fabricLoad = clampString(normalizeFabricValue(draft.fabricLoad), 120);
  const cushionSpec = clampString(
    buildFabricSummary({
      fabricBody,
      fabricSeat,
      fabricPillow,
      fabricLoad,
      cushionSpec: draft.cushionSpec,
    }),
    200
  );
  return {
    productId: clampString(draft.productId || '', 60),
    itemName: clampString(draft.itemName, 120),
    size: clampString(draft.size || '', 120),
    woodType: clampString(draft.woodType || '', 80),
    quantity: Math.max(1, Math.min(100000, Math.floor(draft.quantity))),
    polishSpec: clampString(draft.polishSpec || '', 200),
    cushionSpec,
    fabricBody,
    fabricSeat,
    fabricPillow,
    fabricLoad,
    specialNote: clampString(draft.specialNote || '', 600),
    referencePhoto: (draft.referencePhoto || '').slice(0, 200000),
  };
}

export function deriveOrderStatus(stages: SubOrderStage[]): OrderStatus {
  if (stages.length === 0) return 'Active';
  if (stages.every((s) => s === 'Delivered')) return 'Delivered';
  if (stages.every((s) => s === 'Completed' || s === 'Delivered')) return 'Completed';
  return 'Active';
}

export async function createOrderWithSubOrders(
  uid: string,
  orderNo: string,
  customerName: string,
  targetDate: string,
  items: NewSubOrderDraft[],
  session: FactorySession,
  timestampLabel: string,
  exactTimestampText: string
): Promise<string> {
  const orderId = makeDocId('ord');
  const path = `workspaces/${WORKSPACE_ID}/orders/${orderId}`;
  const cleanOrderNo = clampString(orderNo, 40);
  const cleanCustomer = clampString(customerName, 120);
  const cleanDate = sanitizeDate(targetDate);
  const validItems = items.filter((i) => i.itemName.trim().length > 0);
  const cleanActorName = clampString(session.label || session.email, 100);
  const cleanActorEmail = clampString(session.email, 120);
  const cleanTimestamp = clampString(exactTimestampText, 60);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'orders', orderId), {
      workspaceId: WORKSPACE_ID,
      orderNo: cleanOrderNo,
      customerName: cleanCustomer,
      targetDate: cleanDate,
      status: 'Active',
      itemCount: validItems.length,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    validItems.forEach((item, idx) => {
      const subId = makeDocId(`sub${idx}`);
      const evtId = makeDocId(`evt${idx}`);
      const suffix = String.fromCharCode(65 + (idx % 26)) + (idx >= 26 ? String(Math.floor(idx / 26)) : '');
      const subCode = clampString(`${cleanOrderNo}-${suffix}`, 50);
      const historyEntry = clampString(`${timestampLabel} | ${cleanActorEmail} | Order Created (Awaiting)`, 240);
      const specs = sanitizeSubOrderSpecs(item);

      batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'subOrders', subId), {
        workspaceId: WORKSPACE_ID,
        orderId,
        orderNo: cleanOrderNo,
        customerName: cleanCustomer,
        subOrderCode: subCode,
        ...specs,
        stage: 'Awaiting',
        history: [historyEntry],
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'timelineEvents', evtId), {
        workspaceId: WORKSPACE_ID,
        orderId,
        subOrderId: subId,
        subOrderCode: subCode,
        stage: 'Awaiting',
        eventTitle: 'Order Created',
        timestampText: cleanTimestamp,
        actorName: cleanActorName,
        actorEmail: cleanActorEmail,
        actorRole: session.role,
        note: specs.specialNote,
        handoverPhoto: specs.referencePhoto,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addSubOrderToExistingOrder(
  uid: string,
  order: OrderItem,
  existingSubOrders: SubOrderItem[],
  draft: NewSubOrderDraft,
  session: FactorySession,
  timestampLabel: string,
  exactTimestampText: string
): Promise<void> {
  if (!canModifyExistingOrder(session.role)) {
    throw new Error(
      `Order Locked: Existing order details and items cannot be edited or added by ${session.role} accounts.`
    );
  }
  const subId = makeDocId('sub');
  const evtId = makeDocId('evt');
  const path = `workspaces/${WORKSPACE_ID}/subOrders/${subId}`;
  const idx = existingSubOrders.length;
  const suffix = String.fromCharCode(65 + (idx % 26)) + (idx >= 26 ? String(Math.floor(idx / 26)) : '');
  const subCode = clampString(`${order.orderNo}-${suffix}`, 50);
  const cleanActorName = clampString(session.label || session.email, 100);
  const cleanActorEmail = clampString(session.email, 120);
  const cleanTimestamp = clampString(exactTimestampText, 60);
  const historyEntry = clampString(`${timestampLabel} | ${cleanActorEmail} | Order Created (Awaiting)`, 240);
  const specs = sanitizeSubOrderSpecs(draft);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'subOrders', subId), {
      workspaceId: WORKSPACE_ID,
      orderId: order.id,
      orderNo: clampString(order.orderNo, 40),
      customerName: clampString(order.customerName, 120),
      subOrderCode: subCode,
      ...specs,
      stage: 'Awaiting',
      history: [historyEntry],
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'timelineEvents', evtId), {
      workspaceId: WORKSPACE_ID,
      orderId: order.id,
      subOrderId: subId,
      subOrderCode: subCode,
      stage: 'Awaiting',
      eventTitle: 'Order Created',
      timestampText: cleanTimestamp,
      actorName: cleanActorName,
      actorEmail: cleanActorEmail,
      actorRole: session.role,
      note: specs.specialNote,
      handoverPhoto: specs.referencePhoto,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const nextStages: SubOrderStage[] = [...existingSubOrders.map((s) => s.stage), 'Awaiting'];
    batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'orders', order.id), {
      status: deriveOrderStatus(nextStages),
      itemCount: existingSubOrders.length + 1,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function reconcileStageCountsForQuantity(
  subOrder: SubOrderItem,
  newQuantity: number
): SubOrderStageCounts {
  const counts = { ...getSubOrderStageCounts(subOrder) };
  const targetQty = Math.max(1, Math.floor(newQuantity));
  const currentTotal =
    counts.Awaiting +
    counts.Assembly +
    counts.PolishPending +
    counts.Polish +
    counts.CushionPending +
    counts.Cushion +
    counts.Completed +
    counts.Delivered;
  let diff = targetQty - currentTotal;
  const order: SubOrderBatchBucket[] = [
    'Awaiting',
    'Assembly',
    'PolishPending',
    'Polish',
    'CushionPending',
    'Cushion',
    'Completed',
    'Delivered',
  ];
  if (diff > 0) {
    const primary = order.find((k) => counts[k] > 0) || 'Awaiting';
    counts[primary] += diff;
  } else if (diff < 0) {
    let toRemove = -diff;
    for (const key of order) {
      if (toRemove <= 0) break;
      const take = Math.min(counts[key], toRemove);
      counts[key] -= take;
      toRemove -= take;
    }
  }
  return counts;
}

export async function updateSubOrderSpecs(
  subOrder: SubOrderItem,
  draft: NewSubOrderDraft,
  session: FactorySession
): Promise<void> {
  if (!canModifyExistingOrder(session.role)) {
    throw new Error(
      `Order Locked: Existing order details and items cannot be edited by ${session.role} accounts.`
    );
  }
  const path = `workspaces/${WORKSPACE_ID}/subOrders/${subOrder.id}`;
  const specs = sanitizeSubOrderSpecs(draft);
  const nextCounts = reconcileStageCountsForQuantity(subOrder, specs.quantity);
  const derived = deriveStageFromCounts(nextCounts);
  const existingDone =
    typeof subOrder.stageDoneQty === 'number' && Number.isFinite(subOrder.stageDoneQty)
      ? Math.max(0, Math.floor(subOrder.stageDoneQty))
      : 0;
  try {
    await updateDoc(doc(db, 'workspaces', WORKSPACE_ID, 'subOrders', subOrder.id), {
      ...specs,
      ...(subOrder.stageCounts || specs.quantity !== subOrder.quantity
        ? { stageCounts: nextCounts, stageDoneQty: derived.stageDoneQty }
        : existingDone !== derived.stageDoneQty
          ? { stageDoneQty: derived.stageDoneQty }
          : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function transitionSubOrderStage(
  uid: string,
  subOrder: SubOrderItem,
  allSiblingSubOrders: SubOrderItem[],
  targetStage: SubOrderStage,
  session: FactorySession,
  eventTitle: string,
  timestampLabel: string,
  exactTimestampText: string,
  note = '',
  handoverPhoto = '',
  unitsCompletedNow?: number,
  options?: {
    fromStage?: SubOrderStage;
    fromBucket?: SubOrderBatchBucket;
    events?: TimelineEvent[];
  }
): Promise<{
  isPartial: boolean;
  doneQty: number;
  totalQty: number;
  movedQty: number;
  finalStage: SubOrderStage;
}> {
  const evtId = makeDocId('evt');
  const path = `workspaces/${WORKSPACE_ID}/subOrders/${subOrder.id}`;
  const cleanTitle = clampString(eventTitle, 120);
  const cleanActorName = clampString(session.label || session.email, 100);
  const cleanActorEmail = clampString(session.email, 120);
  const cleanTimestamp = clampString(exactTimestampText, 60);
  const cleanNote = clampString(note, 600);
  const cleanPhoto = handoverPhoto.trim().slice(0, 200000);

  const sourceStage: SubOrderStage = options?.fromStage ?? subOrder.stage;
  const requiresPhoto = isPhotoRequiredForTransition(sourceStage, targetStage);
  if (requiresPhoto && cleanPhoto.length < 20) {
    throw new Error(
      'A camera photo is required for all forward, completion, and dispatch actions.'
    );
  }

  const totalQty = Math.max(1, Math.floor(subOrder.quantity || 1));
  const counts: SubOrderStageCounts = {
    ...getSubOrderStageCounts(subOrder, options?.events),
  };

  let fromBucket: SubOrderBatchBucket;
  if (options?.fromBucket) {
    fromBucket = options.fromBucket;
  } else if (sourceStage === 'Awaiting') {
    fromBucket = 'Awaiting';
  } else if (sourceStage === 'Assembly') {
    fromBucket = 'Assembly';
  } else if (sourceStage === 'Polish') {
    fromBucket = targetStage === 'Polish' ? 'PolishPending' : 'Polish';
  } else if (sourceStage === 'Cushion') {
    fromBucket = targetStage === 'Cushion' ? 'CushionPending' : 'Cushion';
  } else if (sourceStage === 'Completed') {
    fromBucket = 'Completed';
  } else {
    fromBucket = 'Delivered';
  }

  let toBucket: SubOrderBatchBucket;
  if (targetStage === 'Assembly') {
    toBucket = 'Assembly';
  } else if (targetStage === 'Polish') {
    toBucket = fromBucket === 'PolishPending' ? 'Polish' : 'PolishPending';
  } else if (targetStage === 'Cushion') {
    toBucket = fromBucket === 'CushionPending' ? 'Cushion' : 'CushionPending';
  } else if (targetStage === 'Completed') {
    toBucket = 'Completed';
  } else {
    toBucket = 'Delivered';
  }

  const availableInBucket = Math.max(0, counts[fromBucket] || 0);
  if (availableInBucket <= 0) {
    throw new Error(`No units remaining in ${fromBucket} to move.`);
  }

  const movedQty =
    typeof unitsCompletedNow === 'number' && Number.isFinite(unitsCompletedNow)
      ? Math.max(1, Math.min(availableInBucket, Math.floor(unitsCompletedNow)))
      : availableInBucket;

  counts[fromBucket] = availableInBucket - movedQty;
  counts[toBucket] = (counts[toBucket] || 0) + movedQty;

  const derived = deriveStageFromCounts(counts);
  const finalStage = derived.stage;
  const nextStageDoneQty = derived.stageDoneQty;
  const bucketRemainingAfter = counts[fromBucket];
  const isPartial = movedQty < totalQty || bucketRemainingAfter > 0;
  const isAcceptAction = fromBucket === 'PolishPending' || fromBucket === 'CushionPending';

  let finalEventTitle = cleanTitle;
  let entryText = `${timestampLabel} | ${cleanActorEmail} | ${cleanTitle} -> ${finalStage}`;

  if (isAcceptAction) {
    if (movedQty < totalQty) {
      finalEventTitle = clampString(
        bucketRemainingAfter > 0
          ? `${cleanTitle} (${movedQty}/${totalQty} · ${bucketRemainingAfter} Still Pending)`
          : `${cleanTitle} (${movedQty}/${totalQty})`,
        120
      );
      entryText = `${timestampLabel} | ${cleanActorEmail} | ${cleanTitle} (${movedQty}/${totalQty})`;
    }
  } else if (requiresPhoto) {
    if (bucketRemainingAfter > 0) {
      const doneInSource = totalQty - bucketRemainingAfter;
      finalEventTitle = clampString(
        `${cleanTitle} (${doneInSource}/${totalQty} Done · ${bucketRemainingAfter} Left)`,
        120
      );
      entryText = `${timestampLabel} | ${cleanActorEmail} | ${cleanTitle} (${doneInSource}/${totalQty} done · ${bucketRemainingAfter} left)`;
    } else if (movedQty < totalQty) {
      finalEventTitle = clampString(
        `${cleanTitle} (${movedQty}/${totalQty} · All ${totalQty} Done)`,
        120
      );
      entryText = `${timestampLabel} | ${cleanActorEmail} | ${cleanTitle} (${totalQty}/${totalQty} done) -> ${finalStage}`;
    }
  }

  const entry = clampString(entryText, 240);
  const nextHistory = [...subOrder.history, entry].slice(-20);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'subOrders', subOrder.id), {
      stage: finalStage,
      stageDoneQty: nextStageDoneQty,
      stageCounts: counts,
      history: nextHistory,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'timelineEvents', evtId), {
      workspaceId: WORKSPACE_ID,
      orderId: subOrder.orderId,
      subOrderId: subOrder.id,
      subOrderCode: clampString(subOrder.subOrderCode, 50),
      stage: targetStage,
      eventTitle: finalEventTitle,
      timestampText: cleanTimestamp,
      actorName: cleanActorName,
      actorEmail: cleanActorEmail,
      actorRole: session.role,
      note: cleanNote,
      handoverPhoto: cleanPhoto,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const nextStages: SubOrderStage[] = allSiblingSubOrders.map((s) =>
      s.id === subOrder.id ? finalStage : s.stage
    );
    const nextOrderStatus = deriveOrderStatus(nextStages);

    batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'orders', subOrder.orderId), {
      status: nextOrderStatus,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return {
      isPartial,
      doneQty: totalQty - bucketRemainingAfter,
      totalQty,
      movedQty,
      finalStage,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOrderAndSubOrders(
  orderId: string,
  subOrderIds: string[],
  timelineEventIds: string[] = []
): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/orders/${orderId}`;
  try {
    const batch = writeBatch(db);
    timelineEventIds.forEach((eid) => {
      batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'timelineEvents', eid));
    });
    subOrderIds.forEach((sid) => {
      batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'subOrders', sid));
    });
    batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'orders', orderId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteSingleSubOrder(
  subOrder: SubOrderItem,
  remainingSiblings: SubOrderItem[],
  timelineEventIds: string[] = []
): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/subOrders/${subOrder.id}`;
  try {
    const batch = writeBatch(db);
    timelineEventIds.forEach((eid) => {
      batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'timelineEvents', eid));
    });
    batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'subOrders', subOrder.id));
    batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'orders', subOrder.orderId), {
      status: deriveOrderStatus(remainingSiblings.map((s) => s.stage)),
      itemCount: remainingSiblings.length,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface MaterialPartDraft {
  id?: string;
  partName: string;
  materialName: string;
  sizeSpec: string;
  cutDim1?: number;
  cutDim1Unit?: MeasurementUnit;
  cutDim2?: number;
  cutDim2Unit?: MeasurementUnit;
  qtyPerUnit: number;
  unit: string;
  scaleMode: MaterialScaleMode;
}

export interface MaterialTemplateDraft {
  itemName: string;
  category: string;
  standardSize: string;
  baseDim1?: number;
  baseDim1Unit?: MeasurementUnit;
  baseDim2?: number;
  baseDim2Unit?: MeasurementUnit;
  dimUnit?: string;
  notes: string;
  parts: MaterialPartDraft[];
}

function sanitizePositiveNumber(val: number): number {
  const num = Number.isFinite(val) ? val : 1;
  const clamped = Math.max(0.01, Math.min(100000, num));
  return Math.round(clamped * 1000) / 1000;
}

function sanitizeOptionalDim(val?: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return undefined;
  const clamped = Math.max(0.01, Math.min(100000, val));
  return Math.round(clamped * 1000) / 1000;
}

function normalizeMeasurementUnit(unit?: string): MeasurementUnit | undefined {
  if (unit === 'ft' || unit === 'inch' || unit === 'mm') return unit;
  if (unit === 'in') return 'inch';
  return undefined;
}

function normalizeScaleMode(mode?: string): MaterialScaleMode {
  if (mode === 'length' || mode === 'width' || mode === 'both' || mode === 'fixed') {
    return mode;
  }
  return 'fixed';
}

export async function saveMaterialTemplateWithParts(
  uid: string,
  draft: MaterialTemplateDraft,
  existingTemplateId?: string,
  existingPartIds: string[] = []
): Promise<string> {
  const templateId = existingTemplateId || makeDocId('mtpl');
  const path = `workspaces/${WORKSPACE_ID}/materialTemplates/${templateId}`;
  const cleanItemName = clampString(draft.itemName, 120);
  const cleanCategory = clampString(draft.category, 60);
  const cleanSize = clampString(draft.standardSize, 120);
  const cleanNotes = clampString(draft.notes, 400);
  const cleanBaseDim1 = sanitizeOptionalDim(draft.baseDim1);
  const cleanBaseDim1Unit = normalizeMeasurementUnit(draft.baseDim1Unit);
  const cleanBaseDim2 = sanitizeOptionalDim(draft.baseDim2);
  const cleanBaseDim2Unit = normalizeMeasurementUnit(draft.baseDim2Unit);
  const cleanDimUnit = clampString(draft.dimUnit || cleanBaseDim1Unit || '', 16);
  const validParts = draft.parts
    .filter((p) => p.partName.trim().length > 0 && p.materialName.trim().length > 0)
    .slice(0, 50);

  if (!cleanItemName || !cleanSize || validParts.length === 0) {
    throw new Error('Item name, standard size, and at least one part material are required.');
  }

  try {
    const batch = writeBatch(db);
    const tplRef = doc(db, 'workspaces', WORKSPACE_ID, 'materialTemplates', templateId);

    if (existingTemplateId) {
      batch.update(tplRef, {
        itemName: cleanItemName,
        category: cleanCategory,
        standardSize: cleanSize,
        baseDim1: cleanBaseDim1 !== undefined ? cleanBaseDim1 : deleteField(),
        baseDim1Unit: cleanBaseDim1 !== undefined && cleanBaseDim1Unit ? cleanBaseDim1Unit : deleteField(),
        baseDim2: cleanBaseDim2 !== undefined ? cleanBaseDim2 : deleteField(),
        baseDim2Unit: cleanBaseDim2 !== undefined && cleanBaseDim2Unit ? cleanBaseDim2Unit : deleteField(),
        dimUnit: cleanDimUnit ? cleanDimUnit : deleteField(),
        notes: cleanNotes,
        updatedAt: serverTimestamp(),
      });
    } else {
      const createPayload: Record<string, unknown> = {
        workspaceId: WORKSPACE_ID,
        itemName: cleanItemName,
        category: cleanCategory,
        standardSize: cleanSize,
        notes: cleanNotes,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanBaseDim1 !== undefined) createPayload.baseDim1 = cleanBaseDim1;
      if (cleanBaseDim1 !== undefined && cleanBaseDim1Unit) {
        createPayload.baseDim1Unit = cleanBaseDim1Unit;
      }
      if (cleanBaseDim2 !== undefined) createPayload.baseDim2 = cleanBaseDim2;
      if (cleanBaseDim2 !== undefined && cleanBaseDim2Unit) {
        createPayload.baseDim2Unit = cleanBaseDim2Unit;
      }
      if (cleanDimUnit) createPayload.dimUnit = cleanDimUnit;
      batch.set(tplRef, createPayload);
    }

    const keptIds = new Set<string>();
    const existingSet = new Set(existingPartIds);

    validParts.forEach((part, idx) => {
      const cleanPartName = clampString(part.partName, 100);
      const cleanMaterialName = clampString(part.materialName, 120);
      const cleanSizeSpec = clampString(part.sizeSpec || '', 120);
      const cleanCutDim1 = sanitizeOptionalDim(part.cutDim1);
      const cleanCutDim1Unit = normalizeMeasurementUnit(part.cutDim1Unit);
      const cleanCutDim2 = sanitizeOptionalDim(part.cutDim2);
      const cleanCutDim2Unit = normalizeMeasurementUnit(part.cutDim2Unit);
      const cleanQty = sanitizePositiveNumber(part.qtyPerUnit);
      const cleanUnit = clampString(part.unit || 'pcs', 24) || 'pcs';
      const cleanScaleMode = normalizeScaleMode(part.scaleMode);
      const sortOrder = Math.max(0, Math.min(100, idx));

      if (part.id && existingSet.has(part.id)) {
        keptIds.add(part.id);
        batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'materialParts', part.id), {
          partName: cleanPartName,
          materialName: cleanMaterialName,
          sizeSpec: cleanSizeSpec,
          cutDim1: cleanCutDim1 !== undefined ? cleanCutDim1 : deleteField(),
          cutDim1Unit: cleanCutDim1 !== undefined && cleanCutDim1Unit ? cleanCutDim1Unit : deleteField(),
          cutDim2: cleanCutDim2 !== undefined ? cleanCutDim2 : deleteField(),
          cutDim2Unit: cleanCutDim2 !== undefined && cleanCutDim2Unit ? cleanCutDim2Unit : deleteField(),
          qtyPerUnit: cleanQty,
          unit: cleanUnit,
          scaleMode: cleanScaleMode,
          sortOrder,
          updatedAt: serverTimestamp(),
        });
      } else {
        const partId = makeDocId(`mprt${idx}`);
        const createPartPayload: Record<string, unknown> = {
          workspaceId: WORKSPACE_ID,
          templateId,
          partName: cleanPartName,
          materialName: cleanMaterialName,
          sizeSpec: cleanSizeSpec,
          qtyPerUnit: cleanQty,
          unit: cleanUnit,
          scaleMode: cleanScaleMode,
          sortOrder,
          createdByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanCutDim1 !== undefined) createPartPayload.cutDim1 = cleanCutDim1;
        if (cleanCutDim1 !== undefined && cleanCutDim1Unit) {
          createPartPayload.cutDim1Unit = cleanCutDim1Unit;
        }
        if (cleanCutDim2 !== undefined) createPartPayload.cutDim2 = cleanCutDim2;
        if (cleanCutDim2 !== undefined && cleanCutDim2Unit) {
          createPartPayload.cutDim2Unit = cleanCutDim2Unit;
        }
        batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'materialParts', partId), createPartPayload);
      }
    });

    existingPartIds.forEach((pid) => {
      if (!keptIds.has(pid)) {
        batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'materialParts', pid));
      }
    });

    await batch.commit();
    return templateId;
  } catch (error) {
    handleFirestoreError(error, existingTemplateId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteMaterialTemplateWithParts(
  templateId: string,
  partIds: string[]
): Promise<void> {
  const path = `workspaces/${WORKSPACE_ID}/materialTemplates/${templateId}`;
  try {
    const batch = writeBatch(db);
    partIds.forEach((pid) => {
      batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'materialParts', pid));
    });
    batch.delete(doc(db, 'workspaces', WORKSPACE_ID, 'materialTemplates', templateId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
