import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const allowedOrigin=Deno.env.get("CAMPUSPULSE_APP_ORIGIN")??"https://campuspulse-rayyan-c818.vercel.app";
const cors={"Access-Control-Allow-Origin":allowedOrigin,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{...cors,"Content-Type":"application/json"}});
const clean=(v:unknown)=>String(v??"").trim();
const temporaryPassword=()=>{const chars="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";const bytes=crypto.getRandomValues(new Uint8Array(24));return Array.from(bytes,b=>chars[b%chars.length]).join("")+"aA7!";};
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 try{
  const authorization=req.headers.get("Authorization")??"";
  if(!authorization.startsWith("Bearer "))return json({error:"Administrator sign-in required."},401);
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const {data:auth,error:authError}=await caller.auth.getUser(authorization.slice(7));
  if(authError||!auth.user)return json({error:"Invalid session. Sign in again."},401);
  const {data:adminProfile,error:profileError}=await caller.from("profiles").select("id,role,college_id").eq("id",auth.user.id).single();
  if(profileError||adminProfile?.role!=="admin")return json({error:"Administrator access required."},403);
  const body=await req.json(), rows=body?.rows;
  if(!Array.isArray(rows)||rows.length<1||rows.length>200)return json({error:"Provide 1 to 200 accounts per batch."},400);
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const created:{full_name:string;email:string;role:string;student_id:string|null;temporary_password:string}[]=[];
  const failed:{row:number;email:string;reason:string}[]=[];
  for(let i=0;i<rows.length;i++){
   const raw=rows[i] as Record<string,unknown>;
   const fullName=clean(raw.full_name??raw.name),email=clean(raw.email).toLowerCase(),role=clean(raw.role??body.default_role).toLowerCase();
   const roll=clean(raw.roll_number??raw.roll_no),father=clean(raw.father_name),mother=clean(raw.mother_name),mobile=clean(raw.parents_mobile??raw.parent_mobile),address=clean(raw.address);
   if(fullName.length<2||fullName.length>120||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||(role!=="student"&&role!=="teacher")){failed.push({row:i+2,email,reason:"Name (2–120 characters), valid email and Student/Teacher role are required."});continue;}
   if(roll.length>50||father.length>120||mother.length>120||mobile.length>18||address.length>500){failed.push({row:i+2,email,reason:"One or more profile fields exceed the allowed length."});continue;}
   if(role==="student"&&!roll){failed.push({row:i+2,email,reason:"Student roll number is required."});continue;}
   if(mobile&&!/^[+\d][\d\s()-]{7,17}$/.test(mobile)){failed.push({row:i+2,email,reason:"Parent mobile number format is invalid."});continue;}
   if(role==="student"){
    const {data:duplicate,error:duplicateError}=await admin.from("profiles").select("id").eq("college_id",adminProfile.college_id).eq("roll_number",roll).maybeSingle();
    if(duplicateError){failed.push({row:i+2,email,reason:duplicateError.message});continue;}
    if(duplicate){failed.push({row:i+2,email,reason:"This roll number already exists in the college."});continue;}
   }
   const temp=temporaryPassword();
   let createdUserId:string|null=null;
   try{
    const {data:userData,error:createError}=await admin.auth.admin.createUser({email,password:temp,email_confirm:true,user_metadata:{full_name:fullName},app_metadata:{campuspulse_college_id:adminProfile.college_id,campuspulse_role:role}});
    if(createError||!userData.user)throw new Error(createError?.message??"Account creation failed.");
    const id=userData.user.id;createdUserId=id;
    const {data:profile,error:readError}=await admin.from("profiles").select("student_id,college_id,role").eq("id",id).single();
    if(readError||profile?.college_id!==adminProfile.college_id||profile?.role!==role)throw new Error(readError?.message??"Account was not assigned to the correct college and role.");
    if(role==="student"){
      const {error:updateError}=await admin.from("profiles").update({roll_number:roll}).eq("id",id).eq("college_id",adminProfile.college_id);
      if(updateError)throw new Error(updateError.message);
      const {error:detailError}=await admin.from("student_private_details").upsert({student_id:id,father_name:father||null,mother_name:mother||null,parents_mobile:mobile||null,address:address||null},{onConflict:"student_id"});
      if(detailError)throw new Error(detailError.message);
    }
    const {error:auditError}=await admin.from("audit_log").insert({actor_id:adminProfile.id,action:"member_account_created",entity_id:id,details:{role,email,source:"admin_member_manager"}});
    if(auditError)throw new Error("Account audit record could not be saved: "+auditError.message);
    created.push({full_name:fullName,email,role,student_id:profile.student_id??null,temporary_password:temp});
   }catch(error){if(createdUserId)await admin.auth.admin.deleteUser(createdUserId);failed.push({row:i+2,email,reason:error instanceof Error?error.message:"Account creation failed."});}
  }
  return json({created,failed,created_count:created.length,failed_count:failed.length});
 }catch(error){return json({error:error instanceof Error?error.message:"Unexpected account provisioning error."},500);}
});
