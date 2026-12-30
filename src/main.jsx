import React, { useEffect, useRef, useState } from "react";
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
{e.evidenceUrl && <> · <a href={e.evidenceUrl} target="_blank" rel="noreferrer">Verify evidence ↗</a></>}{e.codeUrl && <> · <a href={e.codeUrl} target="_blank" rel="noreferrer">Code ↗</a></>}</p>
      {e.practiceQuestion && <p className="q"><b>Test your understanding:</b> {e.practiceQuestion}</p>}
      {(s.typingWpm||s.deepReasoningSeconds||s.promptsSent) ? <p className="muted">Typing {s.typingWpm??"–"} WPM · deep-reasoning {s.deepReasoningSeconds??0}s · AI prompts {s.promptsSent??0} · cursor {s.cursorDistancePx??0}px</p> : null}
      {e.screenshot && <img src={e.screenshot} alt="session screenshot proof" style={{width:"100%",borderRadius:8}}/>}
      {e.trace?.length>2 && <Trace trace={e.trace} clicks={e.clickLog||[]}/>}
      {e.clickLog?.length>0 && <p className="muted">Click trail: {e.clickLog.map(c=>c.label).filter(Boolean).slice(0,12).join(" → ")}</p>}
      {owner && e.status !== "approved" && (
        <div className="row">
          <button onClick={() => updateDoc(doc(db, "entries", e.id), { status: "approved" })}>Approve</button>
          <button onClick={() => deleteDoc(doc(db, "entries", e.id))}>Delete</button>
          <span className="muted">confidence {e.confidence ?? "–"} · {e.automationAction || "manual"}</span>
        </div>)}
    </article>
  );
}

function Trace({trace,clicks}){
 const ref=useRef(null);
 useEffect(()=>{const cv=ref.current;if(!cv)return;const ctx=cv.getContext("2d");
  ctx.clearRect(0,0,cv.width,cv.height);ctx.strokeStyle="#6ee7a0";ctx.beginPath();
  trace.forEach((pt,i)=>{const x=pt[0]/1000*cv.width,y=pt[1]/1000*cv.height;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});
  ctx.stroke();ctx.fillStyle="#f87171";
  (clicks||[]).forEach(c=>{ctx.beginPath();ctx.arc(c.x/1000*cv.width,c.y/1000*cv.height,4,0,7);ctx.fill();});
 },[trace,clicks]);
 return <div><p className="muted">Cursor trace (green path, red = clicks) — how I approached this:</p>
 <canvas ref={ref} width={640} height={200} style={{width:"100%",background:"#0b1020",borderRadius:8}}/></div>;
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
  const[chat,setChat]=useState("");const[msg,setMsg]=useState("");const[meta,setMeta]=useState(null);const[rec,setRec]=useState(null);
  const source=detectSource(url);
  useEffect(()=>{const q=new URLSearchParams(location.search);if(q.get("capture")){setUrl(q.get("capture"));setTitle(q.get("title")||"");setOwn(q.get("own")||"");setMsg("Extension se auto-recorded session aaya — Fetch data dabao, phir Save. Approve ke baad hi public hoga.");
      try{const h=location.hash.match(/capture=([^&]+)/);if(h)setRec(JSON.parse(decodeURIComponent(h[1])));}catch(e){}}},[]);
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
      stats:rec?.stats||null,trace:rec?.trace||[],clickLog:rec?.clickLog||[],screenshot:rec?.screenshot||null,autoRecorded:!!rec?.auto,
      schemaVersion:2,consentScope:"owner-approved",retentionPolicy:"keep",processingStatus:"done",
      createdAt:serverTimestamp()});
    setMsg("Saved to inbox (pending). Approve karne par public hoga.");setUrl("");setTitle("");setOwn("");setChat("");setMeta(null);
  }
  return(<section className="card"><h2>Capture learning</h2>
    <p className="muted">ChatGPT / Claude public share link, GitHub project, YouTube, book ya koi bhi learning link paste karo. System data fetch karke entry banayega — pehle inbox mein, approve ke baad public.</p>
    <input placeholder="Link paste karo (ChatGPT share, Claude share, GitHub, YouTube, book...)" value={url} onChange={e=>setUrl(e.target.value)} style={{width:"100%"}}/>
    {url&&<p className="muted">Source detected: <b>{source}</b></p>}
    <div className="row"><button onClick={doFetch} disabled={!url}>Fetch data</button></div>
    {meta && <div className="q"><b>Fetched preview</b><br/>Title: {meta.title||"—"}<br/>{meta.desc&&<>Description: {meta.desc.slice(0,300)}<br/></>}{meta.extra&&<>Extra: {meta.extra}</>}</div>}
    <input placeholder="Title (fetch se aayega ya khud likho)" value={title} onChange={e=>setTitle(e.target.value)} style={{width:"100%"}}/>
    <textarea placeholder="Apne words mein: kya seekha / kya banaya?" value={own} onChange={e=>setOwn(e.target.value)} style={{width:"100%"}} rows={3}/>
    <textarea placeholder="AI chat hai to conversation text yahan paste karo — tumhare questions auto nikalenge (private chat link se fetch nahi hoti)" value={chat} onChange={e=>setChat(e.target.value)} style={{width:"100%"}} rows={4}/>
    {rec?.stats && <div className="q"><b>Auto-recorded:</b> {Math.round((rec.stats.activeSeconds||0)/60)} min active · {rec.stats.clicks} clicks · typing {rec.stats.typingWpm??"–"} WPM · {rec.stats.promptsSent||0} AI prompts · cursor trace {rec.trace?.length||0} points{rec.screenshot?" · screenshot attached":""}</div>}
    <div className="row"><button onClick={save} disabled={!url||!title}>Save to inbox</button><span className="muted">{msg}</span></div>
  </section>);
}

const PROJECTS=[
 {name:"Credon AI",url:"https://credonai.web.app/",desc:"Research / exam-prep / document / agent workspace. AI wrote most code; Vishesh directed, tested, decided.",versions:["Live site","Answer Refinery","DeepSeek/Groq/Gemini fallbacks"]},
 {name:"Cluster",url:"https://cluster-app-3bf7e.firebaseapp.com/",desc:"Group house-ledger: treasurer star, opening balances, receiver-confirmed UPI settlement, exit/deposit register.",versions:["vNext live","Treasurer ledger","Monthly statement + closeout"]},
 {name:"VISHESH.DEV",url:"https://vishesh-dev-a50ac.web.app/",desc:"This site. Personal Learning OS: capture, proof, reasoning trail, evidence badges. Resume nahi, proof.",versions:["v1 portfolio space","Extension v0.1–v0.5","Firebase site + capture inbox","3D concept universe"]},
];
function Projects(){return(<section id="projects"><h2>Projects I built ({PROJECTS.length})</h2>
 {PROJECTS.map(pr=>(<article className="card" key={pr.name}><h3>{pr.name}</h3><p>{pr.desc}</p>
 <p className="muted">Versions: {pr.versions.join(" → ")}</p>
 <p><a href={pr.url} target="_blank" rel="noreferrer">Open live site ↗</a></p></article>))}</section>);}
function Universe({entries}){
 const ref=useRef(null);const[sel,setSel]=useState(null);
 useEffect(()=>{const cv=ref.current;if(!cv)return;const ctx=cv.getContext("2d");let t=0,raf;
  const nodes=entries.map((e,i)=>({e,a:i*2.4,r:60+i*28,y:(i%5-2)*22}));
  const draw=()=>{t+=0.008;const W=cv.width,H=cv.height;ctx.clearRect(0,0,W,H);
   ctx.strokeStyle="rgba(120,140,255,.35)";ctx.beginPath();
   nodes.forEach((n,i)=>{const x=W/2+Math.cos(n.a+t)*n.r,z=Math.sin(n.a+t);const y=H/2+n.y+z*18;
    if(i){const m=nodes[i-1];ctx.moveTo(W/2+Math.cos(m.a+t)*m.r,H/2+m.y+Math.sin(m.a+t)*18);ctx.lineTo(x,y);}n.x=x;n.y2=y;n.z=z;});
   ctx.stroke();
   nodes.forEach(n=>{const s=6+n.z*3;ctx.beginPath();ctx.arc(n.x,n.y2,s,0,7);ctx.fillStyle=n.e.status==="approved"?"#6ee7a0":"#fbbf24";ctx.fill();
    ctx.fillStyle="#ddd";ctx.font="11px sans-serif";ctx.fillText(n.e.title.slice(0,26),n.x+10,n.y2+4);});
   raf=requestAnimationFrame(draw);};draw();
  cv.onclick=ev=>{const r=cv.getBoundingClientRect();const x=ev.clientX-r.left,y=ev.clientY-r.top;
   const hit=nodes.find(n=>Math.hypot(n.x-x,n.y2-y)<16);setSel(hit?hit.e:null);};
  return()=>cancelAnimationFrame(raf);},[entries]);
 return(<section id="universe"><h2>3D Concept Universe</h2><p className="muted">Har node ek concept hai — green = approved public, yellow = pending. Node par click karo evidence dekhne ke liye. Scroll karke poora portfolio dekho.</p>
 <canvas ref={ref} width={720} height={320} style={{width:"100%",background:"#0b1020",borderRadius:12}}/>
 {sel&&<article className="card"><h3>{sel.title}</h3><p>{sel.ownWords}</p>{sel.evidenceUrl&&<p><a href={sel.evidenceUrl} target="_blank" rel="noreferrer">Verify evidence ↗</a></p>}</article>}</section>);}

const LESSONS=[
 {id:"binary",title:"Binary 1011 kaise banta hai",steps:[
  {t:"Place values",d:"Binary mein har position ki value double hoti hai: 8, 4, 2, 1.",bits:[0,0,0,0],hl:-1},
  {t:"Pehla 1 (8 wali jagah)",d:"1011 ka pehla bit 1 hai, matlab 8 add hoga.",bits:[1,0,0,0],hl:0},
  {t:"Dusra bit 0 (4 wali jagah)",d:"0 matlab 4 add nahi hoga. Switch off hai.",bits:[1,0,0,0],hl:1},
  {t:"Teesra bit 1 (2 wali jagah)",d:"1 matlab 2 add hoga. Ab total 8+2=10.",bits:[1,0,1,0],hl:2},
  {t:"Chautha bit 1 (1 wali jagah)",d:"1 matlab 1 add. Total 8+0+2+1 = 11. Binary 1011 = decimal 11.",bits:[1,0,1,1],hl:3}]},
 {id:"adder",title:"Half adder: do bits ki addition",steps:[
  {t:"Do inputs A aur B",d:"Half adder do bits jodta hai. Do outputs: Sum aur Carry.",bits:[0,0,0,0],hl:-1},
  {t:"A=1, B=1",d:"Dono 1 hain. 1+1 binary mein 10 hota hai.",bits:[1,1,0,0],hl:1},
  {t:"Sum = XOR",d:"XOR tab 1 deta hai jab inputs alag hon. Dono 1 hain, isliye Sum=0.",bits:[1,1,0,0],hl:2},
  {t:"Carry = AND",d:"AND tab 1 deta hai jab dono 1 hon. Carry=1. Result: 10 (decimal 2).",bits:[1,1,0,1],hl:3}]},
 {id:"transistor",title:"Transistor: electricity se switch",steps:[
  {t:"Gate par voltage nahi",d:"Gate off hai, current Source se Drain tak nahi ja sakta. Ye 0 hai.",bits:[0,0,0,0],hl:0},
  {t:"Gate par voltage aaya",d:"Electric field channel banata hai, current behne lagta hai.",bits:[1,0,0,0],hl:1},
  {t:"Switch ON = 1",d:"Current beh raha hai matlab bit 1. Yahi MOSFET hai — metal oxide transistor.",bits:[1,1,1,0],hl:2},
  {t:"Lakhs of switches = CPU",d:"Aise karodon switches milkar adder, memory aur poora CPU banate hain.",bits:[1,1,1,1],hl:3}]},
];
function VisualLesson(){
 const[li,setLi]=useState(0);const[si,setSi]=useState(0);const ref=useRef(null);
 const lesson=LESSONS[li],step=lesson.steps[si];
 useEffect(()=>{const cv=ref.current;if(!cv)return;const ctx=cv.getContext("2d");
  ctx.clearRect(0,0,cv.width,cv.height);
  step.bits.forEach((b,i)=>{const x=90+i*130,y=150-(i%2)*26;
   // isometric block
   ctx.fillStyle=b?"#14532d":"#1e293b";ctx.beginPath();
   ctx.moveTo(x,y-46);ctx.lineTo(x+52,y-72);ctx.lineTo(x+104,y-46);ctx.lineTo(x+52,y-20);ctx.closePath();ctx.fill();
   ctx.fillStyle=b?"#166534":"#334155";ctx.fillRect(x,y-46,52,64);
   ctx.fillStyle=b?"#15803d":"#475569";ctx.beginPath();
   ctx.moveTo(x+52,y-20);ctx.lineTo(x+104,y-46);ctx.lineTo(x+104,y+18);ctx.lineTo(x+52,y+44);ctx.closePath();ctx.fill();
   if(i===step.hl){ctx.strokeStyle="#fbbf24";ctx.lineWidth=3;ctx.strokeRect(x-4,y-78,112,128);}
   ctx.fillStyle=b?"#6ee7a0":"#94a3b8";ctx.font="bold 34px sans-serif";ctx.textAlign="center";
   ctx.fillText(String(b),x+52,y+16);
   ctx.font="13px sans-serif";ctx.fillStyle="#cbd5e1";
   ctx.fillText(lesson.id==="binary"?String([8,4,2,1][i]):["A","B","Sum","Carry"][i]||"",x+52,y+66);});
 },[li,si]);
 return(<section id="lessons"><h2>Visual Lessons — step by step</h2>
  <div className="row">{LESSONS.map((l,i)=>(<button key={l.id} onClick={()=>{setLi(i);setSi(0);}}>{l.title}</button>))}</div>
  <canvas ref={ref} width={720} height={260} style={{width:"100%",background:"#0b1020",borderRadius:12}}/>
  <article className="card"><h3>Step {si+1}/{lesson.steps.length}: {step.t}</h3><p>{step.d}</p>
  <input type="range" min={0} max={lesson.steps.length-1} value={si} onChange={e=>setSi(+e.target.value)} style={{width:"100%"}}/>
  <div className="row"><button disabled={si===0} onClick={()=>setSi(si-1)}>← Prev</button>
  <button disabled={si===lesson.steps.length-1} onClick={()=>setSi(si+1)}>Next →</button></div></article></section>);
}
function Practice({entries}){
 const qs=entries.filter(e=>e.practiceQuestion);
 const[i,setI]=useState(0);const[ans,setAns]=useState("");const[show,setShow]=useState(false);const[score,setScore]=useState({});
 if(!qs.length)return null;const e=qs[i%qs.length];
 return(<section id="practice"><h2>Practice / Revision ({qs.length})</h2>
  <article className="card"><p className="muted">{e.title}</p><h3>{e.practiceQuestion}</h3>
  <input placeholder="Apna answer likho" value={ans} onChange={x=>setAns(x.target.value)} style={{width:"100%"}}/>
  <div className="row"><button onClick={()=>setShow(true)}>Answer check karo</button>
  <button onClick={()=>{setI(i+1);setAns("");setShow(false);}}>Next question →</button></div>
  {show&&<div className="q"><b>Recorded samajh:</b> {e.ownWords||e.howSolved||"—"}
   <div className="row"><span>Khud ko grade do:</span>
   {[0,1,2,3,4,5].map(g=>(<button key={g} onClick={()=>setScore({...score,[e.id]:g})}>{g}</button>))}
   {score[e.id]!==undefined&&<span className="muted">Grade {score[e.id]}/5 — {score[e.id]>=4?"pakka yaad hai":score[e.id]>=2?"thoda aur revise":"phir se lesson dekho"}</span>}
   </div></div>}</article></section>);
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
        <p className="eyebrow">Vishesh · Builder · Learning in public</p>
        <h1>Hi, main <em>Vishesh</em> hoon.</h1>
        <p className="tag">Main AI products banata hoon aur technology zero se seekh raha hoon — electricity aur 0/1 se lekar AI tak. Ye portfolio mera kaam, meri learning aur uska proof dikhata hai. Resume nahi, proof.</p>
        <div className="stats">
          <div className="stat"><b>{entries.length}</b><span>verified concepts</span></div>
          <div className="stat"><b>{PROJECTS.length}</b><span>live projects</span></div>
          <div className="stat"><b>{entries.filter(e=>e.questionAsked).length}</b><span>AI questions recorded</span></div>
          <div className="stat"><b>{Math.round(entries.reduce((a,e)=>a+(e.stats?.activeSeconds||0),0)/60)||"–"}</b><span>tracked active minutes</span></div>
        </div>
        <nav className="toc"><a href="#about">About</a><a href="#projects">Projects</a><a href="#record">Learning</a><a href="#lessons">Visual Lessons</a><a href="#practice">Practice</a><a href="#contact">Contact</a></nav>
        {user && !owner ? <><p className="muted">Tum owner nahi ho — public portfolio dikh raha hai, inbox nahi.</p><button onClick={() => signOut(auth)}>Sign out</button></> : user ? <button onClick={() => signOut(auth)}>Sign out ({user.email})</button>
              : <><button onClick={() => signInWithPopup(auth, googleProvider)}>Owner sign in</button><p className="muted">Sab log bina sign-in ke poora portfolio dekh sakte hain. Sign-in sirf owner ke liye hai — inbox aur capture sirf owner ko dikhta hai.</p></>}
      </header>
      {owner && <ImportBox user={user} />}
      {owner && <section><h2>Inbox — needs your eye ({pending.length})</h2>
        {pending.map((e) => <Entry key={e.id} e={e} owner />)}</section>}
      <section id="about"><h2>About</h2>
<article className="card"><p>Main <b>Credon AI</b> aur <b>Cluster</b> jaise AI products banata hoon. Saath mein technology ko bilkul zero se samajh raha hoon — switch aur 0/1 se transistor, CPU, programming languages aur AI tak, ek chain mein.</p>
<p className="muted">Mera tareeka simple hai: jo seekha, uska evidence rakho. AI ne kya kiya aur maine kya kiya, dono saaf likho. Isi liye ye site har concept ke saath mera question, meri reasoning aur verify karne ka link deti hai.</p>
<div className="row"><span className="badge">AI Products</span><span className="badge">Web Development</span><span className="badge">Computer Fundamentals</span><span className="badge">Learning in Public</span></div></article></section><section id="recorder"><h2>Recorder Extension v1.0</h2>
<p className="muted">Extension learning sites par auto-record karta hai — cursor trace, clicks, typing speed, screenshot. Draft inbox mein aata hai, public sirf owner approval se.</p>
<article className="card"><h3>Install (1 minute)</h3>
<p>1. <a href="https://github.com/clustr997-hash/vishesh-dev/archive/refs/heads/main.zip">Extension download karo</a><br/>
2. Zip extract karo<br/>
3. Chrome mein <b>chrome://extensions</b> kholo, Developer mode on karo<br/>
4. <b>Load unpacked</b> → extract kiya folder select karo<br/>
5. ChatGPT / freeCodeCamp par 30 second seekho — badge par count aayega</p></article></section><VisualLesson /><Practice entries={[...entries,...pending]} /><Universe entries={[...entries,...pending]} /><Projects /><section id="record"><h2>Verified learning record ({entries.length})</h2>
        {entries.length === 0 && <p className="muted">No approved entries yet. Capture learning with the extension — strong evidence auto-publishes.</p>}
        {entries.map((e) => <Entry key={e.id} e={e} owner={owner} />)}</section>
      <section id="contact"><h2>Contact</h2>
<article className="card"><p>Kaam ya learning par baat karni hai?</p>
<p><a href="https://github.com/clustr997-hash" target="_blank" rel="noreferrer">GitHub ↗</a> · <a href="https://credonai.web.app/" target="_blank" rel="noreferrer">Credon AI ↗</a> · <a href="https://cluster-app-3bf7e.firebaseapp.com/" target="_blank" rel="noreferrer">Cluster ↗</a></p></article></section><footer className="muted">AI wrote code; Vishesh designed the system, asked the questions, directed and tested. Every metric here comes from a record — missing data shows “not tracked”, never invented.</footer>
    </main>
  );
}
createRoot(document.getElementById("root")).render(<App />);
