"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Activity, BookOpen, CalendarDays, ClipboardList, GraduationCap, LogOut, ShieldCheck, Upload, Users } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
type CollegeBrand = { name: string; logo: string };
type Role = "admin" | "teacher" | "student";
const links = {
 admin:[{href:"/",label:"Overview",Icon:Activity},{href:"/timetable",label:"Timetable",Icon:CalendarDays},{href:"/profile-requests",label:"Profile requests",Icon:ClipboardList},{href:"/admin/students",label:"Student records",Icon:Users},{href:"/admin/courses",label:"Courses",Icon:BookOpen},{href:"/admin/import",label:"Bulk import",Icon:Upload}],
 teacher:[{href:"/",label:"Overview & attendance",Icon:Activity},{href:"/timetable",label:"Timetable",Icon:CalendarDays},{href:"/profile-requests",label:"Profile approvals",Icon:ClipboardList}],
 student:[{href:"/",label:"Overview & attendance",Icon:Activity},{href:"/timetable",label:"Timetable",Icon:CalendarDays},{href:"/student/profile",label:"My profile",Icon:GraduationCap},{href:"/profile-requests",label:"Profile updates",Icon:ClipboardList}]
};
export default function CollegeSessionHeader(){
 const supabase=useMemo(()=>getSupabase(),[]);const router=useRouter();const pathname=usePathname();
 const [userId,setUserId]=useState<string|null>(null);const [role,setRole]=useState<Role|null>(null);const [brand,setBrand]=useState<CollegeBrand|null>(null);
 useEffect(()=>{if(!supabase)return;void supabase.auth.getSession().then(({data})=>setUserId(data.session?.user.id??null));const {data:listener}=supabase.auth.onAuthStateChange((_event,session)=>{setUserId(session?.user.id??null);if(!session){setBrand(null);setRole(null);}});return()=>listener.subscription.unsubscribe();},[supabase]);
 useEffect(()=>{if(!supabase||!userId)return;let active=true;void(async()=>{const {data:profile}=await supabase.from("profiles").select("college_id,role").eq("id",userId).single();if(!profile?.college_id)return;const {data:college}=await supabase.from("college_settings").select("college_name,logo_url").eq("id",profile.college_id).single();if(active){setRole(profile.role as Role);if(college)setBrand({name:college.college_name||process.env.NEXT_PUBLIC_COLLEGE_NAME||"College",logo:college.logo_url||"/campuspulse-mark.svg"});}})();return()=>{active=false;};},[supabase,userId]);
 async function signOut(){await supabase?.auth.signOut();router.replace("/");}
 if(!brand||!role)return null;
 const items=links[role];const active=(href:string)=>href==="/"?pathname==="/":pathname===href||pathname.startsWith(href+"/");
 const shortLabel=(label:string)=>label.replace("Overview & attendance","Home").replace("Overview","Home").replace("Profile approvals","Approvals").replace("Profile updates","Updates");
 return <><header className="topbar portal-topbar"><Link className="brand portal-brand" href="/" aria-label={brand.name+" home"}><span className="brand-mark"><img src={brand.logo} alt=""/></span><span>{brand.name}</span></Link><div className="top-actions"><span className="portal-role"><ShieldCheck size={14}/>{role}</span><button className="icon-button" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={18}/></button></div></header><aside className="portal-sidebar" aria-label="Main navigation"><p className="portal-nav-caption">CAMPUS WORKSPACE</p><nav>{items.map(({href,label,Icon})=><Link key={href} href={href} className={active(href)?"portal-nav-link active":"portal-nav-link"} aria-current={active(href)?"page":undefined}><Icon size={17} strokeWidth={1.8}/><span>{label}</span></Link>)}</nav><div className="portal-sidebar-foot"><span className="portal-status-dot"/>College portal</div></aside><nav className="portal-mobile-nav" aria-label="Mobile navigation">{items.slice(0,4).map(({href,label,Icon})=><Link key={href} href={href} className={active(href)?"portal-mobile-link active":"portal-mobile-link"} aria-current={active(href)?"page":undefined}><Icon size={18}/><span>{shortLabel(label)}</span></Link>)}</nav></>;
}
