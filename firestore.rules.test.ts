// Security verification test specification for Swaraj Factory Firestore rules.
// Validates that all "Dirty Dozen" adversarial payloads are rejected by firestore.rules.

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const dirtyDozenCases: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    operation: 'get',
    path: '/workspaces/swaraj-main/orders/ord-1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/workspaces/swaraj-main/stockItems/stk-1',
    auth: { uid: 'u1', email: 'test@example.com', email_verified: false },
    payload: { workspaceId: 'swaraj-main', name: 'Sofa', quantity: 5, createdByUid: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'ID Poisoning',
    operation: 'create',
    path: '/workspaces/swaraj-main/machines/invalid id with spaces!',
    auth: { uid: 'u1', email: 'test@example.com', email_verified: true },
    payload: { workspaceId: 'swaraj-main', name: 'CNC', type: 'Machine', description: '', createdByUid: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection',
    operation: 'create',
    path: '/workspaces/swaraj-main/stockItems/stk-2',
    auth: { uid: 'u1', email: 'test@example.com', email_verified: true },
    payload: { workspaceId: 'swaraj-main', name: 'Chair', quantity: 2, createdByUid: 'u1', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing',
    operation: 'create',
    path: '/workspaces/swaraj-main/orders/ord-2',
    auth: { uid: 'u1', email: 'test@example.com', email_verified: true },
    payload: { workspaceId: 'swaraj-main', orderNo: '002', customerName: 'Test', targetDate: '2026-12-10', status: 'Active', itemCount: 1, createdByUid: 'spoofed-uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Timestamp Forgery',
    operation: 'create',
    path: '/workspaces/swaraj-main/workers/wrk-1',
    auth: { uid: 'u1', email: 'test@example.com', email_verified: true },
    payload: { workspaceId: 'swaraj-main', name: 'Ramesh', roleNote: '', createdByUid: 'u1', createdAt: '2020-01-01', updatedAt: '2020-01-01' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned Sub-Order',
    operation: 'create',
    path: '/workspaces/swaraj-main/subOrders/sub-orphan',
    auth: { uid: 'u1', email: 'test@example.com', email_verified: true },
    payload: { workspaceId: 'swaraj-main', orderId: 'nonexistent-order', orderNo: '999', customerName: 'X', subOrderCode: '999-A', itemName: 'Sofa', quantity: 1, stage: 'Awaiting', history: ['Created'], createdByUid: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Stage Shortcutting',
    operation: 'update',
    path: '/workspaces/swaraj-main/subOrders/sub-1',
    auth: { uid: 'u2', email: 'staff@example.com', email_verified: true },
    payload: { stage: 'Delivered' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Terminal State Mutation',
    operation: 'update',
    path: '/workspaces/swaraj-main/subOrders/sub-delivered',
    auth: { uid: 'u2', email: 'staff@example.com', email_verified: true },
    payload: { stage: 'Assembly' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'PII Cross-User Read',
    operation: 'get',
    path: '/users/other-user-uid',
    auth: { uid: 'u1', email: 'staff@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized String Poisoning',
    operation: 'create',
    path: '/workspaces/swaraj-main/machineNotes/note-big',
    auth: { uid: 'u1', email: 'staff@example.com', email_verified: true },
    payload: { workspaceId: 'swaraj-main', machineId: 'm1', date: '2026-12-01', note: 'x'.repeat(5000), createdByUid: 'u1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Array Overflow / Type Poisoning',
    operation: 'update',
    path: '/workspaces/swaraj-main/subOrders/sub-1',
    auth: { uid: 'u2', email: 'staff@example.com', email_verified: true },
    payload: { stage: 'Assembly', history: [12345] },
    expected: 'PERMISSION_DENIED',
  },
];
