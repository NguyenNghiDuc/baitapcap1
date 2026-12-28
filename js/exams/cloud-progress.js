/* Account-scoped outbox for resumable work. Local writes always happen first. */
window.ExamCloud=(()=>{
 const KEY="bt_exam_cloud_v1:",DR=()=>window.DraftResume;
 let context=null,timer=null,busy=false,pulling=null,view=null;
 const id=()=>globalThis.crypto?.randomUUID?.()||("sync-"+Date.now()+"-"+Math.random().toString(36).slice(2));
 const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const eligible=u=>u?.role==="student"&&!!u.id&&!u.pendingProfile&&!!window.API?.token;
 const owner=(kind,q)=>String(kind==="practice"?q.ownerId:q.owner);
 const aid=(kind,q)=>kind==="practice"?q.attemptId:q.clientSubmissionId;
 const key=(u)=>KEY+encodeURIComponent(u.id);
 function read(u){try{return JSON.parse(localStorage.getItem(key(u))||"{}")}catch{return {}}}
 function put(u,attempt,value){const all=read(u);all[attempt]=value;localStorage.setItem(key(u),JSON.stringify(all))}
 function attach(u){
  if(!eligible(u)){context=null;clearTimeout(timer);return null}
  if(context?.id===String(u.id)&&context.token===window.API.token)return context;
  clearTimeout(timer);context={...u,id:String(u.id),token:window.API.token};return context;
 }
 const live=u=>u&&context===u&&window.API?.token===u.token;
 function schedule(delay=650){clearTimeout(timer);timer=setTimeout(()=>void flush(),delay)}
 function title(kind,q){return kind==="practice"?DR().title(q,window.APP_DATA||{}):q.info?.title||"Đề kiểm tra"}
 function queue(kind,q,user){
  try{
   if(!eligible(user)||owner(kind,q)!==String(user.id))return;
   const u=attach(user),attempt=aid(kind,q),old=read(u)[attempt]||{};
   if(old.done||old.completedAt)return;
   put(u,attempt,{...old,kind,revision:old.revision||0,dirty:true,mutationId:id(),title:title(kind,q)});
   schedule();
  }catch{/* local draft remains readable */}
 }
 function complete(kind,q){
  try{
   const u=context,attempt=aid(kind,q);
   if(!live(u)||owner(kind,q)!==u.id||!attempt)return;
   const old=read(u)[attempt]||{};
   put(u,attempt,{...old,kind,revision:old.revision||0,dirty:true,done:true,conflict:false,mutationId:id(),title:title(kind,q),events:q.focusEvents||[]});
   schedule(0);
  }catch{/* local result and score outbox remain */}
 }
 async function request(u,body){
  if(!live(u)||navigator.onLine===false)throw Error("Chưa kết nối đúng tài khoản");
  const text=body&&JSON.stringify(body),ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),6500);
  try{
   const r=await fetch("/api/exam-progress",{method:body?"POST":"GET",cache:"no-store",headers:{Authorization:"Bearer "+u.token,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:text,keepalive:new Blob([text]).size<60000}:{}),signal:ctrl.signal});
   if(!r.ok)throw Error("Chưa đồng bộ được bài ("+r.status+")");
   return await r.json();
  }finally{clearTimeout(timeout)}
 }
 function progress(q){
  const {focusEvents,updatedAt,ownerUid,account,cloudRole,finishing,...p}=q;return p;
 }
 function markCompleted(u,kind,attempt,at){
  DR().removeRemote(kind,u,attempt);
  put(u,attempt,{kind,completedAt:at||Date.now(),dirty:false});
 }
 async function flush(){
  const u=context;if(busy||!live(u)||navigator.onLine===false)return;
  busy=true;
  try{
   for(const [attempt,m] of Object.entries(read(u))){
    if(!live(u))break;
    if(!m.dirty||m.conflict&&!m.done)continue;
    const q=DR().find(m.kind,u,attempt);
    if(!m.done&&!q)continue;
    const body={action:m.done?"complete":"save",kind:m.kind,attemptId:attempt,revision:m.revision||0,mutationId:m.mutationId,title:m.title,events:m.done?m.events||[]:q.focusEvents||[]};
    if(q&&!m.done)body.payload=progress(q);
    try{
     const res=await request(u,body);
     if(!live(u))break;
     const row=res.draft;if(!row||row.attemptId!==attempt)continue;
     const latest=read(u)[attempt]||m;
     if(row.completedAt){markCompleted(u,m.kind,attempt,row.completedAt);continue}
     if(res.conflict){
      put(u,attempt,{...latest,conflict:true,serverRevision:row.revision});window.ExamLock?.warn?.("Bài này đã được sửa trên thiết bị khác. Bản trên máy này vẫn được lưu; hãy kiểm tra đồng bộ trên trang chủ sau khi rời bài.");continue;
     }
     put(u,attempt,{...latest,revision:row.revision,dirty:latest.mutationId!==m.mutationId,conflict:false});
    }catch{break}
   }
  }finally{
   busy=false;
   if(live(context)&&Object.values(read(context)).some(m=>m.dirty&&!m.conflict))schedule(10000);
   updateStatus();
  }
 }
 async function refresh(user){
  const u=attach(user);if(!u)return false;
  if(pulling?.owner===u)return pulling.promise;
  const promise=(async()=>{
   try{
    const data=await request(u);
    if(!live(u)||window.ExamLock?.isActive?.())return false;
    u.lastPullOk=true;
    for(const done of data.completed||[]){
     const pending=read(u)[done.attemptId];
     // Keep unsent focus signals until completion is acknowledged.
     if(pending?.done&&pending.dirty)continue;
     markCompleted(u,done.kind,done.attemptId,done.completedAt);
    }
    const remoteIds=new Set();
    for(const row of data.drafts||[]){
     if(!row?.payload||!row.attemptId)continue;
     const attempt=row.attemptId,m=read(u)[attempt],local=DR().find(row.kind,u,attempt);
     remoteIds.add(attempt);
     if(m?.completedAt||m?.done)continue;
     if(local&&(!m||m.dirty)){
      if(!m)queue(row.kind,local,u);
      // Only the compare-and-swap write may declare a conflict (a response may have been lost).
      continue;
     }
     DR().importRemote(row.kind,u,row);
     put(u,attempt,{kind:row.kind,revision:row.revision,dirty:false,title:row.title});
    }
    // Upload drafts created with the previous local-only version, without inventing a new attempt.
    const locals=[...DR().list(u).map(q=>["practice",q]),...["standard","advanced"].flatMap(k=>DR().standaloneList(k,u.id).map(q=>[k,q]))];
    for(const [kind,q] of locals){
     const attempt=aid(kind,q);
     if(!remoteIds.has(attempt)&&!read(u)[attempt])queue(kind,q,u);
    }
    void flush();return true;
   }catch{u.lastPullOk=false;return false}
   finally{updateStatus()}
  })();
  pulling={owner:u,promise};
  try{return await promise}finally{if(pulling?.promise===promise)pulling=null}
 }
 function urgent(){clearTimeout(timer);return flush()}
 async function resolve(user,attempt,useCloud){
  const u=attach(user),m=u&&read(u)[attempt];if(!m?.conflict)return;
  const data=await request(u);
  if(!live(u))return;
  const row=(data.drafts||[]).find(x=>x.attemptId===attempt);
  if(!row){if((data.completed||[]).some(x=>x.attemptId===attempt))markCompleted(u,m.kind,attempt);return}
  if(useCloud){DR().importRemote(m.kind,u,row);put(u,attempt,{kind:m.kind,revision:row.revision,dirty:false,title:row.title})}
  else{put(u,attempt,{...m,revision:row.revision,conflict:false,mutationId:id(),dirty:true});await flush()}
 }
 function statusText(u){
  const values=Object.values(read(u)),pending=values.filter(x=>x.dirty&&!x.conflict).length,conflicts=values.filter(x=>x.conflict&&!x.done).length;
  return conflicts?conflicts+" bài có phiên bản khác trên thiết bị khác. Chọn bản muốn giữ.":pending?pending+" bài chờ đồng bộ; tiến độ vẫn lưu trên máy.":navigator.onLine===false?"Đang ngoại tuyến. Bài mới sẽ đồng bộ khi có mạng.":context?.id===String(u.id)&&context.lastPullOk?"Đã kết nối đồng bộ bài làm.":"Chưa kiểm tra được máy chủ. Bài làm vẫn lưu trên thiết bị.";
 }
 function statusHTML(user){
  if(!eligible(user))return "";
  const rows=Object.entries(read(user)).filter(([,m])=>m.conflict&&!m.done);
  return '<section class="panel exam-cloud-panel"><h3>☁️ Đồng bộ bài làm</h3><p id="examCloudStatus" role="status">'+esc(statusText(user))+'</p><button class="outline" type="button" id="examCloudRefresh">↻ Đồng bộ ngay</button>'+
   rows.map(([attempt,m])=>'<div class="simple-row"><div class="grow"><b>'+esc(m.title)+'</b><small>Hai thiết bị đã sửa cùng lượt làm.</small></div><button class="outline" data-cloud-use="'+esc(attempt)+'">Dùng bản máy chủ</button><button class="outline" data-cloud-keep="'+esc(attempt)+'">Giữ bản máy này</button></div>').join("")+'</section>';
 }
 function updateStatus(){
  const el=document.querySelector("#examCloudStatus");if(!el||!live(context))return;
  el.textContent=statusText(context);
  const count=Object.values(read(context)).filter(m=>m.conflict&&!m.done).length;
  if(view&&count!==document.querySelectorAll("[data-cloud-use]").length)view();
 }
 function bind(user,rerender){
  view=rerender;
  const button=document.querySelector("#examCloudRefresh");
  if(button)button.onclick=async()=>{button.disabled=true;await refresh(user);rerender()};
  for(const b of document.querySelectorAll("[data-cloud-use],[data-cloud-keep]"))b.onclick=async()=>{
   const use=!!b.dataset.cloudUse,attempt=b.dataset.cloudUse||b.dataset.cloudKeep;
   if(!confirm(use?"Dùng bài đã lưu trên máy chủ? Các thay đổi chưa đồng bộ của máy này sẽ bị thay thế.":"Giữ bài của thiết bị này và thay thế phiên bản trên máy chủ?"))return;
   try{await resolve(user,attempt,use);rerender()}catch{alert("Chưa thể đồng bộ. Hãy thử lại.")}
  };
 }
 window.addEventListener("online",()=>{if(live(context)){if(window.ExamLock?.isActive?.())void flush();else void refresh(context)}});
 return {queue,complete,refresh,urgent,bind,statusHTML,attach,isCompleted:(u,attempt)=>!!u?.id&&!!read(u)[attempt]?.completedAt};
})();
