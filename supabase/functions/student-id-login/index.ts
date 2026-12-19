import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigin = Deno.env.get("CAMPUSPULSE_APP_ORIGIN") ?? "https://campuspulse-rayyan-c818.vercel.app";
const cors = { "Access-Control-Allow-Origin": allowedOrigin, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return Response.json({ error: "POST required" }, { status: 405, headers: cors });
  try {
    const { student_id, password } = await req.json();
    const id = String(student_id ?? "").trim().toUpperCase();
    if (!/^CP\d{10}$/.test(id) || typeof password !== "string" || password.length < 8) {
      return Response.json({ error: "Enter a valid Student ID and password." }, { status: 400, headers: cors });
    }
    const url = Deno.env.get("SUPABASE_URL")!;
    const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data: mapping } = await service.from("student_auth_lookup").select("login_email").eq("student_id", id).maybeSingle();
    if (!mapping) return Response.json({ error: "Invalid Student ID or password." }, { status: 401, headers: cors });
    const { data, error } = await anon.auth.signInWithPassword({ email: mapping.login_email, password });
    if (error || !data.session) return Response.json({ error: "Invalid Student ID or password." }, { status: 401, headers: cors });
    return Response.json({ session: data.session }, { headers: { ...cors, "Content-Type": "application/json" } });
  } catch {
    return Response.json({ error: "Unable to sign in." }, { status: 400, headers: cors });
  }
});