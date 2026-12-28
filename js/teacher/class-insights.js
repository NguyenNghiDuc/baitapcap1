"use strict";
window.ClassInsights=(()=>{
 const state={page:1,activityPage:1},esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const format=n=>Number.isFinite(Number(n))?Number(n).toLocaleString("vi-VN"):"—";
 async function render(user){
  if(!["teacher","admin"].includes(user?.role))return '<section class="panel">Chỉ giáo viên/Admin được xem thống kê lớp học.</section>';
  try{
   const d=await API.get("/api/teacher/class-insights?page="+state.page+"&limit=12",{noCache:true,cancelPrevious:false});
   const pg=d.pagination||{page:1,pages:1,total:0};
   const boxes=(d.classes||[]).map(c=>{
    const coverage=c.completionRate===null?"—":format(c.completionRate)+"%";
    return '<article class="class-insights-card"><div class="class-insights-heading"><div><span class="class-insights-grade">Lớp '+esc(c.grade||"—")+'</span><h3>'+esc(c.name)+'</h3></div><span class="class-insights-count">'+format(c.studentCount)+' học sinh</span></div>'+
    '<div class="class-insights-grid"><div><strong>'+format(c.assignmentCount)+'</strong><small>Bài đã giao</small></div>'+
    '<div><strong>'+format(c.uniqueSubmitted)+'</strong><small>Học sinh–bài đã nộp</small></div>'+
    '<div><strong>'+format(c.pendingReview)+'</strong><small>Lượt chờ chấm</small></div>'+
    '<div><strong>'+coverage+'</strong><small>Tỷ lệ có nộp</small></div></div>'+
    '<p class="class-insights-caption">Tổng '+format(c.submissionAttempts)+' lượt nộp; '+format(c.gradedAttempts)+' lượt đã có điểm. Tỷ lệ tính theo số học sinh đang trong lớp và số bài đã giao.</p></article>';
   }).join("");
   return '<div class="class-insights-page"><section class="page-head"><span class="eyebrow">GIÁO VIÊN • THỐNG KÊ</span><h1>📚 Tổng quan lớp học</h1><p>Theo dõi bài đã giao, lượt nộp và bài còn chờ chấm mà không cần mở từng lớp.</p></section>'+
    '<div class="class-insights-toolbar"><div><strong>'+format(pg.total)+' lớp học</strong><p class="muted">Giáo viên chỉ xem lớp mình phụ trách; Admin có thể xem toàn bộ lớp.</p></div><div class="class-insights-shortcuts"><a href="#classes" class="outline">🏫 Quản lý lớp</a><a href="#assignments" class="outline">📌 Giao bài</a><a href="#submissions" class="outline">📨 Chấm bài</a></div></div>'+
    '<div class="class-insights-list">'+(boxes||'<section class="panel"><h3>Chưa có lớp phù hợp</h3><p>Tạo lớp hoặc kiểm tra phân công giáo viên để bắt đầu xem thống kê.</p></section>')+'</div>'+
    '<div class="class-insights-pager"><button id="classInsightsPrev" class="outline" type="button" '+(pg.page<=1?"disabled":"")+'>← Trước</button><span>Trang '+format(pg.page)+'/'+format(pg.pages)+'</span><button id="classInsightsNext" class="outline" type="button" '+(pg.page>=pg.pages?"disabled":"")+'>Tiếp →</button></div>'+
    '<p class="class-insights-disclaimer">'+esc(d.note||"Báo cáo chỉ dùng dữ liệu đã lưu trên máy chủ.")+'</p>'+activityPanel()+'</div>';
  }catch(e){
   return '<section class="panel" role="alert"><h3>Không tải được thống kê lớp</h3><p>'+esc(e?.message||"Có lỗi")+'</p><button type="button" id="classInsightsRetry" class="outline">Thử lại</button></section>';
  }
 }
 const labels={navigation:"Cố chuyển trang","tab-hidden":"Rời màn hình",unload:"Tải lại / đóng trang"};
 function date(t){return Number.isFinite(Number(t))?new Date(Number(t)).toLocaleString("vi-VN"):"—"}
 function activityPanel(){return '<section class="panel" id="examActivityPanel"><div class="section-head"><div><h2>⚠️ Nhật ký rời bài</h2><p class="muted">90 ngày gần đây · Chỉ học sinh thuộc phạm vi được phép xem.</p></div><button class="outline" id="examActivityRefresh">↻ Làm mới</button></div><p class="muted">Các tín hiệu do trình duyệt báo về, không phải bằng chứng gian lận. Không tự trừ điểm. Không ghi camera, nội dung tab khác hay đáp án.</p><div id="examActivityList" role="status">Đang tải nhật ký…</div><div class="class-insights-pager"><button id="examActivityPrev" class="outline" disabled>← Trước</button><span id="examActivityPage"></span><button id="examActivityNext" class="outline" disabled>Tiếp →</button></div></section>'}
 function bindActivity(){
  const root=document.querySelector("#examActivityPanel");if(!root)return;
  const list=root.querySelector("#examActivityList"),prev=root.querySelector("#examActivityPrev"),next=root.querySelector("#examActivityNext"),label=root.querySelector("#examActivityPage"),refresh=root.querySelector("#examActivityRefresh");
  let sequence=0;
  async function load(){
   const seq=++sequence;refresh.disabled=true;prev.disabled=true;next.disabled=true;list.textContent="Đang tải nhật ký…";
   try{
    const data=await API.get("/api/teacher/exam-activity?page="+state.activityPage,{noCache:true});
    if(!root.isConnected||seq!==sequence)return;
    const items=Array.isArray(data.items)?data.items:[];
    list.innerHTML=items.length?items.map(r=>'<article class="class-insights-card"><div class="class-insights-heading"><div><h3>'+esc(r.studentName)+'</h3><p>'+esc(r.title)+'</p></div><span class="class-insights-count">'+(r.completedAt?"Đã nộp":"Đang làm")+'</span></div><div class="class-insights-grid">'+Object.keys(labels).map(k=>'<div><strong>'+format(r.counts?.[k]||0)+'</strong><small>'+labels[k]+'</small></div>').join("")+'</div><p class="muted">Cập nhật: '+esc(date(r.updatedAt))+(r.capped?" · Đã đạt giới hạn ghi nhận":"")+'</p><details><summary>Xem các lần cảnh báo</summary><ul>'+ (r.events||[]).slice().reverse().map(e=>'<li>'+esc(labels[e.type]||"Cảnh báo")+' · '+esc(date(e.at))+'</li>').join("")+'</ul></details></article>').join(""):'<p>Chưa có cảnh báo được đồng bộ.</p>';
    label.textContent="Trang "+data.page;prev.disabled=data.page<=1;next.disabled=!data.hasMore;
   }catch{if(root.isConnected&&seq===sequence)list.textContent="Không tải được nhật ký. Nhấn Làm mới để thử lại."}
   finally{if(root.isConnected&&seq===sequence)refresh.disabled=false}
  }
  refresh.onclick=load;prev.onclick=()=>{state.activityPage=Math.max(1,state.activityPage-1);load()};next.onclick=()=>{state.activityPage++;load()};load()
 }
 function bind(render){
  bindActivity();
  document.querySelector("#classInsightsRetry")?.addEventListener("click",render);
  document.querySelector("#classInsightsPrev")?.addEventListener("click",()=>{state.page=Math.max(1,state.page-1);render()});
  document.querySelector("#classInsightsNext")?.addEventListener("click",()=>{state.page++;render()});
 }
 return {render,bind};
})();
