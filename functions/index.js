// VISHESH.DEV ingest API — POST /api/learning-inbox
// Extension sends entries with a personal Bearer token. Server verifies the
// token hash, redacts secrets/PII, dedupes, scores confidence, and either
// auto-approves (score>=70, evidence agrees, nothing personal) or parks the
// entry in the inbox/digest. Every action is logged and undoable.
const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const crypto = require("crypto");
admin.initializeApp();
const db = admin.firestore();

const redact = (t) => String(t || "")
  .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email hidden]")
  .replace(/\b\d{10}\b/g, "[phone hidden]")
  .replace(/(api[_-]?key|token|password|secret)\s*[:=]\s*\S+/gi, "$1=[hidden]")
  .replace(/\b(sk|ghp|AKIA)[A-Za-z0-9_-]{8,}\b/g, "[key hidden]");

function confidence(e) {
  const s = e.stats || {}; let score = 0; const reasons = [];
  if (s.activeSeconds >= 180) { score += 25; reasons.push("real active time"); }
  if (s.clicks >= 3 && s.scrollMaxPercent >= 50) { score += 20; reasons.push("engagement agrees"); }
  if (s.codeEdits >= 5 || s.runAttempts >= 1) { score += 25; reasons.push("coding evidence"); }
  if ((e.ownWords || "").trim().length >= 20) { score += 15; reasons.push("own words"); }
  if (e.questionAsked) { score += 15; reasons.push("reasoning recorded"); }
  if (s.activeSeconds > 3600 && (s.clicks || 0) < 3) { score -= 50; reasons.push("anomaly"); }
  const text = `${e.title || ""} ${e.ownWords || ""} ${e.questionAsked || ""}`;
  if (redact(text) !== text) { score -= 60; reasons.push("personal pattern"); }
  score = Math.max(0, Math.min(100, score));
  return { score, reasons, action: score >= 70 ? "auto-approve" : score >= 40 ? "weekly-digest" : "manual-review" };
}
const dedupeKey = (e) => crypto.createHash("sha256")
  .update(String(e.title || "").toLowerCase().trim() + "|" + String(e.evidenceUrl || "").split("?")[0])
  .digest("hex").slice(0, 24);

exports.learningInbox = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "missing token" });
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const tok = await db.collection("ingestTokens").doc(hash).get();
  if (!tok.exists || tok.data().revokedAt) return res.status(401).json({ error: "bad token" });
  const ownerUid = tok.data().ownerUid;

  const incoming = Array.isArray(req.body?.entries) ? req.body.entries : [req.body];
  // ActivitySession: one learning session can yield many concepts.
  const sessionRef = await db.collection("activitySessions").add({
    ownerUid, sourceId: req.body?.sourceId || incoming[0]?.source || "extension",
    startedAt: req.body?.startedAt || null, finishedAt: admin.firestore.FieldValue.serverTimestamp(),
    processingStatus: "processed", schemaVersion: 2,
    consentScope: "owner-authorized", retentionPolicy: "until-owner-deletes",
    entryCount: incoming.length });
  const results = [];
  for (const raw of incoming.slice(0, 50)) {
    const e = { ...raw, ownerUid, title: redact(raw.title), ownWords: redact(raw.ownWords),
      questionAsked: redact(raw.questionAsked), howSolved: redact(raw.howSolved),
      trustTier: "Tracked", dedupeKey: dedupeKey(raw),
      sessionId: sessionRef.id, sourceId: raw.source || "extension", schemaVersion: 2,
      processingStatus: "processed", consentScope: "owner-authorized",
      retentionPolicy: "until-owner-deletes",
      createdAt: admin.firestore.FieldValue.serverTimestamp() };
    const c = confidence(e);
    e.confidence = c.score; e.automationAction = c.action; e.automationReasons = c.reasons;
    e.status = c.action === "auto-approve" ? "approved" : "pending";
    const dup = await db.collection("entries").where("ownerUid", "==", ownerUid)
      .where("dedupeKey", "==", e.dedupeKey).limit(1).get();
    if (!dup.empty) { // revisit merge, never duplicate
      await dup.docs[0].ref.update({ "stats.visits": admin.firestore.FieldValue.increment(1),
        lastSeen: admin.firestore.FieldValue.serverTimestamp() });
      results.push({ id: dup.docs[0].id, merged: true }); continue;
    }
    const ref = await db.collection("entries").add(e);
    await db.collection("automationLog").add({ ownerUid, entryId: ref.id, action: c.action,
      score: c.score, reasons: c.reasons, at: admin.firestore.FieldValue.serverTimestamp() });
    results.push({ id: ref.id, status: e.status, confidence: c.score });
  }
  res.json({ ok: true, results });
});
