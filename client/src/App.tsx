import { useEffect, useState } from "react";
import AdminApp from "./AdminApp";
import CandidateFlow from "./CandidateFlow";

function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return path;
}

export function navigate(to: string) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function App() {
  const path = usePath();
  if (path.startsWith("/invite/")) {
    return <CandidateFlow token={path.split("/")[2] || ""} />;
  }
  if (path.startsWith("/admin")) {
    return <AdminApp path={path} />;
  }
  return (
    <div className="shell">
      <nav className="nav">
        <div>
          <div className="brand">Virtual Building Studio</div>
          <strong>Readiness OS</strong>
        </div>
        <button className="btn" onClick={() => navigate("/admin")}>
          Reviewer sign in
        </button>
      </nav>
      <section className="hero">
        <div className="hero-copy">
          <div className="kicker">Senior Sales screening</div>
          <h1>Voice and sales readiness, measured the way US buyers hear it.</h1>
          <p>
            A 10-minute assessment for ACS, MEPF and Scan-to-BIM candidates. Spoken English,
            listening, discovery, objection handling and written follow-up in one controlled flow.
          </p>
          <div className="row">
            <button className="btn primary" onClick={() => navigate("/admin")}>
              Open hiring dashboard
            </button>
          </div>
        </div>
        <aside className="hero-panel">
          <div className="stat">
            <strong>10:00</strong>
            <span>Fixed assessment window</span>
          </div>
          <div className="stat">
            <strong>13</strong>
            <span>Weighted language and sales parameters</span>
          </div>
          <div className="stat">
            <strong>Live</strong>
            <span>US buyer role-play with objection handling</span>
          </div>
        </aside>
      </section>
      <section className="feature-grid">
        <article className="feature">
          <h3>Candidate flow</h3>
          <p>Invite-only access, consent, mic check, timed tasks, and a thank-you screen with no scores shown.</p>
        </article>
        <article className="feature">
          <h3>Buyer simulation</h3>
          <p>Personas for architecture, MEP and Scan-to-BIM, with objections that must be earned and handled.</p>
        </article>
        <article className="feature">
          <h3>Reviewer studio</h3>
          <p>Invites, calibration, evidence-linked reports, human overrides and a one-page PDF export.</p>
        </article>
      </section>
    </div>
  );
}
