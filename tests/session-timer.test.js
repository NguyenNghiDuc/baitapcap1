"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
function storage(initial={}){
 const m=new Map(Object.entries(initial));return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};
}
test("exam clock uses the original start even after reload and fires expiry only once",()=>{
 let now=61000,seq=0;const intervals=new Map(),store=storage();
 const context={window:{},sessionStorage:store,Date:{now:()=>now},document:{addEventListener(){},removeEventListener(){},title:""},setInterval(fn){intervals.set(++seq,fn);return seq},clearInterval(id){intervals.delete(id)}};
 vm.runInNewContext(read("js/student/exam-proctor.js"),context);
 const p=context.window.StudentExamProctor,el={};let submits=0;
 p.start(2,1000);p.attach(el,()=>submits++);assert.equal(p.remaining(),60);assert.match(el.textContent,/1:00/);
 p.start(2,1000);assert.equal(p.remaining(),60);
 now=121000;for(const fn of [...intervals.values()])fn();assert.equal(submits,1);assert.equal(intervals.size,0);
 // Reload after the deadline is not a new minute.
 p.start(2,1000);p.attach(el,()=>submits++);assert.equal(submits,2);assert.equal(intervals.size,0);assert.match(el.textContent,/0:00/);
});
test("a missing SDK session does not erase the existing same-origin token",async()=>{
 const window={supabase:{createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session:null}})}})},__btPublicConfigPromise:Promise.resolve({supabase:{enabled:true,url:"https://example.test",publishableKey:"public"}})};
 const API={token:"existing-token",setToken(t){this.token=t}};
 vm.runInNewContext(read("js/auth/supabase-client.js"),{window,API,setTimeout,clearTimeout,console,document:{}});
 await window.SupabaseApp.init(()=>{});assert.equal(API.token,"existing-token");
});
test("exam gate retains credentials on temporary failure, then verifies same account once network recovers",async()=>{
 let fail=true;const session={access_token:"valid",user:{id:"auth-1"}},API={token:"valid",setToken(t){this.token=t},async get(){if(fail)throw Object.assign(Error("offline"),{status:503});return {user:{id:"student-1",role:"student"}}}};
 const window={SupabaseApp:{ready:async()=>{},session:async()=>session},API};
 vm.runInNewContext(read("js/exams/require-account.js"),{window,console});
 const gate=window.ExamAccountGate;
 assert.equal(await gate.check(),false);assert.equal(gate.reason,"network");assert.equal(API.token,"valid");
 fail=false;assert.equal(await gate.check(),true);assert.equal(gate.account.id,"student-1");assert.equal(gate.ownerUid,"auth-1");
 API.get=async()=>{throw Object.assign(Error("locked"),{status:423})};
 assert.equal(await gate.check(),false);assert.equal(gate.reason,"locked");assert.equal(gate.account,null);
});
test("standalone draft resumes original questions, selected answer, and deadline",async()=>{
 const now=61000,draft={info:{title:"Đề thử",subject:"math",grade:4},questions:[{id:"q1",q:"1+1",options:["2","3"],answer:0}],i:0,answers:{q1:0},started:1000,duration:2,deadline:121000,owner:"student-1",ownerUid:"auth-1",account:{accountId:"student-1"},clientSubmissionId:"exam-1"};
 const localStorage=storage({bt_standalone_exam_standard:JSON.stringify(draft)}),nodes=new Map();
 const node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:"",closest:()=>({classList:{toggle(){}}}),addEventListener(){}});return nodes.get(id)};
 const host={innerHTML:"",querySelector:node,querySelectorAll:()=>[]};
 const document={body:{dataset:{}},querySelector:s=>s==="#examApp"?host:node(s)};
 const window={ExamAccountGate:{check:async()=>true,account:{id:"student-1"},ownerUid:"auth-1"},ExamInteraction:{},TermExamBank:{}};
 vm.runInNewContext(read("js/exams/standalone.js"),{window,document,localStorage,location:{search:""},URLSearchParams,Date:{now:()=>now},setInterval:()=>1,clearInterval(){},console});
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(host.innerHTML,/Thời gian còn lại/);assert.match(host.innerHTML,/1:00/);assert.match(host.innerHTML,/answer selected/);
 const saved=JSON.parse(localStorage.getItem("bt_standalone_exam_standard"));assert.equal(saved.deadline,121000);assert.equal(saved.answers.q1,0);
});

test("retained token may resume an exam when SDK setup fails, but server approval is required",async()=>{
 let status=200;const window={SupabaseApp:{session:async()=>{throw Error("SDK unavailable")}},API:{token:"retained-token",setToken(t){this.token=t},async get(){if(status!==200)throw Object.assign(Error("not verified"),{status});return {user:{id:"verified-account"}}}}};
 vm.runInNewContext(read("js/exams/require-account.js"),{window,console});
 assert.equal(await window.ExamAccountGate.check(),true);assert.equal(window.ExamAccountGate.account.id,"verified-account");
 status=401;assert.equal(await window.ExamAccountGate.check(),false);assert.equal(window.ExamAccountGate.account,null);assert.equal(window.API.token,"retained-token");
});
