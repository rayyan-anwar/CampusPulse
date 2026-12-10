import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
const makePassword = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join("") + "aA7!";
};

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Administrator sign-in required." }, 401);
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: authData, error: authError } = await userClient.auth.getUser(authorization.slice(7));
  if (authError || !authData.user) return json({ error: "Invalid session." }, 401);
  const { data: adminProfile } = await userClient.from("profiles").select("id,role,college_id").eq("id", authData.user.id).single();
  if (adminProfile?.role !== "admin") return json({ error: "Administrator access required." }, 403);

  let payload: { rows?: Record<string, unknown>[]; class_id?: string | null };
  try { payload = await req.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const rows = payload.rows ?? [];
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 300) return json({ error: "Upload 1 to 300 student rows per batch." }, 400);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  if (payload.class_id) {
    const { data: selectedClass } = await admin.from("classes").select("id,college_id").eq("id", payload.class_id).single();
    if (!selectedClass || selectedClass.college_id !== adminProfile.college_id) return json({ error: "Selected class is not part of this college." }, 400);
  }

  const imported: Record<string, unknown>[] = [];
  const failed: Record<string, unknown>[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const fullName = String(row.full_name ?? row.name ?? "").trim();
    const rollNumber = String(row.roll_number ?? row.roll_no ?? "").trim();
    if (fullName.length < 2) { failed.push({ row: i + 2, reason: "Full name is required." }); continue; }
    try {
      const { data: studentId, error: idError } = await userClient.rpc("admin_next_student_id");
      if (idError || !studentId) throw new Error(idError?.message ?? "Could not generate Student ID.");
      const { data: inviteCode, error: inviteError } = await userClient.rpc("admin_generate_invite", { p_role: "student" });
      if (inviteError || !inviteCode) throw new Error(inviteError?.message ?? "Could not create registration invitation.");
      const password = makePassword();
      const emailAlias = `${String(studentId).toLowerCase()}@login.campuspulse.invalid`;
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: emailAlias, password, email_confirm: true,
        user_metadata: { full_name: fullName, invite_code: inviteCode }
      });
      if (createError || !created.user) throw new Error(createError?.message ?? "Could not create student account.");
      const { error: profileError } = await admin.from("profiles").update({ student_id: studentId, roll_number: rollNumber || null })
        .eq("id", created.user.id).eq("college_id", adminProfile.college_id);
      if (profileError) throw new Error(profileError.message);
      const { error: privateError } = await admin.from("student_private_details").upsert({
        student_id: created.user.id,
        father_name: String(row.father_name ?? "").trim() || null,
        mother_name: String(row.mother_name ?? "").trim() || null,
        parents_mobile: String(row.parents_mobile ?? row.parent_mobile ?? "").trim() || null,
        address: String(row.address ?? "").trim() || null,
        date_of_birth: String(row.date_of_birth ?? row.dob ?? "").trim() || null,
        admission_date: String(row.admission_date ?? "").trim() || null
      });
      if (privateError) throw new Error(privateError.message);
      if (payload.class_id) {
        const { error: enrollmentError } = await admin.from("enrollments").insert({ class_id: payload.class_id, student_id: created.user.id });
        if (enrollmentError) throw new Error(enrollmentError.message);
      }
      imported.push({ row: i + 2, student_id: studentId, full_name: fullName, roll_number: rollNumber, temporary_password: password });
    } catch (error) {
      failed.push({ row: i + 2, full_name: fullName, reason: error instanceof Error ? error.message : "Import failed." });
    }
  }
  return json({ total: rows.length, imported_count: imported.length, failed_count: failed.length, imported, failed });
});