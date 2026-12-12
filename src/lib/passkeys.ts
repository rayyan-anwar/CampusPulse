"use client";

type JsonCredential = Record<string, unknown>;
const toBase64Url=(buffer:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const fromBase64Url=(value:string)=>{const base=value.replace(/-/g,"+").replace(/_/g,"/");const binary=atob(base+"=".repeat((4-base.length%4)%4));return Uint8Array.from(binary,c=>c.charCodeAt(0));};
export async function createDevicePasskey(options:JsonCredential){
 if(!window.PublicKeyCredential||!navigator.credentials)throw new Error("This browser or device does not support passkeys.");
 const publicKey={...options,challenge:fromBase64Url(String(options.challenge)),user:{...(options.user as Record<string,unknown>),id:fromBase64Url(String((options.user as Record<string,unknown>).id))},excludeCredentials:((options.excludeCredentials??[]) as Record<string,unknown>[]).map(item=>({...item,id:fromBase64Url(String(item.id))}))} as unknown as PublicKeyCredentialCreationOptions;
 const credential=await navigator.credentials.create({publicKey}) as PublicKeyCredential|null;
 if(!credential)throw new Error("Passkey registration was cancelled.");
 const response=credential.response as AuthenticatorAttestationResponse;
 return {id:credential.id,rawId:toBase64Url(credential.rawId),type:credential.type,response:{clientDataJSON:toBase64Url(response.clientDataJSON),attestationObject:toBase64Url(response.attestationObject),transports:typeof response.getTransports==="function"?response.getTransports():[]},clientExtensionResults:credential.getClientExtensionResults()};
}
export async function useDevicePasskey(options:JsonCredential){
 if(!window.PublicKeyCredential||!navigator.credentials)throw new Error("This browser or device does not support passkeys.");
 const publicKey={...options,challenge:fromBase64Url(String(options.challenge)),allowCredentials:((options.allowCredentials??[]) as Record<string,unknown>[]).map(item=>({...item,id:fromBase64Url(String(item.id))}))} as unknown as PublicKeyCredentialRequestOptions;
 const credential=await navigator.credentials.get({publicKey}) as PublicKeyCredential|null;
 if(!credential)throw new Error("Passkey sign-in was cancelled.");
 const response=credential.response as AuthenticatorAssertionResponse;
 return {id:credential.id,rawId:toBase64Url(credential.rawId),type:credential.type,response:{clientDataJSON:toBase64Url(response.clientDataJSON),authenticatorData:toBase64Url(response.authenticatorData),signature:toBase64Url(response.signature),userHandle:response.userHandle?toBase64Url(response.userHandle):null},clientExtensionResults:credential.getClientExtensionResults()};
}
