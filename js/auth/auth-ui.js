window.AuthUI=(()=>{
 const sb=window.SupabaseApp;
 let bridge={};
 function setBridge(b){bridge=b||{}}
 function authError(e,fallback){
  const m=String(e?.message||"");
  if(e?.name==="AbortError"||/timeout|abort/i.test(m))return "Kết nối quá lâu. Hãy thử lại.";
  if(e?.name==="AuthRetryableFetchError"||e?.status>=500||/failed to fetch|networkerror|load failed|network request failed/i.test(m))return "Không kết nối được máy chủ xác thực.";
  if(/invalid login credentials|invalid_credentials|invalid_grant/i.test(m))return "Sai email hoặc mật khẩu. Thử Quên mật khẩu.";
  if(/email[_ ]not[_ ]confirmed/i.test(m))return "Hãy xác minh email trước.";
  return m||fallback;
 }
 const emailField=attrs=>`<label>Email<div class="auth-input"><span>✉️</span><input name="email" type="email" autocapitalize="none" spellcheck="false" ${attrs} required></div></label>`;
 const passwordField=(attrs,extra="")=>`<label>Mật khẩu<div class="auth-input"><span>🔒</span><input name="password" type="password" ${attrs} required><button type="button" class="eye-btn" data-eye>👁</button></div>${extra}</label>`;
 const statusField='<div class="auth-status" id="authStatus"></div>';
 function close(){document.querySelector("#modalBackdrop")?.classList.add("hidden")}
 function strength(p){let n=0;if(p.length>=8)n++;if(/[A-Z]/.test(p))n++;if(/[a-z]/.test(p))n++;if(/\d/.test(p))n++;if(/[^A-Za-z0-9]/.test(p))n++;return n}
 async function captcha(form,cfg=sb.config?.captcha){if(!cfg?.siteKey)return "";const token=form.querySelector('[name="cf-turnstile-response"]')?.value||"";if(!token)throw new Error("Hãy xác minh CAPTCHA");const r=await API.post("/api/captcha/verify",{token});if(!r.ok)throw new Error("CAPTCHA không hợp lệ");return token}
 function shell(title,subtitle){
  const m=document.querySelector("#modal"),w=document.querySelector("#modalBackdrop");w.classList.remove("hidden");m.className="modal auth-modal";m.innerHTML=`<button class="modal-x" id="authClose">×</button><div class="auth-brand"><div class="auth-logo">🎓</div><div><span>BÀI TẬP CẤP 1</span><h2>${title}</h2><p>${subtitle}</p></div></div><div id="authPane"></div>`;m.querySelector("#authClose").onclick=close;return m.querySelector("#authPane")
 }
 function captchaBox(){return '<div class="captcha-container" hidden><div class="auth-captcha"><div class="turnstile-slot"></div><input type="hidden" name="cf-turnstile-response"></div></div>'}
 async function renderCaptcha(root){
  const cfg=await sb.publicConfig(),key=cfg.captcha?.siteKey,slot=root.querySelector(".turnstile-slot");if(!key||!slot||slot.dataset.rendered)return;
  slot.closest(".captcha-container").hidden=false;
  if(!window.turnstile){
   await new Promise((resolve,reject)=>{const old=document.querySelector("script[data-turnstile-sdk]");if(old){old.addEventListener("load",resolve,{once:true});old.addEventListener("error",reject,{once:true});return}const s=document.createElement("script");s.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";s.async=true;s.defer=true;s.dataset.turnstileSdk="1";s.onload=resolve;s.onerror=()=>reject(new Error("Lỗi tải CAPTCHA"));document.head.appendChild(s)})
  }
  if(slot.dataset.rendered)return;slot.dataset.rendered="1";
  window.turnstile.render(slot,{sitekey:key,theme:"auto",callback:token=>{const i=root.querySelector('[name="cf-turnstile-response"]');if(i)i.value=token},"expired-callback":()=>{const i=root.querySelector('[name="cf-turnstile-response"]');if(i)i.value=""}})
 }
 function open(mode="login"){mode==="register"?register():login()}
 function tabs(active){return `<div class="auth-tabs"><button class="${active==="login"?"active":""}" data-auth-tab="login">Đăng nhập</button><button class="${active==="register"?"active":""}" data-auth-tab="register">Đăng ký</button></div>`}
 function bindTabs(p){p.querySelectorAll("[data-auth-tab]").forEach(b=>b.onclick=()=>b.dataset.authTab==="login"?login():register())}
 function login(email="",notice=""){
  const p=shell("Chào mừng quay lại","");p.innerHTML=tabs("login")+`<form id="sbLoginForm" class="auth-form">${emailField('autocomplete="email" placeholder="ten@email.com"')}${passwordField('autocomplete="current-password" placeholder="••••••••"')}${captchaBox()}<button class="auth-primary">Đăng nhập</button><button type="button" class="google-btn" id="googleLogin"><span>G</span> Tiếp tục với Google</button><button type="button" class="auth-link" id="forgotAuth">Quên mật khẩu?</button>${statusField}</form>`;bindTabs(p);bindEyes(p);renderCaptcha(p).catch(()=>{});
  if(typeof email==="string"&&email)p.querySelector('[name="email"]').value=email;
  if(notice)p.querySelector("#authStatus").textContent=notice;
  p.querySelector("#sbLoginForm").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,st=p.querySelector("#authStatus"),submit=form.querySelector(".auth-primary");if(submit.disabled)return;submit.disabled=true;try{st.textContent="Đang đăng nhập...";const d=Object.fromEntries(new FormData(form));d.email=d.email.trim().toLowerCase();await sb.ready();await renderCaptcha(p);const captchaToken=await captcha(form);if(sb.enabled()){const j=await API.post("/api/auth/proxy/token?grant_type=password",{email:d.email,password:d.password,...(captchaToken?{gotrue_meta_security:{captcha_token:captchaToken}}:{})},{timeout:17000});
   const {data,error}=await sb.client.auth.setSession(j);if(error)throw error;
   if(!data?.session?.access_token)throw new Error("Chưa có phiên đăng nhập.");
   const verified=data.user||data.session.user;
   API.setToken(data.session.access_token);
   bridge.setUser?.({id:verified.id,email:verified.email||d.email,name:String(verified.user_metadata?.name||verified.email?.split("@")[0]||"Người dùng"),role:"pending",avatar:"👤",pendingProfile:true});
   close();
   if(location.hash!=="#home")location.hash="#home";
   bridge.toast?.("Đang xác thực quyền...");
   sb.sync(data.session).then(u=>{
    if(!u)throw new Error("Chưa có hồ sơ");
    bridge.setUser?.(u);
   }).catch(err=>{console.warn("Profile synchronization failed:",err?.message||err);bridge.toast?.("Chưa đồng bộ hồ sơ. Hãy tải lại.")});
}else{const j=await API.post("/api/login",d);API.setToken(j.token);bridge.setUser?.(j.user);close();bridge.toast?.("Đăng nhập thành công")}}catch(x){st.textContent=authError(x,"Đăng nhập thất bại")}finally{submit.disabled=false}};
  p.querySelector("#googleLogin").onclick=async()=>{try{await sb.ready();if(!sb.enabled())throw new Error("Supabase Auth chưa cấu hình");const redirectTo=sb.config?.appUrl||location.origin+"/";const {error}=await sb.client.auth.signInWithOAuth({provider:"google",options:{redirectTo}});if(error)throw error}catch(x){p.querySelector("#authStatus").textContent=authError(x,"Đăng nhập Google thất bại")}};
  p.querySelector("#forgotAuth").onclick=forgot
 }
 function register(){
  const p=shell("Tạo tài khoản","");p.innerHTML=tabs("register")+`<form id="sbRegisterForm" class="auth-form"><div class="auth-grid"><label>Họ tên<div class="auth-input"><span>👤</span><input name="name" autocomplete="name" required></div></label><label>Vai trò<div class="auth-input"><span>🎒</span><select name="role"><option value="student">Học sinh</option><option value="parent">Phụ huynh</option><option value="teacher">Giáo viên</option></select></div></label></div>${emailField('autocomplete="email"')}<div class="auth-grid">${passwordField('id="regPassword" minlength="8" autocomplete="new-password"','<div class="password-meter">'+'<span></span>'.repeat(5)+'</div>')}<label>Lớp<div class="auth-input"><span>📚</span><select name="grade">${[1,2,3,4,5].map(g=>`<option value="${g}" ${g===4?"selected":""}>Lớp ${g}</option>`).join("")}</select></div></label></div>${captchaBox()}<label class="auth-check"><input type="checkbox" required> <span>Tôi đồng ý với Điều khoản và Chính sách riêng tư.</span></label><button class="auth-primary">Tạo tài khoản</button>${statusField}</form>`;bindTabs(p);bindEyes(p);renderCaptcha(p).catch(()=>{});
  const pass=p.querySelector("#regPassword"),meter=p.querySelector(".password-meter");pass.oninput=()=>{const n=strength(pass.value);[...meter.children].forEach((x,i)=>x.classList.toggle("on",i<n))};
  p.querySelector("#sbRegisterForm").onsubmit=async e=>{
   e.preventDefault();const form=e.currentTarget,st=p.querySelector("#authStatus"),submit=form.querySelector(".auth-primary");if(submit.disabled)return;submit.disabled=true;
   try{
    st.textContent="Đang đăng ký...";
    const d=Object.fromEntries(new FormData(form));d.email=d.email.trim().toLowerCase();if(strength(d.password)<3)throw Error("Mật khẩu cần mạnh hơn");
    const cfg=await sb.publicConfig(),token=await captcha(form,cfg.captcha);
    let notice="Đăng ký thành công! Hãy đăng nhập.";
    if(cfg.supabase.enabled){
     const redirect=cfg.appUrl||location.origin+"/";
     const j=await API.post("/api/auth/proxy/signup?redirect_to="+encodeURIComponent(redirect),{email:d.email,password:d.password,data:{name:d.name,role:d.role,grade:Number(d.grade)},...(token?{gotrue_meta_security:{captcha_token:token}}:{})},{timeout:17000,retries:0});
     if(!j.user?.id&&!j.id)throw Error("Chưa xác nhận.");
     if(!j.access_token)notice="Kiểm tra email để xác minh rồi đăng nhập.";
    }else await API.post("/api/register",d);
    if(form.isConnected&&!document.querySelector("#modalBackdrop").classList.contains("hidden"))login(d.email,notice);
   }catch(x){
    st.textContent=x?.name==="AbortError"||x?.status>=500?"Chưa rõ kết quả. Kiểm tra email hoặc thử đăng nhập.":authError(x,"Đăng ký thất bại");
   }finally{submit.disabled=false}
  }
 }
 function forgot(){
  const p=shell("Khôi phục mật khẩu","");p.innerHTML=`<form id="sbForgot" class="auth-form">${emailField('autocomplete="email"')}<button class="auth-primary">Gửi email đặt lại</button><button type="button" class="auth-link" id="backLogin">← Quay lại đăng nhập</button>${statusField}</form>`;p.querySelector("#backLogin").onclick=login;p.querySelector("#sbForgot").onsubmit=async e=>{e.preventDefault();const st=p.querySelector("#authStatus");try{const email=new FormData(e.currentTarget).get("email");await sb.ready();if(sb.enabled()){const redirectTo=(sb.config?.appUrl||location.origin+"/")+"#profile";const {error}=await sb.client.auth.resetPasswordForEmail(email,{redirectTo});if(error)throw error;st.textContent="✅ Đã gửi email đặt lại mật khẩu."}else{const j=await API.post("/api/forgot-password",{email});st.textContent=j.message}}catch(x){st.textContent=authError(x,"Không gửi được email đặt lại mật khẩu")}}
 }
 function bindEyes(root){root.querySelectorAll("[data-eye]").forEach(b=>b.onclick=()=>{const i=b.parentElement.querySelector("input");i.type=i.type==="password"?"text":"password"})}
 async function logout(){if(sb.enabled())await sb.client.auth.signOut().catch(()=>{});else await API.post("/api/logout",{}).catch(()=>{});API.setToken("");bridge.setUser?.(null)}
 return {open,login,register,forgot,logout,setBridge}
})();