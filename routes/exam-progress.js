"use strict";
const {MAX_ACTIVE,normalizeInput,apply,publicRecord,visibleStudentIds,activity}=require("../lib/exam-progress");
const HEADERS={"Cache-Control":"private, no-store"};
const DAYS=90*864e5;
async function readOwner(ctx,id){
 if(process.env.DATABASE_URL){
  const r=await ctx.pg.query("SELECT record FROM exam_progress WHERE user_id=$1 AND (record->>'completedAt' IS NULL OR updated_at>now()-interval '90 days') ORDER BY updated_at DESC",[id]);
  return r.rows.map(x=>x.record);
 }
 return (ctx.load().examProgress||[]).filter(x=>x.userId===id&&(!x.record.completedAt||x.record.updatedAt>Date.now()-DAYS)).map(x=>x.record);
}
async function write(ctx,id,input){
 if(process.env.DATABASE_URL){
  const pool=await ctx.pg.connect(),client=await pool.connect();
  try{
   await client.query("BEGIN");
   // Serialize a student's writes only, including the active-attempt cap.
   await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",["exam-progress:"+id]);
   const r=await client.query("SELECT record FROM exam_progress WHERE user_id=$1 AND attempt_id=$2 FOR UPDATE",[id,input.attemptId]);
   const previous=r.rows[0]?.record;
   if(!previous&&input.action==="save"){
    const n=await client.query("SELECT count(*)::int AS n FROM exam_progress WHERE user_id=$1 AND record->>'completedAt' IS NULL",[id]);
    if(n.rows[0].n>=MAX_ACTIVE){await client.query("ROLLBACK");return {status:409,error:"Đã có quá nhiều bài đang làm. Hãy nộp bài cũ trước."}}
   }
   const result=apply(previous,input);
   if(result.error){await client.query("ROLLBACK");return result}
   await client.query("INSERT INTO exam_progress(user_id,attempt_id,kind,record,updated_at) VALUES($1,$2,$3,$4::jsonb,to_timestamp($5/1000.0)) ON CONFLICT(user_id,attempt_id) DO UPDATE SET record=EXCLUDED.record,updated_at=EXCLUDED.updated_at",[id,input.attemptId,input.kind,JSON.stringify(result.row),result.row.updatedAt]);
   await client.query("COMMIT");return result;
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e}
  finally{client.release()}
 }
 const db=ctx.load(),rows=db.examProgress||[],i=rows.findIndex(x=>x.userId===id&&x.record.attemptId===input.attemptId);
 if(i<0&&input.action==="save"&&rows.filter(x=>x.userId===id&&!x.record.completedAt).length>=MAX_ACTIVE)return {status:409,error:"Đã có quá nhiều bài đang làm."};
 const result=apply(rows[i]?.record,input);if(result.error)return result;
 // JSON fallback is synchronous. Do not mutate the shared snapshot until validation succeeds.
 const next=rows.slice(),entry={id:id+":"+input.attemptId,userId:id,record:result.row};
 if(i<0)next.push(entry);else next[i]=entry;
 ctx.save({...db,examProgress:next});return result;
}
async function report(ctx,user,query){
 const db=process.env.DATABASE_URL?await ctx.pg.loadAppState():ctx.load();
 if(!db||!Array.isArray(db.users)||!Array.isArray(db.classes))throw Error("Không đọc được lớp học");
 const students=visibleStudentIds(db,user),ids=[...students.keys()];
 const page=Number(query.get("page")||1),limit=20;
 if(!Number.isSafeInteger(page)||page<1||page>10000)return null;
 if(!ids.length)return {items:[],page,hasMore:false};
 let rows;
 if(process.env.DATABASE_URL){
  const r=await ctx.pg.query("SELECT user_id,record FROM exam_progress WHERE user_id=ANY($1::text[]) AND updated_at>now()-interval '90 days' AND jsonb_array_length(record->'events')>0 ORDER BY updated_at DESC,user_id,attempt_id LIMIT $2 OFFSET $3",[ids,limit+1,(page-1)*limit]);
  rows=r.rows.map(x=>({userId:x.user_id,record:x.record}));
 }else rows=(db.examProgress||[]).filter(x=>students.has(x.userId)&&x.record.updatedAt>Date.now()-DAYS&&x.record.events?.length).sort((a,b)=>b.record.updatedAt-a.record.updatedAt).slice((page-1)*limit,page*limit+1);
 return {items:rows.slice(0,limit).map(x=>activity(x.record,students.get(x.userId))),page,hasMore:rows.length>limit};
}
module.exports=async function(req,res,p,ctx){
 const staff=p==="/api/teacher/exam-activity";
 if(!staff&&p!=="/api/exam-progress")return false;
 const {send,requireUser}=ctx,u=await requireUser(req,res,staff?["teacher","admin"]:["student"]);
 if(!u)return true;
 try{
  if(staff&&req.method==="GET"){
   const result=await report(ctx,u,new URL(req.url,"http://localhost").searchParams);
   send(res,result?200:400,result||{error:"Trang không hợp lệ"},HEADERS);return true;
  }
  if(!staff&&req.method==="GET"){
   const rows=await readOwner(ctx,String(u.id));
   send(res,200,{drafts:rows.filter(x=>!x.completedAt).map(publicRecord),completed:rows.filter(x=>x.completedAt).map(x=>({attemptId:x.attemptId,kind:x.kind,completedAt:x.completedAt}))},HEADERS);return true;
  }
  if(!staff&&req.method==="POST"){
   let raw;try{raw=await ctx.parseBody(req)}catch{send(res,400,{error:"Dữ liệu không hợp lệ"},HEADERS);return true}
   const input=normalizeInput(raw,String(u.id));
   if(!input){send(res,400,{error:"Bài làm hoặc dữ liệu cảnh báo không hợp lệ"},HEADERS);return true}
   const out=await write(ctx,String(u.id),input);
   send(res,out.status||200,out.error?{error:out.error}:{draft:publicRecord(out.row),conflict:!!out.conflict},HEADERS);return true;
  }
  send(res,405,{error:"Phương thức không được hỗ trợ"},HEADERS);
 }catch{send(res,503,{error:"Chưa đồng bộ được bài làm. Hãy thử lại khi kết nối ổn định."},HEADERS)}
 return true;
};
module.exports.report=report;
