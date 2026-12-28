/* Same-origin session verification: never authorize a cached identity. */
window.ExamAccountGate=(()=>{
 let pending=null,lastReason="missing",account=null,ownerUid="";
 async function check(){
  if(pending)return pending;
  account=null;ownerUid="";
  pending=(async()=>{
   let session=null;
   try{session=await window.SupabaseApp?.session?.()}catch(e){if(!window.API?.token)throw e}
   // Even if the SDK is unavailable, a retained token must be verified by the server below.
   const token=session?.access_token||window.API?.token;
   if(!token){lastReason="missing";return false}
   window.API.setToken(token);
   let user;
   try{user=(await window.API.get("/api/me",{noCache:true})).user}
   catch(e){
    if(e.status===423){lastReason="locked";return false}
    if(e.status!==401||!session)throw e;
    // A valid Supabase session may not yet have its application profile.
    user=await window.SupabaseApp.sync(session);
   }
   if(!user?.id||window.API.token!==token){lastReason="profile";return false}
   account=user;ownerUid=String(session?.user?.id||user.id);lastReason="ok";return true;
  })().catch(e=>{console.warn("Exam account check:",e?.message||e);lastReason=e.status===423?"locked":"network";return false}).finally(()=>{pending=null});
  return pending;
 }
 function prompt(container){
  const preview=/\.github\.dev$/i.test(location.hostname);
  const temporary=["config","sdk","network","profile"].includes(lastReason);
  const notice=preview
   ? '<p>Bạn đang mở bản chạy thử trên github.dev. Phiên đăng nhập trên Vercel không được chia sẻ với địa chỉ này.</p><p><a href="https://baitapcap1.vercel.app/kiem-tra.html">Mở đề trên website chính →</a></p>'
   : lastReason==="locked"
    ? '<p>Tài khoản đã bị quản trị viên khóa. Vui lòng liên hệ Admin để mở khóa trước khi làm bài.</p>'
   : temporary
    ? '<p>Chưa kết nối được máy chủ để xác nhận tài khoản. Phiên đăng nhập vẫn được giữ; hãy thử lại khi có mạng.</p>'
    : '<p>Hãy đăng nhập ở cùng địa chỉ này trước khi làm bài.</p>';
  container.innerHTML='<section class="exam-auth-wall" role="status"><div class="exam-auth-symbol">🔒</div><h2>Chưa xác nhận được đăng nhập</h2>'+notice+(temporary||lastReason==="locked"?"":'<div class="exam-auth-actions"><a href="/?auth=login">Đăng nhập tại đây</a><a class="secondary" href="/?auth=register">Tạo tài khoản</a></div>')+'<button type="button" id="examRetryLogin">↻ Kiểm tra lại đăng nhập</button><button type="button" id="examBackToList">← Xem danh sách đề</button></section>';
 }
 return {check,prompt,get reason(){return lastReason},get account(){return account},get ownerUid(){return ownerUid}};
})();