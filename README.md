# VISHESH.DEV — public site + ingest API

Resume nahi, proof. Extension records learning → ingest API redacts, dedupes,
scores confidence → strong evidence auto-publishes, weak waits in inbox.

## Deploy (one time, ~15 min)
1. Create a NEW Firebase project (console.firebase.google.com) — do not reuse
   Cluster's project. Enable: Authentication (Google), Firestore, Hosting.
   Cloud Functions needs the Blaze plan (free tier covers this usage).
2. Register a Web app, copy its config into `.env` (see .env.example).
   Sign in once on the site, copy your uid from Authentication, set VITE_OWNER_UID.
3. `npm install && npm run build`
4. `npm i -g firebase-tools && firebase login && firebase use <project-id>`
5. `firebase deploy` — hosting + firestore rules + ingest function.
6. Create your ingest token: generate a long random string, SHA-256 hash it,
   add Firestore doc `ingestTokens/<hash>` with field `ownerUid: <your uid>`.
   Put the raw token + `https://<project>.web.app/api/learning-inbox` into the
   extension Settings. Done — Send pending now syncs, strong entries auto-publish.

## Security
Public reads approved only (firestore.rules). Token stored hashed, scoped to
creating entries, revocable by deleting its doc. Secrets/PII redacted server-side.
