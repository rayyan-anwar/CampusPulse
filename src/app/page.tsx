"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, BookOpen, CalendarDays, CheckCircle2, Clock3, Fingerprint, GraduationCap, KeyRound, ShieldCheck, Users } from "lucide-react";
import { useDevicePasskey } from "@/lib/passkeys";
import CollegeSessionHeader from "@/components/college-session-header";
import type { User } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";

const indiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

type Role = "admin" | "teacher" | "student";
type Profile = { full_name: string; role: Role; college_id: string };
type Person = { id: string; full_name: string; role: Role; roll_number: string | null };
type CampusClass = { id: string; name: string; section: string | null; subject: string; teacher_id: string };
type Notice = { kind: "success" | "error"; text: string } | null;
type HistoryRow = { record_id: string; session_id: string; session_date: string; class_id: string; class_name: string; section: string | null; student_id: string; student_name: string; roll_number: string | null; status: string; checked_in_at: string | null };
type ReportRow = { class_id: string; class_name: string; section: string | null; student_id: string; student_name: string; roll_number: string | null; total_sessions: number; present_count: number; attendance_percent: number };
type CollegeSettings = { college_name: string; academic_year: string; logo_url: string | null };
type RegisterRow = { attendance_date: string; class_id: string; class_name: string; section: string | null; student_id: string; student_name: string; roll_number: string | null; status: string; holiday_reason: string | null };

export default function Home() {
  const supabase = useMemo(() => getSupabase(), []);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState("");
  const [loginRole, setLoginRole] = useState<"student" | "teacher" | "admin">("student");
  const [stormActive, setStormActive] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [classId, setClassId] = useState("");
  const [sessionCode, setSessionCode] = useState("");
  const [sessionDeadline, setSessionDeadline] = useState("");
  const [attendanceRows, setAttendanceRows] = useState<HistoryRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [report, setReport] = useState<ReportRow[]>([]);
  const [reportMonth, setReportMonth] = useState(indiaToday().slice(0, 7));
  const [collegeSettings, setCollegeSettings] = useState<CollegeSettings | null>(null);
  const [collegeNameDraft, setCollegeNameDraft] = useState("");
  const [academicYearDraft, setAcademicYearDraft] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [holidayDate, setHolidayDate] = useState(indiaToday());
  const [holidayReason, setHolidayReason] = useState("");
  const [holidayClassId, setHolidayClassId] = useState("");
  const [registerRows, setRegisterRows] = useState<RegisterRow[]>([]);
  const [classes, setClasses] = useState<CampusClass[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [newClassName, setNewClassName] = useState("");
  const [newSection, setNewSection] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [enrollStudentId, setEnrollStudentId] = useState("");
  const [inviteRole, setInviteRole] = useState<"student" | "teacher">("student");
  const [generatedInvite, setGeneratedInvite] = useState("");
  const [memberId, setMemberId] = useState("");
  const [memberName, setMemberName] = useState("");
  const [memberRoll, setMemberRoll] = useState("");
  const [memberRole, setMemberRole] = useState<"student" | "teacher">("student");

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => { if (active) setUser(data.session?.user ?? null); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !user) { setProfile(null); return; }
    let active = true;
    void supabase.from("profiles").select("full_name,role,college_id").eq("id", user.id).single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setNotice({ kind: "error", text: error.message });
        else setProfile(data as Profile);
      });
    return () => { active = false; };
  }, [supabase, user]);

  useEffect(() => {
    if (!supabase || !profile) return;
    let active = true;
    void supabase.from("college_settings").select("college_name,academic_year,logo_url").eq("id", profile.college_id).single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setNotice({ kind: "error", text: error.message });
        else {
          const settings = data as CollegeSettings;
          setCollegeSettings(settings);
          setCollegeNameDraft(settings.college_name);
          setAcademicYearDraft(settings.academic_year);
        }
      });
    return () => { active = false; };
  }, [supabase, profile]);

  const loadCampusData = useCallback(async () => {
    if (!supabase || !profile) return;
    const [{ data: classData, error: classError }, { data: peopleData, error: peopleError }] = await Promise.all([
      supabase.from("classes").select("id,name,section,subject,teacher_id").order("name"),
      supabase.from("profiles").select("id,full_name,role,roll_number").order("full_name")
    ]);
    if (classError) setNotice({ kind: "error", text: classError.message });
    else setClasses((classData ?? []) as CampusClass[]);
    if (peopleError) setNotice({ kind: "error", text: peopleError.message });
    else setPeople((peopleData ?? []) as Person[]);
  }, [supabase, profile]);

  const loadHistory = useCallback(async () => {
    if (!supabase) return;
    await supabase.rpc("close_expired_sessions");
    const { data, error } = await supabase.rpc("attendance_history", { p_from: null, p_to: null });
    if (error) { setNotice({ kind: "error", text: error.message }); return; }
    setHistory((data ?? []) as HistoryRow[]);
  }, [supabase]);

  function storm() {
    setStormActive(true);
    window.setTimeout(() => setStormActive(false), 650);
  }

  async function finishSignIn(expectedRole: "student" | "teacher" | "admin") {
    if (!supabase) return;
    const { data: { user: signedInUser }, error: userError } = await supabase.auth.getUser();
    if (userError || !signedInUser) {
      await supabase.auth.signOut();
      setBusy(false);
      setNotice({ kind: "error", text: userError?.message || "Unable to verify this account." });
      return;
    }
    const { data: account, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", signedInUser.id)
      .single();
    if (profileError || account?.role !== expectedRole) {
      await supabase.auth.signOut();
      setBusy(false);
      setNotice({
        kind: "error",
        text: profileError ? profileError.message : `This account is not registered as a ${expectedRole}. Choose the correct portal or contact your administrator.`
      });
      storm();
      return;
    }
    setBusy(false);
    setNotice({ kind: "success", text: "Signed in. Loading your portal…" });
  }

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const identifier = email.trim();
    if (!identifier || !password) {
      setNotice({ kind: "error", text: "Enter your login ID/email and password." });
      storm();
      return;
    }
    if (loginRole === "student" && /^CP\d{10}$/i.test(identifier)) {
      setBusy(true);
      setNotice(null);
      const { data, error } = await supabase.functions.invoke("student-id-login", {
        body: { student_id: identifier, password }
      });
      if (!error && data?.session) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token
        });
        if (sessionError) {
          setBusy(false);
          setNotice({ kind: "error", text: sessionError.message });
          storm();
          return;
        }
        await finishSignIn("student");
        return;
      }
      const alias = `${identifier.toLowerCase()}@login.campuspulse.invalid`;
      const { error: aliasError } = await supabase.auth.signInWithPassword({ email: alias, password });
      if (aliasError) {
        setBusy(false);
        setNotice({ kind: "error", text: error?.message || data?.error || aliasError.message || "Student ID sign-in failed." });
        storm();
        return;
      }
      await finishSignIn("student");
      return;
    }

    setBusy(true);
    setNotice(null);
    const { error } = await supabase.auth.signInWithPassword({ email: identifier, password });
    if (error) {
      setBusy(false);
      setNotice({ kind: "error", text: error.message });
      storm();
      return;
    }
    await finishSignIn(loginRole);
  }

  async function signInWithPasskey() {
    if (!supabase) return;
    const identifier = email.trim();
    if (!identifier) {
      setNotice({ kind: "error", text: "Enter your college email or Student ID first." });
      return;
    }
    setBusy(true); setNotice(null);
    try {
      const { data: started, error: startError } = await supabase.functions.invoke("passkey", {
        body: { action: "start-authentication", identifier }
      });
      if (startError || started?.error) throw new Error(started?.error || startError?.message || "Unable to start passkey sign-in.");
      const credential = await useDevicePasskey(started.options);
      const { data: verified, error: verifyError } = await supabase.functions.invoke("passkey", {
        body: { action: "verify-authentication", challenge_id: started.challenge_id, credential }
      });
      if (verifyError || verified?.error || !verified?.token_hash) throw new Error(verified?.error || verifyError?.message || "Passkey verification failed.");
      const { error: sessionError } = await supabase.auth.verifyOtp({ token_hash: verified.token_hash, type: "magiclink" });
      if (sessionError) throw sessionError;
      await finishSignIn(loginRole);
    } catch (error) {
      setBusy(false);
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "Passkey sign-in failed. Use your password instead." });
      storm();
    }
  }

  async function signUp(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setNotice(null);
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName, invite_code: inviteCode } } });
    setBusy(false);
    setNotice(error ? { kind: "error", text: error.message } : { kind: "success", text: "Registration submitted. Check your email if confirmation is enabled." });
  }

  async function resetPassword() {
    if (!supabase || !email) { setNotice({ kind: "error", text: "Enter your email address first." }); return; }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    setBusy(false);
    setNotice(error ? { kind: "error", text: error.message } : { kind: "success", text: "Password reset instructions sent if the account exists." });
  }

  async function createClass(event: React.FormEvent) {
    event.preventDefault(); if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.rpc("admin_create_class", { p_name: newClassName, p_section: newSection, p_subject: newSubject, p_teacher_id: teacherId });
    setBusy(false);
    if (error) setNotice({ kind: "error", text: error.message });
    else { setNotice({ kind: "success", text: "Class created." }); setNewClassName(""); setNewSection(""); setNewSubject(""); await loadCampusData(); }
  }

  async function enrollStudent(event: React.FormEvent) {
    event.preventDefault(); if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.rpc("admin_enroll_student", { p_class_id: classId, p_student_id: enrollStudentId });
    setBusy(false);
    setNotice(error ? { kind: "error", text: error.message } : { kind: "success", text: "Student enrolled." });
    if (!error) { setEnrollStudentId(""); await loadCampusData(); }
  }

  async function generateInvite() {
    if (!supabase) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_generate_invite", { p_role: inviteRole });
    setBusy(false);
    if (error) setNotice({ kind: "error", text: error.message });
    else { setGeneratedInvite(data as string); setNotice({ kind: "success", text: "One-time registration invitation created." }); }
  }

  function chooseMember(id: string) {
    setMemberId(id);
    const person = people.find(item => item.id === id);
    if (person) { setMemberName(person.full_name); setMemberRoll(person.roll_number ?? ""); setMemberRole(person.role === "teacher" ? "teacher" : "student"); }
  }

  async function updateMember(event: React.FormEvent) {
    event.preventDefault(); if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.rpc("admin_update_member", { p_user_id: memberId, p_full_name: memberName, p_roll_number: memberRoll, p_role: memberRole });
    setBusy(false);
    setNotice(error ? { kind: "error", text: error.message } : { kind: "success", text: "Member profile updated." });
    if (!error) await loadCampusData();
  }

  async function startSession(event: React.FormEvent) {
    event.preventDefault(); if (!supabase) return;
    setBusy(true); setNotice(null);
    const { data, error } = await supabase.rpc("start_attendance_session", { p_class_id: classId });
    setBusy(false);
    if (error) setNotice({ kind: "error", text: error.message });
    else { setSessionId(data.session_id); setSessionCode(data.access_code); setSessionDeadline(data.deadline_at); setNotice({ kind: "success", text: "Attendance window started. Share the code with this class immediately." }); }
  }

  async function checkIn(event: React.FormEvent) {
    event.preventDefault(); if (!supabase) return;
    setBusy(true); setNotice(null);
    const { error } = await supabase.rpc("check_in_to_session", { p_session_id: sessionId, p_access_code: accessCode });
    setBusy(false);
    setNotice(error ? { kind: "error", text: error.message } : { kind: "success", text: "Your check-in has been recorded." });
    if (!error) { setAccessCode(""); await loadHistory(); }
  }

  async function loadRegister() {
    if (!sessionId) { setNotice({ kind: "error", text: "Start or enter a session ID first." }); return; }
    if (!supabase) return;
    const { data, error } = await supabase.rpc("attendance_history", { p_from: null, p_to: null });
    if (error) { setNotice({ kind: "error", text: error.message }); return; }
    setHistory((data ?? []) as HistoryRow[]);
    setAttendanceRows(((data ?? []) as HistoryRow[]).filter(row => row.session_id === sessionId));
  }

  async function correctAttendance(row: HistoryRow, status: string) {
    if (!supabase) return;
    const { error } = await supabase.rpc("admin_correct_attendance", { p_record_id: row.record_id, p_status: status });
    if (error) { setNotice({ kind: "error", text: error.message }); return; }
    setNotice({ kind: "success", text: "Attendance status corrected and audit event recorded." });
    await loadHistory();
  }

  const loadMonthlyReport = useCallback(async () => {
    if (!supabase) return;
    const [{ data, error }, { data: registerData, error: registerError }] = await Promise.all([
      supabase.rpc("monthly_attendance_report", { p_month: `${reportMonth}-01`, p_class_id: null }),
      supabase.rpc("monthly_attendance_register", { p_month: `${reportMonth}-01`, p_class_id: null })
    ]);
    if (error) setNotice({ kind: "error", text: error.message });
    else setReport((data ?? []) as ReportRow[]);
    if (registerError) setNotice({ kind: "error", text: registerError.message });
    else setRegisterRows((registerData ?? []) as RegisterRow[]);
  }, [supabase, reportMonth]);

  async function saveCollegeSettings(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || !profile || profile.role !== "admin") return;
    setBusy(true);
    let logoUrl = collegeSettings?.logo_url ?? null;
    if (logoFile) {
      if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(logoFile.type) || logoFile.size > 2 * 1024 * 1024) {
        setBusy(false);
        setNotice({ kind: "error", text: "Choose a PNG, JPG, WEBP or SVG logo up to 2 MB." });
        return;
      }
      const extension = logoFile.name.split(".").pop()?.toLowerCase() || "png";
      const path = `${profile.college_id}/college-logo.${extension}`;
      const { error: uploadError } = await supabase.storage.from("college-assets").upload(path, logoFile, { upsert: true, contentType: logoFile.type });
      if (uploadError) { setBusy(false); setNotice({ kind: "error", text: uploadError.message }); return; }
      logoUrl = supabase.storage.from("college-assets").getPublicUrl(path).data.publicUrl;
    }
    const { error } = await supabase.rpc("admin_update_college_settings", {
      p_college_name: collegeNameDraft, p_academic_year: academicYearDraft, p_logo_url: logoUrl ?? ""
    });
    setBusy(false);
    if (error) setNotice({ kind: "error", text: error.message });
    else {
      setCollegeSettings({ college_name: collegeNameDraft.trim(), academic_year: academicYearDraft.trim(), logo_url: logoUrl });
      setLogoFile(null);
      setNotice({ kind: "success", text: "College name, logo and academic year saved permanently." });
    }
  }

  async function assignHoliday(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.rpc("create_college_holiday", {
      p_holiday_date: holidayDate, p_class_id: holidayClassId || null, p_reason: holidayReason
    });
    setBusy(false);
    if (error) setNotice({ kind: "error", text: error.message });
    else {
      setHolidayReason("");
      setNotice({ kind: "success", text: "Holiday saved. It will appear in the monthly register." });
      if (registerRows.length) await loadMonthlyReport();
    }
  }

  function downloadCsv(filename: string, rows: string[][]) {
    const csv = rows.map(row => row.map(value => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = filename; link.click();
    URL.revokeObjectURL(url);
  }

  function exportHistory() {
    downloadCsv("campuspulse-attendance-history.csv", [
      ["Date", "Class", "Student", "Roll number", "Status", "Checked in at"],
      ...history.map(row => [new Date(row.session_date).toLocaleString(), row.class_name, row.student_name, row.roll_number ?? "", row.status, row.checked_in_at ? new Date(row.checked_in_at).toLocaleString() : ""])
    ]);
  }

  function exportReport() {
    downloadCsv(`campuspulse-monthly-report-${reportMonth}.csv`, [
      ["Class", "Section", "Student", "Roll number", "Sessions", "Present", "Attendance %"],
      ...report.map(row => [row.class_name, row.section ?? "", row.student_name, row.roll_number ?? "", String(row.total_sessions), String(row.present_count), String(row.attendance_percent)])
    ]);
  }

  function exportMonthlyRegister() {
    downloadCsv(`campuspulse-attendance-register-${reportMonth}.csv`, [
      ["Date", "Class", "Section", "Roll number", "Student", "Status", "Holiday reason"],
      ...registerRows.map(row => [row.attendance_date, row.class_name, row.section ?? "", row.roll_number ?? "", row.student_name, row.status, row.holiday_reason ?? ""])
    ]);
  }

  const college = collegeSettings?.college_name || process.env.NEXT_PUBLIC_COLLEGE_NAME || "CampusPulse College";
  const collegeLogo = collegeSettings?.logo_url || "/campuspulse-mark.svg";

  if (!supabase) return <main className="setup"><div className="setup-card"><div className="brand-mark"><Activity /></div><p className="eyebrow">CAMPUSPULSE SETUP</p><h1>Connect your college portal</h1><p className="muted">Add your Supabase project URL and anon key, then run all SQL migrations in order.</p><div className="steps"><p>01 · Create a Supabase project</p><p>02 · Run migrations 0001 through 0006</p><p>03 · Add values to .env.local</p><p>04 · Run migration 0006 for college identity, logo and holidays</p><p>05 · Create the first Auth user in Supabase dashboard, then promote it to admin in SQL</p></div><a className="primary-link" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Open Supabase dashboard</a></div></main>;

  if (!user) return <main className={`auth-shell aurora-auth${stormActive ? " auth-shake" : ""}`}>
    <div className="aurora-scene" aria-hidden="true"><span className="aurora-orb orb-one" /><span className="aurora-orb orb-two" /><span className="aurora-orb orb-three" /><span className="aurora-grid" /></div>
    <header className="aurora-brand">
      <span className="brand-mark"><img src={collegeLogo} alt="" /></span>
      <span>{college}</span>
      <span className="secure-label"><ShieldCheck size={14} /> SECURE CAMPUS ACCESS</span>
    </header>
    <section className="auth-panel aurora-panel">
      <div className={`auth-card auth-card-motion aurora-card${stormActive ? " is-storm" : ""}`}>
        <div className="aurora-card-glow" aria-hidden="true" />
        <p className="eyebrow aurora-eyebrow">{authMode === "login" ? "WELCOME BACK" : "JOIN YOUR CAMPUS"}</p>
        <h2>{authMode === "login" ? "Your campus, connected." : "Create your campus account."}</h2>
        <p className="muted aurora-copy">{authMode === "login" ? "Sign in to continue to your attendance workspace." : "Register with the one-time invitation shared by your college."}</p>
        <div className="auth-mode-switch" role="tablist" aria-label="Authentication">
          <button type="button" role="tab" aria-selected={authMode === "login"} className={authMode === "login" ? "active" : ""} onClick={() => { setAuthMode("login"); setNotice(null); }}>Sign in</button>
          <button type="button" role="tab" aria-selected={authMode === "signup"} className={authMode === "signup" ? "active" : ""} onClick={() => { setAuthMode("signup"); setNotice(null); }}>Create account</button>
        </div>
        {authMode === "login" ? <>
          <div className="role-switch" role="group" aria-label="Choose login portal">
            <button type="button" className={loginRole === "student" ? "active" : ""} onClick={() => setLoginRole("student")} aria-pressed={loginRole === "student"}>Student</button>
            <button type="button" className={loginRole === "teacher" ? "active" : ""} onClick={() => setLoginRole("teacher")} aria-pressed={loginRole === "teacher"}>Teacher</button>
            <button type="button" className={loginRole === "admin" ? "active" : ""} onClick={() => setLoginRole("admin")} aria-pressed={loginRole === "admin"}>Admin</button>
          </div>
          <form onSubmit={signIn} className="form aurora-form">
            <label>{loginRole === "student" ? "Student ID or college email" : "College email"}
              <input type="text" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} placeholder={loginRole === "student" ? "CP2026000001 or you@college.edu" : "you@college.edu"} />
            </label>
            <label>Password
              <input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter your password" />
            </label>
            <button className="primary auth-submit aurora-submit" disabled={busy}>{busy ? "Please wait…" : "Sign in securely"}</button>
          </form>
          <button className="secondary passkey-login" type="button" onClick={()=>void signInWithPasskey()} disabled={busy || !email.trim()}><Fingerprint size={18}/>{busy ? "Please wait…" : "Sign in with fingerprint / passkey"}</button>
          <button className="text-button aurora-forgot" type="button" onClick={resetPassword} disabled={busy}>Forgot password?</button>
        </> : <>
          <form onSubmit={signUp} className="form aurora-form signup-form">
            <label>Full name<input required autoComplete="name" value={fullName} onChange={event => setFullName(event.target.value)} placeholder="Your full name" /></label>
            <label>College email<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@college.edu" /></label>
            <label>Registration invitation<input required value={inviteCode} onChange={event => setInviteCode(event.target.value.toUpperCase())} placeholder="One-time code from administrator" /></label>
            <label>Create password<input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters" /></label>
            <button className="primary auth-submit aurora-submit" disabled={busy}>{busy ? "Please wait…" : "Create account"}</button>
          </form>
          <p className="tiny aurora-note">Your invitation determines the account role. Admin privileges can only be granted by the college administrator.</p>
        </>}
        {notice && <p className={notice.kind} role="status" aria-live="polite">{notice.text}</p>}
        <p className="tiny aurora-note">{authMode === "login" ? "Access is verified against your college account. Selecting a portal does not grant permissions." : "Registration is restricted to valid one-time college invitations."}</p>
      </div>
      <p className="aurora-footer">CAMPUSPULSE <span>•</span> ONE COLLEGE. ONE CONNECTED CAMPUS.</p>
    </section>
  </main>;

  return <main className="dashboard"><CollegeSessionHeader /><div className="dash-wrap"><div className="welcome"><div><p className="eyebrow">{college.toUpperCase()}</p><h1>Good day, {profile?.full_name || user.user_metadata.full_name || "Campus member"}.</h1><p className="muted">Your attendance workspace is ready.</p></div><div className="date-chip"><CalendarDays size={17} /> College attendance portal</div></div>{notice && <p className={notice.kind}>{notice.text}</p>}{!profile ? <div className="panel">Loading your college profile…</div> : <><div className="stat-grid"><article className="stat-card"><Users /><span>Account role</span><strong>{profile.role}</strong></article><article className="stat-card"><BookOpen /><span>Institution</span><strong>Single college</strong></article><article className="stat-card"><Clock3 /><span>Check-in rule</span><strong>10 seconds</strong></article></div>
  <div className="panel"><p className="eyebrow">WORKSPACE</p><h2>Your sections</h2><div className="quick-links"><a href="/attendance">Attendance</a><a href="/attendance/history">Attendance history</a><a href="/timetable">Timetable</a>{profile.role!=="student"&&<><a href="/reports">Reports</a><a href="/holidays">Holidays</a></>}{profile.role==="admin"&&<><a href="/admin/members">Teachers & students</a><a href="/admin/academics">Classes & enrolment</a><a href="/admin/college-settings">College settings</a></>}</div></div>
  {false && <>
  {profile.role === "admin" && <>{false && <div className="panel"><div className="panel-heading"><div><p className="eyebrow">COLLEGE IDENTITY</p><h2>Permanent college profile</h2><p className="muted">This name and logo are stored in the college database and shown across the portal.</p></div><ShieldCheck /></div><div className="identity-preview"><img src={collegeLogo} alt="College logo preview" /><div><strong>{college}</strong><small>Academic year: {collegeSettings?.academic_year || "Not set"}</small></div></div><form className="form" onSubmit={saveCollegeSettings}><label>College name<input required minLength={2} value={collegeNameDraft} onChange={event => setCollegeNameDraft(event.target.value)} /></label><label>Academic year<input required value={academicYearDraft} onChange={event => setAcademicYearDraft(event.target.value)} placeholder="2026-2027" /></label><label>College logo (PNG, JPG, WEBP or SVG, max 2 MB)<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={event => setLogoFile(event.target.files?.[0] ?? null)} /></label><button className="primary" disabled={busy}>Save college identity</button></form></div>}<div className="panel"><div className="panel-heading"><div><p className="eyebrow">REGISTRATION</p><h2>Invite students and teachers</h2><p className="muted">Each code can be used once. Share it privately with the intended person.</p></div><KeyRound /></div><div className="inline-form"><label>Account type<select value={inviteRole} onChange={event => setInviteRole(event.target.value as "student" | "teacher")}><option value="student">Student</option><option value="teacher">Teacher</option></select></label><button className="primary" onClick={generateInvite} disabled={busy}>Generate invitation</button></div>{generatedInvite && <div className="code-box"><span>One-time registration code</span><strong>{generatedInvite}</strong><button className="secondary compact" onClick={() => { void navigator.clipboard.writeText(generatedInvite); setNotice({ kind: "success", text: "Invitation copied." }); }}>Copy code</button></div>}</div>
  <div className="panel"><div className="panel-heading"><div><p className="eyebrow">ADMINISTRATION</p><h2>Create a class</h2><p className="muted">Add a class and assign a teacher from this college.</p></div><BookOpen /></div><form className="form" onSubmit={createClass}><label>Class name<input required value={newClassName} onChange={event => setNewClassName(event.target.value)} placeholder="B.Tech Computer Science" /></label><label>Section<input value={newSection} onChange={event => setNewSection(event.target.value)} placeholder="A" /></label><label>Subject<input required value={newSubject} onChange={event => setNewSubject(event.target.value)} placeholder="Artificial Intelligence" /></label><label>Assigned teacher<select required value={teacherId} onChange={event => setTeacherId(event.target.value)}><option value="">Choose a teacher</option>{people.filter(person => person.role === "teacher" || person.role === "admin").map(person => <option key={person.id} value={person.id}>{person.full_name} · {person.role}</option>)}</select></label><button className="primary" disabled={busy || !teacherId}>Create class</button></form></div>
  <div className="panel"><div className="panel-heading"><div><p className="eyebrow">STUDENT ROSTER</p><h2>Enroll a student</h2></div><Users /></div><form className="form" onSubmit={enrollStudent}><label>Class<select required value={classId} onChange={event => setClassId(event.target.value)}><option value="">Choose a class</option>{classes.map(item => <option key={item.id} value={item.id}>{item.name}{item.section ? " · " + item.section : ""} · {item.subject}</option>)}</select></label><label>Student<select required value={enrollStudentId} onChange={event => setEnrollStudentId(event.target.value)}><option value="">Choose a student</option>{people.filter(person => person.role === "student").map(person => <option key={person.id} value={person.id}>{person.full_name}{person.roll_number ? " · " + person.roll_number : ""}</option>)}</select></label><button className="primary" disabled={busy || !classId || !enrollStudentId}>Enroll student</button></form></div>
  <div className="panel"><div className="panel-heading"><div><p className="eyebrow">MEMBER MANAGEMENT</p><h2>Update student or teacher</h2></div><Users /></div><form className="form" onSubmit={updateMember}><label>Member<select required value={memberId} onChange={event => chooseMember(event.target.value)}><option value="">Choose a member</option>{people.filter(person => person.role !== "admin").map(person => <option key={person.id} value={person.id}>{person.full_name} · {person.role}</option>)}</select></label><label>Full name<input required value={memberName} onChange={event => setMemberName(event.target.value)} /></label><label>Roll number<input value={memberRoll} onChange={event => setMemberRoll(event.target.value)} /></label><label>Role<select value={memberRole} onChange={event => setMemberRole(event.target.value as "student" | "teacher")}><option value="student">Student</option><option value="teacher">Teacher</option></select></label><button className="primary" disabled={busy || !memberId}>Save member</button></form><p className="tiny">Role changes are recorded in the audit log. Admin accounts cannot be modified here.</p></div>
  <div className="panel"><div className="panel-heading"><div><p className="eyebrow">COLLEGE DIRECTORY</p><h2>Classes and people</h2></div><Users /></div><div className="register">{classes.map(item => <div key={item.id}><span>{item.name}{item.section ? " · " + item.section : ""} · {item.subject}</span><b>{people.find(person => person.id === item.teacher_id)?.full_name || "Assigned teacher"}</b></div>)}</div><p className="tiny">{people.length} accounts · {classes.length} classes</p></div></>}
  {(profile.role === "teacher" || profile.role === "admin") && <div className="panel"><div className="panel-heading"><div><p className="eyebrow">HOLIDAY MANAGEMENT</p><h2>Assign a holiday</h2><p className="muted">{profile.role === "admin" ? "Assign a college-wide holiday or limit it to one class." : "You can assign holidays only to classes assigned to you."}</p></div><CalendarDays /></div><form className="form" onSubmit={assignHoliday}><label>Holiday date<input type="date" required value={holidayDate} onChange={event => setHolidayDate(event.target.value)} /></label><label>Scope<select required={profile.role === "teacher"} value={holidayClassId} onChange={event => setHolidayClassId(event.target.value)}><option value="">{profile.role === "admin" ? "Entire college" : "Choose assigned class"}</option>{classes.filter(item => profile.role === "admin" || item.teacher_id === user.id).map(item => <option key={item.id} value={item.id}>{item.name}{item.section ? " · " + item.section : ""}</option>)}</select></label><label>Reason<input required minLength={2} value={holidayReason} onChange={event => setHolidayReason(event.target.value)} placeholder="Public holiday / college event" /></label><button className="primary" disabled={busy || (profile.role === "teacher" && !holidayClassId)}>Save holiday</button></form><p className="tiny">Teacher holidays are restricted to their own assigned classes. Admin can set a college-wide holiday. All changes are audited.</p></div>}
  {(profile.role === "teacher" || profile.role === "admin") && <div className="panel"><div className="panel-heading"><div><p className="eyebrow">TEACHER WORKSPACE</p><h2>Start an attendance session</h2></div><GraduationCap /></div><form className="inline-form" onSubmit={startSession}><label>Assigned class<select required value={classId} onChange={event => setClassId(event.target.value)}><option value="">Choose your class</option>{classes.filter(item => profile.role === "admin" || item.teacher_id === user.id).map(item => <option key={item.id} value={item.id}>{item.name}{item.section ? " · " + item.section : ""} · {item.subject}</option>)}</select></label><button className="primary" disabled={busy}>Start 10-second window</button></form>{sessionCode && <div className="code-box"><span>Share this one-time code immediately</span><strong>{sessionCode}</strong><small>Session ID: {sessionId}</small><small>Check-in deadline: {new Date(sessionDeadline).toLocaleTimeString()}</small></div>}<div className="inline-form"><label>Session ID<input value={sessionId} onChange={event => setSessionId(event.target.value)} placeholder="Paste session ID" /></label><button className="secondary" onClick={loadRegister}>Load register</button></div>{attendanceRows.length > 0 && <div className="register">{attendanceRows.map((row, index) => <div key={row.student_id + index}><span>{row.student_name}</span><b>{row.status}</b></div>)}</div>}</div>}
  {profile.role === "student" && <div className="panel"><div className="panel-heading"><div><p className="eyebrow">STUDENT WORKSPACE</p><h2>Mark your attendance</h2><p className="muted">Enter the session ID and one-time code before the 10-second window closes.</p></div><CheckCircle2 /></div><form className="form" onSubmit={checkIn}><label>Session ID<input required value={sessionId} onChange={event => setSessionId(event.target.value)} placeholder="Session UUID" /></label><label>One-time access code<input required value={accessCode} onChange={event => setAccessCode(event.target.value)} placeholder="Code from your teacher" /></label><button className="primary" disabled={busy}>Check in now</button></form></div>}
  <div className="panel"><div className="panel-heading"><div><p className="eyebrow">ATTENDANCE RECORDS</p><h2>{profile.role === "student" ? "My attendance history" : "Attendance history"}</h2><p className="muted">Role-scoped records from your college.</p></div><CalendarDays /></div><div className="inline-form"><button className="secondary" onClick={loadHistory}>Refresh history</button><button className="secondary" onClick={exportHistory} disabled={!history.length}>Export CSV / Excel</button><button className="secondary" onClick={() => window.print()} disabled={!history.length}>Print / Save PDF</button></div><div className="register">{history.slice(0, 100).map((row, index) => <div key={row.session_id + row.student_id + index}><span>{new Date(row.session_date).toLocaleDateString()} · {row.class_name} · {row.student_name}</span>{profile.role === "student" ? <b>{row.status}</b> : <select aria-label={"Correct attendance for " + row.student_name} defaultValue={row.status} onChange={event => correctAttendance(row, event.target.value)}><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option><option value="excused">Excused</option></select>}</div>)}</div>{history.length > 100 && <p className="tiny">Showing latest 100 of {history.length} records. CSV export includes all loaded records.</p>}</div>
  {(profile.role === "teacher" || profile.role === "admin") && <div className="panel monthly-register-panel"><div className="print-only"><div className="print-brand"><img src={collegeLogo} alt="" /><div><strong>{college}</strong><span>Academic year: {collegeSettings?.academic_year || "Not set"}</span></div></div><h2>Monthly Attendance Register · {new Date(reportMonth + "-01T00:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"})}</h2><p>Generated from CampusPulse attendance records.</p></div><div className="panel-heading"><div><p className="eyebrow">MONTHLY REPORT</p><h2>Class attendance summary</h2><p className="muted">Present sessions divided by scheduled attendance sessions.</p></div><BookOpen /></div><div className="inline-form"><label>Report month<input type="month" value={reportMonth} onChange={event => setReportMonth(event.target.value)} /></label><button className="primary" onClick={loadMonthlyReport}>Refresh report</button></div>{report.length > 0 && <div className="register">{report.map(row => <div key={row.class_id + row.student_id}><span>{row.class_name}{row.section ? " · " + row.section : ""} · {row.student_name} · {row.present_count}/{row.total_sessions} sessions</span><b>{row.attendance_percent}%</b></div>)}</div>}{registerRows.length > 0 && <><div className="inline-form"><button className="secondary" onClick={exportReport} disabled={!report.length}>Export monthly summary CSV</button><button className="secondary" onClick={exportMonthlyRegister} disabled={!registerRows.length}>Export full register CSV / Excel</button><button className="secondary" onClick={() => window.print()} disabled={!registerRows.length}>Print / Save monthly PDF</button></div><p className="tiny">Daily register: present, absent, late, excused, holiday and no-class days. Use Print / Save PDF for the complete monthly sheet.</p><div className="table-wrap"><table className="register-table"><thead><tr><th>Date</th><th>Class</th><th>Section</th><th>Roll no.</th><th>Student</th><th>Status</th><th>Holiday reason</th></tr></thead><tbody>{registerRows.map((row,index) => <tr key={row.class_id + row.student_id + row.attendance_date + index}><td>{new Date(row.attendance_date + "T00:00:00").toLocaleDateString()}</td><td>{row.class_name}</td><td>{row.section || "—"}</td><td>{row.roll_number || "—"}</td><td>{row.student_name}</td><td><span className={"status status-" + row.status}>{row.status}</span></td><td>{row.holiday_reason || "—"}</td></tr>)}</tbody></table></div></>}</div>}
  </>}
  </>}</div></main>;
}
