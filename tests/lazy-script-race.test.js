"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
test("concurrent route renders load a lazy script only once and await its completion",async()=>{
 const scripts=[];let release;
 const document={querySelector:()=>null,addEventListener(){},createElement:()=>({dataset:{},remove(){}}),head:{appendChild:s=>scripts.push(s)}};
 const window={addEventListener(){}};
 const fetch=()=>new Promise(resolve=>{release=()=>resolve({ok:true,json:async()=>({hashes:{}})})});
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../js/perf/loader.js"),"utf8"),{window,document,fetch,setTimeout:()=>0,clearTimeout,console});
 const one=window.PerfLoader.ensureRoute("practice"),two=window.PerfLoader.ensureRoute("practice");
 release();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(scripts.length,1);assert.equal(scripts[0].dataset.lazySrc,"/js/student/quiz-tools.js");
 scripts[0].onload();await Promise.all([one,two]);
 await window.PerfLoader.ensureRoute("practice");assert.equal(scripts.length,1);
});
