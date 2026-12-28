window.ExamLock=(()=>{
 let active=false,lockedHash="",root="#content .locked-exam-shell",leaveCount=0,hidden=false,box=null,report=null;
 const handlers=[];
 const hasExam=()=>!!document.querySelector(root);
 const on=(el,type,fn,capture=false)=>{el.addEventListener(type,fn,capture);handlers.push(()=>el.removeEventListener(type,fn,capture))};
 function warn(message="Không được thoát khi bài chưa nộp. Em hãy tiếp tục làm bài."){
  if(!active)return;
  if(!box){
   box=document.createElement("div");box.className="exam-leave-alert";box.setAttribute("role","alert");
   box.innerHTML='<strong>⚠️ Cảnh báo</strong><p></p><button type="button">Tiếp tục làm bài</button>';
   box.querySelector("button").onclick=()=>{box.hidden=true};
   document.body.appendChild(box);
  }
  box.querySelector("p").textContent=message;box.hidden=false;
 }
 function record(type){try{report?.(type)}catch{}}
 function attempt(){if(active){record("navigation");warn()}}
 function restoreRoute(){
  if(!active)return;
  if(!hasExam()){exit();return}
  if(location.hash!==lockedHash){
   history.replaceState(history.state,"",location.pathname+location.search+lockedHash);attempt();
  }
 }
 function enter(meta={}){
  if(active&&hasExam())return true;
  exit();root=meta.root||"#content .locked-exam-shell";
  if(!hasExam())return false;
  active=true;lockedHash=location.hash;leaveCount=Number(meta.leaveCount)||0;hidden=false;report=meta.onLeave;
  document.body.classList.add("exam-mode-active");document.body.dataset.examTitle=meta.title||"Bài kiểm tra";
  for(const sel of [".topbar","#sidebar"]){
   const host=document.querySelector(sel);
   if(host){const shield=document.createElement("div");shield.className="exam-click-shield";shield.setAttribute("aria-hidden","true");host.appendChild(shield)}
  }
  const sidebar=document.querySelector("#sidebar");
  if(sidebar){
   const notice=document.createElement("div");notice.className="exam-side-lock";
   notice.innerHTML='<span class="exam-side-lock-icon">🔒</span><div><b>Đang làm bài kiểm tra</b><small>Nộp bài để trở về trang khác.</small></div>';sidebar.appendChild(notice);
  }
  on(document,"click",e=>{
   if(!active||!hasExam())return;
   if(e.target.closest?.(root)||e.target.closest?.(".exam-leave-alert"))return;
   if(!e.target.closest?.("a,button,[role=tab],[data-route],.exam-click-shield"))return;
   e.preventDefault();e.stopImmediatePropagation();attempt();restoreRoute();
  },true);
  on(window,"hashchange",restoreRoute,true);on(window,"popstate",restoreRoute,true);
  on(window,"beforeunload",e=>{
   if(!active||!hasExam())return;
   record("unload");warn();e.preventDefault();e.returnValue="";
  });
  on(document,"visibilitychange",()=>{
   if(!active||!hasExam())return;
   if(document.visibilityState==="hidden"&&!hidden){
    hidden=true;leaveCount++;record("tab-hidden");document.dispatchEvent(new CustomEvent("bt:exam-tab-leave",{detail:{leaveCount,at:new Date().toISOString()}}));
   }else if(document.visibilityState==="visible"&&hidden){
    hidden=false;warn("Em vừa rời màn hình làm bài ("+leaveCount+" lần). Không chuyển tab hoặc thoát khi chưa nộp bài.");
   }
  });
  return true;
 }
 function exit(){
  active=false;hidden=false;report=null;document.body.classList.remove("exam-mode-active");delete document.body.dataset.examTitle;
  handlers.splice(0).forEach(fn=>fn());
  document.querySelectorAll(".exam-click-shield,.exam-side-lock").forEach(el=>el.remove());
  box?.remove();box=null;
 }
 function isActive(){if(active&&!hasExam())exit();return active}
 function stats(){return {active:isActive(),lockedHash,leaveCount}}
 return {enter,exit,warn,attempt,isActive,route:()=>lockedHash,stats,restoreRoute};
})();
