// Backcountry Pursuit draft API. No online data is accessible until every
// binding and identity setting is installed by the owner. No publish endpoint.
const MAX_BYTES=18_000_000;
const DRAFT_KEY="backcountry-pursuit:editor:draft:v1";
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store, private","x-content-type-options":"nosniff"}});
const fail=(message,status)=>json({error:message},status);
export function configured(env){
  return !!(env.EDITOR_DRAFTS&&typeof env.EDITOR_DRAFTS.get==="function"&&typeof env.EDITOR_DRAFTS.put==="function"&&/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/i.test(env.EDITOR_ACCESS_TEAM||"")&&/^[a-f0-9]{64}$/i.test(env.EDITOR_ACCESS_AUD||"")&&typeof env.EDITOR_OWNER_EMAIL==="string"&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.EDITOR_OWNER_EMAIL))
}
function decodePart(s){const pad=s.replaceAll("-","+").replaceAll("_","/").padEnd(Math.ceil(s.length/4)*4,"=");return Uint8Array.from(atob(pad),c=>c.charCodeAt(0))}
function decodeJson(s){return JSON.parse(new TextDecoder().decode(decodePart(s)))}
export async function verifiedOwner(request,env,keyFetch=fetch){
  const token=request.headers.get("CF-Access-Jwt-Assertion");if(!token||token.length>16000)return false;
  try{
    const parts=token.split(".");if(parts.length!==3)return false;
    const [h,p,s]=parts,header=decodeJson(h),claims=decodeJson(p),now=Math.floor(Date.now()/1000);
    if(header.alg!=="RS256"||!header.kid||typeof header.kid!=="string"||claims.iss!==env.EDITOR_ACCESS_TEAM||!Array.isArray(claims.aud)||!claims.aud.includes(env.EDITOR_ACCESS_AUD)||!Number.isFinite(claims.exp)||claims.exp<=now||("nbf" in claims&&(!Number.isFinite(claims.nbf)||claims.nbf>now+30))||("iat" in claims&&(!Number.isFinite(claims.iat)||claims.iat>now+30))||typeof claims.email!=="string"||claims.email.toLowerCase()!==env.EDITOR_OWNER_EMAIL.toLowerCase()||typeof claims.sub!=="string"||!claims.sub)return false;
    const resp=await keyFetch(env.EDITOR_ACCESS_TEAM+"/cdn-cgi/access/certs",{redirect:"error"});if(!resp.ok)return false;
    const {keys}=await resp.json();const jwk=Array.isArray(keys)?keys.find(k=>k.kid===header.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")):null;if(!jwk)return false;
    const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decodePart(s),new TextEncoder().encode(h+"."+p))
  }catch{return false}
}
async function boundedJson(request){if(Number(request.headers.get("content-length")||0)>MAX_BYTES)throw Error("Draft is too large.");const reader=request.body?.getReader();if(!reader)throw Error("Missing draft.");let count=0,chunks=[];while(true){let {value,done}=await reader.read();if(done)break;count+=value.byteLength;if(count>MAX_BYTES){await reader.cancel();throw Error("Draft is too large.")}chunks.push(value)}const all=new Uint8Array(count);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length}return JSON.parse(new TextDecoder().decode(all))}
function draftShape(d){return d&&d.version===1&&d.pages&&typeof d.pages==="object"&&!Array.isArray(d.pages)&&Object.keys(d.pages).length<=150&&Array.isArray(d.stories)&&d.stories.length<=100&&(!d.media||(Array.isArray(d.media)&&d.media.length<=120))}
async function readDraft(env){return await env.EDITOR_DRAFTS.get(DRAFT_KEY,{type:"json"})}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(!url.pathname.startsWith("/api/editor/"))return env.ASSETS.fetch(request);
    if(!["/api/editor/status","/api/editor/draft"].includes(url.pathname))return fail("Not found.",404);
    if(!configured(env)){return url.pathname.endsWith("/status")&&request.method==="GET"?json({enabled:false}):fail("Online storage is not configured.",503)}
    if(!await verifiedOwner(request,env))return fail("Owner sign-in required.",403);
    try{
      if(request.method==="GET"){
        const record=await readDraft(env);
        if(url.pathname.endsWith("/status"))return json({enabled:true,revision:record?.revision??null});
        return json({draft:record?.draft??null,revision:record?.revision??null});
      }
      if(request.method==="PUT"&&url.pathname.endsWith("/draft")){
        if(request.headers.get("origin")!==url.origin||request.headers.get("sec-fetch-site")==="cross-site")return fail("Cross-site write blocked.",403);
        if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return fail("Use JSON.",415);
        let incoming;try{incoming=await boundedJson(request)}catch{return fail("Invalid or oversized draft.",400)}
        if(!draftShape(incoming?.draft)||!(incoming.revision===null||typeof incoming.revision==="string"))return fail("Invalid draft format.",400);
        const previous=await readDraft(env);if((previous?.revision??null)!==incoming.revision)return fail("The online draft changed. Load it before saving again.",409);
        const revision=crypto.randomUUID();
        await env.EDITOR_DRAFTS.put(DRAFT_KEY,JSON.stringify({revision,savedAt:new Date().toISOString(),draft:incoming.draft}));
        return json({revision});
      }
      return fail("Method not allowed.",405);
    }catch{return fail("Private storage is temporarily unavailable.",503)}
  }
};
