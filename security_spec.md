# Security Specification — Ismail Town Financial Record

## 1. Data Invariants
1. **Authentication & Email Verification**: Every read and write requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **RBAC Hierarchy**:
   - **Admin**: Verified user whose lowercase email equals the bootstrapped owner email (`absabjalb@gmail.com`) OR who has a document at `/admins/{request.auth.uid}`.
   - **Active Employee**: Verified user whose lowercase email has a document at `/authorizedUsers/{email}` with `active == true`.
   - **Unauthorized User**: Signed-in Google user not matching Admin or Active Employee is denied all financial collection access.
3. **Admin-Only Employee Registration**: Only Admins can create, update, or delete `/admins`, `/authorizedUsers`, `/employees`, and `/settings`.
4. **Immutable Ownership & Timestamps**: `createdBy` must equal `request.auth.uid` on create and cannot change on update. `createdAt` must equal `request.time` on create and cannot change on update. `updatedAt` must equal `request.time` on create/update.
5. **Financial Integrity**: Transaction/receipt amounts must be strictly positive numbers (`> 0 && <= 10_000_000_000`). Contractor and receivable `paidAmount` must satisfy `>= 0 && <= totalContractAmount / totalAmount`.
6. **Strict Schema Enforcement**: Every write rejects unknown ("shadow") fields via `hasOnly(...)`, checks all string `.size()` limits, checks enum values, and validates path IDs via `isValidId()` / `isValidEmailDocId()`.
7. **PII Isolation**: Employees contain email, phone, and CNIC; only Admins and Active Employees (never public or arbitrary signed-in users) can read staff/contractor records.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Email Spoof**: `{ auth: { email: "absabjalb@gmail.com", email_verified: false } }` reading `/transactions` -> `PERMISSION_DENIED`.
2. **Self-Promoted Admin**: Non-admin creating `/admins/{uid}` -> `PERMISSION_DENIED`.
3. **Unauthorized Employee Self-Registration**: Non-admin creating `/authorizedUsers/hacker@example.com` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Transaction**: Creating `/transactions/t1` with extra key `isApprovedByBank: true` -> `PERMISSION_DENIED`.
5. **Negative Transaction Amount**: Creating `/transactions/t2` with `amount: -5000` -> `PERMISSION_DENIED`.
6. **Forged `createdBy` UID**: Active employee creating `/transactions/t3` with `createdBy: "someone-else"` -> `PERMISSION_DENIED`.
7. **Backdated `createdAt` Timestamp**: Creating `/transactions/t4` with client timestamp `2020-01-01T00:00:00Z` instead of `request.time` -> `PERMISSION_DENIED`.
8. **Immutable Field Overwrite on Update**: Updating `/contractors/c1` changing `createdBy` or `createdAt` -> `PERMISSION_DENIED`.
9. **1.5KB Junk Document ID Poisoning**: Creating `/contractors/aaa...aaa` (1500 chars) -> `PERMISSION_DENIED`.
10. **Non-Admin Employee Deletion**: Active employee (`role: 'staff'`) deleting `/employees/e1` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: Updating `/contractors/c1` with `paidAmount: "1000"` (string instead of number) -> `PERMISSION_DENIED`.
12. **Blanket Read by Stranger**: Verified Google user NOT in `authorizedUsers` or `admins` listing `/employees` or `/receipts` -> `PERMISSION_DENIED`.
