import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../../",import.meta.url));
const source=(p)=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");

test("Cloudflare public hostname serves only the isolated release snapshot",()=>{
 const code=source("QueueMonster/cloudflare/monsterport-queue-bridge.mjs");
 assert.match(code,/const PREFIX="\/LINE\/queue-prod"/);
 assert.doesNotMatch(code,/const PREFIX="\/LINE\/booking"/);
 assert.match(code,/const TEST_PREFIX="\/LINE\/booking"/);
 assert.match(code,/independent-release-origin/);
});

test("normal commits deploy only to the test area",()=>{
 const yaml=source(".github/workflows/line-saas-pages.yml");
 assert.match(yaml,/branches: \[main\]/);
 assert.match(yaml,/github\.ref == 'refs\/heads\/main'/);
 assert.match(yaml,/git -C "\$pubdir" add -- booking\/ saas\//);
 assert.doesNotMatch(yaml,/queue-prod/);
});

test("production promotion writes only the isolated release area",()=>{
 const yaml=source(".github/workflows/queue-monster-production-release.yml");
 assert.match(yaml,/branches: \[release\]/);
 assert.match(yaml,/workflow_dispatch/);
 assert.match(yaml,/inputs\.confirmation == 'RELEASE'/);
 assert.match(yaml,/rm -rf "\$pubdir\/queue-prod"/);
 assert.match(yaml,/git -C "\$pubdir" add -A -- queue-prod\//);
 assert.match(yaml,/refs\/heads\/release/);
 assert.doesNotMatch(yaml,/rm -rf "\$pubdir\/booking"/);
});

test("the MAIN publish step includes every built route and QR dependency without changing other Pages roots",()=>{
 const yaml=source(".github/workflows/line-saas-pages.yml");
 const start=yaml.indexOf("          for product in booking saas; do");
 const end=yaml.indexOf("          # Only touch booking/",start);
 assert.ok(start>=0&&end>start,"locate the workflow’s real staging step");
 const stage=yaml.slice(start,end).split("\n").map(line=>line.slice(10)).join("\n");
 const tmp=mkdtempSync(path.join(tmpdir(),"queue-pages-stage-")),build=path.join(tmp,"line-saas-dist"),pages=path.join(tmp,"pages");
 const marks=["booking/retained-old-link.html","saas/retained-old-link.html","queue-prod/release.json","workforce-test/unrelated.html"];
 try{
  const result=spawnSync(process.execPath,[".github/scripts/build-line-saas.mjs",build],{cwd:root,
   env:{...process.env,GITHUB_SHA:"1".repeat(40)},encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  for(const file of marks){const dest=path.join(pages,file);mkdirSync(path.dirname(dest),{recursive:true});writeFileSync(dest,"untouched:"+file);}
  const copy=spawnSync("bash",["-c",'set -euo pipefail\npubdir="$1"\n'+stage,"stage-test",pages],
   {env:{...process.env,RUNNER_TEMP:tmp},encoding:"utf8"});
  assert.equal(copy.status,0,copy.stderr);
  const built=readdirSync(build,{recursive:true,withFileTypes:true}).filter(x=>x.isFile())
   .map(x=>path.relative(build,path.join(x.parentPath,x.name)));
  for(const required of ["index.html","home.html","demo.html","board.html","pickup-board.html","directory.html",
   "my-records.html","merchant-register.html","site-auth.css","site-auth.js","public-config.js","booking-theme.css",
   "release.json","vendor/qrcode.min.js","vendor/QR-CODE-LICENSE"]){
   assert.ok(built.includes(required),required+" is required in the publishable build");
  }
  const missing=[];
  for(const name of ["booking","saas"])for(const file of built){
   const published=path.join(pages,name,file);
   if(!existsSync(published)){missing.push(name+"/"+file);continue;}
   assert.equal(readFileSync(published).compare(readFileSync(path.join(build,file))),0,name+"/"+file);
  }
  assert.deepEqual(missing.sort(),[],"test publishing must mirror the built payload, including the pickup shell and QR code library");
  for(const file of marks)assert.equal(readFileSync(path.join(pages,file),"utf8"),"untouched:"+file);
 }finally{
  rmSync(tmp,{recursive:true,force:true});
 }
});
