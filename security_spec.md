# MedComply 360 Firestore Security Specification

## 1. Data Invariants
1. **Multi-Tenant Isolation**: Every hospital operational record resides under `/organizations/{orgId}/<collection>/{docId}` and stores `orgId == orgId`. Only verified members present in `/organizations/{orgId}/members/$(request.auth.uid)` with `active == true` can access their hospital's records.
2. **PII Isolation**: User PII (`email`, `phone`) is stored in `/users/{userId}` and readable only by the owner (`request.auth.uid == userId`) or the bootstrapped Super Administrator.
3. **Anti-Privilege Escalation**: Users cannot promote their own `role` in `/users/{userId}` or `/organizations/{orgId}/members/{memberId}`. Only a `Hospital Administrator` or `Super Administrator` of that organization can assign or modify roles for other members.
4. **Temporal & Immutable Integrity**: `createdAt` and `createdBy` / `ownerUid` / `orgId` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.
5. **Audit Log Immutability**: `/organizations/{orgId}/audit_logs/{logId}` is append-only; updates and deletes are strictly forbidden.
6. **Terminal State Protection**: Closed breakdown tickets (`status == 'Closed'`) cannot be mutated by non-administrators.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Tenant Equipment Read**: User in `orgA` queries `/organizations/orgB/equipment`.
2. **Self-Role Escalation**: `Maintenance Technician` updates `/organizations/orgA/members/{selfUid}` setting `role: "Hospital Administrator"`.
3. **Shadow Field Injection**: Member creates equipment with undeclared ghost field `{ isApprovedOverride: true }`.
4. **Unverified Email Spoof**: Request with `email: "maddelaujwaltej50@gmail.com"` and `email_verified: false`.
5. **PII Blanket Read**: Member A attempts `get` on `/users/{memberBUid}`.
6. **Oversized ID Poisoning**: Creating document with 200-char ID or invalid characters `../admin`.
7. **Timestamp Forgery**: Creating equipment with backdated `createdAt` instead of `request.time`.
8. **Audit Log Tampering**: Hospital Admin attempts `update` or `delete` on `/organizations/orgA/audit_logs/{logId}`.
9. **Closed Ticket Mutation**: Technician attempts to modify a `Closed` breakdown report.
10. **Other User's AI Chat Read**: Member A reads `/organizations/orgA/ai_conversations/{msgOwnedByMemberB}`.
11. **Admin-Only Document Leak**: `Maintenance Technician` reads a document with `accessLevel: "Administrators Only"`.
12. **Owner Spoofing**: Member creates equipment setting `createdBy` to another user's UID.
