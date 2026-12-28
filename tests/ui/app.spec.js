const {test,expect}=require("@playwright/test");
test("home renders without white screen",async({page})=>{await page.goto("/");await expect(page.locator("#content .hero h1")).toBeVisible();await expect(page.locator("#content")).not.toBeEmpty()});
test("polished auth modal has login and register flows",async({page})=>{await page.goto("/");await page.locator("#authBtn").click();await expect(page.locator(".auth-modal")).toBeVisible();await expect(page.getByRole("button",{name:"Đăng nhập",exact:true}).first()).toBeVisible();await page.getByRole("button",{name:"Đăng ký",exact:true}).click();await expect(page.locator("#sbRegisterForm")).toBeVisible();await expect(page.locator("#regPassword")).toBeVisible()});
test("demo admin can login through fallback auth",async({page})=>{test.skip(!process.env.E2E_ADMIN_PASSWORD,"Requires disposable E2E admin fixture");await page.goto("/");await page.locator("#authBtn").click();await page.locator('#sbLoginForm input[name="email"]').fill("admin@demo.vn");await page.locator('#sbLoginForm input[name="password"]').fill(process.env.E2E_ADMIN_PASSWORD||"");await page.locator("#sbLoginForm .auth-primary").click();await expect(page.locator("#sideRole")).toContainText("Quản trị")});
test("Admin opens all students grades from Results screen",async({page})=>{test.skip(!process.env.E2E_ADMIN_PASSWORD,"Requires disposable E2E admin fixture");
 await page.goto("/");
 await page.locator("#authBtn").click();
 await page.locator('#sbLoginForm input[name="email"]').fill("admin@demo.vn");
 await page.locator('#sbLoginForm input[name="password"]').fill(process.env.E2E_ADMIN_PASSWORD||"");
 await page.locator("#sbLoginForm .auth-primary").click();
 await expect(page.locator("#sideRole")).toContainText("Quản trị");
 await page.evaluate(()=>location.hash="#history");
 await expect(page.locator("#adminResultsFilter")).toBeVisible();
 await expect(page.getByRole("heading",{name:/Kết quả toàn bộ học sinh/})).toBeVisible();
 await expect(page.locator("#adminResultsFilter [name='kind']")).toHaveValue("exam");
});
test("exam navigation opens the standalone catalog with 30 paginated subject exams",async({page})=>{
 await page.goto("/#tests");
 await expect(page).toHaveURL(/\/kiem-tra\.html$/);
 await expect(page.locator("#examApp .exam-hero")).toBeVisible();
 await expect(page.locator("#examApp .exam-card [data-exam]")).toHaveCount(30);
 await expect(page.locator("#examApp [data-select-subject]")).toHaveCount(3);
});

test("mobile navigation opens",async({page},testInfo)=>{test.skip(testInfo.project.name!=="mobile","mobile only");await page.goto("/");await page.locator("#menuBtn").click();await expect(page.locator("#sidebar")).toHaveClass(/open/)});

test("exercise navigation works and answers survive reload",async({page})=>{
 await page.goto("/#subjects");
 await expect(page.locator("#lessonResults")).toBeVisible();
 await page.locator("#lessonResults [data-start]").first().click();
 await expect(page).toHaveURL(/#practice$/);
 await expect(page.locator(".locked-exam-shell")).toBeVisible();
 await expect(page.locator(".locked-question-card .options [data-answer]")).toHaveCount(4);
 await page.locator(".locked-question-card [data-answer]").first().click();
 await expect(page.locator(".locked-question-card [data-answer]").first()).toHaveClass(/selected/);
 await page.reload();
 await expect(page).toHaveURL(/#practice$/);
 await expect(page.locator(".locked-exam-shell")).toBeVisible();
 await expect(page.locator(".locked-question-card [data-answer]").first()).toHaveClass(/selected/);
 await page.locator("#lockedNext").click();
 await expect(page.locator(".locked-progress-card")).toContainText("Câu 2/");
});
test("exercise from home opens and can submit",async({page})=>{
 await page.goto("/");
 await page.locator(".lesson-row [data-start]").first().click();
 await expect(page).toHaveURL(/#practice$/);
 await expect(page.locator(".locked-exam-shell")).toBeVisible();
 page.once("dialog",dialog=>dialog.accept());
 await page.locator("#lockedSubmit").click();
 await expect(page.locator(".result-card")).toBeVisible();
 await page.locator("#goHistory").click();
 await expect(page).toHaveURL(/#history$/);
});
test("practice route without a saved quiz offers a way back",async({page})=>{
 await page.goto("/#practice");
 await expect(page.getByText("Chưa có bài tập đang làm")).toBeVisible();
 await page.locator('[data-route="subjects"]').click();
 await expect(page).toHaveURL(/#subjects$/);
});

test("exercise fallback still works if primary renderer is unavailable",async({page})=>{
 await page.goto("/#subjects");await expect(page.locator("#lessonResults")).toBeVisible();
 await page.evaluate(()=>{delete window.LockedExamUI});
 await page.locator("#lessonResults [data-start]").first().click();
 await expect(page.locator("[data-fallback-answer]")).toHaveCount(4);
 await page.locator("[data-fallback-answer]").first().click();
 await expect(page.locator("[data-fallback-answer].selected")).toHaveCount(1);
});

test("admin performance metrics require authentication",async({request})=>{
 const r=await request.get("/api/admin/performance");
 expect(r.status()).toBe(401);
});
test("signed-in admin sees a read-only performance diagnostics dashboard",async({page})=>{
 test.skip(!process.env.E2E_ADMIN_PASSWORD,"Requires disposable E2E admin fixture");
 await page.goto("/");
 await page.locator("#authBtn").click();
 await page.locator('#sbLoginForm input[name="email"]').fill("admin@demo.vn");
 await page.locator('#sbLoginForm input[name="password"]').fill(process.env.E2E_ADMIN_PASSWORD);
 await page.locator("#sbLoginForm .auth-primary").click();
 await expect(page.locator("#sideRole")).toContainText("Quản trị");
 await page.goto("/#performanceMonitor");
 await expect(page.getByRole("heading",{name:/Hiệu năng API/})).toBeVisible();
 await expect(page.getByRole("heading",{name:/Kiểm tra máy chủ/})).toBeVisible();
});

test("grade 4 multiplication and division lessons appear in the library and are playable",async({page})=>{
 await page.goto("/#subjects");
 for(const lesson of ["mul-one","mul-two","div-one","div-two","div-rem","mul-div-ten","mul-div-x","mul-div-word"]){
  await expect(page.locator(`#lessonResults [data-lesson="g4-${lesson}"]`)).toHaveCount(1);
 }
 await page.locator('#lessonResults [data-lesson="g4-div-rem"]').click();
 await expect(page).toHaveURL(/#practice$/);
 await expect(page.locator(".locked-progress-card")).toContainText("Câu 1/30");
 await expect(page.locator(".locked-question-card h2")).toContainText("thương và số dư");
 await expect(page.locator(".locked-question-card [data-answer]")).toHaveCount(4);
 await page.locator(".locked-question-card [data-answer]").first().click();
 await page.locator("#lockedNext").click();
 await expect(page.locator(".locked-progress-card")).toContainText("Câu 2/30");
});
