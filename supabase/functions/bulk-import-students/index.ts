import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const allowedOrigin=Deno.env.get("CAMPUSPULSE_APP_ORIGIN")??"https://campuspulse-rayyan-c818.vercel.app";
const cors={"Access-Control-Allow-Origin":allowedOrigin,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{...cors,"Content-Type":"application/json"}});
const clean=(v:unknown)=>String(v??"").trim();
const password=()=>{const chars="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";const bytes=crypto.getRandomValues(new Uint8Array(20));return Array.from(bytes,b=>chars[b%chars.length]).join("")+"aA7!";};
const validDate=(s:string)=>!s||(/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s)));
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 try{
  const authorization=req.headers.get("Authorization")??"";
  if(!authorization.startsWith("Bearer "))return json({error:"Administrator sign-in required."},401);
  const url=Deno.env.get("SUPABASE_URL")!,anonKey=Deno.env.get("SUPABASE_ANON_KEY")!,serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const caller=createClient(url,anonKey,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const {data:auth,error:authError}=await caller.auth.getUser(authorization.slice(7));
  if(authError||!auth.user)return json({error:"Invalid session. Sign in again."},401);
  const {data:profile,error:profileError}=await caller.from("profiles").select("id,role,college_id").eq("id",auth.user.id).single();
  if(profileError||profile?.role!=="admin")return json({error:"Administrator access required."},403);
  const payload=await req.json(),rows=payload?.rows;
  if(!Array.isArray(rows)||rows.length<1||rows.length>200)return json({error:"Upload 1 to 200 student rows per batch."},400);
  const admin=createClient(url,serviceKey,{auth:{persistSession:false}});
  const classId=payload.class_id?String(payload.class_id):null;
  if(classId){const {data:cl}=await admin.from("classes").select("id,college_id").eq("id",classId).maybeSingle();if(!cl||cl.college_id!==profile.college_id)return json({error:"Selected class does not belong to this college."},400);}
  const seen=new Set<string>(),valid:Record<string,string|number>[]=[];
  const failed:{row:number;full_name:string;reason:string}[]=[];
  rows.forEach((raw:Record<string,unknown>,i:number)=>{
   const item={full_name:clean(raw.full_name??raw.name),roll_number:clean(raw.roll_number??raw.roll_no),father_name:clean(raw.father_name),mother_name:clean(raw.mother_name),parents_mobile:clean(raw.parents_mobile??raw.parent_mobile),address:clean(raw.address),date_of_birth:clean(raw.date_of_birth??raw.dob),admission_date:clean(raw.admission_date)};
   let reason="";
   if(item.full_name.length<2||item.full_name.length>120)reason="Full name must contain 2 to 120 characters.";
   else if(!item.roll_number||item.roll_number.length>50)reason="Roll number is required and must be at most 50 characters.";
   else if(item.father_name.length>120||item.mother_name.length>120||item.parents_mobile.length>18||item.address.length>500)reason="One or more profile fields exceed the allowed length.";
   else if(seen.has(item.roll_number.toLowerCase()))reason="Duplicate roll number in this file.";
   else if(item.parents_mobile&&!/^[+\d][\d\s()-]{7,17}$/.test(item.parents_mobile))reason="Parent mobile number format is invalid.";
   else if(!validDate(item.date_of_birth)||!validDate(item.admission_date))reason="Dates must use YYYY-MM-DD.";
   if(reason)failed.push({row:i+2,full_name:item.full_name,reason});else{seen.add(item.roll_number.toLowerCase());valid.push({...item,__row:i+2});}
  });
  if(valid.length){
   const {data:existing}=await admin.from("profiles").select("roll_number").eq("college_id",profile.college_id).in("roll_number",valid.map(x=>String(x.roll_number)));
   const rolls=new Set((existing??[]).map((x:{roll_number:string|null})=>(x.roll_number??"").toLowerCase()));
   for(let i=valid.length-1;i>=0;i--){if(rolls.has(String(valid[i].roll_number).toLowerCase())){failed.push({row:Number(valid[i].__row),full_name:String(valid[i].full_name),reason:"Roll number already exists in this college."});valid.splice(i,1);}}
  }
  const imported:{student_id:string;full_name:string;roll_number:string;temporary_password:string}[]=[];
  for(const item of valid){
   let userId:string|undefined;
   try{
    const temp=password(),email="cp-"+crypto.randomUUID()+"@login.campuspulse.invalid";
    const {data:created,error:createError}=await admin.auth.admin.createUser({email,password:temp,email_confirm:true,user_metadata:{full_name:item.full_name},app_metadata:{campuspulse_college_id:profile.college_id,campuspulse_role:"student"}});
    if(createError||!created.user)throw new Error(createError?.message??"Could not create student account.");
    userId=created.user.id;
    const {data:student,error:studentError}=await admin.from("profiles").select("student_id").eq("id",userId).eq("college_id",profile.college_id).single();
    if(studentError||!student?.student_id)throw new Error(studentError?.message??"Automatic Student ID assignment failed.");
    const {error:rollError}=await admin.from("profiles").update({roll_number:item.roll_number}).eq("id",userId).eq("college_id",profile.college_id);
    if(rollError)throw new Error(rollError.message);
    const {error:detailsError}=await admin.from("student_private_details").upsert({student_id:userId,father_name:item.father_name||null,mother_name:item.mother_name||null,parents_mobile:item.parents_mobile||null,address:item.address||null,date_of_birth:item.date_of_birth||null,admission_date:item.admission_date||null},{onConflict:"student_id"});
    if(detailsError)throw new Error(detailsError.message);
    if(classId){const {error:enrollError}=await caller.rpc("admin_enroll_student",{p_class_id:classId,p_student_id:userId});if(enrollError)throw new Error(enrollError.message);}
    await admin.from("audit_log").insert({actor_id:profile.id,action:"student_bulk_imported",entity_id:userId,details:{roll_number:item.roll_number,source:"excel_import"}});
    imported.push({student_id:student.student_id,full_name:String(item.full_name),roll_number:String(item.roll_number),temporary_password:temp});
   }catch(error){
    if(userId)await admin.auth.admin.deleteUser(userId);
    failed.push({row:Number(item.__row),full_name:String(item.full_name),reason:error instanceof Error?error.message:"Import failed."});
   }
  }
  return json({imported,failed,imported_count:imported.length,failed_count:failed.length});
 }catch(error){return json({error:error instanceof Error?error.message:"Unexpected import error."},500);}
});