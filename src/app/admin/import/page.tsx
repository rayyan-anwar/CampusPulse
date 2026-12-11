"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import CollegeSessionHeader from "@/components/college-session-header";

function parseCsv(text:string):Record<string,string>[] {
 const rows:string[][]=[];let row:string[]=[],field="",quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){field+='"';i++;}else if(ch==='"')quoted=false;else field+=ch;}else if(ch==='"')quoted=true;else if(ch===","){row.push(field);field="";}else if(ch==="\n"){row.push(field);rows.push(row);row=[];field="";}else if(ch!=="\r")field+=ch;}
 row.push(field);if(row.some(x=>x.trim()))rows.push(row);
 if(!rows.length)return [];
 const headers=rows[0].map(x=>x.replace(/^\uFEFF/,"").trim().toLowerCase().replace(/[\s-]+/g,"_"));
 return rows.slice(1).filter(r=>r.some(x=>x.trim())).map(r=>Object.fromEntries(headers.map((h,i)=>[h,(r[i]??"").trim()])));
}
type CampusClass = { id: string; name: string; section: string | null; subject: string };
type Imported = { student_id: string; full_name: string; roll_number: string; temporary_password: string };
type Result = { imported?: Imported[]; failed?: { row: number; full_name?: string; reason: string }[]; imported_count?: number; failed_count?: number };
const headers = ["full_name","roll_number","father_name","mother_name","parents_mobile","address","date_of_birth","admission_date"];

export default function StudentImportPage() {
 const supabase = getSupabase();
 const [role,setRole] = useState("");
 const [classes,setClasses] = useState<CampusClass[]>([]);
 const [classId,setClassId] = useState("");
 const [rows,setRows] = useState<Record<string,string>[]>([]);
 const [result,setResult] = useState<Result|null>(null);
 const [busy,setBusy] = useState(false);
 const [message,setMessage] = useState("");
 useEffect(()=>{ void (async()=>{
  if(!supabase) return;
  const {data:{session}}=await supabase.auth.getSession();
  if(!session) { setMessage("Sign in with your administrator account first."); return; }
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",session.user.id).single();
  setRole(profile?.role ?? "");
  if(profile?.role==="admin") { const {data}=await supabase.from("classes").select("id,name,section,subject").order("name"); setClasses((data??[]) as CampusClass[]); }
 })(); },[supabase]);
 async function readFile(file:File) {
  setMessage(""); setResult(null);
  if(file.size>5*1024*1024){setMessage("File is too large. Maximum size is 5 MB.");return;}
  try {
   let normalized:Record<string,string>[]=[];
   if(file.name.toLowerCase().endsWith(".csv")) normalized=parseCsv(await file.text());
   else {
    const { default: ExcelJS } = await import("exceljs");
    const workbook=new ExcelJS.Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    const sheet=workbook.worksheets[0];
    if(!sheet){setMessage("No worksheet found in this workbook.");return;}
    const columnHeaders:string[]=[];
    sheet.getRow(1).eachCell((cell,col)=>{columnHeaders[col-1]=String(cell.text||cell.value||"").trim().toLowerCase().replace(/[\s-]+/g,"_");});
    sheet.eachRow((row,rowNumber)=>{
     if(rowNumber===1)return;
     const item:Record<string,string>={};
     columnHeaders.forEach((header,index)=>{if(!header)return;const cell=row.getCell(index+1);const value=cell.value instanceof Date?cell.value.toISOString().slice(0,10):cell.text;item[header]=String(value??"").trim();});
     if(Object.values(item).some(value=>value!==""))normalized.push(item);
    });
   }
   setRows(normalized);
   if(!normalized.length)setMessage("No student rows found. Check the first row contains column headers.");
   else setMessage(`${normalized.length} student rows loaded. Review the count and select a class before importing.`);
  } catch { setMessage("Could not read this file. Upload a valid .xlsx or .csv workbook."); }
 }
 async function downloadTemplate() {
  const { default: ExcelJS } = await import("exceljs");
  const workbook=new ExcelJS.Workbook();
  const sheet=workbook.addWorksheet("Students");
  sheet.addRow(headers);
  sheet.addRow(["Aarav Sharma","CP-001","Rajesh Sharma","Sunita Sharma","9876543210","Bareilly, Uttar Pradesh","2005-06-12","2026-07-01"]);
  const buffer=await workbook.xlsx.writeBuffer();
  const url=URL.createObjectURL(new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  const a=document.createElement("a");a.href=url;a.download="CampusPulse-student-import-template.xlsx";a.click();URL.revokeObjectURL(url);
 }
 async function importStudents() {
  if(!supabase||!rows.length) return;
  const seen=new Set<string>(); const duplicates:string[]=[];
  for(const row of rows){const roll=(row.roll_number??row.roll_no??"").trim().toLowerCase(); if(roll&&seen.has(roll)) duplicates.push(roll); if(roll)seen.add(roll);}
  if(duplicates.length){setMessage("Duplicate roll numbers found in this file: "+[...new Set(duplicates)].join(", "));return;}
  if(rows.some(row=>String(row.full_name??row.name??"").trim().length<2)){setMessage("Every row must contain full_name.");return;}
  setBusy(true);setMessage("Importing students and creating accounts…");setResult(null);
  const {data,error}=await supabase.functions.invoke("bulk-import-students",{body:{rows,class_id:classId||null}});
  setBusy(false);
  if(error){setMessage(error.message||"Bulk import function is not available yet.");return;}
  setResult(data as Result);
  setMessage(`Import finished: ${data.imported_count} created, ${data.failed_count} failed.`);
 }
 function downloadCredentials(){
  if(!result?.imported?.length)return;
  const lines=[["Student ID","Student Name","Roll Number","Temporary Password"],...result.imported.map(s=>[s.student_id,s.full_name,s.roll_number,s.temporary_password])];
  const csv=lines.map(line=>line.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="CampusPulse-student-login-credentials.csv";a.click();URL.revokeObjectURL(url);
 }
 if(!supabase)return <main className="dashboard"><section className="panel">Supabase is not configured.</section></main>;
 if(role!=="admin")return <main className="dashboard"><section className="panel"><h1>Student bulk import</h1><p>{message||"Administrator access required."}</p><Link className="secondary" href="/">Back to portal</Link></section></main>;
 return <main className="dashboard"><CollegeSessionHeader /><div className="dash-wrap"><section className="panel"><p className="eyebrow">BULK ADMISSION</p><h1>Import students from Excel</h1><p className="muted">Upload an Excel workbook. The first worksheet is used. One student account and unique Student ID are created for each valid row.</p><button className="secondary" onClick={downloadTemplate}>Download Excel template</button><label className="form">Excel / CSV file<input type="file" accept=".xlsx,.csv" onChange={e=>{const f=e.target.files?.[0];if(f)void readFile(f);}} /></label><label className="form">Enroll all imported students into<select value={classId} onChange={e=>setClassId(e.target.value)}><option value="">Do not enroll automatically</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}{c.section?" · "+c.section:""} · {c.subject}</option>)}</select></label>{message&&<p className="muted">{message}</p>}{rows.length>0&&<><h2>Preview · {rows.length} rows</h2><div className="table-wrap"><table className="register-table"><thead><tr><th>Name</th><th>Roll no.</th><th>Father</th><th>Mother</th><th>Parent mobile</th></tr></thead><tbody>{rows.slice(0,8).map((r,i)=><tr key={i}><td>{r.full_name||r.name}</td><td>{r.roll_number||r.roll_no}</td><td>{r.father_name}</td><td>{r.mother_name}</td><td>{r.parents_mobile||r.parent_mobile}</td></tr>)}</tbody></table></div><p className="tiny">Showing first 8 rows. Supported columns: {headers.join(", ")}. Date values should use YYYY-MM-DD.</p><button className="primary" disabled={busy} onClick={()=>void importStudents()}>{busy?"Importing…":`Import ${rows.length} students`}</button></>}{result?.imported?.length? <><h2>Student login credentials</h2><p className="muted">Download this file now and share each student's ID and temporary password privately. The temporary passwords are shown only once.</p><button className="primary" onClick={downloadCredentials}>Download login credentials CSV</button></>:null}{result?.failed?.length?<div className="register">{result.failed.map((f,i)=><div key={i}><span>Row {f.row} · {f.full_name||"Student"}</span><b>{f.reason}</b></div>)}</div>:null}</section></div></main>;
}