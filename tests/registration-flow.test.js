"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../js/auth/auth-ui.js"),"utf8");
function fixture({enabled=true,post,configuredCaptcha=false}={}){
 const data={name:"Học sinh thử",email:" student@example.test ",password:"Strong123!",role:"student",grade:"4"};
 const calls=[],panes=[];let pane,hidden=true;
 const makePane=()=>{
  const submit={disabled:false},status={textContent:""},email={value:""},captchaToken={value:configuredCaptcha?"challenge-token":""};
  const form={isConnected:true,querySelector:sel=>sel===".auth-primary"?submit:sel.includes("cf-turnstile")?captchaToken:null};
  const nodes={"#sbRegisterForm":form,"#sbLoginForm":form,"#regPassword":{value:data.password},".password-meter":{children:[]},"#authStatus":status,'[name="email"]':email};
  const p={form,submit,status,email,innerHTML:"",querySelector:sel=>nodes[sel]|| (sel===".turnstile-slot"?null:{}),querySelectorAll:()=>[]};
  panes.push(p);return p;
 };
 const modal={set innerHTML(_){if(pane)pane.form.isConnected=false;pane=makePane()},querySelector:sel=>sel==="#authPane"?pane:{}};
 const backdrop={classList:{add(){hidden=true},remove(){hidden=false},contains(){return hidden}}};
 const config={supabase:{enabled},appUrl:"https://app.example.test/",captcha:configuredCaptcha?{siteKey:"site-key"}:{}};
 const sb={publicConfig:async()=>config,ready(){throw Error("Registration must not await SDK")},sync(){throw Error("Registration must not sync a session")}};
 const window={SupabaseApp:sb};const api={async post(url,body,opts){calls.push({url,body:JSON.parse(JSON.stringify(body)),opts});return post?post(url,body,opts):{user:{id:"new-user"},access_token:"unused"}},setToken(){throw Error("Registration must not log in automatically")}};
 vm.runInNewContext(source,{window,API:api,document:{querySelector:sel=>sel==="#modal"?modal:backdrop},location:{origin:"https://app.example.test"},FormData:class{[Symbol.iterator](){return Object.entries(data)[Symbol.iterator]()}},console});
 window.AuthUI.register();
 const submit=()=>pane.form.onsubmit({preventDefault(){},currentTarget:pane.form});
 return {window,submit,calls,panes,get pane(){return pane},get hidden(){return hidden}};
}
test("successful Supabase signup immediately opens login, prefills email and never stores the returned session",async()=>{
 const f=fixture();await f.submit();
 assert.equal(f.calls.length,1);assert.match(f.calls[0].url,/^\/api\/auth\/proxy\/signup\?redirect_to=/);
 assert.equal(f.calls[0].body.email,"student@example.test");assert.equal(f.calls[0].body.data.grade,4);
 assert.equal(f.calls[0].opts.retries,0);assert.match(f.pane.innerHTML,/sbLoginForm/);
 assert.equal(f.pane.email.value,"student@example.test");assert.match(f.pane.status.textContent,/Đăng ký thành công/);assert.equal(f.hidden,false);
});
test("email verification remains required when provider returns only a user; login is shown without a session",async()=>{
 const f=fixture({post:async()=>({id:"new-user"})});await f.submit();
 assert.match(f.pane.innerHTML,/sbLoginForm/);assert.match(f.pane.status.textContent,/xác minh/);assert.equal(f.pane.email.value,"student@example.test");
});
test("local fallback also switches without an artificial wait",async()=>{
 const f=fixture({enabled:false,post:async()=>({user:{id:"local"}})});await f.submit();
 assert.equal(f.calls[0].url,"/api/register");assert.match(f.pane.innerHTML,/sbLoginForm/);
});
test("network or validation failure never shows false success; repeat clicks are suppressed",async()=>{
 let reject;const f=fixture({post:()=>new Promise((_,no)=>{reject=no})});
 const first=f.submit();await new Promise(r=>setImmediate(r));assert.equal(f.pane.submit.disabled,true);
 await f.submit();assert.equal(f.calls.length,1);
 reject(Object.assign(Error("Email đã tồn tại"),{status:400}));await first;
 assert.match(f.pane.innerHTML,/sbRegisterForm/);assert.match(f.pane.status.textContent,/Email đã tồn tại/);assert.equal(f.pane.submit.disabled,false);
});
test("late signup acknowledgement never hijacks a different form the user has opened",async()=>{
 let resolve;const f=fixture({post:()=>new Promise(r=>{resolve=r})});
 const first=f.submit();await new Promise(r=>setImmediate(r));f.window.AuthUI.forgot();
 resolve({id:"new-user"});await first;
 assert.match(f.pane.innerHTML,/sbForgot/);
});
test("configured CAPTCHA still requires verification and forwards its token to the auth provider",async()=>{
 const f=fixture({configuredCaptcha:true,post:async url=>url==="/api/captcha/verify"?{ok:true}:{id:"new-user"}});await f.submit();
 assert.equal(f.calls[0].url,"/api/captcha/verify");assert.equal(f.calls[1].body.gotrue_meta_security.captcha_token,"challenge-token");assert.match(f.pane.innerHTML,/sbLoginForm/);
});
