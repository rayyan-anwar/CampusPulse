"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { getSupabase } from "@/lib/supabase";

type CollegeBrand = { name: string; logo: string };

export default function CollegeSessionHeader() {
  const supabase = useMemo(() => getSupabase(), []);
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [brand, setBrand] = useState<CollegeBrand | null>(null);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
      if (!session) setBrand(null);
    });
    return () => listener.subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !userId) return;
    let active = true;
    void (async () => {
      const { data: profile } = await supabase.from("profiles").select("college_id").eq("id", userId).single();
      if (!profile?.college_id) return;
      const { data: college } = await supabase.from("college_settings").select("college_name,logo_url").eq("id", profile.college_id).single();
      if (active && college) {
        setBrand({
          name: college.college_name || process.env.NEXT_PUBLIC_COLLEGE_NAME || "College",
          logo: college.logo_url || "/campuspulse-mark.svg"
        });
      }
    })();
    return () => { active = false; };
  }, [supabase, userId]);

  async function signOut() {
    await supabase?.auth.signOut();
    router.replace("/");
  }

  if (!brand) return <header className="topbar"><span className="brand">Loading college identity…</span></header>;

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark"><img src={brand.logo} alt="" /></span>
        <span>{brand.name}</span>
      </div>
      <div className="top-actions">
        <button className="icon-button" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={18} /></button>
      </div>
    </header>
  );
}
