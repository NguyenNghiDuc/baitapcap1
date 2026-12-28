"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {normalizeInput,apply,publicRecord}=require("../lib/exam-progress");
const handle=require("../routes/exam-progress");
const now=Date.now(),student={id:"student-a",role:"student",name:"An"},other={id:"student-b",role:"student",name:"Bình"};
const questions=[{id:1,q:"2 × 3?",options:["6","5"],answer:0},{id:2,q:"8 : 2?",options:["4","2"],answer:0}];
const quiz={questions,answers:{1:0},i:1,start:now-2000,durationMin:15,grade:4,subject:"math",lessonId:"g4-mul"};
const input=(over={})=>({kind:"practice",attemptId:"attempt-1",mutationId:"mutation-1",revision:0,action:"save",payload:quiz,title:"Phép nhân",events:[{id:"event-1",type:"tab-hidden",at:now}],...over});
const norm=x=>normalizeInput(x,student.id);
test("draft progress preserves shuffled question order, answers, index and original start; ownership is server derived",()=>{
 const n=norm(input({payload:{...quiz,ownerId:other.id,questions:[...questions].reverse()}}));
 assert.equal(n.payload.ownerId,student.id);
 const a=apply(null,n,now);assert.equal(a.row.revision,1);
 assert.equal(a.row.payload.questions[0].id,2);assert.equal(a.row.payload.answers[1],0);assert.equal(a.row.payload.i,1);assert.equal(a.row.payload.start,quiz.start);
 assert.equal(a.row.events[0].receivedAt,now);
 const again=apply(a.row,n,now+10);assert.equal(again.row.revision,1);assert.equal(again.row.events.length,1);
});
test("concurrent edits never overwrite another device and do not discard new advisory events",()=>{
 const a=apply(null,norm(input()),now).row;
 const newer=apply(a,norm(input({revision:1,mutationId:"mutation-2",payload:{...quiz,answers:{1:1}}})),now+1).row;
 const stale=apply(newer,norm(input({revision:1,mutationId:"mutation-3",payload:{...quiz,answers:{1:0,2:1}},events:[{id:"event-2",type:"navigation",at:now}]})),now+2);
 assert.equal(stale.conflict,true);assert.equal(stale.row.payload.answers[1],1);assert.equal(stale.row.events.length,2);
 const selected=apply(stale.row,norm(input({revision:2,mutationId:"mutation-4",payload:{...quiz,answers:{1:0,2:1}}})),now+3);
 assert.equal(selected.row.revision,3);assert.equal(selected.row.payload.answers[2],1);
 assert.equal(apply(selected.row,norm(input({revision:3,mutationId:"mutation-5",payload:{...quiz,start:now}}))).status,409);
});
test("completed attempts are tombstoned, stale saves cannot resurrect and payload is erased",()=>{
 const a=apply(null,norm(input()),now).row;
 const done=apply(a,norm(input({action:"complete",revision:1,mutationId:"complete-1",events:[{id:"event-2",type:"unload",at:now}]})),now+10).row;
 assert.equal(done.payload,null);assert.equal(done.completedAt,now+10);assert.equal(done.events.length,2);
 const stale=apply(done,norm(input({revision:1,mutationId:"next"})),now+11);
 assert.equal(stale.conflict,true);assert.equal(stale.row.payload,null);assert.equal(stale.row.completedAt,now+10);
});
test("standalone draft validates typed answers and deadline; invalid data is rejected",()=>{
 const d={owner:"ignored",info:{title:"Kiểm tra",subject:"math",grade:4},questions:[{id:"f",q:"1+1",examType:"fill",answerText:"2"}],i:0,answers:{f:"2"},started:now-2000,duration:45,deadline:now-2000+45*60000};
 const v=norm(input({kind:"standard",payload:d}));
 assert.equal(v.payload.deadline,d.deadline);assert.equal(v.payload.owner,student.id);assert.equal(v.payload.answers.f,"2");
 assert.equal(norm(input({kind:"standard",payload:{...d,deadline:d.deadline+60000}})),null);
 assert.equal(norm(input({payload:{...quiz,i:99}})),null);
 assert.equal(norm(input({payload:{...quiz,answers:{unknown:9}}})),null);
 assert.equal(norm(input({events:[{id:"e",type:"keystroke",at:now}]})),null);
 assert.equal(norm(input({attemptId:"__proto__"})),null);
});
function fixture(){
 let db={users:[student,other,{id:"teacher-a",role:"teacher",name:"Cô A"},{id:"teacher-b",role:"teacher",name:"Cô B"}],classes:[{id:"a",teacherId:"teacher-a",studentIds:[student.id]},{id:"b",teacherId:"teacher-b",studentIds:[other.id]}]};
 async function call(who,method,url,body){
  let response;const ctx={load:()=>db,save:v=>{db=v},parseBody:async()=>body,requireUser:async(_req,res,roles)=>{if(!who||!roles.includes(who.role)){response={status:who?403:401,body:{}};return null}return who},send(_res,status,body,headers){response={status,body,headers}}};
  await handle({method,url}, {},url.split("?")[0],ctx);return response;
 }
 return {call};
}
test("API enforces owner and teacher class scope; reports never expose answers or email",async()=>{
 const {call}=fixture();
 assert.equal((await call(null,"GET","/api/exam-progress")).status,401);
 assert.equal((await call({id:"teacher-a",role:"teacher"},"GET","/api/exam-progress")).status,403);
 assert.equal((await call(student,"GET","/api/teacher/exam-activity")).status,403);
 await call(student,"POST","/api/exam-progress",input());
 await call(other,"POST","/api/exam-progress",input({payload:{...quiz,answers:{1:1}}}));
 let r=await call(student,"GET","/api/exam-progress");assert.equal(r.body.drafts.length,1);assert.equal(r.body.drafts[0].payload.answers[1],0);assert.equal(r.headers["Cache-Control"],"private, no-store");
 r=await call({id:"teacher-a",role:"teacher"},"GET","/api/teacher/exam-activity");assert.equal(r.body.items.length,1);assert.equal(r.body.items[0].studentName,"An");assert.equal(r.body.items[0].counts["tab-hidden"],1);assert.doesNotMatch(JSON.stringify(r.body),/answers|questions|email|Bình/);
 r=await call({id:"teacher-b",role:"teacher"},"GET","/api/teacher/exam-activity");assert.equal(r.body.items.length,1);assert.equal(r.body.items[0].studentName,"Bình");
 r=await call({id:"admin",role:"admin"},"GET","/api/teacher/exam-activity");assert.equal(r.body.items.length,2);
 await call(student,"POST","/api/exam-progress",input({action:"complete",revision:1,mutationId:"done"}));
 r=await call(student,"GET","/api/exam-progress");assert.equal(r.body.drafts.length,0);assert.equal(r.body.completed[0].attemptId,"attempt-1");
 assert.equal((await call(other,"GET","/api/exam-progress")).body.drafts.length,1);
});
