import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { collection, query, where, onSnapshot, doc, updateDoc, deleteDoc, addDoc, serverTimestamp } from "firebase/firestore";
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

function detectSource(url){
  if(/chatgpt\.com|chat\.openai\.com/.test(url))return"ChatGPT";
  if(/claude\.ai/.test(url))return"Claude";
  if(/github\.com/.test(url))return"GitHub";
  if(/youtube\.com|youtu\.be/.test(url))return"YouTube";
  if(/freecodecamp\.org/.test(url))return"freeCodeCamp";
  if(/books\.google|goodreads|amazon\./.test(url))return"Book";
  return"Website";
}
function redact(t){return (t||"").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,"[email]").replace(/\b(sk-[A-Za-z0-9_-]{10,}|ghp_[A-Za-z0-9]{10,}|AIza[A-Za-z0-9_-]{10,})\b/g,"[secret]").replace(/\b\d{10}\b/g,"[phone]");}
function parseChat(text){
  const lines=(text||"").split(/\n+/).map(x=>x.trim()).filter(Boolean);
  const qs=lines.filter(l=>/\?$/.test(l)&&l.length>8).slice(0,10);
  return qs;
}
async function fetchMeta(url,source){
  try{
    if(source==="GitHub"){const m=url.match(/github\.com\/([^/]+)\/([^/#?]+)/);if(m){const r=await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}`);if(r.ok){const j=await r.json();return{title:j.full_name,desc:j.description||"",extra:`${j.language||""} · stars ${j.stargazers_count} · updated ${j.updated_at?.slice(0,10)}`};}}}
    if(source==="YouTube"){const r=await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);if(r.ok){const j=await r.json();return{title:j.title,desc:"by "+j.author_name,extra:""};}}
    const r=await fetch("https://r.jina.ai/"+url);if(r.ok){const t=await r.text();const title=(t.match(/^Title:\s*(.+)$/m)||[])[1]||"";return{title,desc:t.slice(0,600),extra:""};}
  }catch(e){}
  return{title:"",desc:"",extra:""};
}
function ImportBox({user}){
  const[url,setUrl]=useState("");const[title,setTitle]=useState("");const[own,setOwn]=useState("");
  const[chat,setChat]=useState("");const[msg,setMsg]=useState("");const[meta,setMeta]=useState(null);
  const source=detectSource(url);
  async function doFetch(){setMsg("Fetching...");const m=await fetchMeta(url,source);setMeta(m);if(m.title)setTitle(m.title);setMsg(m.title?"Fetched: "+m.title:"Fetch nahi hua — title khud likho, link evidence rahega.");}
  async function save(){
    const qs=parseChat(chat);
    await addDoc(collection(db,"entries"),{
      ownerUid:user.uid,title:redact(title||url),status:"pending",stage:source==="GitHub"?"Build":"Learn",
      source,trustTier:source==="GitHub"||source==="YouTube"?"Verified externally":"Self-reported",
      ownWords:redact(own),evidenceUrl:url,codeUrl:source==="GitHub"?url:"",
      questionAsked:redact(qs[0]||""),questionType:"Exploration",
      howSolved:redact([meta?.desc,meta?.extra,qs.length>1?"Questions I asked: "+qs.join(" | "):""].filter(Boolean).join("\n").slice(0,1500)),
      confidence:qs.length||own.length>20?60:40,automationAction:"manual-review",
      schemaVersion:2,consentScope:"owner-approved",retentionPolicy:"keep",processingStatus:"done",
      createdAt:serverTimestamp()});
    setMsg("Saved to inbox (pending). Approve karne par public hoga.");setUrl("");setTitle("");setOwn("");setChat("");setMeta(null);
  }
  return(<section className="card"><h2>Capture learning</h2>
    <p className="muted">ChatGPT / Claude public share link, GitHub project, YouTube, book ya koi bhi learning link paste karo. System data fetch karke entry banayega — pehle inbox mein, approve ke baad public.</p>
    <input placeholder="Link paste karo (ChatGPT share, Claude share, GitHub, YouTube, book...)" value={url} onChange={e=>setUrl(e.target.value)} style={{width:"100%"}}/>
    {url&&<p className="muted">Source detected: <b>{source}</b></p>}
    <div className="row"><button onClick={doFetch} disabled={!url}>Fetch data</button></div>
    <input placeholder="Title (fetch se aayega ya khud likho)" value={title} onChange={e=>setTitle(e.target.value)} style={{width:"100%"}}/>
    <textarea placeholder="Apne words mein: kya seekha / kya banaya?" value={own} onChange={e=>setOwn(e.target.value)} style={{width:"100%"}} rows={3}/>
    <textarea placeholder="AI chat hai to conversation text yahan paste karo — tumhare questions auto nikalenge (private chat link se fetch nahi hoti)" value={chat} onChange={e=>setChat(e.target.value)} style={{width:"100%"}} rows={4}/>
    <div className="row"><button onClick={save} disabled={!url||!title}>Save to inbox</button><span className="muted">{msg}</span></div>
  </section>);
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
      {owner && <ImportBox user={user} />}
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
