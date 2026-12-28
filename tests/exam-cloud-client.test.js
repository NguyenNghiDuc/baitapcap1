"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),crypto=require("node:crypto");
const {normalizeInput,apply,publicRecord}=require("../lib/exam-progress");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8"),A={id:"student-a",role:"student"},B={id:"student-b",role:"student"};
const clone=x=>JSON.parse(JSON.stringify(x));
function server(){
 const entries=new Map();
 async function fetch(_url,opts){
  const uid=opts.headers.Authorization.replace("Bearer ","");let all=entries.get(uid);if(!all){all=new Map();entries.set(uid,all)}
  const rows=[...all.values()];let response,status=200;
  if(opts.method==="GET")response={drafts:rows.filter(x=>!x.completedAt).map(publicRecord),completed:rows.filter(x=>x.completedAt).map(x=>({attemptId:x.attemptId,kind:x.kind,completedAt:x.completedAt}))};
  else{
   const input=normalizeInput(JSON.parse(opts.body),uid);
   if(!input){status=400;response={error:"invalid"}}else{
    const r=apply(all.get(input.attemptId),input);
    if(r.error){status=r.status;response={error:r.error}}else{all.set(input.attemptId,r.row);response={draft:publicRecord(r.row),conflict:r.conflict}}
   }
  }
  return {ok:status===200,status,json:async()=>clone(response)};
 }
 return {fetch,entries};
}
function device(s,user=A){
 const m=new Map(),localStorage={get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};
 const window={API:{token:user.id},APP_DATA:{lessons:[],subjects:[]},addEventListener(){}};
 const navigator={onLine:true},document={querySelector:()=>null,querySelectorAll:()=>[]};
 const ctx={window,localStorage,document,navigator,fetch:s.fetch,crypto,Blob,AbortController,Date,setInterval,clearInterval,setTimeout:(fn,ms)=>{const t=setTimeout(fn,ms);t.unref();return t},clearTimeout};
 vm.createContext(ctx);vm.runInContext(read("js/exams/draft-resume.js"),ctx);vm.runInContext(read("js/exams/cloud-progress.js"),ctx);
 return {dr:window.DraftResume,cloud:window.ExamCloud,navigator,window,localStorage};
}
const tick=()=>new Promise(r=>setImmediate(r));
const quiz=()=>({subject:"math",grade:4,questions:[{id:1,q:"2+2?",options:["4","5"],answer:0},{id:2,q:"3+3?",options:["6","7"],answer:0}],i:1,answers:{1:0},start:Date.now()-1000,durationMin:15});
test("two devices restore exact practice, offline edits and focus signals; completion removes draft everywhere",async()=>{
 const s=server(),a=device(s),b=device(s),other=device(s,B);
 const q=a.dr.save(quiz(),A);await a.cloud.urgent();
 assert.equal(s.entries.get(A.id).get(q.attemptId).payload.i,1);
 await b.cloud.refresh(A);await tick();
 const restored=b.dr.current(A);assert.equal(restored.attemptId,q.attemptId);assert.equal(restored.start,q.start);assert.equal(restored.answers[1],0);
 await other.cloud.refresh(B);assert.equal(other.dr.list(B).length,0);
 b.navigator.onLine=false;restored.answers[2]=1;b.dr.save(restored,A);b.dr.focus("practice",restored,A,"tab-hidden");await tick();
 assert.equal(s.entries.get(A.id).get(q.attemptId).payload.answers[2],undefined);
 b.navigator.onLine=true;await b.cloud.urgent();
 await a.cloud.refresh(A);await tick();assert.equal(a.dr.current(A).answers[2],1);assert.equal(a.dr.current(A).focusEvents.length,1);
 b.dr.clear(restored);await b.cloud.urgent();await a.cloud.refresh(A);assert.equal(a.dr.list(A).length,0);assert.ok(s.entries.get(A.id).get(q.attemptId).completedAt);
});
test("simultaneous overlapping edits preserve local and server versions instead of clobbering",async()=>{
 const s=server(),a=device(s),b=device(s),q=a.dr.save(quiz(),A);await a.cloud.urgent();await b.cloud.refresh(A);await tick();
 const one=a.dr.current(A),two=b.dr.current(A);
 one.answers[2]=0;a.dr.save(one,A);await a.cloud.urgent();
 two.answers[2]=1;b.dr.save(two,A);await b.cloud.urgent();
 assert.equal(s.entries.get(A.id).get(q.attemptId).payload.answers[2],0);
 assert.equal(b.dr.current(A).answers[2],1);assert.match(b.cloud.statusHTML(A),/phiên bản khác/);
 await b.cloud.refresh(A);assert.equal(b.dr.current(A).answers[2],1);
});
test("standalone drafts keep original deadline and shuffled options across devices",async()=>{
 const s=server(),a=device(s),b=device(s),started=Date.now()-5000;
 const d={owner:A.id,cloudRole:"student",clientSubmissionId:"exam-1",info:{title:"Đề lớp 4",grade:4,subject:"math"},questions:quiz().questions,answers:{1:0},i:1,started,duration:45,deadline:started+45*60000};
 a.dr.saveStandalone("standard",d);await a.cloud.urgent();await b.cloud.refresh(A);await tick();
 const saved=b.dr.standalone("standard",A.id,d.clientSubmissionId);assert.equal(saved.deadline,d.deadline);assert.equal(saved.i,1);assert.equal(saved.answers[1],0);
 assert.match(b.dr.render(A,{subjects:[],lessons:[]}),/draft=exam-1/);
});
