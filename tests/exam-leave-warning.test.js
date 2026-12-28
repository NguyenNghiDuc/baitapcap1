"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
function target(){
 const listeners=new Map();
 return {addEventListener(k,f){if(!listeners.has(k))listeners.set(k,new Set());listeners.get(k).add(f)},removeEventListener(k,f){listeners.get(k)?.delete(f)},fire(k,e={}){for(const f of [...(listeners.get(k)||[])])f(e)},count(k){return listeners.get(k)?.size||0}};
}
function setup(root="#content .locked-exam-shell",hash="#practice",meta={}){
 const window=target(),location={hash,pathname:"/",search:""};
 let box=null;const classes=new Set(),document=Object.assign(target(),{
  visibilityState:"visible",body:{classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},dataset:{},appendChild(el){if(el.className==="exam-leave-alert")box=el}},
  querySelector:selector=>selector===root?{}:null,querySelectorAll:()=>[],
  createElement(){const p={},button={};return {hidden:false,setAttribute(){},querySelector:s=>s==="p"?p:button,remove(){if(box===this)box=null}}},dispatchEvent(){}
 });
 const history={state:null,replaceState(_a,_b,url){location.hash=url.includes("#")?"#"+url.split("#").at(-1):""}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../js/exams/exam-lock.js"),"utf8"),{window,document,location,history,CustomEvent:class{},Date});
 const lock=window.ExamLock;assert.equal(lock.enter({root,...meta}),true);
 return {window,document,lock,location,classes,box:()=>box};
}
test("navigation and browser history are blocked while answer buttons are allowed",()=>{
 const a=setup(),outside={target:{closest:s=>s.includes("a,button")?{}:null},preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true}};
 a.document.fire("click",outside);assert.ok(outside.prevented&&outside.stopped);assert.match(a.box().querySelector("p").textContent,/Không được thoát/);
 a.box().querySelector("button").onclick();assert.equal(a.box().hidden,true);
 const inside={target:{closest:s=>s==="#content .locked-exam-shell"?{}:null},preventDefault(){this.prevented=true}};
 a.document.fire("click",inside);assert.equal(inside.prevented,undefined);
 a.location.hash="#home";a.window.fire("hashchange");assert.equal(a.location.hash,"#practice");assert.equal(a.box().hidden,false);
 const unload={preventDefault(){this.prevented=true}};a.window.fire("beforeunload",unload);assert.ok(unload.prevented);assert.equal(unload.returnValue,"");
 a.lock.exit();assert.equal(a.lock.isActive(),false);assert.equal(a.box(),null);assert.equal(a.window.count("beforeunload"),0);assert.equal(a.document.count("click"),0);
});
test("show a warning upon return from another tab without double-counting hidden events",()=>{
 const a=setup();a.document.visibilityState="hidden";a.document.fire("visibilitychange");a.document.fire("visibilitychange");
 assert.equal(a.lock.stats().leaveCount,1);assert.equal(a.box(),null);
 a.document.visibilityState="visible";a.document.fire("visibilitychange");assert.match(a.box().querySelector("p").textContent,/rời màn hình.*1 lần/);
 a.lock.exit();assert.equal(a.document.count("visibilitychange"),0);
});
test("standalone exam locks header navigation and keeps its original URL",()=>{
 const a=setup("#examApp .exam-running","");
 const event={target:{closest:s=>s.includes("a,button")?{}:null},preventDefault(){this.prevented=true},stopImmediatePropagation(){}};
 a.document.fire("click",event);assert.equal(event.prevented,true);assert.match(a.box().querySelector("p").textContent,/Cảnh báo|Không được thoát/);
 a.location.hash="#home";a.window.fire("popstate");assert.equal(a.location.hash,"");
 a.lock.exit();
});

test("focus callback records distinct signals, keeps previous leave count and stops after submit",()=>{
 const signals=[],a=setup(undefined,undefined,{leaveCount:2,onLeave:t=>signals.push(t)});
 a.lock.attempt();
 a.document.visibilityState="hidden";a.document.fire("visibilitychange");a.document.fire("visibilitychange");
 a.document.visibilityState="visible";a.document.fire("visibilitychange");
 a.window.fire("beforeunload",{preventDefault(){}});
 assert.deepEqual(signals,["navigation","tab-hidden","unload"]);assert.equal(a.lock.stats().leaveCount,3);
 a.lock.exit();a.lock.attempt();assert.equal(signals.length,3);
});
