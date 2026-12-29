"use strict";
const {test,expect}=require("@playwright/test");
test.use({serviceWorkers:"block"});
async function fillRegistration(page,email){
 await page.goto("/?auth=register");
 const form=page.locator("#sbRegisterForm");
 await expect(form).toBeVisible();
 await form.locator('[name="name"]').fill("Học sinh kiểm thử");
 await form.locator('[name="email"]').fill(email);
 await form.locator('[name="password"]').fill("SignupTest1234!");
 await form.locator('input[type="checkbox"]').check();
 await form.locator(".auth-primary").click();
}
test("registration switches immediately to sign in with the email prefilled",async({page})=>{
 const email="signup-"+Date.now()+"-"+Math.random().toString(36).slice(2)+"@example.test";
 await fillRegistration(page,email);
 const login=page.locator("#sbLoginForm");
 await expect(login).toBeVisible();
 await expect(login.locator('[name="email"]')).toHaveValue(email);
 await expect(login.locator("#authStatus")).toContainText("Đăng ký thành công");
 await expect(login.locator('[name="password"]')).toHaveValue("");
 expect(await page.evaluate(()=>localStorage.getItem("bt_token"))).toBeNull();
 await login.locator('[name="password"]').fill("SignupTest1234!");
 await login.locator(".auth-primary").click();
 await expect(page.locator("#sideRole")).toHaveText("Học sinh");
});
test("Supabase registration does not wait for the SDK or create a browser session",async({page})=>{
 await page.route("**/api/public-config",r=>r.fulfill({json:{supabase:{enabled:true,url:"https://project.example.test",publishableKey:"test-public-key"},captcha:{},appUrl:"https://app.example.test/"}}));
 await page.route("**/supabase.min.js",r=>r.abort());
 let requestBody;
 await page.route("**/api/auth/proxy/signup?**",r=>{requestBody=r.request().postDataJSON();return r.fulfill({json:{access_token:"not-a-login-token",user:{id:"example-user"}}})});
 await fillRegistration(page,"supabase-signup@example.test");
 await expect(page.locator("#sbLoginForm")).toBeVisible();
 await expect(page.locator('#sbLoginForm [name="email"]')).toHaveValue("supabase-signup@example.test");
 expect(requestBody.email).toBe("supabase-signup@example.test");
 expect(await page.evaluate(()=>localStorage.getItem("bt_token"))).toBeNull();
});
