const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const app=fs.readFileSync(path.join(__dirname,"../js/app.js"),"utf8");
test("every practice attempt activates navigation lock and exit records a warning",()=>{
 assert.match(app,/function lockQuiz\(z\)\{window\.ExamLock\?\.enter\(\{title:dr\(\)\.title\(z,D\),leaveCount:.*onLeave:t=>dr\(\)\.focus\("practice",z,state.user,t\)/);
 assert.match(app,/lockQuiz\(z\);/);
 assert.doesNotMatch(app,/if\(z\.examId\)window\.ExamLock\?\.enter/);
 assert.match(app,/function saveExit\(\)\{persistQuiz\(\);window\.ExamLock\?\.attempt\?\.\(\)\}/);
});
test("stale exam lock can be released by normal navigation",()=>{
 assert.match(app,/function nav\(r\)\{if\(window\.ExamLock\?\.isActive\?\.\(\)&&!state\.quiz\)window\.ExamLock\.exit\(\)/);
});
test("home and subject library still bind exercise-start buttons",()=>{
 assert.match(app,/\[data-start\]/);assert.match(app,/function subjects\(\)/);assert.match(app,/function startQuiz\(/);
});
