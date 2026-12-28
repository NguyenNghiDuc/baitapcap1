/* Local, account-scoped drafts. Never restore a different account's answers. */
window.DraftResume=(()=>{
 const PREFIX="bt_practice_draft_v3:",CURRENT="bt_quiz",STAND="bt_standalone_exam_";
 const read=k=>{try{return JSON.parse(localStorage.getItem(k)||"null")}catch{return null}};
 const write=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
 const keys=prefix=>Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k?.startsWith(prefix));
 const uid=u=>u?.pendingProfile?undefined:u?.id?String(u.id):null;
 const own=(q,u)=>uid(u)!==undefined&&String(q?.ownerId||"")===String(uid(u)||"");
 const valid=q=>Array.isArray(q?.questions)&&q.questions.length>0&&q.answers&&Number.isFinite(q.start);
 const key=id=>PREFIX+encodeURIComponent(id);
 const id=()=>globalThis.crypto?.randomUUID?.()||("practice-"+Date.now()+"-"+Math.random().toString(36).slice(2));
 const completed=q=>(read("bt_results")||[]).some?.(r=>r.clientSubmissionId===q.attemptId);
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 function migrate(){
  const old=read(CURRENT);
  if(!valid(old))return;
  if(!old.attemptId){
   old.attemptId=id();old.ownerId=old.ownerId||null;old.updatedAt=old.updatedAt||old.start;
   write(key(old.attemptId),old);write(CURRENT,old);
  }else if(!read(key(old.attemptId))&&!completed(old))write(key(old.attemptId),old);
 }
 function list(user){
  if(uid(user)===undefined)return [];
  migrate();
  return keys(PREFIX).map(read).filter(q=>valid(q)&&own(q,user)&&!completed(q)&&!window.ExamCloud?.isCompleted(user,q.attemptId)).sort((a,b)=>(b.updatedAt||b.start)-(a.updatedAt||a.start));
 }
 function save(q,user){
  if(uid(user)===undefined||("ownerId" in q&&!own(q,user)))throw Error("Hãy xác nhận đúng tài khoản để lưu bài.");
  migrate();q.ownerId=uid(user);q.attemptId=q.attemptId||id();q.updatedAt=Date.now();
  write(key(q.attemptId),q);write(CURRENT,q);window.ExamCloud?.queue("practice",q,user);return q;
 }
 function current(user,preferred){
  const all=list(user),pointer=read(CURRENT);
  return all.find(q=>q.attemptId===(preferred?.attemptId||pointer?.attemptId))||all.find(q=>q.attemptId===pointer?.attemptId)||all[0]||null;
 }
 function match(user,q){
  return list(user).find(d=>["subject","grade","assignmentId","lessonId","examId","customTitle"].every(k=>String(d[k]??"")===String(q[k]??"")))||null;
 }
 function clear(q){
  if(!q?.attemptId)return;
  window.ExamCloud?.complete("practice",q);
  localStorage.removeItem(key(q.attemptId));
  if(read(CURRENT)?.attemptId===q.attemptId)localStorage.removeItem(CURRENT);
 }
 const scoped=(mode,owner)=>STAND+mode+":"+encodeURIComponent(owner);
 const exact=(mode,owner,attempt)=>scoped(mode,owner)+":"+encodeURIComponent(attempt);
 const standValid=(d,owner)=>String(d?.owner)===String(owner)&&d?.questions?.length&&d.clientSubmissionId&&Number.isFinite(d.deadline)&&!completed({attemptId:d.clientSubmissionId})&&!window.ExamCloud?.isCompleted({id:owner},d.clientSubmissionId);
 function standaloneList(mode,owner){
  if(!owner)return [];
  const prefix=scoped(mode,owner),all=[read(STAND+mode),read(prefix),...keys(prefix+":").map(read)].filter(d=>standValid(d,owner));
  return [...new Map(all.map(d=>[d.clientSubmissionId,d])).values()].sort((a,b)=>(b.updatedAt||b.started||0)-(a.updatedAt||a.started||0));
 }
 function standalone(mode,owner,attempt){const all=standaloneList(mode,owner);return attempt?all.find(d=>d.clientSubmissionId===attempt)||null:all[0]||null}
 function hasStandalone(mode){return !!read(STAND+mode)||keys(STAND+mode+":").length>0}
 function writeStandalone(mode,d){
  const legacy=read(STAND+mode);
  if(legacy?.owner&&legacy.clientSubmissionId&&!read(exact(mode,legacy.owner,legacy.clientSubmissionId)))write(exact(mode,legacy.owner,legacy.clientSubmissionId),legacy);
  const old=read(scoped(mode,d.owner));
  if(old?.clientSubmissionId&&!read(exact(mode,d.owner,old.clientSubmissionId)))write(exact(mode,d.owner,old.clientSubmissionId),old);
  write(exact(mode,d.owner,d.clientSubmissionId),d);write(scoped(mode,d.owner),d);write(STAND+mode,d);
 }
 function saveStandalone(mode,d){
  d.updatedAt=Date.now();writeStandalone(mode,d);window.ExamCloud?.queue(mode,d,{id:d.owner,role:d.cloudRole});return d;
 }
 function removeStandalone(mode,owner,attempt){
  localStorage.removeItem(exact(mode,owner,attempt));
  for(const k of [scoped(mode,owner),STAND+mode])if(String(read(k)?.owner)===String(owner)&&read(k)?.clientSubmissionId===attempt)localStorage.removeItem(k);
 }
 function clearStandalone(mode,d){window.ExamCloud?.complete(mode,d);removeStandalone(mode,d.owner,d.clientSubmissionId)}
 function find(kind,user,attempt){
  return kind==="practice"?list(user).find(q=>q.attemptId===attempt)||null:standalone(kind,uid(user),attempt);
 }
 function importRemote(kind,user,row){
  if(!uid(user)||!row?.payload)return;
  const q={...row.payload,focusEvents:row.events||[],updatedAt:row.updatedAt};
  if(kind==="practice"){q.ownerId=uid(user);q.attemptId=row.attemptId;write(key(q.attemptId),q);if(read(CURRENT)?.attemptId===q.attemptId)write(CURRENT,q)}
  else{q.owner=uid(user);q.clientSubmissionId=row.attemptId;q.cloudRole=user.role;writeStandalone(kind,q)}
 }
 function removeRemote(kind,user,attempt){
  if(kind==="practice"){
   const q=read(key(attempt));if(own(q,user))localStorage.removeItem(key(attempt));
   const current=read(CURRENT);if(current?.attemptId===attempt&&own(current,user))localStorage.removeItem(CURRENT);
  }else removeStandalone(kind,uid(user),attempt);
 }
 function focus(kind,q,user,type){
  if(!q)return;
  const e={id:id(),type,at:Date.now()};q.focusEvents=[...(q.focusEvents||[]),e].slice(0,100);
  if(kind==="practice")save(q,user);else saveStandalone(kind,q);
  window.ExamCloud?.urgent();
 }
 function title(q,D){return q.customTitle||(q.lessonId&&D.lessons?.find(l=>l.lessonId===q.lessonId)?.title)||(q.examId&&D.examSets?.find(e=>e.examId===q.examId)?.title)||((D.subjects?.find(s=>s.id===q.subject)?.name||"Bài tập")+" lớp "+q.grade)}
 function render(user,D){
  if(user?.pendingProfile&&(valid(read(CURRENT))||keys(PREFIX).length||hasStandalone("standard")||hasStandalone("advanced")))return '<section class="panel resume-panel"><h2>📝 Bài đang làm</h2><p>Bài vẫn được lưu. Đang xác thực tài khoản để mở đúng bài của em.</p></section>';
  const practice=list(user),examModes=["standard","advanced"].flatMap(mode=>standaloneList(mode,uid(user)).map(draft=>({mode,draft})));
  if(!practice.length&&!examModes.length)return window.ExamCloud?.statusHTML(user)||"";
  function card(q,name,action,deadline){
   const total=q.questions.length,index=Math.max(0,Math.min(total-1,Number(q.i)||0))+1,done=q.questions.filter(x=>Object.prototype.hasOwnProperty.call(q.answers||{},x.id)&&q.answers[x.id]!==""&&q.answers[x.id]!=null).length;
   const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000)),pct=Math.round(done/total*100);
   return '<article class="resume-card"><div><h3>'+esc(name)+'</h3><p>Câu '+index+'/'+total+' · Đã trả lời '+done+'/'+total+'</p><progress max="100" value="'+pct+'" aria-label="Tiến độ bài làm"></progress><small data-draft-deadline="'+deadline+'">'+(remaining?'Còn '+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,"0"):'Đã hết giờ · mở bài để nộp')+'</small></div>'+action+'</article>';
  }
  const cards=practice.map(q=>{const minutes=Number(q.durationMin||D.examSets?.find(e=>e.examId===q.examId)?.time||q.time)||15;return card(q,title(q,D),'<button class="primary" data-resume-id="'+esc(q.attemptId)+'">Tiếp tục làm bài →</button>',q.start+minutes*60000)});
  for(const {mode,draft} of examModes)cards.push(card(draft,draft.info?.title||"Đề kiểm tra",'<a class="primary" href="'+(mode==="advanced"?"/kiem-tra-nang-cao.html":"/kiem-tra.html")+'?draft='+encodeURIComponent(draft.clientSubmissionId)+'">Tiếp tục làm bài →</a>',draft.deadline));
  return (window.ExamCloud?.statusHTML(user)||"")+'<section class="panel resume-panel" aria-label="Bài đang làm"><h2>📝 Bài đang làm</h2><p>Bài và đáp án đã được lưu. Thời gian vẫn tính khi rời bài.</p>'+cards.join("")+'</section>';
 }
 let ticker=null;
 function bind(user,onResume){
  clearInterval(ticker);
  const cards=document.querySelectorAll("[data-draft-deadline]");
  document.querySelectorAll("[data-resume-id]").forEach(b=>b.onclick=()=>{const q=list(user).find(x=>x.attemptId===b.dataset.resumeId);if(q)onResume(q)});
  if(cards.length)ticker=setInterval(()=>{if(!cards[0].isConnected){clearInterval(ticker);return}for(const el of cards){const s=Math.max(0,Math.ceil((Number(el.dataset.draftDeadline)-Date.now())/1000));el.textContent=s?"Còn "+Math.floor(s/60)+":"+String(s%60).padStart(2,"0"):"Đã hết giờ · mở bài để nộp"}},1000);
 }
 return {list,save,current,match,clear,standalone,standaloneList,hasStandalone,saveStandalone,clearStandalone,title,render,bind,find,importRemote,removeRemote,focus};
})();
