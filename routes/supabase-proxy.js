"use strict";
// Forward only the configured project's permitted Supabase Auth REST calls.
// No service-role credential, arbitrary origin, cookie, or upstream redirect is accepted.
const allowed={token:["POST"],user:["GET","PUT"],logout:["POST"],signup:["POST"],recover:["POST"],verify:["POST"],resend:["POST"]};
const noStore={"Cache-Control":"private, no-store","Pragma":"no-cache"};
module.exports=async function handleAuthProxy(req,res,p,{send,parseBody,rate,upstreamFetch=fetch,env=process.env}){
 const fail=(status,code,message)=>send(res,status,{code,msg:message,message,error_description:message},noStore);
 const endpoint=p.slice("/api/auth/proxy/".length);
 if(!Object.hasOwn(allowed,endpoint)||!allowed[endpoint].includes(req.method))return fail(404,"not_found","Đường dẫn xác thực không hợp lệ.");
 if(req.headers["sec-fetch-site"]==="cross-site")return fail(403,"forbidden","Yêu cầu xác thực không hợp lệ.");
 if(rate&&!rate())return fail(429,"over_request_rate_limit","Thao tác quá nhanh. Vui lòng thử lại sau.");
 let origin;
 try{
  const u=new URL(env.SUPABASE_URL||"");
  if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash||!env.SUPABASE_PUBLISHABLE_KEY)throw Error();
  origin=u.origin;
 }catch{return fail(503,"auth_unavailable","Máy chủ xác thực chưa được cấu hình.")}
 const target=new URL("/auth/v1/"+endpoint,origin);
 const incoming=new URL(req.url,"http://localhost");
 for(const key of ["grant_type","redirect_to","scope"]){
  const value=incoming.searchParams.get(key);
  if(value!==null)target.searchParams.set(key,value);
 }
 if(endpoint==="token"&&!["password","refresh_token","pkce"].includes(target.searchParams.get("grant_type")))return fail(400,"validation_failed","Phương thức đăng nhập không được hỗ trợ.");
 const headers={apikey:env.SUPABASE_PUBLISHABLE_KEY,Accept:"application/json"};
 if(["user","logout"].includes(endpoint)&&req.headers.authorization&&/^Bearer [^\s]{1,16384}$/i.test(req.headers.authorization))headers.Authorization=req.headers.authorization;
 if(req.headers["x-supabase-api-version"]==="2024-01-01")headers["X-Supabase-Api-Version"]="2024-01-01";
 let body;
 if(req.method!=="GET"&&endpoint!=="logout"){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"]||""))return fail(415,"validation_failed","Dữ liệu xác thực phải là JSON.");
  try{body=JSON.stringify(await parseBody(req));if(!body||body.length>65536)return fail(413,"validation_failed","Dữ liệu xác thực quá lớn.")}catch{return fail(400,"validation_failed","Dữ liệu xác thực không hợp lệ.")}
  headers["Content-Type"]="application/json";
 }
 try{
  const r=await upstreamFetch(target,{method:req.method,headers,body,redirect:"error",signal:AbortSignal.timeout(15000)});
  if(r.status===204){res.writeHead(204,noStore);return res.end()}
  // Auth responses are JSON. Preserve status and API error codes for the SDK.
  const data=await r.json();
  return send(res,r.status,data,noStore);
 }catch{return fail(503,"auth_unavailable","Không kết nối được máy chủ Supabase. Vui lòng thử lại sau.")}
};
