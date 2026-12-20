import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type OutboxRow = {
  id: number;
  event_id: string;
  attempts: number;
  payload: {
    record_id: string;
    college_id: string;
    student_id: string;
    student_name: string;
    student_roll_number: string | null;
    teacher_id: string;
    teacher_name: string | null;
    class_name: string;
    section: string | null;
    subject: string;
    status: "present" | "absent" | "late" | "excused";
    session_started_at: string;
    checked_in_at: string | null;
    source_updated_at: string;
  };
};

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const syncSecret = Deno.env.get("CAMPUSPULSE_SYNC_FUNCTION_SECRET") ?? "";
  const suppliedSecret = request.headers.get("x-sync-secret") ?? "";
  if (syncSecret.length < 32 || suppliedSecret !== syncSecret) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const targetUrl = Deno.env.get("R_ALPHA_ATTENDANCE_SYNC_URL");
  const targetSecret = Deno.env.get("R_ALPHA_ATTENDANCE_SYNC_SECRET");
  if (!supabaseUrl || !serviceKey || !targetUrl || !targetSecret || targetSecret.length < 32) {
    return Response.json({ error: "Attendance sync environment is incomplete" }, { status: 503 });
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: pending, error: readError } = await supabase
    .from("r_alpha_attendance_outbox")
    .select("id,event_id,payload,attempts")
    .is("delivered_at", null)
    .order("attempts", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(100);

  if (readError) return Response.json({ error: "Could not read pending attendance events" }, { status: 500 });
  const rows = (pending ?? []) as OutboxRow[];
  if (!rows.length) return Response.json({ delivered: 0, pending: 0 });

  const events: Array<Record<string, unknown>> = [];
  const eventRows: OutboxRow[] = [];
  const failed: Array<{ id: number; attempts: number; message: string }> = [];

  for (const row of rows) {
    try {
      const { data: studentResult, error: studentError } = await supabase.auth.admin.getUserById(row.payload.student_id);
      if (studentError || !studentResult.user?.email) throw new Error("Student account email is unavailable");
      if (!studentResult.user.email_confirmed_at) throw new Error("Student CampusPulse email must be verified before cross-platform linking");
      let teacherEmail: string | null = null;
      if (row.payload.teacher_id) {
        const { data: teacherResult } = await supabase.auth.admin.getUserById(row.payload.teacher_id);
        teacherEmail = teacherResult.user?.email_confirmed_at ? teacherResult.user.email ?? null : null;
      }
      events.push({
        ...row.payload,
        student_email: studentResult.user.email,
        teacher_email: teacherEmail,
      });
      eventRows.push(row);
    } catch (error) {
      failed.push({ id: row.id, attempts: row.attempts, message: error instanceof Error ? error.message : "Account lookup failed" });
    }
  }

  if (events.length) {
    try {
      const response = await fetch(targetUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${targetSecret}`,
        },
        body: JSON.stringify({ events }),
      });
      if (!response.ok) {
        const message = (await response.text()).slice(0, 400);
        throw new Error(`R-Alpha returned HTTP ${response.status}: ${message}`);
      }
      const deliveredAt = new Date().toISOString();
      const ids = eventRows.map((row) => row.id);
      const { error: updateError } = await supabase
        .from("r_alpha_attendance_outbox")
        .update({ delivered_at: deliveredAt, last_error: null })
        .in("id", ids);
      if (updateError) throw new Error("R-Alpha accepted events but the outbox could not be marked delivered");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Attendance delivery failed";
      for (const row of eventRows) {
        await supabase.from("r_alpha_attendance_outbox")
          .update({ attempts: row.attempts + 1, last_error: message.slice(0, 500) })
          .eq("id", row.id);
      }
      return Response.json({ error: message, delivered: 0, attempted: events.length }, { status: 502 });
    }
  }

  for (const item of failed) {
    await supabase.from("r_alpha_attendance_outbox")
      .update({ attempts: item.attempts + 1, last_error: item.message })
      .eq("id", item.id);
  }

  return Response.json({
    delivered: eventRows.length,
    failed: failed.length,
    remaining: Math.max(0, rows.length - eventRows.length),
  });
});
