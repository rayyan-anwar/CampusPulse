"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import CollegeSessionHeader from "@/components/college-session-header";

type ClassRow = { id: string; name: string; section: string | null; subject: string };
type ActiveSession = { id: string; class_id: string; started_at: string; deadline_at: string; closed_at: string | null };

export default function AttendancePage() {
  const db = getSupabase();
  const [role, setRole] = useState("");
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [classId, setClassId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [deadlineAt, setDeadlineAt] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [code, setCode] = useState("");
  const [access, setAccess] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadActiveSessions() {
    if (!db) return;
    const { data, error } = await db
      .from("attendance_sessions")
      .select("id,class_id,started_at,deadline_at,closed_at")
      .gt("deadline_at", new Date().toISOString())
      .is("closed_at", null)
      .order("started_at", { ascending: false });
    if (error) {
      setMessage(error.message);
      return;
    }
    setActiveSessions((data ?? []) as ActiveSession[]);
  }

  useEffect(() => {
    void (async () => {
      if (!db) return;
      const { data: { session } } = await db.auth.getSession();
      if (!session) return;
      const { data: profile, error: profileError } = await db
        .from("profiles")
        .select("role")
        .eq("id", session.user.id)
        .single();
      if (profileError) {
        setMessage(profileError.message);
        return;
      }
      const currentRole = profile?.role ?? "";
      setRole(currentRole);
      const { data: classRows, error: classError } = await db
        .from("classes")
        .select("id,name,section,subject")
        .order("name");
      if (classError) setMessage(classError.message);
      setClasses((classRows ?? []) as ClassRow[]);
      if (currentRole === "student") await loadActiveSessions();
    })();
  }, [db]);

  useEffect(() => {
    if (!deadlineAt) {
      setSecondsLeft(0);
      return;
    }
    const update = () => setSecondsLeft(Math.max(0, Math.ceil((Date.parse(deadlineAt) - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [deadlineAt]);

  async function start() {
    if (!db || !classId) return;
    setBusy(true);
    setMessage("");
    const { data, error } = await db.rpc("start_attendance_session", { p_class_id: classId });
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setSessionId(data.session_id);
    setDeadlineAt(data.deadline_at);
    setCode(data.access_code);
    setMessage("Attendance window started. Share the session ID and code with the selected class.");
  }

  async function checkIn(event: React.FormEvent) {
    event.preventDefault();
    if (!db || !sessionId) return;
    if (deadlineAt && Date.now() >= Date.parse(deadlineAt)) {
      setMessage("This 10-second attendance window has closed. Your attendance remains absent.");
      return;
    }
    setBusy(true);
    const { error } = await db.rpc("check_in_to_session", {
      p_session_id: sessionId,
      p_access_code: access
    });
    setBusy(false);
    setMessage(error?.message ?? "Attendance recorded.");
    if (!error) setAccess("");
  }

  return (
    <main className="dashboard">
      <CollegeSessionHeader />
      <div className="dash-wrap">
        <section className="panel">
          <p className="eyebrow">ATTENDANCE</p>
          <h1>Mark attendance</h1>
          {message && <p role="status" aria-live="polite">{message}</p>}

          {(role === "admin" || role === "teacher") && (
            <>
              <label className="form">
                Class
                <select value={classId} onChange={event => setClassId(event.target.value)}>
                  <option value="">Select class</option>
                  {classes.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name}{item.section ? " · " + item.section : ""} · {item.subject}
                    </option>
                  ))}
                </select>
              </label>
              <button className="primary" disabled={!classId || busy} onClick={() => void start()}>
                {busy ? "Starting…" : "Start 10-second attendance window"}
              </button>
              {code && (
                <div className="code-box">
                  <span>One-time attendance code</span>
                  <strong>{code}</strong>
                  <span>Session: {sessionId}</span>
                  <span>{secondsLeft > 0 ? secondsLeft + " seconds remaining" : "Attendance window closed"}</span>
                </div>
              )}
            </>
          )}

          {role === "student" && (
            <>
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">LIVE CHECK-IN</p>
                  <h2>Available attendance windows</h2>
                </div>
                <button className="secondary compact" type="button" onClick={() => void loadActiveSessions()}>
                  Refresh
                </button>
              </div>
              {activeSessions.length ? (
                <div className="register">
                  {activeSessions.map(item => {
                    const classInfo = classes.find(entry => entry.id === item.class_id);
                    return (
                      <div key={item.id}>
                        <span>
                          {classInfo ? classInfo.name + (classInfo.section ? " · " + classInfo.section : "") : "Assigned class"}
                          {" · Closes "}{new Date(item.deadline_at).toLocaleTimeString()}
                        </span>
                        <button className="secondary compact" type="button" onClick={() => {
                          setSessionId(item.id);
                          setDeadlineAt(item.deadline_at);
                          setMessage("Session selected. Enter the one-time code shared by your teacher.");
                        }}>
                          {sessionId === item.id ? "Selected" : "Use session"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="muted">No active attendance window. Refresh after your teacher starts attendance.</p>
              )}
              <form className="form" onSubmit={checkIn}>
                <label>Session ID<input required value={sessionId} onChange={event => setSessionId(event.target.value)} /></label>
                <label>One-time access code<input required value={access} onChange={event => setAccess(event.target.value)} autoComplete="one-time-code" /></label>
                {deadlineAt && (
                  <p className={secondsLeft > 0 ? "muted" : "error"} role="timer" aria-live="off">
                    {secondsLeft > 0 ? secondsLeft + " seconds left to check in" : "This attendance window has closed"}
                  </p>
                )}
                <button className="primary" disabled={busy || (!!deadlineAt && secondsLeft <= 0)}>
                  {busy ? "Submitting…" : "Mark present"}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
