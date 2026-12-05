# Swaraj Factory Security Specification

## 1. Data Invariants
1. All operational data lives under `/workspaces/swaraj-main/*` and requires verified Google authentication (`request.auth != null && request.auth.token.email_verified == true`).
2. Every document ID must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. All `machineNotes` must reference an existing parent `machineId`; all `assemblyLogs` must reference an existing parent `workerId`; all `subOrders` must reference an existing (or atomically created) parent `orderId`.
4. `users/{userId}` is strictly isolated to `request.auth.uid == userId` (or verified admin) to prevent PII exposure.
5. `createdAt`, `createdByUid`, `workspaceId`, and parent foreign keys (`orderId`, `machineId`, `workerId`) are immutable after creation.
6. All timestamps (`createdAt` on create, `updatedAt` on create/update) must equal `request.time`.
7. Sub-order stage transitions follow the strict directed factory workflow (`Awaiting -> Assembly -> Polish -> Cushion|Completed -> Delivered`), and `Delivered` is terminal unless overridden by a verified admin.
8. `history` on `subOrders` is a bounded array (`<= 20` entries) with verified string content.
9. Every `allow list` rule evaluates `resource.data` directly without `get()`/`exists()` lookups.

## 2. The "Dirty Dozen" Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/workspaces/swaraj-main/orders/ord-1` with `auth == null`.
2. **Unverified Email Write**: Create stock item with `auth.token.email_verified == false`.
3. **ID Poisoning**: Create machine with doc ID `"bad/id with spaces and >128 chars..."`.
4. **Shadow Field Injection**: Create stock item with extra ghost field `isApproved: true`.
5. **Identity Spoofing**: Create order where `createdByUid != request.auth.uid`.
6. **Timestamp Forgery**: Create order with client-forged `createdAt: Timestamp(2020-01-01)`.
7. **Orphaned Sub-Order**: Create sub-order referencing nonexistent `orderId: "ghost-order"`.
8. **Stage Shortcutting**: Update sub-order directly from `Awaiting` to `Delivered` (non-admin).
9. **Terminal State Mutation**: Non-admin attempts to update a `Delivered` sub-order back to `Assembly`.
10. **PII Cross-User Read**: User A attempts to `get` `/users/userB`.
11. **Oversized String / Denial of Wallet**: Create machine note with 5,000-char `note` string.
12. **Array Overflow / Type Poisoning**: Update sub-order `history` with >20 elements or non-string element `[123]`.
