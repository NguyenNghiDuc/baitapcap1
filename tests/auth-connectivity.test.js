"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const proxy=require("../routes/supabase-proxy");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const env={SUPABASE_URL:"https://project.example.test",SUPABASE_PUBLISHABLE_KEY:"public-key",SUPABASE_SERVICE_ROLE_KEY:"must-not-leak"};
function invoke(url,opts={}){
 const req={url,method:opts.method||"POST",headers:{"content-type":"application/json",authorization:"Bearer test-token",...(opts.headers||{})}};
 let result;const ctx={env,parseBody:async()=>({email:"student@example.test",password:"example-password"}),rate:()=>true,send:(_,status,data,headers)=>{result={status,data,headers}},upstreamFetch:opts.fetch||(()=>{throw Error("Unexpected upstream call")})};
 return proxy(req,{},new URL(url,"https://app.example.test").pathname,ctx).then(()=>result);
}
test("password authentication forwards to the configured Supabase origin and preserves the response",async()=>{
 let request;
 const r=await invoke("/api/auth/proxy/token?grant_type=password&ignored=https://untrusted.example.test",{fetch:async(url,options)=>{request={url:String(url),options};return new Response(JSON.stringify({access_token:"verified-token",user:{id:"student-uuid"}}),{status:200})}});
 assert.equal(request.url,"https://project.example.test/auth/v1/token?grant_type=password");
 assert.equal(request.options.headers.apikey,"public-key");
 assert.equal(request.options.headers.Authorization,"Bearer test-token");
 assert.ok(!JSON.stringify(request).includes("must-not-leak"));
 assert.equal(request.options.redirect,"error");
 assert.equal(JSON.parse(request.options.body).email,"student@example.test");
 assert.equal(r.status,200);assert.equal(r.data.access_token,"verified-token");assert.match(r.headers["Cache-Control"],/no-store/);
});
test("refresh preserves auth errors; unavailable upstream reports a helpful 503",async()=>{
 const url="/api/auth/proxy/token?grant_type=refresh_token";
 const invalid=await invoke(url,{fetch:async()=>new Response(JSON.stringify({code:"refresh_token_not_found",msg:"Invalid refresh token"}),{status:400})});
 assert.equal(invalid.status,400);assert.equal(invalid.data.code,"refresh_token_not_found");
 const unavailable=await invoke(url,{fetch:async()=>{throw Error("upstream offline")}});
 assert.equal(unavailable.status,503);assert.match(unavailable.data.message,/Supabase/);
});
test("gateway rejects non-allowlisted paths, grants and cross-site calls without contacting Supabase",async()=>{
 let calls=0;const fetch=async()=>{calls++;throw Error("should not reach upstream")};
 assert.equal((await invoke("/api/auth/proxy/admin",{fetch})).status,404);
 assert.equal((await invoke("/api/auth/proxy/token?grant_type=unsupported",{fetch})).status,400);
 assert.equal((await invoke("/api/auth/proxy/token?grant_type=password",{headers:{"sec-fetch-site":"cross-site"},fetch})).status,403);
 assert.equal(calls,0);
});
test("public config failure is not treated as disabled auth; next attempt succeeds through shared proxy",async()=>{
 let calls=0,options;const forwarded=[];
 const window={supabase:{createClient(url,key,opts){options=opts;return {auth:{}}}}};
 const config={supabase:{enabled:true,url:"https://project.example.test",publishableKey:"public-key"}};
 const context={window,URL,Request,AbortController,location:{origin:"https://app.example.test"},fetch:async(url,opts)=>{
  if(url==="/api/public-config"){calls++;if(calls===1)throw new TypeError("Failed to fetch");return {ok:true,json:async()=>config}}
  forwarded.push([url,opts]);return {};
 },document:{},setTimeout,clearTimeout,console};
 vm.runInNewContext(read("js/auth/supabase-client.js"),context);
 await assert.rejects(window.SupabaseApp.ready(),/Failed to fetch/);assert.equal(window.SupabaseApp.enabled(),false);
 await Promise.all([window.SupabaseApp.ready(),window.SupabaseApp.ready()]);
 assert.equal(calls,2);assert.equal(window.SupabaseApp.enabled(),true);
 await options.global.fetch("https://project.example.test/auth/v1/token?grant_type=password",{method:"POST",body:"data"});
 await options.global.fetch("https://project.example.test/storage/v1/object",{method:"GET"});
 assert.equal(forwarded[0][0],"/api/auth/proxy/token?grant_type=password");assert.equal(forwarded[0][1].cache,"no-store");
 assert.equal(forwarded[1][0],"https://project.example.test/storage/v1/object");
});
test("login reads the form before the first await and suppresses repeated submission",async()=>{
 let sent=null;const submit={disabled:false},status={textContent:""},form={querySelector(sel){return sel===".auth-primary"?submit:null}};
 const p={querySelector(sel){if(sel==="#sbLoginForm")return form;if(sel==="#authStatus")return status;if(sel===".turnstile-slot")return null;return {}},querySelectorAll(){return []}};
 const modal={querySelector(sel){return sel==="#authPane"?p:{} }};
 const backdrop={classList:{add(){},remove(){}}};
 const window={SupabaseApp:{config:{},publicConfig:async()=>({supabase:{enabled:false}}),ready:async()=>{},enabled:()=>false}};
 const API={post:async(url,data)=>{assert.equal(url,"/api/login");sent=data;return {token:"legacy-token",user:{name:"Student"}}},setToken(){}};
 const context={window,API,document:{querySelector(sel){return sel==="#modal"?modal:backdrop}},FormData:class{constructor(f){assert.equal(f,form)}[Symbol.iterator](){return [["email","student@example.test"],["password","test-password"]][Symbol.iterator]()}},console};
 vm.runInNewContext(read("js/auth/auth-ui.js"),context);
 window.AuthUI.login();
 const event={preventDefault(){},currentTarget:form};const first=form.onsubmit(event);event.currentTarget=null;
 assert.equal(submit.disabled,true);
 await form.onsubmit({preventDefault(){},currentTarget:form});
 await first;assert.equal(sent.email,"student@example.test");assert.equal(sent.password,"test-password");assert.equal(submit.disabled,false);
});
