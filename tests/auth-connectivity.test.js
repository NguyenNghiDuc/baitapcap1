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
 assert.equal(request.options.headers.Authorization,undefined,"a stale app token must not affect password authentication");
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

test("only session-bound endpoints forward Authorization",async()=>{
 for(const [url,method,expected] of [["/api/auth/proxy/user","GET","Bearer test-token"],["/api/auth/proxy/logout","POST","Bearer test-token"],["/api/auth/proxy/signup","POST",undefined],["/api/auth/proxy/token?grant_type=refresh_token","POST",undefined]]){
  let headers;
  const r=await invoke(url,{method,fetch:async(_url,options)=>{headers=options.headers;return new Response("{}",{status:200})}});
  assert.equal(r.status,200);assert.equal(headers.Authorization,expected);
 }
});
function loginFixture({failure,authError,tokenMissing=false}={}){
 const calls=[],submit={disabled:false},status={textContent:""},email={value:""};
 const form={querySelector:sel=>sel===".auth-primary"?submit:null};
 const p={querySelector:sel=>({"#sbLoginForm":form,"#authStatus":status,'[name="email"]':email,".turnstile-slot":null})[sel]|| (sel===".turnstile-slot"?null:{}),querySelectorAll:()=>[]};
 const modal={querySelector:sel=>sel==="#authPane"?p:{}};
 let closed=false;const backdrop={classList:{add(){closed=true},remove(){closed=false}}};
 const verified={id:"verified-uid",email:"student@example.test",user_metadata:{role:"admin"}};
 const session={access_token:"valid-access",refresh_token:"valid-refresh",user:verified};
 const window={SupabaseApp:{config:{},publicConfig:async()=>({supabase:{enabled:true}}),ready:async()=>{},enabled:()=>true,client:{auth:{setSession:async j=>{
  calls.push(["session",j.access_token,j.refresh_token]);if(authError)return {error:authError};return {data:{session,user:verified}};
 }}},sync:async()=>({id:"server-profile",role:"student"})}};
 const API={post:async (url,body,opts)=>{calls.push(["post",url,body.email,body.password,opts.timeout]);if(failure)throw failure;return tokenMissing?{}:session},setToken:t=>calls.push(["token",t])};
 const context={window,API,document:{querySelector:sel=>sel==="#modal"?modal:backdrop},location:{hash:"#home"},FormData:class{[Symbol.iterator](){return [["email"," Student@Example.Test "],["password","ExactPassword!"]][Symbol.iterator]()}},console};
 vm.runInNewContext(read("js/auth/auth-ui.js"),context);
 window.AuthUI.setBridge({setUser:u=>calls.push(["user",u.role])});window.AuthUI.login();
 return {calls,status,submit,get closed(){return closed},run:()=>form.onsubmit({preventDefault(){},currentTarget:form})};
}
test("Supabase login uses the same proxy as signup, normalizes only the email and persists a real SDK session",async()=>{
 const f=loginFixture();await f.run();await Promise.resolve();
 assert.deepEqual(f.calls[0],["post","/api/auth/proxy/token?grant_type=password","student@example.test","ExactPassword!",17000]);
 assert.deepEqual(f.calls[1],["session","valid-access","valid-refresh"]);
 assert.deepEqual(f.calls[2],["token","valid-access"]);
 assert.ok(f.calls.some(x=>x[0]==="user"&&x[1]==="student"));
 assert.ok(!f.calls.some(x=>x[0]==="user"&&x[1]==="admin"));
 assert.equal(f.closed,true);
});
test("invalid credentials are translated and never create a session or close the login form",async()=>{
 const f=loginFixture({failure:Error("Invalid login credentials")});await f.run();
 assert.match(f.status.textContent,/Sai email hoặc mật khẩu/);
 assert.equal(f.calls.length,1);assert.equal(f.closed,false);assert.equal(f.submit.disabled,false);
});
test("a failed SDK session write never marks the profile authenticated",async()=>{
 const f=loginFixture({authError:Error("Invalid session")});await f.run();
 assert.equal(f.calls.length,2);assert.equal(f.closed,false);assert.match(f.status.textContent,/Invalid session/);
});
