"use strict";
const {isDeepStrictEqual}=require("node:util");
const KINDS=new Set(["practice","standard","advanced"]),TYPES=new Set(["navigation","tab-hidden","unload"]);
const MAX_ACTIVE=20,MAX_EVENTS=100,MAX_BYTES=160000;
const object=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const safeId=x=>typeof x==="string"&&/^[\w.-]{1,120}$/.test(x)&&!["__proto__","constructor","prototype"].includes(x);
const questionId=x=>typeof x==="string"||Number.isSafeInteger(x)?safeId(String(x)):false;
const str=(x,max=200)=>typeof x==="string"?x.slice(0,max):"";
const finite=(x,min,max)=>typeof x==="number"&&Number.isFinite(x)&&x>=min&&x<=max;
const copy=x=>JSON.parse(JSON.stringify(x));
function validQuestion(q,kind){
 if(!object(q)||!questionId(q.id)||typeof q.q!=="string"||q.q.length>4000)return false;
 const t=q.examType||"mcq";
 if(kind==="practice"||t==="mcq")return Array.isArray(q.options)&&q.options.length>=2&&q.options.length<=12&&q.options.every(x=>typeof x==="string"||Number.isFinite(x))&&Number.isInteger(q.answer)&&q.answer>=0&&q.answer<q.options.length;
 if(t==="truefalse")return ["true","false",true,false].includes(q.correctValue);
 if(["fill","essay","shortanswer"].includes(t))return typeof q.answerText==="string"||Number.isFinite(q.answerText);
 if(t==="matching")return Array.isArray(q.pairs)&&q.pairs.length<=20&&q.pairs.every(p=>Array.isArray(p)&&p.length===2&&p.every(x=>typeof x==="string"||Number.isFinite(x)));
 return false;
}
function normalizePayload(raw,kind,attemptId,userId){
 if(!object(raw)||Buffer.byteLength(JSON.stringify(raw))>MAX_BYTES)return null;
 const qs=raw.questions;if(!Array.isArray(qs)||qs.length<1||qs.length>60||!qs.every(q=>validQuestion(q,kind)))return null;
 const ids=new Set(qs.map(q=>String(q.id)));if(ids.size!==qs.length||!object(raw.answers)||!Number.isSafeInteger(raw.i)||raw.i<0||raw.i>=qs.length)return null;
 for(const [id,v] of Object.entries(raw.answers)){
  if(!ids.has(id)||!(v===null||typeof v==="string"&&v.length<=400||Number.isFinite(v)||typeof v==="boolean"||object(v)&&Object.entries(v).length<=20&&Object.entries(v).every(([k,a])=>/^\d{1,2}$/.test(k)&&typeof a==="string"&&a.length<=400)))return null;
 }
 const start=kind==="practice"?raw.start:raw.started;
 if(!finite(start,1,Date.now()+300000))return null;
 const questions=qs.map(q=>{
  const out={id:q.id,q:q.q};for(const k of ["options","answer","correctValue","answerText","pairs"])if(Object.hasOwn(q,k))out[k]=copy(q[k]);for(const k of ["explain","subject","lessonId","type","examType"])if(typeof q[k]==="string")out[k]=q[k].slice(0,k==="explain"?8000:120);if(Number.isFinite(q.grade))out.grade=q.grade;return out;
 });
 const base={questions,i:raw.i,answers:copy(raw.answers)};
 if(kind==="practice"){
  const durationMin=Number(raw.durationMin||raw.time)||null;
  if(durationMin!==null&&!finite(durationMin,1,180))return null;
  return {...base,attemptId,ownerId:userId,start,durationMin,subject:str(raw.subject,40)||"math",grade:Math.max(1,Math.min(5,Number(raw.grade)||4)),assignmentId:str(raw.assignmentId,120)||null,lessonId:str(raw.lessonId,120),examId:str(raw.examId,120),customTitle:str(raw.customTitle),marked:Array.isArray(raw.marked)?raw.marked.filter(x=>ids.has(String(x))).slice(0,60):[]};
 }
 if(!object(raw.info)||!finite(raw.duration,1,180)||!finite(raw.deadline,start,start+180*60000)||Math.abs(raw.deadline-(start+raw.duration*60000))>1000)return null;
 const info={id:str(raw.info.id,120),title:str(raw.info.title)||"Đề kiểm tra",subject:str(raw.info.subject,40)||"math",grade:Math.max(1,Math.min(5,Number(raw.info.grade)||4))};
 return {...base,owner:userId,clientSubmissionId:attemptId,started:start,duration:raw.duration,deadline:raw.deadline,info};
}
function events(raw){
 if(!Array.isArray(raw)||raw.length>MAX_EVENTS)return null;
 const out=[];for(const e of raw){
  if(!object(e)||!safeId(e.id)||!TYPES.has(e.type)||!finite(e.at,1,Date.now()+300000))return null;
  if(!out.some(x=>x.id===e.id))out.push({id:e.id,type:e.type,at:e.at});
 }
 return out;
}
function normalizeInput(raw,userId){
 if(!object(raw)||!KINDS.has(raw.kind)||!safeId(raw.attemptId)||!safeId(raw.mutationId)||!Number.isSafeInteger(raw.revision)||raw.revision<0||!["save","complete"].includes(raw.action))return null;
 const signals=events(raw.events||[]);if(!signals)return null;
 const payload=raw.action==="save"?normalizePayload(raw.payload,raw.kind,raw.attemptId,userId):null;
 if(raw.action==="save"&&!payload)return null;
 return {kind:raw.kind,attemptId:raw.attemptId,mutationId:raw.mutationId,revision:raw.revision,action:raw.action,payload,events:signals,title:str(raw.title)||"Bài luyện tập"};
}
function publicRecord(row){
 return {attemptId:row.attemptId,kind:row.kind,revision:row.revision,payload:row.payload,events:row.events||[],title:row.title,updatedAt:row.updatedAt,completedAt:row.completedAt||null};
}
function apply(current,input,now=Date.now()){
 if(current&&current.kind!==input.kind)return {error:"Loại bài không khớp",status:409};
 const row=current?copy(current):{attemptId:input.attemptId,kind:input.kind,revision:0,payload:null,events:[],title:input.title,createdAt:now,updatedAt:now,completedAt:null};
 const all=new Map((row.events||[]).map(e=>[e.id,e]));
 for(const e of input.events)if(!all.has(e.id)&&all.size<MAX_EVENTS)all.set(e.id,{...e,receivedAt:now});
 row.events=[...all.values()];
 let conflict=false;
 if(input.action==="complete"){
  if(!row.completedAt){row.completedAt=now;row.payload=null;row.revision++;row.lastMutationId=input.mutationId;}
 }else if(row.completedAt){
  conflict=true;
 }else if(row.lastMutationId===input.mutationId){
  // Retry after a lost acknowledgement; never increment twice.
 }else if(current&&row.revision!==input.revision){
  conflict=true;
 }else if(!current&&input.revision!==0){
  return {error:"Không tìm thấy phiên bản bài làm",status:409};
 }else{
  // The question order and original start/deadline cannot change during an attempt.
  if(row.payload){
   const old=row.payload,next=input.payload;
   const immutable=["questions","start","started","duration","durationMin","deadline","subject","grade","assignmentId","lessonId","examId","customTitle","info"];
   if(immutable.some(k=>!isDeepStrictEqual(old[k],next[k])))return {error:"Không thể thay đổi đề hoặc thời gian của lượt làm",status:409};
  }
  row.payload=input.payload;row.title=input.kind==="practice"?input.title:input.payload.info.title;
  row.revision++;row.lastMutationId=input.mutationId;
 }
 if(!current||!isDeepStrictEqual(current,row))row.updatedAt=now;
 return {row,conflict};
}
function visibleStudentIds(db,staff){
 const students=new Map((db.users||[]).filter(u=>u.role==="student").map(u=>[String(u.id),u]));
 if(staff.role==="admin")return students;
 const members=new Set((db.classes||[]).filter(c=>String(c.teacherId)===String(staff.id)).flatMap(c=>(c.studentIds||[]).map(String)));
 return new Map([...students].filter(([id])=>members.has(id)));
}
function activity(row,student){
 const signals=row.events||[],counts={navigation:0,"tab-hidden":0,unload:0};
 for(const e of signals)if(Object.hasOwn(counts,e.type))counts[e.type]++;
 return {attemptId:row.attemptId,studentName:str(student?.name,100)||"Học sinh",title:row.title,kind:row.kind,counts,events:signals.map(e=>({type:e.type,at:e.at,receivedAt:e.receivedAt})),updatedAt:row.updatedAt,completedAt:row.completedAt||null,capped:signals.length>=MAX_EVENTS};
}
module.exports={MAX_ACTIVE,MAX_EVENTS,normalizeInput,apply,publicRecord,visibleStudentIds,activity};
