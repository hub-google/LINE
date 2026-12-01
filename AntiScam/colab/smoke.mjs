/** Colab-compatible API smoke test; no LINE login, no destructive actions. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = await mkdtemp(join(tmpdir(), 'antiscam-colab-'));
const socket = createServer();
await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve));
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const base = \`http://127.0.0.1:\${port}\`;
const password = randomBytes(24).toString('hex');
const env = {
  ...process.env, PORT:String(port), HOST:'127.0.0.1', NODE_ENV:'development',
  STORAGE_DRIVER:'local', STORAGE_FILE:join(DIR,'state.json'),
  ADMIN_PASSWORD:password, WEBHOOK_SECRET:randomBytes(32).toString('hex'),
  DATA_ENCRYPTION_KEY:randomBytes(32).toString('hex'),
  DRY_RUN:'true', AI_ENABLED:'false'
};
const child = spawn(process.execPath, ['src/server.js'], {cwd:ROOT, env, stdio:['ignore','pipe','pipe']});
let log = '';
child.stdout.on('data', buf => {log += String(buf);});
child.stderr.on('data', buf => {log += String(buf);});
async function ready(){
  for (let i=0; i<60; i++) {
    if(child.exitCode !== null) throw Error('API stopped before ready: '+log);
    try {const r=await fetch(base+'/health'); if(r.ok) return;} catch {}
    await new Promise(r=>setTimeout(r,200));
  }
  throw Error('API health timeout: '+log);
}
try {
  await ready();
  const health=await (await fetch(base+'/health')).json();
  assert.equal(health.ok,true);
  assert.equal(health.lineOpenChatConnected,false);
  const login=await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password})});
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const analyze=await fetch(base+'/api/analyze',{method:'POST',headers:{'content-type':'application/json',cookie},
    body:JSON.stringify({text:'官方客服請立即轉帳並輸入驗證碼 https://fraud.example',isNewMember:true})});
  assert.equal(analyze.status,200);
  const risk=await analyze.json();
  assert.equal(risk.simulated,true);
  assert.ok(risk.risk.score>=50);
  const status=await fetch(base+'/api/status',{headers:{cookie}});
  assert.equal(status.status,200);
  const s=await status.json();
  assert.equal(s.dryRun,true);
  assert.equal(s.confirmedSuccess,0);
  assert.equal(s.connector.status,'unavailable');
  console.log('AntiScam Colab smoke PASS: backend, login, risk analysis, dry-run, no live LINE action');
} finally {
  child.kill('SIGTERM');
  await rm(DIR,{recursive:true,force:true});
}
