"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import CollegeSessionHeader from "@/components/college-session-header";

type Row = {
  class_id: string;
  class_name: string;
  section: string | null;
  student_name: string;
  roll_number: string | null;
  total_sessions: number;
  present_count: number;
  attendance_percent: number;
};
type CollegeBrand = { name: string; logo: string; academicYear: string };

export default function ReportsPage() {
  const db = getSupabase();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [rows, setRows] = useState<Row[]>([]);
  const [brand, setBrand] = useState<CollegeBrand>({
    name: "CampusPulse College",
    logo: "/campuspulse-mark.svg",
    academicYear: ""
  });
  const [message, setMessage] = useState("");

  async function load() {
    if (!db) return;
    const { data, error } = await db.rpc("monthly_attendance_report", {
      p_month: month + "-01",
      p_class_id: null
    });
    if (error) setMessage(error.message);
    else {
      setRows((data ?? []) as Row[]);
      setMessage("");
    }
  }

  useEffect(() => {
    void load();
  }, [month]);

  useEffect(() => {
    void (async () => {
      if (!db) return;
      const { data: { session } } = await db.auth.getSession();
      if (!session) return;
      const { data: profile } = await db
        .from("profiles")
        .select("college_id")
        .eq("id", session.user.id)
        .single();
      if (!profile?.college_id) return;
      const { data: settings } = await db
        .from("college_settings")
        .select("college_name,academic_year,logo_url")
        .eq("id", profile.college_id)
        .single();
      if (settings) {
        setBrand({
          name: settings.college_name || "CampusPulse College",
          logo: settings.logo_url || "/campuspulse-mark.svg",
          academicYear: settings.academic_year || ""
        });
      }
    })();
  }, [db]);

  function exportCsv() {
    const data = [
      ["College", brand.name],
      ["Academic year", brand.academicYear],
      ["Reporting month", month],
      [],
      ["Class", "Section", "Student", "Roll", "Present", "Sessions", "Attendance %"],
      ...rows.map(row => [
        row.class_name,
        row.section ?? "",
        row.student_name,
        row.roll_number ?? "",
        row.present_count,
        row.total_sessions,
        row.attendance_percent
      ])
    ];
    const csv = data
      .map(row => row.map(value => '"' + String(value ?? "").replaceAll('"', '""') + '"').join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "campuspulse-monthly-report-" + month + ".csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const monthLabel = new Date(month + "-01T00:00:00").toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric"
  });

  return (
    <main className="dashboard">
      <CollegeSessionHeader />
      <div className="dash-wrap">
        <section className="panel monthly-register-panel">
          <div className="print-only">
            <div className="print-brand">
              <img src={brand.logo} alt="" />
              <div>
                <strong>{brand.name}</strong>
                <span>Academic year: {brand.academicYear || "—"}</span>
              </div>
            </div>
            <h2>Monthly attendance report</h2>
            <p>Reporting month: {monthLabel}</p>
          </div>
          <p className="eyebrow">REPORTING</p>
          <h1>Monthly attendance report</h1>
          <label className="form report-controls">
            Month
            <input type="month" value={month} onChange={event => setMonth(event.target.value)} />
          </label>
          {message && <p role="status">{message}</p>}
          <div className="table-wrap">
            <table className="register-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Student</th>
                  <th>Roll no.</th>
                  <th>Present</th>
                  <th>Sessions</th>
                  <th>Attendance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.class_id + row.roll_number + row.student_name}>
                    <td>{row.class_name}{row.section ? " · " + row.section : ""}</td>
                    <td>{row.student_name}</td>
                    <td>{row.roll_number || "—"}</td>
                    <td>{row.present_count}</td>
                    <td>{row.total_sessions}</td>
                    <td>{row.attendance_percent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && !message && <p className="muted">No attendance records for this month.</p>}
          <div className="inline-form report-controls">
            <button className="secondary" type="button" onClick={exportCsv}>Export CSV</button>
            <button className="primary" type="button" onClick={() => window.print()}>Print / Save PDF</button>
          </div>
        </section>
      </div>
    </main>
  );
}
