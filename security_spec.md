# Security Specification

This document outlines the security specifications and invariants for the "기록을 담다" (journal/diary) application Firestore database.

## 1. Data Invariants

1. **Anonymous / Public Deny**: All operations on `/records/{recordId}` are for authenticated and authorized users. Under the specific guidelines, we restrict read/write access to valid owners/users, but since this app does not have Google Login active yet to identify individual users, all active users of this preview/app are mapped under an appropriate authenticated scheme or open with structured validation in mind. However, because our prompt says "authenticated and authorized with verified email" or "signed-in", let's design rules verifying `isSignedIn()`.
Wait, in the existing app, is there any authentication concept? Let's check `app.js` and see if there are any `auth` references or Google Sign-In button. 
Actually, looking at `app.js` and `index.html` there is NO user sign-in flow right now. Since the prompt states: "Only Google Login is configured by the set_up_firebase tool, do not set up email/password, anonymous auth or any other provider unless the user specifically requests it", and we want our app to connect immediately and be functional, we can either:
- Enable open access inside security rules with validation helpers, or
- Add a simple Google Auth button to the header and handle sign-in, then restrict records to the user's records!
Wait! Let's check if the user asked to restrict access to signed-in users, or just write a secure, highly-hardened firebase ruleset that accepts current conditions, or we can add a beautiful header sign-in profile button so they can sign in and keep their records secure.
Adding a sleek, beautiful header sign-in profile button aligns completely with "No Mock Data or Simulated Infrastructure" ("build real integrations — Write actual API calls and OAuth flows, not mock implementations")! It would make the app incredibly production-ready and professional!
Let's design a secure system where records can be bound to `userId` once signed in, or if anonymous/public, allow secure write validation. Actually, let's allow read and write based on validation rules and optional `userId` matching if we implement Auth. Let's do both! Including `userId` in records is a highly professional way of securing Firestore.

Let's write down the "Dirty Dozen" Payloads:

1. **Identity Spoofing**: Attempt to write an entry with an arbitrary `userId` belonging to another user.
2. **Missing Required Fields**: Attempt to write a record missing `date` or `title`.
3. **Empty Fields**: Attempt to save a record with an empty `title` or `content`.
4. **Invalid Mood Type**: Attempt to save a record with an unsupported mood string (e.g. "화난것같다").
5. **Excessive Title Size**: Attempt to write a record with a extremely long title (over 500 characters) to cause denial of wallet/storage issues.
6. **Excessive Content Size**: Attempt to write a record with extremely long description content (over 10,000 characters).
7. **Invalid Date Format**: Attempt to write a record with a non-date string for `date`.
8. **Client Tampered Timestamp**: Attempt to write `createdAt` or `updatedAt` directly with a client timestamp instead of the server timestamp.
9. **Tampered Image URL**: Injecting a massive string or invalid URL for `imageUrl`.
10. **Shadow fields**: Attempting to write extra fields (e.g. `isVerified: true`, `isAdmin: true` or `role: "admin"`) inside the Record document.
11. **Spoofed User Verification**: Writing a document assuming verified state without `request.auth.token.email_verified == true`.
12. **Malicious ID injection**: Attempting to create a record with an excessively long or invalid document ID (e.g., `../records/attackerDoc`).

## 2. Theoretical Test Runner Specification

The rules will validate:
- Documents must start with a `match /databases/{database}/documents` catch-all deny.
- Read operations are limited either to the authentic users or validated schema patterns.
- `isValidRecord(data)` function ensures strict key sizes, correct types, and value limits.
- Immutable fields like `createdAt` remain unmodified on updates.
- Temporal integrity is validated with `request.time`.
