const test=require("node:test"),assert=require("node:assert/strict");
global.window={};
require("../js/data.js");
require("../js/math-bank.js");
const D=window.APP_DATA;
const focus=D.lessons.filter(l=>l.subject==="math"&&[4,5].includes(l.grade)&&l.lessonId);
test("grade 4-5 math bank has 18 lessons",()=>assert.equal(focus.length,18));
test("every focused lesson has exactly 30 questions",()=>{
  for(const l of focus){
    const qs=D.questions.filter(q=>q.lessonId===l.lessonId);
    assert.equal(qs.length,30,l.lessonId+" must have 30 questions");
    for(const q of qs){
      assert.equal(q.options.length,4,"each question needs 4 options");
      assert.ok(Number.isInteger(q.answer)&&q.answer>=0&&q.answer<4,"answer index");
      assert.ok(String(q.explain||"").length>=20,"step explanation required");
      assert.equal(q.subject,"math");
      assert.ok([4,5].includes(q.grade));
    }
  }
});
test("focused bank totals 540 questions",()=>assert.equal(D.questions.filter(q=>q.lessonId&&[4,5].includes(q.grade)&&q.subject==="math").length,540));

const units=["mul-one","mul-two","div-one","div-two","div-rem","mul-div-ten","mul-div-x","mul-div-word"];
const extra=units.flatMap(u=>D.questions.filter(q=>q.lessonId==="g4-"+u));
test("240 additional grade 4 multiplication/division questions preserve original lesson IDs and IDs",()=>{
 assert.equal(extra.length,240);
 assert.equal(new Set(D.questions.map(q=>q.id)).size,D.questions.length);
 assert.equal(new Set(extra.map(q=>q.q)).size,240);
 assert.equal(D.questions.find(q=>q.lessonId==="g4-mul").id,400000);
 assert.equal(D.questions.find(q=>q.lessonId==="g4-div").id,400030);
 for(const u of units){
  const l=D.lessons.find(l=>l.lessonId==="g4-"+u);
  assert.ok(l);assert.equal(l.grade,4);assert.equal(l.count,30);
  const questions=extra.filter(q=>q.lessonId===l.lessonId);
  assert.equal(questions.length,30);
  assert.deepEqual(new Set(questions.map(q=>q.level)),new Set(["Dễ","Trung bình","Khó"]));
 }
});
test("every new arithmetic question has exactly one mathematically correct option",()=>{
 for(const q of extra){
  assert.equal(new Set(q.options).size,4,q.q);
  const nums=q.q.match(/\d+/g).map(Number),[a,b]=nums;
  let expected;
  if(q.type==="division-remainder")expected=Math.floor(a/b)+" dư "+(a%b);
  else if(q.type==="find-x"){
   expected=q.q.includes("x ×")?b/a:q.q.includes("x :")?a*b:a/b;
  }else if(q.type==="word-problem"){
   expected=q.q.includes("chia đều")?a/b:a*b;
  }else if(q.type==="multiplication")expected=a*b;
  else if(q.type==="division")expected=a/b;
  else assert.fail("Unexpected question type: "+q.type);
  assert.equal(q.options[q.answer],String(expected),q.q);
  assert.equal(q.options.filter(v=>v===String(expected)).length,1,q.q);
  assert.ok(String(q.explain||"").includes(String(expected).split(" dư ")[0]),q.q+" explanation should include calculation");
 }
});
