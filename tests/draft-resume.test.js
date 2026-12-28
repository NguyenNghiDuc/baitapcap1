"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../js/exams/draft-resume.js"),"utf8");
function storage(initial={}){
 const map=new Map(Object.entries(initial));return {get length(){return map.size},key:i=>[...map.keys()][i]||null,getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
}
function load(localStorage,now=100000){
 let n=0;const window={};vm.runInNewContext(source,{window,localStorage,crypto:{randomUUID:()=>"attempt-"+now+"-"+(++n)},Date:{now:()=>now},setInterval,clearInterval});
 return window.DraftResume;
}
const A={id:"student-A"},B={id:"student-B"},D={lessons:[{lessonId:"one",title:"Nhân một chữ số"},{lessonId:"two",title:"Chia hai chữ số"}],subjects:[{id:"math",name:"Toán"}]};
const questions=Array.from({length:5},(_,i)=>({id:"q"+i,q:"2 × 3?",options:["6","5"],answer:0}));
const quiz=(lessonId="one",start=1000)=>({subject:"math",grade:4,lessonId,questions,i:2,answers:{q0:0,q1:1},start,durationMin:15});
test("old current practice is migrated without losing its answer order or timer",()=>{
 const legacy={...quiz(),ownerId:A.id},store=storage({bt_quiz:JSON.stringify(legacy)}),d=load(store);
 const q=d.current(A,null);assert.ok(q.attemptId);assert.equal(q.i,2);assert.equal(q.answers.q0,0);assert.equal(q.start,1000);
 const home=d.render(A,D);assert.match(home,/Bài đang làm/);assert.match(home,/Câu 3\/5/);assert.match(home,/Đã trả lời 2\/5/);assert.match(home,/Nhân một chữ số/);
 assert.equal(load(store,120000).current(A,null).attemptId,q.attemptId);
});
test("starting another lesson preserves the earlier attempt and reselecting it resumes it",()=>{
 const store=storage(),d=load(store);const one=d.save(quiz(),A),two=d.save(quiz("two",2000),A);
 assert.notEqual(one.attemptId,two.attemptId);assert.equal(d.list(A).length,2);
 const resumed=load(store,120000).match(A,quiz("one",120000));assert.equal(resumed.attemptId,one.attemptId);assert.equal(resumed.i,2);assert.equal(resumed.start,1000);
 d.clear(one);assert.equal(d.list(A).length,1);assert.equal(d.current(A,null).attemptId,two.attemptId);
});
test("account ownership is enforced, guests are separated, and expired drafts stay visible",()=>{
 const store=storage(),d=load(store,1000000),q=d.save(quiz(),A);d.save(quiz("two"),B);d.save(quiz("one"),null);
 assert.equal(d.list(A).length,1);assert.equal(d.list(B).length,1);assert.equal(d.list(null).length,1);assert.equal(d.list({id:A.id,pendingProfile:true}).length,0);
 assert.throws(()=>d.save(q,B),/tài khoản/);assert.match(d.render(A,D),/Đã hết giờ/);assert.doesNotMatch(d.render(A,D),/Chia hai chữ số/);
 store.setItem("bt_results",JSON.stringify([{clientSubmissionId:q.attemptId}]));assert.equal(d.list(A).length,0);
});
test("standalone standard and advanced attempts appear only for their verified owner",()=>{
 const store=storage(),d=load(store);
 const st=(owner,clientSubmissionId)=>({owner,clientSubmissionId,questions,i:3,answers:{q0:0},info:{title:"Đề "+clientSubmissionId},deadline:200000});
 // Legacy record is preserved if another account starts its own exam.
 store.setItem("bt_standalone_exam_standard",JSON.stringify(st(A.id,"old")));
 d.saveStandalone("standard",st(B.id,"new"));d.saveStandalone("advanced",st(A.id,"advanced"));
 assert.equal(d.standalone("standard",A.id).clientSubmissionId,"old");
 const home=d.render(A,D);assert.match(home,/Đề old/);assert.match(home,/Đề advanced/);assert.doesNotMatch(home,/Đề new/);assert.match(home,/kiem-tra-nang-cao\.html/);assert.doesNotMatch(d.render({id:A.id,pendingProfile:true},D),/Đề old|Đề advanced/);
 d.clearStandalone("standard",st(B.id,"new"));assert.ok(d.hasStandalone("standard"));assert.equal(d.standalone("standard",A.id).clientSubmissionId,"old");
});
