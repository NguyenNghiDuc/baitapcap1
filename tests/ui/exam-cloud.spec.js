"use strict";
const {test,expect}=require("@playwright/test");
test.use({serviceWorkers:"block"});
test("student's live draft and warnings are shared across devices, only their teacher can read the report",async({page,browser,request})=>{
 const email="cloud-"+Date.now()+"-"+Math.random().toString(36).slice(2)+"@example.test",password="CloudTest1234!";
 const register=await request.post("/api/register",{data:{name:"Học sinh đồng bộ",email,password,grade:4,role:"student"}});
 expect(register.status()).toBe(201);
 const login=async(email,password)=>{
  const r=await request.post("/api/login",{data:{email,password}});expect(r.ok()).toBeTruthy();return (await r.json()).token;
 };
 const token=await login(email,password),token2=await login(email,password),teacher=await login("giaovien@demo.vn","Demo1234!");
 const headers=t=>({Authorization:"Bearer "+t});
 const cr=await request.post("/api/classes",{headers:headers(teacher),data:{name:"Lớp kiểm thử đồng bộ",grade:4}});expect(cr.ok()).toBeTruthy();
 const klass=(await cr.json()).class;
 expect((await request.post("/api/classes/join",{headers:headers(token),data:{code:klass.code}})).ok()).toBeTruthy();
 await page.addInitScript(t=>localStorage.setItem("bt_token",t),token);
 await page.goto("/#home");
 await expect(page.locator("#sideRole")).toHaveText("Học sinh");
 await page.locator('[data-start="math"][data-lesson="g4-mul"]').first().click();
 await expect(page.locator(".locked-exam-shell")).toBeVisible();
 await page.locator(".locked-question-card [data-answer]").first().click();
 await page.locator("#lockedNext").click();
 await page.locator("#lockedSaveExit").click();
 await expect(page.locator(".exam-leave-alert")).toBeVisible();
 const original=await page.evaluate(()=>JSON.parse(localStorage.getItem("bt_quiz")));
 await expect.poll(async()=>{
  const r=await request.get("/api/exam-progress",{headers:headers(token)});
  const d=(await r.json()).drafts?.find(x=>x.attemptId===original.attemptId);
  return d&&[d.payload.i,d.events.some(e=>e.type==="navigation")];
 },{timeout:12000}).toEqual([1,true]);
 const remote=await request.get("/api/teacher/exam-activity",{headers:headers(teacher)});
 expect(remote.ok()).toBeTruthy();
 const row=(await remote.json()).items.find(x=>x.attemptId===original.attemptId);
 expect(row.counts.navigation).toBeGreaterThan(0);expect(row.payload).toBeUndefined();
 expect((await request.get("/api/teacher/exam-activity",{headers:headers(token)})).status()).toBe(403);
 const other=await browser.newContext({baseURL:"http://127.0.0.1:4173",serviceWorkers:"block"});
 try{
  await other.addInitScript(t=>localStorage.setItem("bt_token",t),token2);
  const second=await other.newPage();await second.goto("/#home");
  const card=second.locator(".resume-card").filter({has:second.locator(`[data-resume-id="${original.attemptId}"]`)});
  await expect(card).toContainText("Nhân số tự nhiên",{timeout:12000});
  await expect(card).toContainText("Câu 2/30",{timeout:12000});
  await card.getByRole("button",{name:/Tiếp tục/}).click();
  await expect(second.locator(".locked-progress-card")).toContainText("Câu 2/30");
  const restored=await second.evaluate(()=>JSON.parse(localStorage.getItem("bt_quiz")));
  expect(restored.attemptId).toBe(original.attemptId);expect(restored.start).toBe(original.start);
  expect(restored.answers).toEqual(original.answers);
  second.once("dialog",d=>d.accept());await second.locator("#lockedSubmit").click();
  await expect(second.locator(".result-card")).toBeVisible();
  await expect.poll(async()=>{
   const r=await request.get("/api/exam-progress",{headers:headers(token)});
   return (await r.json()).drafts?.some(x=>x.attemptId===original.attemptId);
  },{timeout:12000}).toBe(false);
 }finally{await other.close()}
});
