import { FormEvent, useEffect, useMemo, useState } from "react";
import { navigate } from "./App";
import { api, apiUrl, clearAdminToken, getAdminToken, setAdminToken } from "./api";
import ReportPage from "./ReportPage";
import type { BusinessUnit, CandidateRow, ScoringStatus } from "./types";

export default function AdminApp({ path }: { path: string }) {
  const [authed, setAuthed] = useState(Boolean(getAdminToken()));
  if (!authed) return <Login onSuccess={() => setAuthed(true)} />;
  if (path.startsWith("/admin/candidates/")) {
    return <ReportPage sessionId={path.split("/")[3] || ""} />;
  }
  if (path.startsWith("/admin/calibration")) return <Calibration />;
  return <Dashboard onLogout={() => setAuthed(false)} />;
}

function Login({ onSuccess }: { onSuccess: () => void }) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const result = await api<{ token: string }>(apiUrl("/admin/login"), {
        method: "POST",
        body: JSON.stringify({ passcode }),
      });
      setAdminToken(result.token);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    }
  }
  return (
    <div className="auth-shell">
      <form className="card auth-card" onSubmit={submit}>
        <div className="kicker">Virtual Building Studio</div>
        <h1>Reviewer access</h1>
        <p className="muted">Enter the hiring passcode to create invites and review scored sessions.</p>
        <label>
          Admin passcode
          <input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} />
        </label>
        {error ? <p className="banner">{error}</p> : null}
        <button className="btn primary">Sign in</button>
      </form>
    </div>
  );
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [rows, setRows] = useState<CandidateRow[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [bu, setBu] = useState<BusinessUnit>("ACS");
  const [inviteUrl, setInviteUrl] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All");
  const [buFilter, setBuFilter] = useState("All");
  const [sort, setSort] = useState("date");
  const [error, setError] = useState("");
  const [scoring, setScoring] = useState<ScoringStatus | null>(null);

  async function load() {
    const data = await api<{ candidates: CandidateRow[] }>(apiUrl("/admin/candidates"));
    setRows(data.candidates);
    const status = await api<ScoringStatus>(apiUrl("/admin/scoring"));
    setScoring(status);
  }

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, []);

  async function createInvite(event: FormEvent) {
    event.preventDefault();
    try {
      const result = await api<{ url: string }>(apiUrl("/admin/invites"), {
        method: "POST",
        body: JSON.stringify({ candidateName: name, email, bu }),
      });
      setInviteUrl(result.url);
      setName("");
      setEmail("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create invite");
    }
  }

  const visible = useMemo(() => {
    return rows
      .filter((row) => (status === "All" ? true : row.status === status))
      .filter((row) => (buFilter === "All" ? true : row.bu === buFilter))
      .filter((row) => `${row.name} ${row.email}`.toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => {
        if (sort === "score") return (b.totalScore || 0) - (a.totalScore || 0);
        if (sort === "name") return a.name.localeCompare(b.name);
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      });
  }, [rows, query, status, buFilter, sort]);

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <div className="brand">Virtual Building Studio</div>
          <h1>Hiring dashboard</h1>
          <p className="muted">Create invites, track submissions, and open next-day reports.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => navigate("/admin/calibration")}>
            Calibration
          </button>
          <button
            className="btn"
            onClick={() => {
              clearAdminToken();
              onLogout();
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      {error ? <div className="banner">{error}</div> : null}
      <section className="card">
        <h2>Next-day scoring</h2>
        <p>
          Today’s submissions stay queued. Scores, lag notes, and full transcripts appear the next day at{" "}
          {scoring ? `${String(scoring.hour).padStart(2, "0")}:00 ${scoring.timezone}` : "08:00 Asia/Kolkata"}.
        </p>
        <p className="muted">
          Pending {scoring?.pending ?? 0} · Due now {scoring?.due ?? 0} · Next run {scoring?.nextRun || "—"}
        </p>
        <button
          className="btn"
          onClick={() =>
            api(apiUrl("/admin/scoring/run-due"), { method: "POST" })
              .then(() => load())
              .catch((err: Error) => setError(err.message))
          }
        >
          Score due sessions
        </button>
      </section>
      <section className="card">
        <h2>Create invite</h2>
        <form className="grid" onSubmit={createInvite}>
          <label>
            Candidate name
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>
            Business unit
            <select value={bu} onChange={(e) => setBu(e.target.value as BusinessUnit)}>
              <option value="ACS">ACS</option>
              <option value="MEPF">MEPF</option>
              <option value="S2B">S2B</option>
            </select>
          </label>
          <button className="btn primary">Generate 72-hour link</button>
        </form>
        {inviteUrl ? (
          <p className="invite-url">
            Single-use link: <a href={inviteUrl}>{inviteUrl}</a>
          </p>
        ) : null}
      </section>
      <section className="card">
        <div className="row wrap">
          <input placeholder="Search name or email" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {["All", "Invited", "In progress", "Submitted", "Scored", "Reviewed"].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select value={buFilter} onChange={(e) => setBuFilter(e.target.value)}>
            {["All", "ACS", "MEPF", "S2B"].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="date">Sort by date</option>
            <option value="score">Sort by score</option>
            <option value="name">Sort by name</option>
          </select>
        </div>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>BU</th>
              <th>Date</th>
              <th>Score</th>
              <th>Recommendation</th>
              <th>Flags</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr
                key={row.inviteId}
                onClick={() => row.sessionId && navigate(`/admin/candidates/${row.sessionId}`)}
              >
                <td>
                  {row.name}
                  <div className="muted">{row.email}</div>
                </td>
                <td>{row.bu}</td>
                <td>{new Date(row.date).toLocaleString()}</td>
                <td>{row.totalScore ?? "—"}</td>
                <td>{row.recommendation ? <span className="chip">{row.recommendation}</span> : "—"}</td>
                <td>{row.flags || "—"}</td>
                <td>{row.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Calibration() {
  const [data, setData] = useState<Array<{
    bu: string;
    count: number;
    passRate: number;
    averageTotal: number;
    averages: Record<string, number>;
  }> | null>(null);
  useEffect(() => {
    api<{ byBu: NonNullable<typeof data> }>(apiUrl("/admin/calibration")).then((result) => setData(result.byBu));
  }, []);
  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <div className="brand">Virtual Building Studio</div>
          <h1>Calibration</h1>
        </div>
        <button className="btn" onClick={() => navigate("/admin")}>
          Back to dashboard
        </button>
      </header>
      <section className="card">
        <p>Average parameter scores and pass rates by business unit, used to spot drift or bias.</p>
        {!data ? (
          <p>Loading…</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>BU</th>
                <th>Scored</th>
                <th>Pass rate</th>
                <th>Average total</th>
                <th>Parameter averages</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.bu}>
                  <td>{row.bu}</td>
                  <td>{row.count}</td>
                  <td>{row.passRate}%</td>
                  <td>{row.averageTotal}</td>
                  <td>
                    {Object.entries(row.averages)
                      .map(([key, value]) => `${key}: ${value}`)
                      .join(" · ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
