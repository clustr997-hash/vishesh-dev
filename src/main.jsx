import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { collection, query, where, orderBy, onSnapshot, doc, updateDoc, deleteDoc } from "firebase/firestore";
import { auth, db, configured, googleProvider, OWNER_UID } from "./firebase.js";
import "./style.css";

function proofLevel(e) {
  const s = e.stats || {};
  if (e.codeUrl || /VS Code|GitHub/.test(e.codingDone || "")) return "Built / pushed code";
  if (s.codeEdits >= 5 || s.runAttempts >= 1) return "Practiced with coding";
  if (s.activeSeconds >= 180 && s.scrollMaxPercent >= 50 && s.clicks >= 3) return "Studied actively";
  if (s.activeSeconds >= 60 || s.visits >= 2) return "Visited + read";
  return "Visited only";
}
const mins = (s) => (s ? Math.round(s / 60) + " min active" : "not tracked");

function Entry({ e, owner }) {
  const s = e.stats || {};
  return (
    <article className="card">
      <div className="row"><span className="badge">{proofLevel(e)}</span>
        <span className="muted">{e.stage || "Learn"} · {e.source || "Manual"} · {e.trustTier || "Tracked"}</span></div>
      <h3>{e.title}</h3>
      {e.ownWords && <p>“{e.ownWords}”</p>}
      {e.questionAsked && <p className="q"><b>Question I asked AI</b> ({e.questionType || "Exploration"}): {e.questionAsked}</p>}
      {e.howSolved && <p><b>How I reasoned:</b> {e.howSolved}</p>}
      <p className="muted">{mins(s.activeSeconds)} · {s.clicks ?? "–"} clicks · {s.codeEdits ?? "–"} code edits
{e.evidenceUrl && <> · <a href={e.evidenceUrl}>evidence</a></>}</p>
      {e.practiceQuestion && <p className="q"><b>Test your understanding:</b> {e.practiceQuestion}</p>}
      {owner && e.status !== "approved" && (
        <div className="row">
          <button onClick={() => updateDoc(doc(db, "entries", e.id), { status: "approved" })}>Approve</button>
          <button onClick={() => deleteDoc(doc(db, "entries", e.id))}>Delete</button>
          <span className="muted">confidence {e.confidence ?? "–"} · {e.automationAction || "manual"}</span>
        </div>)}
    </article>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [entries, setEntries] = useState([]);
  const [pending, setPending] = useState([]);
  const owner = user && OWNER_UID && user.uid === OWNER_UID;

  useEffect(() => (configured ? onAuthStateChanged(auth, setUser) : undefined), []);
  useEffect(() => {
    if (!configured) return;
    const q = query(collection(db, "entries"), where("status", "==", "approved"));
    return onSnapshot(q, (snap) => setEntries(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0))));
  }, []);
  useEffect(() => {
    if (!configured || !owner) return;
    const q = query(collection(db, "entries"), where("ownerUid", "==", user.uid));
    return onSnapshot(q, (snap) => setPending(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e)=>e.status!=="approved")));
  }, [owner, user]);

  if (!configured) return <main><h1>VISHESH.DEV</h1><p>Firebase config missing — copy .env.example to .env and fill your project values (README step 2).</p></main>;
  return (
    <main>
      <header>
        <h1>VISHESH.DEV</h1>
        <p className="tag">Resume nahi, proof. Verified learning-experience data — what I learned, how long it took, what I coded, how I questioned AI, and what AI did vs what I did.</p>
        {user ? <button onClick={() => signOut(auth)}>Sign out ({user.email})</button>
              : <button onClick={() => signInWithPopup(auth, googleProvider)}>Owner sign in</button>}
      </header>
      {owner && <section><h2>Inbox — needs your eye ({pending.length})</h2>
        {pending.map((e) => <Entry key={e.id} e={e} owner />)}</section>}
      <section><h2>Verified learning record ({entries.length})</h2>
        {entries.length === 0 && <p className="muted">No approved entries yet. Capture learning with the extension — strong evidence auto-publishes.</p>}
        {entries.map((e) => <Entry key={e.id} e={e} owner={owner} />)}</section>
      <footer className="muted">AI wrote code; Vishesh designed the system, asked the questions, directed and tested. Every metric here comes from a record — missing data shows “not tracked”, never invented.</footer>
    </main>
  );
}
createRoot(document.getElementById("root")).render(<App />);
