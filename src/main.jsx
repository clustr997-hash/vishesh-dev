import React from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const PROJECTS = [
  { name: "Credon AI", status: "Completed · Live", url: "https://credonai.web.app/",
    desc: "A research, exam-prep, document and agent workspace with multiple AI model fallbacks and an answer-refinement system." },
  { name: "Cluster", status: "Completed · Live", url: "https://cluster-app-3bf7e.firebaseapp.com/",
    desc: "A shared house-ledger for flatmates: treasurer-based balances, opening balances, receiver-confirmed UPI settlement, monthly statements and an exit/deposit register." },
  { name: "VISHESH.DEV", status: "In Progress", url: null,
    desc: "This portfolio. It will grow into a verified learning record — what I learned, how I reasoned, and the evidence behind every claim. Updates will be added here as I learn and build." },
  { name: "Upcoming", status: "Planned", url: null,
    desc: "Deeper computer fundamentals, programming practice, and new AI product experiments — added here when they are real and working, not before." },
];

function App() {
  return (
    <main>
      <header>
        <p className="eyebrow">Portfolio</p>
        <h1>Vishesh <em>(Swapnil)</em></h1>
        <p className="tag">Computer Engineering student (BTech CSE). I build AI products and I am learning technology from zero — from electricity and 0/1 to computers, programming languages and AI.</p>
        <nav className="toc">
          <a href="#about">About</a><a href="#projects">Projects</a>
          <a href="#learning">Learning</a><a href="#views">My Views</a>
          <a href="#contact">Contact</a>
        </nav>
      </header>

      <section id="about"><h2>About Me</h2>
        <article className="card">
          <p>My name is Vishesh, also known as Swapnil. I am a BTech Computer Science and Engineering student.</p>
          <p>I build real products with AI — directing, testing and deciding — and I am learning how technology actually works, layer by layer: electricity, switches, bits, transistors, CPU, memory, programming languages, the internet, apps, data and AI.</p>
          <div className="row">
            <span className="badge">BTech CSE</span><span className="badge">AI Products</span>
            <span className="badge">Web Development</span><span className="badge">Learning in Public</span>
          </div>
        </article>
      </section>

      <section id="projects"><h2>Projects</h2>
        {PROJECTS.map((pr) => (
          <article className="card" key={pr.name}>
            <div className="row"><h3>{pr.name}</h3><span className="badge">{pr.status}</span></div>
            <p>{pr.desc}</p>
            {pr.url && <p><a href={pr.url} target="_blank" rel="noreferrer">Open live site ↗</a></p>}
          </article>
        ))}
      </section>

      <section id="learning"><h2>Currently Learning</h2>
        <article className="card">
          <p><b>Technology from zero to AI.</b> Started with electricity and switches (on = 1, off = 0; four switches make 16 states), then bits, bytes and binary. Next: transistors, logic gates, adders, CPU and memory, then programming languages and how AI works.</p>
          <p className="muted">Alongside: web development with freeCodeCamp — HTML and CSS, including lists, links, backgrounds and borders.</p>
        </article>
      </section>

      <section id="views"><h2>My Views</h2>
        <article className="card">
          <p><b>Proof over claims.</b> A resume says what someone claims. I would rather show what I actually learned, built and can explain.</p>
          <p><b>Honest about AI.</b> AI writes much of the code in my projects. I design the system, ask the questions, make the decisions and test the result — and I say so openly.</p>
          <p><b>Understand from zero.</b> Using tools is not the same as understanding them. I am learning the layers underneath, from electricity to AI, so my building rests on real understanding.</p>
        </article>
      </section>

      <section id="contact"><h2>Contact</h2>
        <article className="card">
          <p>Email: <a href="mailto:shindeswspnil3@gmail.com">shindeswspnil3@gmail.com</a></p>
          <p>
            <a href="https://github.com/clustr997-hash" target="_blank" rel="noreferrer">GitHub ↗</a>
            {" · "}<a href="https://credonai.web.app/" target="_blank" rel="noreferrer">Credon AI ↗</a>
            {" · "}<a href="https://cluster-app-3bf7e.firebaseapp.com/" target="_blank" rel="noreferrer">Cluster ↗</a>
          </p>
        </article>
      </section>

      <footer className="muted">Vishesh (Swapnil) · BTech CSE · Building, learning, evolving.</footer>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
