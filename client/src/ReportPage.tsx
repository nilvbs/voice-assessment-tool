import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { navigate } from "./App";
import { api, apiUrl, getAdminToken } from "./api";
import { BarChart, RadarChart, ScoreGauge } from "./Charts";
import type { ParameterScore, SessionDetail } from "./types";

const LABELS: Record<string, string> = {
  intelligibility_mti: "Intelligibility",
  fluency_pace: "Fluency",
  grammar: "Grammar",
  vocabulary_aec: "Vocabulary",
  listening: "Listening",
  discovery: "Discovery",
  objection_handling: "Objections",
  value_articulation: "Value",
  executive_presence: "Presence",
  active_listening: "Active listen",
  closing: "Closing",
  written_english: "Writing",
  us_business_culture: "US culture",
};

const LANGUAGE = ["intelligibility_mti", "fluency_pace", "grammar", "vocabulary_aec", "listening", "written_english"];
const SALES = ["discovery", "objection_handling", "value_articulation", "closing"];
const PROFESSIONAL = ["executive_presence", "active_listening", "us_business_culture"];

function layerScore(parameters: ParameterScore[], ids: string[]) {
  const subset = parameters.filter((p) => ids.includes(p.id));
  const weight = subset.reduce((sum, p) => sum + p.weight, 0);
  const points = subset.reduce((sum, p) => sum + ((p.humanRating ?? p.rating) / 5) * p.weight, 0);
  return weight ? (points / weight) * 100 : 0;
}

function parseStamp(stamp?: string) {
  if (!stamp) return 0;
  const parts = stamp.split(":").map(Number);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return Number(stamp) || 0;
}

function audioHref(sessionId: string, assetId: string, download = false) {
  return `${apiUrl(`/admin/audio/${sessionId}/${assetId}`)}?token=${getAdminToken()}${download ? "&download=1" : ""}`;
}

export default function ReportPage({ sessionId }: { sessionId: string }) {
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [error, setError] = useState("");
  const [reviewerName, setReviewerName] = useState("");
  const [decision, setDecision] = useState("Hold");
  const [notes, setNotes] = useState("");
  const [overrides, setOverrides] = useState<Record<string, { rating: string; comment: string }>>({});
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioTask, setAudioTask] = useState("roleplay");

  async function load() {
    const data = await api<SessionDetail>(apiUrl(`/admin/candidates/${sessionId}`));
    setDetail(data);
  }

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [sessionId]);

  const report = detail?.report;
  const audioForTask = useMemo(() => {
    if (!detail) return undefined;
    return (
      detail.audio.find((item) => item.task === audioTask) ||
      detail.audio.find((item) => item.task.startsWith(audioTask)) ||
      detail.audio[0]
    );
  }, [detail, audioTask]);

  function jumpTo(task: string, timestamp?: string) {
    setAudioTask(task);
    const asset =
      detail?.audio.find((item) => item.task === task) ||
      detail?.audio.find((item) => item.task.startsWith(task));
    if (!asset || !audioRef.current) return;
    audioRef.current.src = audioHref(sessionId, asset.id);
    audioRef.current.currentTime = parseStamp(timestamp);
    audioRef.current.play().catch(() => undefined);
  }

  async function submitReview(event: FormEvent) {
    event.preventDefault();
    const payload = Object.entries(overrides)
      .filter(([, value]) => value.rating)
      .map(([id, value]) => ({ id, rating: Number(value.rating), comment: value.comment }));
    try {
      const data = await api<SessionDetail>(apiUrl(`/admin/candidates/${sessionId}/review`), {
        method: "POST",
        body: JSON.stringify({ reviewerName, decision, notes, overrides: payload }),
      });
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed");
    }
  }

  if (error) {
    return (
      <div className="shell">
        <main className="card">{error}</main>
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="shell">
        <main className="card">Loading report…</main>
      </div>
    );
  }

  const lags = (report?.parameters || []).filter((parameter) => (parameter.humanRating ?? parameter.rating) <= 2);
  const prompts = detail.prompts;

  return (
    <div className="shell report">
      <header className="topbar no-print">
        <div>
          <div className="brand">Virtual Building Studio</div>
          <h1>
            {detail.candidateName} · {detail.bu}
          </h1>
          <p className="muted">{detail.email}</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => navigate("/admin")}>
            Dashboard
          </button>
          <button className="btn primary" onClick={() => window.print()}>
            Export PDF
          </button>
        </div>
      </header>

      {!report ? (
        <section className="card">
          <p>Status: {detail.status}</p>
          {detail.scoringError ? (
            <p className="banner">{detail.scoringError}</p>
          ) : (
            <p>This assessment is submitted. Scores, lag notes, and spoken transcripts will be ready the next day.</p>
          )}
          {detail.scoringError ? (
            <button
              className="btn"
              onClick={() =>
                api(apiUrl(`/admin/candidates/${sessionId}/rescore`), { method: "POST" }).then(load)
              }
            >
              Retry scoring
            </button>
          ) : null}
        </section>
      ) : (
        <>
          <section className="card header-grid">
            <ScoreGauge value={report.weightedTotal} />
            <div>
              <h2>{report.recommendation}</h2>
              <p>CEFR estimate: {report.model.cefr_estimate}</p>
              <p>
                Gates: Intelligibility {report.gates.intelligibility ? "Pass" : "Fail"} · Objection handling{" "}
                {report.gates.objection_handling ? "Pass" : "Fail"}
              </p>
              <p>Confidence: {report.confidence}</p>
              {detail.metrics ? (
                <p>
                  Overall pace {detail.metrics.overallWpm} wpm · Filler words {detail.metrics.totalFillerWords}
                </p>
              ) : null}
            </div>
          </section>

          <section className="card charts">
            <RadarChart
              labels={report.parameters.map((p) => LABELS[p.id] || p.id)}
              values={report.parameters.map((p) => p.humanRating ?? p.rating)}
            />
            <BarChart
              items={[
                { label: "Language", value: layerScore(report.parameters, LANGUAGE) },
                { label: "Sales", value: layerScore(report.parameters, SALES) },
                { label: "Professional", value: layerScore(report.parameters, PROFESSIONAL) },
              ]}
            />
          </section>

          <section className="card">
            <h2>Where this candidate lags</h2>
            {lags.length ? (
              <div className="lag-grid">
                {lags.map((parameter) => (
                  <article key={parameter.id} className="lag-card">
                    <h3>
                      {LABELS[parameter.id] || parameter.id} · {parameter.humanRating ?? parameter.rating} / 5
                    </h3>
                    <p>{parameter.justification}</p>
                    {parameter.evidence.map((item, index) => (
                      <button
                        key={`${parameter.id}-lag-${index}`}
                        className="quote"
                        onClick={() => jumpTo(item.task, item.timestamp)}
                      >
                        [{item.task}
                        {item.timestamp ? ` ${item.timestamp}` : ""}] “{item.quote}”
                      </button>
                    ))}
                  </article>
                ))}
              </div>
            ) : (
              <p>No parameter scored 2 or below. Review the risks and coaching plan for finer gaps.</p>
            )}
            <h3>Main issues</h3>
            <ul>
              {report.model.risks.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        </>
      )}

      <section className="card">
        <h2>Questions and answers</h2>
        <p className="muted">
          {report
            ? "Each task shows the prompt and the candidate’s answer."
            : "Recordings can be played or downloaded now. Spoken answers appear after next-day scoring."}
        </p>
        <audio ref={audioRef} controls className="no-print" />

        <article className="qa-block">
          <h3>Read aloud</h3>
          <p>
            <strong>Question / prompt:</strong> {prompts?.readAloud || "Read the assigned passage aloud."}
          </p>
          <p>
            <strong>Answer:</strong> {detail.transcripts.read_aloud || "Transcript available after scoring."}
          </p>
        </article>

        {(prompts?.repeats || detail.transcripts.repeat || []).map((item, index) => {
          const reference = typeof item === "string" ? item : item.reference;
          const spoken = typeof item === "string" ? detail.transcripts.repeat?.[index]?.spoken : item.spoken;
          return (
            <article key={`repeat-${index}`} className="qa-block">
              <h3>Repeat {index + 1}</h3>
              <p>
                <strong>Question / prompt:</strong> {reference}
              </p>
              <p>
                <strong>Answer:</strong> {spoken || "Transcript available after scoring."}
              </p>
            </article>
          );
        })}

        <article className="qa-block">
          <h3>Listening</h3>
          <p>
            <strong>Voicemail:</strong> {prompts?.voicemail}
          </p>
          <p>
            <strong>Question 1:</strong> {prompts?.listeningQuestions?.[0]}
          </p>
          <p>
            <strong>Answer 1:</strong> {detail.transcripts.listening?.q1 || "Transcript available after scoring."}
          </p>
          <p>
            <strong>Question 2:</strong> {prompts?.listeningQuestions?.[1]}
          </p>
          <p>
            <strong>Answer 2:</strong> {detail.transcripts.listening?.q2 || "Transcript available after scoring."}
          </p>
        </article>

        <article className="qa-block">
          <h3>Elevator pitch</h3>
          <p>
            <strong>Question / prompt:</strong> {prompts?.pitch}
          </p>
          <p>
            <strong>Answer:</strong> {detail.transcripts.pitch || "Transcript available after scoring."}
          </p>
        </article>

        <article className="qa-block">
          <h3>Live discovery call</h3>
          <p>
            <strong>Question / prompt:</strong> {prompts?.roleplay}
          </p>
          <div className="transcript">
            {(detail.transcripts.roleplay || []).length ? (
              (detail.transcripts.roleplay || []).map((turn, index) => (
                <button
                  key={`${turn.timestamp}-${index}`}
                  className="quote"
                  onClick={() => jumpTo("roleplay", turn.timestamp)}
                >
                  [{turn.timestamp}] {turn.speaker}: {turn.text}
                </button>
              ))
            ) : (
              <p>Role-play transcript unavailable.</p>
            )}
          </div>
        </article>

        <article className="qa-block">
          <h3>Follow-up email</h3>
          <p>
            <strong>Question / prompt:</strong> {prompts?.email}
          </p>
          <blockquote>{detail.followUpEmail || "No email submitted."}</blockquote>
        </article>
      </section>

      <section className="card">
        <div className="row wrap">
          <h2>Recordings</h2>
          {detail.audio.length ? (
            <a className="btn no-print" href={`${apiUrl(`/admin/candidates/${sessionId}/recordings.zip`)}?token=${getAdminToken()}`}>
              Download all recordings
            </a>
          ) : null}
        </div>
        {detail.audioDeletedAt ? <p>Recordings were deleted after the 90-day retention period.</p> : null}
        {detail.audio.length ? (
          detail.audio.map((asset) => (
            <div key={asset.id} className="recording-row">
              <strong>{asset.task}</strong>
              <audio className="no-print" controls src={audioHref(sessionId, asset.id)} />
              <div className="recording-actions no-print">
                <button className="btn" onClick={() => jumpTo(asset.task)}>
                  Play in report
                </button>
                <a className="btn" href={audioHref(sessionId, asset.id, true)}>
                  Download
                </a>
              </div>
            </div>
          ))
        ) : (
          <p>No recordings stored for this session.</p>
        )}
        {audioForTask ? <p className="muted">Selected clip: {audioForTask.task}</p> : null}
      </section>

      {report ? (
        <>
          <section className="card">
            <h2>Parameter evidence</h2>
            <div className="param-grid">
              {report.parameters.map((parameter) => (
                <article key={parameter.id} className="param-card">
                  <h3>{LABELS[parameter.id] || parameter.id}</h3>
                  <p>
                    AI rating {parameter.rating} / 5 · weight {parameter.weight} · points {parameter.points}
                  </p>
                  {parameter.humanRating ? (
                    <p>
                      Human rating {parameter.humanRating} / 5 — {parameter.humanComment}
                    </p>
                  ) : null}
                  <p>{parameter.justification}</p>
                  {parameter.evidence.map((item, index) => (
                    <button
                      key={`${parameter.id}-${index}`}
                      className="quote"
                      onClick={() => jumpTo(item.task, item.timestamp)}
                    >
                      [{item.task}
                      {item.timestamp ? ` ${item.timestamp}` : ""}] “{item.quote}”
                    </button>
                  ))}
                </article>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>MTI breakdown</h2>
            <p>General American similarity (unweighted): {report.model.accent_profile.general_american_similarity} / 5</p>
            <ul>
              {report.model.accent_profile.markers.map((marker) => (
                <li key={marker.marker}>
                  <strong>{marker.marker}</strong> · {marker.severity} · examples: {marker.examples.join(", ") || "none"} ·{" "}
                  {marker.affects_intelligibility ? "affected intelligibility" : "did not affect intelligibility"}
                </li>
              ))}
            </ul>
            <h3>30-day coaching plan</h3>
            <ol>
              {report.model.accent_profile.coaching_plan.map((drill) => (
                <li key={drill}>{drill}</li>
              ))}
            </ol>
          </section>

          <section className="card three">
            <div>
              <h3>Strengths</h3>
              <ul>
                {report.model.strengths.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Risks</h3>
              <ul>
                {report.model.risks.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Panel questions</h3>
              <ul>
                {report.model.panel_questions.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </section>

          <section className="card">
            <h3>Integrity flags</h3>
            <ul>
              {(detail.integrityFlags.length ? detail.integrityFlags : ["None recorded"]).map((flag) => (
                <li key={flag}>{flag}</li>
              ))}
            </ul>
          </section>

          <section className="card no-print">
            <h2>Reviewer decision</h2>
            {report.reviewer ? (
              <p>
                {report.reviewer.reviewerName} · {report.reviewer.decision} ·{" "}
                {new Date(report.reviewer.date).toLocaleString()}
              </p>
            ) : null}
            <form onSubmit={submitReview}>
              {report.parameters.map((parameter) => (
                <div key={parameter.id} className="override-row">
                  <span>{LABELS[parameter.id]}</span>
                  <select
                    value={overrides[parameter.id]?.rating || ""}
                    onChange={(e) =>
                      setOverrides((current) => ({
                        ...current,
                        [parameter.id]: { rating: e.target.value, comment: current[parameter.id]?.comment || "" },
                      }))
                    }
                  >
                    <option value="">Keep AI {parameter.rating}</option>
                    {[1, 2, 3, 4, 5].map((rating) => (
                      <option key={rating} value={rating}>
                        Override {rating}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Mandatory comment if overridden"
                    value={overrides[parameter.id]?.comment || ""}
                    onChange={(e) =>
                      setOverrides((current) => ({
                        ...current,
                        [parameter.id]: { rating: current[parameter.id]?.rating || "", comment: e.target.value },
                      }))
                    }
                  />
                </div>
              ))}
              <label>
                Reviewer name
                <input value={reviewerName} onChange={(e) => setReviewerName(e.target.value)} required />
              </label>
              <label>
                Final decision
                <select value={decision} onChange={(e) => setDecision(e.target.value)}>
                  <option>Proceed</option>
                  <option>Hold</option>
                  <option>Reject</option>
                </select>
              </label>
              <label>
                Notes
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
              <button className="btn primary">Save review</button>
            </form>
          </section>
        </>
      ) : null}
    </div>
  );
}
