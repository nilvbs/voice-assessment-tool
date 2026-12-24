import { useEffect, useMemo, useRef, useState } from "react";
import { api, apiUrl, candidateApi, fetchTts, liveSocketUrl, uploadAudio } from "./api";
import {
  createLevelMeter,
  formatClock,
  getMicStream,
  PcmPlayer,
  playBlob,
  Recorder,
  startPcmCapture,
} from "./audio";
import type { BusinessUnit, PublicConfig } from "./types";

const STEP_NAMES = [
  "Consent & setup",
  "Read aloud",
  "Listen & repeat",
  "Listening comprehension",
  "Elevator pitch",
  "Live discovery call",
  "Follow-up message",
];

type InviteInfo = {
  candidateName: string;
  email: string;
  bu: BusinessUnit;
  privacyEmail: string;
  session: { id: string; token: string; currentStep: number } | null;
};

export default function CandidateFlow({ token }: { token: string }) {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [sessionId, setSessionId] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [stepLeft, setStepLeft] = useState(30);
  const [done, setDone] = useState(false);
  const advancing = useRef(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [bu, setBu] = useState<BusinessUnit>("ACS");
  const [consent, setConsent] = useState(false);
  const [micReady, setMicReady] = useState(false);
  const [micMessage, setMicMessage] = useState("Start a 5-second microphone test.");
  const [level, setLevel] = useState(0);
  const [caption, setCaption] = useState("");
  const [recording, setRecording] = useState(false);
  const [repeatIndex, setRepeatIndex] = useState(0);
  const [listenPhase, setListenPhase] = useState<"voicemail" | "q1" | "q2" | "idle">("idle");
  const [prepLeft, setPrepLeft] = useState(15);
  const [pitchReady, setPitchReady] = useState(false);
  const [emailText, setEmailText] = useState("");
  const [roleplayLog, setRoleplayLog] = useState<string[]>([]);
  const [buyerLabel, setBuyerLabel] = useState("US buyer");
  const [callSeconds, setCallSeconds] = useState(270);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef(new Recorder());
  const audioEl = useRef<HTMLAudioElement | null>(null);
  const liveCleanup = useRef<(() => void) | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    Promise.all([
      api<PublicConfig>(apiUrl("/public-config")),
      api<InviteInfo>(apiUrl(`/invite/${token}`)),
    ])
      .then(([cfg, inv]) => {
        setConfig(cfg);
        setInvite(inv);
        setName(inv.candidateName);
        setEmail(inv.email);
        setBu(inv.bu);
        if (inv.session) {
          setSessionId(inv.session.id);
          setSessionToken(inv.session.token);
          setStep(Math.max(1, inv.session.currentStep));
          setStartedAt(Date.now());
        } else {
          setStartedAt(Date.now());
        }
      })
      .catch((err: Error) => setError(err.message));
  }, [token]);

  const overallLeft = useMemo(() => {
    if (!startedAt) return 600;
    return Math.max(0, 600 - Math.floor((now - startedAt) / 1000));
  }, [now, startedAt]);

  useEffect(() => {
    if (!config || done || step > 6) return;
    setStepLeft(config.stepDurationsSec[step] ?? 30);
  }, [step, config, done]);

  useEffect(() => {
    if (done || !startedAt) return;
    const id = window.setInterval(() => {
      setStepLeft((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [step, done, startedAt]);

  useEffect(() => {
    if (!sessionId) return;
    const send = (type: "tab_switch" | "window_blur" | "paste_attempt", detail?: string) => {
      candidateApi(apiUrl(`/sessions/${sessionId}/events`), sessionToken, {
        method: "POST",
        body: JSON.stringify({ type, at: new Date().toISOString(), detail }),
      }).catch(() => undefined);
    };
    const onVis = () => {
      if (document.hidden) send("tab_switch");
    };
    const onBlur = () => send("window_blur");
    const onPaste = () => send("paste_attempt");
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    window.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("paste", onPaste);
    };
  }, [sessionId, sessionToken]);

  async function ensureStream() {
    if (!streamRef.current) streamRef.current = await getMicStream();
    return streamRef.current;
  }

  async function saveRecording(task: string) {
    const blob = await recorderRef.current.stop();
    setRecording(false);
    if (blob && sessionId) {
      await uploadAudio(sessionId, sessionToken, task, blob, recorderRef.current.durationMs);
    }
  }

  async function startRecording() {
    if (recorderRef.current.recording) return;
    const stream = await ensureStream();
    recorderRef.current.start(stream);
    setRecording(true);
  }

  async function playTts(body: object) {
    const { blob, caption: text } = await fetchTts(sessionId, sessionToken, body);
    setCaption(text);
    if (!audioEl.current) audioEl.current = new Audio();
    await playBlob(blob, audioEl.current);
    await new Promise<void>((resolve) => {
      if (!audioEl.current) return resolve();
      audioEl.current.onended = () => resolve();
    });
  }

  async function finishAssessment(finalEmail = emailText) {
    if (!sessionId) return;
    liveCleanup.current?.();
    await candidateApi(apiUrl(`/sessions/${sessionId}/complete`), sessionToken, {
      method: "POST",
      body: JSON.stringify({ followUpEmail: finalEmail }),
    });
    setDone(true);
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }

  async function goNext() {
    if (advancing.current || done) return;
    advancing.current = true;
    try {
      if (step === 0) {
        if (!consent || !micReady) {
          setError("Consent and a successful microphone test are required to continue.");
          return;
        }
        const started = await api<{ sessionId: string; token: string }>(apiUrl(`/invite/${token}/start`), {
          method: "POST",
          body: JSON.stringify({
            consent: true,
            micTestPassed: true,
            candidateName: name,
            email,
            bu,
          }),
        });
        setSessionId(started.sessionId);
        setSessionToken(started.token);
        setStep(1);
        return;
      }
      if (step === 1 && recording) await saveRecording("read_aloud");
      if (step === 2 && recording) await saveRecording(`repeat_${repeatIndex + 1}`);
      if (step === 3 && recording) {
        await saveRecording(listenPhase === "q2" ? "listening_q2" : "listening_q1");
      }
      if (step === 4 && recording) await saveRecording("pitch");
      if (step === 5) {
        liveCleanup.current?.();
        if (recording) await saveRecording("roleplay");
      }
      if (step === 6) {
        await finishAssessment(emailText);
        return;
      }
      const next = step + 1;
      setStep(next);
      if (sessionId) {
        await candidateApi(apiUrl(`/sessions/${sessionId}/progress`), sessionToken, {
          method: "POST",
          body: JSON.stringify({ currentStep: next, followUpEmail: emailText }),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to continue");
    } finally {
      advancing.current = false;
    }
  }

  useEffect(() => {
    if (done || step === 0) return;
    if (stepLeft === 0 || overallLeft === 0) {
      if (overallLeft === 0) finishAssessment();
      else goNext();
    }
  }, [stepLeft, overallLeft]);

  useEffect(() => {
    if (step !== 1 || !sessionId) return;
    startRecording().catch((err: Error) => setError(err.message));
  }, [step, sessionId]);

  useEffect(() => {
    if (step !== 2 || !sessionId || !config) return;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < config.repeatSentences.length; i++) {
        if (cancelled) return;
        setRepeatIndex(i);
        setCaption(config.repeatSentences[i]);
        await playTts({ kind: "repeat", index: i });
        if (cancelled) return;
        await startRecording();
        await new Promise((resolve) => setTimeout(resolve, 8000));
        await saveRecording(`repeat_${i + 1}`);
      }
    })().catch((err: Error) => setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [step, sessionId]);

  useEffect(() => {
    if (step !== 3 || !sessionId || !config) return;
    let cancelled = false;
    (async () => {
      setListenPhase("voicemail");
      await playTts({ kind: "voicemail" });
      if (cancelled) return;
      setListenPhase("q1");
      await playTts({ kind: "question", index: 0 });
      await startRecording();
      await new Promise((resolve) => setTimeout(resolve, 8000));
      await saveRecording("listening_q1");
      if (cancelled) return;
      setListenPhase("q2");
      await playTts({ kind: "question", index: 1 });
      await startRecording();
    })().catch((err: Error) => setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [step, sessionId]);

  useEffect(() => {
    if (step !== 4) return;
    setPitchReady(false);
    setPrepLeft(15);
    const id = window.setInterval(() => {
      setPrepLeft((value) => {
        if (value <= 1) {
          window.clearInterval(id);
          setPitchReady(true);
          startRecording().catch((err: Error) => setError(err.message));
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [step]);

  useEffect(() => {
    if (step !== 5 || !sessionId) return;
    let stopped = false;
    setCallSeconds(270);
    (async () => {
      const stream = await ensureStream();
      recorderRef.current.start(stream);
      setRecording(true);
      const player = new PcmPlayer();
      const socket = new WebSocket(liveSocketUrl(sessionId, sessionToken));
      const stopCapture = startPcmCapture(stream, (data) => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "audio", data }));
        }
      });
      socket.onmessage = (event) => {
        const message = JSON.parse(String(event.data));
        if (message.type === "ready") {
          setBuyerLabel(`${message.persona.name}, ${message.persona.title}`);
        }
        if (message.type === "audio") player.playBase64(message.data, message.sampleRate || 24000);
        if (message.type === "interrupted") player.interrupt();
        if (message.type === "transcript") {
          setCaption(`${message.turn.speaker}: ${message.turn.text}`);
          setRoleplayLog((log) => [...log, `[${message.turn.timestamp}] ${message.turn.speaker}: ${message.turn.text}`]);
        }
        if (message.type === "error") setError(message.message);
        if (message.type === "force_end") socket.close();
      };
      liveCleanup.current = () => {
        if (stopped) return;
        stopped = true;
        stopCapture();
        player.close();
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "end" }));
          socket.close();
        }
      };
    })().catch((err: Error) => setError(err.message));

    const timer = window.setInterval(() => setCallSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => {
      window.clearInterval(timer);
      liveCleanup.current?.();
    };
  }, [step, sessionId]);

  async function runMicTest() {
    try {
      const stream = await ensureStream();
      setMicMessage("Speak normally for 5 seconds…");
      let quiet = 0;
      let clipped = 0;
      let samples = 0;
      const stop = createLevelMeter(stream, (rms, peak) => {
        setLevel(rms);
        samples += 1;
        if (rms < 0.02) quiet += 1;
        if (peak > 0.98) clipped += 1;
      });
      await new Promise((resolve) => setTimeout(resolve, 5000));
      stop();
      if (clipped / samples > 0.05) {
        setMicReady(false);
        setMicMessage("The microphone is clipping. Lower the input volume and try again.");
        return;
      }
      if (quiet / samples > 0.7) {
        setMicReady(false);
        setMicMessage("The microphone is too quiet. Move closer or raise input volume and try again.");
        return;
      }
      setMicReady(true);
      setMicMessage("Microphone check passed.");
    } catch {
      setMicReady(false);
      setMicMessage("Microphone access is required to continue.");
    }
  }

  if (error && !invite) {
    return (
      <div className="shell">
        <main className="card narrow">
          <div className="kicker">Invite</div>
          <h1>Invite unavailable</h1>
          <p>{error}</p>
        </main>
      </div>
    );
  }

  if (done) {
    return (
      <div className="shell">
        <main className="card narrow">
          <div className="kicker">Complete</div>
          <h1>Thank you</h1>
          <p>Your assessment has been submitted. The hiring team will review the report the next day. Scores are not shown to candidates.</p>
        </main>
      </div>
    );
  }

  if (!invite || !config) {
    return (
      <div className="shell">
        <main className="card narrow">Loading assessment…</main>
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <div className="brand">Virtual Building Studio</div>
          <h1>Voice & Sales Readiness</h1>
        </div>
        <div className="timers">
          <div className="timer-pill">
            <span>Step</span>
            <strong>
              {step + 1} / 7
            </strong>
          </div>
          <div className="timer-pill">
            <span>Step time</span>
            <strong>{formatClock(stepLeft)}</strong>
          </div>
          <div className="timer-pill">
            <span>Overall</span>
            <strong>{formatClock(overallLeft)}</strong>
          </div>
        </div>
      </header>
      <div className="progress" aria-hidden="true">
        <div style={{ width: `${Math.min(100, ((step + 1) / 7) * 100)}%` }} />
      </div>
      <div className="steps" aria-label="Assessment steps">
        {STEP_NAMES.map((name, index) => (
          <div
            key={name}
            className={`step-chip ${index === step ? "active" : ""} ${index < step ? "done" : ""}`}
          >
            {name}
          </div>
        ))}
      </div>
      {error ? <div className="banner">{error}</div> : null}
      <main className="card">
        {step === 0 && (
          <>
            <h2>Consent and setup</h2>
            <p>
              This assessment records your microphone audio, spoken answers, the live role-play, and a short written
              follow-up. Recordings are used only to evaluate spoken English and sales readiness for a VBS Senior Sales
              role. HR and the hiring manager can review the session. Audio is retained for 90 days and then deleted.
              You may request deletion at {invite.privacyEmail}.
            </p>
            <label className="check">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              I understand and consent to this recording and review.
            </label>
            <div className="grid">
              <label>
                Full name
                <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label>
                Email
                <input value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label>
                Role applied for
                <select value={bu} onChange={(e) => setBu(e.target.value as BusinessUnit)}>
                  <option value="ACS">ACS — Architecture & Structure</option>
                  <option value="MEPF">MEPF — MEP Engineering</option>
                  <option value="S2B">S2B — Scan-to-BIM</option>
                </select>
              </label>
            </div>
            <div className="meter-wrap">
              <div className="meter">
                <div style={{ width: `${Math.min(100, level * 180)}%` }} />
              </div>
              <p>{micMessage}</p>
              <button className="btn" onClick={runMicTest}>
                Run 5-second mic test
              </button>
            </div>
            <button className="btn primary" disabled={!consent || !micReady} onClick={goNext}>
              Start assessment
            </button>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Read aloud</h2>
            <p>Read the passage once, clearly and at a natural pace. Recording is already in progress.</p>
            <blockquote className="passage">{config.readAloudPassage}</blockquote>
            <p className={`status ${recording ? "live" : ""}`}>{recording ? "Recording…" : "Saving…"}</p>
          </>
        )}

        {step === 2 && (
          <>
            <h2>Listen and repeat</h2>
            <p>You will hear three sentences, one at a time. Each clip plays once. Repeat what you hear.</p>
            <p className="status">Sentence {repeatIndex + 1} of 3</p>
            <div className="caption" aria-live="polite">
              Caption: {caption || "Listen carefully."}
            </div>
            <p className={`status ${recording ? "live" : ""}`}>{recording ? "Your turn — please repeat." : "Playing prompt…"}</p>
          </>
        )}

        {step === 3 && (
          <>
            <h2>Listening comprehension</h2>
            <p>Listen to the voicemail, then answer each question out loud.</p>
            <div className="caption" aria-live="polite">
              Caption: {caption || "Waiting for audio…"}
            </div>
            <p className="status">
              {listenPhase === "voicemail" && "Playing voicemail…"}
              {listenPhase === "q1" && "Question 1"}
              {listenPhase === "q2" && "Question 2"}
            </p>
          </>
        )}

        {step === 4 && (
          <>
            <h2>Elevator pitch</h2>
            {!pitchReady ? (
              <p>Preparation time: {prepLeft}s. Pitch VBS’s {bu} services to a US firm in 60 seconds.</p>
            ) : (
              <>
                <p>Pitch VBS’s {bu} services to a US firm in 60 seconds.</p>
                <p className={`status ${recording ? "live" : ""}`}>{recording ? "Recording…" : "Starting recorder…"}</p>
              </>
            )}
          </>
        )}

        {step === 5 && (
          <>
            <h2>Live discovery call</h2>
            <p>
              You are speaking with {buyerLabel}. Lead a short discovery conversation. The call lasts 4:30. At 4:00 the
              buyer will need to leave for another meeting.
            </p>
            <p className="status">Call timer {formatClock(callSeconds)}</p>
            <div className="caption" aria-live="polite">
              {caption || "Connecting to the buyer…"}
            </div>
            <div className="transcript">
              {roleplayLog.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
          </>
        )}

        {step === 6 && (
          <>
            <h2>Follow-up message</h2>
            <p>Write a 3-4 sentence email to the buyer recapping the call and confirming the next step.</p>
            <textarea
              value={emailText}
              onChange={(e) => setEmailText(e.target.value)}
              onPaste={(e) => e.preventDefault()}
              rows={8}
            />
            <p className="muted">{emailText.trim() ? emailText.trim().split(/\s+/).length : 0} words</p>
            <button className="btn primary" onClick={() => finishAssessment(emailText)}>
              Submit assessment
            </button>
          </>
        )}
      </main>
      <p className="muted center">This assessment cannot be paused or rewound. Stay on this tab until you finish.</p>
    </div>
  );
}
