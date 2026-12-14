import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from "npm:@simplewebauthn/server@13.2.2";

const isAllowedOrigin=(value:string)=>{
 try{
  const parsed=new URL(value),host=parsed.hostname;
  const configured=(Deno.env.get("PASSKEY_ALLOWED_ORIGINS")??"").split(",").map(item=>item.trim()).filter(Boolean);
  const explicitlyAllowed=configured.includes(value);
  const campusPreview=host==="campuspulse-rayyan-c818.vercel.app"||/^campuspulse-[a-z0-9-]+-rayyan-c818\\.vercel\\.app$/.test(host);
  const local=host==="localhost"||host==="127.0.0.1";
  return (parsed.protocol==="https:"&&(campusPreview||explicitlyAllowed))||(local&&parsed.protocol==="http:");
 }catch{return false;}
};
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes));
const unb64=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const normalize=(value:string)=>/^CP/i.test(value.trim())?value.trim().toUpperCase():value.trim().toLowerCase();
Deno.serve(async req=>{
 const requestOrigin=req.headers.get("Origin")??"";
 const allowed=isAllowedOrigin(requestOrigin);
 const cors=allowed?{"Access-Control-Allow-Origin":requestOrigin,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}:{};
 const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{...cors,"Content-Type":"application/json"}});
 if(req.method==="OPTIONS")return new Response(allowed?"ok":"Origin not allowed",{status:allowed?200:403,headers:cors});
 if(!allowed)return new Response(JSON.stringify({error:"This CampusPulse domain is not authorized for passkey access."}),{status:403,headers:{"Content-Type":"application/json"}});
 if(req.method!=="POST")return json({error:"POST required"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const origin=requestOrigin,rpID=new URL(requestOrigin).hostname;
  const service=createClient(url,serviceKey,{auth:{persistSession:false}});
  const body=await req.json(),action=String(body.action??"");
  const authorization=req.headers.get("Authorization")??"";
  let currentUser:null|{id:string;email?:string} = null;
  if(authorization.startsWith("Bearer ")){
   const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
   const {data,error}=await caller.auth.getUser(authorization.slice(7));
   if(!error&&data.user)currentUser={id:data.user.id,email:data.user.email};
  }
  if(action==="start-registration"){
   if(!currentUser)return json({error:"Sign in with your password before enabling a passkey."},401);
   const now=new Date().toISOString();
   await service.from("passkey_challenges").delete().lt("expires_at",now);
   const {count:activeChallenges,error:limitError}=await service.from("passkey_challenges").select("id",{count:"exact",head:true}).eq("user_id",currentUser.id).eq("purpose","registration").gt("expires_at",now);
   if(limitError)return json({error:"Unable to start passkey setup."},500);
   if((activeChallenges??0)>=5)return json({error:"Too many setup attempts. Wait five minutes and try again."},429);
   const {data:profile,error:profileError}=await service.from("profiles").select("full_name,student_id").eq("id",currentUser.id).single();
   if(profileError||!currentUser.email)return json({error:"Unable to load your college account."},400);
   const {data:existing}=await service.from("passkey_credentials").select("credential_id,transports").eq("user_id",currentUser.id);
   const options=await generateRegistrationOptions({rpName:"CampusPulse",rpID,userName:currentUser.email,userDisplayName:profile.full_name||currentUser.email,userID:new TextEncoder().encode(currentUser.id),attestationType:"none",authenticatorSelection:{authenticatorAttachment:"platform",residentKey:"preferred",userVerification:"required"},excludeCredentials:(existing??[]).map(row=>({id:row.credential_id,transports:row.transports}))});
   const {data:challenge,error}=await service.from("passkey_challenges").insert({challenge:options.challenge,user_id:currentUser.id,purpose:"registration"}).select("id").single();
   if(error)return json({error:"Unable to start passkey setup."},500);
   return json({options,challenge_id:challenge.id});
  }
  if(action==="verify-registration"){
   if(!currentUser)return json({error:"Sign in again to finish passkey setup."},401);
   const {data:challenge}=await service.from("passkey_challenges").delete().eq("id",body.challenge_id).eq("user_id",currentUser.id).eq("purpose","registration").gt("expires_at",new Date().toISOString()).select("*").maybeSingle();
   if(!challenge)return json({error:"Passkey setup expired or already used. Please try again."},400);
   const verification=await verifyRegistrationResponse({response:body.credential,expectedChallenge:challenge.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true});
   if(!verification.verified||!verification.registrationInfo)return json({error:"Device verification failed."},400);
   const info=verification.registrationInfo;
   const credential=info.credential;
   const {data:profile}=await service.from("profiles").select("student_id").eq("id",currentUser.id).single();
   const identifiers=[currentUser.email?.toLowerCase(),profile?.student_id?.toUpperCase()].filter(Boolean);
   const {error}=await service.from("passkey_credentials").insert({credential_id:credential.id,user_id:currentUser.id,public_key:b64(credential.publicKey),counter:credential.counter,transports:credential.transports??[],login_identifiers:identifiers,device_type:info.credentialDeviceType,backed_up:info.credentialBackedUp});
   if(error)return json({error:error.code==="23505"?"This passkey is already registered.": "Unable to save this passkey."},400);
   return json({verified:true});
  }
  if(action==="start-authentication"){
   const identifier=normalize(String(body.identifier??""));
   if(!identifier||identifier.length>254)return json({error:"Enter your college email or Student ID first."},400);
   const now=new Date().toISOString();
   await service.from("passkey_challenges").delete().lt("expires_at",now);
   const {count:activeChallenges,error:limitError}=await service.from("passkey_challenges").select("id",{count:"exact",head:true}).eq("purpose","authentication").eq("login_identifier",identifier).gt("expires_at",now);
   if(limitError)return json({error:"Unable to start secure sign-in."},500);
   if((activeChallenges??0)>=5)return json({error:"Too many sign-in attempts. Wait five minutes and try again."},429);
   const {data:credentials}=await service.from("passkey_credentials").select("credential_id,transports").contains("login_identifiers",[identifier]).limit(10);
   if(!credentials?.length)return json({error:"Unable to sign in with that identifier. Use your password or check the account details."},401);
   const options=await generateAuthenticationOptions({rpID,userVerification:"required",allowCredentials:credentials.map(row=>({id:row.credential_id,transports:row.transports}))});
   const {data:challenge,error}=await service.from("passkey_challenges").insert({challenge:options.challenge,login_identifier:identifier,purpose:"authentication"}).select("id").single();
   if(error)return json({error:"Unable to start fingerprint sign-in."},500);
   return json({options,challenge_id:challenge.id});
  }
  if(action==="verify-authentication"){
   const {data:challenge}=await service.from("passkey_challenges").delete().eq("id",body.challenge_id).eq("purpose","authentication").gt("expires_at",new Date().toISOString()).select("*").maybeSingle();
   if(!challenge)return json({error:"Sign-in request expired or already used. Please try again."},400);
   const {data:stored}=await service.from("passkey_credentials").select("*").eq("credential_id",body.credential?.id).contains("login_identifiers",[challenge.login_identifier]).maybeSingle();
   if(!stored){await service.from("passkey_challenges").delete().eq("id",challenge.id);return json({error:"This device passkey is not registered for the account."},401);}
   let verification;
   try{verification=await verifyAuthenticationResponse({response:body.credential,expectedChallenge:challenge.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,credential:{id:stored.credential_id,publicKey:unb64(stored.public_key),counter:Number(stored.counter),transports:stored.transports}});}
   catch{await service.from("passkey_challenges").delete().eq("id",challenge.id);return json({error:"Fingerprint/passkey verification failed."},401);}
   if(!verification.verified){await service.from("passkey_challenges").delete().eq("id",challenge.id);return json({error:"Fingerprint/passkey verification failed."},401);}
   await service.from("passkey_credentials").update({counter:verification.authenticationInfo.newCounter,last_used_at:new Date().toISOString()}).eq("credential_id",stored.credential_id);
   const {data:userData,error:userError}=await service.auth.admin.getUserById(stored.user_id);
   if(userError||!userData.user?.email)return json({error:"Unable to verify the college account."},401);
   const {data:link,error:linkError}=await service.auth.admin.generateLink({type:"magiclink",email:userData.user.email});
   const tokenHash=link?.properties?.hashed_token;
   if(linkError||!tokenHash)return json({error:"Secure sign-in could not be completed. Use your password instead."},500);
   return json({verified:true,token_hash:tokenHash});
  }
  if(action==="list"){
   if(!currentUser)return json({error:"Sign in required."},401);
   const {data,error}=await service.from("passkey_credentials").select("credential_id,device_type,backed_up,created_at,last_used_at").eq("user_id",currentUser.id).order("created_at",{ascending:false});
   if(error)return json({error:"Unable to load registered devices."},500);
   return json({passkeys:(data??[]).map((item,index)=>({...item,label:"Passkey "+(index+1)}))});
  }
  if(action==="delete"){
   if(!currentUser)return json({error:"Sign in required."},401);
   const {error}=await service.rpc("delete_passkey_credential",{p_user_id:currentUser.id,p_credential_id:String(body.credential_id??"")});
   if(error){
    if(error.message.includes("last passkey"))return json({error:"Add another passkey or keep password recovery enabled before removing this device."},409);
    if(error.message.includes("not found"))return json({error:"Passkey not found for this account."},404);
    return json({error:"Unable to remove this passkey."},500);
   }
   return json({deleted:true});
  }
  return json({error:"Unsupported passkey action."},400);
 }catch(error){
  console.error("Passkey operation failed",error);
  return json({error:"Passkey operation failed. Use password sign-in or try again."},500);
 }
});
