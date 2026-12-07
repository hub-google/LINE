
/* LINE Workforce static client. Demo runs against an intentionally isolated, fictional Supabase tenant. */
const API='https://unapiwajmgqqtdkixaab.supabase.co';
const KEY='sb_publishable_L09XC4Tekm6cZaPTTczm3g_Aap-SOSy'; // Publishable, never service_role.
const DEMO_ID='98d3505c-cbe6-46ed-a95a-13672e6d98f4';
// Explicit opt-in for private devices; shared devices retain session-only authentication.
const WF_AUTH_KEY='wm_auth',WF_REMEMBER_KEY='wm_auth_remember_v1';
function wfRememberedAuth(){
 try{
  const r=JSON.parse(localStorage.getItem(WF_REMEMBER_KEY)||'null');
  if(!r)return null;
  if(!Number.isFinite(r.until)||r.until<=Date.now()||!r.session?.refresh_token){
   localStorage.removeItem(WF_REMEMBER_KEY);return null;
  }
  return r.session;
 }catch{return null;}
}
function wfReadAuth(){
 try{
  const s=JSON.parse(sessionStorage.getItem(WF_AUTH_KEY)||'null');
  if(s?.token&&s?.user)return s;
  const r=wfRememberedAuth();
  if(r?.token&&r?.user){sessionStorage.setItem(WF_AUTH_KEY,JSON.stringify(r));return r;}
 }catch{}
 return null;
}
function wfSaveAuth(session,remember){
 try{sessionStorage.setItem(WF_AUTH_KEY,JSON.stringify(session));}catch{}
 try{
  if(remember){
   const prior=JSON.parse(localStorage.getItem(WF_REMEMBER_KEY)||'null');
   const until=prior?.until>Date.now()?prior.until:Date.now()+7*86400000;
   localStorage.setItem(WF_REMEMBER_KEY,JSON.stringify({session,until}));
  }else localStorage.removeItem(WF_REMEMBER_KEY);
 }catch{}
}
function wfClearAuth(){
 try{sessionStorage.removeItem(WF_AUTH_KEY);}catch{}
 try{localStorage.removeItem(WF_REMEMBER_KEY);}catch{}
}

// The LINE MINI App has its own independently deployed page; the original /workforce/ is always a normal website.
const wfMiniMode=/(?:^|\/)(?:workforce-mini|mini)(?:\/|\/index\.html)?$/.test(location.pathname);
const wfWebQuery=new URLSearchParams(location.search);
const wfWebView=wfMiniMode?'':(wfWebQuery.get('view')||'');
const wfWebDeepLink=!wfMiniMode&&(wfWebQuery.has('invite')||wfWebQuery.has('wqr')||wfWebQuery.has('code')||/^(?:#)?(?:.*&)?(?:invite|access_token|type)=/.test(location.hash||''));
const wfWebExplicit=!wfMiniMode&&(['trial','login','register','workspace'].includes(wfWebView)||wfWebDeepLink);
const wfWebTrial=wfWebView==='trial'&&!wfWebDeepLink;
function wfWebRoute(view){
 if(!wfWebExplicit)return;
 const u=new URL(location.href);u.searchParams.set('view',view);u.searchParams.delete('tab');
 history.replaceState(null,'',u.pathname+u.search+u.hash);
}
// Cloudflare serves MINI at /mini/, while the separate GitHub Pages test entry is /workforce-mini/.
// The official Work domain defaults to Published; test and review deployments require an explicit environment.
const wfMiniEnvironment=new URLSearchParams(location.search).get('line_env')||
 (location.hostname==='work.monsterport.com'?'published':'developing');
const wfMiniEnvironmentNames={developing:'開發測試',review:'送審測試',published:'正式發布'};
// OA rich-menu deep links are deliberately read only after liff.init() resolves.
// LINE temporarily stores link parameters in liff.state during initialization.
const wfMiniMenuTabs=new Set(['punch','schedule','requests','approvals','inbox','overview']);
function wfMiniOpenRequestedTab(){
 if(!wfMiniMode)return;
 const target=new URLSearchParams(location.search).get('tab');
 if(target&&wfMiniMenuTabs.has(target))setTab(target);
}
const TABS={
 overview:['工作總覽','掌握團隊今天的排班、打卡及待審事項。'],
 schedule:['排班管理','查看、建立與發布班表，避免排班時間重疊。'],
 punch:['出勤打卡','上下班打卡並查看自己的出勤紀錄。'],
 requests:['差勤申請','分別提出請假、加班及補卡申請，查看審核進度。'],
 approvals:['審核中心','主管審核請假、補卡與加班申請，紀錄不可重複核准。'],
 employees:['員工與分店','管理企業員工、部門分店與聘僱型態。'],
 reports:['工時報表','查詢員工出勤與假期額度，匯出 CSV。'],
 settings:['系統資訊','檢視資料庫狀態、測試模式與功能限制。']
};
const app={mode:'demo',token:null,user:null,tenantId:DEMO_ID,tenants:[],data:null,tab:'overview',date:today(),focusMember:'',busy:false};
const $=id=>document.getElementById(id);
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function dayAdd(s,n){const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function taiDay(s){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s));}
function taiTime(s){return new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(s));}
function taiStamp(s){return new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(s));}
function tzIso(input){if(!input)return '';return new Date(input+':00+08:00').toISOString();}
function status(v){const names={published:'已發布',draft:'草稿',cancelled:'已取消',withdrawn:'已撤回',pending:'待審核',approved:'已核准',rejected:'已駁回',active:'在職',inactive:'停用'};return '<span class="chip '+esc(v)+'">'+esc(names[v]||v)+'</span>';}
function kind(v){return ({IN:'上班',OUT:'下班',BREAK_START:'休息開始',BREAK_END:'休息結束',leave:'請假',correction:'補卡',overtime:'加班',swap:'換班',annual:'特休',sick:'病假',personal:'事假',other:'其他假'})[v]||v;}
function person(id){return (app.data?.members||[]).find(x=>x.id===id);}
function branch(id){return (app.data?.branches||[]).find(x=>x.id===id);}
function personLabel(id){return esc(person(id)?.display_name||'未知員工');}
function options(items,labelFn,selected=''){return items.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===selected?'selected':'')+'>'+esc(labelFn(x))+'</option>').join('');}
function role(){if(app.mode==='demo')return 'owner';return (app.data?.members||[]).find(x=>x.tenant_id===app.tenantId&&x.user_id===app.user?.id)?.role||'employee';}
function manager(){return app.mode==='demo'||['owner','hr','manager'].includes(role());}
function banner(m,err=false){$('toast').insertAdjacentHTML('beforeend','<div class="toast '+(err?'error':'')+'">'+esc(m)+'</div>');setTimeout(()=>{const e=$('toast').firstElementChild;if(e)e.remove();},4800);}
let wfAuthGeneration=0;
let wfWorkspaceGeneration=0;
function wfWorkspaceScope(){
 return [app.mode,app.tenantId,app.user?.id??null,wfAuthGeneration,wfWorkspaceGeneration].join('|');
}
async function call(url,method='GET',data=null,token=KEY,retry=true){const requestGeneration=wfAuthGeneration;const headers={apikey:KEY};if(token!==KEY)headers.Authorization='Bearer '+token;if(data!==null)headers['Content-Type']='application/json';if(method==='HEAD')headers.Prefer='count=exact';if(method==='POST'||method==='PATCH')headers.Prefer=(method==='POST'&&['/rest/v1/wm_tenants','/rest/v1/wm_members'].includes(url)?'return=minimal':'return=representation');const res=await fetch(API+url,{method,headers,body:data===null?undefined:JSON.stringify(data),cache:'no-store'});const text=await res.text();let j;try{j=text?JSON.parse(text):null;}catch{j={message:text.slice(0,200)};}if(!res.ok&&res.status===401&&retry&&token!==KEY){if(requestGeneration!==wfAuthGeneration)throw Error('登入身分已變更，請重新操作');const renewed=(app.token&&token!==app.token)?app.token:await renewSession();return call(url,method,data,renewed,false);}if(!res.ok)throw Object.assign(Error(j?.message||j?.error_description||j?.error||'連線失敗 ('+res.status+')'),{httpStatus:res.status});
 if(method==='HEAD'){
  const count=/\/(\d+)$/.exec(res.headers.get('content-range')||'');
  if(!count||!Number.isSafeInteger(Number(count[1])))throw Error('無法確認查詢筆數');
  return Number(count[1]);
 }
 return j;}
let wfRenewInFlight=null;
// Parallel API reads can all expire together. Supabase rotates refresh tokens,
// so deduplicate refreshes to prevent valid users being signed out.
async function renewSession(){
 if(wfRenewInFlight)return wfRenewInFlight;
 const generation=wfAuthGeneration,expectedUser=app.user?.id;
 wfRenewInFlight=(async()=>{
  const saved=wfReadAuth()||{};
  if(!saved.refresh_token)throw Error('登入已過期，請重新登入企業帳號');
  const response=await fetch(API+'/auth/v1/token?grant_type=refresh_token',{
   method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},
   body:JSON.stringify({refresh_token:saved.refresh_token}),cache:'no-store'
  });
  const value=await response.json();
  if(!response.ok||!value.access_token)throw Error('登入有效期已結束，請重新登入');
  if(generation!==wfAuthGeneration||!app.token||app.user?.id!==expectedUser||app.mode!=='real')throw Error('登入身分已變更，舊憑證更新已取消');
  app.token=value.access_token;app.user=value.user||saved.user;
  wfSaveAuth({token:app.token,user:app.user,
   refresh_token:value.refresh_token||saved.refresh_token,expires_at:value.expires_at||0},!!wfRememberedAuth());
  return app.token;
 })();
 try{return await wfRenewInFlight;}
 finally{wfRenewInFlight=null;}
}
async function demo(action='snapshot',data={}){return call('/rest/v1/rpc/wm_demo_api','POST',{p_action:action,p_data:data});}
async function query(table,params=''){return call('/rest/v1/'+table+'?'+params,'GET',null,app.token);}
async function reload(silent=false){
 if(app.busy){app.reloadQueued=true;$('connectionLabel').textContent='資料更新中';return;}
 const scope=wfWorkspaceScope(),mode=app.mode,userId=app.user?.id;
 let data=null,tenants=app.tenants,tenant=app.tenantId;
 // Keep in-flight rows local, even when a later request requires the same tenant again.
 const obsolete=()=>app.reloadQueued||scope!==wfWorkspaceScope();
 const restart=()=>{app.busy=false;app.reloadQueued=false;return reload(true);};
 app.busy=true;$('connectionLabel').textContent='資料更新中';if(!silent)$('appContent').innerHTML='<div class="loading">資料更新中，請稍後...</div>';
 try{
  if(mode==='demo'){
   const [snapshot,leaveSnapshot,anomalySnapshot,scheduleRules,memberBranches]=await Promise.all([
    demo(),call('/rest/v1/rpc/wm_demo_leave_api','POST',{p_action:'snapshot',p_data:{}}),
    call('/rest/v1/rpc/wm_demo_attendance_api','POST',{p_action:'snapshot',p_data:{}}),
    call('/rest/v1/rpc/wm_demo_schedule_api','POST',{p_action:'snapshot',p_data:{}}),
    call('/rest/v1/rpc/wm_demo_branch_support','POST',{p_action:'snapshot',p_data:{}})]);
   data={...snapshot,...leaveSnapshot,...anomalySnapshot,scheduleRules,memberBranches};
  }
  else if(app.token){
   tenants=await query('wm_tenants','select=id,name,is_demo&order=name');
   if(obsolete())return restart();
   if(!tenants.some(t=>t.id===tenant))tenant=tenants[0]?.id||'';
   if(tenant){
    const p='tenant_id=eq.'+encodeURIComponent(tenant);
    const [branches,members,shifts,punches,requests,entitlements,availability,departments,templates,requirements,notifications,corrections,leavePolicies,attendanceRuleRows,requestDocs,scheduleRuleRows,memberBranches,qrSettings,leaveCancellations,availabilityPolicy,leaveAmendments]=await Promise.all([
     query('wm_branches','select=*&'+p+'&order=name'),query('wm_members','select=id,tenant_id,branch_id,user_id,display_name,employee_code,role,employment_type,status,created_at,department_id,reports_to,job_title,hired_on,left_on,skills&'+p+'&order=employee_code'),
     query('wm_shifts','select=*&'+p+'&order=starts_at.desc&limit=600'),query('wm_punches','select=*&'+p+'&order=punched_at.desc&limit=600'),
     query('wm_requests','select=*&'+p+'&order=created_at.desc&limit=300'),query('wm_leave_entitlements','select=*&'+p),
     query('wm_availability','select=*&'+p+'&limit=200'),
     query('wm_departments','select=*&'+p),query('wm_shift_templates','select=*&'+p),query('wm_staffing_requirements','select=*&'+p),
     query('wm_notifications','select=*&'+p+'&order=created_at.desc&limit=200'),
     query('wm_attendance_adjustments','select=*&'+p+'&limit=300'),query('wm_leave_policies','select=*&'+p+'&order=effective_from.desc'),
     query('wm_attendance_rules','select=*&'+p+'&limit=1'),query('wm_request_documents','select=*&'+p+'&order=created_at.desc&limit=300'),
     query('wm_schedule_rules','select=*&'+p+'&order=effective_from.desc&limit=10'),
     query('wm_member_branches','select=*&'+p+'&order=active_from.desc'),
     query('wm_branch_qr_settings','select=*&'+p),
     call('/rest/v1/rpc/wm_list_leave_cancellations','POST',{p_tenant:tenant},app.token),
     call('/rest/v1/rpc/wm_get_availability_policy','POST',{p_tenant:tenant},app.token),
     call('/rest/v1/rpc/wm_list_leave_amendments','POST',{p_tenant:tenant},app.token) ]);
    if(obsolete())return restart();
    if(members.some(m=>m.user_id===userId&&['owner','hr'].includes(m.role))){
      const wages=await call('/rest/v1/rpc/wm_staff_wages','POST',{p_tenant:tenant},app.token);
      if(obsolete())return restart();
      const lookup=new Map((wages||[]).map(w=>[w.member_id,w.hourly_rate]));
      members.forEach(m=>{m.hourly_rate=lookup.has(m.id)?lookup.get(m.id):null;});
    }
    data={tenant:tenants.find(t=>t.id===tenant),branches,members,shifts,punches,requests,
      entitlements,availability,departments,templates,requirements,notifications,
      corrections,leavePolicies,attendanceRules:attendanceRuleRows[0]||null,requestDocs,scheduleRules:scheduleRuleRows.find(x=>x.effective_from<=today())||null,memberBranches,qrSettings,leaveCancellations,availabilityPolicy,leaveAmendments,
      leaveBalances:{},requestStages:[],server_at:new Date().toISOString()};
    const selected=wfSelectMember(members,app.focusMember,mode,tenant,userId);
    if(selected){
      const balanceOn=today();
      const [balances,steps]=await Promise.all([
       call('/rest/v1/rpc/wm_leave_balances','POST',{p_tenant:tenant,p_member:selected,p_on:balanceOn},app.token),
       call('/rest/v1/rpc/wm_request_step_status','POST',{p_tenant:tenant},app.token)]);
      data.leaveBalanceOn=balanceOn;data.leaveBalances[selected]=balances;
      data.requestStages=steps;
    }
   }
  }
  if(obsolete())return restart();
  app.tenantId=tenant;app.tenants=tenants;app.data=data;
  $('connectionLabel').textContent=app.data?'資料已同步':'尚未登入';
  if(!silent)banner(app.data?'已取得最新資料':'請先登入或建立企業');
 }catch(e){
  if(obsolete())return restart();
  $('connectionLabel').textContent='資料庫連線異常';
  if(!silent)banner(e.message,true);
  $('appContent').innerHTML='<div class="error">'+esc(e.message)+'<p><button class="btn" id="retryLoad" data-action="retryLoad">重新載入</button></p></div>';
  app.busy=false;return;
 }
 app.busy=false;
 render();
}
async function action(name,data){
 if(app.busy)throw Error('上一個操作仍在處理中，請勿重複送出');
 app.busy=true;
 try{
  let result;
  if(app.mode==='demo'){result=await demo(name,name==='shift_status'?{id:data.id,status:data.status}:data);}
  else{
   if(!app.token||!app.tenantId)throw Error('請先登入企業');
   const tenant_id=app.tenantId;
   if(name==='employee')result=await call('/rest/v1/wm_members','POST',{tenant_id,branch_id:data.branch_id,display_name:data.name,employee_code:data.code,role:data.role||'employee',employment_type:data.employment_type||'full_time'},app.token);
   else if(name==='branch')result=await call('/rest/v1/wm_branches','POST',{tenant_id,name:data.name},app.token);
   else if(name==='shift')result=await call('/rest/v1/wm_shifts','POST',{tenant_id,member_id:data.member_id,branch_id:data.branch_id,starts_at:data.starts_at,ends_at:data.ends_at,status:data.status||'published',notes:data.notes||'',created_by:app.user.id},app.token);
   else if(name==='shift_status')result=await wfPatchSingleShiftStatus(data,tenant_id);
   else if(name==='request'&&data.kind==='overtime')result=await call('/rest/v1/rpc/wm_submit_overtime_request','POST',
    {p_member:data.member_id,p_start:data.starts_at,p_end:data.ends_at,p_reason:data.reason||'',p_timing:data.overtime_timing},app.token);
   else if(name==='request')result=await call('/rest/v1/rpc/wm_submit_request','POST',{p_member:data.member_id,p_kind:data.kind,p_start:data.starts_at,p_end:data.ends_at,p_reason:data.reason||'',p_leave_kind:data.leave_kind||null,p_target_member:null},app.token);
   else if(name==='availability')result=await call('/rest/v1/wm_availability','POST',{tenant_id,member_id:data.member_id,starts_at:data.starts_at,ends_at:data.ends_at,available:data.available,note:data.note||''},app.token);
   else throw Error('尚未支援此操作');
  }
  if(name==='request'&&app.mode==='real'&&app.tab==='requests')wfResetRequestHistory(true);
  closeModal();app.busy=false;await reload(true);banner(name==='request'?'申請已送出，等待審核':name==='clock'?'打卡已完成':'操作已完成');
  return result;
 }catch(e){app.busy=false;banner(e.message,true);throw e;}
}
function setTab(tab){if(!TABS[tab])return;if(tab==='punch'&&app.tab!==tab)wfLatestPunchState=null;if(tab!==app.tab&&(tab==='anomalies'||app.tab==='anomalies')){wfMissingCorrectionPending=null;wfAttendanceCaseSearch=null;wfAttendanceCaseForm=null;}if(tab!==app.tab&&(tab==='requests'||app.tab==='requests')){wfResetRequestHistory(wfHistoryEdited);wfLeaveBalanceView=null;}if(app.tab==='schedule'&&tab!==app.tab){app.scheduleMonthDay=null;wfPeriodCalendarState=null;wfCancelledHistory=null;wfPendingAvailability=null;wfPendingForm=null;wfAutoWork=null;app.autoSuggestions=null;}if(app.tab==='inbox'&&tab!==app.tab){wfUnreadInbox=null;wfInboxMark=null;}if(app.tab==='reports'&&tab!==app.tab){wfWeeklyRequest=null;wfWeeklyReport=null;app.attendanceDetailDraft=null;wfInvalidateAttendanceDetail();}if(tab!==app.tab&&(tab==='periods'||app.tab==='periods'))wfPeriodRequest=null;app.tab=tab;document.querySelectorAll('[data-tab]').forEach(el=>el.classList.toggle('active',el.dataset.tab===tab));document.querySelector('.sidebar').classList.remove('open');render();}
function heading(actions=''){const d=TABS[app.tab];$('pageTitle').textContent=d[0];$('pageName').textContent=d[0];$('pageDescription').textContent=d[1];$('pageActions').innerHTML=actions;}
function stat(label,value,note=''){return '<div class="stat"><div class="label">'+esc(label)+'</div><div class="value">'+esc(value)+'</div><div class="note">'+esc(note)+'</div></div>';}
function table(head,rows){return '<div class="table-wrap"><table class="data-table"><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.join(''):'<tr><td colspan="'+head.length+'" class="empty">目前沒有資料</td></tr>')+'</tbody></table></div>';}
function tr(cells){return '<tr>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';}
function panel(title,content,actions=''){return '<div class="panel"><div class="section-title"><h2>'+title+'</h2>'+actions+'</div>'+content+'</div>';}
function rowButtons(id,mode){if(!manager())return '';if(mode==='shift')return '<button class="btn small danger" data-action="cancelShift" data-id="'+id+'">取消班次</button>';if(mode==='draft')return '<button class="btn small" data-action="publishShift" data-id="'+id+'">發布</button>';return '';}
function memberFilter(selected='',name='member_id'){let arr=app.data?.members||[];if(app.mode==='real'&&!manager())arr=arr.filter(m=>m.user_id===app.user?.id);return '<select name="'+name+'" required>'+options(arr,m=>m.display_name,selected)+'</select>';}
function branchFilter(selected='',name='branch_id'){return '<select name="'+name+'" required>'+options(app.data?.branches||[],b=>b.name,selected)+'</select>';}
function wfSelectMember(members,focus,mode,tenant,userId){
 if(members.some(m=>m.id===focus))return focus;
 const own=members.find(m=>m.tenant_id===tenant&&m.user_id===userId);
 const manages=mode==='demo'||['owner','hr','manager'].includes(own?.role);
 return (mode==='real'&&!manages?own:members.find(m=>m.role==='employee')||members[0])?.id||'';
}
function getSelected(){
 app.focusMember=wfSelectMember(app.data?.members||[],app.focusMember,app.mode,app.tenantId,app.user?.id);
 return app.focusMember;
}
function requestShortcutButtons(){
 return '<div class="request-shortcuts"><button type="button" class="btn primary" data-action="newLeaveRequest">＋ 請假</button><button type="button" class="btn" data-action="newOvertimeRequest">＋ 加班</button><button type="button" class="btn" data-action="newCorrectionRequest">＋ 補卡</button></div>';
}
function overview(){
 const d=app.data,m=d.members||[],s=d.shifts||[],req=d.requests||[],p=d.punches||[];
 const todayShifts=s.filter(x=>taiDay(x.starts_at)===today()&&x.status==='published');
 const todayPunch=p.filter(x=>taiDay(x.punched_at)===today());
 const pending=req.filter(x=>x.status==='pending');
 heading(requestShortcutButtons());
 const cards='<div class="cards">'+stat('員工總數',m.filter(x=>x.status==='active').length,'目前在職人數')+stat('今日排班',todayShifts.length,'已發布的班次')+stat('今日打卡',todayPunch.length,'伺服器實際紀錄')+stat('待審申請',pending.length,'請假、加班、補卡')+'</div>';
 const shiftRows=todayShifts.sort((a,b)=>a.starts_at.localeCompare(b.starts_at)).map(s=>tr([personLabel(s.member_id),esc(branch(s.branch_id)?.name||''),taiTime(s.starts_at)+'–'+taiTime(s.ends_at),status(s.status)]));
 const act=p.slice(0,6).map(x=>'<li><span><b>'+personLabel(x.member_id)+'</b>　'+esc(kind(x.kind))+'</span><small>'+taiStamp(x.punched_at)+'</small></li>').join('')||'<li class="muted">尚無打卡紀錄</li>';
 const reqRows=pending.slice(0,6).map(x=>tr([personLabel(x.member_id),esc(kind(x.kind)),taiDay(x.starts_at),status(x.status)]));
 $('appContent').innerHTML=cards+'<div class="panels">'+panel('今日排班',table(['員工','分店','時間','狀態'],shiftRows),'<button class="btn small" data-action="gotoSchedule">完整班表</button>')+panel('最近打卡','<ul class="activity">'+act+'</ul>')+'</div>'+panel('待審核申請',table(['員工','項目','開始日期','狀態'],reqRows),'<button class="btn small" data-action="gotoApprovals">進入審核</button>');
}
function schedule(){
 const date=app.date,view=app.scheduleView||'week',signedScope=wfPeriodCalendarContext();
 const current=signedScope?wfPeriodCalendarCurrent():null,calendarReady=!signedScope||current?.status==='ready';
 const visible=calendarRows(),focus=wfScheduleMonthFocus();
 const d=new Date(date+'T12:00:00Z'),mon=dayAdd(date,-((d.getUTCDay()+6)%7));
 const byDay=new Map();
 for(const shift of visible){
  const day=taiDay(shift.starts_at);
  if(!byDay.has(day))byDay.set(day,[]);
  byDay.get(day).push(shift);
 }
 let days;
 if(view==='day')days=[date];
 else if(view==='month'){
  const first=date.slice(0,7)+'-01',dow=(new Date(first+'T12:00:00Z').getUTCDay()+6)%7;
  days=Array.from({length:42},(_,i)=>dayAdd(first,i-dow));
 }else days=Array.from({length:7},(_,i)=>dayAdd(mon,i));
 heading(manager()?'<button class="btn primary" data-action="newShift"'+
  (focus?' aria-label="'+esc(focus)+' 新增班次"':'')+'>＋ 新增班次</button>':'');
 const cards=days.map((day,index)=>dateCard(day,view,byDay.get(day)||[],index,focus)).join('');
 const grid=view==='week'?'<div class="schedule-week">'+cards+'</div>':view==='month'?
  '<p class="muted wf-month-guide">選一天可查看該日起班的完整明細。列印與匯出仍包含整月可見班次。</p>'+
  '<div class="schedule-week wf-month-grid">'+Array.from('一二三四五六日',label=>'<span class="wf-month-weekday">'+label+'</span>').join('')+cards+'</div>':
  '<div style="overflow-x:auto"><div class="schedule-week" style="min-width:250px;grid-template-columns:1fr">'+cards+'</div></div>';
 const shown=focus?byDay.get(focus)||[]:visible;
 const rows=shown.map(x=>[personLabel(x.member_id),esc(branch(x.branch_id)?.name||''),taiStamp(x.starts_at),
  taiStamp(x.ends_at),status(x.status),rowButtons(x.id,x.status==='draft'?'draft':'shift')]);
 const details=focus?focus+' 班表明細':(view==='day'?'當日':view==='month'?'本月':'本週')+'班表明細';
 const header=focus?'<button type="button" class="btn small" data-extra="allMonthSchedule">顯示整月</button>':'';
 const stepLabel=view==='day'?'一天':view==='month'?'個月':'一週';
 $('appContent').innerHTML='<div class="panel"><div class="toolbar"><div class="field"><label>'+
  (view==='week'?'查看週次':'查看日期')+'</label><input id="weekPicker" class="filter" type="date" value="'+esc(date)+'"></div>'+
  '<button class="btn" data-action="prevWeek">上'+stepLabel+'</button>'+
  '<button class="btn" data-action="nextWeek">下'+stepLabel+'</button><button class="btn" data-action="todayWeek">今天</button></div>'+
  (calendarReady?grid:wfPeriodCalendarNotice(current))+'</div>'+
  (calendarReady?'<div id="wfScheduleDetails">'+panel(details,
   (view==='month'?'<p class="muted" role="status">'+(focus?'該日 ':'本月 ')+shown.length+' 筆班次</p>':'')+
   (view==='month'?wfScheduleMonthTable(rows):table(['員工','分店','開始','結束','狀態','操作'],rows.map(tr))),header)+'</div>':'');
 if(signedScope&&!current)void wfLoadPeriodCalendar();
}
// A selected month day filters display only; export, batching and drag/drop still use the full verified period.
function wfScheduleMonthFocus(){
 const state=app.scheduleMonthDay;
 if(!state)return '';
 if(app.scheduleView!=='month'||app.date!==state.anchor||state.scope!==wfWorkspaceScope()){
  app.scheduleMonthDay=null;return '';
 }
 return state.day;
}
function wfSelectScheduleMonthDay(day){
 if(app.tab!=='schedule'||app.scheduleView!=='month')return;
 if(day&&(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day.slice(0,7)!==app.date.slice(0,7)||
  !Number.isFinite(Date.parse(day))||dayAdd(day,0)!==day))return;
 const previous=wfScheduleMonthFocus();
 app.scheduleMonthDay=day&&day!==previous?{day,anchor:app.date,scope:wfWorkspaceScope()}:null;
 render();
 const restore=day||previous;
 const button=restore?document.querySelector('[data-extra="monthScheduleDay"][data-day="'+restore+'"]'):null;
 if(button){
  button.focus({preventScroll:true});
  if(!day)button.scrollIntoView?.({block:'center',behavior:'instant'});
 }
}
function wfScheduleMonthTable(rows){
 const labels=['員工','分店','開始','結束','狀態','操作'];
 if(!rows.length)return '<p class="muted">無班次</p>';
 return table(labels,rows.map(r=>'<tr>'+r.map((cell,i)=>
  '<td data-label="'+labels[i]+'">'+cell+'</td>').join('')+'</tr>'));
}
// The status is inferred only from the latest confirmed *raw* server event, not the device clock.
let wfLatestPunchState=null;
function wfOwnPunchContext(){
 if(app.mode!=='real'||!app.token||!app.user?.id||!app.data)return null;
 const member=app.data.members?.find(m=>m.tenant_id===app.tenantId&&m.user_id===app.user.id&&m.status==='active');
 if(!member)return null;
 return {scope:wfWorkspaceScope(),snapshot:app.data,tenant:app.tenantId,member:member.id,branch:member.branch_id};
}
function wfSamePunchContext(a,b){
 return !!a&&!!b&&a.scope===b.scope&&a.snapshot===b.snapshot&&a.member===b.member&&a.branch===b.branch;
}
function wfReadPunchStateHtml(state){
 if(state?.phase==='loading')return '<p class="muted">正在核對伺服器的最後打卡紀錄…</p>';
 if(state?.phase!=='ready')return '<p class="muted">目前無法確認打卡狀態；請連線並重新查詢。</p>';
 const latest=state.event;
 if(!latest)return '<p>伺服器沒有你的原始打卡紀錄。</p>';
 const labels={IN:'上班未結束',OUT:'已打下班卡',BREAK_START:'休息尚未結束',BREAK_END:'休息結束，上班未結束'};
 return '<p><strong>'+esc(labels[latest.kind])+'</strong>（依最近原始打卡）</p>'+
  '<p>最近一次伺服器認定的打卡時間：<time datetime="'+esc(latest.punched_at)+'">'+esc(taiStamp(latest.punched_at))+'</time></p>'+
  (latest.kind==='OUT'?'':'<p class="muted">跨日仍顯示最後一筆，不代表人在場；若前一班漏打，請送補卡。</p>');
}
function wfLatestPunchPanel(){
 if(app.mode==='demo')return '<div class="inset"><p class="muted">公開 DEMO，不顯示企業員工的打卡狀態。打卡以伺服器記錄為準。</p></div>';
 const context=wfOwnPunchContext();
 const state=navigator.onLine!==false&&wfSamePunchContext(context,wfLatestPunchState?.context)?wfLatestPunchState:null;
 return '<div class="inset" id="wfLatestPunchStatus"><strong>我的打卡狀態</strong>'+
  '<div id="wfLatestPunchContent" role="status" aria-live="polite">'+
  wfReadPunchStateHtml(context&&!state&&navigator.onLine!==false?{phase:'loading'}:state)+'</div></div>';
}
async function wfRefreshLatestPunch(){
 const context=wfOwnPunchContext(),visible=$('wfLatestPunchContent');
 if(!context||!visible||app.tab!=='punch'||navigator.onLine===false||
    wfSamePunchContext(wfLatestPunchState?.context,context))return;
 const state={context,phase:'loading',event:null};
 wfLatestPunchState=state;
 let expiry;
 try{
  const params=new URLSearchParams({select:'id,tenant_id,member_id,kind,punched_at',
   tenant_id:'eq.'+context.tenant,member_id:'eq.'+context.member,order:'punched_at.desc,id.desc',limit:'1'});
  const rows=await Promise.race([query('wm_punches',params.toString()),new Promise((_,reject)=>{
   expiry=setTimeout(()=>reject(Error('打卡狀態查詢逾時')),12000);
  })]);
  if(!Array.isArray(rows)||rows.length>1)throw Error('無法確認打卡狀態');
  const event=rows[0]||null;
  if(event&&(!event.id||event.member_id!==context.member||event.tenant_id!==context.tenant||
     !['IN','OUT','BREAK_START','BREAK_END'].includes(event.kind)||!Number.isFinite(Date.parse(event.punched_at))))
   throw Error('無法確認打卡狀態');
  if(navigator.onLine!==false){state.phase='ready';state.event=event;}
  else state.phase='unknown';
 }catch{state.phase='unknown';}
 finally{clearTimeout(expiry);}
 if(wfLatestPunchState===state&&app.tab==='punch'&&wfSamePunchContext(context,wfOwnPunchContext())){
  const node=$('wfLatestPunchContent');
  if(node)node.innerHTML=wfReadPunchStateHtml(state);
 }
}
function punch(){
 const own=wfOwnPunchContext(),sel=app.mode==='demo'?getSelected():own?.member;
 const punches=(app.data.punches||[]).filter(x=>x.member_id===sel).slice(0,40);
 heading();
 const history=table(['時間（台灣）','類型','來源'],punches.map(x=>tr([taiStamp(x.punched_at),esc(kind(x.kind)),esc(x.source||'web')])));
 const disabled=app.mode==='real'&&(!own||navigator.onLine===false);
 const buttons=['IN','OUT','BREAK_START','BREAK_END'].map(k=>'<button type="button" data-action="clock" data-kind="'+k+'" class="btn '+(k==='IN'?'primary':'')+'" '+(disabled?'disabled':'')+'>'+esc(kind(k))+'打卡</button>').join('');
 const identity=app.mode==='demo'?'<div class="notice warning">DEMO 可切換虛構員工模擬操作；正式模式不允許替其他員工打卡。</div><div class="field"><label for="punchMember">員工</label><select id="punchMember">'+options(app.data.members,x=>x.display_name,sel)+'</select></div>':
  '<p>打卡員工：'+(own?personLabel(own.member):'未確認在職身分')+'；所屬分店：'+esc(own?branch(own.branch)?.name||'未設定':'—')+'</p>'+
  (navigator.onLine===false?'<p class="notice warning">目前離線，不能打卡。請連線後核對最近的伺服器紀錄。</p>':'');
 $('appContent').innerHTML='<div class="split">'+panel('快速打卡',identity+
  '<p class="muted">定位資訊由使用者授權後才會讀取。沒有 GPS 的測試門市仍可打卡。</p><div class="flex">'+buttons+
  '</div><div id="wfPunchRecovery" role="status">'+wfPunchRecoveryHtml(own)+'</div>'+wfLatestPunchPanel())+panel('最近打卡紀錄',history)+'</div>';
 void wfRefreshLatestPunch();
}
function wfVisibleTimelineRequest(id){
 if(app.mode!=='real'||!app.token||!app.user?.id||!['requests','approvals'].includes(app.tab)||
  !/^[a-f0-9-]{36}$/i.test(id||''))return null;
 const candidates=app.tab==='requests'?wfRequestHistoryPage()?.rows:app.data?.requests;
 const req=candidates?.find(r=>r.id===id&&r.tenant_id===app.tenantId&&['leave','overtime','correction'].includes(r.kind));
 if(!req)return null;
 const mine=app.data?.members?.some(m=>m.tenant_id===app.tenantId&&m.status==='active'&&m.user_id===app.user.id&&m.id===req.member_id);
 return mine||wfCanReview(req.member_id)?req:null;
}
function wfRequestTimelineButton(r){
 return wfVisibleTimelineRequest(r.id)?'<button type="button" class="btn small" data-extra="requestTimeline" data-id="'+esc(r.id)+'">簽核歷程</button>':'—';
}
function wfRequestActionLabel(action){
 const match=/^approval_stage_([1-9][0-9]?)$/.exec(action);
 if(match)return '第 '+match[1]+' 關通過';
 const amend=/^leave_amendment_stage_([1-9][0-9]?)$/.exec(action);
 if(amend)return '改期申請第 '+amend[1]+' 關通過';
 const labels={
  submitted:'送出申請',approved:'申請最終核准',rejected:'申請遭駁回',withdrawn:'撤回申請',
  correction_approved:'補卡最終核准',correction_rejected:'補卡遭駁回',
  leave_cancel_requested:'送出取消申請',leave_cancel_approved:'同意取消請假',
  leave_cancel_rejected:'取消申請遭駁回',leave_amendment_requested:'送出改期申請',
  leave_amendment_approved:'同意請假改期',leave_amendment_rejected:'改期申請遭駁回'
 };
 return Object.hasOwn(labels,action)?labels[action]:'其他已記錄的處理';
}
function wfRequestTimelineOrder(a,b){
 const lowerThanMillisecond=t=>Number((/\.(\d+)(?:Z|[+-]\d\d(?::?\d\d)?)$/i.exec(t)?.[1]||'').padEnd(6,'0').slice(3,6));
 const time=Date.parse(a.at)-Date.parse(b.at)||lowerThanMillisecond(a.at)-lowerThanMillisecond(b.at);
 if(time)return time;
 // Stage audit and final decision can share the stored timestamp in a single transaction.
 const rank=k=>{
  if(k==='submitted'||k.endsWith('_requested'))return 0;
  const stage=/^(?:approval_stage|leave_amendment_stage)_(\d+)$/.exec(k);
  return stage?Number(stage[1]):100;
 };
 return rank(a.action)-rank(b.action)||a.id.localeCompare(b.id);
}
async function wfReadRequestTimeline(id,stillOpen=()=>true){
 const request=wfVisibleTimelineRequest(id);
 if(!request)throw Error('無法確認此申請的簽核歷程查閱權限');
 const scope=wfWorkspaceScope(),tenant=app.tenantId,snapshot=app.data,tab=app.tab;
 const check=()=>{
  if(!stillOpen()||scope!==wfWorkspaceScope()||snapshot!==app.data||app.tab!==tab||
     wfVisibleTimelineRequest(id)!==request)throw Error('申請或登入範圍已變更，請重新查詢');
 };
 const confirmRequest=async()=>{
  check();
  const selected=tab==='requests'?wfRequestHistoryPage():null;
  const params=selected?wfRequestHistoryParams(selected.criteria,selected.member):new URLSearchParams({tenant_id:'eq.'+tenant});
  params.set('select',selected?'id,tenant_id,member_id,kind,status,created_at':'id,tenant_id,member_id,kind,status');
  params.set('id','eq.'+id);params.set('limit','2');
  const rows=await query('wm_requests',params.toString());check();
  const r=Array.isArray(rows)&&rows.length===1?rows[0]:null;
  if(!r||r.id!==id||r.tenant_id!==tenant||r.member_id!==request.member_id||r.kind!==request.kind||(selected&&r.created_at!==request.created_at)||
     !['pending','approved','rejected','withdrawn','cancelled'].includes(r.status))
   throw Error('無法由伺服器確認這筆申請或查閱權限');
  return r;
 };
 const before=await confirmRequest();
 const events=await wfReadTenantKeyset('wm_request_actions',{
  select:'id,tenant_id,request_id,action,at',request_id:'eq.'+id
 },tenant,check);
 const after=await confirmRequest();
 if(before.status!==after.status)throw Error('申請狀態剛完成更新，請重新查詢');
 if(events.some(r=>r.request_id!==id||typeof r.action!=='string'||!r.action||typeof r.at!=='string'||!Number.isFinite(Date.parse(r.at))))
  throw Error('簽核事件不完整，未顯示部分歷程');
 const rows=events.sort(wfRequestTimelineOrder)
  .map(r=>({when:r.at,event:wfRequestActionLabel(r.action)}));
 return {status:after.status,rows};
}
async function wfOpenRequestTimeline(id){
 const selected=wfVisibleTimelineRequest(id);
 if(!selected)throw Error('無法確認此申請的簽核歷程查閱權限');
 openModal('申請簽核歷程','<div id="wfRequestTimelineBody" role="status">正在核對這筆申請的簽核事件…</div>');
 const scope=wfWorkspaceScope(),body=$('wfRequestTimelineBody');
 const live=()=>body?.isConnected&&$('wfRequestTimelineBody')===body&&scope===wfWorkspaceScope();
 try{
  const result=await wfReadRequestTimeline(id,live);
  if(!live())return;
  body.innerHTML='<p>目前申請狀態：'+status(result.status)+'</p>'+
   '<p class="muted">關卡通過不等於最終核准。只顯示伺服器有保存、且目前身分可讀取的事件。</p>'+
   (result.rows.length?table(['時間（台灣）','簽核動作'],result.rows.map(r=>tr([esc(taiStamp(r.when)),esc(r.event)]))):
    '<p>查不到可核對的簽核紀錄，不代表沒有進行過審核。</p>');
 }catch(error){if(live())body.textContent=error.message;}
}
const wfHistoryKinds=[['all','全部'],['leave','請假'],['overtime','加班'],['correction','補卡']];
const wfHistoryPageSize=25;
let wfHistoryFilters=null,wfHistoryState=null,wfHistoryAuto=null,wfHistoryEdited=false;
function wfResetRequestHistory(resetFilters=false){
 wfHistoryState=null;wfHistoryAuto=null;wfHistoryEdited=false;
 if(resetFilters)wfHistoryFilters=null;
}
function wfQueueRequestHistory(){
 if(app.tab!=='requests'||app.mode!=='real'||!app.token||!app.user?.id||!app.data||app.busy||
   wfHistoryEdited||wfCurrentRequestHistory())return;
 const key=wfRequestHistoryKey(),data=app.data;
 if(wfHistoryAuto?.key===key&&wfHistoryAuto.data===data)return;
 const pending={key,data};wfHistoryAuto=pending;
 return Promise.resolve().then(()=>{
  if(wfHistoryAuto!==pending)return;
  wfHistoryAuto=null;
  if(app.tab==='requests'&&!app.busy&&app.data===data&&key===wfRequestHistoryKey()&&!wfHistoryEdited&&!wfCurrentRequestHistory())
   return wfLoadRequestHistory();
 }).catch(err=>{if(app.tab==='requests'&&key===wfRequestHistoryKey())banner(err.message,true);});
}
function wfHistoryCriteria(){
 return wfHistoryFilters||{from:dayAdd(today(),-30),to:today(),type:'all'};
}
function wfRequestHistoryKey(){
 const {from,to,type}=wfHistoryCriteria();
 return [wfWorkspaceScope(),role(),from,to,type].join('|');
}
function wfCurrentRequestHistory(){
 if(app.tab!=='requests'||wfHistoryState?.key!==wfRequestHistoryKey()||wfHistoryState.data!==app.data)wfHistoryState=null;
 return wfHistoryState;
}
function wfRequestHistoryPage(){
 const page=wfCurrentRequestHistory();
 return page?.status==='ready'?page:null;
}
function wfRequestHistoryParams(criteria,member){
 const params=new URLSearchParams({tenant_id:'eq.'+app.tenantId});
 params.append('created_at','gte.'+new Date(criteria.from+'T00:00:00+08:00').toISOString());
 params.append('created_at','lt.'+new Date(dayAdd(criteria.to,1)+'T00:00:00+08:00').toISOString());
 if(criteria.type!=='all')params.set('kind','eq.'+criteria.type);
 if(member)params.set('member_id','eq.'+member);
 return params;
}
function wfRequestHistoryOrder(a,b){
 const tail=t=>Number((/\.(\d+)(?:Z|[+-]\d\d(?::?\d\d)?)$/i.exec(t)?.[1]||'').padEnd(6,'0').slice(3,6));
 return Date.parse(b.created_at)-Date.parse(a.created_at)||tail(b.created_at)-tail(a.created_at)||b.id.localeCompare(a.id);
}
async function wfLoadRequestHistory(direction='first'){
 if(app.tab!=='requests'||app.mode!=='real'||!app.token||!app.user?.id)throw Error('請先確認企業登入');
 const criteria={...wfHistoryCriteria()},valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&dayAdd(d,0)===d;
 if(!valid(criteria.from)||!valid(criteria.to)||criteria.to<criteria.from||criteria.to>dayAdd(criteria.from,30)||
   !wfHistoryKinds.some(x=>x[0]===criteria.type))throw Error('請選擇連續 31 日內的有效期間');
 const old=wfCurrentRequestHistory();
 if(old?.status==='loading')return;
 if(direction!=='first'&&old?.status!=='ready')return;
 let cursors=direction==='next'&&old.more?[...old.cursors,old.rows.at(-1)]:
  direction==='prior'&&old.cursors.length?[...old.cursors.slice(0,-1)]:[];
 const tenant=app.tenantId,user=app.user.id,expectedRole=role(),data=app.data;
 const state={key:wfRequestHistoryKey(),criteria,cursors,data,status:'loading'};wfHistoryEdited=false;wfHistoryAuto=null;wfHistoryState=state;
 const current=()=>wfCurrentRequestHistory()===state;
 const check=()=>{if(!current())throw Error('日期、類型或企業已變更');};
 render();
 try{
  const verify=()=>wfVerifyScopedScheduleRole(tenant,user,expectedRole,check,'申請紀錄');
  const own=await verify();check();
  const member=expectedRole==='employee'?own.id:'';
  const list=wfRequestHistoryParams(criteria,member),cursor=cursors.at(-1);
  list.set('select','id,tenant_id,member_id,kind,status,leave_kind,overtime_timing,correction_type,starts_at,ends_at,created_at');
  list.set('order','created_at.desc,id.desc');list.set('limit',String(wfHistoryPageSize+1));
  if(cursor)list.set('or','(created_at.lt.'+cursor.created_at+',and(created_at.eq.'+cursor.created_at+',id.lt.'+cursor.id+'))');
  const count=async([type])=>{
   const q=wfRequestHistoryParams({...criteria,type},member);
   q.set('select','id');q.set('limit','1');
   const n=await call('/rest/v1/wm_requests?'+q.toString(),'HEAD',null,app.token);check();
   if(!Number.isSafeInteger(n)||n<0)throw Error('無法核對期間內的申請筆數');
   return [type,n];
  };
  const [rows,countEntries]=await Promise.all([query('wm_requests',list.toString()),Promise.all(wfHistoryKinds.map(count))]);
  check();
  const bound=list.getAll('created_at').map(v=>Date.parse(v.slice(v.indexOf('.')+1))),known=['leave','overtime','correction','swap'];
  if(!Array.isArray(rows)||rows.length>wfHistoryPageSize+1||rows.some((r,i)=>{
   const at=Date.parse(r.created_at),prior=i?rows[i-1]:cursor;
   return r.tenant_id!==tenant||!/^[-a-f0-9]{36}$/i.test(r.id||'')||!/^[-a-f0-9]{36}$/i.test(r.member_id||'')||
    (member&&r.member_id!==member)||!known.includes(r.kind)||(criteria.type!=='all'&&r.kind!==criteria.type)||
    !['pending','approved','rejected','withdrawn','cancelled'].includes(r.status)||
    !Number.isFinite(at)||at<bound[0]||at>=bound[1]||!Number.isFinite(Date.parse(r.starts_at))||
    !Number.isFinite(Date.parse(r.ends_at))||(prior&&wfRequestHistoryOrder(prior,r)>=0);
  }))throw Error('申請回應超出範圍');
  const counts=Object.fromEntries(countEntries),more=rows.length>wfHistoryPageSize,shown=Math.min(rows.length,wfHistoryPageSize);
  const shownThrough=cursors.length*wfHistoryPageSize+shown;
  if((more?counts[criteria.type]<=shownThrough:counts[criteria.type]!==shownThrough)||
     counts.leave+counts.overtime+counts.correction>counts.all)
   throw Error('申請可能剛有異動，請重查');
  if((await verify()).id!==own.id)throw Error('企業成員已變更');
  check();Object.assign(state,{status:'ready',rows:rows.slice(0,wfHistoryPageSize),counts,member,more});
 }catch{
  if(current())state.status='error';
 }finally{if(current())render();}
}
function wfChangeHistoryCriteria(patch){
 wfHistoryFilters={...wfHistoryCriteria(),...patch};wfHistoryEdited=true;wfHistoryAuto=null;wfHistoryState=null;
}
async function wfOpenHistoryReason(id){
 const currentPage=wfRequestHistoryPage(),r=currentPage?.rows.find(row=>row.id===id);
 if(!r)throw Error('請在已查詢的申請中選擇紀錄');
 openModal('申請說明','<p id="wfHistoryReason" role="status">正在確認申請及權限…</p>');
 const body=$('wfHistoryReason');
 const live=()=>body?.isConnected&&$('wfHistoryReason')===body&&wfRequestHistoryPage()===currentPage;
 try{
  const filters=wfRequestHistoryParams(currentPage.criteria,currentPage.member);
  filters.set('id','eq.'+id);filters.set('select','id,tenant_id,member_id,kind,created_at,reason');filters.set('limit','2');
  const data=await query('wm_requests',filters.toString());
  if(!live())return;
  const row=Array.isArray(data)&&data.length===1?data[0]:null;
  if(!row||row.id!==id||row.tenant_id!==r.tenant_id||row.member_id!==r.member_id||row.kind!==r.kind||row.created_at!==r.created_at)
   throw Error('查不到已授權的這筆申請');
  body.textContent=row.reason||'此筆申請沒有說明。';
 }catch{if(live())body.textContent='無法確認查閱權限或連線失敗。';}
}
// The existing recent-panel action stays unchanged. Only fill the gap for older
// own pending requests that are present in a freshly scoped history page.
const wfHistoricWithdrawals=new Map();
function wfHistoricWithdrawal(id){
 const page=wfRequestHistoryPage(),r=page?.rows.find(x=>x.id===id);
 if(app.mode!=='real'||!app.token||!app.user?.id||!r||r.tenant_id!==app.tenantId||
   !/^[a-f0-9-]{36}$/i.test(id)||!['leave','overtime'].includes(r.kind)||r.status!=='pending')return null;
 const owner=(app.data?.members||[]).find(m=>m.id===r.member_id&&m.tenant_id===app.tenantId&&
  m.user_id===app.user.id&&m.status==='active');
 if(!owner||(app.data?.requests||[]).some(x=>x.id===id&&x.member_id===owner.id&&x.status==='pending'))return null;
 return {page,row:r,owner};
}
function wfHistoricWithdrawalButton(row){
 if(!wfHistoricWithdrawal(row.id))return '';
 return ' <button type="button" class="btn small danger" data-extra="withdrawHistoricRequest" data-id="'+
  esc(row.id)+'" aria-label="撤回這筆待審申請">撤回</button>';
}
async function wfWithdrawHistoricRequest(id){
 const selected=wfHistoricWithdrawal(id);
 if(!selected)throw Error('只能撤回目前可查詢的本人待審請假或加班');
 const scope=wfWorkspaceScope(),tenant=app.tenantId,user=app.user.id,expectedRole=role();
 const key=scope+'|'+id;
 if(wfHistoricWithdrawals.has(key))return;
 const flight={};wfHistoricWithdrawals.set(key,flight);
 const check=()=>{
  const current=wfHistoricWithdrawal(id);
  if(scope!==wfWorkspaceScope()||current?.row!==selected.row||current?.page!==selected.page||
    current?.owner!==selected.owner||wfHistoricWithdrawals.get(key)!==flight)
   throw Error('查詢條件或登入範圍已變更，未送出撤回');
 };
 const verify=async()=>{
  check();
  const active=await wfVerifyScopedScheduleRole(tenant,user,expectedRole,check,'本人申請');
  if(active.id!==selected.owner.id)throw Error('員工身分已變更，未送出撤回');
  const q=wfRequestHistoryParams(selected.page.criteria,active.id);
  q.set('id','eq.'+id);q.set('kind','eq.'+selected.row.kind);q.set('status','eq.pending');q.set('limit','2');
  q.set('select','id,tenant_id,member_id,kind,status,created_at,starts_at,ends_at');
  const rows=await query('wm_requests',q.toString());check();
  const r=Array.isArray(rows)&&rows.length===1?rows[0]:null,v=selected.row;
  if(!r||r.tenant_id!==tenant||r.member_id!==active.id||r.id!==id||r.kind!==v.kind||r.status!=='pending'||
    r.created_at!==v.created_at||r.starts_at!==v.starts_at||r.ends_at!==v.ends_at)
   throw Error('這筆申請已變更或不再待審，未送出撤回');
 };
 try{
  await verify();check();
  if(!confirm('撤回後不得恢復，確定嗎？'))return;
  check();await verify();check();
  // Use the original locked, ownership-checked RPC, history and reload path.
  await action('withdraw',{id});
 }finally{if(wfHistoricWithdrawals.get(key)===flight)wfHistoricWithdrawals.delete(key);}
}
function wfHistoryFiltersMarkup(info){
 const {from,to,type}=wfHistoryCriteria(),busy=info?.status==='loading';
 return '<div class="toolbar"><div class="field"><label for="wfHistoryFrom">送出起日（台灣）</label><input type="date" id="wfHistoryFrom" value="'+esc(from)+'"></div>'+
  '<div class="field"><label for="wfHistoryTo">送出迄日（台灣）</label><input type="date" id="wfHistoryTo" value="'+esc(to)+'"></div>'+
  '<button type="button" class="btn" data-extra="queryRequestHistory" '+(busy?'disabled':'')+'>'+ (busy?'查詢中…':'查詢申請')+'</button></div>'+
  '<div class="request-filters" role="group" aria-label="篩選申請項目">'+wfHistoryKinds.map(([k,label])=>
   '<button type="button" data-action="filterRequests" data-kind="'+k+'" aria-pressed="'+(type===k)+'" class="request-filter '+(type===k?'active':'')+'">'+
   label+(info?.status==='ready'?' <span>'+info.counts[k]+'</span>':'')+'</button>').join('')+'</div>'+
  '<p class="muted">筆數只統計所選台灣起迄日及此身分可見的申請。說明須開啟指定紀錄才讀取。</p>';
}
function wfHistoryFooter(info){
 if(info?.status!=='ready')return '<p class="muted" role="status">'+(info?.status==='error'?'無法確認完整或授權資料；請重查。':
  info?.status==='loading'?'正在讀取所選申請…':'選擇起迄日及種類，查詢最多連續 31 日。')+'</p>';
 const page=info.cursors.length+1;
 return '<div class="toolbar"><span>第 '+page+' 頁 · 本頁 '+info.rows.length+' 筆，共 '+info.counts[info.criteria.type]+' 筆</span>'+
  (page>1?'<button type="button" class="btn" data-extra="priorRequestHistory">上一頁</button>':'')+
  (info.more?'<button type="button" class="btn" data-extra="nextRequestHistory">下一頁</button>':'')+'</div>';
}
function requests(){
 const demoMode=app.mode==='demo',info=demoMode?null:wfCurrentRequestHistory();
 const sel=getSelected(),allReq=demoMode?(app.data.requests||[]).slice(0,50):(info?.rows||[]);
 const filter=app.requestFilter||'all',req=demoMode&&filter!=='all'?allReq.filter(x=>x.kind===filter):allReq;
 const counts={all:allReq.length,leave:0,overtime:0,correction:0};
 for(const item of allReq){if(Object.prototype.hasOwnProperty.call(counts,item.kind))counts[item.kind]++;}
 const filterBar=demoMode?'<div class="request-filters" role="group" aria-label="篩選申請項目">'+
  [['all','全部'],['leave','請假'],['overtime','加班'],['correction','補卡']].map(([k,label])=>
  '<button type="button" class="request-filter '+(filter===k?'active':'')+'" aria-pressed="'+(filter===k)+'" data-action="filterRequests" data-kind="'+k+'">'+label+' <span>'+counts[k]+'</span></button>').join('')+'</div>':wfHistoryFiltersMarkup(info);
 heading(requestShortcutButtons());
 const rows=req.map(x=>tr([personLabel(x.member_id),esc(kind(x.kind))+(x.kind==='leave'?' · '+esc(kind(x.leave_kind)):'')+(x.kind==='overtime'?' · '+(x.overtime_timing==='advance'?'事前申請':x.overtime_timing==='retroactive'?'事後補提':'未分類'):'')+(x.kind==='correction'?' · '+esc(x.correction_type||(String(x.reason||'').match(/^【([^】]+)】/)||[])[1]||'未分類'):'') ,
 taiStamp(x.starts_at),taiStamp(x.ends_at),status(x.status),demoMode?esc(x.reason||'—'):
 '<button type="button" class="btn small" data-extra="requestHistoryReason" data-id="'+esc(x.id)+'">查看說明</button>',wfRequestTimelineButton(x)+wfHistoricWithdrawalButton(x)]));
 const verifiedBalances=(app.data.leaveBalances||{})[sel]||[];
 const balances=verifiedBalances.length?verifiedBalances.map(b=>
   '<div class="bar-row"><span>'+esc(b.label)+' · '+esc(b.year)+'</span>'+
   '<strong>可用 '+Number(b.remaining_hours).toFixed(1)+' 小時</strong></div>'+
   '<p class="muted">'+esc(b.yearly_basis==='anniversary'?'週年制':'曆年制')+
   '；核定 '+Number(b.granted_hours).toFixed(1)+
   '、結轉 '+Number(b.carryover_hours).toFixed(1)+
   '、已核准 '+Number(b.approved_hours).toFixed(1)+
   '、待審占用 '+Number(b.pending_hours).toFixed(1)+' 小時</p>').join(''):
   '<p class="muted">尚未為這位員工設定生效中的假別政策。</p>';;
 const requestTable=demoMode||info?.status==='ready'?table(['員工','項目','開始','結束','結果','說明',demoMode?'歷程':'歷程／操作'],rows):'';
 $('appContent').innerHTML=panel('申請紀錄',filterBar+requestTable+(demoMode?'':wfHistoryFooter(info)))+'<div class="split">'+panel('假期額度',demoMode?'<div class="field"><label>查詢員工</label><select id="balanceMember">'+options(app.data.members,x=>x.display_name,sel)+'</select></div>'+balances:wfLeaveBalancePanel(sel))+panel('申請注意事項','<div class="notice">核准後會記錄審核時間與結果。原始出勤紀錄不會因申請或補卡被覆寫。</div><p class="muted">'+(demoMode?'目前的額度是示範資料，不代表法定特休、病假給付的自動法令計算。':'假期額度依企業假別政策與目前紀錄計算，不是法定給付或薪資工時認定。')+'</p>')+'</div>';
 if(!demoMode)void wfQueueRequestHistory();
}
function approvals(){
 heading();
 const req=(app.data.requests||[]);const pending=req.filter(x=>x.status==='pending');
 const rows=req.map(x=>tr([personLabel(x.member_id),esc(kind(x.kind)),esc(kind(x.leave_kind||'')),taiStamp(x.starts_at),taiStamp(x.ends_at),status(x.status),
 x.status==='pending'&&manager()?'<div class="flex"><button class="btn small primary" data-action="approve" data-id="'+x.id+'">核准</button><button class="btn small danger" data-action="reject" data-id="'+x.id+'">駁回</button></div>':'<span class="muted">'+esc(x.decision_note||'已處理')+'</span>',wfRequestTimelineButton(x)]));
 $('appContent').innerHTML='<div class="cards">'+stat('待審件數',pending.length,'待處理的全部申請')+stat('已核准',req.filter(x=>x.status==='approved').length,'累計件數')+stat('已駁回',req.filter(x=>x.status==='rejected').length,'累計件數')+stat('申請總量',req.length,'全部申請')+'</div>'+panel('簽核工作清單',table(['員工','申請','假別','開始','結束','狀態','操作','歷程'],rows))+
 (!manager()?'<div class="notice warning">只有主管或人資可以執行審核。</div>':'');
}
function employees(){
 heading(manager()?'<button class="btn primary" data-action="newEmployee">＋ 新增員工</button>':'');
 const rows=(app.data.members||[]).map(x=>tr(['<span class="person"><span class="avatar">'+esc(x.display_name[0]||'?')+'</span>'+esc(x.display_name)+'</span>',esc(x.employee_code),esc(branch(x.branch_id)?.name||'—'),esc(({owner:'擁有者',manager:'店長',hr:'人資',employee:'員工'})[x.role]||x.role),esc(x.employment_type==='part_time'?'兼職':'正職'),status(x.status)]));
 $('appContent').innerHTML=panel('企業員工　'+app.data.members.length+' 人',table(['姓名','員工編號','分店','角色','聘僱型態','狀態'],rows))+
 panel('分店據點',table(['分店','定位打卡','範圍'],app.data.branches.map(x=>tr([esc(x.name),x.gps_required?'需要 GPS':'未強制 GPS',esc(x.radius_m)+' 公尺']))),manager()?'<button class="btn small" data-action="newBranch">＋ 新增分店</button>':'')+
 '<div class="notice warning">公開 DEMO 的員工皆為虛構人物。正式企業邀請請使用「組織與權限」；LINE 綁定請使用「LINE 通知」，需配置正式 Channel。</div>';
}
let wfWeeklyReport=null,wfWeeklyRequest=null;
function wfValidWeeklyDate(day){return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&dayAdd(day,0)===day;}
function wfWeeklyKey(){
 return [wfWorkspaceScope(),app.date,role()].join('|');
}
function wfCurrentWeeklyReport(){
 return app.tab==='reports'&&wfWeeklyReport?.data===app.data&&wfWeeklyReport.key===wfWeeklyKey()?wfWeeklyReport:null;
}
async function wfQueryWeeklyReport(){
 const key=wfWeeklyKey(),data=app.data,from=app.date,tenant=app.tenantId,user=app.user?.id,expectedRole=role(),mode=app.mode;
 if(!wfValidWeeklyDate(from))
  throw Error('請選擇有效的起始日期');
 if(wfWeeklyRequest?.key===key&&wfWeeklyRequest.data===data)throw Error('正在查詢本週工時');
 const to=dayAdd(from,6),request={key,data};
 wfWeeklyRequest=request;wfWeeklyReport=null;
 const current=()=>wfWeeklyRequest===request&&app.tab==='reports'&&data===app.data&&key===wfWeeklyKey();
 const check=()=>{if(!current())throw Error('查詢日期、企業或登入身分已變更');};
 const verify=async()=>{
  check();
  if(!user||!tenant||!app.token)throw Error('無法驗證查詢身分');
  const m=await query('wm_members',new URLSearchParams({select:'id,tenant_id,user_id,role,status',tenant_id:'eq.'+tenant,
   user_id:'eq.'+user,status:'eq.active',limit:'2'}).toString());
  check();
  if(!Array.isArray(m)||m.length!==1||m[0].tenant_id!==tenant||m[0].user_id!==user||m[0].role!==expectedRole||
    m[0].status!=='active'||!m[0].id||!['owner','hr','manager','employee'].includes(expectedRole))
   throw Error('無法確認目前的工時報表權限');
  return m[0].id;
 };
 render();
 try{
  const member=mode==='demo'?null:await verify();
  const {people,entries,rows:daily}=await wfRunAttendanceQuery({from,to,check});
  const codes=new Set(people.map(m=>m.employee_code));
  if(codes.size!==people.length||people.some(m=>!m.employee_code))throw Error('無法確認員工身份，未產生週報');
  const paired=new Map(people.map(m=>[m.employee_code,{minutes:0,valid:0,incomplete:false}]));
  for(const d of daily){
   const a=paired.get(d.code);
   if(d.observedMinutes!==null){a.minutes+=d.observedMinutes;a.valid++;}
   if(d.comparisonStatus==='原始打卡不完整')a.incomplete=true;
  }
  const events=new Map();
  for(const e of entries){const day=taiDay(e.punched_at);if(day>=from&&day<=to)events.set(e.member_id,(events.get(e.member_id)||0)+1);}
  if(mode!=='demo'&&await verify()!==member)throw Error('登入員工身分已變更');
  check();
  wfWeeklyReport={key,data,rows:people.map(m=>{
   const p=paired.get(m.employee_code);
   return {code:m.employee_code,name:m.display_name,branch:branch(m.branch_id)?.name||'',count:events.get(m.id)||0,
    minutes:p.incomplete&&!p.valid?null:p.minutes,incomplete:p.incomplete};
  })};
 }finally{
  if(current()){wfWeeklyRequest=null;render();}
 }
}
function reports(){
 const start=app.date,end=start?dayAdd(start,6):'',loaded=wfCurrentWeeklyReport(),rows=loaded?.rows||[];
 const busy=wfWeeklyRequest?.key===wfWeeklyKey()&&wfWeeklyRequest.data===app.data;
 heading('<button class="btn primary" data-action="exportCsv" '+(!loaded?'disabled':'')+'>⬇ 匯出週報 CSV</button>');
 $('appContent').innerHTML=(loaded?'<div class="cards">'+stat('期間',start.slice(5)+'～'+end.slice(5),'台灣起訖日')+
  stat('區間打卡筆數',rows.reduce((a,b)=>a+b.count,0),'上下班與休息事件')+
  stat('已配對工時',rows.some(x=>x.minutes!==null)?(rows.reduce((a,b)=>a+(b.minutes||0),0)/60).toFixed(1):'—','不含不完整時段')+
  stat('員工人數',rows.length,'僅有權查看的人員')+'</div>':'')+
 panel('期間打卡與工時','<div class="toolbar"><div class="field"><label>起始日期（7 日）</label><input type="date" class="filter" id="reportDate" value="'+esc(start)+'"></div>'+
  '<button class="btn" data-action="refreshReport" '+(busy?'disabled':'')+'>'+(busy?'查詢中…':'查詢')+'</button></div>'+
  (loaded?table(['員工','分店','打卡事件','已配對工時','未完成打卡'],rows.map(x=>tr([esc(x.name),esc(x.branch),
   String(x.count),x.minutes===null?'—':(x.minutes/60).toFixed(2)+' 小時',x.incomplete?'有':'—']))):
   '<p class="muted" role="status">'+(busy?'正在讀取所選期間的授權資料…':'尚未取得此期間資料，請查詢。')+'</p>')+
  '<div class="notice warning">'+(app.mode==='demo'?'示範結果僅含可用的虛構快照。':'')+
  '原始打卡按台灣上班日起算；跨夜以同次上班為準，已配對工時扣除實際休息。不完整日不計入，不得視為零或用於正式薪資。</div>');
}
function settings(){
 heading();
 $('appContent').innerHTML=panel('目前連線狀態','<div class="bar-row"><span>模式</span><strong>'+esc(app.mode==='demo'?'公開測試租戶':'正式 Supabase Auth')+'</strong></div><div class="bar-row"><span>企業</span><strong>'+esc(app.data.tenant?.name||'—')+'</strong></div><div class="bar-row"><span>後端</span><strong>Supabase PostgreSQL</strong></div><div class="bar-row"><span>資料更新</span><strong>'+esc(taiStamp(app.data.server_at||new Date()))+'</strong></div><div class="bar-row"><span>前端</span><strong>GitHub Pages（靜態網頁）</strong></div><div class="notice">打卡、申請、核准與班表透過 Supabase API 即時讀寫，並非 localStorage 的假資料。</div>')+
 panel('開發與限制說明','<div class="bar-row"><span>已具備程式</span><strong>企業註冊、組織邀請、排班、打卡、GPS／QR、假勤審核、CSV、站內通知、月結試算</strong></div><div class="bar-row"><span>仍須外部配置與驗收</span><strong>LINE LIFF／實際推播、企業自有 OA、Email 密碼重設回跳</strong></div><div class="bar-row"><span>尚未完整交付</span><strong>法定工時及假勤判定、跨企業排班衝突、進階排班最佳化、訂閱及平台營運</strong></div><p><a href="https://github.com/hub-google/LINE/blob/main/workforce-management/PRD.md" target="_blank" rel="noopener noreferrer">查看完整 PRD</a>　·　<a href="https://github.com/hub-google/LINE/blob/main/workforce-management/USER_SCENARIOS.md" target="_blank" rel="noopener noreferrer">查看全角色操作情境</a></p>');
}
function noTenant(){
 heading();
 $('appContent').innerHTML='<div class="panel"><h2>'+(wfMiniMode?'WF｜LINE MINI App 員工入口':'歡迎使用 LINE Workforce')+'</h2><p class="muted">'+(app.token?'目前帳號尚未加入任何企業，你可以建立自己的測試企業。':wfMiniMode?'請先登入 WF 企業帳號；LINE 身分不會自動取得企業權限。':'請登入企業帳號，或使用公開試用版直接體驗。')+'</p><button class="btn primary" data-action="'+(app.token?'createTenant':'login')+'">'+(app.token?'建立企業':'企業登入')+'</button> '+(wfMiniMode?'':'<button class="btn" data-action="demoMode">免費試用</button>')+'</div>';
}
function render(){
 // A print sheet is valid only for the view that produced it.
 document.getElementById('wfSchedulePrintSheet')?.wfDispose?.();
 $('modePill').textContent=app.mode==='demo'?'試用版':'企業模式';
 $('modePill').className='pill '+(app.mode==='demo'?'demo-pill':'real-pill');
 $('demoBanner').hidden=app.mode!=='demo';
 $('authBtn').textContent=app.token?'登出':'企業登入';
 $('tenantPicker').hidden=app.mode==='demo'||app.tenants.length<2;
 $('tenantPicker').innerHTML=app.tenants.map(t=>'<option value="'+esc(t.id)+'" '+(t.id===app.tenantId?'selected':'')+'>'+esc(t.name)+'</option>').join('');
 const pending=app.data?.requests?.filter(x=>x.status==='pending').length||0;
 $('pendingDot').hidden=!pending;$('pendingDot').textContent=pending;
 if(!app.data){
  if(app.busy&&app.token){
   heading();
   $('appContent').innerHTML='<div class="loading">正在讀取企業資料...</div>';
  }else noTenant();
  return;
 }
 const fn={overview,schedule,punch,requests,approvals,employees,reports,settings}[app.tab]||overview;fn();
}
function openModal(title,body){
 $('overlay').hidden=false;$('overlay').innerHTML='<div class="modal" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="modal-head"><h2>'+esc(title)+'</h2><button type="button" class="icon-btn" data-action="closeModal" aria-label="關閉">×</button></div>'+body+'</div>';
 $('overlay').querySelector('input,select,textarea')?.focus();
}
function closeModal(){$('overlay').hidden=true;$('overlay').innerHTML='';}
function formFields(items){return items.map(i=>'<div class="field '+(i.wide?'wide':'')+'"><label for="'+esc(i.name)+'">'+esc(i.label)+'</label>'+i.html+'</div>').join('');}
function modalForm(name,fields,submit='儲存'){return '<form data-form="'+name+'"><div class="form-grid">'+formFields(fields)+'</div><div class="modal-actions"><button type="button" class="btn" data-action="closeModal">取消</button><button type="submit" class="btn primary">'+esc(submit)+'</button></div></form>';}
function input(name,type='text',value='',extras=''){return '<input id="'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extras+(name==='notes'?'':' required')+'>';}
function selectField(name,html){return '<select id="'+name+'" name="'+name+'" required>'+html+'</select>';}
function showShift(){
 const day=wfScheduleMonthFocus()||app.date;
 const body=modalForm('shift',[
 {name:'member_id',label:'員工',html:memberFilter(getSelected())},
 {name:'branch_id',label:'上班分店',html:branchFilter()},
 {name:'starts_at',label:'上班時間',html:input('starts_at','datetime-local',day+'T09:00')},
 {name:'ends_at',label:'下班時間',html:input('ends_at','datetime-local',day+'T18:00')},
 {name:'status',label:'狀態',html:selectField('status','<option value="published">立即發布</option><option value="draft">儲存草稿</option>')},
 {name:'notes',label:'備註',html:input('notes','text','','maxlength="120"'),wide:true}
 ],'建立班次');
 openModal('新增排班｜'+day,body);
 $('overlay').querySelector('form[data-form="shift"]').dataset.defaultStartDay=day;
}

const REQUEST_KINDS={
 leave:{title:'請假申請',action:'送出請假申請',start:'請假開始時間',end:'請假結束時間',reason:'請假原因'},
 overtime:{title:'加班申請',action:'送出加班申請',start:'加班開始時間',end:'加班結束時間',reason:'加班事由'},
 correction:{title:'補卡申請',action:'送出補卡申請',start:'出勤區間開始時間',end:'出勤區間結束時間',reason:'補卡原因'}
};
const wfBuiltinLeaveChoices=[['annual','特休'],['sick','病假'],['personal','事假'],['other','其他假']];
const wfLeaveFormScopes=new WeakMap();
function wfLeaveStartDay(local){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local||''))return '';
 try{
  const day=taiDay(tzIso(local));
  return day===local.slice(0,10)?day:'';
 }catch{return '';}
}
function wfLeavePolicyOptions(day){
 const rows=app.data?.leavePolicies;
 if(!day||!Array.isArray(rows)||(app.mode==='real'&&
   (!app.token||!app.tenantId||rows.some(p=>p.tenant_id!==app.tenantId))))return [];
 const current=new Map();
 for(const p of rows){
  if(p.effective_from>day||!p.leave_kind)continue;
  const prior=current.get(p.leave_kind);
  if(!prior||p.effective_from>prior.effective_from)current.set(p.leave_kind,p);
 }
 const active=[...current.values()].filter(p=>p.is_active===true).map(p=>[p.leave_kind,p.label]);
 // Preserve the legacy defaults only in the original fallback condition; an
 // explicitly disabled version is never reintroduced as an unconfigured default.
 return active.length?active:wfBuiltinLeaveChoices.filter(([kind])=>!current.has(kind));
}
function wfLeavePolicyOptionsHtml(options){
 return options.map(([kind,label])=>'<option value="'+esc(kind)+'">'+esc(label)+'</option>').join('');
}
function wfRefreshLeavePolicyChoices(form){
 const date=form.elements.starts_at?.value,select=form.elements.leave_kind;
 if(!select)return;
 const day=wfLeaveStartDay(date),before=select.value,scope=wfLeaveFormScopes.get(form);
 const live=scope===wfWorkspaceScope();
 const options=live?wfLeavePolicyOptions(day):[];
 const keep=options.some(([kind])=>kind===before);
 select.innerHTML=(keep?'':'<option value="">'+(options.length?'請選擇有效假別':'目前沒有可選假別')+'</option>')+wfLeavePolicyOptionsHtml(options);
 select.value=keep?before:'';
 const info=form.querySelector('#wfLeavePolicyInfo');
 if(info)info.textContent=!live?'企業或登入已變更，請重新開啟申請。':
  !day?'請先選擇有效的請假開始日期。':
  !options.length?'這個日期沒有可確認的假別，請更新資料或詢問人資。':
  '依台灣請假起日 '+day+' 列出假別；實際額度仍由送出時確認。';
}
function wfCheckLeavePolicyChoice(form,local,selected){
 if(wfLeaveFormScopes.get(form)!==wfWorkspaceScope())throw Error('企業或登入已變更，請重新開啟申請');
 if(!wfLeavePolicyOptions(wfLeaveStartDay(local)).some(([kind])=>kind===selected)){
  wfRefreshLeavePolicyChoices(form);
  throw Error('請先依這個開始日期選擇有效假別');
 }
}
function showRequest(requestKind='leave',missing=null){
 if(!REQUEST_KINDS[requestKind])throw Error('不支援的申請項目');
 const context=requestKind==='correction'?missing:null;
 const config=REQUEST_KINDS[requestKind],day=today();
 const leaveOptions=requestKind==='leave'?wfLeavePolicyOptions(day):[];
 const fields=[{name:'member_id',label:'申請員工',html:context?
  '<input id="member_id" name="member_id" type="hidden" value="'+esc(context.member)+'"><span>本人</span>':
  memberFilter(getSelected())}];
 if(requestKind==='leave')fields.push({name:'leave_kind',label:'請假假別',html:selectField('leave_kind',wfLeavePolicyOptionsHtml(leaveOptions)||'<option value="">目前沒有可選假別</option>')});
 if(requestKind==='overtime')fields.push({name:'overtime_timing',label:'加班申請時點',html:selectField('overtime_timing',
  '<option value="advance">事前申請（尚未開始的時段）</option><option value="retroactive">事後補提（已經結束的時段）</option>')});
 if(requestKind==='correction')fields.push({name:'correction_type',label:'補卡類型',html:selectField('correction_type',
  ['漏上班卡','漏下班卡','上下班皆漏卡','出勤時間更正'].map(label=>'<option value="'+label+'" '+
   (context?.type===label?'selected':'')+'>'+label+'</option>').join(''))});
 fields.push(
  {name:'starts_at',label:config.start,html:input('starts_at','datetime-local',context?'':day+'T'+(requestKind==='overtime'?'18:00':'09:00'))},
  {name:'ends_at',label:config.end,html:input('ends_at','datetime-local',context?'':day+'T'+(requestKind==='overtime'?'20:00':'18:00'))},
  {name:'reason',label:config.reason,wide:true,html:'<textarea id="reason" name="reason" required maxlength="500" rows="3" placeholder="'+esc(requestKind==='overtime'?'請說明加班工作內容':requestKind==='correction'?'請說明漏卡或更正原因':'請填寫請假原因')+'"></textarea>'}
 );
 const tip=requestKind==='overtime'?'<p class="request-hint">事前申請須未開始；事後補提須已完成，已月結期間需走歷史更正。核准加班申請不等於完成出勤打卡、核認加班或薪資結算。</p><p id="requestDuration" class="request-duration" aria-live="polite"></p>':
  requestKind==='correction'?'<p class="request-hint">填寫要補正的班次時間與原因。核准後仍保留原始打卡紀錄。</p>':
  '<p class="request-hint">請依實際請假時段填寫，額度以公司規則和審核結果為準。</p>'+
  '<p id="wfLeavePolicyInfo" class="muted" aria-live="polite"></p>';
 const body='<form data-form="request" data-request-kind="'+esc(requestKind)+'"><input type="hidden" name="kind" value="'+esc(requestKind)+'">'+
  (context?'<p class="request-hint">異常日期（台灣）：<time datetime="'+esc(context.day)+'">'+esc(context.day)+
   '</time>。這不是實際打卡時間；請自行填寫真實出勤區間與原因。</p>':'')+
  '<div class="form-grid">'+formFields(fields)+'</div>'+tip+
  '<div class="modal-actions"><button type="button" class="btn" data-action="closeModal">取消</button><button type="submit" class="btn primary">'+esc(config.action)+'</button></div></form>';
 openModal(config.title,body);updateRequestDuration();
 if(requestKind==='leave'){
  const form=$('overlay')?.querySelector('form[data-request-kind="leave"]');
  if(form?.elements){wfLeaveFormScopes.set(form,wfWorkspaceScope());wfRefreshLeavePolicyChoices(form);}
 }
}
// Use the same +08:00 instants as the existing overtime payload, never device DST.
function wfOvertimeWindow(startLocal,endLocal){
 const invalid={startIso:'',endIso:'',minutes:NaN};
 try{
  const startIso=tzIso(startLocal),endIso=tzIso(endLocal);
  const start=Date.parse(startIso),end=Date.parse(endIso);
  // A Date can silently roll over a nonexistent calendar day. Round trip the
  // existing Taipei wall-clock minute, rather than accepting a different date.
  const taiwanMinute=stamp=>new Date(stamp+8*3600000).toISOString().slice(0,16);
  if(!Number.isFinite(start)||!Number.isFinite(end)||taiwanMinute(start)!==startLocal||taiwanMinute(end)!==endLocal)return invalid;
  return {startIso,endIso,minutes:(end-start)/60000};
 }catch{return invalid;}
}
function updateRequestDuration(){
 const form=$('overlay')?.querySelector('form[data-request-kind="overtime"]');if(!form?.elements)return;
 const box=form.querySelector('#requestDuration');if(!box)return;
 const a=form.elements.starts_at?.value,b=form.elements.ends_at?.value;
 if(!a||!b){box.textContent='請選擇加班開始及結束時間';box.classList.remove('invalid');return;}
 const m=wfOvertimeWindow(a,b).minutes;
 if(!Number.isFinite(m)||m<=0||m>1440){box.textContent='結束時間須晚於開始時間，單次申請不得超過 24 小時';box.classList.add('invalid');return;}
 box.classList.remove('invalid');
 const h=m/60;box.textContent='預計加班：'+(Number.isInteger(h)?h:h.toFixed(2).replace(/0+$/,'').replace(/\.$/,''))+' 小時（未扣除休息）';
}
$('overlay').addEventListener('input',e=>{
 if(e.target?.matches('form[data-request-kind="overtime"] [name="starts_at"],form[data-request-kind="overtime"] [name="ends_at"]'))updateRequestDuration();
 if(e.target?.matches('form[data-request-kind="leave"] [name="starts_at"]')&&e.target.form)
  wfRefreshLeavePolicyChoices(e.target.form);
});
$('overlay').addEventListener('change',e=>{
 if(e.target?.matches('form[data-request-kind="overtime"] [name="starts_at"],form[data-request-kind="overtime"] [name="ends_at"]'))updateRequestDuration();
 if(e.target?.matches('form[data-request-kind="leave"] [name="starts_at"]')&&e.target.form)
  wfRefreshLeavePolicyChoices(e.target.form);
});
function showEmployee(){openModal('新增員工',modalForm('employee',[
{name:'name',label:'員工姓名',html:input('name','text','','maxlength="40"')},
{name:'code',label:'員工編號',html:input('code','text','','maxlength="20"')},
{name:'branch_id',label:'分店',html:branchFilter()},
{name:'role',label:'角色',html:selectField('role','<option value="employee">員工</option><option value="manager">店長／主管</option>')},
{name:'employment_type',label:'聘僱類型',html:selectField('employment_type','<option value="full_time">正職</option><option value="part_time">兼職</option>'),wide:true}
 ],'新增員工'));}
function showBranch(){openModal('新增分店',modalForm('branch',[{name:'name',label:'分店名稱',html:input('name','text','','maxlength="60"'),wide:true}],'建立分店'));}
function showAuth(){
 const body='<div class="tabs-secondary"><button type="button" class="active" id="loginTab">登入</button><button type="button" id="registerTab">註冊</button></div>'+
 '<form data-form="auth"><div class="form-grid"><div class="field wide"><label for="wfAuthEmail">電子郵件</label><input id="wfAuthEmail" type="email" name="email" required autocomplete="username"></div><div class="field wide"><label for="wfAuthPassword">密碼</label><input id="wfAuthPassword" type="password" name="password" minlength="8" required autocomplete="current-password"></div></div><div class="field wide"><label><input type="checkbox" name="remember" value="yes"> 這台個人裝置記住登入 7 天（共用裝置勿選）</label></div><div class="modal-actions"><button class="btn primary" type="submit" id="authSubmit">登入</button></div></form>'+
 '<div class="auth-note">正式企業採 Supabase Auth 與資料表 RLS 權限驗證，僅建立帳號不會自動加入他人企業。新帳號可能需要先完成電子郵件驗證。</div>';
 openModal('企業帳號登入',body);
 $('loginTab').onclick=()=>authTab(false);$('registerTab').onclick=()=>authTab(true);
 authTab(false); // Opening login always resets a previously selected registration mode.
}
let register=false;
function authTab(v){
 register=v;
 $('registerTab').classList.toggle('active',v);$('registerTab').setAttribute('aria-pressed',String(v));
 $('loginTab').classList.toggle('active',!v);$('loginTab').setAttribute('aria-pressed',String(!v));
 $('wfAuthPassword').autocomplete=v?'new-password':'current-password';
 $('authSubmit').textContent=v?'建立帳號':'登入';
}
function showTenant(){openModal('建立企業',modalForm('tenant',[{name:'name',label:'企業名稱',html:input('name','text','','maxlength="120"'),wide:true}],'建立企業')); }
function csvSave(){
 const report=wfCurrentWeeklyReport();
 if(!report)throw Error('請先查詢目前企業及日期的七日工時');
 const rows=[['員工編號','姓名','分店','打卡筆數','配對工時(小時)','未完成打卡'],...report.rows.map(x=>
  [x.code,x.name,x.branch,x.count,x.minutes===null?'':(x.minutes/60).toFixed(2),x.incomplete?'有':''])];
 const csv='\uFEFF'+rows.map(row=>row.map(reportCell).join(',')).join('\r\n');
 const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='LINE-Workforce-'+app.date+'.csv';document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);banner('CSV 已產生');
}
let wfPendingPunch=null;
const WF_PUNCH_RECOVERY_PREFIX='wm_punch_recovery_v1:';
const WF_PUNCH_RETRY_MS=2*60*1000;
const wfPunchRecoveryMemory=new Map();
const wfPunchKinds=new Set(['IN','OUT','BREAK_START','BREAK_END']);
const wfPunchUuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
function wfClearPunchRecovery(){
 wfPunchRecoveryMemory.clear();
 try{
  for(let i=sessionStorage.length-1;i>=0;i--){
   const key=sessionStorage.key(i);
   if(key?.startsWith(WF_PUNCH_RECOVERY_PREFIX))sessionStorage.removeItem(key);
  }
 }catch{}
}
function wfPunchRecoveryKey(own){return WF_PUNCH_RECOVERY_PREFIX+app.user?.id+':'+own.tenant;}
function wfSaveWebPunch(storageKey,pending){
 if(pending)wfPunchRecoveryMemory.set(storageKey,pending);
 else wfPunchRecoveryMemory.delete(storageKey);
 try{
  if(pending)sessionStorage.setItem(storageKey,JSON.stringify(pending));
  else sessionStorage.removeItem(storageKey);
 }catch{}
}
function wfPendingWebPunch(storageKey){
 let p=wfPunchRecoveryMemory.get(storageKey);
 if(!p){try{p=JSON.parse(sessionStorage.getItem(storageKey)||'null');}catch{}}
 if(p&&(!wfPunchKinds.has(p.kind)||!wfPunchUuid(p.member)||!/^wm-[a-f0-9-]{36}$/i.test(p.key)||
    !Number.isFinite(p.created))){
  wfSaveWebPunch(storageKey,null);return null;
 }
 return p||null;
}
function wfPunchRecoveryHtml(own){
 if(!own)return '';
 const pending=wfPendingWebPunch(wfPunchRecoveryKey(own));
 if(!pending)return '';
 return '<p class="notice warning">上次打卡尚未確認；請先核對伺服器紀錄，不要當作成功。</p>'+
  '<button type="button" class="btn" data-action="checkPunch" '+(navigator.onLine===false?'disabled':'')+'>核對上次打卡</button>'+
  (Date.now()-pending.created>WF_PUNCH_RETRY_MS?
   ' <button type="button" class="btn" data-action="closePunchRetry" '+(navigator.onLine===false?'disabled':'')+'>結束舊打卡核對（不補打）</button>':'');
}
function wfRenderPunchRecovery(){
 const node=$('wfPunchRecovery');if(node)node.innerHTML=wfPunchRecoveryHtml(wfOwnPunchContext());
}
function wfWebPunchReceipt(row,context,pending){
 return !!row&&wfPunchUuid(row.id)&&row.tenant_id===context.tenant&&row.member_id===context.member&&
  row.actor_id===context.actor&&row.kind===pending.kind&&row.idempotency_key===pending.key&&row.source==='web'&&
  typeof row.punched_at==='string'&&Number.isFinite(Date.parse(row.punched_at));
}
async function wfPunchBounded(work){
 let timer;
 try{return await Promise.race([work(),new Promise((_,reject)=>{
  timer=setTimeout(()=>reject(Error('打卡連線逾時')),12000);
 })]);}finally{clearTimeout(timer);}
}
async function wfOwnPunchReceipt(context,pending){
 const p=new URLSearchParams({select:'id,tenant_id,member_id,actor_id,kind,punched_at,source,idempotency_key',
  tenant_id:'eq.'+context.tenant,member_id:'eq.'+context.member,actor_id:'eq.'+context.actor,
  idempotency_key:'eq.'+pending.key,limit:'2'});
 const rows=await wfPunchBounded(()=>query('wm_punches',p.toString()));
 if(!Array.isArray(rows)||rows.length>1||(rows.length&&!wfWebPunchReceipt(rows[0],context,pending)))
  throw Error('無法核對上次打卡的伺服器紀錄');
 return rows[0]||null;
}
async function wfPunchCoordinates(member,assertScope,signed){
 const payload={};
 const gpsRequired=!!branch(person(member)?.branch_id)?.gps_required;
 if(gpsRequired&&!navigator.geolocation)throw Error('裝置無法取得定位，請改用補卡申請');
 if(navigator.geolocation&&(signed||gpsRequired)){
  try{
   const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:8000,maximumAge:0}));
   payload.latitude=pos.coords.latitude;payload.longitude=pos.coords.longitude;payload.accuracy=pos.coords.accuracy;
  }catch(error){
   assertScope();
   if(gpsRequired)throw Error('無法取得定位，請允許位置存取，或改用補卡申請');
  }
 }
 assertScope();
 if(gpsRequired&&(!Number.isFinite(payload.accuracy)||payload.accuracy>100))
  throw Error('定位誤差過大（必須在 100 公尺內），請移到訊號較佳處重試');
 return payload;
}
async function clockPunch(kindValue,{verifyOnly=false,closeExpired=false}={}){
 const scope=wfWorkspaceScope(),signed=app.mode==='real';
 if(wfPendingPunch?.scope===scope)throw Error('上一次打卡仍在處理，請稍候');
 if(app.busy&&!verifyOnly)throw Error('上一個操作仍在處理中，請勿重複送出');
 if(!verifyOnly&&!wfPunchKinds.has(kindValue))throw Error('未選擇有效的打卡類型');
 let context=null;
 if(signed){
  const own=wfOwnPunchContext();
  if(!own||app.tab!=='punch'||!wfPunchUuid(app.user?.id)||!wfPunchUuid(own.tenant)||!wfPunchUuid(own.member))
   throw Error('無法確認目前企業的本人在職身分');
  if(navigator.onLine===false)throw Error('目前離線，未送出打卡。請連線後查詢。');
  context={...own,actor:app.user.id};
 }else if(verifyOnly)return;
 const pendingWork={scope,identity:context?wfPunchRecoveryKey(context):null};
 if(pendingWork.identity&&wfPendingPunch?.identity===pendingWork.identity)throw Error('上一次打卡仍在處理，請稍候');
 const assertScope=()=>{
  const own=signed?wfOwnPunchContext():null;
  if(scope!==wfWorkspaceScope()||(signed&&(app.tab!=='punch'||own?.member!==context.member||own?.branch!==context.branch||
      app.user?.id!==context.actor)))
   throw Error('企業、身分或打卡頁已變更，請重新確認');
 };
 wfPendingPunch=pendingWork;
 try{
  if(!signed){
   const member=$('punchMember')?.value||getSelected();
   if(!member)return banner('請先選擇員工',true);
   const coords=await wfPunchCoordinates(member,assertScope,false);
   await action('clock',{member_id:member,kind:kindValue,key:'wm-'+crypto.randomUUID(),...coords});
   return;
  }
  const storageKey=pendingWork.identity;
  const previous=wfPendingWebPunch(storageKey);
  const complete=async(row)=>{
   assertScope();
   wfSaveWebPunch(storageKey,null);
   wfLatestPunchState=null;wfRenderPunchRecovery();
   await reload(true);
   if(scope===wfWorkspaceScope()&&app.tab==='punch')
    banner('已確認'+kind(row.kind)+'打卡：'+taiStamp(row.punched_at));
  };
  if(previous){
   if(previous.member!==context.member)throw Error('上次打卡身分與目前不同，請先核對出勤紀錄');
   let receipt;
   try{receipt=await wfOwnPunchReceipt(context,previous);}
   catch{assertScope();throw Error('仍無法確認上次打卡，沒有重送。請連線後再核對。');}
   assertScope();
   if(receipt){await complete(receipt);return;}
   if(Date.now()-previous.created>WF_PUNCH_RETRY_MS){
    wfRenderPunchRecovery();
    if(!closeExpired)
     throw Error('暫時查不到上次打卡且已超過重送期限，沒有重送。若要開始新打卡，先明確結束舊打卡核對。');
    if(!confirm('目前查不到上次打卡，但不保證舊請求沒有延後入庫。結束核對不會補打；較早時段請查出勤明細或用補卡申請。確定結束舊打卡核對？'))return;
    assertScope();
    wfSaveWebPunch(storageKey,null);wfRenderPunchRecovery();
    banner('已結束舊打卡核對，沒有新增打卡。');
    return;
   }
   if(verifyOnly||kindValue!==previous.kind)
    throw Error('還沒有查到上次打卡。若要重試，請按原本的「'+kind(previous.kind)+'打卡」，不會送出新的打卡類型。');
  }else if(verifyOnly)return;
  const coords=await wfPunchCoordinates(context.member,assertScope,true);
  assertScope();
  if(navigator.onLine===false)throw Error('目前離線，未送出打卡。請連線後核對。');
  if(previous&&Date.now()-previous.created>WF_PUNCH_RETRY_MS)
   throw Error('上次打卡已超過重送期限，沒有補打；請先核對或使用補卡。');
  const attempt=previous||{member:context.member,kind:kindValue,key:'wm-'+crypto.randomUUID(),created:Date.now()};
  wfSaveWebPunch(storageKey,attempt);wfRenderPunchRecovery();
  let row;
  try{
   row=await wfPunchBounded(()=>call('/rest/v1/rpc/wm_clock','POST',
    {p_member:attempt.member,p_kind:attempt.kind,p_key:attempt.key,p_lat:coords.latitude??null,
     p_lng:coords.longitude??null,p_accuracy:coords.accuracy??null},app.token));
  }catch(error){
   assertScope();
   // A definitive first rejection has no unresolved earlier request. Any
   // transport/unknown response, including an uncertain retry, keeps the key.
   if(!previous&&[400,401,403,409,422].includes(error.httpStatus)){
    wfSaveWebPunch(storageKey,null);wfRenderPunchRecovery();
    throw Error('伺服器未接受打卡：'+error.message);
   }
   throw Error('未取得打卡確認，不代表成功。請先核對上次打卡。');
  }
  assertScope();
  if(!wfWebPunchReceipt(row,context,attempt))throw Error('打卡回傳無法核對，不代表成功。請先核對上次打卡。');
  await complete(row);
 }finally{
  if(wfPendingPunch===pendingWork)wfPendingPunch=null;
 }
}
function wfPendingRequestReview(id){
 const request=app.data?.requests?.find(row=>row.id===id);
 if(!manager()||request?.status!=='pending')throw Error('沒有審核權限或申請已處理');
 return request;
}
async function wfReviewRequest(id,approved,reason='',form=null){
 const request=wfPendingRequestReview(id);
 if(app.busy)throw Error('上一個操作仍在處理中，請勿重複送出');
 const note=String(reason).trim();
 if(!approved&&(!note||note.length>500))throw Error('請輸入駁回原因（最多 500 字）');
 const scope=wfWorkspaceScope(),decision=approved?'approved':'rejected';
 const staged=app.mode==='real'&&request.kind==='leave';
 let result,error,refresh=false;
 app.busy=true;
 try{
  if(app.mode==='demo')result=await demo('decide',{id,status:decision,note});
  else if(!app.token)throw Error('請先登入企業');
  else if(staged)result=await call('/rest/v1/rpc/wm_review_request_step','POST',
   {p_request:id,p_approved:approved,p_note:note},app.token);
  else result=await call('/rest/v1/rpc/wm_decide_request','POST',
   {p_request:id,p_decision:decision,p_note:note},app.token);
  refresh=true;
 }catch(failure){
  error=failure;
  // Another session might have already decided. Reload the queue, never retry a decision.
  refresh=[400,403,409].includes(failure?.httpStatus);
 }finally{
  app.busy=false;
  if(refresh||app.reloadQueued||scope!==wfWorkspaceScope()){
   app.reloadQueued=false;
   await reload(true);
  }
 }
 if(scope!==wfWorkspaceScope())return;
 if(error){
  const requests=app.data?.requests;
  if(form?.isConnected&&refresh&&Array.isArray(requests)&&!requests.some(row=>row.id===id&&row.status==='pending'))closeModal();
  throw error;
 }
 if(form?.isConnected)closeModal();
 if(staged&&result?.status==='pending')banner('已完成本層簽核，待下一位主管核准');
 else banner(approved?'這筆申請已核准':'這筆申請已駁回');
}
async function approve(id,approved){
 const request=wfPendingRequestReview(id);
 if(!approved){
  openModal('駁回申請',modalForm('request_rejection',[
   {name:'request_id',label:'申請',wide:true,html:'<input type="hidden" name="request_id" value="'+esc(id)+'"><p>'+personLabel(request.member_id)+' · '+esc(kind(request.kind))+'</p>'},
   {name:'note',label:'駁回原因',wide:true,html:'<textarea id="note" name="note" required maxlength="500" rows="3"></textarea>'}
  ],'確認駁回'));
  return;
 }
 const staged=app.mode==='real'&&request.kind==='leave';
 if(confirm(staged?'確認執行這一層請假簽核？':'確定要核准這筆申請？'))
  await wfReviewRequest(id,true,staged?'主管簽核同意':'');
}
document.querySelector('#nav').addEventListener('click',e=>{const btn=e.target.closest('[data-tab]');if(btn)setTab(btn.dataset.tab);});
for(const event of ['offline','online'])window.addEventListener(event,()=>{
 if(app.tab==='punch'&&app.data){wfLatestPunchState=null;render();}
});
$('menuToggle').onclick=()=>document.querySelector('.sidebar').classList.toggle('open');
$('refreshBtn').onclick=()=>reload();
$('authBtn').onclick=()=>app.token?logout():showAuth();
$('switchReal').onclick=()=>{app.mode='real';app.tenantId='';app.data=null;app.tab='overview';wfWebRoute('login');render();showAuth();};
$('tenantPicker').onchange=async e=>{
 const tenant=e.target.value;
 if(tenant===app.tenantId)return;
 wfWorkspaceGeneration++;
 app.attendanceDetail=null;app.attendanceDetailDraft=null;app.monthPreview=null;app.data=null;app.focusMember='';
 clearWorkforceQr();
 app.tenantId=tenant;closeModal();
 $('appContent').innerHTML='<div class="loading">切換企業，正在讀取資料...</div>';
 $('pageActions').innerHTML='';
 await reload(true);
};
$('appContent').addEventListener('change',e=>{
 if(e.target.id==='weekPicker'){app.date=e.target.value;app.autoSuggestions=null;wfAutoWork=null;render();}
 if(e.target.id==='reportDate'){
  wfWeeklyRequest=null;wfWeeklyReport=null;
  if(wfValidWeeklyDate(e.target.value))app.date=e.target.value;
  else banner('請選擇有效的起始日期',true);
  render();
 }
 if(e.target.id==='wfHistoryFrom'||e.target.id==='wfHistoryTo'){
  wfChangeHistoryCriteria({[e.target.id==='wfHistoryFrom'?'from':'to']:e.target.value});render();
 }
 if(e.target.id==='punchMember'){app.focusMember=e.target.value;render();}
 if(e.target.id==='balanceMember'){app.focusMember=e.target.value;if(app.mode==='demo')render();}
});
document.addEventListener('click',async e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-action]');if(!b)return;
 const a=b.dataset.action,id=b.dataset.id;
 try{
 if(a==='gotoSchedule')setTab('schedule');else if(a==='gotoApprovals')setTab('approvals');
  else if(a==='filterRequests'){
   if(!wfHistoryKinds.some(x=>x[0]===b.dataset.kind))return;
   if(app.mode==='demo'){app.requestFilter=b.dataset.kind;render();}
   else{wfChangeHistoryCriteria({type:b.dataset.kind});await wfLoadRequestHistory();}
  }
 else if(a==='newShift')showShift();else if(a==='newLeaveRequest')showRequest('leave');else if(a==='newOvertimeRequest')showRequest('overtime');else if(a==='newCorrectionRequest')showRequest('correction');else if(a==='newEmployee')showEmployee();else if(a==='newBranch')showBranch();
 else if(a==='prevWeek'||a==='nextWeek'){app.date=wfStepScheduleDate(app.date,app.scheduleView,a==='prevWeek'?-1:1);app.autoSuggestions=null;wfAutoWork=null;render();}
 else if(a==='todayWeek'){app.date=today();app.autoSuggestions=null;wfAutoWork=null;render();}
 else if(a==='refreshReport')await wfQueryWeeklyReport();else if(a==='exportCsv')csvSave();
 else if(a==='clock')await clockPunch(b.dataset.kind);
 else if(a==='readPeriodCalendar')await wfLoadPeriodCalendar(true);
 else if(a==='checkPunch')await clockPunch(null,{verifyOnly:true});
 else if(a==='closePunchRetry')await clockPunch(null,{verifyOnly:true,closeExpired:true});
 else if(a==='approve')await approve(id,true);else if(a==='reject')await approve(id,false);
 else if(a==='cancelShift'||a==='publishShift')await wfChangeVisibleShiftStatus(id,a==='cancelShift'?'cancelled':'published');
 else if(a==='createTenant')showTenant();else if(a==='login')showAuth();
 else if(a==='demoMode'){wfWebRoute('trial');wfAuthGeneration++;wfClearPunchRecovery();wfClearAuth();app.mode='demo';app.token=null;app.user=null;app.data=null;app.tenantId=DEMO_ID;app.tenants=[];await reload(true);}
 else if(a==='retryLoad')await reload();
 }catch(e){banner(e.message||'操作失敗，請重試',true);}
});
$('overlay').addEventListener('click',e=>{const btn=e.target.closest('[data-action="closeModal"]');if(btn)closeModal();if(e.target===$('overlay'))closeModal();});
$('overlay').addEventListener('submit',async e=>{
 const form=e.target;if(!form.matches('[data-form]'))return;e.preventDefault();
 const f=Object.fromEntries(new FormData(form).entries());const submit=form.querySelector('button[type=submit]');submit.disabled=true;
 try{
  if(form.dataset.form==='auth'){
   const ep=register?'/auth/v1/signup':'/auth/v1/token?grant_type=password';
   const result=await call(ep,'POST',{email:f.email,password:f.password});
   if(register && !result.access_token){banner('註冊已送出，請先到信箱完成驗證');closeModal();return;}
   const token=result.access_token||result.session?.access_token,user=result.user||result.session?.user;
   if(!token||!user)throw Error('登入未取得有效工作階段，請確認信箱驗證');
   wfAuthGeneration++;app.token=token;app.user=user;app.mode='real';app.tenantId='';wfWebRoute('workspace');
   wfSaveAuth({token,user,refresh_token:result.refresh_token||result.session?.refresh_token||null,expires_at:result.expires_at||result.session?.expires_at||0},f.remember==='yes');
   closeModal();
   const invited=new URLSearchParams(location.hash.slice(1)).get('invite');
   if(invited){
    const accepted=await call('/rest/v1/rpc/wm_accept_invite','POST',{p_token:invited},app.token);
    history.replaceState(null,'',location.pathname+location.search);
    app.tenantId=accepted.tenant_id;
   }
   const orgInvitation=sessionStorage.getItem('wm_org_pending_invite');
   if(orgInvitation){
    const link=await call('/rest/v1/rpc/wm_org_accept_invite','POST',{p_token:orgInvitation},app.token);
    sessionStorage.removeItem('wm_org_pending_invite');app.tenantId=link.tenant_id;
   }
   await reload(true);banner('企業帳號登入成功');
  }else if(form.dataset.form==='tenant'){
   const newTenantId=crypto.randomUUID();
   await call('/rest/v1/wm_tenants','POST',{id:newTenantId,name:f.name,created_by:app.user.id},app.token);
   app.tenantId=newTenantId;closeModal();await reload(true);
   if(!app.tenants.some(t=>t.id===newTenantId))throw Error('企業已送出，但無法讀取建立結果，請重新登入確認');
   banner('企業建立完成');
  }else if(form.dataset.form==='request_rejection'){
   await wfReviewRequest(f.request_id,false,f.note,form);
  }else{
   if(form.dataset.form==='request'&&form.dataset.requestKind==='leave')wfCheckLeavePolicyChoice(form,f.starts_at,f.leave_kind);
   const overtime=form.dataset.form==='request'&&form.dataset.requestKind==='overtime'?wfOvertimeWindow(f.starts_at,f.ends_at):null;
   if(overtime){
    f.starts_at=overtime.startIso;f.ends_at=overtime.endIso;
   }else{
    if(f.starts_at)f.starts_at=tzIso(f.starts_at);
    if(f.ends_at)f.ends_at=tzIso(f.ends_at);
   }
   if(form.dataset.form==='request'){
     const kindValue=form.dataset.requestKind;
     if(!REQUEST_KINDS[kindValue]||f.kind!==kindValue)throw Error('申請類型不正確，請重新開啟表單');
     const minutes=overtime?overtime.minutes:(Date.parse(f.ends_at)-Date.parse(f.starts_at))/60000;
     if(!Number.isFinite(minutes)||minutes<=0)throw Error('結束時間必須晚於開始時間');
     if(kindValue==='overtime'&&minutes>1440)throw Error('單次加班申請不得超過 24 小時');
     f.reason=String(f.reason||'').trim();
     if(!f.reason)throw Error('請填寫'+REQUEST_KINDS[kindValue].reason);
     if(kindValue==='correction'){
      if(!['漏上班卡','漏下班卡','上下班皆漏卡','出勤時間更正'].includes(f.correction_type))throw Error('請選擇補卡類型');
      f.reason='【'+f.correction_type+'】'+f.reason;
     }
     if(kindValue!=='leave')f.leave_kind=null;
     delete f.correction_type;
    }
   await action(form.dataset.form,f);
  }
 }catch(err){banner(err.message,true);submit.disabled=false;}
});
function logout(){wfAuthGeneration++;app.attendanceDetailDraft=null;const previous=app.token;app.token=null;app.user=null;app.data=null;app.tenants=[];app.mode=wfMiniMode?'real':'demo';app.tenantId=wfMiniMode?'':DEMO_ID;wfClearPunchRecovery();wfClearAuth();if(previous)void fetch(API+'/auth/v1/logout',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+previous}}).catch(()=>{});if(wfWebExplicit){location.assign(new URL('./',location.href).href);return;}reload(true);banner('已登出企業模式');}
try{const saved=wfWebTrial?null:wfReadAuth();if(saved?.token&&saved?.user){app.token=saved.token;app.user=saved.user;app.mode='real';app.tenantId='';}}catch{}
if(wfMiniMode&&!app.token){app.mode='real';app.tenantId='';}
if(wfWebExplicit&&!wfWebTrial&&!app.token){app.mode='real';app.tenantId='';}
reload(true);



/* Workforce PRD extension: uses existing modules, original tables, and real Supabase RPCs.
   The publicly accessible controls below only operate the isolated fictional demo tenant. */
TABS.inbox=['通知收件匣','班表變更及假勤審核通知統一由資料庫事件產生。'];
TABS.periods=['月度工時與月結','查看實際打卡片段、月結快照與後續調整單。'];
document.querySelector('#nav').insertAdjacentHTML('beforeend',
 '<button type="button" data-tab="inbox"><span>✉</span> 通知收件匣</button>'+
 '<button type="button" data-tab="periods"><span>▤</span> 月度工時與月結</button>');
const originalRender=render;
render=function(){
 if(app.data&&app.tab==='inbox'){showInbox();return;}
 if(app.data&&app.tab==='periods'){showPeriods();return;}
 originalRender();
};
const originalSchedule=schedule;
schedule=function(){
 originalSchedule();
 const d=app.data||{};
 const availability=(d.availability||[]).slice(0,50).map(a=>tr([
  personLabel(a.member_id),taiStamp(a.starts_at),taiStamp(a.ends_at),
  a.available?'可上班':'不可上班',esc(a.note||'—'),
  status(app.mode==='demo'?'approved':(a.status||'pending')),
  app.mode==='real'&&a.status==='pending'&&person(a.member_id)?.user_id===app.user?.id?'在待審時段處理':'—'
 ]));
 const templates=(d.templates||[]).map(t=>tr([
  esc(t.name),esc(String(t.starts_local).slice(0,5))+'—'+esc(String(t.ends_local).slice(0,5)),
  esc(t.break_minutes||0)+' 分鐘']));
 const requirements=(d.requirements||[]).map(x=>tr([
  esc(branch(x.branch_id)?.name||'—'),
  esc(['日','一','二','三','四','五','六'][x.weekday]),
  esc(String(x.starts_local).slice(0,5))+'—'+esc(String(x.ends_local).slice(0,5)),
  String(x.needed)+' 人']));
 $('appContent').insertAdjacentHTML('beforeend',
  panel('可上班／不可上班時段',table(['員工','開始','結束','偏好','備註','審核','操作'],availability),
   '<button class="btn small" data-action="newAvailability">＋ 提供可上班時段</button>')+
  panel('班型範本',table(['名稱','時間','休息'],templates),
   manager()?'<div class="flex"><button class="btn small" data-action="newTemplate">＋ 新增班型</button><button class="btn small" data-action="copyWeek">複製本週至下週（草稿）</button></div>':'')+
  panel('門市最低人力需求',table(['門市','星期','班段','最低需求'],requirements),
   manager()?'<button class="btn small" data-action="newRequirement">＋ 設定人力需求</button>':''));
};
const originalEmployees=employees;
employees=function(){
 originalEmployees();
 const d=app.data||{},departments=(d.departments||[]),owner=app.mode==='real'&&role()==='owner';
 let rows=(d.members||[]).map(m=>tr([
  personLabel(m.id),esc(m.employee_code),esc(departments.find(x=>x.id===m.department_id)?.name||'—'),
  m.user_id?'<span class="chip active">已連結</span>':'<span class="chip pending">未連結</span>',
  (manager()?'<button class="btn small" data-action="employeeEdit" data-id="'+esc(m.id)+'">設定</button>':'')+
  (owner&&!m.user_id?'<button class="btn small" data-action="inviteMember" data-id="'+esc(m.id)+'">產生邀請</button>':'')
 ]));
 let deptRows=departments.map(x=>tr([esc(x.name),esc(branch(x.branch_id)?.name||'—')]));
 $('appContent').insertAdjacentHTML('beforeend',
 panel('部門設定',table(['部門','分店'],deptRows),manager()?'<button class="btn small" data-action="newDepartment">＋ 新增部門</button>':'')+
 panel('員工隸屬與正式帳號邀請',table(['員工','編號','部門','登入綁定','操作'],rows))+
 '<div class="notice">正式企業擁有者可產生七日有效的一次性邀請連結；使用者必須登入自己的帳號才可加入，僅分享連結不授予管理權限。</div>');
};
const originalRequests=requests;
requests=function(){
 originalRequests();
 const pending=(app.data?.requests||[]).filter(x=>x.status==='pending'
  &&(app.mode==='demo'||person(x.member_id)?.user_id===app.user?.id));
 if(pending.length)$('appContent').insertAdjacentHTML('beforeend',
 panel('撤回待審申請',table(['員工','類型','時間','操作'],
 pending.map(x=>tr([personLabel(x.member_id),esc(kind(x.kind)),taiStamp(x.starts_at),
 '<button class="btn small danger" data-action="withdrawReq" data-id="'+esc(x.id)+'">撤回</button>'])))));
};
const originalSettings=settings;
settings=function(){
 originalSettings();
 const d=app.data||{};
 const rows=(d.branches||[]).map(b=>tr([
  esc(b.name),b.gps_required?'必須定位':'非必要',
  b.latitude===null?'—':esc(b.latitude)+' / '+esc(b.longitude),
  esc(b.radius_m)+' 公尺',manager()?'<button class="btn small" data-action="gpsEdit" data-id="'+esc(b.id)+'">設定</button>':''
 ]));
 $('appContent').insertAdjacentHTML('beforeend',
 panel('GPS 定位打卡據點',table(['門市','政策','座標','容許半徑','操作'],rows))+
 '<div class="notice warning">正式 LINE LIFF／Messaging API 仍需自己的 Channel 設定及伺服器憑證；目前沒有用未授權帳號假冒 LINE 發送訊息。</div>');
};
const wfInboxPageSize=30;
let wfUnreadInbox=null,wfInboxMark=null;
function wfInboxScope(){
 return [wfWorkspaceScope(),app.tab,role()].join('|');
}
function wfUnreadPage(){
 return wfUnreadInbox?.key===wfInboxScope()&&wfUnreadInbox.data===app.data?wfUnreadInbox:null;
}
function wfInboxRows(){
 const all=app.data?.notifications||[];
 if(app.mode==='demo')return all.filter(n=>n.recipient_member_id===getSelected());
 const unread=wfUnreadPage();
 return unread?(unread.rows||[]):all.filter(n=>n.tenant_id===app.tenantId&&person(n.recipient_member_id)?.user_id===app.user?.id);
}
function wfInboxUnreadParams(tenant,member){
 return new URLSearchParams({tenant_id:'eq.'+tenant,recipient_member_id:'eq.'+member,read_at:'is.null'});
}
async function wfLoadUnreadInbox(direction='first'){
 if(app.mode!=='real'||app.tab!=='inbox'||!app.token||!app.user?.id||!app.tenantId)throw Error('請先確認企業登入');
 const old=wfUnreadPage();
 if(direction==='next'&&!(old?.rows&&old.more)||direction==='prior'&&!(old?.rows&&old.cursors.length))return;
 const cursors=direction==='next'?[...old.cursors,old.rows.at(-1)]:direction==='prior'?old.cursors.slice(0,-1):[];
 const state={key:wfInboxScope(),data:app.data,cursors,rows:null,error:null};
 wfUnreadInbox=state;
 const tenant=app.tenantId,user=app.user.id,acting=role(),cursor=cursors.at(-1);
 const current=()=>wfUnreadPage()===state;
 const check=()=>{if(!current())throw Error('收件匣或登入身分已變更');};
 render();
 try{
  const verify=()=>wfVerifyScopedScheduleRole(tenant,user,acting,check,'未讀通知');
  const own=await verify();
  const q=wfInboxUnreadParams(tenant,own.id);
  q.set('select','id,tenant_id,recipient_member_id,title,body,created_at,read_at');
  q.set('order','created_at.desc,id.desc');q.set('limit',String(wfInboxPageSize+1));
  if(cursor)q.set('or','(created_at.lt.'+cursor.created_at+',and(created_at.eq.'+cursor.created_at+',id.lt.'+cursor.id+'))');
  const rows=await query('wm_notifications',q.toString());check();
  if(!Array.isArray(rows)||rows.length>wfInboxPageSize+1||rows.some((r,i)=>{
   const previous=i?rows[i-1]:cursor;
   return r.tenant_id!==tenant||r.recipient_member_id!==own.id||r.read_at!==null||
    !/^[a-f0-9-]{36}$/i.test(r.id||'')||!/^[-+0-9TtZz:.]+$/.test(r.created_at||'')||
    !Number.isFinite(Date.parse(r.created_at))||(previous&&wfRequestHistoryOrder(previous,r)>=0);
  }))throw Error('通知資料或範圍有變動，請重新查詢');
  if((await verify()).id!==own.id)throw Error('收件人已變更，請重新查詢');
  state.rows=rows.slice(0,wfInboxPageSize);state.more=rows.length>wfInboxPageSize;
 }catch(error){if(current())state.error=error.message;}
 if(current())render();
}
async function wfMarkInboxRead(id){
 if(app.tab!=='inbox')throw Error('請先開啟收件匣');
 const row=wfInboxRows().find(n=>n.id===id&&!n.read_at);
 if(!row)throw Error('找不到目前可標記的未讀通知');
 if(app.mode==='demo'){await action('notify_read',{id});return;}
 if(!app.token||!app.user?.id||!app.tenantId)throw Error('請先確認企業登入');
 const key=wfInboxScope(),data=app.data,page=wfUnreadPage(),tenant=app.tenantId,user=app.user.id,acting=role();
 if(wfInboxMark?.key===key)return;
 const pending={key};wfInboxMark=pending;
 const scopeCurrent=()=>wfInboxMark===pending&&key===wfInboxScope();
 const check=()=>{if(!scopeCurrent()||app.data!==data||page!==wfUnreadPage()||!wfInboxRows().includes(row))
  throw Error('通知或登入範圍已變更，請重新查詢');};
 render();
 try{
  const own=await wfVerifyScopedScheduleRole(tenant,user,acting,check,'未讀通知');
  if(row.tenant_id!==tenant||row.recipient_member_id!==own.id)throw Error('只能標記本人的通知');
  const q=wfInboxUnreadParams(tenant,own.id);
  q.set('select','id,tenant_id,recipient_member_id,read_at');q.set('id','eq.'+id);q.set('limit','2');
  const visible=await query('wm_notifications',q.toString());check();
  if(!Array.isArray(visible)||visible.length!==1||visible[0].id!==id||visible[0].tenant_id!==tenant||
    visible[0].recipient_member_id!==own.id||visible[0].read_at!==null)throw Error('無法確認已讀，請重新查詢');
  const result=await call('/rest/v1/rpc/wm_mark_notification_read','POST',{p_id:id},app.token);check();
  if(result!==true)throw Error('無法確認已讀，請重新查詢');
  if(page)await wfLoadUnreadInbox();else await reload(true);
  if(scopeCurrent())banner('已標記已讀');
 }catch(error){if(scopeCurrent())banner(error.message,true);}
 finally{if(wfInboxMark===pending){wfInboxMark=null;if(key===wfInboxScope()&&app.data===data)render();}}
}
function showInbox(){
 heading();
 const sel=getSelected(),page=wfUnreadPage(),visible=wfInboxRows();
 const controls=app.mode==='real'?'<div class="toolbar">'+
  '<button type="button" class="btn small" data-extra="inboxRecent" aria-pressed="'+!page+'">最近通知</button>'+
  '<button type="button" class="btn small" data-extra="inboxUnread" aria-pressed="'+Boolean(page)+'">查詢未讀</button></div>'+
  '<p class="muted">'+(page?'按時間由新到舊查詢本人的所有未讀通知。':'顯示最近 200 筆；較早的未讀通知可用「查詢未讀」查看。')+'</p>':'';
 const rows=visible.map(n=>tr([
  esc(n.title),esc(n.body||''),taiStamp(n.created_at),
  n.read_at?'<span class="chip active">已讀</span>':'<span class="chip pending">未讀</span>',
  n.read_at?'':'<button type="button" class="btn small" data-action="readNotice" data-id="'+esc(n.id)+'" '+
   (wfInboxMark?.key===wfInboxScope()?'disabled':'')+'>標記已讀</button>'
 ]));
 const content=page&&!page.rows?'<p role="status" class="notice">'+esc(page.error||'查詢未讀通知中…')+'</p>':
  table(['通知','內容','產生時間','狀態','操作'],rows);
 const nav=page?.rows?'<div class="toolbar" aria-label="未讀通知分頁">'+
  (page.cursors.length?'<button type="button" class="btn small" data-extra="inboxPrior">上一頁</button>':'')+
  (page.more?'<button type="button" class="btn small" data-extra="inboxNext">下一頁</button>':'')+'</div>':'';
 $('appContent').innerHTML=
 (app.mode==='demo'?'<div class="toolbar"><div class="field"><label for="notificationMember">測試員工</label><select id="notificationMember">'+options(app.data.members||[],x=>x.display_name,sel)+'</select></div></div>':'')+
 panel('站內通知',controls+content+nav)+
 '<div class="notice">所有通知來自排班與簽核資料庫事件。LINE OA 未完成授權時，仍可在這裡查詢，不會宣稱已送達 LINE。</div>';
}
app.monthSelected=dayAdd(today().slice(0,7)+'-01',-1).slice(0,7);
app.monthPreview=null;
let wfPeriodRequest=null;
function wfPeriodState(){
 const month=app.monthSelected;
 if(app.mode==='demo'){
  const closure=(app.data?.closures||[]).find(x=>x.year===Number(month.slice(0,4))&&x.month===Number(month.slice(5,7)));
  return {kind:closure?'closed':'open',closure,adjustments:(app.data?.adjustments||[]).filter(x=>x.closure_id===closure?.id)};
 }
 if(!['owner','hr'].includes(role()))return {kind:'forbidden'};
 if(!/^20[0-9]{2}-(0[1-9]|1[0-2])$|^21([0-4][0-9]|50)-(0[1-9]|1[0-2])$/.test(month))return {kind:'invalid'};
 const key=[wfWorkspaceScope(),month,role()].join('|'),data=app.data;
 if(wfPeriodRequest?.key!==key||wfPeriodRequest.data!==data){
  const request={key,data,kind:'loading'},tenant=app.tenantId,user=app.user?.id,expectedRole=role();
  wfPeriodRequest=request;
  const current=()=>wfPeriodRequest===request&&app.tab==='periods'&&app.data===data&&
   key===[wfWorkspaceScope(),app.monthSelected,role()].join('|');
  const check=()=>{if(!current())throw Error('月份、企業或登入身分已變更');};
  request.done=Promise.resolve().then(async()=>{
   const verify=async()=>{
    check();
    if(!user||!app.token)throw Error('無法驗證登入身分');
    const own=await query('wm_members',new URLSearchParams({select:'id,tenant_id,user_id,role,status',tenant_id:'eq.'+tenant,
     user_id:'eq.'+user,status:'eq.active',limit:'2'}).toString());
    check();
    if(!Array.isArray(own)||own.length!==1||own[0].tenant_id!==tenant||own[0].user_id!==user||
      own[0].status!=='active'||own[0].role!==expectedRole||!own[0].id)throw Error('無法驗證這個企業的月結權限');
    return own[0].id;
   };
   const member=await verify(),year=Number(month.slice(0,4)),mo=Number(month.slice(5,7));
   const rows=await query('wm_period_closures',new URLSearchParams({
    select:'id,tenant_id,year,month,status,closed_at,snapshot',tenant_id:'eq.'+tenant,year:'eq.'+year,month:'eq.'+mo,limit:'2'}).toString());
   check();
   if(!Array.isArray(rows)||rows.length>1)throw Error('無法確認所選月結');
   const closure=rows[0];
   if(closure&&(closure.tenant_id!==tenant||closure.year!==year||closure.month!==mo||closure.status!=='closed'||
     !/^[a-f0-9-]{36}$/i.test(closure.id||'')||!Number.isFinite(Date.parse(closure.closed_at))||
     !Array.isArray(closure.snapshot?.rows)))throw Error('無法確認所選月結');
   let adjustments=null;
   if(closure){
    try{
     adjustments=await wfReadTenantKeyset('wm_period_adjustments',{select:'id,tenant_id,closure_id,member_id,minutes_delta,reason,created_at,staff:wm_members!wm_period_adjustments_tenant_id_member_id_fkey(employee_code)',
      closure_id:'eq.'+closure.id},tenant,check);
     if(adjustments.some(x=>x.closure_id!==closure.id||!Number.isInteger(x.minutes_delta)||typeof x.reason!=='string'||
      !x.staff?.employee_code||!Number.isFinite(Date.parse(x.created_at))))throw Error('更正資料不完整');
     adjustments.sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||a.id.localeCompare(b.id));
    }catch{adjustments=null;}
   }
   if(await verify()!==member)throw Error('員工身分已變更');
   Object.assign(request,{kind:closure?'closed':'open',closure,adjustments});
  }).catch(()=>{if(current())request.kind='error';}).finally(()=>{if(current())render();});
 }
 return wfPeriodRequest;
}
let wfPeriodExportFlight=null;
async function wfExportPeriodAdjustments(){
 const initial=wfPeriodState(),month=app.monthSelected;
 if(app.tab!=='periods'||app.mode!=='real'||initial.kind!=='closed'||!Array.isArray(initial.adjustments))
  throw Error('無法確認完整月結更正，未下載');
 if(wfPeriodExportFlight===initial)throw Error('正在準備更正 CSV');
 wfPeriodRequest=null;
 const status=wfPeriodState();
 wfPeriodExportFlight=status;
 try{await status.done;}finally{if(wfPeriodExportFlight===status)wfPeriodExportFlight=null;}
 if(app.tab!=='periods'||wfPeriodRequest!==status||wfPeriodState()!==status||status.kind!=='closed'||
  status.closure.id!==initial.closure.id||!Array.isArray(status.adjustments))
  throw Error('月結資料或範圍已變更，未下載');
 const rows=[['月結月份','員工編號','調整分鐘','更正時間（台灣）'],
  ...status.adjustments.map(x=>[month,x.staff.employee_code,x.minutes_delta,taiStamp(x.created_at)])];
 const body='\uFEFF'+rows.map(r=>r.map(v=>typeof v==='number'?String(v):reportCell(v)).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([body],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');
 link.href=url;link.download='workforce-period-adjustments-'+month+'.csv';
 document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function wfSelectedMonthSummary(){
 const month=app.monthSelected,year=Number(month.slice(0,4)),mo=Number(month.slice(5,7));
 const period=wfPeriodState(),closure=period.closure;
 const preview=app.monthPreview;
 const currentPreview=preview?.scope===wfWorkspaceScope()&&preview.result.year===year&&preview.result.month===mo?
  preview.result:null;
 return {month,closure,period,summary:closure?.snapshot||currentPreview};
}
function showPeriods(){
 heading();
 const {month,closure,period,summary:r}=wfSelectedMonthSummary();
 let rows=(r?.rows||[]).map(x=>tr([
  esc(x.name),esc(x.employee_code),Number(x.scheduled_minutes/60).toFixed(2),
  Number(x.observed_minutes/60).toFixed(2),Number(x.leave_minutes/60).toFixed(2),
  esc(x.incomplete_count),x.hourly_rate==null||!Number.isFinite(x.estimated_cost)?
   '—':'NT$ '+x.estimated_cost.toLocaleString('zh-TW')
 ]));
 let adjust=(period.adjustments||[]).map(x=>tr([
  x.staff?esc(x.staff.employee_code):personLabel(x.member_id),String(x.minutes_delta)+' 分',esc(x.reason),taiStamp(x.created_at)]));
 let tool='<div class="toolbar"><div class="field"><label>選擇月份</label><input id="monthPicker" type="month" class="filter" value="'+esc(month)+'"></div>'+
 '<button class="btn" data-action="monthPreview">試算本月工時</button>'+
 (period.kind==='open'&&r?'<button class="btn primary" data-action="monthClose">確認鎖定月結</button>':'')+
 '<button class="btn" data-action="monthExport" '+(!r||['loading','error','invalid'].includes(period.kind)?'disabled':'')+'>匯出 CSV</button></div>';
 $('appContent').innerHTML=panel('月度工時與假勤彙整',tool+
 '<div class="notice warning">這是以打卡事件配對和班表計算的行政試算；未涵蓋全部法定工時、補休及薪資規則，不可直接用來發放薪資。</div>'+
 (closure?'<p><span class="chip approved">已鎖定</span>　'+esc(taiStamp(closure.closed_at))+'，歷史快照不會被覆寫。</p>':'<p class="muted" role="status">'+esc({open:'目前未月結；請先試算並處理異常。',loading:'正在確認所選月份的月結狀態…',
  forbidden:'此角色無權查看月結狀態；試算不是月結快照。',invalid:'請選擇有效月份。',error:'無法確認月結狀態；請重試。'}[period.kind])+
  '</p>'+(period.kind==='error'?'<button class="btn" data-action="monthReadRetry">重試月結查詢</button>':''))+
 table(['員工','編號','排定時數','觀察工時','核准請假','未完成事件','預估成本'],rows))+
 (closure?panel('月結追溯更正',period.adjustments===null?
  '<p class="muted">無法取得完整更正資料，未開放匯出或新增。請重新查詢。</p><button class="btn" data-action="monthReadRetry">重試月結查詢</button>':
  table([app.mode==='demo'?'員工':'員工編號','調整','原因','時間'],adjust),
  period.adjustments===null?'':'<button class="btn small" data-action="newAdjustment" data-id="'+esc(closure.id)+'">＋ 新增調整單</button>'+
  (app.mode==='real'?'<button class="btn small" data-action="monthAdjustmentExport">匯出月結更正 CSV</button><p class="muted">CSV 僅含月份、員工編號、調整分鐘及時間，不含原因或操作者。</p>':'')):'');
}
const extraNames=new Set(['department','template','requirement','availability','branch_gps',
 'assign_department','employee_status','withdraw','notify_read','month_report',
 'month_close','period_adjustment','copy_week']);
const baseAction=action;
action=async function(name,data){
 if(!extraNames.has(name))return baseAction(name,data);
 if(app.busy)throw Error('上一個操作仍在處理中，請勿重複送出');
 if(name==='period_adjustment'){
  const p=wfPeriodState();
  if(p.kind!=='closed'||p.closure.id!==data.closure_id||!Array.isArray(p.adjustments)||
    wfPeriodFormScope!==[wfWorkspaceScope(),app.monthSelected,p.closure.id].join('|'))throw Error('月結或企業已變更，請重新開啟更正表單');
 }
 if(name==='attendance_resolve'&&app.mode==='real'&&(!wfAttendanceCaseForm||!manager()||
   wfAttendanceCaseForm.result!==wfAttendanceResult()||wfAttendanceCaseForm.id!==data.id||
   !wfAttendanceCaseItems().some(x=>x.id===data.id&&x.status==='open')))
  throw Error('案件或查詢範圍已變更，請重新開啟結案表單');
 const monthScope=name==='month_report'?wfWorkspaceScope():null;
 const staleMonth=()=>monthScope&&monthScope!==wfWorkspaceScope();
 const moveScope=name==='shift_move'?wfWorkspaceScope():null;
 const staleMove=()=>moveScope&&moveScope!==wfWorkspaceScope();
 const resumeWorkspace=()=>{app.busy=false;app.reloadQueued=false;return reload(true);};
 app.busy=true;
 try{
  let result;
  if(app.mode==='demo'){
    if(name==='leave_policy'||name==='leave_grant')
      result=await call('/rest/v1/rpc/wm_demo_leave_api','POST',{
       p_action:name==='leave_policy'?'policy':'grant',p_data:data});
    else if(name==='schedule_rules')
      result=await call('/rest/v1/rpc/wm_demo_schedule_api','POST',{p_action:'save',p_data:data});
    else if(name==='assign_branch')
      result=await call('/rest/v1/rpc/wm_demo_branch_support','POST',{p_action:'assign',p_data:data});
    else if(name==='attendance_scan'||name==='attendance_resolve')
      result=await call('/rest/v1/rpc/wm_demo_attendance_api','POST',{
       p_action:name==='attendance_scan'?'scan':'resolve',p_data:data});
    else result=await demo(name,data);
   }
  else{
   if(!app.token||!app.tenantId)throw Error('請先完成企業登入');
   const tenant_id=app.tenantId;
   const rpc=(fn,values)=>call('/rest/v1/rpc/'+fn,'POST',values,app.token);
   const insert=(table,values)=>call('/rest/v1/'+table,'POST',{tenant_id,...values},app.token);
   const patch=(table,id,values)=>call('/rest/v1/'+table+'?tenant_id=eq.'+encodeURIComponent(tenant_id)+'&id=eq.'+encodeURIComponent(id),'PATCH',values,app.token);
   if(name==='department')result=await insert('wm_departments',{branch_id:data.branch_id,name:data.name});
   else if(name==='template')result=await insert('wm_shift_templates',{name:data.name,starts_local:data.starts_local,ends_local:data.ends_local,break_minutes:Number(data.break_minutes||0)});
   else if(name==='requirement')result=await insert('wm_staffing_requirements',{branch_id:data.branch_id,weekday:Number(data.weekday),starts_local:data.starts_local,ends_local:data.ends_local,needed:Number(data.needed)});
   else if(name==='assign_department')result=await patch('wm_members',data.member_id,{department_id:data.department_id||null});
   else if(name==='employee_status')result=await patch('wm_members',data.member_id,{status:data.status});
   else if(name==='branch_gps')result=await patch('wm_branches',data.branch_id,{gps_required:data.gps_required===true||data.gps_required==='true',latitude:data.latitude===''?null:Number(data.latitude),longitude:data.longitude===''?null:Number(data.longitude),radius_m:Number(data.radius_m)});
   else if(name==='withdraw')result=await rpc('wm_withdraw_request',{p_request:data.id});
   else if(name==='month_report')result=await rpc('wm_month_report',{p_tenant:tenant_id,p_year:Number(data.year),p_month:Number(data.month)});
   else if(name==='month_close')result=await rpc('wm_close_month',{p_tenant:tenant_id,p_year:Number(data.year),p_month:Number(data.month)});
   else if(name==='period_adjustment')result=await rpc('wm_adjust_closed_month',{p_close_id:data.closure_id,p_member_id:data.member_id,p_minutes:Number(data.minutes_delta),p_reason:data.reason});
   else if(name==='copy_week')result=await rpc('wm_copy_week',{p_tenant:tenant_id,p_week_start:data.week_start});
   else if(name==='employee_import')result=await rpc('wm_import_employees',{p_tenant:tenant_id,p_rows:data.rows});
   else if(name==='auto_draft')result=await rpc('wm_insert_draft_schedule',{p_tenant:tenant_id,p_assignments:data.assignments});
   else if(name==='leave_policy')result=await rpc('wm_save_leave_policy',{
    p_tenant:tenant_id,p_kind:data.leave_kind,p_label:data.label,p_effective:data.effective_from,
    p_basis:data.yearly_basis,p_needs_balance:data.balance_required==='true',
    p_carryover:Number(data.carryover_hours),p_levels:Number(data.approval_levels),
    p_document:data.requires_document==='true',p_active:data.is_active==='true'});
   else if(name==='leave_grant')result=await rpc('wm_grant_leave_hours',{
    p_tenant:tenant_id,p_member:data.member_id,p_year:Number(data.year),
    p_kind:data.leave_kind,p_hours:Number(data.hours)});
   else if(name==='attendance_scan')result=await rpc('wm_scan_attendance',{
    p_tenant:tenant_id,p_from:data.from,p_to:data.through});
   else if(name==='attendance_resolve'){
    const form=wfAttendanceCaseForm,user=app.user?.id,acting=role();
    const check=()=>{if(wfAttendanceCaseForm!==form||wfAttendanceResult()!==form.result||!manager())
     throw Error('案件或查詢範圍已變更，請重新開啟結案表單');};
    await wfVerifyScopedScheduleRole(tenant_id,user,acting,check,'異常結案');
    const q=new URLSearchParams({select:'id,tenant_id,status',tenant_id:'eq.'+tenant_id,id:'eq.'+data.id,status:'eq.open',limit:'2'});
    const visible=await query('wm_attendance_anomalies',q.toString());check();
    if(!Array.isArray(visible)||visible.length!==1||visible[0].id!==data.id||
       visible[0].tenant_id!==tenant_id||visible[0].status!=='open')throw Error('無法確認此案件仍可結案');
    result=await rpc('wm_resolve_attendance_anomaly',{p_id:data.id,p_note:data.note});
   }
   else if(name==='qr_setting')result=await rpc('wm_save_qr_setting',{
    p_tenant:tenant_id,p_branch:data.branch_id,
    p_enabled:data.enabled==='true',p_gps_replace:data.allow_gps_replacement==='true'});
   else if(name==='assign_branch')result=await rpc('wm_assign_branch',{
    p_tenant:tenant_id,p_member:data.member_id,p_branch:data.branch_id,
    p_from:data.active_from,p_until:data.active_until||null});
   else if(name==='schedule_rules')result=await rpc('wm_save_schedule_rules',{
    p_tenant:tenant_id,p_effective:data.effective_from,
    p_min_rest:Number(data.min_rest_minutes),p_max_shift:Number(data.max_shift_minutes),
    p_max_week:Number(data.max_week_minutes)});
   else if(name==='attendance_rule')result=await rpc('wm_save_attendance_rule',{
    p_tenant:tenant_id,p_grace:Number(data.grace_minutes),p_sla:Number(data.anomaly_sla_hours),
    p_quiet_from:data.quiet_from,p_quiet_until:data.quiet_until});
   else if(name==='swap_create')result=await rpc('wm_create_swap',{p_source:data.source_shift_id,p_target:data.target_shift_id,p_reason:data.reason||''});
   else if(name==='swap_accept')result=await rpc('wm_consent_swap',{p_request:data.id,p_accepted:data.accepted===true});
   else if(name==='swap_review')result=await rpc('wm_review_swap',{p_request:data.id,p_approved:data.approved===true});
   else if(name==='shift_move'){
    result=await call('/rest/v1/rpc/wm_move_shift','POST',{p_tenant:tenant_id,p_shift:data.id,p_start:data.starts_at},app.token,false);
    if(result?.id!==data.id||Date.parse(result?.starts_at)!==Date.parse(data.starts_at)||
      Date.parse(result?.ends_at)!==Date.parse(data.expected_end))
     throw Object.assign(Error('改期已送出，但回傳時間與預覽不符。請重新整理確認結果，不要直接重送。'),{code:'shift_move_unconfirmed'});
   }
   else if(name==='availability')result=await insert('wm_availability',{member_id:data.member_id,starts_at:data.starts_at,ends_at:data.ends_at,available:data.available===true||data.available==='true',note:data.note||''});
  }
  if(staleMonth()||staleMove())return resumeWorkspace();
  if(monthScope){
   app.busy=false;
   if(result?.tenant_id!==app.tenantId||result.year!==Number(data.year)||result.month!==Number(data.month))
    throw Error('月度試算回傳的企業或月份不符，未顯示結果');
   const month=data.year+'-'+String(data.month).padStart(2,'0');
   const stillSelected=app.monthSelected===month;
   if(stillSelected)app.monthPreview={scope:monthScope,result};
   if(app.reloadQueued)await resumeWorkspace();
   else if(stillSelected)render();
   if(stillSelected&&!staleMonth()&&app.monthSelected===month)banner('已取得資料庫月度試算');
   return result;
  }
  app.busy=false;closeModal();
  if(name==='attendance_resolve'){wfAttendanceCaseSearch=null;wfAttendanceCaseForm=null;}
  if(name!=='notify_read')app.autoSuggestions=null;
  if(name==='month_close')app.monthPreview=null;
  await reload(true);if(!staleMove()&&!['employee_import','auto_draft'].includes(name))banner('已儲存到資料庫');
  return result;
 }catch(e){
  if(staleMonth()||staleMove())return resumeWorkspace();
  app.busy=false;
  if(monthScope&&app.reloadQueued)await resumeWorkspace();
  if(!staleMonth()&&name!=='shift_move')banner(e.message,true);
  throw e;
 }
};
function showExtraForm(title,name,fields,submit){openModal(title,modalForm(name,fields,submit));}
function showAvailability(){
 showExtraForm('提供可排班時段','availability',[
  {name:'member_id',label:'員工',html:app.mode==='demo'?memberFilter(getSelected()):
   '<select name="member_id" required><option value="'+esc((app.data?.members||[]).find(m=>m.user_id===app.user?.id)?.id||'')+'">'+
   esc((app.data?.members||[]).find(m=>m.user_id===app.user?.id)?.display_name||'本人')+'</option></select>'},
  {name:'available',label:'狀態',html:selectField('available','<option value="true">可上班</option><option value="false">不可上班／排休</option>')},
  {name:'starts_at',label:'開始',html:input('starts_at','datetime-local',today()+'T09:00')},
  {name:'ends_at',label:'結束',html:input('ends_at','datetime-local',today()+'T18:00')},
  {name:'note',label:'備註',wide:true,html:'<input id="note" name="note" maxlength="200">'}
 ],'送出時段');
}
function showTemplate(){
 showExtraForm('建立班型範本','template',[
  {name:'name',label:'班型名稱',html:input('name','text','','maxlength="80"')},
  {name:'break_minutes',label:'休息分鐘',html:input('break_minutes','number','60','min="0" max="240"')},
  {name:'starts_local',label:'開始時間',html:input('starts_local','time','09:00')},
  {name:'ends_local',label:'結束時間',html:input('ends_local','time','18:00')}
 ],'儲存班型');
}
function showRequirement(){
 showExtraForm('設定分店最低人力需求','requirement',[
  {name:'branch_id',label:'門市',html:branchFilter()},
  {name:'weekday',label:'星期',html:selectField('weekday',Array.from({length:7},(_,i)=>'<option value="'+i+'">週'+['日','一','二','三','四','五','六'][i]+'</option>').join(''))},
  {name:'starts_local',label:'開始時間',html:input('starts_local','time','09:00')},
  {name:'ends_local',label:'結束時間',html:input('ends_local','time','18:00')},
  {name:'needed',label:'最低人數',html:input('needed','number','2','min="1" max="100"'),wide:true}
 ],'儲存人力需求');
}
function showDepartment(){
 showExtraForm('新增部門','department',[
  {name:'name',label:'部門名稱',html:input('name','text','','maxlength="80"')},
  {name:'branch_id',label:'所屬分店',html:branchFilter()}
 ],'新增部門');
}
function showEmployeeSettings(id){
 const m=person(id);
 if(!m)return;
 showExtraForm('員工設定：'+m.display_name,'assign_department',[
  {name:'member_id',label:'員工識別碼',html:'<input id="member_id" name="member_id" value="'+esc(m.id)+'" readonly>'},
  {name:'department_id',label:'部門',html:'<select id="department_id" name="department_id"><option value="">不指定</option>'+
    options(app.data.departments||[],d=>d.name,m.department_id)+'</select>'}
 ],'儲存部門');
}
function showGpsSettings(id){
 const b=branch(id);if(!b)return;
 showExtraForm('定位打卡規則：'+b.name,'branch_gps',[
  {name:'branch_id',label:'分店',html:'<input id="branch_id" name="branch_id" value="'+esc(b.id)+'" readonly>'},
  {name:'gps_required',label:'強制定位',html:selectField('gps_required','<option value="false" '+(!b.gps_required?'selected':'')+'>否</option><option value="true" '+(b.gps_required?'selected':'')+'>是</option>')},
  {name:'latitude',label:'緯度',html:'<input id="latitude" name="latitude" type="number" step="any" value="'+esc(b.latitude??'')+'">'},
  {name:'longitude',label:'經度',html:'<input id="longitude" name="longitude" type="number" step="any" value="'+esc(b.longitude??'')+'">'},
  {name:'radius_m',label:'半徑（公尺）',html:input('radius_m','number',b.radius_m||200,'min="30" max="5000"'),wide:true}
 ],'儲存打卡規則');
}
let wfPeriodFormScope=null;
function showPeriodAdjustment(id){
 wfPeriodFormScope=[wfWorkspaceScope(),app.monthSelected,id].join('|');
 showExtraForm('月結更正單','period_adjustment',[
  {name:'closure_id',label:'月結 ID',html:'<input id="closure_id" name="closure_id" value="'+esc(id)+'" readonly>'},
  {name:'member_id',label:'員工',html:memberFilter(getSelected())},
  {name:'minutes_delta',label:'調整分鐘（可為負數）',html:input('minutes_delta','number','30','min="-43200" max="43200"')},
  {name:'reason',label:'更正原因',wide:true,html:'<textarea id="reason" name="reason" minlength="3" maxlength="500" required></textarea>'}
 ],'確認新增更正');
}
function monthCsvExport(){
 const {month,period,summary:source}=wfSelectedMonthSummary();
 if(!source||['loading','error','invalid'].includes(period.kind))return banner('請先試算月份並確認月結狀態',true);
 const rows=[['員工','員工編號','排班分鐘','出勤分鐘','請假分鐘','未完成事件','成本預估'],
  ...(source.rows||[]).map(r=>[r.name,r.employee_code,r.scheduled_minutes,r.observed_minutes,r.leave_minutes,r.incomplete_count,r.estimated_cost])];
 const cell=v=>{let text=String(v??'');if(/^[\s]*[=+@\-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
 const blob=new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='LINE-Workforce-'+month+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function showInvite(memberId){
 if(app.mode==='demo')throw Error('邀請正式員工需使用企業帳號，Demo 不能綁定真人身分');
 if(role()!=='owner')throw Error('只有企業擁有者可以邀請');
 const token=await call('/rest/v1/rpc/wm_create_invite','POST',
  {p_tenant:app.tenantId,p_member:memberId},app.token);
 const href=location.origin+location.pathname+'#invite='+encodeURIComponent(token);
 openModal('員工一次性邀請','<p>此邀請七日內有效，且只能使用一次。請將連結交給指定員工，他登入自己的帳號後才可加入企業。</p>'+
 '<div class="field"><label>邀請網址</label><textarea readonly id="inviteUrl" rows="4">'+esc(href)+'</textarea></div>'+
 '<div class="modal-actions"><button class="btn primary" data-extra="copyInvite">複製邀請連結</button></div>');
}
async function acceptPendingInvite(){
 const token=new URLSearchParams(location.hash.slice(1)).get('invite');
 if(!token)throw Error('網址沒有邀請憑證');
 if(!app.token){showAuth();return;}
 const accepted=await call('/rest/v1/rpc/wm_accept_invite','POST',{p_token:token},app.token);
 history.replaceState(null,'',location.pathname+location.search);
 app.mode='real';app.tenantId=accepted.tenant_id;
 await reload(true);banner('已加入企業：'+accepted.name);
}
const originalNoTenant=noTenant;
noTenant=function(){
 originalNoTenant();
 if(location.hash.includes('invite=')){
  $('appContent').insertAdjacentHTML('beforeend','<div class="notice">偵測到員工邀請。登入或註冊後可接受邀請。</div>'+
   '<button class="btn primary" data-extra="acceptInvite">接受員工邀請</button>');
 }
};
const olderRender=render;
render=function(){olderRender();if(app.tab==='overview'&&app.data&&(app.data.notifications||[]).some(x=>!x.read_at)){
 $('appContent').insertAdjacentHTML('beforeend',panel('通知提醒',
  '<p>你有尚未閱讀的班表或審核通知。</p><button class="btn" data-extra="openInbox">前往通知收件匣</button>'));
}};
$('appContent').addEventListener('change',e=>{
 if(e.target.id==='notificationMember'){app.focusMember=e.target.value;render();}
 if(e.target.id==='monthPicker'){app.monthSelected=e.target.value;app.monthPreview=null;render();}
});
document.addEventListener('click',async e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-action],[data-extra]');if(!b)return;
 const a=b.dataset.action||b.dataset.extra;
 try{
  if(a==='newAvailability')showAvailability();
  else if(a==='newTemplate')showTemplate();
  else if(a==='newRequirement')showRequirement();
  else if(a==='newDepartment')showDepartment();
  else if(a==='employeeEdit')showEmployeeSettings(b.dataset.id);
  else if(a==='gpsEdit')showGpsSettings(b.dataset.id);
  else if(a==='newAdjustment'){
   const p=wfPeriodState();
   if(p.kind!=='closed'||p.closure.id!==b.dataset.id||!Array.isArray(p.adjustments))throw Error('無法確認所選月結及更正狀態');
   showPeriodAdjustment(b.dataset.id);
  }
  else if(a==='monthReadRetry'){wfPeriodRequest=null;render();}
  else if(a==='monthAdjustmentExport')await wfExportPeriodAdjustments();
  else if(a==='inviteMember')await showInvite(b.dataset.id);
  else if(a==='withdrawReq'){if(confirm('撤回後不得恢復，確定嗎？'))await action('withdraw',{id:b.dataset.id});}
  else if(a==='readNotice')await wfMarkInboxRead(b.dataset.id);
  else if(a==='inboxRecent'){wfUnreadInbox=null;render();}
  else if(a==='inboxUnread')await wfLoadUnreadInbox();
  else if(a==='inboxPrior')await wfLoadUnreadInbox('prior');
  else if(a==='inboxNext')await wfLoadUnreadInbox('next');
  else if(a==='monthPreview')await action('month_report',{year:Number(app.monthSelected.slice(0,4)),month:Number(app.monthSelected.slice(5,7))});
  else if(a==='monthClose'){
   const selected=wfSelectedMonthSummary();
   if(selected.period.kind!=='open'||!selected.summary)throw Error('須先確認未月結並完成試算');
   if(confirm('確認鎖定此月份？鎖定後只能用更正單調整，不能覆寫快照。'))
    await action('month_close',{year:Number(app.monthSelected.slice(0,4)),month:Number(app.monthSelected.slice(5,7))});
  }
  else if(a==='monthExport')monthCsvExport();
  else if(a==='copyWeek'){
   const date=app.date;const d=new Date(date+'T12:00:00Z');
   const mon=dayAdd(date,-((d.getUTCDay()+6)%7));
   if(confirm('將這週班表複製成下週草稿？有衝突的班別會保留原資料。'))
    await action('copy_week',{week_start:mon+'T00:00:00+08:00'});
  }
  else if(a==='openInbox')setTab('inbox');
  else if(a==='acceptInvite')await acceptPendingInvite();
 }catch(e){banner(e.message,true);}
});
$('overlay').addEventListener('click',async e=>{
 const b=e.target.closest('[data-extra]');if(!b)return;
 if(b.dataset.extra==='copyInvite'){
  try{await navigator.clipboard.writeText($('inviteUrl').value);banner('邀請網址已複製');}
  catch{banner('無法存取剪貼簿，請手動複製',true);}
 }
});



/* HR-SCH-06: two-party shift exchange; manager review cannot bypass target consent. */
extraNames.add('swap_create');
extraNames.add('swap_accept');
extraNames.add('swap_review');
const priorScheduleForSwap=schedule;
schedule=function(){
 priorScheduleForSwap();
 $('appContent').insertAdjacentHTML('beforeend',
  panel('換班／代班申請',
    '<p class="muted">申請人選自己的已發布班別，再指定同企業另一位員工的班別。對方同意後仍須主管核准；核准前兩個班別都不會改變。</p>'+
    '<button class="btn" data-extra="newSwap">提出換班申請</button>'));
};
const priorRequestsForSwap=requests;
requests=function(){
 priorRequestsForSwap();
 const all=(app.data?.requests||[]).filter(r=>r.kind==='swap'&&r.status==='pending');
 const actionable=all.filter(r=>app.mode==='demo'||person(r.target_member_id)?.user_id===app.user?.id);
 const rows=actionable.map(r=>tr([
  personLabel(r.member_id),personLabel(r.target_member_id),
  taiStamp(r.starts_at),r.target_accepted_at?'<span class="chip approved">對方已同意</span>':
   '<div class="flex"><button class="btn small primary" data-extra="swapConsent" data-id="'+esc(r.id)+'">同意</button>'+
   '<button class="btn small danger" data-extra="swapDecline" data-id="'+esc(r.id)+'">拒絕</button></div>'
 ]));
 if(actionable.length)$('appContent').insertAdjacentHTML('beforeend',
  panel('等待我確認的換班',table(['提出人','被交換人','原班別','操作／狀態'],rows)));
};
function showSwapDialog(){
 let sourceShifts=(app.data?.shifts||[]).filter(s=>s.status==='published');
 if(app.mode!=='demo'){
  sourceShifts=sourceShifts.filter(s=>person(s.member_id)?.user_id===app.user?.id);
 }
 if(!sourceShifts.length)throw Error('你目前沒有可供交換的已發布班表');
 const other=(app.data?.shifts||[]).filter(s=>s.status==='published'&&s.member_id!==sourceShifts[0].member_id);
 if(!other.length)throw Error('目前沒有其他員工可供交換的已發布班表');
 const choice=(all,filtered=false)=>all.map(s=>'<option value="'+esc(s.id)+'">'+
  personLabel(s.member_id)+' · '+taiDay(s.starts_at)+' '+taiTime(s.starts_at)+'—'+taiTime(s.ends_at)+
  '</option>').join('');
 showExtraForm('提出換班申請','swap_create',[
  {name:'source_shift_id',label:'我原本的班次',wide:true,html:selectField('source_shift_id',choice(sourceShifts))},
  {name:'target_shift_id',label:'想交換的班次（另一位員工）',wide:true,html:selectField('target_shift_id',choice(other))},
  {name:'reason',label:'原因',wide:true,html:'<textarea id="reason" name="reason" maxlength="500"></textarea>'}
 ],'送出換班申請');
}
const priorApprove=approve;
approve=async function(id,approved){
 const req=(app.data?.requests||[]).find(r=>r.id===id);
 if(req?.kind==='swap'){
  if(!confirm(approved?'對方已同意且班表沒有衝突才會核准。確認嗎？':'確定駁回換班嗎？'))return;
  await action('swap_review',{id,approved});
  return;
 }
 return priorApprove(id,approved);
};
const priorRenderWithInvite=render;
render=function(){
 priorRenderWithInvite();
 if(app.token&&location.hash.includes('invite=')&&!$('appContent').querySelector('[data-extra="acceptInvite"]')){
  $('appContent').insertAdjacentHTML('afterbegin',
    '<div class="notice">你收到一份尚未接受的員工邀請。</div>'+
    '<button class="btn primary" data-extra="acceptInvite">接受邀請加入企業</button>');
 }
};
document.addEventListener('click',async e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-extra]');if(!b)return;
 try{
  if(b.dataset.extra==='newSwap')showSwapDialog();
  else if(b.dataset.extra==='requestTimeline')await wfOpenRequestTimeline(b.dataset.id);
  else if(b.dataset.extra==='swapConsent'||b.dataset.extra==='swapDecline'){
   const accepted=b.dataset.extra==='swapConsent';
   if(confirm(accepted?'同意交換這個班別？':'拒絕換班申請？'))
    await action('swap_accept',{id:b.dataset.id,accepted});
  }
 }catch(err){banner(err.message,true);}
});



/* HR-ORG-02 / HR-SCH-07: transactional staff import and manager-reviewed auto drafts. */
extraNames.add('employee_import');
extraNames.add('auto_draft');
const existingEmployeesWithCsv=employees;
employees=function(){
 existingEmployeesWithCsv();
 if(app.mode==='demo'||role()==='owner'){
  $('appContent').insertAdjacentHTML('beforeend',
   panel('員工 CSV 批次匯入',
   '<p class="muted">只新增員工，不會修改或覆寫相同編號的既有員工。檔案採 UTF-8 CSV，欄位為員工編號、姓名、分店、角色、聘僱類型。</p>'+
   '<div class="flex"><button class="btn" data-extra="importCsv">選取 CSV 匯入</button>'+
   '<button class="btn" data-extra="sampleCsv">下載範例 CSV</button></div>'));
 }
};
function csvRows(text){
 const source=String(text||'').replace(/^\uFEFF/,'');
 const limit=app.mode==='demo'?20:200,records=[];
 let cell='',row=[],quoted=false,closed=false,problem='',line=1,rowStart=1;
 const finishCell=()=>{row.push(cell);cell='';closed=false;};
 const finishRecord=()=>{
  finishCell();
  if(problem||row.some(x=>x.trim())){
   records.push({row,line:rowStart,problem});
   if(records.length>limit+1)throw Error('本次最多檢查 '+limit+' 筆員工資料');
  }
  row=[];problem='';
 };
 for(let i=0;i<source.length;i++){
  const c=source[i],eol=c==='\r'||c==='\n';
  const crlf=c==='\r'&&source[i+1]==='\n';
  if(quoted){
   if(c==='"'){
    if(source[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}
   }else if(eol){cell+=crlf?'\r\n':c;line++;if(crlf)i++;}
   else cell+=c;
  }else if(eol){
   finishRecord();line++;rowStart=line;if(crlf)i++;
  }else if(c===',')finishCell();
  else if(closed){
   if(c!==' '&&c!=='\t')problem||='結束引號後只能是分隔符號';
  }else if(c==='"'){
   if(cell)problem||='欄位內的引號必須成對並包住整欄';
   else quoted=true;
  }else cell+=c;
 }
 if(quoted)throw Error('第 '+rowStart+' 列起：CSV 引號沒有正確結束，無法讀取後續資料');
 finishRecord();
 if(records.length<2||records[0].problem)throw Error('CSV 缺少有效標題或員工資料');
 const names=records.shift().row.map(x=>x.trim());
 const col=alts=>{
  const matches=names.flatMap((n,i)=>alts.includes(n)?[i]:[]);
  if(matches.length>1)throw Error('CSV 標題重複（'+alts[0]+'）');
  return matches[0];
 };
 const code=col(['員工編號','employee_code','code']),name=col(['姓名','員工姓名','name','display_name']);
 const br=col(['分店','分店名稱','branch','branch_id']),rolecol=col(['角色','role']),typecol=col(['聘僱類型','employment_type']);
 if(code===undefined||name===undefined||br===undefined)throw Error('CSV 必須包含員工編號、姓名、分店欄位');
 const branches=(app.data?.branches||[]).filter(b=>app.mode==='demo'||b.tenant_id===app.tenantId);
 const issues=[],rows=[],review=[],seen=new Set();
 let duplicates=0;
 for(const {row:r,line,problem} of records){
  const b=String(r[br]||'').trim();
  const explicit=branches.find(x=>x.id===b),matchingBranches=branches.filter(x=>x.name===b);
  const branchRecord=explicit||(matchingBranches.length===1?matchingBranches[0]:null);
  let role=String(r[rolecol]||'employee').trim().toLowerCase();
  role=({'員工':'employee','主管':'manager','店長':'manager','人資':'hr'})[role]||role;
  let employment_type=String(r[typecol]||'full_time').trim().toLowerCase();
  employment_type=({'正職':'full_time','兼職':'part_time','計時':'hourly'})[employment_type]||employment_type;
  const x={code:String(r[code]||'').trim(),name:String(r[name]||'').trim(),branch_id:branchRecord?.id,role,employment_type};
  const reasons=[];
  if(problem)reasons.push(problem);
  if(r.slice(names.length).some(c=>c.trim()))reasons.push('資料欄位超出標題');
  if(!branchRecord)reasons.push(!b?'缺少分店':matchingBranches.length>1?'分店名稱不唯一，請使用分店 ID':'分店不存在（'+b.slice(0,120)+'）');
  if(!x.code)reasons.push('缺少員工編號');
  else if([...x.code].length>40)reasons.push('員工編號超過 40 字');
  if(!x.name)reasons.push('缺少姓名');
  else if([...x.name].length>100)reasons.push('姓名超過 100 字');
  if(!['employee','manager','hr'].includes(role))reasons.push('角色格式不正確');
  if(!['full_time','part_time','hourly'].includes(employment_type))reasons.push('聘僱類型格式不正確');
  if(reasons.length){issues.push({line,reasons});continue;}
  const duplicate=seen.has(x.code);
  if(duplicate)duplicates++;
  seen.add(x.code);rows.push(x);
  review.push({line,code:x.code,name:x.name,branch:branchRecord.name,role:x.role,employmentType:x.employment_type,duplicate});
 }
 return {rows,review,issues,duplicates,total:records.length};
}
function downloadCsv(){
 const branchName=app.data?.branches?.[0]?.name||'台北總店';
 const rows=[
  ['員工編號','姓名','分店','角色','聘僱類型'],
  ['CSV001','測試小華',branchName,'員工','正職'],
  ['CSV002','測試小林',branchName,'員工','兼職']
 ];
 // A user-defined branch name may contain commas, quotes, newlines or formula prefixes.
 // Apply the same injection-safe CSV quoting used by attendance exports.
 const data='\uFEFF'+rows.map(row=>row.map(reportCell).join(',')).join('\r\n');
 const blob=new Blob([data],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='workforce-employee-template.csv';document.body.appendChild(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function wfCsvImportAllowed(){return app.mode==='demo'||(app.mode==='real'&&!!app.token&&role()==='owner');}
let wfCsvPreview=null;
let wfCsvReading=null;
let wfCsvSubmitting=false;
function wfCsvContext(){
 const input=$('csvFile');
 return {scope:wfWorkspaceScope(),snapshot:app.data,input,file:input?.files?.[0]};
}
function wfAssertCsvContext(c){
 if(c.scope!==wfWorkspaceScope()||c.snapshot!==app.data||!wfCsvImportAllowed())
  throw Error('企業或登入身分已變更，請重新檢查 CSV');
 if($('csvFile')!==c.input||c.input?.files?.[0]!==c.file)throw Error('已取消原本的 CSV，請重新選擇');
}
function wfCsvPreviewMarkup(p){
 const tally='<p>共 '+p.total+' 筆，格式正確 '+p.rows.length+' 筆，需修正 '+p.issues.length+
  ' 筆，檔內重複 '+p.duplicates+' 筆。資料庫中既有編號會於匯入時略過，這次預覽不查詢也不寫入資料庫。</p>';
 const show=(items,draw,label)=>draw(items.slice(0,20))+(items.length>20?
  '<details><summary>展開其餘 '+(items.length-20)+' '+label+'</summary>'+draw(items.slice(20))+'</details>':'');
 const errors=p.issues.length?
  '<p><strong>整批尚不可匯入；請修正檔案後重新檢查。</strong></p>'+
  show(p.issues,rows=>table(['檔案起始列','原因'],rows.map(r=>tr([r.line,esc(r.reasons.join('；'))]))),'筆錯誤'):'';
 const valid=p.review.length?show(p.review,rows=>table(['檔案起始列','員工編號','姓名','分店','角色／聘僱','狀態'],
  rows.map(r=>tr([r.line,esc(r.code),esc(r.name),esc(r.branch),esc(r.role+'／'+r.employmentType),
   r.duplicate?'同檔重複，匯入時略過':'格式正確']))),'筆明細'):'';
 return tally+errors+valid;
}
function openCsvImport(){
 if(!wfCsvImportAllowed())throw Error('只有企業擁有者可以匯入員工');
 wfCsvPreview=null;wfCsvReading=null;
 openModal('員工 CSV 匯入','<p class="muted">先在這個裝置檢查檔案。只有確認匯入才新增員工；相同編號不會覆寫。</p>'+
  '<div class="field"><label for="csvFile">UTF-8 CSV 檔案</label>'+
  '<input id="csvFile" type="file" accept=".csv,text/csv" required></div>'+
  '<div id="wfCsvPreviewResult" role="status"><p class="muted">選擇檔案後先檢查。</p></div>'+
  '<div class="modal-actions"><button class="btn" data-extra="previewImport">檢查檔案（不會匯入）</button>'+
  '<button class="btn primary" data-extra="runImport" id="wfCsvConfirm" disabled>確認匯入</button></div>');
}
async function previewCsvImport(){
 if(!wfCsvImportAllowed())throw Error('只有企業擁有者可以匯入員工');
 const c=wfCsvContext();
 if(!c.file)throw Error('請先選擇 CSV 檔案');
 if(c.file.size>500000)throw Error('檔案超過 500 KB');
 wfCsvReading=c;wfCsvPreview=null;
 const submit=$('wfCsvConfirm'),out=$('wfCsvPreviewResult');
 if(submit)submit.disabled=true;
 if(out)out.textContent='檢查檔案中…';
 try{
  const bytes=await c.file.arrayBuffer();
  wfAssertCsvContext(c);
  if(bytes.byteLength>500000)throw Error('檔案超過 500 KB');
  if(wfCsvReading!==c)throw Error('已取消原本的 CSV，請重新選擇');
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
  catch{throw Error('請使用有效 UTF-8 編碼的 CSV');}
  const reviewed=csvRows(text);
  wfCsvPreview={...c,reviewed};
  if(out)out.innerHTML=wfCsvPreviewMarkup(reviewed);
  if(submit)submit.disabled=!!reviewed.issues.length||!reviewed.rows.length;
  return reviewed;
 }catch(err){
  if(wfCsvReading===c&&$('csvFile')===c.input&&c.scope===wfWorkspaceScope()&&out)out.textContent=err.message;
  throw err;
 }finally{if(wfCsvReading===c)wfCsvReading=null;}
}
async function runCsvImport(){
 if(wfCsvSubmitting)throw Error('正在匯入，請稍候');
 const p=wfCsvPreview;
 if(!p)throw Error('請先檢查所選 CSV');
 wfAssertCsvContext(p);
 const items=p.reviewed;
 if(items.issues.length||!items.rows.length)throw Error('請先修正檔案錯誤，這批資料尚未匯入');
 const tenantName=app.data?.tenant?.name||'目前企業';
 if(!confirm('將已檢查的 '+items.rows.length+' 筆資料匯入「'+tenantName+'」？重複編號會略過，不會覆寫。'))return;
 wfAssertCsvContext(p);
 if(wfCsvPreview!==p)throw Error('檔案已更換，請重新檢查 CSV');
 wfCsvPreview=null;wfCsvSubmitting=true;
 try{
  const {created,skipped_existing}=await action('employee_import',{rows:items.rows})||{};
  if(p.scope!==wfWorkspaceScope())return;
  if(!Number.isInteger(created)||!Number.isInteger(skipped_existing)||created<0||skipped_existing<0||
     created+skipped_existing!==items.rows.length)throw Error('無法確認匯入筆數，請核對員工名單後再操作');
  banner('已新增 '+created+' 人，略過重複 '+skipped_existing+' 人');
 }finally{wfCsvSubmitting=false;}
}
app.autoSuggestions=null;
function wfAutoWeekWindows(date,rules){
 const monday=dayAdd(date,-((new Date(date+'T12:00:00Z').getUTCDay()+6)%7));
 const windows=[];
 for(let offset=0;offset<7;offset++){
  const day=dayAdd(monday,offset),weekday=new Date(day+'T12:00:00Z').getUTCDay();
  for(const rule of rules.filter(r=>r.weekday===weekday)){
   const start=day+'T'+String(rule.starts_local).slice(0,5)+':00+08:00';
   const endDay=String(rule.ends_local)<=String(rule.starts_local)?dayAdd(day,1):day;
   const end=endDay+'T'+String(rule.ends_local).slice(0,5)+':00+08:00';
   windows.push({date:day,weekday,rule,startMs:Date.parse(start),endMs:Date.parse(end)});
  }
 }
 return {monday,windows};
}
function proposeWorkforceWeek(d=app.data||{},date=app.date){
 const rules=d.requirements||[],{monday,windows}=wfAutoWeekWindows(date,rules);
 const assigned=[...(d.shifts||[]).filter(s=>s.status!=='cancelled').map(s=>({...s}))];
 const suggestions=[],gaps=[];
 const weekdayNames=['日','一','二','三','四','五','六'];
 if(!rules.length)return {suggestions,gaps:[{day:monday,reason:'尚未設定分店最低人力需求'}]};
 for(const {date,weekday,rule,startMs,endMs} of windows){
   let covering=assigned.filter(s=>s.branch_id===rule.branch_id&&new Date(s.starts_at)<=startMs&&new Date(s.ends_at)>=endMs).length;
   let vacancies=Math.max(0,Number(rule.needed)-covering);
   while(vacancies>0&&suggestions.length<30){
    const candidates=(d.members||[]).filter(m=>m.status==='active'&&m.branch_id===rule.branch_id).map(m=>{
     const ms=assigned.filter(s=>s.member_id===m.id);
     const overlaps=ms.some(s=>new Date(s.starts_at)<endMs&&new Date(s.ends_at)>startMs);
     const tooClose=ms.some(s=>{
      const st=new Date(s.starts_at).getTime(),en=new Date(s.ends_at).getTime();
      return (en<=startMs&&startMs-en<11*3600000)||(st>=endMs&&st-endMs<11*3600000);
     });
     const weekMs=ms.filter(s=>taiDay(s.starts_at)>=monday&&taiDay(s.starts_at)<=dayAdd(monday,6))
       .reduce((sum,s)=>sum+(new Date(s.ends_at).getTime()-new Date(s.starts_at).getTime()),0);
     const conflicts=(d.requests||[]).some(r=>r.member_id===m.id&&r.kind==='leave'&&r.status==='approved'
       &&new Date(r.starts_at)<endMs&&new Date(r.ends_at)>startMs);
     const availability=(d.availability||[]).filter(x=>x.member_id===m.id&&new Date(x.starts_at)<endMs&&new Date(x.ends_at)>startMs&&(app.mode==='demo'||x.status==='approved'));
     // A not-yet-reviewed employee blackout is respected conservatively.
     const pendingBlackout=(d.availability||[]).some(x=>x.member_id===m.id&&x.status==='pending'&&!x.available&&new Date(x.starts_at)<endMs&&new Date(x.ends_at)>startMs);
     const blocked=availability.some(x=>!x.available)||pendingBlackout;
     const positive=(d.availability||[]).filter(x=>x.member_id===m.id&&x.available&&(app.mode==='demo'||x.status==='approved')&&taiDay(x.starts_at)>=monday&&taiDay(x.starts_at)<=dayAdd(monday,6));
     const preferred=positive.some(x=>new Date(x.starts_at)<=startMs&&new Date(x.ends_at)>=endMs);
     const mustMatch=positive.length>0&&!preferred;
     return {m,weekMs,preferred,eligible:!overlaps&&!tooClose&&!conflicts&&!blocked&&!mustMatch&&weekMs+(endMs-startMs)<=40*3600000};
    }).filter(x=>x.eligible).sort((a,b)=>Number(b.preferred)-Number(a.preferred)||a.weekMs-b.weekMs||a.m.employee_code.localeCompare(b.m.employee_code));
    if(!candidates.length)break;
    const chosen=candidates[0];
    const proposal={member_id:chosen.m.id,branch_id:rule.branch_id,
      starts_at:new Date(startMs).toISOString(),ends_at:new Date(endMs).toISOString(),
      reason:'週'+weekdayNames[weekday]+'人力需求 '+rule.needed+' 人；先排較少工時且無衝突者'};
    suggestions.push(proposal);assigned.push({...proposal,status:'draft'});vacancies--;
   }
   if(vacancies>0)gaps.push({day:date,branch_id:rule.branch_id,missing:vacancies,reason:'可排人員不足或休息／請假衝突'});
 }
 return {suggestions,gaps,monday};
}
const wfAutoMaxRows=3000;
const wfAutoColumns={
 members:'id,tenant_id,branch_id,role,status,reports_to,employee_code',
 requirements:'id,tenant_id,branch_id,weekday,starts_local,ends_local,needed',
 shifts:'id,tenant_id,member_id,branch_id,status,starts_at,ends_at',
 requests:'id,tenant_id,member_id,kind,status,starts_at,ends_at',
 availability:'id,tenant_id,member_id,available,status,starts_at,ends_at'
};
let wfAutoWork=null;
function wfAutoContext(){
 return [wfWorkspaceScope(),app.tab,role(),app.date].join('|');
}
function wfAutoIntegrity(input,acting,own,week){
 return JSON.stringify([acting,own,week,...Object.entries(wfAutoColumns).map(([name,columns])=>
  (input[name]||[]).map(row=>columns.split(',').map(k=>row[k])) )]);
}
async function wfReadAutoInputs(context,check){
 const {tenant,user,acting,date,snapshot}=context;
 const verify=()=>wfVerifyScopedScheduleRole(tenant,user,acting,check,'自動排班');
 const uuid=v=>/^[a-f0-9-]{36}$/i.test(v||'');
 const valid=Number.isFinite;
 if(!['owner','hr','manager'].includes(acting)||!uuid(tenant)||
   !/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!valid(Date.parse(date))||dayAdd(date,0)!==date)
  throw Error('無法確認排班企業、角色或日期');
 const page=async(name,table,filters={})=>{
  const select=wfAutoColumns[name];
  const q=new URLSearchParams({...filters,select:'id',tenant_id:'eq.'+tenant,limit:'1'});
  const endpoint='/rest/v1/'+table+'?'+q;
  check();const count=await call(endpoint,'HEAD',null,app.token);check();
  if(!Number.isSafeInteger(count)||count<0||count>wfAutoMaxRows)
   throw Error('自動排班來源超出可核對範圍，未產生建議');
  const rows=count?await wfReadTenantKeyset(table,{...filters,select},tenant,check,'自動排班建議',wfAutoMaxRows):[];
  const last=await call(endpoint,'HEAD',null,app.token);check();
  if(last!==count||rows.length!==count||rows.some(row=>row.tenant_id!==tenant||!uuid(row.id)))
   throw Error('自動排班來源不完整或已有更新，請重新查詢');
  return rows;
 };
 const own=await verify();
 const [members,requirements]=await Promise.all([page('members','wm_members'),page('requirements','wm_staffing_requirements')]);
 const people=new Map(members.map(m=>[m.id,m]));
 const knownBranch=new Set((snapshot.branches||[]).filter(b=>b.tenant_id===tenant).map(b=>b.id));
 const inTeam=m=>{
  if(m.id===own.id)return m.status==='active';
  const visited=new Set();
  while(m?.status==='active'&&!visited.has(m.id)&&visited.size<64){
   if(m.reports_to===own.id)return true;
   visited.add(m.id);m=people.get(m.reports_to);
  }
  return false;
 };
 const me=people.get(own.id);
 if(me?.role!==acting||me.status!=='active'||people.size!==members.length||members.some(m=>
   typeof m.employee_code!=='string'||!['active','inactive'].includes(m.status)||
   (m.branch_id!=null&&!uuid(m.branch_id))||(acting==='manager'&&!inTeam(m)))||
   requirements.some(r=>!knownBranch.has(r.branch_id)||!Number.isInteger(r.weekday)||r.weekday<0||r.weekday>6||
   !/^\d\d:\d\d(?::\d\d(?:\.\d{1,6})?)?$/.test(r.starts_local||'')||
   !/^\d\d:\d\d(?::\d\d(?:\.\d{1,6})?)?$/.test(r.ends_local||'')||
   !Number.isInteger(r.needed)||r.needed<1))
  throw Error('無法驗證自動排班的人員、範圍或最低人力需求');
 const {monday,windows}=wfAutoWeekWindows(date,requirements);
 const iso=x=>new Date(x).toISOString();
 const input={members,requirements,shifts:[],requests:[],availability:[]};
 if(windows.length){
  if(windows.some(w=>!valid(w.startMs)||!valid(w.endMs)||w.endMs<=w.startMs))
   throw Error('最低人力時段的開始或結束無法驗證');
  const weekStart=Date.parse(monday+'T00:00:00+08:00'),weekEnd=Date.parse(dayAdd(monday,7)+'T00:00:00+08:00');
  const from=Math.min(...windows.map(w=>w.startMs)),to=Math.max(...windows.map(w=>w.endMs));
  const rest=11*3600000,shiftFrom=Math.min(weekStart,from-rest),shiftTo=Math.max(weekEnd,to+rest);
  const prefTo=Math.max(weekEnd,to);
  const over=(left,right)=>({starts_at:'lt.'+iso(right),ends_at:'gt.'+iso(left)});
  const [shifts,requests,availability]=await Promise.all([
   page('shifts','wm_shifts',{...over(shiftFrom,shiftTo),status:'in.(draft,published)'}),
   page('requests','wm_requests',{...over(from,to),kind:'eq.leave',status:'eq.approved'}),
   page('availability','wm_availability',{...over(weekStart,prefTo),or:'(status.eq.approved,and(status.eq.pending,available.eq.false))'})
  ]);
  const relevant=(r,left,right)=>{
   const start=Date.parse(r.starts_at),end=Date.parse(r.ends_at);
   return people.has(r.member_id)&&valid(start)&&valid(end)&&end>start&&start<right&&end>left;
  };
  if(shifts.some(s=>!relevant(s,shiftFrom,shiftTo)||!uuid(s.branch_id)||!['draft','published'].includes(s.status))||
     requests.some(r=>!relevant(r,from,to)||r.kind!=='leave'||r.status!=='approved')||
     availability.some(r=>!relevant(r,weekStart,prefTo)||typeof r.available!=='boolean'||
       !(r.status==='approved'||r.status==='pending'&&!r.available)))
   throw Error('來源時間、員工或狀態無法驗證，未產生自動排班建議');
  Object.assign(input,{shifts,requests,availability});
 }
 if((await verify()).id!==own.id)throw Error('自動排班身分已變更');
 check();
 const fingerprint=wfAutoIntegrity(input,acting,own.id,monday);
 // The old visible demand order can decide which overlapping slot gets the only available worker.
 // Keep its known prefix/order for computation, but compare the canonical source rows for freshness.
 const priorOrder=new Map();
 for(const r of snapshot.requirements||[])if(!priorOrder.has(r.id))priorOrder.set(r.id,priorOrder.size);
 const rank=id=>priorOrder.get(id)??Number.MAX_SAFE_INTEGER;
 input.requirements=[...requirements].sort((a,b)=>rank(a.id)-rank(b.id)||a.id.localeCompare(b.id));
 return {input,fingerprint};
}
async function wfAutoOperate(submit=false){
 if(app.tab!=='schedule'||!manager()||!app.data)throw Error('無權處理目前企業的自動排班');
 const scope=wfWorkspaceScope(),snapshot=app.data,date=app.date;
 const key=wfAutoContext(),context={tenant:app.tenantId,user:app.user?.id,acting:role(),date,snapshot};
 if(wfAutoWork?.key===key)return;
 const prior=wfCurrentSchedulePreview();
 const reviewed=prior?.result.suggestions||[];
 if(submit&&!reviewed.length)throw Error('請先依目前班表重新產生排班建議');
 if(submit&&!confirm('確認將 '+reviewed.length+' 個建議寫入資料庫草稿？不會直接發布。'))return;
 const work={key,submit};wfAutoWork=work;
 const current=()=>work===wfAutoWork&&key===wfAutoContext()&&snapshot===app.data;
 const check=()=>{if(!current()||(submit&&prior!==wfCurrentSchedulePreview()))throw Error('企業或班表已變更，請重新產生排班建議');};
 if(!submit)app.autoSuggestions=null;
 render();
 try{
  check();
  const demoMode=app.mode==='demo';
  const source=demoMode?{input:snapshot,fingerprint:null}:await wfReadAutoInputs(context,check);
  check();
  if(!submit){
   app.autoSuggestions={scope,snapshot,date,fingerprint:source.fingerprint,result:proposeWorkforceWeek(source.input,date)};
  }else{
   if(source.fingerprint!==prior.fingerprint){
    app.autoSuggestions=null;throw Error('排班來源已有更新，未建立草稿，請重新預覽');
   }
   const result=await action('auto_draft',{assignments:reviewed});
   if(work!==wfAutoWork||key!==wfAutoContext())return;
   if(result?.draft_count!==reviewed.length||result?.published!==false)
    throw Error('無法確認建立草稿結果，請重新載入核對');
   app.autoSuggestions=null;
   banner('已建立 '+result.draft_count+' 個草稿，請主管逐一確認發布');
  }
 }catch(error){
  if(work===wfAutoWork&&key===wfAutoContext()){
   if(submit&&app.autoSuggestions===prior)app.autoSuggestions=null;
   banner(error.message,true);
  }
 }
 finally{if(wfAutoWork===work){wfAutoWork=null;if(key===wfAutoContext())render();}}
}
function wfCurrentSchedulePreview(){
 const preview=app.autoSuggestions;
 return app.tab==='schedule'&&preview?.scope===wfWorkspaceScope()&&preview.snapshot===app.data&&preview.date===app.date?preview:null;
}
const previousScheduleAuto=schedule;
schedule=function(){
 previousScheduleAuto();
 const p=wfCurrentSchedulePreview()?.result;
 const busy=wfAutoWork?.key===wfAutoContext(),disabled=busy?' disabled':'';
 const controls=manager()?'<div class="flex"><button class="btn" data-extra="autoPreview"'+disabled+'>產生排班建議</button>'+
 (p?.suggestions?.length?'<button class="btn primary" data-extra="autoCommit"'+disabled+'>確認建立 '+p.suggestions.length+' 個班表草稿</button>':'')+'</div>':'';
 const scopeNote=app.mode==='demo'?'DEMO 使用示範快照，不代表完整排班資料。':
  role()==='manager'?'以台灣週、本人及所轄人員可見資料估算；不代表整間分店人力。':'以目前企業可查閱的台灣週資料估算。';
 const preview=p?table(['員工','分店','開始','結束','建議原因'],
  p.suggestions.map(s=>tr([personLabel(s.member_id),esc(branch(s.branch_id)?.name||''),taiStamp(s.starts_at),taiStamp(s.ends_at),esc(s.reason)]))):
  '<p class="muted">設定分店最低人力需求後，可先生成班表建議，主管確認才寫入資料庫草稿。</p>';
 const gaps=p?.gaps?.length===1&&!p.gaps[0].branch_id?
  '<div class="notice">尚未設定分店最低人力需求，沒有產生排班建議。</div>':
  p?.gaps?.length?'<div class="notice warning">目前有 '+p.gaps.length+' 個未滿足人力需求的班段，系統不會強制排出超時／衝突班表。</div>':'';
 $('appContent').insertAdjacentHTML('beforeend',
  panel('自動排班建議（主管確認後才存草稿）',
   controls+'<p class="muted">'+scopeNote+'</p>'+(busy?'<p role="status">正在核對排班輸入…</p>':'')+'<div class="notice">演算法參考已排班、排休、可上班時段及目前工時，暫以每週 40 小時和班間 11 小時作保守建議門檻；這不是法定工時計算結果。</div>'+
   preview+gaps));
};
document.addEventListener('click',async e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-extra]');if(!b)return;
 try{
  if(b.dataset.extra==='importCsv')openCsvImport();
  else if(b.dataset.extra==='sampleCsv')downloadCsv();
  else if(b.dataset.extra==='autoPreview')await wfAutoOperate();
  else if(b.dataset.extra==='autoCommit')await wfAutoOperate(true);
 }catch(err){banner(err.message,true);}
});
$('overlay').addEventListener('click',async e=>{
 const b=e.target.closest('[data-extra]');if(!b)return;
 if(!['previewImport','runImport'].includes(b.dataset.extra)||b.disabled)return;
 const scope=wfWorkspaceScope();
 b.disabled=true;
 try{
  if(b.dataset.extra==='previewImport')await previewCsvImport();
  else await runCsvImport();
 }catch(err){if(b.isConnected&&scope===wfWorkspaceScope())banner(err.message,true);}
 finally{
  if(b.isConnected){
   const check=b.dataset.extra==='previewImport',p=wfCsvPreview;
   b.disabled=!check&&(!p||p.reviewed.issues.length>0);
  }
 }
});
$('overlay').addEventListener('change',e=>{
 if(e.target?.id!=='csvFile')return;
 wfCsvPreview=null;wfCsvReading=null;
 const button=$('wfCsvConfirm'),out=$('wfCsvPreviewResult');
 if(button)button.disabled=true;
 if(out)out.textContent='檔案已變更，請重新檢查。';
});


/* Prevent a shift-swap form from defaulting to the same worker. */
$('overlay').addEventListener('change',e=>{
 if(e.target?.id==='source_shift_id'){
  const selected=(app.data?.shifts||[]).find(s=>s.id===e.target.value);
  const target=$('target_shift_id');if(!selected||!target)return;
  target.innerHTML=(app.data?.shifts||[]).filter(s=>s.status==='published'&&s.member_id!==selected.member_id)
    .map(s=>'<option value="'+esc(s.id)+'">'+personLabel(s.member_id)+' · '+taiDay(s.starts_at)+' '+taiTime(s.starts_at)+'</option>').join('');
 }
});



/* HR-LVE policies: tenant-scoped rule versions, entitlement grants and staged approvals. */
extraNames.add('leave_policy');extraNames.add('leave_grant');
function currentLeavePolicies(){
 const data=[...(app.data?.leavePolicies||[])].filter(x=>x.effective_from<=today())
  .sort((a,b)=>b.effective_from.localeCompare(a.effective_from));
 const latest=[];const seen=new Set();
 for(const p of data){if(!seen.has(p.leave_kind)){seen.add(p.leave_kind);latest.push(p);}}
 return latest;
}
const priorLeaveRequests=requests;
requests=function(){
 priorLeaveRequests();
 const policies=currentLeavePolicies();
 const canEdit=app.mode==='demo'||['owner','hr'].includes(role());
 const rows=policies.map(p=>tr([
  esc(p.label),esc(p.yearly_basis==='anniversary'?'週年制':'曆年制'),
  p.balance_required?'需要核定額度':'依假別規則',
  esc(p.approval_levels)+' 層',status(p.is_active?'active':'inactive'),
  esc(p.effective_from)
 ]));
 $('appContent').insertAdjacentHTML('beforeend',
  panel('假別政策與生效版本',table(['假別','年度制','額度','簽核','狀態','生效日'],rows),
    canEdit?'<div class="flex"><button class="btn small" data-extra="newLeavePolicy">設定假別政策</button>'+
     '<button class="btn small" data-extra="newLeaveGrant">核定員工假期時數</button></div>':'')+
  '<div class="notice">假別時數由企業配置；待審申請會預先占用額度。這不是自動核發的法定特休，也不代表已完成勞動法令檢核。</div>');
};
function showLeavePolicyForm(){
 if(!(app.mode==='demo'||['owner','hr'].includes(role())))throw Error('只有企業負責人或人資可以設定假別');
 const rules=currentLeavePolicies();
 showExtraForm('假別與生效規則','leave_policy',[
  {name:'leave_kind',label:'假別代碼（英文小寫、底線）',html:input('leave_kind','text','annual','pattern="[a-z_]{2,40}" maxlength="40"')},
  {name:'label',label:'假別名稱',html:input('label','text','特別休假','maxlength="80"')},
  {name:'effective_from',label:'生效日期',html:input('effective_from','date',today())},
  {name:'yearly_basis',label:'年度規則',html:selectField('yearly_basis',
    '<option value="calendar">曆年制</option><option value="anniversary">到職週年制</option>')},
  {name:'balance_required',label:'是否須有核定額度',html:selectField('balance_required',
    '<option value="true">須有額度並扣除待審</option><option value="false">不強制核定額度</option>')},
  {name:'carryover_hours',label:'企業核定結轉時數',html:input('carryover_hours','number','0','min="0" max="4000" step="0.5"')},
  {name:'approval_levels',label:'簽核層數',html:selectField('approval_levels',
    '<option value="1">單層</option>'+(app.mode==='demo'?'':'<option value="2">兩層（不同主管）</option><option value="3">三層（不同主管）</option>'))},
  {name:'requires_document',label:'證明文件',html:selectField('requires_document',
    '<option value="false">不要求</option><option value="true">須提供證明文件（尚需附件開通）</option>')},
  {name:'is_active',label:'規則狀態',html:selectField('is_active',
    '<option value="true">啟用</option><option value="false">停用</option>')}
 ],'儲存規則版本');
}
function showLeaveGrantForm(){
 if(!(app.mode==='demo'||['owner','hr'].includes(role())))throw Error('只有企業負責人或人資可以核定額度');
 const policies=currentLeavePolicies();
 const select=policies.map(p=>'<option value="'+esc(p.leave_kind)+'">'+esc(p.label)+'</option>').join('')
  ||'<option value="annual">特別休假</option>';
 showExtraForm('核定員工假期時數','leave_grant',[
  {name:'member_id',label:'員工',html:memberFilter(getSelected())},
  {name:'leave_kind',label:'假別',html:selectField('leave_kind',select)},
  {name:'year',label:'所屬年度／週年期起始年度',html:input('year','number',today().slice(0,4),'min="2000" max="2150"')},
  {name:'hours',label:'核定時數',html:input('hours','number','8','min="0" max="4000" step="0.5"')}
 ],'儲存員工額度');
}
/* HR-LVE-04: query the authoritative leave ledger for a selected policy day.
 * This is a recalculation from current records, not a stored past-day snapshot. */
let wfLeaveBalanceView=null;
function wfLeaveBalanceScope(){
 return [wfWorkspaceScope(),app.tab,role()].join('|');
}
function wfLeaveBalanceMembers(){
 const own=role()==='employee';
 return (app.data?.members||[]).filter(m=>m.tenant_id===app.tenantId&&
  (!own||(m.user_id===app.user?.id&&m.status==='active')));
}
function wfLeaveBalanceForm(selected){
 const members=wfLeaveBalanceMembers(),scope=wfLeaveBalanceScope();
 const previous=wfLeaveBalanceView?.scope===scope?wfLeaveBalanceView:null;
 const member=members.some(m=>m.id===previous?.member)?previous.member:
  members.some(m=>m.id===selected)?selected:members[0]?.id||'';
 return {members,member,on:previous?.on??today(),previous};
}
function wfValidateLeaveBalances(rows,on){
 const hours=['granted_hours','carryover_hours','approved_hours','pending_hours','remaining_hours'];
 const id=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/i.test(x);
 const day=x=>typeof x==='string'&&wfValidWeeklyDate(x);
 if(!Array.isArray(rows)||rows.some(r=>!id(r?.policy_id)||typeof r.kind!=='string'||!r.kind||
  typeof r.label!=='string'||!r.label||!['calendar','anniversary'].includes(r.yearly_basis)||
  !day(r.starts_on)||!day(r.ends_before)||r.starts_on>on||r.ends_before<=on||
  r.year!==Number(r.starts_on.slice(0,4))||hours.some(k=>typeof r[k]!=='number'||!Number.isFinite(r[k])||r[k]<0))||
  new Set(rows.map(r=>r.kind)).size!==rows.length)
  throw Error('伺服器回傳的假額期間或時數無法確認，請重新查詢');
 return rows;
}
function wfLeaveBalanceContent(form){
 const {member,on,previous}=form,data=app.data;
 if(!member)return '<p class="muted">目前沒有可查詢的員工。</p>';
 const valid=previous?.data===data&&previous.member===member&&previous.on===on;
 if(valid&&previous.status==='loading')return '<p class="muted">正在查詢假別生效版本與額度…</p>';
 if(valid&&previous.status==='error')return '<p class="muted">'+esc(previous.error)+'</p>';
 let rows=valid&&previous.status==='ready'?previous.rows:null;
 if(!previous&&data?.leaveBalanceOn===on&&Array.isArray(data.leaveBalances?.[member])){
  try{rows=wfValidateLeaveBalances(data.leaveBalances[member],on);}
  catch(error){return '<p class="muted">'+esc(error.message)+'</p>';}
 }
 if(!rows)return '<p class="muted">請依所選員工與日期查詢，未顯示上一次的額度。</p>';
 const note='<p class="muted">依 '+esc(on)+' 適用的假別版本與目前紀錄計算；不是當時保存的快照，也不代表法定或核薪結果。</p>';
 if(!rows.length)return note+'<p class="muted">這個日期沒有可顯示的生效假別。</p>';
 const time=n=>new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(n)+' 小時';
 return note+rows.map(r=>{
  const policy=(data?.leavePolicies||[]).find(p=>p.id===r.policy_id&&p.leave_kind===r.kind&&
   wfValidWeeklyDate(p.effective_from)&&p.effective_from<=on);
  return '<div class="bar-row"><span>'+esc(r.label)+' · '+esc(r.yearly_basis==='anniversary'?'週年制':'曆年制')+
   '</span><strong>可用 '+esc(time(r.remaining_hours))+'</strong></div>'+
   '<p>'+esc(r.starts_on+' ～ '+dayAdd(r.ends_before,-1))+'</p>'+
   (policy?'<p class="muted">適用假別版本自 '+esc(policy.effective_from)+' 生效</p>':'')+
   '<p class="muted">核定 '+esc(time(r.granted_hours))+'、結轉 '+esc(time(r.carryover_hours))+
   '、已核准 '+esc(time(r.approved_hours))+'、待審保留 '+esc(time(r.pending_hours))+'</p>';
 }).join('');
}
function wfLeaveBalancePanel(selected){
 const f=wfLeaveBalanceForm(selected);
 return '<div class="toolbar"><div class="field"><label for="balanceMember">查詢員工</label>'+
  '<select id="balanceMember">'+options(f.members,m=>m.display_name,f.member)+'</select></div>'+
  '<div class="field"><label for="wfBalanceDate">依日期查詢假額期間（台灣）</label>'+
  '<input id="wfBalanceDate" type="date" value="'+esc(f.on)+'"></div>'+
  '<button type="button" class="btn" data-extra="lookupLeaveBalance" '+(f.member?'':'disabled')+'>查詢額度期間</button></div>'+
  '<div id="wfBalanceOutput" aria-live="polite">'+wfLeaveBalanceContent(f)+'</div>';
}
function wfRenderLeaveBalanceOutput(){
 const output=$('wfBalanceOutput');
 if(output)output.innerHTML=wfLeaveBalanceContent(wfLeaveBalanceForm($('balanceMember')?.value));
}
function wfEditLeaveBalance(){
 if(app.mode!=='real'||app.tab!=='requests'||!$('wfBalanceOutput'))return;
 wfLeaveBalanceView={scope:wfLeaveBalanceScope(),data:app.data,member:$('balanceMember')?.value,
  on:$('wfBalanceDate')?.value,status:'edited'};
 wfRenderLeaveBalanceOutput();
}
async function refreshLeaveMemberBalance(id,on){
 if(app.mode!=='real'||app.tab!=='requests'||!app.token||!app.tenantId||
    !wfLeaveBalanceMembers().some(m=>m.id===id))throw Error('無法確認這位員工的查詢範圍');
 if(!wfValidWeeklyDate(on))throw Error('請選擇有效的額度查詢日期');
 const scope=wfLeaveBalanceScope(),data=app.data,tenant=app.tenantId;
 if(wfLeaveBalanceView?.scope===scope&&wfLeaveBalanceView.data===data&&wfLeaveBalanceView.member===id&&
    wfLeaveBalanceView.on===on&&wfLeaveBalanceView.status==='loading')return;
 const work={scope,data,member:id,on,status:'loading'};
 wfLeaveBalanceView=work;wfRenderLeaveBalanceOutput();
 const current=()=>wfLeaveBalanceView===work&&scope===wfLeaveBalanceScope()&&data===app.data;
 try{
  const rows=await call('/rest/v1/rpc/wm_leave_balances','POST',
   {p_tenant:tenant,p_member:id,p_on:on},app.token);
  if(!current())return;
  work.rows=wfValidateLeaveBalances(rows,on);work.status='ready';
 }catch(error){
  if(!current())return;
  work.error=error.message||'無法查詢假額期間，請重試';work.status='error';
 }
 if(current())wfRenderLeaveBalanceOutput();
}
for(const event of ['input','change'])$('appContent').addEventListener(event,e=>{
 if(['balanceMember','wfBalanceDate'].includes(e.target?.id))wfEditLeaveBalance();
});
const previousStageApprovals=approvals;
approvals=function(){
 previousStageApprovals();
 const steps=app.data?.requestStages||[];
 const list=(app.data?.requests||[]).filter(x=>x.status==='pending'&&x.kind==='leave');
 const rows=list.map(r=>{
  const version=(app.data.leavePolicies||[]).find(p=>p.id===r.leave_policy_id);
  const required=Number(version?.approval_levels||1);
  const completed=steps.filter(x=>x.request_id===r.id).length;
  return tr([personLabel(r.member_id),esc(kind(r.leave_kind)),
   esc(completed)+' / '+esc(required)]);
 });
 if(list.length)$('appContent').insertAdjacentHTML('beforeend',
  panel('多層請假簽核進度',table(['申請員工','假別','已完成／需要'],rows)));
};
document.addEventListener('click',e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-extra]');if(!b)return;
 try{
  if(b.dataset.extra==='lookupLeaveBalance')void refreshLeaveMemberBalance($('balanceMember')?.value,$('wfBalanceDate')?.value)
   .catch(error=>banner(error.message,true));
  else if(b.dataset.extra==='newLeavePolicy')showLeavePolicyForm();
  else if(b.dataset.extra==='newLeaveGrant')showLeaveGrantForm();
 }catch(err){banner(err.message,true);}
});


/* PRD HR-LVE: display configured custom leave names without changing statuses. */
const oldLeaveKind=kind;
kind=function(v){
 if(typeof v!=='string')return oldLeaveKind(v);
 const current=(app.data?.leavePolicies||[]).filter(p=>p.leave_kind===v)
   .sort((a,b)=>b.effective_from.localeCompare(a.effective_from))[0];
 return current?.label||oldLeaveKind(v);
};



/* PRD HR-ATT-05/08: server-produced anomalies, resolution SLA and rules. */
TABS.anomalies=['出勤異常','檢查已完成班別的遲到、早退與缺卡；主管追蹤異常與補卡原因。'];
document.querySelector('#nav').insertAdjacentHTML('beforeend',
 '<button type="button" data-tab="anomalies"><span>!</span> 出勤異常</button>');
extraNames.add('attendance_scan');extraNames.add('attendance_resolve');extraNames.add('attendance_rule');
app.anomalyFrom=dayAdd(today(),-7);
app.anomalyThrough=today();
const anomalyTitles={missing_in:'缺上班卡',missing_out:'缺下班卡',late:'遲到',early:'早退'};
const wfMissingPunchTypes={missing_in:'漏上班卡',missing_out:'漏下班卡'};
let wfMissingCorrectionPending=null;
let wfAttendanceCaseSearch=null,wfAttendanceCaseForm=null;
function wfAttendanceCaseDates(from,through){
 const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&dayAdd(d,0)===d;
 if(!valid(from)||!valid(through)||through<from||through>dayAdd(from,30))
  throw Error('請選擇正確的起訖，單次最多 31 天');
 return {begin:new Date(from+'T00:00:00+08:00').toISOString(),end:new Date(dayAdd(through,1)+'T00:00:00+08:00').toISOString()};
}
function wfAttendanceCaseKey(){
 return [wfWorkspaceScope(),app.tab,role(),app.anomalyFrom,app.anomalyThrough].join('|');
}
function wfAttendanceResult(){
 const result=wfAttendanceCaseSearch;
 return result?.key===wfAttendanceCaseKey()&&result.data===app.data?result:null;
}
function wfAttendanceCaseItems(){
 return app.mode==='demo'?(app.data?.attendanceCases||[]):(wfAttendanceResult()?.rows||[]);
}
async function wfLoadAttendanceCases(){
 const result={key:wfAttendanceCaseKey(),data:app.data,rows:null,error:null};
 if(app.mode!=='real'||app.tab!=='anomalies'||!app.user?.id||!app.token||!app.tenantId||!app.data)return;
 wfAttendanceCaseSearch=result;
 const tenant=app.tenantId,user=app.user.id,acting=role();
 const current=()=>wfAttendanceResult()===result;
 const check=()=>{if(!current())throw Error('異常查詢範圍已變更');};
 render();
 try{
  const {begin,end}=wfAttendanceCaseDates(app.anomalyFrom,app.anomalyThrough);
  const own=await wfVerifyScopedScheduleRole(tenant,user,acting,check,'出勤異常');
  const params=new URLSearchParams({tenant_id:'eq.'+tenant,'shift.tenant_id':'eq.'+tenant,
   'shift.and':'(starts_at.gte.'+begin+',starts_at.lt.'+end+')'});
  if(acting==='employee')params.set('member_id','eq.'+own.id);
  const columns='id,tenant_id,member_id,shift_id,kind,status,expected_at,observed_at,deviation_minutes,due_at,resolution_note,shift:wm_shifts!inner(id,tenant_id,member_id,branch_id,starts_at)';
  const endpoint='/rest/v1/wm_attendance_anomalies?select=id,shift:wm_shifts!inner(id)&'+params;
  const count=await call(endpoint,'HEAD',null,app.token);check();
  if(!Number.isSafeInteger(count)||count<0||count>4000)throw Error('無法確認完整案件；請縮小日期範圍');
  const rows=await wfHistoryPages('wm_attendance_anomalies',columns,params.toString(),count,
   async(table,q)=>{check();const part=await query(table,q);check();return part;});
  const finalCount=await call(endpoint,'HEAD',null,app.token);check();
  if(finalCount!==count||rows.some(x=>x.tenant_id!==tenant||(acting==='employee'&&x.member_id!==own.id)||
    !x.shift||x.shift.id!==x.shift_id||x.shift.tenant_id!==tenant||x.shift.member_id!==x.member_id||
    !Number.isFinite(Date.parse(x.shift.starts_at))||Date.parse(x.shift.starts_at)<Date.parse(begin)||Date.parse(x.shift.starts_at)>=Date.parse(end)))
   throw Error('案件範圍或筆數有變動，請重新查詢');
  const confirmed=await wfVerifyScopedScheduleRole(tenant,user,acting,check,'出勤異常');
  if(confirmed.id!==own.id)throw Error('出勤異常查閱身分已變更，請重新查詢');
  result.rows=rows.sort((a,b)=>Date.parse(b.expected_at)-Date.parse(a.expected_at)||a.id.localeCompare(b.id));
 }catch(err){if(current())result.error=err.message;}
 if(current())render();
}
function wfOwnMissingAnomaly(id){
 if(app.tab!=='anomalies'||app.mode!=='real'||!app.token||!app.user?.id||role()!=='employee'||
   !/^[a-f0-9-]{36}$/i.test(id||''))return null;
 const row=wfAttendanceCaseItems().find(x=>x.id===id&&x.tenant_id===app.tenantId&&x.status==='open'&&
  Object.hasOwn(wfMissingPunchTypes,x.kind)&&!/[^a-f0-9-]/i.test(x.shift_id||'')&&x.shift_id?.length===36);
 if(!row||!app.data.members?.some(m=>m.id===row.member_id&&m.tenant_id===app.tenantId&&m.user_id===app.user.id&&
   m.role==='employee'&&m.status==='active'))return null;
 const shift=(app.data.shifts||[]).find(s=>s.id===row.shift_id);
 return shift&&shift.status!=='published'?null:row;
}
async function wfOpenOwnMissingCorrection(id){
 const cached=wfOwnMissingAnomaly(id);
 if(!cached)throw Error('只能從本人的待確認缺卡開啟補卡');
 const data=app.data,scope=wfWorkspaceScope(),tenant=app.tenantId,user=app.user.id,attempt={id};
 wfMissingCorrectionPending=attempt;
 const check=()=>{
  if(wfMissingCorrectionPending!==attempt||data!==app.data||scope!==wfWorkspaceScope()||wfOwnMissingAnomaly(id)!==cached)
   throw Error('異常或登入範圍已變更，請重新查閱');
 };
 const verify=()=>wfVerifyScopedScheduleRole(tenant,user,'employee',check,'本人補卡');
 const own=await verify();
 if(own.id!==cached.member_id)throw Error('只能從本人的待確認缺卡開啟補卡');
 const read=async(table,filters)=>{
  check();const q=new URLSearchParams({...filters,tenant_id:'eq.'+tenant,member_id:'eq.'+own.id,limit:'2'});
  const rows=await query(table,q.toString());check();
  const row=Array.isArray(rows)&&rows.length===1?rows[0]:null;
  if(!row||row.tenant_id!==tenant||row.member_id!==own.id)throw Error('無法確認本人的這筆異常或班次');
  return row;
 };
 const verifyEvent=async()=>{
  const r=await read('wm_attendance_anomalies',{select:'id,tenant_id,member_id,shift_id,kind,status,expected_at',
   id:'eq.'+id,status:'eq.open',kind:'eq.'+cached.kind});
  if(r.id!==id||r.shift_id!==cached.shift_id||r.kind!==cached.kind||r.status!=='open'||!Number.isFinite(Date.parse(r.expected_at))||
    Date.parse(r.expected_at)!==Date.parse(cached.expected_at))throw Error('缺卡已變更，請先更新清單');
  return r;
 };
 const event=await verifyEvent();
 const [shift,again,confirmed]=await Promise.all([
  read('wm_shifts',{select:'id,tenant_id,member_id,status',id:'eq.'+event.shift_id,status:'eq.published'}),
  verifyEvent(),verify()
 ]);
 if(shift.id!==event.shift_id||shift.status!=='published'||confirmed.id!==own.id||
   Date.parse(again.expected_at)!==Date.parse(event.expected_at))throw Error('無法確認這筆班次仍可補卡');
 check();
 if($('overlay')?.hidden===false)throw Error('請先關閉目前的表單');
 showRequest('correction',{member:own.id,type:wfMissingPunchTypes[event.kind],day:taiDay(event.expected_at)});
}
function renderAttendanceCases(){
 heading(manager()?'<button class="btn primary" data-extra="scanAttendance">重新掃描異常</button>':'');
 const d=app.data||{},items=wfAttendanceCaseItems(),rule=d.attendanceRules||{},
  search=app.mode==='real'?wfAttendanceResult():null;
 const me=app.mode==='real'&&!manager()?
   items.filter(x=>person(x.member_id)?.user_id===app.user?.id):items;
 const opened=me.filter(x=>x.status==='open');
 const rows=me.map(x=>tr([
  personLabel(x.member_id),esc(branch(app.mode==='real'?x.shift?.branch_id:person(x.member_id)?.branch_id)?.name||'—'),
  esc(anomalyTitles[x.kind]||x.kind),taiStamp(x.expected_at),
  x.observed_at?taiStamp(x.observed_at):'未找到有效打卡',
  x.deviation_minutes?esc(x.deviation_minutes)+' 分鐘':'—',
  x.status==='open'?'<span class="chip pending">待確認</span>':'<span class="chip approved">已結案</span>',
  wfOwnMissingAnomaly(x.id)?'<button type="button" class="btn small" data-extra="anomalyOwnCorrection" data-id="'+esc(x.id)+'">提出本人補卡</button>':
  x.status==='open'&&manager()?'<button type="button" class="btn small" data-extra="anomalyResolve" data-id="'+esc(x.id)+'">結案</button>':
   '<span class="muted">'+esc(x.resolution_note||'—')+'</span>'
 ]));
 const controls=(manager()||app.mode==='real')?'<div class="toolbar"><div class="field"><label for="anomalyFrom">班次起日（台灣）</label>'+
  '<input type="date" id="anomalyFrom" class="filter" value="'+esc(app.anomalyFrom)+'"></div>'+
  '<div class="field"><label for="anomalyThrough">班次迄日（台灣）</label><input type="date" id="anomalyThrough" class="filter" value="'+esc(app.anomalyThrough)+'"></div>'+
  (app.mode==='real'?'<button class="btn" data-extra="lookupAttendance">查詢異常</button>':'')+
  (manager()?'<button class="btn" data-extra="scanAttendance">掃描已完成班次</button>':'')+'</div>':'';
 const ready=app.mode!=='real'||Array.isArray(search?.rows);
 const detail=ready?table(['員工','分店','種類','應到時間','觀察時間','偏差','狀態','處理'],rows):
  '<p role="status" class="notice">'+esc(search?.error||(!search?'請選日期後查詢異常':'正在查詢可存取的異常…'))+'</p>';
 const period=app.mode==='real'?'僅限目前可見期間':'僅限目前展示資料';
 $('appContent').innerHTML=(ready?'<div class="cards">'+stat('待處理異常',opened.length,period)+
  stat('已結案',me.filter(x=>x.status==='resolved').length,period)+
  stat('逾期未處理',opened.filter(x=>new Date(x.due_at)<new Date()).length,'以設定 SLA 計算')+'</div>':'')+
  panel('出勤異常清單',controls+detail)+
  panel('企業異常判定設定',
   '<p>容許時間：'+esc(rule.grace_minutes??5)+' 分鐘；處理期限：'+esc(rule.anomaly_sla_hours??48)+
   ' 小時；提醒靜音時段：'+esc(rule.quiet_from||'22:00')+'–'+esc(rule.quiet_until||'08:00')+'</p>'+
   '<div class="notice">異常只比對原始打卡與已發布班表，不會修改打卡、判定法定加班或自動扣薪。已核准且涵蓋整班的請假不列缺卡。</div>',
   app.mode==='real'&&['owner','hr'].includes(role())?'<button class="btn small" data-extra="anomalyRule">設定出勤規則</button>':'')+
  (manager()?'<p class="muted">掃描以伺服器時間判斷已結束的班次，單次最多 31 天。重掃不會重複建立同一異常。</p>':'');
}
const prevRenderForAnomalies=render;
render=function(){
 prevRenderForAnomalies();
 if(app.data&&app.tab==='anomalies'){
  renderAttendanceCases();
  if(app.mode==='real'&&!wfAttendanceResult()){
   const key=wfAttendanceCaseKey(),data=app.data;
   queueMicrotask(()=>{if(!wfAttendanceResult()&&data===app.data&&key===wfAttendanceCaseKey())void wfLoadAttendanceCases();});
  }
 }
};
function showAnomalyResolve(id){
 const item=wfAttendanceCaseItems().find(x=>x.id===id&&x.status==='open');
 if(app.tab!=='anomalies'||!manager()||!item)throw Error('找不到仍可結案的異常案件');
 wfAttendanceCaseForm={result:wfAttendanceResult(),id};
 showExtraForm('結案：'+(anomalyTitles[item.kind]||item.kind),'attendance_resolve',[
  {name:'id',label:'異常識別碼',html:'<input id="id" name="id" value="'+esc(id)+'" readonly>'},
  {name:'note',label:'結案理由／補卡處理結果',wide:true,
   html:'<textarea id="note" name="note" minlength="3" maxlength="500" required></textarea>'}
 ],'確認結案');
}
function showAnomalyRule(){
 if(app.mode!=='real'||!['owner','hr'].includes(role()))throw Error('僅企業負責人或人資可以設定');
 const a=app.data.attendanceRules||{};
 showExtraForm('出勤異常偵測規則','attendance_rule',[
  {name:'grace_minutes',label:'遲到／早退容許分鐘',html:input('grace_minutes','number',a.grace_minutes??5,'min="0" max="120"')},
  {name:'anomaly_sla_hours',label:'案件處理期限（小時）',html:input('anomaly_sla_hours','number',a.anomaly_sla_hours??48,'min="1" max="720"')},
  {name:'quiet_from',label:'通知靜音開始',html:input('quiet_from','time',a.quiet_from||'22:00')},
  {name:'quiet_until',label:'通知靜音結束',html:input('quiet_until','time',a.quiet_until||'08:00')}
 ],'儲存出勤規則');
}
$('appContent').addEventListener('change',e=>{
 if(!['anomalyFrom','anomalyThrough'].includes(e.target.id))return;
 app[e.target.id]=e.target.value;
 wfAttendanceCaseSearch=null;wfAttendanceCaseForm=null;wfMissingCorrectionPending=null;
 renderAttendanceCases();
});
document.addEventListener('click',async e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-extra]');if(!b)return;
 try{
  if(b.dataset.extra==='scanAttendance'){
   if(!manager())throw Error('只有主管可掃描出勤異常');
   const from=app.anomalyFrom,through=app.anomalyThrough,key=wfAttendanceCaseKey();
   wfAttendanceCaseDates(from,through);
   const result=await action('attendance_scan',{from,through});
   if(key!==wfAttendanceCaseKey())return;
   if(app.mode==='real')await wfLoadAttendanceCases();
   if(key!==wfAttendanceCaseKey())return;
   banner('已完成 '+(result?.checked_shifts??0)+' 個班別檢查，新增 '+(result?.created_anomalies??0)+' 件異常');
  }
  else if(b.dataset.extra==='lookupAttendance')await wfLoadAttendanceCases();
  else if(b.dataset.extra==='anomalyOwnCorrection')await wfOpenOwnMissingCorrection(b.dataset.id);
  else if(b.dataset.extra==='anomalyResolve')showAnomalyResolve(b.dataset.id);
  else if(b.dataset.extra==='anomalyRule')showAnomalyRule();
 }catch(error){banner(error.message,true);}
});



/* HR-LVE-07: verified-identity private evidence files for formally authenticated companies only. */
const beforeRequestDocs=requests;
requests=function(){
 beforeRequestDocs();
 const d=app.data||{},canUpload=app.mode==='real'&&!!app.token;
 let rows=(d.requests||[]).filter(x=>['leave','correction','overtime'].includes(x.kind)).slice(0,50).map(r=>{
  const docs=(d.requestDocs||[]).filter(x=>x.request_id===r.id);
  const isOwn=person(r.member_id)?.user_id===app.user?.id;
  const pending=r.status==='pending';
  const current=(d.leavePolicies||[]).find(p=>p.id===r.leave_policy_id);
  const proofRequired=r.kind==='leave'&&current?.requires_document;
  return tr([
   personLabel(r.member_id),esc(kind(r.kind))+(r.kind==='leave'?' · '+esc(kind(r.leave_kind)):''),
   status(r.status)+(proofRequired?'<span class="chip pending">須證明</span>':''),
   esc(docs.length)+' 件',
   '<div class="flex">'+
    (canUpload&&pending&&(isOwn||manager())?'<button type="button" class="btn small" data-extra="evidenceUpload" data-id="'+esc(r.id)+'">新增附件</button>':'')+
    docs.map(x=>'<button type="button" class="btn small" data-extra="evidenceDownload" data-id="'+esc(x.id)+'">'+esc(x.filename)+'</button>').join('')+
   '</div>'
  ]);
 });
 $('appContent').insertAdjacentHTML('beforeend',
  panel('申請證明附件（私人檔案）',
   '<div class="notice">僅正式企業模式可上傳，PDF／PNG／JPEG，單一檔案最多 5 MB，每份待審申請最多 5 份。附件限本人及有權限的主管查看；原始檔案不會公開到 Demo 或 GitHub。</div>'+
   table(['員工','申請項目','狀態','附件數','操作'],rows)));
};
function showEvidenceUploader(id){
 if(app.mode!=='real'||!app.token)throw Error('上傳證明請先登入正式企業');
 const item=(app.data?.requests||[]).find(x=>x.id===id);
 if(!item||item.status!=='pending')throw Error('只有待審申請可以上傳文件');
 const owner=person(item.member_id)?.user_id===app.user?.id;
 if(!owner&&!manager())throw Error('沒有權限存取此申請');
 openModal('新增請假／補卡證明附件',
  '<div class="notice">證明文件可能包含健康或個人資訊，僅限申請者及具備審核權限的人員查看。請勿上傳不必要的個資。</div>'+
  '<input type="hidden" id="evidenceRequestId" value="'+esc(id)+'">'+
  '<div class="field"><label for="evidenceFile">選擇 PDF／PNG／JPG（最大 5 MB）</label>'+
  '<input id="evidenceFile" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"></div>'+
  '<div class="modal-actions"><button type="button" class="btn primary" data-extra="evidenceUploadSubmit">上傳到企業私人空間</button></div>');
}
async function uploadEvidence(){
 const {tenantId,token,user}=app;
 if(app.mode!=='real'||!token||!tenantId||!user?.id)throw Error('需要企業登入');
 if(app.busy)throw Error('正在執行其他操作，請重新嘗試');
 const input=$('evidenceFile'),file=input?.files?.[0],requestId=$('evidenceRequestId')?.value;
 if(!file||!requestId)throw Error('請選擇證明檔案');
 const types={'application/pdf':'.pdf','image/png':'.png','image/jpeg':'.jpg'};
 const ext=types[file.type];
 if(!ext||file.size<1||file.size>5242880)throw Error('檔案必須是 PDF、PNG 或 JPG，大小不超過 5 MB');
 const r=(app.data?.requests||[]).find(x=>x.id===requestId);
 if(!r||r.status!=='pending')throw Error('這份申請已不接受新增附件');
 const existing=(app.data?.requestDocs||[]).filter(x=>x.request_id===requestId).length;
 if(existing>=5)throw Error('這份申請已達 5 份附件上限');
 const scope=wfWorkspaceScope(),authGeneration=wfAuthGeneration,actor=user.id;
 const sameSession=()=>authGeneration===wfAuthGeneration&&app.mode==='real'&&app.user?.id===actor&&!!app.token;
 const storagePath=tenantId+'/'+requestId+'/'+crypto.randomUUID()+ext;
 const metadata={tenant_id:tenantId,request_id:requestId,storage_path:storagePath,
  filename:file.name.slice(0,180),mime_type:file.type,byte_size:file.size,uploaded_by:actor};
 let refreshed=false;
 app.busy=true;
 try{
  const response=await fetch(API+'/storage/v1/object/wm-private-evidence/'+storagePath,{
   method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+token,
    'Content-Type':file.type,'x-upsert':'false'},body:file,cache:'no-store'});
  if(!sameSession())throw Error('登入身分已變更，請回原企業確認附件狀態');
  if(!response.ok){
   const detail=await response.json().catch(()=>null);
   throw Error(detail?.message||detail?.error||'私人附件上傳失敗 ('+response.status+')');
  }
  // The storage write already started under this actor. Finish only its original metadata.
  await call('/rest/v1/wm_request_documents','POST',metadata,app.token);
 }catch(error){
  if(!sameSession())throw Error('登入身分已變更，請回原企業確認附件狀態');
  if(scope!==wfWorkspaceScope())throw Error('企業已變更，請回原企業確認附件狀態');
  throw error;
 }finally{
  app.busy=false;
  if(app.reloadQueued||scope!==wfWorkspaceScope()){
   app.reloadQueued=false;
   refreshed=true;
   await reload(true);
  }
 }
 if(scope!==wfWorkspaceScope())return;
 if($('evidenceFile')===input)closeModal();
 if(!refreshed)await reload(true);
 if(scope===wfWorkspaceScope())banner('已儲存私人附件並綁定申請單');
}
async function downloadEvidence(id){
 if(app.mode!=='real'||!app.token)throw Error('需要企業登入');
 const record=(app.data?.requestDocs||[]).find(x=>x.id===id);
 if(!record)throw Error('找不到本企業授權的文件');
 const scope=wfWorkspaceScope();
 const assertScope=()=>{
  if(scope!==wfWorkspaceScope())throw Error('企業或登入身分已變更，已取消附件下載');
 };
 let response,blob;
 try{
  response=await fetch(API+'/storage/v1/object/authenticated/wm-private-evidence/'+record.storage_path,{
   method:'GET',headers:{apikey:KEY,Authorization:'Bearer '+app.token},cache:'no-store'});
 }finally{assertScope();}
 if(!response.ok)throw Error('沒有檔案權限或文件已不存在 ('+response.status+')');
 try{blob=await response.blob();}
 finally{assertScope();}
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=record.filename;a.rel='noopener';document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),5000);
}
document.addEventListener('click',async e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-extra]');if(!b)return;
 try{
  if(b.dataset.extra==='evidenceUpload')showEvidenceUploader(b.dataset.id);
  if(b.dataset.extra==='evidenceDownload')await downloadEvidence(b.dataset.id);
 }catch(error){banner(error.message,true);}
});
$('overlay').addEventListener('click',async e=>{
 const b=e.target.closest('[data-extra]');if(!b)return;
 if(b.dataset.extra==='evidenceUploadSubmit'){
  b.disabled=true;
  try{await uploadEvidence();}catch(error){banner(error.message,true);}
  finally{b.disabled=false;}
 }
});



/* HR-SCH-02: time editing, templates, day/week/month calendar and export. */
extraNames.add('shift_move');
app.scheduleView='week';
const baseShiftForm=showShift;
showShift=function(){
 baseShiftForm();
 const form=$('overlay')?.querySelector('form[data-form="shift"]');
 if(!form)return;
 const templates=app.data?.templates||[];
 if(templates.length)form.insertAdjacentHTML('afterbegin',
  '<div class="field wide"><label for="shiftTemplate">套用班型範本</label>'+
  '<select id="shiftTemplate"><option value="">自訂</option>'+
  templates.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+'</option>').join('')+'</select></div>');
};
$('overlay').addEventListener('change',e=>{
 if(e.target.id!=='shiftTemplate')return;
 const t=(app.data?.templates||[]).find(x=>x.id===e.target.value);
 if(!t)return;
 const form=e.target.closest('form[data-form="shift"]');
 const start=form?.elements.namedItem('starts_at'),end=form?.elements.namedItem('ends_at');
 if(!start||!end)return;
 // Prefer the day already edited in this form; an empty field falls back to its opening day.
 const date=start.value.slice(0,10)||form.dataset.defaultStartDay;
 const startTime=String(t.starts_local).slice(0,5),endTime=String(t.ends_local).slice(0,5);
 start.value=date+'T'+startTime;
 end.value=(endTime<=startTime?dayAdd(date,1):date)+'T'+endTime;
});
const oldShiftActions=rowButtons;
rowButtons=function(id,mode){
 const current=oldShiftActions(id,mode);
 if(!manager())return current;
 return current+'<button class="btn small" data-extra="moveShift" data-id="'+esc(id)+'">改期</button>'+
  (wfCurrentAuditShift(id)?'<button class="btn small" data-extra="shiftAudit" data-id="'+esc(id)+'">異動明細</button>':'');
};
// Show only the already recorded, selected published shift's date changes or swaps.
function wfCanSeeShiftAudit(){
 return app.mode==='real'&&!!app.token&&!!app.user?.id&&app.tab==='schedule'&&['owner','hr'].includes(role());
}
function wfCurrentAuditShift(id){
 if(!wfCanSeeShiftAudit()||!/^[a-f0-9-]{36}$/i.test(id||''))return null;
 return calendarRows().find(s=>s.id===id&&s.tenant_id===app.tenantId&&s.status==='published')||null;
}
async function wfReadShiftAudit(id,stillOpen=()=>true){
 const shift=wfCurrentAuditShift(id);
 if(!shift)throw Error('只能查詢目前排班中已發布的班次（限負責人／人資）');
 const scope=wfWorkspaceScope(),tenant=app.tenantId,own=app.user.id,snapshot=app.data,date=app.date,view=app.scheduleView;
 const version=shift.updated_at;
 const check=()=>{
  if(!stillOpen()||scope!==wfWorkspaceScope()||snapshot!==app.data||date!==app.date||view!==app.scheduleView||
     shift!==wfCurrentAuditShift(id)||version!==shift.updated_at)
   throw Error('排班或登入範圍已變更，請重新查詢異動');
 };
 const verifyRole=async()=>{
  check();
  const filters=new URLSearchParams({select:'tenant_id,user_id,role,status',
   tenant_id:'eq.'+tenant,user_id:'eq.'+own,status:'eq.active',limit:'2'});
  const rows=await query('wm_members',filters.toString());check();
  if(!Array.isArray(rows)||rows.length!==1||rows[0].tenant_id!==tenant||rows[0].user_id!==own||
     rows[0].status!=='active'||!['owner','hr'].includes(rows[0].role))
   throw Error('無法確認負責人或人資的查閱權限');
 };
 await verifyRole();
 const moves=await wfReadTenantKeyset('wm_audit',{
  select:'id,tenant_id,target_type,target_id,action,at,old_start:details->>old_start,old_end:details->>old_end,new_start:details->>new_start,new_end:details->>new_end',
  action:'eq.shift_time_moved',target_type:'eq.shift',target_id:'eq.'+id
 },tenant,check);
 const swaps=await wfReadTenantKeyset('wm_shift_revisions',{
  select:'id,tenant_id,shift_id,old_member_id,new_member_id,changed_at',shift_id:'eq.'+id
 },tenant,check);
 await verifyRole();check();
 const validDate=t=>typeof t==='string'&&Number.isFinite(Date.parse(t));
 const span=(start,end)=>taiStamp(start)+' ～ '+taiStamp(end);
 const memberName=id=>(snapshot.members||[]).find(m=>m.tenant_id===tenant&&m.id===id)?.display_name||'目前名冊未列此員工';
 const result=[];
 for(const r of moves){
  if(r.target_id!==id||r.target_type!=='shift'||r.action!=='shift_time_moved'||
     ![r.at,r.old_start,r.old_end,r.new_start,r.new_end].every(validDate)||
     Date.parse(r.old_end)<=Date.parse(r.old_start)||Date.parse(r.new_end)<=Date.parse(r.new_start))
   throw Error('班次改期紀錄不完整，未顯示部分結果');
  result.push({event:'改期',when:r.at,old:span(r.old_start,r.old_end),next:span(r.new_start,r.new_end)});
 }
 for(const r of swaps){
  if(r.shift_id!==id||!r.old_member_id||!r.new_member_id||!validDate(r.changed_at))
   throw Error('班次換班紀錄不完整，未顯示部分結果');
  result.push({event:'換班分配變更',when:r.changed_at,old:memberName(r.old_member_id),next:memberName(r.new_member_id)});
 }
 return result.sort((a,b)=>Date.parse(b.when)-Date.parse(a.when));
}
async function wfOpenShiftAudit(id){
 const shift=wfCurrentAuditShift(id);
 if(!shift)throw Error('沒有此已發布班次的查閱權限');
 openModal('班次異動明細','<div id="wfShiftAuditBody" role="status">正在查詢這個班次已記錄的改期與換班…</div>');
 const body=$('wfShiftAuditBody'),scope=wfWorkspaceScope();
 const live=()=>body?.isConnected&&$('wfShiftAuditBody')===body&&scope===wfWorkspaceScope();
 try{
  const rows=await wfReadShiftAudit(id,live);
  if(!live())return;
  body.innerHTML='<p class="muted">只列出已記錄的改期與換班分配，姓名顯示目前名冊資料。不代表每次發布或取消都有版本。</p>'+
   (rows.length?table(['異動時間（台灣）','項目','原資料','新資料'],
    rows.map(r=>tr([esc(taiStamp(r.when)),esc(r.event),esc(r.old),esc(r.next)]))):
    '<p>這個班次沒有已記錄的改期或換班分配。</p>');
 }catch(error){if(live())body.textContent=error.message;}
}

function calendarRows(){
 if(wfPeriodCalendarContext())return wfPeriodCalendarCurrent()?.rows||[];
 const all=(app.data?.shifts||[]).filter(x=>['draft','published'].includes(x.status));
 const date=app.date,d=new Date(date+'T12:00:00Z'),monday=dayAdd(date,-((d.getUTCDay()+6)%7));
 return all.filter(s=>{
  const day=taiDay(s.starts_at);
  return app.scheduleView==='day'?day===date:
    app.scheduleView==='month'?day.slice(0,7)===date.slice(0,7):
    day>=monday&&day<=dayAdd(monday,6);
 }).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
}

// Authenticated calendars read the selected period, never the newest-600 home snapshot.
let wfPeriodCalendarState=null;
function wfPeriodCalendarContext(){
 if(app.mode!=='real'||app.tab!=='schedule'||!app.token||!app.user?.id||!app.data)return null;
 const acting=manager()?role():'employee';
 return {acting,key:[wfWorkspaceScope(),app.date,app.scheduleView||'week',acting].join('|'),
  tenant:app.tenantId,user:app.user.id,day:app.date,view:app.scheduleView||'week',snapshot:app.data};
}
function wfPeriodCalendarCurrent(){
 const scope=wfPeriodCalendarContext();
 return scope&&wfPeriodCalendarState?.key===scope.key&&wfPeriodCalendarState.snapshot===scope.snapshot?wfPeriodCalendarState:null;
}
function wfPeriodCalendarNotice(current){
 const label=manager()?'管理範圍內的班次':'已發布班次';
 if(current?.status==='error')return '<p class="notice warning" role="status">無法核對此期間的'+label+'，未顯示假空班表。</p>'+
  '<button type="button" class="btn" data-action="readPeriodCalendar">重新查詢'+(manager()?'管理':'我的')+'班表</button>';
 return '<p class="muted" role="status">正在核對你所選期間的'+label+'…</p>';
}
// Use current active reporting links, not the cached employee list or a tenant-wide
// manager shift query. Only request children of an already-authorized manager/member.
async function wfCalendarTeam(tenant,self,check){
 const ids=new Set([self]),limit=5000;
 let parents=[self];
 for(let depth=0;parents.length&&depth<63;depth++){
  const next=[];
  for(let i=0;i<parents.length;i+=50){
   const chunk=parents.slice(i,i+50);
   const rows=await wfReadTenantKeyset('wm_members',new URLSearchParams({select:'id,tenant_id,reports_to,status',
    status:'eq.active',reports_to:'in.('+chunk.join(',')+')'}),tenant,check,'管理班表',limit);
   for(const r of rows){
    if(r.tenant_id!==tenant||r.status!=='active'||!chunk.includes(r.reports_to)||ids.has(r.id)||ids.size===limit)
     throw Error('管理名冊不完整或有循環，未顯示班表');
    ids.add(r.id);next.push(r.id);
   }
  }
  parents=next;
 }
 return Array.from(ids).sort();
}
async function wfReadPeriodCalendarRows(scope,check){
 const {tenant,user,day,view,acting}=scope,staff=acting==='employee';
 const label=staff?'本人班表':'管理班表';
 const verify=()=>wfVerifyScopedScheduleRole(tenant,user,acting,check,label);
 const self=await verify();check();
 const team=acting==='manager'?await wfCalendarTeam(tenant,self.id,check):null;
 const {from,to}=wfSchedulePeriod(day,view);
 const rows=[];
 const batches=team?Array.from({length:Math.ceil(team.length/50)},(_,i)=>team.slice(i*50,(i+1)*50)):[null];
 for(const batch of batches){
  const q=new URLSearchParams({tenant_id:'eq.'+tenant,status:staff?'eq.published':'in.(draft,published)',
   select:'id,tenant_id,member_id,branch_id,starts_at,ends_at,status'+(staff?'':',updated_at')});
  if(staff)q.set('member_id','eq.'+self.id);
  else if(batch)q.set('member_id','in.('+batch.join(',')+')');
  q.append('starts_at','gte.'+from);q.append('starts_at','lt.'+to);
  const countParams=new URLSearchParams(q);countParams.set('select','id');countParams.set('limit','1');
  const count=async()=>{
   check();const n=await call('/rest/v1/wm_shifts?'+countParams,'HEAD',null,app.token);check();
   if(!Number.isSafeInteger(n)||n<0||n+rows.length>5000)throw Error('無法確認所選期間班表筆數');
   return n;
  };
  const before=await count();
  const part=before?await wfReadTenantKeyset('wm_shifts',q,tenant,check,label):[];
  const after=await count();
  const valid=r=>r.tenant_id===tenant&&(staff?r.member_id===self.id&&r.status==='published':
   ['draft','published'].includes(r.status)&&(!batch||batch.includes(r.member_id))&&
   typeof r.updated_at==='string'&&/^[0-9TZtz:.+\-]+$/.test(r.updated_at)&&Number.isFinite(Date.parse(r.updated_at)))&&
   /^[0-9a-f-]{36}$/i.test(r.id||'')&&/^[0-9a-f-]{36}$/i.test(r.member_id||'')&&typeof r.branch_id==='string'&&
   Number.isFinite(Date.parse(r.starts_at))&&Number.isFinite(Date.parse(r.ends_at))&&
   Date.parse(r.starts_at)>=Date.parse(from)&&Date.parse(r.starts_at)<Date.parse(to)&&Date.parse(r.ends_at)>Date.parse(r.starts_at);
  if(before!==after||part.length!==before||!part.every(valid))throw Error('所選期間的班表不完整或已變更');
  rows.push(...part);
 }
 if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('所選期間的班次出現重複');
 if(team&&team.join()!==(await wfCalendarTeam(tenant,self.id,check)).join())throw Error('管理範圍已變更，請重新查詢班表');
 const confirmed=await verify();check();
 if(confirmed.id!==self.id)throw Error('員工身分已變更，請重新查詢班表');
 return rows.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id));
}
async function wfLoadPeriodCalendar(retry=false){
 const scope=wfPeriodCalendarContext(),current=wfPeriodCalendarCurrent();
 if(!scope||current?.status==='loading'||(current&&!retry))return;
 const work={...scope,status:'loading',rows:null};wfPeriodCalendarState=work;
 if(retry)render();
 const check=()=>{if(wfPeriodCalendarCurrent()!==work)throw Error('日期、檢視或登入範圍已變更');};
 try{
  const rows=await wfReadPeriodCalendarRows(scope,check);check();work.rows=rows;work.status='ready';
 }catch{
  if(wfPeriodCalendarCurrent()!==work)return;
  work.status='error';
 }
 if(wfPeriodCalendarCurrent()===work)render();
}
function wfStepScheduleDate(date,view,direction){
 if(view!=='month')return dayAdd(date,direction*(view==='day'?1:7));
 const target=new Date(date.slice(0,7)+'-01T12:00:00Z');
 target.setUTCMonth(target.getUTCMonth()+direction);
 const last=new Date(target);
 last.setUTCMonth(last.getUTCMonth()+1,0);
 target.setUTCDate(Math.min(Number(date.slice(8,10)),last.getUTCDate()));
 return target.toISOString().slice(0,10);
}
async function wfChangeVisibleShiftStatus(id,next){
 const prior=next==='published'?'draft':next==='cancelled'?'published':null;
 const selected=()=>prior&&app.tab==='schedule'&&manager()&&
  calendarRows().find(s=>s.id===id&&s.status===prior&&(app.mode==='demo'||s.tenant_id===app.tenantId));
 const row=selected(),scope=wfWorkspaceScope(),snapshot=app.data,view=app.scheduleView,date=app.date;
 if(!row)throw Error('找不到目前檢視中可操作的班次');
 const version=row.updated_at;
 if(!confirm('確認更新班別狀態？'))return;
 if(scope!==wfWorkspaceScope()||snapshot!==app.data||view!==app.scheduleView||date!==app.date||selected()!==row||row.updated_at!==version)
  throw Error('班表或登入已變更，請重新檢視這筆班次');
 await action('shift_status',{id,status:next,expected_status:prior,expected_updated_at:version});
}
async function wfPatchSingleShiftStatus(data,tenant){
 const prior=data.status==='published'?'draft':data.status==='cancelled'?'published':null;
 if(!prior||data.expected_status!==prior||!/^[a-f0-9-]{36}$/i.test(data.id||'')||
   !/^[0-9TZtz:.+\-]+$/.test(data.expected_updated_at||'')||!Number.isFinite(Date.parse(data.expected_updated_at)))
  throw Error('無法確認目前班次版本，請重新整理班表');
 const where=new URLSearchParams({id:'eq.'+data.id,tenant_id:'eq.'+tenant,status:'eq.'+prior,
  updated_at:'eq.'+data.expected_updated_at,select:'id,tenant_id,status'});
 const rows=await call('/rest/v1/wm_shifts?'+where.toString(),'PATCH',
  {status:data.status,updated_at:new Date().toISOString()},app.token,false);
 if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==data.id||rows[0].tenant_id!==tenant||rows[0].status!==data.status)
  throw Error('班次已變更或未更新，請重新整理後確認');
 return rows;
}
// Explicit review before publishing selected drafts through the existing shift UPDATE policy.
const WF_BATCH_DRAFT_LIMIT=20;
let wfBatchDraftBusy=false;
function wfBatchViewKey(){
 return [wfWorkspaceScope(),app.tab,app.scheduleView,app.date].join('|');
}
function wfCanBatchPublish(){
 return app.mode==='real'&&!!app.token&&app.tab==='schedule'&&manager();
}
function wfBatchDrafts(){
 if(!wfCanBatchPublish())return [];
 return calendarRows().filter(s=>s.tenant_id===app.tenantId&&s.status==='draft'&&
  /^[a-f0-9-]{36}$/i.test(s.id)&&/^[0-9TZtz:.+\-]+$/.test(s.updated_at||'')&&Number.isFinite(Date.parse(s.updated_at)));
}
async function wfPublishSelectedDrafts(reviewed,expectedView){
 if(wfBatchDraftBusy||app.busy)throw Error('已有排班操作進行中');
 if(!wfCanBatchPublish()||wfBatchViewKey()!==expectedView)throw Error('排班範圍已變更，請重新檢視草稿');
 const byId=new Map(wfBatchDrafts().map(s=>[s.id,s.updated_at]));
 const selected=new Set(reviewed.map(s=>s.id));
 if(!selected.size||selected.size!==reviewed.length||selected.size>WF_BATCH_DRAFT_LIMIT)
  throw Error('請選擇 1 至 '+WF_BATCH_DRAFT_LIMIT+' 筆班表草稿');
 if(reviewed.some(s=>!byId.has(s.id)||byId.get(s.id)!==s.updated_at))
  throw Error('選取的草稿已更新，請重新檢視後發布');
 const tenant=app.tenantId, token=app.token;
 const where=new URLSearchParams({
  tenant_id:'eq.'+tenant,status:'eq.draft',select:'id,tenant_id,status',
  or:'('+reviewed.map(s=>'and(id.eq.'+s.id+',updated_at.eq.'+s.updated_at+')').join(',')+')'
 });
 wfBatchDraftBusy=true;
 try{
  const response=await call('/rest/v1/wm_shifts?'+where.toString(),'PATCH',
   {status:'published',updated_at:new Date().toISOString()},token,false);
  if(wfBatchViewKey()!==expectedView)return null;
  const published=new Set();
  if(!Array.isArray(response))throw Error('無法確認發布結果，請重新整理班表');
  for(const row of response){
   if(row.tenant_id!==tenant||row.status!=='published'||!selected.has(row.id)||published.has(row.id))
    throw Error('無法確認發布結果，請重新整理班表');
   published.add(row.id);
  }
  return {published,unconfirmed:reviewed.filter(s=>!published.has(s.id))};
 }finally{wfBatchDraftBusy=false;}
}
function wfOpenBatchPublishDrafts(){
 if(wfBatchDraftBusy||app.busy)throw Error('已有排班操作進行中');
 const candidates=wfBatchDrafts().map(s=>({...s})),view=wfBatchViewKey(),scope=wfWorkspaceScope();
 if(!candidates.length)throw Error('目前排班檢視沒有可發布的草稿');
 const slots=candidates.map(s=>'<label class="bar-row"><span><input type="checkbox" name="wfBatchDraft" value="'+esc(s.id)+'"> '+
  personLabel(s.member_id)+' · '+esc(branch(s.branch_id)?.name||'—')+'</span><span>'+
  esc(taiStamp(s.starts_at))+' ～ '+esc(taiStamp(s.ends_at))+'</span></label>').join('');
 openModal('審閱並批次發布草稿',
  '<p>只發布目前檢視中勾選的班次，每次最多 '+WF_BATCH_DRAFT_LIMIT+' 筆。發布後員工可看到班表；未確認的班次不會算成發布成功。</p>'+
  '<div id="wfBatchDraftList">'+slots+'</div>'+
  '<div class="modal-actions"><span id="wfBatchDraftCount" aria-live="polite">已選 0 筆</span>'+
  '<button class="btn primary" type="button" id="wfBatchDraftSubmit" disabled>確認發布選取班次</button></div>');
 const list=$('wfBatchDraftList'),submit=$('wfBatchDraftSubmit'),count=$('wfBatchDraftCount');
 const checkboxes=[...list.querySelectorAll('input[name="wfBatchDraft"]')];
 const selections=()=>new Set(checkboxes.filter(el=>el.checked).map(el=>el.value));
 const setControls=(busy=false)=>{
  const size=selections().size;
  count.textContent='已選 '+size+' 筆';
  submit.disabled=busy||!size;
  checkboxes.forEach(el=>{el.disabled=busy||(!el.checked&&size>=WF_BATCH_DRAFT_LIMIT);});
 };
 list.addEventListener('change',()=>setControls());
 submit.onclick=async()=>{
  if(submit.disabled||wfBatchDraftBusy)return;
  const ids=selections();
  const reviewed=candidates.filter(s=>ids.has(s.id)).map(s=>({id:s.id,updated_at:s.updated_at,
   name:person(s.member_id)?.display_name||'未知員工',starts_at:s.starts_at}));
  setControls(true);
  try{
   const result=await wfPublishSelectedDrafts(reviewed,view);
   if(!result)return;
   if(submit.isConnected)closeModal();
   await reload(true);
   if(wfWorkspaceScope()!==scope)return;
   if(result.unconfirmed.length){
    const labels=result.unconfirmed.map(s=>s.name+' '+taiStamp(s.starts_at)).join('、');
    banner('確認發布 '+result.published.size+' 筆；未確認 '+result.unconfirmed.length+' 筆，請檢查最新版：'+labels,true);
   }else banner('已確認發布 '+result.published.size+' 筆班次');
  }catch(err){
   if(wfBatchViewKey()===view){
    if(submit.isConnected)closeModal();
    await reload(true);
    if(wfWorkspaceScope()===scope)banner(err.message+'；請核對班表後再操作。',true);
   }
  }finally{if(submit.isConnected)setControls();}
 };
}
// HR-SCH-04: review confirmed published staffing separately from planning suggestions.
let wfStaffingCoverage=null;
let wfStaffingRequest=null;
function wfCanReadFullCoverage(){
 return app.mode==='real'&&!!app.token&&app.tab==='schedule'&&['owner','hr'].includes(role());
}
function wfStaffingBranch(){
 const branches=app.data?.branches||[];
 return branches.find(b=>b.id===app.coverageBranch&&b.tenant_id===app.tenantId)||
  branches.find(b=>b.tenant_id===app.tenantId);
}
function wfStaffingContext(){
 return [wfWorkspaceScope(),app.tab,app.scheduleView,app.date,wfStaffingBranch()?.id].join('|');
}
function wfStaffingDays(date,view){
 if(!/^\d{4}-\d\d-\d\d$/.test(date||'')||!Number.isFinite(Date.parse(date))||+date.slice(0,4)<2000||+date.slice(0,4)>2150)
  throw Error('排班日期不適用於人力覆蓋查詢');
 if(view==='day')return [date];
 if(view==='month'){
  const first=date.slice(0,7)+'-01';
  return Array.from({length:31},(_,i)=>dayAdd(first,i)).filter(d=>d.slice(0,7)===date.slice(0,7));
 }
 const monday=dayAdd(date,-((new Date(date+'T12:00:00Z').getUTCDay()+6)%7));
 return Array.from({length:7},(_,i)=>dayAdd(monday,i));
}
function wfStaffingWindows(rules,days){
 const t=(day,clock)=>{
  if(!/^\d\d:\d\d(?::\d\d(?:\.\d{1,6})?)?$/.test(clock||''))throw Error('最低人力班段格式無法確認');
  const parsed=Date.parse(day+'T'+(clock.length===5?clock+':00':clock)+'+08:00');
  if(!Number.isFinite(parsed))throw Error('最低人力班段格式無法確認');
  return parsed;
 };
 if(!days.length)return [];
 const viewStart=t(days[0],'00:00'),viewEnd=t(dayAdd(days.at(-1),1),'00:00');
 return [dayAdd(days[0],-1),...days].flatMap(day=>
  rules.filter(r=>r.weekday===new Date(day+'T12:00:00Z').getUTCDay()).map(rule=>{
   const ruleStart=t(day,rule.starts_local),sameDayEnd=t(day,rule.ends_local);
   const ruleEnd=sameDayEnd<=ruleStart?t(dayAdd(day,1),rule.ends_local):sameDayEnd;
   if(!Number.isInteger(rule.needed)||rule.needed<1||rule.needed>100||ruleEnd<=ruleStart)
    throw Error('最低人力需求格式無法確認');
   return {ruleStart,ruleEnd,start:Math.max(ruleStart,viewStart),end:Math.min(ruleEnd,viewEnd),needed:rule.needed};
  })).filter(w=>w.end>w.start).sort((a,b)=>a.start-b.start||a.ruleStart-b.ruleStart||a.needed-b.needed);
}
function wfPublishedCoverageSlices(windows,shifts,leaves){
 const span=row=>{
  const start=Date.parse(row.starts_at),end=Date.parse(row.ends_at);
  if(!row.member_id||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)
   throw Error('班次或核准請假時段無法確認');
  return {member:row.member_id,start,end};
 };
 const schedule=shifts.map(span);
 const absenceByMember=new Map();
 for(const a of leaves.map(span)){
  if(!absenceByMember.has(a.member))absenceByMember.set(a.member,[]);
  absenceByMember.get(a.member).push(a);
 }
 return windows.map(w=>{
  const marks=new Map([[w.start,new Map()],[w.end,new Map()]]);
  const mark=(when,member,delta)=>{
   if(!marks.has(when))marks.set(when,new Map());
   const entries=marks.get(when);
   entries.set(member,(entries.get(member)||0)+delta);
  };
  for(const shift of schedule){
   if(shift.end<=w.start||shift.start>=w.end)continue;
   let portions=[[Math.max(shift.start,w.start),Math.min(shift.end,w.end)]];
   for(const a of absenceByMember.get(shift.member)||[]){
    portions=portions.flatMap(([s,e])=>a.end<=s||a.start>=e?[[s,e]]:
     [[s,Math.min(e,a.start)],[Math.max(s,a.end),e]].filter(([left,right])=>right>left));
   }
   for(const [s,e] of portions){mark(s,shift.member,+1);mark(e,shift.member,-1);}
  }
  const people=new Map(),slices=[];
  const points=[...marks.keys()].sort((a,b)=>a-b);
  for(let i=0;i+1<points.length;i++){
   const start=points[i],end=points[i+1];
   for(const [member,delta] of marks.get(start)){
    const count=(people.get(member)||0)+delta;
    if(count>0)people.set(member,count);else people.delete(member);
   }
   const covered=people.size,previous=slices.at(-1);
   if(previous?.covered===covered)previous.end=end;
   else slices.push({start,end,covered,missing:Math.max(0,w.needed-covered)});
  }
  return {...w,slices};
 });
}
async function wfReadTenantKeyset(table,filters,tenant,check,description=null,maximum=5000){
 const rows=[],ids=new Set();
 let cursor='';
 while(true){
  check();
  const q=new URLSearchParams(filters);
  const limit=Math.min(250,maximum-rows.length+1);
  q.set('tenant_id','eq.'+tenant);q.set('order','id.asc');q.set('limit',String(limit));
  if(cursor)q.append('id','gt.'+cursor);
  const page=await query(table,q.toString());
  check();
  if(!Array.isArray(page)||page.length>limit)throw Error(description?'來源分頁無法驗證，未產生'+description:'來源分頁無法驗證，未產生人力統計');
  if(!page.length)return rows;
  for(const row of page){
   if(row.tenant_id!==tenant||!/^[a-f0-9-]{36}$/i.test(row.id)||ids.has(row.id)||(cursor&&row.id.toLowerCase()<=cursor.toLowerCase()))
    throw Error(description?'來源分頁異常，未產生'+description:'來源分頁異常，未產生人力統計');
   if(rows.length===maximum)throw Error('資料超過 '+maximum+' 筆，'+(description?'未產生'+description+'，請改用明細篩選':'請縮小排班檢視'));
   rows.push(row);ids.add(row.id);cursor=row.id;
  }
 }
}
async function wfRunStaffingCoverage(){
 if(!wfCanReadFullCoverage()||!app.user?.id)throw Error('只有負責人或人資能核對完整分店人力');
 const branch=wfStaffingBranch(),context=wfStaffingContext(),snapshot=app.data,tenant=app.tenantId,user=app.user.id;
 if(!branch)throw Error('請選擇目前企業的分店');
 if(wfStaffingRequest?.context===context)throw Error('正在核對人力，請稍候');
 const request={context,snapshot};
 const current=()=>wfStaffingRequest===request&&snapshot===app.data&&wfCanReadFullCoverage()&&context===wfStaffingContext();
 const check=()=>{if(!current())throw Error('排班或企業範圍已變更，請重新查詢');};
 wfStaffingRequest=request;wfStaffingCoverage=null;
 const page=(table,filters)=>wfReadTenantKeyset(table,filters,tenant,check);
 const validateRole=async()=>{
  const rows=await page('wm_members',{select:'id,tenant_id,user_id,status,role',user_id:'eq.'+user,status:'eq.active'});
  if(rows.length!==1||rows[0].user_id!==user||rows[0].status!=='active'||!['owner','hr'].includes(rows[0].role))
   throw Error('無法確認完整分店資料權限，未產生人力統計');
 };
 const beginToast=()=>{if(current())render();};
 try{
  beginToast();
  const days=wfStaffingDays(app.date,app.scheduleView);
  await validateRole();
  const rules=await page('wm_staffing_requirements',{select:'id,tenant_id,branch_id,weekday,starts_local,ends_local,needed',
   branch_id:'eq.'+branch.id});
  if(rules.some(r=>r.branch_id!==branch.id||!Number.isInteger(r.weekday)||r.weekday<0||r.weekday>6))
   throw Error('最低人力需求不符合查詢範圍');
  const windows=wfStaffingWindows(rules,days);
  let result=[];
  if(windows.length){
   const left=new Date(Math.min(...windows.map(w=>w.start))).toISOString();
   const right=new Date(Math.max(...windows.map(w=>w.end))).toISOString();
   const shifts=await page('wm_shifts',{select:'id,tenant_id,branch_id,member_id,status,starts_at,ends_at',
    branch_id:'eq.'+branch.id,status:'eq.published',starts_at:'lt.'+right,ends_at:'gt.'+left});
   if(shifts.some(s=>s.branch_id!==branch.id||s.status!=='published'||!s.member_id))
    throw Error('已發布班表不符合查詢範圍');
   const members=[...new Set(shifts.map(s=>s.member_id))];
   if(members.some(id=>!/^[a-f0-9-]{36}$/i.test(id)))throw Error('班表人員範圍無法確認');
   const leaves=[];
   for(let offset=0;offset<members.length;offset+=50){
    const group=members.slice(offset,offset+50),membership=new Set(group),selected='in.('+group.join(',')+')';
    const verified=await page('wm_members',{select:'id,tenant_id',id:selected});
    if(verified.length!==group.length||verified.some(m=>!membership.has(m.id)))
     throw Error('分店人員資料不完整，未產生人力統計');
    const approved=await page('wm_requests',{select:'id,tenant_id,member_id,kind,status,starts_at,ends_at',
     member_id:selected,kind:'eq.leave',status:'eq.approved',starts_at:'lt.'+right,ends_at:'gt.'+left});
    if(approved.some(x=>!membership.has(x.member_id)||x.kind!=='leave'||x.status!=='approved'))
     throw Error('核准請假不符合查詢範圍');
    leaves.push(...approved);
    if(leaves.length>5000)throw Error('核准請假超過 5,000 筆，請縮小排班檢視');
   }
   result=wfPublishedCoverageSlices(windows,shifts,leaves);
  }
  await validateRole();check();
  wfStaffingCoverage={context,snapshot,result};
 }finally{
  if(wfStaffingRequest===request){
   wfStaffingRequest=null;
   if(wfCanReadFullCoverage()&&context===wfStaffingContext()&&snapshot===app.data)render();
  }
 }
}
function wfStaffingPanel(){
 if(!wfCanReadFullCoverage())return '';
 const branch=wfStaffingBranch(),key=wfStaffingContext(),busy=wfStaffingRequest?.context===key;
 const latest=key===wfStaffingCoverage?.context&&app.data===wfStaffingCoverage.snapshot?wfStaffingCoverage.result:null;
 const branchSelector='<div class="field"><label for="wfStaffingBranch">分店</label>'+
  '<select id="wfStaffingBranch">'+options((app.data?.branches||[]).filter(b=>b.tenant_id===app.tenantId),b=>b.name,branch?.id)+'</select></div>';
 const rows=(latest||[]).flatMap(result=>result.slices.map(s=>tr([
  esc(taiStamp(result.ruleStart)+' ～ '+taiStamp(result.ruleEnd)),esc(taiStamp(s.start)+' ～ '+taiStamp(s.end)),
  result.needed,s.covered,s.missing?'<span class="chip rejected">缺 '+s.missing+' 人</span>':'達標'
 ])));
 return panel('已發布班表人力覆蓋',
  '<p class="muted">依目前日／週／月檢視，計算同時排定人數，扣除已核准請假。草稿不計；這不是實際到班或工時法遵。</p>'+
  '<div class="toolbar">'+branchSelector+
  '<button class="btn" data-extra="staffingCoverage" '+(!branch||busy?'disabled':'')+'>'+(busy?'核對中…':'核對已發布人力')+'</button></div>'+
  (latest?(latest.length?table(['最低人力班段','檢視區間（台灣）','最低需求','已排定','缺口'],rows):
   '<p class="muted" role="status">此分店於所選期間沒有已設定的最低人力班段。</p>'):''));
}
function exportCalendar(){return wfExportScopedSchedule('csv');}
function wfPrintScheduleRows(rows,context){
 const days=wfStaffingDays(context.date,context.view);
 const sheet=document.createElement('section');
 sheet.id='wfSchedulePrintSheet';
 const range=days[0]===days.at(-1)?days[0]:days[0]+' ～ '+days.at(-1);
 const scope=context.mode==='demo'?'示範快照（非完整歷史）':'依目前企業與角色權限';
 const lines=rows.slice(1).map(row=>tr(row.map((value,i)=>
  esc(i!==5?value:value==='draft'?'草稿':value==='published'?'已發布':value))));
 sheet.innerHTML='<h1>排班明細</h1><p>'+esc(range)+'（台灣起班日） · '+scope+' · '+lines.length+' 筆班次</p>'+
  table(rows[0],lines);
 const dispose=()=>{
  sheet.remove();window.removeEventListener('afterprint',dispose);window.removeEventListener('pagehide',dispose);
 };
 document.getElementById(sheet.id)?.wfDispose?.();
 sheet.wfDispose=dispose;
 document.body.appendChild(sheet);
 window.addEventListener('afterprint',dispose);window.addEventListener('pagehide',dispose);
 try{window.print();}catch(error){dispose();throw error;}
}
let wfScheduleExportFlight=null;
function wfScheduleExportKey(){
 return [wfWorkspaceScope(),app.tab,app.date,app.scheduleView,role()].join('|');
}
async function wfVerifyScopedScheduleRole(tenant,user,expectedRole,check,label='班表'){
  check();
  const filters=new URLSearchParams({select:'id,tenant_id,user_id,role,status',
   tenant_id:'eq.'+tenant,user_id:'eq.'+user,status:'eq.active',limit:'2'});
  const own=await query('wm_members',filters.toString());check();
  if(!Array.isArray(own)||own.length!==1||own[0].tenant_id!==tenant||own[0].user_id!==user||own[0].status!=='active'||
     own[0].role!==expectedRole||!['owner','hr','manager','employee'].includes(expectedRole)||
     !/^[a-f0-9-]{36}$/i.test(own[0].id||''))throw Error('無法確認目前企業及'+label+'查閱權限');
  return own[0];
}
function wfSchedulePeriod(date,view){
 const days=wfStaffingDays(date,view);
 return {from:new Date(days[0]+'T00:00:00+08:00').toISOString(),
  to:new Date(dayAdd(days.at(-1),1)+'T00:00:00+08:00').toISOString()};
}
async function wfScheduleExportRows(context,check){
 const {date,view,tenant,user,snapshot,mode}=context;
 const headers=['員工編號','姓名','門市','開始時間','結束時間','狀態'];
 if(mode==='demo'){
  if(!Array.isArray(snapshot?.shifts)||snapshot.shifts.length>=600)throw Error('示範資料快照不完整，未下載');
  return [headers,...calendarRows().map(s=>[person(s.member_id)?.employee_code||'',
   person(s.member_id)?.display_name||'',branch(s.branch_id)?.name||'',taiStamp(s.starts_at),taiStamp(s.ends_at),s.status])];
 }
 if(mode!=='real'||!user||!app.token)throw Error('請先登入有效的企業帳號');
 const expectedRole=role();
 const verifyRole=()=>wfVerifyScopedScheduleRole(tenant,user,expectedRole,check);
 const own=await verifyRole(),staff=own.role==='employee';
 const {from,to}=wfSchedulePeriod(date,view);
 const filters=new URLSearchParams({select:'id,tenant_id,member_id,branch_id,starts_at,ends_at,status',
  status:staff?'eq.published':'in.(draft,published)'});
 filters.append('starts_at','gte.'+from);filters.append('starts_at','lt.'+to);
 if(staff)filters.set('member_id','eq.'+own.id);
 const shifts=await wfReadTenantKeyset('wm_shifts',filters,tenant,check);
 const validStatus=staff?['published']:['draft','published'];
 if(shifts.some(s=>!validStatus.includes(s.status)||(staff&&s.member_id!==own.id)||
    !Number.isFinite(Date.parse(s.starts_at))||!Number.isFinite(Date.parse(s.ends_at))||
    Date.parse(s.starts_at)<Date.parse(from)||Date.parse(s.starts_at)>=Date.parse(to)||Date.parse(s.ends_at)<=Date.parse(s.starts_at)))
  throw Error('班表回應超出目前角色或日期，未下載');
 const readNames=async(table,ids,select)=>{
  const unique=[...new Set(ids)],out=new Map();
  if(unique.some(id=>!/^[a-f0-9-]{36}$/i.test(id||'')))throw Error('班表的人員或門市無法確認');
  for(let start=0;start<unique.length;start+=50){
   const batch=unique.slice(start,start+50),wanted=new Set(batch);
   const rows=await wfReadTenantKeyset(table,{select,id:'in.('+batch.join(',')+')'},tenant,check);
   if(rows.length!==batch.length||rows.some(r=>!wanted.has(r.id)))throw Error('人員或門市資料不完整，未下載部分內容');
   rows.forEach(r=>out.set(r.id,r));
  }
  return out;
 };
 const people=await readNames('wm_members',shifts.map(s=>s.member_id),'id,tenant_id,employee_code,display_name');
 const stores=await readNames('wm_branches',shifts.map(s=>s.branch_id),'id,tenant_id,name');
 if([...people.values()].some(r=>typeof r.employee_code!=='string'||typeof r.display_name!=='string')||
    [...stores.values()].some(r=>typeof r.name!=='string'))throw Error('人員或門市欄位不完整，未下載部分內容');
 const confirmed=await verifyRole();check();
 if(confirmed.id!==own.id)throw Error('員工身分已變更，請重新匯出');
 shifts.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id));
 return [headers,...shifts.map(s=>[people.get(s.member_id).employee_code,people.get(s.member_id).display_name,
  stores.get(s.branch_id).name,taiStamp(s.starts_at),taiStamp(s.ends_at),s.status])];
}
async function wfExportScopedSchedule(format){
 if(app.tab!=='schedule'||!app.data)throw Error('請先開啟目前企業的排班');
 const key=wfScheduleExportKey(),old=wfScheduleExportFlight;
 if(old?.key===key)throw Error('正在準備排班檔案，請稍候');
 const context={key,date:app.date,view:app.scheduleView,tenant:app.tenantId,user:app.user?.id,snapshot:app.data,mode:app.mode};
 const check=()=>{
  if(wfScheduleExportFlight!==context||key!==wfScheduleExportKey()||context.snapshot!==app.data)
   throw Error('排班日期或登入範圍已變更，未下載');
 };
 wfScheduleExportFlight=context;
 try{
  const rows=await wfScheduleExportRows(context,check);check();
  if(format==='print'){wfPrintScheduleRows(rows,context);return;}
  const excel=format==='xlsx';
  const blob=excel?wfDetailXlsxBlob(rows,'schedule'):
   new Blob(['\uFEFF'+rows.map(row=>row.map(reportCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='workforce-schedule-'+context.date+(excel?'.xlsx':'.csv');
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }finally{if(wfScheduleExportFlight===context)wfScheduleExportFlight=null;}
}
let wfCancelledHistory=null;
function wfCanReadCancelledHistory(){
 return app.tab==='schedule'&&app.mode==='real'&&!!app.token&&!!app.user?.id&&['owner','hr','manager'].includes(role());
}
function wfCancelledState(){
 if(!wfCanReadCancelledHistory()||wfCancelledHistory?.key!==wfScheduleExportKey()||
    wfCancelledHistory.data!==app.data)wfCancelledHistory=null;
 return wfCancelledHistory;
}
async function wfReadCancelledHistory(){
 if(!wfCanReadCancelledHistory())throw Error('此角色無權查看已取消班次');
 if(wfCancelledState()?.status==='loading')return;
 const tenant=app.tenantId,user=app.user.id,date=app.date,view=app.scheduleView,expectedRole=role();
 const request={key:wfScheduleExportKey(),data:app.data,status:'loading'};
 wfCancelledHistory=request;
 const current=()=>wfCancelledState()===request;
 const check=()=>{if(!current())throw Error('日期、企業或登入身分已變更');};
 render();
 try{
  const {from,to}=wfSchedulePeriod(date,view),verify=()=>wfVerifyScopedScheduleRole(tenant,user,expectedRole,check);
  const own=await verify();
  const criteria=new URLSearchParams({select:'id,tenant_id,member_id,branch_id,starts_at,ends_at,status',status:'eq.cancelled'});
  criteria.append('starts_at','gte.'+from);criteria.append('starts_at','lt.'+to);
  const rows=await wfReadTenantKeyset('wm_shifts',criteria,tenant,check,'已取消班次');
  if(rows.some(s=>s.status!=='cancelled'||!s.member_id||!s.branch_id||
    !Number.isFinite(Date.parse(s.starts_at))||!Number.isFinite(Date.parse(s.ends_at))||
    Date.parse(s.starts_at)<Date.parse(from)||Date.parse(s.starts_at)>=Date.parse(to)||Date.parse(s.ends_at)<=Date.parse(s.starts_at)))
   throw Error('取消班次資料超出範圍');
  if((await verify()).id!==own.id)throw Error('已變更企業成員身分');
  check();
  request.rows=rows.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id));
  request.status='ready';
 }catch{
  if(current())request.status='error';
 }finally{if(current())render();}
}
function wfCancelledPanel(){
 const result=wfCancelledState();
 if(!wfCanReadCancelledHistory())return '';
 const text=result?.status==='loading'?'讀取中…':result?.status==='error'?'查詢失敗，沒有顯示不完整資料。':
  result?.status==='ready'?'所選期間沒有可查閱的取消班次。':'尚未查詢所選期間。';
 const lines=(result?.rows||[]).map(s=>tr([
  esc(person(s.member_id)?.display_name||'目前名冊未列此員工'),
  esc(branch(s.branch_id)?.name||'—'),taiStamp(s.starts_at),taiStamp(s.ends_at),status('cancelled')]));
 const body='<p class="muted">以目前檢視的台灣起班日查詢，跨夜保留原班期。此清單不計入有效排班，不提供重新發布、取消人員或取消時間。</p>'+
  (lines.length?table(['員工','分店','原開始時間','原結束時間','狀態'],lines):
   '<p class="muted" role="status">'+text+'</p>');
 return '<div class="wf-cancelled-history">'+panel('已取消班次',body,'<button type="button" class="btn small" data-extra="readCancelledShifts" '+
  (result?.status==='loading'?'disabled':'')+'>查詢已取消班次</button>')+'</div>';
}
function dateCard(day,view,shifts,weekday,focus){
 const compact=view==='month',limit=compact?3:view==='day'?50:shifts.length;
 const padding=compact&&day.slice(0,7)!==app.date.slice(0,7);
 const head=compact&&!padding?'<button type="button" class="wf-month-day" data-extra="monthScheduleDay" data-day="'+esc(day)+
  '" aria-controls="wfScheduleDetails" aria-pressed="'+(focus===day)+'" aria-label="'+esc(day+'：'+shifts.length+' 筆班次')+'">'+
  '<strong>'+esc(day.slice(-2))+'</strong><small>'+shifts.length+' 班</small></button>':
  '<strong'+(padding?' aria-hidden="true"':'')+'>'+esc(compact?day.slice(-2):day.slice(5))+
  (view==='week'?'　'+esc('一二三四五六日'[weekday]):'')+'</strong>';
 return '<div class="day '+(day===today()?'today ':'')+(padding?'month-padding':'')+'" data-schedule-day="'+esc(day)+'">'+head+
  (compact?'<div class="wf-month-card-list">':'')+
  shifts.slice(0,limit).map(x=>'<div class="shift-card '+esc(x.status)+'" '+(manager()?'draggable="true"':'')+
   ' data-shift-id="'+esc(x.id)+'"><b>'+personLabel(x.member_id)+'</b><span>'+taiTime(x.starts_at)+'–'+taiTime(x.ends_at)+'</span>'+
   '<div class="muted">'+(view==='week'?esc(branch(x.branch_id)?.name||'')+' · ':'')+
   esc(x.status==='draft'?'草稿':'已發布')+'</div></div>').join('')+
  (shifts.length>limit?'<small>另 '+(shifts.length-limit)+' 筆</small>':'')+
  (!shifts.length&&!padding?'<small class="muted">無班次</small>':'')+(compact?'</div>':'')+'</div>';
}
$('appContent').addEventListener('change',e=>{
 if(e.target.id==='wfStaffingBranch'){app.coverageBranch=e.target.value;render();}
});
const formerCalendar=schedule;
schedule=function(){
 formerCalendar();
 const main=$('appContent'),view=app.scheduleView;
 const buttons=['day','week','month'].map((x,i)=>
  '<button class="btn '+(x===view?'primary':'')+'" data-extra="scheduleView" data-view="'+x+'">'+['日','週','月'][i]+'</button>').join('');
 main.insertAdjacentHTML('afterbegin',panel('排班檢視及匯出',
  '<div class="toolbar">'+buttons+'<button class="btn" data-extra="exportSchedule">匯出 CSV</button>'+
  '<button class="btn" data-extra="exportScheduleXlsx">匯出 Excel (.xlsx)</button>'+
  '<button class="btn" data-extra="printSchedule">列印</button>'+
  (wfCanBatchPublish()?'<button class="btn" data-extra="batchPublishDrafts" '+(wfBatchDrafts().length?'':'disabled')+'>批次發布草稿</button>':'')+
  '</div><p class="muted">'+(app.mode==='demo'?'列印與匯出僅使用示範快照，不是完整歷史。':
   '列印與匯出按班次開始的台灣日期取得當前日／週／月；跨夜保留完整時段。員工只匯出本人已發布班次，管理角色依可見權限含草稿。')+'</p>'));
 if(wfCanReadFullCoverage())main.insertAdjacentHTML('beforeend',wfStaffingPanel());
 main.insertAdjacentHTML('beforeend',wfCancelledPanel());
};
let wfShiftMove=null,draggingShift=null;
const wfShiftMoveFields=['id','tenant_id','member_id','branch_id','status','starts_at','ends_at','updated_at'];
function wfShiftMoveSource(id){
 if(app.tab!=='schedule'||!manager())return null;
 const row=calendarRows().find(x=>x.id===id&&['draft','published'].includes(x.status));
 if(!row||app.mode==='real'&&(row.tenant_id!==app.tenantId||!row.updated_at))return null;
 const start=Date.parse(row.starts_at),end=Date.parse(row.ends_at);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;
 return {id,row,scope:wfWorkspaceScope(),snapshot:app.data,date:app.date,view:app.scheduleView,
  acting:app.mode==='real'?role():null,tenant:app.tenantId,user:app.user?.id,mode:app.mode,
  start,end,values:wfShiftMoveFields.map(k=>row[k])};
}
function wfShiftMoveCurrent(c){
 return !!c&&c.scope===wfWorkspaceScope()&&c.snapshot===app.data&&c.date===app.date&&
  c.view===app.scheduleView&&wfShiftMoveSource(c.id)?.row===c.row&&
  wfShiftMoveFields.every((k,i)=>c.row[k]===c.values[i])&&(c.mode!=='real'||c.acting===role());
}
function wfShiftLocal(ms){
 return new Date(ms+28800000).toISOString().slice(0,23).replace(/\.000$/,'').replace(/:00$/,'');
}
function wfShiftMovePreview(source,local){
 if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(?::[0-9]{2}(?:\.[0-9]{1,3})?)?$/.test(local||''))return null;
 const normalized=local.length===16?local+':00.000':local.length===19?local+'.000':local.padEnd(23,'0');
 const start=Date.parse(normalized+'+08:00'),duration=source.end-source.start;
 if(!Number.isFinite(start)||new Date(start+28800000).toISOString().slice(0,23)!==normalized)return null;
 return {start,end:start+duration,changed:start!==source.start};
}
function wfRenderShiftMovePreview(){
 const form=wfShiftMove?.form;
 if(!form||!form.isConnected)return;
 const input=form.querySelector('#shiftNewStart'),result=form.querySelector('#wfShiftMovePreview');
 const p=wfShiftMoveCurrent(wfShiftMove)?wfShiftMovePreview(wfShiftMove,input.value):null;
 form.querySelector('button[type=submit]').disabled=!p?.changed||wfShiftMove.saving||wfShiftMove.unconfirmed;
 result.textContent=!p?'請輸入有效的台灣日期與開始時間；班次若有變動請重新開啟。':
  !p.changed?'開始時間未變更。':'調整後：'+taiStamp(p.start)+' ～ '+taiStamp(p.end);
}
function changeShiftDate(id,day=''){
 const source=wfShiftMoveSource(id);
 if(!source)throw Error('找不到目前班表中可改期的班次');
 const initial=wfShiftLocal(source.start),local=day?day+initial.slice(10):initial;
 openModal('確認班次改期',
  '<form id="wfShiftMoveForm"><p>'+personLabel(source.row.member_id)+' · '+esc(branch(source.row.branch_id)?.name||'')+'</p>'+
  '<p>原班次（台灣時間）：'+esc(taiStamp(source.start)+' ～ '+taiStamp(source.end))+'</p>'+
  '<div class="field"><label for="shiftNewStart">新開始時間（台灣時間）</label>'+
  '<input id="shiftNewStart" type="datetime-local" step="0.001" required value="'+esc(local)+'" aria-describedby="wfShiftMovePreview"></div>'+
  '<p id="wfShiftMovePreview" role="status"></p>'+
  '<p class="muted">保留班次長度；儲存時由資料庫再檢查時段衝突與月結限制。</p>'+
  '<div class="modal-actions"><button type="button" class="btn" data-action="closeModal">取消</button>'+
  '<button type="submit" class="btn primary" disabled>確認改期</button></div></form>');
 wfShiftMove={...source,form:$('wfShiftMoveForm'),saving:false};
 wfRenderShiftMovePreview();
}
async function wfSaveShiftMove(source,preview,check){
 check();
 if(source.mode==='real'){
  if(!['owner','hr','manager'].includes(source.acting))throw Error('沒有目前企業的改期權限');
  await wfVerifyScopedScheduleRole(source.tenant,source.user,source.acting,check,'改期');
  const q=new URLSearchParams({select:'id,tenant_id,member_id,branch_id,status,starts_at,ends_at,updated_at',
   id:'eq.'+source.id,tenant_id:'eq.'+source.tenant,limit:'2'});
  const rows=await query('wm_shifts',q.toString());check();
  const actual=rows?.[0];
  if(!Array.isArray(rows)||rows.length!==1||wfShiftMoveFields.some((k,i)=>actual[k]!==source.values[i]))
   throw Error('班次已變更或已不在可見範圍，請重新整理班表後再改期');
 }
 check();source.dispatched=true;
 await action('shift_move',{id:source.id,starts_at:new Date(preview.start).toISOString(),
  expected_end:new Date(preview.end).toISOString()});
}
async function commitShiftMove(source){
 const check=()=>{
  if(app.busy||wfShiftMove!==source||!source.form.isConnected||!wfShiftMoveCurrent(source))
   throw Error('目前班表或登入已變更；沒有送出改期');
 };
 if(source.saving||source.unconfirmed)return;
 const input=source.form.querySelector('#shiftNewStart');
 const preview=wfShiftMovePreview(source,input.value);
 if(!preview?.changed)throw Error('請輸入不同的有效開始時間');
 source.saving=true;source.dispatched=false;input.disabled=true;wfRenderShiftMovePreview();
 try{await wfSaveShiftMove(source,preview,check);}
 catch(error){
  if(error.code==='shift_move_unconfirmed'||source.dispatched&&error instanceof TypeError){
   source.unconfirmed=true;
   if(!error.code)throw Error('改期已嘗試送出，但連線沒有回執。請重新整理確認結果，不要直接重送。');
  }
  throw error;
 }
 finally{source.saving=false;input.disabled=false;if(wfShiftMove===source)wfRenderShiftMovePreview();}
}
$('appContent').addEventListener('dragstart',e=>{
 const shift=e.target.closest('[data-shift-id]');
 draggingShift=shift?wfShiftMoveSource(shift.dataset.shiftId):null;
 if(!draggingShift)return;
 e.dataTransfer.setData('text/plain',draggingShift.id);e.dataTransfer.effectAllowed='move';
});
$('appContent').addEventListener('dragover',e=>{
 if(wfShiftMoveCurrent(draggingShift)&&e.target.closest('[data-schedule-day]'))e.preventDefault();
});
$('appContent').addEventListener('dragend',()=>{draggingShift=null;});
$('appContent').addEventListener('drop',e=>{
 const day=e.target.closest('[data-schedule-day]')?.dataset.scheduleDay,source=draggingShift;
 draggingShift=null;
 if(!day||!wfShiftMoveCurrent(source))return;
 e.preventDefault();
 if(taiDay(source.start)===day)return;
 try{changeShiftDate(source.id,day);}catch(error){banner(error.message,true);}
});
document.addEventListener('click',e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-extra]');if(!b)return;
 try{
  if(b.dataset.extra==='scheduleView'){app.scheduleView=b.dataset.view;render();}
  else if(b.dataset.extra==='monthScheduleDay')wfSelectScheduleMonthDay(b.dataset.day);
  else if(b.dataset.extra==='allMonthSchedule')wfSelectScheduleMonthDay('');
  else if(['exportSchedule','exportScheduleXlsx','printSchedule'].includes(b.dataset.extra)){
   const key=wfScheduleExportKey();
   void (b.dataset.extra==='exportSchedule'?exportCalendar():wfExportScopedSchedule(b.dataset.extra==='printSchedule'?'print':'xlsx'))
    .catch(err=>{if(key===wfScheduleExportKey())banner(err.message,true);});
  }
  else if(b.dataset.extra==='readCancelledShifts')void wfReadCancelledHistory().catch(err=>banner(err.message,true));
  else if(b.dataset.extra==='queryRequestHistory'||b.dataset.extra==='priorRequestHistory'||b.dataset.extra==='nextRequestHistory'){
   const dir=b.dataset.extra==='priorRequestHistory'?'prior':b.dataset.extra==='nextRequestHistory'?'next':'first';
   void wfLoadRequestHistory(dir).catch(err=>banner(err.message,true));
  }else if(b.dataset.extra==='requestHistoryReason')void wfOpenHistoryReason(b.dataset.id).catch(err=>banner(err.message,true));
  else if(b.dataset.extra==='withdrawHistoricRequest')void wfWithdrawHistoricRequest(b.dataset.id).catch(err=>banner(err.message,true));
  else if(b.dataset.extra==='batchPublishDrafts')wfOpenBatchPublishDrafts();
  else if(b.dataset.extra==='shiftAudit')void wfOpenShiftAudit(b.dataset.id).catch(err=>banner(err.message,true));
  else if(b.dataset.extra==='staffingCoverage'){
   const scope=wfStaffingContext();
   void wfRunStaffingCoverage().catch(err=>{if(scope===wfStaffingContext())banner(err.message,true);});
  }
  else if(b.dataset.extra==='moveShift')changeShiftDate(b.dataset.id);
 }catch(error){banner(error.message,true);}
});
$('overlay').addEventListener('input',e=>{
 if(e.target.id==='shiftNewStart')wfRenderShiftMovePreview();
});
$('overlay').addEventListener('submit',e=>{
 const form=e.target;
 if(form.id!=='wfShiftMoveForm')return;
 e.preventDefault();
 if(form!==wfShiftMove?.form)return;
 void commitShiftMove(wfShiftMove).catch(error=>{if(form.isConnected)banner(error.message,true);});
});

/* HR-LINE-01..04: authenticated employee LINE binding and monitored deliveries. */
TABS.line=['LINE 身分與通知','驗證員工 LINE 身分，查看通知佇列及發送狀態。'];
document.querySelector('#nav').insertAdjacentHTML('beforeend',
 '<button type="button" data-tab="line"><span>▣</span> LINE 通知</button>');
app.lineState=null;
app.lineConfig=null;
app.lineDelivery=null;
async function lineEndpoint(data=null,retry=true){
 const headers={apikey:KEY};
 if(data)headers['Content-Type']='application/json';
 if(app.mode==='real'&&app.token)headers.Authorization='Bearer '+app.token;
 const initialToken=app.mode==='real'?app.token:null,generation=wfAuthGeneration;
 const res=await fetch(API+'/functions/v1/wm-line',{
  method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined,cache:'no-store'});
 if(res.status===401&&retry&&initialToken){
  if(generation!==wfAuthGeneration)throw Error('登入身分已變更，請重新操作');
  if(initialToken===app.token)await renewSession();
  return lineEndpoint(data,false);
 }
 const result=await res.json().catch(()=>({error:'LINE_RESPONSE_INVALID'}));
 if(!res.ok)throw Error(result.error||'LINE 服務發生問題 ('+res.status+')');
 return result;
}
async function refreshLineStatus(){
 if(app.mode!=='real'||!app.token||!app.tenantId){
  app.lineState=null;app.lineDelivery=null;return;
 }
 const tenant=app.tenantId,generation=wfAuthGeneration;
 try{
  const authorized=['owner','hr'].includes(role());
  const [config,linked,delivery]=await Promise.all([
   lineEndpoint(),lineEndpoint({action:'status',tenant_id:tenant}),
   authorized?call('/rest/v1/rpc/wm_line_delivery_status','POST',
    {p_tenant:tenant},app.token).catch(error=>({error:error.message})):Promise.resolve(null)
  ]);
  if(tenant!==app.tenantId||generation!==wfAuthGeneration)return;
  app.lineConfig=config;app.lineState=linked;app.lineDelivery=delivery;
  if(app.tab==='line')render();
 }catch(error){
  if(tenant!==app.tenantId||generation!==wfAuthGeneration)return;
  app.lineState={error:error.message};app.lineDelivery=null;
  if(app.tab==='line')render();
 }
}
const priorLineRender=render;
render=function(){
 priorLineRender();
 if(!app.data||app.tab!=='line')return;
 heading();
 const info=app.lineState||{};
 const cfg=app.lineConfig||{};
 const delivery=app.lineDelivery;
 const activeMiniConfig=cfg.miniEnvironments?.[wfMiniEnvironment];
 const activeLiffId=wfMiniMode?activeMiniConfig?.liffId:cfg.liffId;
 const linkInfo=app.mode==='demo'
  ?'<div class="notice">公開 Demo 不能綁定 LINE 身分，也不會向真實 LINE 帳號發送訊息。請登入企業帳號後綁定。</div>'
  :!app.token?'<div class="notice">請先登入企業帳號。</div>'
  :'<div class="bar-row"><span>此員工 LINE 身分</span><strong>'+
     esc(info.error?'無法確認：'+info.error:info.linked?'已驗證綁定':'尚未綁定')+'</strong></div>'+
   '<div class="bar-row"><span>LIFF 設定</span><strong>'+
     esc(wfMiniMode?(activeMiniConfig?.configured?'已設定 MINI App Channel（'+(wfMiniEnvironmentNames[wfMiniEnvironment]||'未知環境')+'）':'尚未設定 MINI App Channel'):(cfg.loginConfigured?'已設定登入 Channel':'尚未設定登入 Channel'))+'</strong></div>'+
   '<div class="bar-row"><span>平台訊息發送</span><strong>'+
     esc(cfg.messagingConfigured?'LINE token 已設定（送達仍須測試）':'尚未設定訊息 token')+'</strong></div>'+
   '<div class="flex"><button class="btn primary" data-line="bind" '+(!activeLiffId?'disabled':'')+'>以 LINE 驗證並綁定</button>'+
     (info.linked?'<button class="btn" data-line="unbind">解除我的綁定</button>':'')+
     '<button class="btn" data-line="refresh">重新檢查</button></div>'+
   '<p class="muted">LINE 綁定僅供已登入且在職的企業員工。MINI App 與一般 LIFF 使用不同 Channel；必須完成對應 Channel 設定後才可驗證員工身分。</p>';
 const controls=app.mode==='real'&&['owner','hr'].includes(role())?
   (delivery?.error?'<div class="notice">LINE 佇列統計無法讀取：'+esc(delivery.error)+'</div>':
    delivery?'<div class="bar-row"><span>已綁定 LINE 員工</span><strong>'+esc(delivery.linked)+'</strong></div>'+
     '<div class="bar-row"><span>待處理（含重試）</span><strong>'+esc(delivery.pending)+'</strong></div>'+
     '<div class="bar-row"><span>LINE API 已接受</span><strong>'+esc(delivery.sent)+'</strong></div>'+
     '<div class="bar-row"><span>已略過</span><strong>'+esc(delivery.skipped)+'</strong></div>':
     '<div class="notice">正在讀取通知發送統計…</div>')+
   '<button class="btn" data-line="flush">發送待處理 LINE 通知（最多 5 筆）</button>':'';
 $('appContent').innerHTML=
  panel('我的 LINE 身分與 OA 狀態',linkInfo)+
  panel('LINE 通知中心',
  '<p class="muted">排班發布、異動、申請核准與打卡異常會產生站內通知。經驗證綁定的正式員工才可進入 LINE 發送佇列。</p>'+
  '<div class="notice">平台 OA 與店家自有 OA 的 Channel 權限各自獨立；目前接通的是平台 OA 模式，尚不代表店家自有 OA 已綁定。</div>'+
  controls+
  '<p class="muted">訊息發送 API 的回傳成功不代表使用者已讀；實際送達與額度依 LINE 平台記錄為準。</p>');
};
const previousLineTab=setTab;
setTab=function(tab){
 previousLineTab(tab);
 if(tab==='line')void refreshLineStatus();
};
async function loadLineSdk(){
 if(window.liff)return window.liff;
 const script=document.createElement('script');script.src='https://static.line-scdn.net/liff/edge/2/sdk.js';
 script.async=true;
 const promise=new Promise((resolve,reject)=>{
  script.onload=()=>resolve(window.liff);
  script.onerror=()=>reject(Error('無法載入 LINE LIFF SDK'));
 });
 document.head.appendChild(script);
 return await promise;
}
let wfMiniInitPromise=null;
let wfMiniChannelLiffId='';
function wfMiniBanner(message,link=''){
 const block=$('wfMiniBanner');if(!block)return;
 block.hidden=false;$('wfMiniText').textContent=message;
 const btn=$('wfMiniOpen');if(btn){btn.hidden=!link;if(link)btn.href=link;}
}
async function initializeWFMini(){
 if(!wfMiniMode)return null;
 if(wfMiniInitPromise)return wfMiniInitPromise;
 wfMiniInitPromise=(async()=>{
  const config=await lineEndpoint();
  if(!Object.hasOwn(wfMiniEnvironmentNames,wfMiniEnvironment))throw Error('未知的 MINI App 環境');
  const selected=config.miniEnvironments?.[wfMiniEnvironment];
  if(!selected?.configured||!selected.liffId)throw Error('尚未設定工作怪獸 '+wfMiniEnvironmentNames[wfMiniEnvironment]+' Channel');
  if(!/^[0-9]+-[A-Za-z0-9]+$/.test(selected.liffId))throw Error('MINI App LIFF ID 格式不正確');
  wfMiniChannelLiffId=selected.liffId;
  const liff=await loadLineSdk();
  if(!liff)throw Error('LINE SDK 載入失敗');
  await liff.init({liffId:selected.liffId,withLoginOnExternalBrowser:false});
  wfMiniOpenRequestedTab();
  return liff;
 })();
 return wfMiniInitPromise;
}
async function connectWorkforceLine(){
 if(app.mode!=='real'||!app.token)throw Error('請先登入企業帳號');
 const config=await lineEndpoint();
 const selectedId=wfMiniMode?config.miniEnvironments?.[wfMiniEnvironment]?.liffId:config.liffId;
 if(!selectedId)throw Error(wfMiniMode?'尚未設定 WF MINI App LIFF ID':'平台尚未提供此人資入口的 LIFF ID');
 const liff=wfMiniMode?await initializeWFMini():await loadLineSdk();
 if(!liff)throw Error('LINE SDK 初始化失敗');
 if(!wfMiniMode)await liff.init({liffId:selectedId});
 if(!liff.isLoggedIn()){liff.login({redirectUri:location.href});return;}
 const idToken=liff.getIDToken();
 if(!idToken)throw Error('LINE 尚未授權 openid 身分，請重新授權');
 // The edge function independently verifies the LINE token and current Supabase employee membership.
 const result=await lineEndpoint({action:'bind',tenant_id:app.tenantId,id_token:idToken,
  channel_type:wfMiniMode?'mini':'login',channel_env:wfMiniMode?wfMiniEnvironment:null});
 if(result.linked){banner('LINE 身分驗證與員工綁定完成');await refreshLineStatus();}
}
if(wfMiniMode){
 wfMiniBanner('正在連接 WF LINE MINI App…');
 void (async()=>{
  try{
   const liff=await initializeWFMini();
   if(liff.isLoggedIn()){
    wfMiniBanner('已連接 LINE MINI App。請登入 WF 企業帳號，到「LINE 通知」綁定員工身分。');
   }else{
    wfMiniBanner('尚未登入 LINE。可從 LINE 開啟 MINI App，或使用原本的 WF 企業帳號登入。',
     'https://miniapp.line.me/'+encodeURIComponent(wfMiniChannelLiffId));
   }
  }catch(error){wfMiniBanner(error.message||'MINI App 初始化失敗');}
 })();
}
document.addEventListener('click',async e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-line]');if(!b)return;
 if(b.disabled)return;
 b.disabled=true;
 try{
  if(b.dataset.line==='bind')await connectWorkforceLine();
  else if(b.dataset.line==='refresh')await refreshLineStatus();
  else if(b.dataset.line==='unbind'){
   if(confirm('確定解除 LINE 通知綁定？')){
    await lineEndpoint({action:'unbind',tenant_id:app.tenantId});
    banner('已解除 LINE 綁定');await refreshLineStatus();
   }
  }
  else if(b.dataset.line==='flush'){
   if(!['owner','hr'].includes(role()))throw Error('只有企業負責人與人資可發送');
   const result=await lineEndpoint({action:'flush',tenant_id:app.tenantId,limit:5});
   banner('已處理 '+result.processed+' 筆通知；LINE 接口接受 '+result.sent+' 筆，失敗 '+result.failed+' 筆');
   await refreshLineStatus();
  }
 }catch(error){banner(error.message,true);}
 finally{b.disabled=false;}
});



/* HR-SCH-05: company-specific scheduling bounds rather than one-size-fits-all law assumptions. */
extraNames.add('schedule_rules');
const beforeScheduleRules=schedule;
schedule=function(){
 beforeScheduleRules();
 const r=app.data?.scheduleRules||{};
 const canSet=app.mode==='demo'||['owner','hr'].includes(role());
 $('appContent').insertAdjacentHTML('beforeend',
  panel('企業排班休息與工時規則',
   '<div class="bar-row"><span>生效日期</span><strong>'+esc(r.effective_from||'尚未設定')+'</strong></div>'+
   '<div class="bar-row"><span>班間最低休息</span><strong>'+esc(r.min_rest_minutes||0)+' 分鐘</strong></div>'+
   '<div class="bar-row"><span>單班排定時間上限</span><strong>'+esc(r.max_shift_minutes||0)+' 分鐘</strong></div>'+
   '<div class="bar-row"><span>每週排定時間上限</span><strong>'+esc(r.max_week_minutes||0)+' 分鐘</strong></div>'+
   '<div class="notice">規則由企業自行設定，0 代表未啟用該項限制；不能取代適用勞動法規、加班審認或薪資計算。新增、改期、發布班別時，由資料庫拒絕不符合設定的排班。</div>',
   canSet?'<button class="btn small" data-extra="showScheduleRules">設定企業排班規則</button>':''));
};
function showScheduleRulesForm(){
 if(!(app.mode==='demo'||['owner','hr'].includes(role())))throw Error('只有企業負責人或人資可以修改');
 const r=app.data?.scheduleRules||{},demo=app.mode==='demo';
 const rest=demo?'min="0" max="660"':'min="0" max="1440"';
 const maxShift=demo?selectField('max_shift_minutes',
  [0,480,540,600,660,720,780,840].map(x=>'<option value="'+x+'" '+(Number(r.max_shift_minutes||0)===x?'selected':'')+'>'+x+' 分鐘</option>').join('')):
  input('max_shift_minutes','number',r.max_shift_minutes??0,'min="0" max="1440" step="30"');
 const maxWeek=demo?selectField('max_week_minutes',
  [0,2400,2880,3360].map(x=>'<option value="'+x+'" '+(Number(r.max_week_minutes||0)===x?'selected':'')+'>'+x+' 分鐘</option>').join('')):
  input('max_week_minutes','number',r.max_week_minutes??0,'min="0" max="10080" step="60"');
 showExtraForm('企業排班規則','schedule_rules',[
  {name:'effective_from',label:'規則生效日',html:input('effective_from','date',r.effective_from||today())},
  {name:'min_rest_minutes',label:'班間最低休息分鐘（0 不限制）',
   html:input('min_rest_minutes','number',r.min_rest_minutes??0,rest)},
  {name:'max_shift_minutes',label:'單班最大排定分鐘',html:maxShift},
  {name:'max_week_minutes',label:'每週最大排定分鐘',html:maxWeek}
 ],'儲存排班規則');
}
document.addEventListener('click',e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-extra="showScheduleRules"]');if(!b)return;
 try{showScheduleRulesForm();}catch(error){banner(error.message,true);}
});



/* HR-ORG-03: explicitly authorized cross-store support period. */
extraNames.add('assign_branch');
const beforeCrossShopEmployees=employees;
employees=function(){
 beforeCrossShopEmployees();
 const canAssign=manager(),rows=(app.data?.memberBranches||[]).slice(0,100).map(a=>tr([
  personLabel(a.member_id),esc(branch(a.branch_id)?.name||'—'),
  esc(a.active_from),esc(a.active_until||'無設定期限')]));
 $('appContent').insertAdjacentHTML('beforeend',
  panel('員工跨店支援授權',
   '<div class="notice">只有已經被主管指派支援該門市的在職員工，才能建立跨店班次。職務與排班日期仍須符合企業規則。</div>'+
   table(['員工','獲授權支援的門市','生效日','結束日'],rows),
   canAssign?'<button class="btn small" data-extra="showBranchSupport">新增跨店支援</button>':''));
};
function showBranchSupportForm(){
 if(!manager())throw Error('需要主管權限');
 showExtraForm('指派跨店支援','assign_branch',[
  {name:'member_id',label:'支援員工',html:memberFilter(getSelected())},
  {name:'branch_id',label:'支援門市',html:branchFilter()},
  {name:'active_from',label:'開始日期',html:input('active_from','date',today())},
  {name:'active_until',label:'結束日期（可不填）',
   html:'<input id="active_until" name="active_until" type="date">'}
 ],'儲存跨店授權');
}
document.addEventListener('click',e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-extra="showBranchSupport"]');if(!b)return;
 try{showBranchSupportForm();}catch(error){banner(error.message,true);}
});



/* HR-ATT-04: short-lived authenticated QR issue and scan (no unverified demo punch). */
TABS.qr=['動態 QR 打卡','門市顯示 90 秒動態 QR，已登入員工掃碼打卡。'];
document.querySelector('#nav').insertAdjacentHTML('beforeend',
 '<button type="button" data-tab="qr"><span>▦</span> 動態 QR</button>');
extraNames.add('qr_setting');
app.qrToken=new URLSearchParams(location.search).get('wqr')||'';
if(!/^[0-9a-f]{48}$/i.test(app.qrToken))app.qrToken='';
app.issuedQr=null;
let wfQrExpiryTimer=null,wfQrIssueSerial=0;
function clearWorkforceQr(){
 wfQrIssueSerial++;
 clearTimeout(wfQrExpiryTimer);wfQrExpiryTimer=null;
 app.issuedQr=null;
}
function currentWorkforceQr(){
 const issued=app.issuedQr;
 return issued?.scope===wfWorkspaceScope()&&Date.parse(issued.expires_at)>Date.now()?issued:null;
}
function expireWorkforceQr(issued){
 if(app.issuedQr!==issued)return;
 const sameScope=issued.scope===wfWorkspaceScope();
 clearTimeout(wfQrExpiryTimer);wfQrExpiryTimer=null;
 app.issuedQr=null;
 if(sameScope&&app.tab==='qr'){
  const box=$('wmQrIssued');
  if(box)box.textContent='QR 已逾時，請重新產生。';
 }
}
if(app.qrToken)app.tab='qr';
function qrUrl(token){return new URL('./?wqr='+encodeURIComponent(token),location.href).href;}
async function drawWorkforceQr(issued){
 const root=$('wmQrGraphic');if(!root)return;
 root.textContent='';
 try{
  if(!window.QRCode){
   await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='./vendor/qrcode.min.js';script.async=true;
    script.onload=resolve;script.onerror=()=>reject(Error('QR 繪製元件無法載入'));
    document.head.appendChild(script);
   });
  }
  if(currentWorkforceQr()!==issued||$('wmQrGraphic')!==root)return;
  new window.QRCode(root,{text:qrUrl(issued.token),width:240,height:240,
   correctLevel:window.QRCode.CorrectLevel.M});
 }catch(err){if(currentWorkforceQr()===issued&&$('wmQrGraphic')===root){root.textContent='QR 圖碼無法顯示，請使用下方連結。';banner(err.message,true);}}
}
function qrPage(){
 heading();
 if(app.mode!=='real'||!app.token){
  $('appContent').innerHTML=panel('企業員工身分確認',
   '<div class="notice">請先切換正式企業並登入，才可以使用動態 QR 打卡。公開 Demo 不接受真實 QR 身分打卡。</div>');
  return;
 }
 const conf=app.data?.qrSettings||[];
 const branches=app.data?.branches||[];
 const issued=currentWorkforceQr();
 let html=panel('員工掃描後打卡',
  '<p class="muted">相機掃描 QR 後會帶入短效憑證；資料庫以已登入員工身分和伺服器時間驗證。</p>'+
  '<div class="field"><label for="wmQrToken">QR 代碼（掃描後自動帶入）</label>'+
  '<input id="wmQrToken" maxlength="48" value="'+esc(app.qrToken)+'" placeholder="輸入 48 碼短效代碼"></div>'+
  '<div class="flex">'+['IN','OUT','BREAK_START','BREAK_END'].map(k=>
   '<button class="btn" data-qr-action="clock" data-kind="'+k+'">'+esc(kind(k))+'</button>').join('')+'</div>'+
  '<div class="notice">QR 是短效場域憑證，不等於 GPS 定位。企業如強制 GPS，必須另行明確允許 QR 替代後，才可不提供定位打卡。</div>');
 if(manager()){
  let active='';
  if(issued){
   active='<div class="inset" id="wmQrIssued" role="status"><div id="wmQrGraphic"></div>'+
    '<p>門市：'+esc(issued.branchName)+'</p>'+
    '<p>QR 有效至：'+esc(taiStamp(issued.expires_at))+'</p>'+
    '<p><a href="'+esc(qrUrl(issued.token))+'" target="_blank" rel="noopener">測試 QR 連結</a></p></div>';
  }
  html=panel('主管產生門市 QR',
   '<div class="field"><label>門市</label><select id="wmQrBranch">'+options(branches,x=>x.name,issued?.branchId)+'</select></div>'+
   '<button class="btn primary" data-qr-action="issue">產生 90 秒 QR</button>'+active)+html;
 }
 const rows=branches.map(b=>{
  const c=conf.find(x=>x.branch_id===b.id)||{};
  return tr([esc(b.name),c.enabled?'已啟用':'未啟用',
   c.allow_gps_replacement?'可替代 GPS':'仍依 GPS 規則']);
 });
 html+=panel('門市 QR 安全設定',
  table(['分店','QR 打卡','定位要求'],rows),
  ['owner','hr'].includes(role())?'<button class="btn" data-qr-action="settings">修改 QR 規則</button>':'');
 $('appContent').innerHTML=html;
 if(issued&&manager())void drawWorkforceQr(issued);
}
const oldQrRender=render;
render=function(){
 oldQrRender();
 if(app.tab==='qr'&&app.data)qrPage();
};
function showQrSettingsForm(){
 if(app.mode!=='real'||!['owner','hr'].includes(role()))throw Error('需要企業負責人或人資權限');
 showExtraForm('門市 QR 打卡設定','qr_setting',[
  {name:'branch_id',label:'門市',html:branchFilter()},
  {name:'enabled',label:'是否啟用',html:selectField('enabled',
   '<option value="true">啟用</option><option value="false">停用</option>')},
  {name:'allow_gps_replacement',label:'是否允許 QR 取代 GPS',html:selectField('allow_gps_replacement',
   '<option value="false">不允許，仍須 GPS</option><option value="true">允許短效 QR 替代定位</option>')}
 ],'儲存 QR 設定');
}
async function issueWorkforceQr(){
 if(!app.token||!manager()||app.mode!=='real')throw Error('需登入主管帳號');
 const branchId=$('wmQrBranch')?.value,branch=app.data?.branches?.find(row=>row.id===branchId);
 if(!branch)throw Error('請選擇目前企業的門市');
 const scope=wfWorkspaceScope(), serial=++wfQrIssueSerial;
 let result;
 try{
  result=await call('/rest/v1/rpc/wm_issue_qr','POST',
   {p_tenant:app.tenantId,p_branch:branchId},app.token);
 }catch(err){
  if(serial!==wfQrIssueSerial||scope!==wfWorkspaceScope()||app.tab!=='qr')return;
  throw err;
 }
 if(serial!==wfQrIssueSerial||scope!==wfWorkspaceScope()||app.tab!=='qr'||!manager())return;
 const remaining=Date.parse(result?.expires_at)-Date.now();
 if(!/^[0-9a-f]{48}$/i.test(result?.token||'')||!Number.isFinite(remaining)||remaining<=0)
  throw Error('未取得有效的門市 QR，請重新產生');
 clearTimeout(wfQrExpiryTimer);
 const issued={scope,branchId,branchName:branch.name,token:result.token,expires_at:result.expires_at};
 app.issuedQr=issued;
 wfQrExpiryTimer=setTimeout(()=>expireWorkforceQr(issued),remaining);
 qrPage();
 banner('90 秒 QR 已產生，超過有效期限請重新產生');
}
async function clockWorkforceQr(kindValue){
 if(app.mode!=='real'||!app.token)throw Error('請先登入正式企業');
 const token=($('wmQrToken')?.value||app.qrToken||'').trim();
 if(!/^[0-9a-f]{48}$/i.test(token))throw Error('沒有有效的 48 碼 QR 憑證');
 const result=await call('/rest/v1/rpc/wm_clock_qr','POST',
  {p_token:token,p_kind:kindValue,p_key:crypto.randomUUID()},app.token);
 app.qrToken='';
 const u=new URL(location.href);
 if(u.searchParams.has('wqr')){
  u.searchParams.delete('wqr');
  history.replaceState(null,'',u.pathname+u.search+u.hash);
 }
 await reload(true);
 banner('已完成 '+kind(kindValue)+'：'+taiStamp(result.server_at));
}
document.addEventListener('click',async e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-qr-action]');if(!b||b.disabled)return;
 b.disabled=true;
 try{
  if(b.dataset.qrAction==='settings')showQrSettingsForm();
  else if(b.dataset.qrAction==='issue')await issueWorkforceQr();
  else if(b.dataset.qrAction==='clock')await clockWorkforceQr(b.dataset.kind);
 }catch(err){banner(err.message,true);}
 finally{b.disabled=false;}
});



/* HR-RPT-02/03/05: privacy-preserving date/employee/department filtering and personal CSV. */
app.attendanceDetail=null;
app.attendanceDetailDraft=null;
let wfAttendanceDetailGeneration=0;
const wfRawReportMaxRows=5000;
// The weekly panel redraws the report tab. Keep unsubmitted detail filters separate
// from verified/downloadable results, and never bring a draft to a different workspace.
function wfAttendanceDetailDraftInScope(){
 const draft=app.attendanceDetailDraft;
 return draft?.scope===wfWorkspaceScope()&&draft.role===role()?draft.values:null;
}
function wfDetailFilterOptions(items,label,selected){
 if(selected&&!items.some(item=>item.id===selected))
  return '<option value="'+esc(selected)+'" selected disabled>原篩選已不可用，請重新選擇</option>'+options(items,label);
 return options(items,label,selected);
}
function wfAttendanceDetailInScope(){
 const detail=app.attendanceDetail;
 if(detail?.scope!==wfWorkspaceScope())return null;
 if(detail.mode==='events'&&(detail.rawSnapshot!==app.data||detail.rawRole!==role()))return null;
 return detail;
}
function wfCurrentAttendanceDetail(){
 const detail=wfAttendanceDetailInScope();
 return detail?.generation===wfAttendanceDetailGeneration?detail:null;
}
function wfInvalidateAttendanceDetail(message,mode){
 const generation=++wfAttendanceDetailGeneration,detail=app.attendanceDetail;
 // Keep the last completed filter choices, not its personal data or downloadable snapshot.
 if(detail)app.attendanceDetail={...detail,rows:[],eventCount:0};
 if(message){
  $('appContent')?.querySelectorAll('[data-extra="exportAttendanceDetail"],[data-extra="exportAttendanceXlsx"]')
   .forEach(button=>{button.disabled=true;});
  const rows=$('detailResultRows'),label=$('detailResultStatus');
  if(rows)rows.innerHTML=table(wfDetailHeaders(mode||detail?.mode),[]);
  if(label)label.textContent=message;
 }
 return generation;
}
function reportCell(v){
 const x=String(v??'');return '"'+(/^\s*[=+\-@]/.test(x)?"'"+x:x).replaceAll('"','""')+'"';
}
const wfDetailPunchHeaders=['員工編號','員工姓名','職稱','班次開始日','上班時間','下班時間','實際工作分鐘','資料狀態'];
const wfDetailEventHeaders=['員工編號','員工姓名','職稱','打卡時間（台灣）','資料庫時間（含時區）','事件','來源'];
const wfDetailEventKinds=new Set(['IN','OUT','BREAK_START','BREAK_END']);
const wfDetailEventSources=new Map([['web','網頁'],['liff','LINE'],['qr','門市 QR'],['admin_demo','示範']]);
const wfDetailLeaveHeaders=['員工編號','員工姓名','職稱','假別','核准開始','核准結束','查詢區間重疊分鐘'];
const wfDetailCompareHeaders=['員工編號','員工姓名','職稱','台灣起始日','已發布班表區間分鐘','原始打卡觀察分鐘','差異分鐘（觀察－排班）','對照結果'];
function wfDetailHeaders(mode){
 return mode==='events'?wfDetailEventHeaders:mode==='leave'?wfDetailLeaveHeaders:mode==='compare'?wfDetailCompareHeaders:wfDetailPunchHeaders;
}
function wfReportDetailCriteria(){
 const selected=$('detailMode')?.value,mode=['events','leave','compare'].includes(selected)?selected:'punch';
 return {from:$('detailFrom')?.value,to:$('detailTo')?.value,branchId:$('detailBranch')?.value||'',
  departmentId:$('detailDepartment')?.value||'',memberId:$('detailMember')?.value||'',
  jobTitle:$('detailJobTitle')?.value.trim()||'',mode,
  leaveKind:mode==='leave'?$('detailLeaveKind')?.value.trim()||'':''};
}
function wfDetailValues(row,mode){
 if(mode==='events')return [row.code,row.name,row.jobTitle,row.displayAt,row.rawAt,row.event,row.source];
 if(mode==='leave')return [row.code,row.name,row.jobTitle,row.leaveLabel,row.inAt,row.outAt,row.overlapMinutes];
 if(mode==='compare')return [row.code,row.name,row.jobTitle,row.day,row.plannedMinutes,row.observedMinutes,row.deltaMinutes,row.comparisonStatus];
 return [row.code,row.name,row.jobTitle,row.day,row.inAt,row.outAt||'',row.workMinutes,row.incomplete?'未完成':'已配對'];
}
// Workbook-only OOXML packaging. No external relationships, macros, formulas or ZIP dependencies.
function wfXlsxText(value){
 const text=String(value??'');
 if(text.length>32767)throw Error('欄位超出 Excel 可保存的長度，未產生檔案');
 // SpreadsheetML reserves _xHHHH_; preserve literal occurrences. Use its required CR escape.
 return text.replace(/_(?=x[0-9a-f]{4}_)/gi,'_x005F_')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu,'\uFFFD')
  .replaceAll('\r','_x000D_').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
function wfDetailXlsxParts(rows,mode){
 const ss='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const packageRel='http://schemas.openxmlformats.org/package/2006/relationships';
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const sht=mode==='schedule'?'排班表':mode==='events'?'原始打卡事件':mode==='leave'?'已核准請假':mode==='compare'?'排班出勤對照':'出勤明細';
 let sheetUnits=0;
 const worksheet=rows.map((row,i)=>{
  const at=i+1;
  const markup='<row r="'+at+'">'+row.map((value,j)=>{
   const address=String.fromCharCode(65+j)+at;
   if(value==null)return '<c r="'+address+'"/>';
   return typeof value==='number'&&Number.isFinite(value)?
    '<c r="'+address+'" t="n"><v>'+value+'</v></c>':
    '<c r="'+address+'" t="inlineStr"><is><t xml:space="preserve">'+wfXlsxText(value)+'</t></is></c>';
  }).join('')+'</row>';
  sheetUnits+=markup.length;if(sheetUnits>8*1024*1024)throw Error('Excel 檔案過大，請縮短查詢期間');
  return markup;
 }).join('');
 return [
  ['[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
   '<Default Extension="xml" ContentType="application/xml"/>'+
   '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
   '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
  ['_rels/.rels','<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
  ['xl/workbook.xml','<workbook xmlns="'+ss+'" xmlns:r="'+rel+'"><sheets><sheet name="'+sht+'" sheetId="1" r:id="rId1"/></sheets></workbook>'],
  ['xl/_rels/workbook.xml.rels','<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
  ['xl/worksheets/sheet1.xml','<worksheet xmlns="'+ss+'"><sheetData>'+worksheet+'</sheetData></worksheet>']
 ].map(([name,contents])=>[name,xml+contents]);
}
function wfDetailXlsxBlob(rows,mode){
 const encoder=new TextEncoder(),files=wfDetailXlsxParts(rows,mode);
 const local=[],central=[];
 let offset=0,directorySize=0;
 for(const [path,contents] of files){
  const name=encoder.encode(path),data=encoder.encode(contents);
  if(offset+data.length>8*1024*1024)throw Error('Excel 檔案過大，請縮短查詢期間');
  let crc=0xFFFFFFFF;
  for(const byte of data){
   crc^=byte;
   for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xEDB88320:0);
  }
  crc=(crc^0xFFFFFFFF)>>>0;
  const entry=new Uint8Array(30+name.length),v=new DataView(entry.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(12,33,true);
  v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);
  v.setUint16(26,name.length,true);entry.set(name,30);
  const dir=new Uint8Array(46+name.length),dv=new DataView(dir.buffer);
  dv.setUint32(0,0x02014b50,true);dv.setUint16(4,20,true);dv.setUint16(6,20,true);dv.setUint16(14,33,true);
  dv.setUint32(16,crc,true);dv.setUint32(20,data.length,true);dv.setUint32(24,data.length,true);
  dv.setUint16(28,name.length,true);dv.setUint32(42,offset,true);dir.set(name,46);
  local.push(entry,data);central.push(dir);offset+=entry.length+data.length;directorySize+=dir.length;
 }
 const end=new Uint8Array(22),ev=new DataView(end.buffer);
 ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);
 ev.setUint32(12,directorySize,true);ev.setUint32(16,offset,true);
 return new Blob([...local,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function reportDownload(){return wfReportDetailExport('csv');}
function wfReportDetailExport(format){
 const data=wfCurrentAttendanceDetail();
 if(!data)throw Error('請先查詢目前企業的出勤明細');
 if(JSON.stringify(wfReportDetailCriteria())!==data.criteriaKey)throw Error('篩選條件已變更，請先重新查詢');
 const rows=[wfDetailHeaders(data.mode),...data.rows.map(r=>wfDetailValues(r,data.mode))];
 const isExcel=format==='xlsx';
 const blob=isExcel?wfDetailXlsxBlob(rows,data.mode):
  new Blob(['\uFEFF'+rows.map(r=>r.map(v=>typeof v==='number'&&Number.isFinite(v)?'"'+v+'"':reportCell(v)).join(',')).join('\r\n')],
   {type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='workforce-'+(data.mode==='events'?'punch-events':data.mode==='leave'?'approved-leave':data.mode==='compare'?'schedule-attendance-comparison':'attendance')+'-'+data.from+'-'+data.to+(isExcel?'.xlsx':'.csv');
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function attendanceRows(events,from,to,findMember=person){
 const rows=[];
 const byMember=new Map();
 for(const p of events){
  if(!byMember.has(p.member_id))byMember.set(p.member_id,[]);
  byMember.get(p.member_id).push(p);
 }
 for(const [memberId,items] of byMember){
  const member=findMember(memberId);if(!member)continue;
  items.sort((a,b)=>a.punched_at.localeCompare(b.punched_at));
  let started=null,segment=null,minutes=0;
  const finish=(last,incomplete)=>{
   if(!started)return;
   if(!incomplete&&segment&&last){
    minutes+=Math.max(0,(Date.parse(last)-Date.parse(segment))/60000);
   }
   const day=taiDay(started);
   if(day>=from&&day<=to)rows.push({
    member_id:memberId,code:member.employee_code,name:member.display_name,jobTitle:member.job_title||'',
    branch_id:member.branch_id,department_id:member.department_id,
    day,inAt:taiStamp(started),outAt:last?taiStamp(last):'',
    workMinutes:incomplete?0:Math.round(minutes),incomplete
   });
   started=null;segment=null;minutes=0;
  };
  for(const p of items){
   if(p.kind==='IN'){
    if(started)finish(null,true);
    started=p.punched_at;segment=p.punched_at;minutes=0;
   }else if(p.kind==='BREAK_START'&&started&&segment){
    minutes+=Math.max(0,(Date.parse(p.punched_at)-Date.parse(segment))/60000);
    segment=null;
   }else if(p.kind==='BREAK_END'&&started&&!segment){
    segment=p.punched_at;
   }else if(p.kind==='OUT'&&started){
    finish(p.punched_at,false);
   }
  }
  if(started)finish(null,true);
 }
 return rows.sort((a,b)=>a.day.localeCompare(b.day)||a.code.localeCompare(b.code));
}
function wfCompareReportRows(events,shifts,from,to,permitted){
 const key=(id,day)=>id+'|'+day;
 const daily=new Map();
 const get=(id,day)=>{
  if(day<from||day>to)return null;
  const m=permitted.get(id);
  if(!m)throw Error('出勤對照的人員不符合查詢範圍');
  const k=key(id,day);
  if(!daily.has(k))daily.set(k,{day,code:m.employee_code,name:m.display_name,jobTitle:m.job_title||'',
   planned:[],observed:[],unpaired:false});
  return daily.get(k);
 };
 const planned=shifts.map(s=>{
  const start=Date.parse(s.starts_at),end=Date.parse(s.ends_at);
  if(s.status!=='published'||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)
   throw Error('已發布班次時間無法確認，未產生對照');
  return {member:s.member_id,start,end,day:taiDay(new Date(start).toISOString())};
 }).sort((a,b)=>a.start-b.start||a.end-b.end);
 const lastPlan=new Map();
 for(const span of planned){
  const prior=lastPlan.get(span.member);
  if(prior&&prior.day!==span.day&&prior.end>span.start)
   throw Error('同一員工的跨日已發布班次互相重疊，未產生對照');
  lastPlan.set(span.member,{day:span.day,end:prior?Math.max(prior.end,span.end):span.end});
  get(span.member,span.day)?.planned.push([span.start,span.end]);
 }
 const list=events.map(r=>{
  const time=Date.parse(r.punched_at);
  if(!Number.isFinite(time)||!['IN','OUT','BREAK_START','BREAK_END'].includes(r.kind))
   throw Error('原始打卡格式無法確認，未產生對照');
  return {...r,punched_at:new Date(time).toISOString(),time};
 }).sort((a,b)=>a.time-b.time||String(a.id).localeCompare(String(b.id)));
 const states=new Map();
 const recordProblem=(id,time)=>{
  const day=get(id,taiDay(new Date(time).toISOString()));
  if(day)day.unpaired=true;
 };
 // Check the existing raw pairing's evidence. An open/error day never masquerades
 // as zero worked minutes, even if another session in the same day paired.
 for(const r of list){
  const active=states.get(r.member_id);
  if(r.kind==='IN'){
   if(active)recordProblem(r.member_id,active.start);
   states.set(r.member_id,{start:r.time,last:r.time,phase:'work',bad:false});
   continue;
  }
  if(!active){recordProblem(r.member_id,r.time);continue;}
  if(r.time<=active.last||r.time-active.start>36*3600000)active.bad=true;
  active.last=r.time;
  if(r.kind==='BREAK_START'){
   if(active.phase!=='work')active.bad=true;
   active.phase='break';
  }else if(r.kind==='BREAK_END'){
   if(active.phase!=='break')active.bad=true;
   active.phase='work';
  }else{
   if(active.bad||active.phase==='break')recordProblem(r.member_id,active.start);
   if(r.time-active.start>36*3600000)recordProblem(r.member_id,r.time);
   states.delete(r.member_id);
  }
 }
 for(const [member,state] of states)recordProblem(member,state.start);
 for(const parsed of attendanceRows(list,from,to,id=>permitted.get(id))){
  const row=get(parsed.member_id,parsed.day);
  if(parsed.incomplete)row.unpaired=true;else row.observed.push(parsed.workMinutes);
 }
 const unionMinutes=spans=>{
  if(!spans.length)return null;
  let first=null,end=null,total=0;
  for(const [a,b] of spans.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
   if(first===null){first=a;end=b;}
   else if(a<=end)end=Math.max(end,b);
   else{total+=end-first;first=a;end=b;}
  }
  return Math.round((total+end-first)/60000);
 };
 return [...daily.values()].map(d=>{
  const plannedMinutes=unionMinutes(d.planned);
  const observedMinutes=!d.unpaired&&d.observed.length?d.observed.reduce((sum,m)=>sum+m,0):null;
  const comparable=plannedMinutes!==null&&observedMinutes!==null;
  return {code:d.code,name:d.name,jobTitle:d.jobTitle,day:d.day,plannedMinutes,observedMinutes,
   deltaMinutes:comparable?observedMinutes-plannedMinutes:null,
   comparisonStatus:d.unpaired?'原始打卡不完整':comparable?'已配對可比較':plannedMinutes===null?'無已發布排班':'無原始打卡'};
 }).sort((a,b)=>a.day.localeCompare(b.day)||a.code.localeCompare(b.code));
}
async function wfReadCompletePunchReport(table,filters,tenant,check,maximum){
 const countParams=new URLSearchParams(filters);
 countParams.set('tenant_id','eq.'+tenant);
 countParams.set('select','id');countParams.set('limit','1');
 countParams.delete('order');
 const count=async()=>{
  check();
  const n=await call('/rest/v1/'+table+'?'+countParams,'HEAD',null,app.token);
  check();
  if(!Number.isSafeInteger(n)||n<0||n>maximum)throw Error('原始打卡的查詢範圍無法確認或合計超過 5,000 筆，請縮小查詢範圍');
  return n;
 };
 const before=await count();
 const rows=before?await wfReadTenantKeyset(table,filters,tenant,check,'原始打卡明細',maximum):[];
 if(rows.length!==before||await count()!==before)throw Error('原始打卡來源不完整或已變更，請重新查詢');
 return rows;
}
function wfRawPunchRows(events,permitted){
 return events.map(r=>{
  const time=Date.parse(r.punched_at),m=permitted.get(r.member_id);
  if(!m||!Number.isFinite(time)||!wfDetailEventKinds.has(r.kind)||!wfDetailEventSources.has(r.source))
   throw Error('原始打卡格式無法確認，未產生明細');
  // Preserve the returned database timestamp, including its offset and sub-millisecond precision.
  return {id:r.id,time,code:m.employee_code,name:m.display_name,jobTitle:m.job_title||'',
   displayAt:taiStamp(r.punched_at),rawAt:r.punched_at,event:kind(r.kind),source:wfDetailEventSources.get(r.source)};
 }).sort((a,b)=>a.time-b.time||a.rawAt.localeCompare(b.rawAt)||String(a.id).localeCompare(String(b.id)));
}
async function runAttendanceDetail(){
 const expected=wfAttendanceDetailGeneration+1;
 try{return await wfRunAttendanceQuery();}
 catch(error){
  if(expected===wfAttendanceDetailGeneration&&app.tab==='reports'){
   const status=$('detailResultStatus');
   if(status)status.textContent='查詢失敗。未顯示或匯出舊資料，請重試。';
  }
  throw error;
 }
}
async function wfRunAttendanceQuery(weekly=null){
 const scope=wfWorkspaceScope(),tenant=app.tenantId,userId=app.user?.id,mode=app.mode;
 const criteria=weekly?{from:weekly.from,to:weekly.to,branchId:'',departmentId:'',memberId:'',jobTitle:'',mode:'weekly',leaveKind:''}:wfReportDetailCriteria(),
  criteriaKey=JSON.stringify(criteria);
 const {from,to,branchId,departmentId,memberId,jobTitle,mode:reportMode,leaveKind}=criteria;
 const isRaw=reportMode==='events',previewData=app.data;
 const generation=weekly?null:wfInvalidateAttendanceDetail('正在查詢明細；查詢完成前不能下載。',reportMode),
  rawRole=isRaw?role():null;
 const assertScope=()=>{
  if(scope!==wfWorkspaceScope()||(!weekly&&generation!==wfAttendanceDetailGeneration)||
     (isRaw&&(app.tab!=='reports'||previewData!==app.data||rawRole!==role())))
   throw Error('企業、報表頁、篩選條件或登入身分已變更，取消明細查詢');
 };
 const assertCriteria=()=>{if(weekly)return weekly.check();if(JSON.stringify(wfReportDetailCriteria())!==criteriaKey)
  throw Error('篩選條件已變更，請重新查詢');};
 if(!weekly&&['detailBranch','detailDepartment','detailMember'].some(id=>$(id)?.selectedOptions?.[0]?.disabled))
  throw Error('原篩選條件已不可用，請重新選擇');
 if(!from||!to||to<from||dayAdd(from,30)<to)throw Error('查詢日期必須在連續 31 日內');
 if(jobTitle.length>80||leaveKind.length>48)throw Error('職稱或假別超過查詢長度');
 const isLeave=reportMode==='leave',compare=reportMode==='compare',extended=compare||weekly,ownOnly=mode!=='demo'&&!manager();
 const startMs=Date.parse(from+'T00:00:00+08:00'),endMs=Date.parse(dayAdd(to,1)+'T00:00:00+08:00');
 const branchDeptMember=(m)=>(!branchId||m.branch_id===branchId)&&(!departmentId||m.department_id===departmentId)&&
  (!memberId||m.id===memberId)&&(!jobTitle||m.job_title===jobTitle)&&(!ownOnly||m.user_id===userId);
 const checkRaw=()=>{assertScope();assertCriteria();};
 const readPages=async(table,filters,label,maximum=wfRawReportMaxRows)=>{
  if(isRaw)return wfReadCompletePunchReport(table,filters,tenant,checkRaw,maximum);
  if(weekly)return wfReadTenantKeyset(table,filters,tenant,()=>{assertScope();assertCriteria();},'七日工時');
  const count=500,seen=new Set(),rows=[];
  for(let offset=0;offset<=5000;offset+=count){
   assertScope();assertCriteria();
   const params=new URLSearchParams(filters);
   params.set('tenant_id','eq.'+tenant);
   params.set('limit',count);params.set('offset',offset);
   const chunk=await query(table,params.toString());
   assertScope();assertCriteria();
   if(!Array.isArray(chunk)||chunk.length>count)throw Error(label+'回應不完整，請重新查詢');
   for(const r of chunk){
    if(!r.id||r.tenant_id!==tenant||seen.has(r.id))throw Error(label+'查詢時有資料異動，請重新查詢');
    seen.add(r.id);rows.push(r);
   }
   if(rows.length>5000)throw Error(label+'超過 5,000 筆，請縮小查詢範圍');
   if(chunk.length<count)return rows;
  }
  throw Error(label+'查詢範圍過大，請縮小範圍');
 };
 const datePredicate=(r)=>r.kind==='leave'&&r.status==='approved'&&(!leaveKind||r.leave_kind===leaveKind)&&
   Date.parse(r.starts_at)<endMs&&Date.parse(r.ends_at)>startMs;
 const inRawRange=r=>Number.isFinite(Date.parse(r.punched_at))&&Date.parse(r.punched_at)>=startMs&&Date.parse(r.punched_at)<endMs;
 let entries=[],people=[],published=[],rawOwn=null;
 if(mode==='demo'){
  entries=isLeave?(previewData?.requests||[]).filter(datePredicate):[...(previewData?.punches||[])];
  if(isRaw)entries=entries.filter(inRawRange);
  people=(previewData?.members||[]).filter(branchDeptMember);
  if(compare)published=(previewData?.shifts||[]).filter(s=>s.status==='published'&&people.some(m=>m.id===s.member_id));
 }else{
  if(ownOnly&&!userId)throw Error('無法確認員工身分');
  if(isRaw){
   if(!app.token||!userId)throw Error('請先登入有效的企業帳號');
   rawOwn=await wfVerifyScopedScheduleRole(tenant,userId,rawRole,checkRaw,'原始打卡');
  }
  const memberFilter={select:'id,tenant_id,user_id,employee_code,display_name,branch_id,department_id,job_title',order:'id.asc'};
  if(memberId)memberFilter.id='eq.'+memberId;
  if(branchId)memberFilter.branch_id='eq.'+branchId;
  if(departmentId)memberFilter.department_id='eq.'+departmentId;
  if(jobTitle)memberFilter.job_title='eq.'+jobTitle;
  if(ownOnly)memberFilter.user_id='eq.'+userId;
  people=await readPages('wm_members',memberFilter,'員工');
  if(isRaw&&people.some(m=>!branchDeptMember(m)||(ownOnly&&m.id!==rawOwn.id)))
   throw Error('原始打卡的人員回應超出查詢範圍，請重新查詢');
  people=people.filter(branchDeptMember);
  if(people.some(m=>!/^[a-z0-9-]+$/i.test(m.id)))throw Error('無法確認員工範圍，請重新查詢');
  const eventsFilter=isLeave?{select:'id,tenant_id,member_id,kind,status,leave_kind,leave_policy_id,starts_at,ends_at',
   kind:'eq.leave',status:'eq.approved',starts_at:'lt.'+new Date(endMs).toISOString(),
   ends_at:'gt.'+new Date(startMs).toISOString(),order:'starts_at.asc,id.asc'}:
   {select:'tenant_id,member_id,kind,punched_at,id'+(isRaw?',source':''),
    punched_at:'gte.'+new Date(isRaw?startMs:Date.parse(dayAdd(from,extended?-2:-1)+'T00:00:00+08:00')).toISOString(),
    order:'punched_at.asc,id.asc'};
  if(isLeave&&leaveKind)eventsFilter.leave_kind='eq.'+leaveKind;
  const params=new URLSearchParams(eventsFilter);
  if(!isLeave)params.append('punched_at','lt.'+new Date(isRaw?endMs:Date.parse(dayAdd(to,extended?3:2)+'T00:00:00+08:00')).toISOString());
  // Only fetch events for the already filtered, RLS-visible employee IDs. Bound the
  // IN URL size and require the entire scoped result or fail without a partial export.
  for(let offset=0;offset<people.length;offset+=50){
   const ids=people.slice(offset,offset+50).map(row=>row.id),allowed=new Set(ids);
   params.set('member_id','in.('+ids.join(',')+')');
   const batch=await readPages(isLeave?'wm_requests':'wm_punches',params,isLeave?'核准請假':'打卡事件',
    isRaw?wfRawReportMaxRows-entries.length:undefined);
   if(batch.some(r=>!allowed.has(r.member_id)))throw Error('明細回應超出員工範圍，請重新查詢');
   if(isRaw&&batch.some(r=>!inRawRange(r)))throw Error('打卡事件超出所選期間，未產生原始明細');
   if(weekly&&batch.some(r=>!Number.isFinite(Date.parse(r.punched_at))||
    Date.parse(r.punched_at)<Date.parse(params.get('punched_at').slice(4))||
    Date.parse(r.punched_at)>=Date.parse(params.getAll('punched_at')[1].slice(3))))
    throw Error('打卡事件超出所選期間，未產生週報');
   entries.push(...batch);
   if(entries.length>5000)throw Error(weekly?'打卡事件超過 5,000 筆，未產生七日工時，請改用明細篩選':'明細超過 5,000 筆，請縮小查詢範圍');
   if(compare){
    const filters=new URLSearchParams({select:'id,tenant_id,member_id,status,starts_at,ends_at',status:'eq.published',
     member_id:'in.('+ids.join(',')+')',order:'starts_at.asc,id.asc'});
    // Read overlapping plans to detect conflicts crossing the view's first midnight.
    // The report still attributes each whole interval to its Taiwan start date.
    filters.set('ends_at','gt.'+new Date(startMs).toISOString());
    filters.set('starts_at','lt.'+new Date(endMs).toISOString());
    const plan=await readPages('wm_shifts',filters,'已發布班次');
    if(plan.some(s=>!allowed.has(s.member_id)||s.status!=='published'||
      Date.parse(s.ends_at)<=startMs||Date.parse(s.starts_at)>=endMs))throw Error('已發布班表不符合查詢範圍');
    published.push(...plan);
    if(published.length>5000)throw Error('已發布班次超過 5,000 筆，請縮小查詢範圍');
   }
  }
  if(isLeave)entries=entries.filter(datePredicate);
  if(isRaw&&(await wfVerifyScopedScheduleRole(tenant,userId,rawRole,checkRaw,'原始打卡')).id!==rawOwn.id)
   throw Error('原始打卡的查閱身分已變更，請重新查詢');
 }
 const permitted=new Map(people.map(m=>[m.id,m]));
 entries=entries.filter(r=>permitted.has(r.member_id));
 const leaveLabels=new Map((previewData?.leavePolicies||[]).map(p=>[p.id,p.label]));
 const rows=isLeave?entries.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id)).map(r=>{
  const m=permitted.get(r.member_id);
  const overlapMinutes=Math.round((Math.min(Date.parse(r.ends_at),endMs)-Math.max(Date.parse(r.starts_at),startMs))/60000);
  return {code:m.employee_code,name:m.display_name,jobTitle:m.job_title||'',leaveLabel:leaveLabels.get(r.leave_policy_id)||kind(r.leave_kind),
   inAt:taiStamp(r.starts_at),outAt:taiStamp(r.ends_at),overlapMinutes};
 }):isRaw?wfRawPunchRows(entries,permitted):extended?wfCompareReportRows(entries,published,from,to,permitted):attendanceRows(entries,from,to,id=>permitted.get(id));
 assertScope();assertCriteria();
 if(weekly)return {people,entries,rows};
 app.attendanceDetail={...criteria,scope,criteriaKey,rows,eventCount:entries.length,generation,
  ...(isRaw?{rawRole,rawSnapshot:previewData}:{})};
 app.attendanceDetailDraft=null;
 render();
}
const beforeAttendanceReport=reports;
reports=function(){
 beforeAttendanceReport();
 const me=app.mode==='demo'||manager()?app.data.members||[]:
  (app.data.members||[]).filter(m=>m.user_id===app.user?.id);
 const d=wfCurrentAttendanceDetail(),saved=wfAttendanceDetailDraftInScope()||wfAttendanceDetailInScope(),rows=d?.rows||[],
  isLeave=saved?.mode==='leave',compare=saved?.mode==='compare',isRaw=saved?.mode==='events';
 const jobs=[...new Set(me.map(m=>m.job_title).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-TW'));
 const leaveKinds=[...new Set(['annual','personal','sick','other',...(app.data.leavePolicies||[]).map(p=>p.leave_kind)].filter(Boolean))];
 const dates='<div class="toolbar">'+
  '<div class="field"><label for="detailFrom">起日</label><input type="date" id="detailFrom" value="'+esc(saved?.from??dayAdd(today(),-7))+'"></div>'+
  '<div class="field"><label for="detailTo">迄日</label><input type="date" id="detailTo" value="'+esc(saved?.to??today())+'"></div>'+
  '<div class="field"><label for="detailBranch">分店</label><select id="detailBranch"><option value="">全部</option>'+
  wfDetailFilterOptions(app.data.branches||[],x=>x.name,saved?.branchId)+'</select></div>'+
  '<div class="field"><label for="detailDepartment">部門</label><select id="detailDepartment"><option value="">全部</option>'+
  wfDetailFilterOptions(app.data.departments||[],x=>x.name,saved?.departmentId)+'</select></div>'+
  '<div class="field"><label for="detailMember">員工</label><select id="detailMember"><option value="">全部</option>'+
  wfDetailFilterOptions(me,x=>x.display_name,saved?.memberId)+'</select></div>'+
  '<div class="field"><label for="detailJobTitle">職稱</label><input id="detailJobTitle" maxlength="80" list="detailJobTitles" placeholder="全部職稱" value="'+esc(saved?.jobTitle||'')+'">'+
  '<datalist id="detailJobTitles">'+jobs.map(n=>'<option value="'+esc(n)+'"></option>').join('')+'</datalist></div>'+
  '<div class="field"><label for="detailMode">明細種類</label><select id="detailMode"><option value="punch">打卡配對工時</option>'+
  '<option value="events" '+(isRaw?'selected':'')+'>逐筆原始打卡</option>'+
  '<option value="leave" '+(isLeave?'selected':'')+'>已核准請假</option>'+
  '<option value="compare" '+(compare?'selected':'')+'>排班與原始出勤對照</option></select></div>'+
  '<div class="field" id="detailLeaveField" '+(isLeave?'':'hidden')+'><label for="detailLeaveKind">假別代碼（可留空）</label>'+
  '<input id="detailLeaveKind" maxlength="48" list="detailLeaveKinds" placeholder="全部已核准假別" value="'+esc(saved?.leaveKind||'')+'">'+
  '<datalist id="detailLeaveKinds">'+leaveKinds.map(k=>'<option value="'+esc(k)+'" label="'+esc(kind(k))+'"></option>').join('')+'</datalist></div></div>'+
  '<div class="flex"><button class="btn primary" data-extra="runAttendanceDetail">查詢出勤明細</button>'+
  '<button class="btn" data-extra="exportAttendanceDetail" '+(!d?'disabled':'')+'>下載明細 CSV</button>'+
  '<button class="btn" data-extra="exportAttendanceXlsx" '+(!d?'disabled':'')+'>下載明細 Excel (.xlsx)</button></div>';
 const tableRows=rows.map(r=>tr(wfDetailValues(r,d.mode).map(x=>x==null?'—':esc(x))));
 const countLabel=isRaw?'原始打卡 '+rows.length+' 筆。包含未配對事件；按事件的台灣日期查詢，不套用補卡或推算工時。'+
  (app.mode==='demo'?' DEMO 只顯示現有示範快照。':''):isLeave?'已核准請假 '+rows.length+' 筆。顯示與查詢期間重疊的時間，不等於扣除假額。':
  compare?'已產生 '+rows.length+' 筆排班出勤對照。按台灣起始日歸類（跨夜不切割）；排班區間未扣預排休息，觀察分鐘已扣配對休息。不含請假或補卡更正。缺資料顯示 —（匯出留空），不是 0；不代表法定薪資工時。':
  '範圍內打卡事件 '+(d?.eventCount||0)+' 筆，配對 '+rows.length+' 筆。休息時段從工作分鐘扣除；不代表正式法定薪資工時。';
 $('appContent').insertAdjacentHTML('beforeend',
  panel('可篩選的出勤原始明細',dates+
  '<p class="muted" id="detailResultStatus" role="status">'+
   esc(d?countLabel:'請先查詢目前篩選條件，再查看或下載明細。')+'</p>'+
  '<div id="detailResultRows">'+table(wfDetailHeaders(saved?.mode),tableRows)+'</div>'+
  '<p class="muted">'+(isRaw?'分店／部門依員工歸屬篩選，不表示打卡地點。正式員工僅可查詢與下載本人資料。':
   '跨日班依實際上班打卡日期歸類；跨店打卡的分店須另與班表核對。正式員工僅可下載 RLS 授權的本人資料。')+'</p>'));
};
for(const event of ['input','change'])$('appContent').addEventListener(event,e=>{
 if(!['detailFrom','detailTo','detailBranch','detailDepartment','detailMember','detailJobTitle','detailMode','detailLeaveKind'].includes(e.target.id))return;
 const c=wfReportDetailCriteria(),leave=$('detailLeaveField');
 app.attendanceDetailDraft={scope:wfWorkspaceScope(),role:role(),
  values:{...c,leaveKind:$('detailLeaveKind')?.value.trim()||''}};
 if(leave)leave.hidden=c.mode!=='leave';
 wfInvalidateAttendanceDetail('條件已變更，請重新查詢，再查看或下載明細。',c.mode);
});
document.addEventListener('click',async e=>{
 if(!e.target.closest('#appContent, #pageActions'))return;
 const b=e.target.closest('[data-extra]');if(!b||b.disabled)return;
 try{
  if(b.dataset.extra==='runAttendanceDetail'){b.disabled=true;await runAttendanceDetail();}
  else if(b.dataset.extra==='exportAttendanceDetail')reportDownload();
  else if(b.dataset.extra==='exportAttendanceXlsx')wfReportDetailExport('xlsx');
 }catch(error){banner(error.message,true);}
 finally{b.disabled=false;}
});


/* Keep original PRD tabs intact, but group them before the sidebar becomes scrollable. */
(function organizeWorkforceMenu(){
 const nav=document.getElementById('nav');if(!nav)return;
 const original=[...nav.querySelectorAll('button[data-tab]')];
 const buttons=new Map(original.map(el=>[el.dataset.tab,el]));
 const groups=[
  ['工作空間',['overview','schedule','punch','qr']],
  ['人員與假勤',['requests','approvals','employees','inbox']],
  ['報表與營運',['reports','periods','anomalies','line','settings']]
 ];
 for(const [caption,tabs] of groups){
  const section=document.createElement('div');section.className='nav-section';
  section.textContent=caption;section.setAttribute('aria-hidden','true');
  nav.appendChild(section);
  for(const tab of tabs){const button=buttons.get(tab);if(button)nav.appendChild(button);}
 }
 // A future PRD tab stays visible even before its group is assigned.
 for(const button of original){if(!groups.some(group=>group[1].includes(button.dataset.tab)))nav.appendChild(button);}
 const active=nav.querySelector('button.active');
 if(active)active.setAttribute('aria-current','page');
})();


/* Workforce SaaS multi-company organization console (2026-11-06).
   The page only presents rows made visible by server-side RLS. All edits and
   invitations are authorized in authenticated PostgreSQL RPCs. */
TABS.org=['組織與權限','設定部門、主管隸屬與員工帳號，審核只限授權的管理範圍。'];
(function installWorkforceOrgTab(){
 const nav=$('nav'), anchor=nav?.querySelector('[data-tab="employees"]');
 if(anchor&&!nav.querySelector('[data-tab="org"]')){
  anchor.insertAdjacentHTML('afterend','<button type="button" data-tab="org"><span>♧</span> 組織與權限</button>');
 }
 const label=document.createElement('span');
 label.className='top-identity';label.id='wfIdentity';label.setAttribute('aria-label','目前登入身分');
 const signIn=$('authBtn');signIn?.parentElement?.insertBefore(label,signIn);
})();
const WF_ROLES={owner:'企業總管理者',hr:'人資管理者',manager:'部門／團隊主管',employee:'一般員工'};
const wfAdmin=()=>app.mode==='real'&&['owner','hr'].includes(role());
const wfManagerOptions=(selected='',exclude='')=>'<option value="">不指定上級主管</option>'+
 (app.data?.members||[]).filter(m=>m.id!==exclude&&m.status==='active'&&['owner','hr','manager'].includes(m.role))
 .map(m=>'<option value="'+esc(m.id)+'" '+(selected===m.id?'selected':'')+'>'+
 esc(m.display_name+' · '+(m.job_title||WF_ROLES[m.role]))+'</option>').join('');
const wfDeptOptions=(selected='')=>'<option value="">不指定部門</option>'+
 (app.data?.departments||[]).map(x=>'<option value="'+esc(x.id)+'" '+(selected===x.id?'selected':'')+'>'+esc(x.name)+'</option>').join('');
const wfRoleOptions=(selected='employee')=>
 ['employee','manager','hr'].filter(r=>r!=='hr'||role()==='owner').map(r=>
 '<option value="'+r+'" '+(selected===r?'selected':'')+'>'+esc(WF_ROLES[r])+'</option>').join('');
function wfMyMember(){return(app.data?.members||[]).find(m=>m.user_id===app.user?.id);}
function wfIsReport(memberId){
 const own=wfMyMember();if(!own||!memberId||memberId===own.id)return false;
 const seen=new Set();
 let member=(app.data?.members||[]).find(m=>m.id===memberId);
 while(member&&!seen.has(member.id)){
  seen.add(member.id);
  if(member.reports_to===own.id)return true;
  member=(app.data?.members||[]).find(m=>m.id===member.reports_to);
 }
 return false;
}
function wfCanReview(memberId){
 const x=(app.data?.members||[]).find(m=>m.id===memberId);
 if(!x||x.user_id===app.user?.id)return false;
 if(['owner','hr'].includes(role()))return true;
 return role()==='manager'&&wfIsReport(memberId);
}
function wfCard(member,depth=0){
 const subtitle=member.job_title||WF_ROLES[member.role]||'一般員工';
 const department=(app.data.departments||[]).find(x=>x.id===member.department_id);
 const label=member.role==='owner'?'企業管理':
  member.role==='hr'?'人資':
  member.role==='manager'?'主管':'員工';
 const dot=member.role==='owner'?'owner':member.role==='hr'?'hr':member.role==='manager'?'manager':'employee';
 const editor=wfAdmin()&&member.role!=='owner'?
  '<button class="org-edit" type="button" data-org="edit" data-id="'+esc(member.id)+'">設定層級</button>':'';
 return '<div class="org-person '+dot+'" style="--level:'+depth+'">'+
  '<span class="org-avatar">'+esc(member.display_name.slice(0,1))+'</span>'+
  '<div class="org-person-info"><strong>'+esc(member.display_name)+'</strong>'+
  '<small>'+esc(subtitle)+(department?' · '+esc(department.name):'')+'</small></div>'+
  '<span class="org-role '+dot+'">'+label+'</span>'+editor+'</div>';
}
function wfTree(){
 const members=app.data?.members||[];
 if(!members.length)return '<div class="org-empty">目前還沒有已加入的員工。請邀請第一位同事。</div>';
 const ids=new Set(members.map(m=>m.id)),used=new Set();
 const descend=(parent,depth)=>{
  if(depth>16)return '';
  const children=members.filter(m=>m.reports_to===parent).sort((a,b)=>a.role.localeCompare(b.role)||a.display_name.localeCompare(b.display_name));
  return children.map(child=>{
   if(used.has(child.id))return '';
   used.add(child.id);
   return '<div class="org-node">'+wfCard(child,depth)+
   '<div class="org-children">'+descend(child.id,depth+1)+'</div></div>';
  }).join('');
 };
 const roots=members.filter(m=>!m.reports_to||!ids.has(m.reports_to));
 let tree=roots.map(m=>{
  if(used.has(m.id))return '';
  used.add(m.id);
  return '<div class="org-node">'+wfCard(m,0)+'<div class="org-children">'+descend(m.id,1)+'</div></div>';
 }).join('');
 for(const member of members){
  if(used.has(member.id))continue;
  used.add(member.id);tree+='<div class="org-node">'+wfCard(member,0)+'</div>';
 }
 return tree;
}
function wfOrgView(){
 heading(wfAdmin()?'<button type="button" class="btn" data-org="department">新增部門</button> <button type="button" class="btn primary" data-org="invite">＋ 邀請員工</button>':'');
 const members=app.data?.members||[],active=members.filter(m=>m.status==='active');
 const title=app.data?.tenant?.name||'我的企業';
 const orgSummary='<div class="org-hero"><div><div class="org-kicker">ORGANIZATION WORKSPACE</div>'+
 '<h2>'+esc(title)+'</h2><p>一家公司一套成員名冊。主管只能審核自己管理的團隊，下屬可跨多個層級。</p></div>'+
 '<div class="org-owner-badge">'+esc(WF_ROLES[role()]||'員工')+'</div></div>';
 const stats='<div class="org-metrics">'+
 [['可見成員',active.length],['主管／組長',active.filter(m=>m.role==='manager').length],
  ['部門數',(app.data?.departments||[]).length],['待審申請',(app.data?.requests||[]).filter(r=>r.status==='pending'&&wfCanReview(r.member_id)).length]
 ].map(([name,val])=>'<div class="org-metric"><span>'+esc(name)+'</span><strong>'+val+'</strong></div>').join('')+'</div>';
 const rows=members.map(m=>{
 const supervisor=members.find(x=>x.id===m.reports_to),dept=app.data.departments?.find(x=>x.id===m.department_id);
 const c=wfAdmin()&&m.role!=='owner'?'<button type="button" class="btn small" data-org="edit" data-id="'+esc(m.id)+'">設定</button>':'—';
 return tr([esc(m.display_name),esc(m.job_title||WF_ROLES[m.role]),esc(dept?.name||'未分組'),
  esc(supervisor?.display_name||'—'),status(m.status),c]);
 });
 const legend='<div class="org-guide"><div class="org-guide-title">權限如何運作</div>'+
 '<div><b>企業總管理者</b><span>建立公司、跨部門管理、設定所有人員角色</span></div>'+
 '<div><b>人資管理者</b><span>人員邀請、層級管理、公司範圍內審核</span></div>'+
 '<div><b>主管／組長</b><span>只查看、排班與審核自己所管的下屬；組長可再管理員工</span></div>'+
 '<div><b>一般員工</b><span>本人班表、打卡、請假、加班、補卡與申請進度</span></div>'+
 '<p>角色及上下級關係保存在 Supabase；單純修改網頁無法取得權限。</p></div>';
 $('appContent').innerHTML=orgSummary+stats+'<div class="org-columns">'+
 '<section class="org-surface"><div class="org-section-head"><div><h2>組織架構</h2><p>由上往下設定主管與直屬成員</p></div></div>'+
 '<div class="org-tree">'+wfTree()+'</div></section>'+
 '<section class="org-surface">'+legend+'</section></div>'+
 '<section class="org-surface"><div class="org-section-head"><div><h2>員工名冊與管理鏈</h2><p>各企業資料完全獨立，只有授權者能調整角色與上級。</p></div>'+
 (wfAdmin()?'<button class="btn primary" data-org="invite">邀請新員工</button>':'')+'</div>'+
 table(['員工','職稱／角色','所屬部門','直屬主管','狀態','管理'],rows)+'</section>';
}
function wfInviteModal(){
 if(!wfAdmin())throw Error('只有企業管理者可以邀請員工');
 openModal('邀請員工加入企業',modalForm('wf_org_invite',[
 {name:'p_email',label:'員工登入 Email',wide:true,html:'<input name="p_email" id="p_email" type="email" required placeholder="staff@company.com" autocomplete="off">'},
 {name:'p_name',label:'姓名',html:input('p_name','text','','maxlength="60"')},
 {name:'p_role',label:'帳號角色',html:selectField('p_role',wfRoleOptions())},
 {name:'p_job_title',label:'職稱',html:'<input name="p_job_title" id="p_job_title" maxlength="80" placeholder="例如：門市專員">'},
 {name:'p_reports_to',label:'直屬主管',html:'<select name="p_reports_to" id="p_reports_to">'+wfManagerOptions()+'</select>'},
 {name:'p_branch',label:'分店',html:selectField('p_branch',options(app.data.branches||[],x=>x.name))},
 {name:'p_department',label:'部門',html:'<select name="p_department" id="p_department">'+wfDeptOptions()+'</select>'}
 ],'產生專屬邀請連結')+'<p class="org-form-tip">邀請連結僅能由指定 Email 完成驗證與綁定，7 天後失效，且只能使用一次。平台不會自動替員工設定密碼。</p>');
}
function wfEditModal(id){
 if(!wfAdmin())throw Error('只有企業管理者可以編輯組織');
 const m=(app.data?.members||[]).find(x=>x.id===id);
 if(!m||m.role==='owner')throw Error('不可編輯企業擁有者角色');
 openModal('設定人員層級 · '+m.display_name,modalForm('wf_org_edit',[
 {name:'p_member',label:'員工身分',wide:true,html:'<input name="p_member" value="'+esc(m.id)+'" type="hidden"><div class="org-edit-subject">'+esc(m.display_name)+'</div>'},
 {name:'p_role',label:'角色權限',html:selectField('p_role',wfRoleOptions(m.role))},
 {name:'p_job_title',label:'職稱',html:'<input id="p_job_title" name="p_job_title" maxlength="80" value="'+esc(m.job_title||'')+'">'},
 {name:'p_reports_to',label:'直屬主管',html:'<select id="p_reports_to" name="p_reports_to">'+wfManagerOptions(m.reports_to||'',m.id)+'</select>'},
 {name:'p_department',label:'所屬部門',html:'<select id="p_department" name="p_department">'+wfDeptOptions(m.department_id||'')+'</select>'}
 ],'儲存組織設定')+
 '<p class="org-form-tip">主管權限會隨上下級設定即時生效。不能設定跨企業上級，也不能形成循環管理鏈。</p>');
}
function wfDepartmentModal(){
 if(!wfAdmin())throw Error('只有企業管理者可以新增部門');
 openModal('新增部門',modalForm('wf_org_department',[
 {name:'name',label:'部門名稱',wide:true,html:input('name','text','','maxlength="60"')},
 {name:'branch_id',label:'所屬分店',wide:true,html:branchFilter()}
 ],'建立部門'));
}
function wfInvitationResult(result){
 const link=location.origin+location.pathname+'?invite='+encodeURIComponent(result.token);
 openModal('邀請已建立','<div class="org-invite-result"><div class="org-result-mark">✓</div><h3>已建立專屬員工邀請</h3>'+
 '<p>將下方連結傳給 <b>'+esc(result.email)+'</b>。員工註冊或登入、完成 Email 驗證後，就能加入這家公司。</p>'+
 '<label for="orgInviteLink">專屬邀請網址</label><input id="orgInviteLink" readonly value="'+esc(link)+'">'+
 '<div class="org-form-tip">此連結含單次使用的驗證憑證，請只傳送給指定員工。過期需重新產生邀請。</div>'+
 '<div class="modal-actions"><button class="btn" data-action="closeModal">關閉</button>'+
 '<button class="btn primary" type="button" data-org="copyInvite">複製邀請連結</button></div></div>');
}
document.addEventListener('click',async event=>{
 const b=event.target.closest('[data-org]');if(!b)return;
 event.preventDefault();event.stopPropagation();
 try{
  if(b.dataset.org==='invite')wfInviteModal();
  else if(b.dataset.org==='edit')wfEditModal(b.dataset.id);
  else if(b.dataset.org==='department')wfDepartmentModal();
  else if(b.dataset.org==='copyInvite'){
   const field=$('orgInviteLink');if(!field)return;
   if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(field.value);
   else{field.select();document.execCommand('copy');}
   banner('專屬邀請連結已複製');
  }
  else if(b.dataset.org==='orgTab')setTab('org');
 }catch(error){banner(error.message,true);}
},true);
$('overlay').addEventListener('submit',async event=>{
 const form=event.target;
 if(!form?.dataset?.form?.startsWith('wf_org_'))return;
 event.preventDefault();event.stopImmediatePropagation();
 if(!wfAdmin()){banner('沒有權限設定組織',true);return;}
 const submit=form.querySelector('[type="submit"]');if(submit)submit.disabled=true;
 const f=Object.fromEntries(new FormData(form).entries());
 try{
  if(form.dataset.form==='wf_org_invite'){
   const payload={p_tenant:app.tenantId,p_email:f.p_email,p_name:f.p_name,
    p_role:f.p_role,p_reports_to:f.p_reports_to||null,p_job_title:f.p_job_title||'',
    p_branch:f.p_branch,p_department:f.p_department||null};
   const result=await call('/rest/v1/rpc/wm_org_invite','POST',payload,app.token);
   await reload(true);wfInvitationResult(result);
  }else if(form.dataset.form==='wf_org_edit'){
   await call('/rest/v1/rpc/wm_org_set_member','POST',{
    p_member:f.p_member,p_role:f.p_role,p_reports_to:f.p_reports_to||null,
    p_job_title:f.p_job_title||'',p_department:f.p_department||null},app.token);
   closeModal();await reload(true);banner('組織層級與權限已更新');
  }else if(form.dataset.form==='wf_org_department'){
   await call('/rest/v1/wm_departments','POST',{
    name:f.name,tenant_id:app.tenantId,branch_id:f.branch_id},app.token);
   closeModal();await reload(true);banner('部門已建立');
  }
 }catch(error){banner(error.message||'操作失敗',true);if(submit)submit.disabled=false;}
},true);

const wfPreviousRender=render;
render=function(){
 wfPreviousRender();
 const identity=$('wfIdentity');
 if(identity){
  const me=wfMyMember();
  identity.textContent=app.mode==='demo'?'公開體驗':app.token?
   (me?.display_name||app.user?.email||'已登入')+' · '+(WF_ROLES[role()]||'員工'):'尚未登入';
  identity.title=app.data?.tenant?.name||'';
 }
 if(app.data&&app.tab==='org')wfOrgView();
 if(app.data&&app.tab==='approvals'&&app.mode==='real'){
  for(const btn of $('appContent').querySelectorAll('[data-action="approve"],[data-action="reject"]')){
   const request=(app.data.requests||[]).find(r=>r.id===btn.dataset.id);
   if(request&&!wfCanReview(request.member_id))btn.remove();
  }
 }
 if(app.data&&app.tab==='employees'&&app.mode==='real'){
  for(const btn of $('pageActions').querySelectorAll('[data-action="newEmployee"]'))btn.remove();
  if(wfAdmin())$('pageActions').insertAdjacentHTML('beforeend','<button type="button" class="btn primary" data-org="orgTab">邀請員工／管理層級</button>');
 }
};
// On invited links, remove bearer token from the visible address before accepting.
(function initializeOrgInvite(){
 const url=new URL(location.href),token=url.searchParams.get('invite');
 if(!token)return;
 url.searchParams.delete('invite');
 history.replaceState(null,'',url.pathname+url.search+url.hash);
 sessionStorage.setItem('wm_org_pending_invite',token);
 if(app.token){
  call('/rest/v1/rpc/wm_org_accept_invite','POST',{p_token:token},app.token).then(v=>{
   sessionStorage.removeItem('wm_org_pending_invite');app.mode='real';app.tenantId=v.tenant_id;
   app.data=null;return reload(true);
  }).then(()=>{setTab('org');banner('已成功加入企業');})
   .catch(e=>banner(e.message,true));
 }else{
  app.mode='real';app.data=null;app.tab='overview';
  setTimeout(()=>{render();showAuth();},120);
 }
})();


/* Workforce account recovery (email reset).
   Supabase Auth owns email verification and password update; the public client
   never stores a recovery access token in persistent browser storage. */
const wfOriginalShowAuth=showAuth;
showAuth=function(){
 wfOriginalShowAuth();
 const form=$('overlay')?.querySelector('form[data-form="auth"]');
 if(form&&!$('overlay').querySelector('[data-wf-account="forgot"]')){
  form.insertAdjacentHTML('afterend',
   '<div class="auth-note"><button type="button" class="linklike" data-wf-account="forgot">忘記密碼？使用電子郵件重設</button></div>');
 }
};
let wfRecoveryAccessToken=null;
function wfForgotPasswordModal(){
 const email=$('overlay')?.querySelector('form[data-form="auth"] input[name="email"]')?.value||'';
 openModal('忘記密碼', 
  '<p class="muted">輸入企業帳號的電子郵件。如果帳號存在，系統會寄出重設密碼連結。</p>'+
  '<form data-form="wf_forgot_password"><div class="field"><label for="wfRecoveryEmail">電子郵件</label>'+
  '<input id="wfRecoveryEmail" name="email" type="email" value="'+esc(email)+'" required autocomplete="email"></div>'+
  '<div class="modal-actions"><button type="button" class="btn" data-wf-account="back">返回登入</button>'+
  '<button class="btn primary" type="submit">寄送重設連結</button></div></form>');
}
function wfNewPasswordModal(){
 openModal('設定新密碼',
  '<p class="muted">已確認重設連結，請設定新的登入密碼。</p>'+
  '<form data-form="wf_set_password"><div class="form-grid">'+
  '<div class="field wide"><label for="wfNewPassword">新密碼</label><input id="wfNewPassword" name="password" type="password" required autocomplete="new-password"></div>'+
  '<div class="field wide"><label for="wfConfirmPassword">再次輸入新密碼</label><input id="wfConfirmPassword" name="confirm" type="password" required autocomplete="new-password"></div></div>'+
  '<div class="modal-actions"><button class="btn primary" type="submit">更新密碼</button></div></form>');
}
async function wfReceiveRecoveryLink(){
 const params=new URLSearchParams(location.hash.slice(1));
 if(params.get('type')!=='recovery')return;
 const token=params.get('access_token');
 // Remove the token from the address bar before making any network requests.
 history.replaceState(null,'',location.pathname+location.search);
 if(!token){banner('密碼重設連結沒有有效授權，請重新申請',true);return;}
 try{
  const r=await fetch(API+'/auth/v1/user',{headers:{apikey:KEY,Authorization:'Bearer '+token},cache:'no-store'});
  if(!r.ok)throw Error('重設連結已失效，請重新申請');
  wfRecoveryAccessToken=token;
  wfNewPasswordModal();
 }catch(err){wfRecoveryAccessToken=null;banner(err.message,true);}
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-wf-account]');
 if(!button)return;
 e.preventDefault();
 if(button.dataset.wfAccount==='forgot')wfForgotPasswordModal();
 else if(button.dataset.wfAccount==='back')showAuth();
});
$('overlay').addEventListener('submit',async e=>{
 const form=e.target;
 if(!['wf_forgot_password','wf_set_password'].includes(form?.dataset?.form))return;
 e.preventDefault();
 e.stopImmediatePropagation();
 const submit=form.querySelector('button[type="submit"]');
 if(submit)submit.disabled=true;
 try{
  const values=Object.fromEntries(new FormData(form).entries());
  if(form.dataset.form==='wf_forgot_password'){
   const redirect=location.origin+(wfMiniMode?(location.pathname.startsWith('/LINE/workforce-mini')?'/LINE/workforce/':'/'):location.pathname);
   // This redirect must be allowlisted in Supabase Auth URL Configuration.
   await call('/auth/v1/recover?redirect_to='+encodeURIComponent(redirect),'POST',{email:String(values.email||'').trim()});
   closeModal();
   banner('如帳號存在，重設密碼郵件將寄至指定信箱');
  }else{
   if(!wfRecoveryAccessToken)throw Error('重設授權已過期，請重新申請');
   if(values.password!==values.confirm)throw Error('兩次輸入的密碼不一致');
   const response=await fetch(API+'/auth/v1/user',{
    method:'PUT',headers:{apikey:KEY,Authorization:'Bearer '+wfRecoveryAccessToken,'Content-Type':'application/json'},
    body:JSON.stringify({password:values.password}),cache:'no-store'
   });
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(result.msg||result.message||result.error_description||'密碼更新失敗');
   wfRecoveryAccessToken=null;
   wfAuthGeneration++;wfClearPunchRecovery();wfClearAuth();
   app.token=null;app.user=null;app.data=null;app.tenants=[];app.mode=wfMiniMode?'real':'demo';app.tenantId=wfMiniMode?'':DEMO_ID;
   closeModal();await reload(true);
   banner('密碼已更新，請使用新密碼重新登入');
  }
 }catch(err){banner(err.message||'操作失敗',true);if(submit)submit.disabled=false;}
},true);
void wfReceiveRecoveryLink();


/* HR-LVE-03/04 and HR-ORG-03:
   Reviewed cancellation of approved leave; employee offboarding and return.
   These are additional controls around the existing request/member models,
   never a second implementation of requests, approvals or attendance. */
const wfPriorLeaveCancelRequests=requests;
requests=function(){
 wfPriorLeaveCancelRequests();
 if(app.mode!=='real'||!app.token)return;
 const own=(app.data?.members||[]).find(m=>m.user_id===app.user?.id&&m.tenant_id===app.tenantId);
 if(!own)return;
 const cancels=(app.data.leaveCancellations||[]).filter(c=>c.member_id===own.id);
 const pendingIds=new Set(cancels.filter(c=>c.status==='pending').map(c=>c.request_id));
 const eligible=(app.data.requests||[]).filter(r=>
  r.kind==='leave'&&r.member_id===own.id&&r.status==='approved'&&
  Date.parse(r.ends_at)>Date.now()&&!pendingIds.has(r.id));
 const requestRows=eligible.map(r=>tr([
  esc(kind(r.leave_kind)),taiStamp(r.starts_at),taiStamp(r.ends_at),
  '<button type="button" class="btn small" data-wf-lifecycle="requestCancel" data-id="'+esc(r.id)+'">申請取消</button>'
 ]));
 const history=cancels.map(c=>tr([
  esc(kind(c.leave_kind)),taiStamp(c.starts_at),
  c.status==='pending'?'<span class="chip pending">待審核</span>':
   c.status==='approved'?'<span class="chip approved">已同意取消</span>':'<span class="chip rejected">取消遭駁回</span>',
  esc(c.reason),esc(c.decision_note||'—')
 ]));
 $('appContent').insertAdjacentHTML('beforeend',
  panel('已核准請假：申請取消',
    '<div class="notice">只有本人可以申請取消。原請假在主管同意之前仍然有效，不能直接改動已月結的紀錄。</div>'+
    table(['假別','開始','結束','操作'],requestRows))+
  panel('我的請假取消申請歷史',
    table(['假別','開始','結果','取消原因','審核備註'],history)));
};
const wfPriorLeaveCancelApprovals=approvals;
approvals=function(){
 wfPriorLeaveCancelApprovals();
 if(app.mode!=='real'||!manager())return;
 const pending=(app.data?.leaveCancellations||[]).filter(c=>
  c.status==='pending'&&wfCanReview(c.member_id));
 const rows=pending.map(c=>tr([
  personLabel(c.member_id),esc(kind(c.leave_kind)),
  taiStamp(c.starts_at)+'～'+taiStamp(c.ends_at),
  esc(c.reason),
  '<div class="flex">'+
  '<button type="button" class="btn small primary" data-wf-lifecycle="decideCancel" data-ok="true" data-id="'+esc(c.id)+'">同意取消</button>'+
  '<button type="button" class="btn small danger" data-wf-lifecycle="decideCancel" data-ok="false" data-id="'+esc(c.id)+'">駁回取消</button></div>'
 ]));
 $('appContent').insertAdjacentHTML('beforeend',
  panel('待審核：已核准請假取消',table(['員工','假別','原請假期間','取消原因','處理'],rows))+
  '<p class="muted">同意取消後才釋放假期額度；已月結案件不允許直接取消。審核人不得審核自己的請假。</p>');
};
const wfPriorLifecycleEmployees=employees;
employees=function(){
 wfPriorLifecycleEmployees();
 if(app.mode!=='real'||!['owner','hr'].includes(role()))return;
 const rows=(app.data?.members||[]).filter(m=>m.role!=='owner'&&(role()==='owner'||m.role!=='hr'))
 .map(m=>tr([
  esc(m.display_name),esc(m.job_title||''),status(m.status),
  esc(m.hired_on||'—'),esc(m.left_on||'—'),
  '<button type="button" class="btn small '+(m.status==='active'?'danger':'')+'" data-wf-lifecycle="employment" data-id="'+esc(m.id)+'" data-status="'+(m.status==='active'?'inactive':'active')+'">'+
   (m.status==='active'?'停用／離職':'恢復在職')+'</button>'
 ]));
 $('appContent').insertAdjacentHTML('beforeend',
  panel('員工在職狀態／復職',
   '<div class="notice">異動需輸入原因並記入稽核。離職不會刪除任何歷史打卡、請假或月結資料；有未來已發布班次、未審申請或下屬的主管不能直接停用。</div>'+
   table(['員工','職稱','狀態','到職日','離職日','操作'],rows)));
};
function wfOpenLeaveCancelRequest(id){
 const r=(app.data?.requests||[]).find(x=>x.id===id);
 const own=(app.data?.members||[]).find(m=>m.user_id===app.user?.id);
 if(!r||!own||r.member_id!==own.id||r.status!=='approved'||r.kind!=='leave')
  throw Error('只能取消自己已核准的請假');
 openModal('申請取消已核准請假',modalForm('wf_leave_cancel',[
  {name:'p_request',label:'原申請',wide:true,html:'<input name="p_request" type="hidden" value="'+esc(id)+'"><p>'+esc(kind(r.leave_kind))+' · '+taiStamp(r.starts_at)+'～'+taiStamp(r.ends_at)+'</p>'},
  {name:'p_reason',label:'取消原因（3–500 字）',wide:true,html:'<textarea name="p_reason" required minlength="3" maxlength="500" rows="4"></textarea>'}
 ],'送出取消申請')+'<p class="muted">送出後原請假仍為「已核准」，主管同意取消才會變更。</p>');
}
function wfOpenLeaveCancelDecision(id,approve){
 const c=(app.data?.leaveCancellations||[]).find(x=>x.id===id&&x.status==='pending');
 if(!c||!wfCanReview(c.member_id))throw Error('無權審核此取消申請');
 openModal(approve?'同意取消已核准請假':'駁回取消申請',
  modalForm('wf_leave_cancel_decision',[
   {name:'p_cancellation',label:'取消案件',wide:true,html:'<input type="hidden" name="p_cancellation" value="'+esc(id)+'"><p>'+personLabel(c.member_id)+' · '+taiStamp(c.starts_at)+'～'+taiStamp(c.ends_at)+'</p>'},
   {name:'p_note',label:'審核說明',wide:true,html:'<textarea name="p_note" maxlength="500" rows="3" placeholder="可留空"></textarea>'},
   {name:'p_approve',label:'審核決定',wide:true,html:'<input name="p_approve" type="hidden" value="'+String(approve)+'"><p>'+(approve?'同意取消原請假':'維持原已核准請假')+'</p>'}
  ],approve?'確認同意取消':'確認駁回'));
}
function wfOpenEmploymentChange(id,targetStatus){
 const m=(app.data?.members||[]).find(x=>x.id===id);
 if(!m||m.role==='owner'||(role()==='hr'&&m.role==='hr')||
  !['owner','hr'].includes(role())||!['active','inactive'].includes(targetStatus))
  throw Error('沒有權限調整員工在職狀態');
 openModal(targetStatus==='inactive'?'停用／離職員工':'恢復員工在職',
  modalForm('wf_employment_status',[
  {name:'p_member',label:'對象',wide:true,html:'<input name="p_member" type="hidden" value="'+esc(id)+'"><p>'+esc(m.display_name)+'</p>'},
  {name:'p_status',label:'目標狀態',wide:true,html:'<input name="p_status" type="hidden" value="'+esc(targetStatus)+'"><p>'+(targetStatus==='inactive'?'停用（保留歷史紀錄）':'恢復在職')+'</p>'},
  {name:'p_reason',label:'人員異動原因（至少 5 字）',wide:true,html:'<textarea name="p_reason" required minlength="5" maxlength="500" rows="3"></textarea>'}
  ],targetStatus==='inactive'?'確認停用':'確認恢復')+
  '<p class="muted">如有未來已發布班表或待審申請，請先安排交接再停用。</p>');
}
document.addEventListener('click',event=>{
 const btn=event.target.closest('[data-wf-lifecycle]');
 if(!btn||!btn.closest('#appContent'))return;
 event.preventDefault();
 try{
  if(btn.dataset.wfLifecycle==='requestCancel')wfOpenLeaveCancelRequest(btn.dataset.id);
  else if(btn.dataset.wfLifecycle==='decideCancel')
   wfOpenLeaveCancelDecision(btn.dataset.id,btn.dataset.ok==='true');
  else if(btn.dataset.wfLifecycle==='employment')
   wfOpenEmploymentChange(btn.dataset.id,btn.dataset.status);
 }catch(err){banner(err.message,true);}
});
$('overlay').addEventListener('submit',async event=>{
 const form=event.target;
 if(!['wf_leave_cancel','wf_leave_cancel_decision','wf_employment_status'].includes(form?.dataset?.form))return;
 event.preventDefault();event.stopImmediatePropagation();
 if(app.mode!=='real'||!app.token){banner('請先登入企業帳號',true);return;}
 const submit=form.querySelector('[type="submit"]');
 if(submit)submit.disabled=true;
 try{
  const fields=Object.fromEntries(new FormData(form).entries());
  if(form.dataset.form==='wf_leave_cancel'){
   await call('/rest/v1/rpc/wm_request_leave_cancellation','POST',{
    p_request:fields.p_request,p_reason:fields.p_reason},app.token);
  }else if(form.dataset.form==='wf_leave_cancel_decision'){
   await call('/rest/v1/rpc/wm_decide_leave_cancellation','POST',{
    p_cancellation:fields.p_cancellation,p_approve:fields.p_approve==='true',p_note:fields.p_note},app.token);
  }else{
   await call('/rest/v1/rpc/wm_set_employment_status','POST',{
    p_member:fields.p_member,p_status:fields.p_status,p_reason:fields.p_reason},app.token);
  }
  closeModal();await reload(true);
  banner('已由資料庫確認並儲存，歷程已保留');
 }catch(err){banner(err.message||'操作失敗',true);if(submit)submit.disabled=false;}
},true);


/* HR-SCH-03: existing availability table now has real supervisor decisions.
   Approved preferences influence automatic drafts; pending blackout windows
   block risky automatic scheduling until the employee request is reviewed. */
let wfPendingAvailability=null,wfPendingForm=null,wfPendingWrite=null,wfPendingDates=null;
function wfPendingScope(){
 return [wfWorkspaceScope(),app.tab,app.date,role()].join('|');
}
function wfPendingRange(){
 if(wfPendingDates?.key===wfPendingScope())return wfPendingDates;
 const days=wfStaffingDays(app.date,'week');
 return {key:wfPendingScope(),from:days[0],through:days.at(-1)};
}
function wfPendingQueue(){
 const q=wfPendingAvailability;
 return q?.key===wfPendingScope()&&q.data===app.data?q:null;
}
function wfPendingAllowed(row,own){
 const member=person(row.member_id);
 if(row.tenant_id!==app.tenantId||!member||member.tenant_id!==app.tenantId||member.status!=='active')return false;
 return own.id===row.member_id&&member.user_id===app.user?.id||
  role()!=='employee'&&wfCanReview(row.member_id);
}
function wfPendingAvailabilityParams(tenant,own,acting){
 const q=new URLSearchParams({tenant_id:'eq.'+tenant,status:'eq.pending'});
 if(acting==='employee')q.set('member_id','eq.'+own);
 return q;
}
async function wfLoadPendingAvailability(){
 if(app.tab!=='schedule'||app.mode!=='real'||!app.user?.id||!app.token||!app.tenantId||!app.data)throw Error('請登入後開啟班表');
 const tenant=app.tenantId,user=app.user.id,acting=role(),range=wfPendingRange();
 const state={key:wfPendingScope(),data:app.data,range,rows:null,error:null};
 wfPendingAvailability=state;wfPendingForm=null;
 const current=()=>wfPendingQueue()===state;
 const check=()=>{if(!current())throw Error('待審區間或工作區已變更');};
 const verify=()=>wfVerifyScopedScheduleRole(tenant,user,acting,check,'可排班時段');
 render();
 try{
  const {begin,end}=wfAttendanceCaseDates(range.from,range.through);
  const own=await verify(),q=wfPendingAvailabilityParams(tenant,own.id,acting);
  q.set('starts_at','lt.'+end);q.set('ends_at','gt.'+begin);
  q.set('member.status','eq.active');q.set('member.tenant_id','eq.'+tenant);
  const columns='id,tenant_id,member_id,starts_at,ends_at,available,note,status,member:wm_members!inner(id,tenant_id,status)';
  const countUrl='/rest/v1/wm_availability?select=id,member:wm_members!inner(id)&'+q;
  const count=await call(countUrl,'HEAD',null,app.token);check();
  if(!Number.isSafeInteger(count)||count<0||count>2000)throw Error('無法確認完整待審時段，請縮小日期區間');
  const rows=await wfHistoryPages('wm_availability',columns,q.toString(),count,
   async(table,params)=>{check();const result=await query(table,params);check();return result;});
  const finalCount=await call(countUrl,'HEAD',null,app.token);check();
  if(finalCount!==count||rows.some(r=>{
   const start=Date.parse(r.starts_at),endAt=Date.parse(r.ends_at);
   return !/^[a-f0-9-]{36}$/i.test(r.id||'')||r.status!=='pending'||!wfPendingAllowed(r,own)||
    !r.member||r.member.id!==r.member_id||r.member.tenant_id!==tenant||r.member.status!=='active'||
    !Number.isFinite(start)||!Number.isFinite(endAt)||endAt<=start||start>=Date.parse(end)||endAt<=Date.parse(begin);
  }))throw Error('待審時段資料或查閱範圍已變更，請重新查詢');
  if((await verify()).id!==own.id)throw Error('查閱身分已變更，請重新查詢');
  state.rows=rows.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id));
 }catch(error){if(current())state.error=error.message;}
 if(current())render();
}
function wfPendingItem(id){
 return wfPendingQueue()?.rows?.find(x=>x.id===id)||null;
}
async function wfSavePendingAvailability(item,decision,note,queue){
 const key=wfPendingScope(),tenant=app.tenantId,user=app.user?.id,acting=role();
 if(wfPendingWrite?.key===key)return;
 const job={key};wfPendingWrite=job;
 const current=()=>wfPendingWrite===job&&key===wfPendingScope();
 const check=()=>{
  if(!current()||wfPendingQueue()!==queue||wfPendingItem(item.id)!==item)
   throw Error('待審時段或登入範圍已變更，請重新查詢');
 };
 try{
  check();
  const own=await wfVerifyScopedScheduleRole(tenant,user,acting,check,'待審時段');
  const want=decision==='withdrawn'?'withdrawn':decision==='approved'?'approved':'rejected';
  if(want!==decision||!wfPendingAllowed(item,own)||
    (want==='withdrawn'?item.member_id!==own.id:!wfCanReview(item.member_id)))
   throw Error('沒有執行此待審操作的權限');
  const q=wfPendingAvailabilityParams(tenant,own.id,acting);
  q.set('select','id,tenant_id,member_id,starts_at,ends_at,available,status');
  q.set('id','eq.'+item.id);q.set('member_id','eq.'+item.member_id);q.set('limit','2');
  const rows=await query('wm_availability',q.toString());check();
  const r=Array.isArray(rows)&&rows.length===1?rows[0]:null;
  if(!r||r.tenant_id!==tenant||r.member_id!==item.member_id||r.id!==item.id||r.status!=='pending'||
    Date.parse(r.starts_at)!==Date.parse(item.starts_at)||Date.parse(r.ends_at)!==Date.parse(item.ends_at)||
    r.available!==item.available)throw Error('此時段已處理或有變動，請重新查詢');
  const isWithdraw=want==='withdrawn';
  const result=await call('/rest/v1/rpc/'+(isWithdraw?'wm_withdraw_availability':'wm_review_availability'),'POST',
   isWithdraw?{p_availability:item.id}:{p_availability:item.id,p_approved:want==='approved',p_note:note},app.token);
  check();
  if(result?.id!==item.id||result?.status!==want)throw Error('無法確認待審時段處理結果，請重新查詢');
  if(!isWithdraw)closeModal();
  await reload(true);
  if(!current())return;
  await wfLoadPendingAvailability();
  if(current())banner(isWithdraw?'已撤回時段申請':want==='approved'?'已核准可排班時段':'已駁回可排班時段');
 }catch(error){if(current())throw error;}
 finally{if(wfPendingWrite===job)wfPendingWrite=null;}
}
const wfPriorAvailabilitySchedule=schedule;
schedule=function(){
 wfPriorAvailabilitySchedule();
 if(app.mode!=='real'||!app.token)return;
 const cutoff=Number(app.data?.availabilityPolicy?.cutoff_hours??0);
 const isAdmin=['owner','hr'].includes(role());
 const policy=panel('可排班時段提交截止時間',
  '<p>員工需在可排班時段開始前至少 <strong>'+cutoff+' 小時</strong>送出（0 代表可在開始前提交）。</p>'+
  '<p class="muted">主管必須核准後才視為正式偏好；尚未審核的不可上班區間也會暫時阻止自動排班。</p>',
  isAdmin?'<button type="button" class="btn small" data-wf-availability="cutoff">設定截止時間</button>':'');
 const range=wfPendingRange(),queue=wfPendingQueue(),pending=queue?.rows||[];
 const rows=pending.map(a=>{
  const self=person(a.member_id)?.user_id===app.user?.id;
  return tr([personLabel(a.member_id),taiStamp(a.starts_at),taiStamp(a.ends_at),
   a.available?'可上班':'不可上班',esc(a.note||'—'),
   self?'<button type="button" class="btn small danger" data-wf-availability="withdraw" data-id="'+esc(a.id)+'">撤回</button>':
   '<button type="button" class="btn small primary" data-wf-availability="review" data-id="'+esc(a.id)+'" data-ok="true">核准</button> '+
   '<button type="button" class="btn small danger" data-wf-availability="review" data-id="'+esc(a.id)+'" data-ok="false">駁回</button>']);
 });
 const controls='<div class="toolbar"><div class="field"><label for="pendingAvailabilityFrom">起日（台灣）</label>'+
  '<input type="date" id="pendingAvailabilityFrom" value="'+esc(range.from)+'"></div>'+
  '<div class="field"><label for="pendingAvailabilityThrough">迄日（台灣）</label>'+
  '<input type="date" id="pendingAvailabilityThrough" value="'+esc(range.through)+'"></div>'+
  '<button type="button" class="btn" data-wf-availability="lookup">查詢待審時段</button></div>'+
  '<p class="muted">僅列可存取且尚未處理的時段，跨夜與指定日期重疊也會列入。查詢不會送出審核或撤回。</p>';
 const content=queue?.rows?table(['員工','開始','結束','偏好','原因','操作'],rows):
  '<p role="status" class="notice">'+esc(queue?.error||(!queue?'請選日期後查詢待審時段':'查詢待審時段中…'))+'</p>';
 $('appContent').insertAdjacentHTML('beforeend',policy+panel('待審核的可排班時段',controls+content));
};
function wfAvailabilityReviewModal(id,approved){
 const item=wfPendingItem(id);
 if(!item||!wfCanReview(item.member_id))throw Error('沒有審核此員工的權限');
 const decision=approved?'approved':'rejected';
 openModal(approved?'核准可排班時段':'駁回可排班時段',
  modalForm('wf_availability_review',[
   {name:'p_availability',label:'申請內容',wide:true,html:'<input name="p_availability" type="hidden" value="'+esc(id)+'"><p>'+
    personLabel(item.member_id)+' · '+taiStamp(item.starts_at)+'～'+taiStamp(item.ends_at)+'</p>'},
   {name:'p_approved',label:'決定',html:'<input name="p_approved" type="hidden" value="'+String(approved)+'"><p>'+(approved?'核准':'駁回')+'</p>'},
   {name:'p_note',label:'審核備註',wide:true,html:'<textarea name="p_note" maxlength="500" rows="3"></textarea>'}
  ],approved?'確認核准':'確認駁回'));
 wfPendingForm={node:$('overlay').querySelector('[data-form="wf_availability_review"]'),queue:wfPendingQueue(),item,decision};
}
function wfAvailabilityCutoffModal(){
 if(!['owner','hr'].includes(role())||app.mode!=='real')throw Error('只有企業負責人或人資可設定');
 openModal('設定可排班時段截止時間',
  modalForm('wf_availability_cutoff',[
   {name:'p_cutoff_hours',label:'提前多少小時截止（0–336）',
    html:'<input name="p_cutoff_hours" type="number" min="0" max="336" step="1" required value="'+Number(app.data?.availabilityPolicy?.cutoff_hours??0)+'">'}
  ],'儲存企業規則')+
  '<p class="muted">只影響之後提交的時段；已送出的申請仍保留原審核紀錄。</p>');
}
$('appContent').addEventListener('change',event=>{
 const field={pendingAvailabilityFrom:'from',pendingAvailabilityThrough:'through'}[event.target.id];
 if(!field)return;
 wfPendingDates={...wfPendingRange(),[field]:event.target.value};wfPendingAvailability=null;wfPendingForm=null;
 render();
});
document.addEventListener('click',async event=>{
 const btn=event.target.closest('[data-wf-availability]');
 if(!btn||!btn.closest('#appContent')||btn.disabled)return;
 event.preventDefault();
 try{
  if(btn.dataset.wfAvailability==='lookup')await wfLoadPendingAvailability();
  else if(btn.dataset.wfAvailability==='review')wfAvailabilityReviewModal(btn.dataset.id,btn.dataset.ok==='true');
  else if(btn.dataset.wfAvailability==='cutoff')wfAvailabilityCutoffModal();
  else if(btn.dataset.wfAvailability==='withdraw'){
   const item=wfPendingItem(btn.dataset.id),queue=wfPendingQueue();
   if(!item||person(item.member_id)?.user_id!==app.user?.id)throw Error('只能撤回本人待審的時段');
   if(!confirm('確定撤回這筆尚未審核的可排班時段？'))return;
   btn.disabled=true;
   await wfSavePendingAvailability(item,'withdrawn','',queue);
  }
 }catch(err){banner(err.message,true);btn.disabled=false;}
});
$('overlay').addEventListener('submit',async event=>{
 const form=event.target;
 if(!['wf_availability_review','wf_availability_cutoff'].includes(form?.dataset?.form))return;
 event.preventDefault();event.stopImmediatePropagation();
 const submit=form.querySelector('[type="submit"]');if(submit)submit.disabled=true;
 try{
  if(app.mode!=='real'||!app.token)throw Error('請登入正式企業帳號');
  const f=Object.fromEntries(new FormData(form).entries());
  if(form.dataset.form==='wf_availability_review'){
   const pending=wfPendingForm;
   if(pending?.node!==form||pending.item.id!==f.p_availability||
     (f.p_approved!=='true'&&f.p_approved!=='false')||pending.decision!==(f.p_approved==='true'?'approved':'rejected'))
    throw Error('待審時段表單已變更，請重新開啟');
   await wfSavePendingAvailability(pending.item,pending.decision,f.p_note,pending.queue);
   return;
  }else{
   await call('/rest/v1/rpc/wm_set_availability_policy','POST',
    {p_tenant:app.tenantId,p_cutoff_hours:Number(f.p_cutoff_hours)},app.token);
  }
  closeModal();await reload(true);banner('設定或審核結果已由資料庫確認');
 }catch(err){banner(err.message,true);if(submit)submit.disabled=false;}
},true);


/* HR-LVE-03: date amendment for approved leave. Reuse wm_requests, request_actions,
 * existing member hierarchy and policy balances. The server checks all auth,
 * stages, month locks, duplicate leave, and policy version before committing. */
const wfPreviousAmendmentRequests=requests;
requests=function(){
 wfPreviousAmendmentRequests();
 if(app.mode!=='real'||!app.token)return;
 const me=(app.data?.members||[]).find(m=>m.user_id===app.user?.id&&m.tenant_id===app.tenantId);
 if(!me)return;
 const requestsForMember=(app.data?.requests||[]).filter(r=>r.member_id===me.id&&r.kind==='leave'&&r.status==='approved'&&Date.parse(r.starts_at)>Date.now());
 const amendments=(app.data?.leaveAmendments||[]).filter(a=>a.member_id===me.id);
 const pending=new Set(amendments.filter(a=>a.status==='pending').map(a=>a.request_id));
 const cancellationPending=new Set((app.data?.leaveCancellations||[]).filter(a=>a.status==='pending').map(a=>a.request_id));
 const rows=requestsForMember.map(r=>tr([
  esc(kind(r.leave_kind)),esc(taiStamp(r.starts_at)),esc(taiStamp(r.ends_at)),
  (pending.has(r.id)||cancellationPending.has(r.id))?
   '<span class="chip pending">有待審變更／取消</span>':
   '<button type="button" class="btn small" data-wf-leave-amend="submit" data-id="'+esc(r.id)+'">修改請假日期</button>'
 ]));
 const history=amendments.map(a=>tr([
  esc(taiStamp(a.original_starts_at))+'～'+esc(taiStamp(a.original_ends_at)),
  esc(taiStamp(a.proposed_starts_at))+'～'+esc(taiStamp(a.proposed_ends_at)),
  a.status==='pending'?'待審核（'+Number(a.completed_steps||0)+'／'+Number(a.required_steps||1)+' 關）':
    a.status==='approved'?'已核准變更':'變更遭駁回',
  esc(a.reason),esc(a.decision_note||'—')
 ]));
 $('appContent').insertAdjacentHTML('beforeend',
  panel('HR-LVE-03｜修改已核准請假',
   '<div class="notice">申請變更期間，原本核准的假單不變；所有審核關卡完成後才更新日期。已開始或已月結的日期不能直接修改。</div>'+
   table(['假別','原開始','原結束','操作'],rows))+
  panel('請假日期變更紀錄',table(['原期間','變更期間','審核結果','原因','審核備註'],history)));
};
const wfPreviousAmendmentApprovals=approvals;
approvals=function(){
 wfPreviousAmendmentApprovals();
 if(app.mode!=='real'||!app.token||!manager())return;
 const waiting=(app.data?.leaveAmendments||[]).filter(a=>a.status==='pending'&&wfCanReview(a.member_id));
 const rows=waiting.map(a=>tr([
  personLabel(a.member_id),
  esc(taiStamp(a.original_starts_at))+'～'+esc(taiStamp(a.original_ends_at)),
  esc(taiStamp(a.proposed_starts_at))+'～'+esc(taiStamp(a.proposed_ends_at)),
  esc(a.reason),
  Number(a.completed_steps||0)+'／'+Number(a.required_steps||1),
  '<button type="button" class="btn small primary" data-wf-leave-amend="review" data-id="'+esc(a.id)+'" data-ok="true">核准本關</button> '+
  '<button type="button" class="btn small danger" data-wf-leave-amend="review" data-id="'+esc(a.id)+'" data-ok="false">駁回</button>'
 ]));
 $('appContent').insertAdjacentHTML('beforeend',
  panel('HR-LVE-03｜待審核的請假日期變更',
   table(['員工','原核准期間','新申請期間','變更原因','完成簽核','操作'],rows)+
   '<p class="muted">多層審核必須由不同主管完成；所有關卡完成前原請假日期與額度不會改動。</p>'));
};
function wfLocalDateTime(iso){
 const parts=new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'
 }).formatToParts(new Date(iso));
 const out=Object.fromEntries(parts.filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
 return out.year+'-'+out.month+'-'+out.day+'T'+out.hour+':'+out.minute;
}
function wfShowLeaveAmendment(id){
 const r=(app.data?.requests||[]).find(x=>x.id===id&&x.kind==='leave'&&x.status==='approved');
 const mine=wfMyMember();
 if(!r||!mine||r.member_id!==mine.id||Date.parse(r.starts_at)<=Date.now())
  throw Error('只能變更本人尚未開始、已核准的請假');
 if((app.data?.leaveAmendments||[]).some(a=>a.request_id===id&&a.status==='pending')||
  (app.data?.leaveCancellations||[]).some(a=>a.request_id===id&&a.status==='pending'))
  throw Error('這筆請假已有待審變更或取消申請');
 openModal('申請修改已核准請假日期',modalForm('wf_leave_amend_request',[
  {name:'p_request',label:'原核准假期',wide:true,html:
   '<input type="hidden" name="p_request" value="'+esc(id)+'">'+
   '<p>'+esc(kind(r.leave_kind))+' · '+esc(taiStamp(r.starts_at))+'～'+esc(taiStamp(r.ends_at))+'</p>'},
  {name:'p_start',label:'新請假開始',html:input('p_start','datetime-local',wfLocalDateTime(r.starts_at))},
  {name:'p_end',label:'新請假結束',html:input('p_end','datetime-local',wfLocalDateTime(r.ends_at))},
  {name:'p_reason',label:'變更原因（3–500 字）',wide:true,
   html:'<textarea name="p_reason" minlength="3" maxlength="500" rows="3" required></textarea>'}
 ],'送出變更申請')+
 '<p class="muted">原核准日期在主管完成簽核前不受影響。新期間會重新檢查請假重疊、假額與月結規則。</p>');
}
function wfShowLeaveAmendDecision(id,approve){
 const a=(app.data?.leaveAmendments||[]).find(x=>x.id===id&&x.status==='pending');
 if(!a||!wfCanReview(a.member_id))throw Error('沒有審核此日期變更的權限');
 openModal(approve?'核准請假日期變更':'駁回請假日期變更',
  modalForm('wf_leave_amend_review',[
   {name:'p_amendment',label:'變更內容',wide:true,html:
    '<input type="hidden" name="p_amendment" value="'+esc(id)+'"><p>'+
    personLabel(a.member_id)+' · '+esc(taiStamp(a.proposed_starts_at))+'～'+
    esc(taiStamp(a.proposed_ends_at))+'</p>'},
   {name:'p_approved',label:'審核決定',html:
    '<input type="hidden" name="p_approved" value="'+String(approve)+'"><p>'+
    (approve?'核准本關（需完成所有簽核才生效）':'駁回並保留原核准期間')+'</p>'},
   {name:'p_note',label:'簽核意見',wide:true,
    html:'<textarea name="p_note" maxlength="500" rows="3"></textarea>'}
  ],approve?'確認核准':'確認駁回'));
}
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-wf-leave-amend]');
 if(!button||!button.closest('#appContent'))return;
 event.preventDefault();
 try{
  if(button.dataset.wfLeaveAmend==='submit')wfShowLeaveAmendment(button.dataset.id);
  else if(button.dataset.wfLeaveAmend==='review')
    wfShowLeaveAmendDecision(button.dataset.id,button.dataset.ok==='true');
 }catch(err){banner(err.message||'操作失敗',true);}
});
$('overlay').addEventListener('submit',async event=>{
 const form=event.target;
 if(!['wf_leave_amend_request','wf_leave_amend_review'].includes(form?.dataset?.form))return;
 event.preventDefault();event.stopImmediatePropagation();
 const submit=form.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
 try{
  if(app.mode!=='real'||!app.token)throw Error('請先登入企業帳號');
  const values=Object.fromEntries(new FormData(form).entries());
  if(form.dataset.form==='wf_leave_amend_request'){
   const start=tzIso(values.p_start),end=tzIso(values.p_end);
   if(!start||!end||Date.parse(end)<=Date.parse(start))throw Error('新請假期間起訖不正確');
   await call('/rest/v1/rpc/wm_request_leave_amendment','POST',{
    p_request:values.p_request,p_start:start,p_end:end,p_reason:values.p_reason},app.token);
  }else{
   await call('/rest/v1/rpc/wm_review_leave_amendment','POST',{
    p_amendment:values.p_amendment,p_approved:values.p_approved==='true',p_note:values.p_note},app.token);
  }
  closeModal();await reload(true);banner('已由資料庫保存，請依簽核結果查看是否生效');
 }catch(err){banner(err.message||'操作失敗',true);if(submit)submit.disabled=false;}
},true);


/* PRD HR-ATT-10 / HR-RPT-05: audited multi-year attendance export.
 * Existing punch, correction, review action and adjustment sources are used.
 * Every REST result is checked against the authenticated snapshot counts.
 * A partial download is never presented as a successful legal record export. */
const wfPriorHistoryReports=reports;
reports=function(){
 wfPriorHistoryReports();
 if(app.mode!=='real'||!app.token)return;
 const self=wfMyMember();
 const candidates=(app.data?.members||[]).filter(m=>manager()||m.user_id===app.user?.id);
 const selected=app.historyExportMemberId&&candidates.some(m=>m.id===app.historyExportMemberId)?
  app.historyExportMemberId:self?.id||candidates[0]?.id||'';
 const memberOptions=candidates.map(m=>'<option value="'+esc(m.id)+'" '+
  (m.id===selected?'selected':'')+'>'+esc(m.display_name)+'</option>').join('');
 const from=app.historyExportFrom||dayAdd(today(),-30),to=app.historyExportTo||today();
 $('appContent').insertAdjacentHTML('beforeend',panel('HR-RPT-05｜出勤原始紀錄與補正歷程匯出',
  '<div class="notice">可下載單一員工最多連續五年的原始上下班／休息打卡、補卡申請、審核歷程及核准後補正。保留原始 UTC 時間與台灣顯示時間，不改寫打卡資料。僅限具有企業授權的人員使用，操作會留下匯出稽核紀錄。</div>'+
  '<form id="wfHistoryExportForm"><div class="form-grid">'+
  '<div class="field"><label for="wfHistoryMember">員工</label><select id="wfHistoryMember" name="member_id" required>'+memberOptions+'</select></div>'+
  '<div class="field"><label for="wfHistoryFrom">開始日期</label><input id="wfHistoryFrom" name="from" type="date" required value="'+esc(from)+'"></div>'+
  '<div class="field"><label for="wfHistoryTo">結束日期</label><input id="wfHistoryTo" name="to" type="date" required value="'+esc(to)+'"></div>'+
  '</div><div class="modal-actions"><button class="btn primary" type="submit">下載完整出勤歷程 CSV</button></div></form>'+
  '<p class="muted">每批讀取 500 筆並與伺服器查核總數。資料有遺漏、驗證失敗、網路中斷或無權查詢時不會下載不完整的檔案。此為原始出勤／更正證據，不等同核定薪資工時。</p>'
 ));
};
function wfHistoryRange(from,to){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)
  throw Error('出勤匯出起訖日期不正確');
 const years=new Date(from+'T00:00:00Z');
 years.setUTCFullYear(years.getUTCFullYear()+5);
 if(new Date(to+'T00:00:00Z')>years)throw Error('每次最多匯出連續五年，請分批查詢');
 return {begin:new Date(from+'T00:00:00+08:00').toISOString(),
   end:new Date(dayAdd(to,1)+'T00:00:00+08:00').toISOString()};
}
async function wfHistoryPages(table,columns,conditions,count,read=query){
 const rows=[],size=500;
 if(!Number.isSafeInteger(count)||count<0)throw Error('伺服器的出勤事件筆數格式錯誤');
 for(let offset=0;offset<count;offset+=size){
  const take=Math.min(size,count-offset);
  const params='select='+columns+'&'+conditions+
   '&order='+((table==='wm_request_actions')?'at.asc,id.asc':
     (table==='wm_punches')?'punched_at.asc,id.asc':
     (table==='wm_attendance_adjustments')?'created_at.asc,id.asc':'created_at.asc,id.asc')+
   '&limit='+take+'&offset='+offset;
  const part=await read(table,params);
  if(!Array.isArray(part)||part.length!==take)
    throw Error('讀取 '+table+' 第 '+(offset+1)+' 筆時缺少資料，已取消匯出');
  rows.push(...part);
 }
 if(rows.length!==count)throw Error('歷史紀錄筆數不一致，已取消匯出');
 if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('歷史資料分頁重複，已取消匯出');
 return rows;
}
async function wfExportAttendanceHistory(from,to,memberId){
 if(app.mode!=='real'||!app.token||!app.tenantId)throw Error('請登入企業再下載');
 const tenant=app.tenantId,scope=wfWorkspaceScope();
 const assertScope=()=>{
  if(scope!==wfWorkspaceScope())throw Error('企業或登入身分已變更，請重新下載');
 };
 // Every page belongs to the workspace that approved the export; rotating a token is not a switch.
 const inScope=async request=>{
  assertScope();
  try{return await request();}
  finally{assertScope();}
 };
 const read=(table,params)=>inScope(()=>query(table,params));
 const member=(app.data?.members||[]).find(m=>m.id===memberId);
 if(!member||(!manager()&&member.user_id!==app.user?.id))
  throw Error('無權匯出這位員工的出勤紀錄');
 const range=wfHistoryRange(from,to);
 const prepared=await inScope(()=>call('/rest/v1/rpc/wm_prepare_attendance_export','POST',
  {p_tenant:tenant,p_member:memberId,p_from:from,p_to:to},app.token));
 if(!prepared||prepared.tenant_id!==tenant||prepared.member_id!==memberId)
  throw Error('伺服器未授權本次出勤匯出');
 const asOf=encodeURIComponent(prepared.as_of),t=encodeURIComponent(tenant),m=encodeURIComponent(memberId);
 const begin=encodeURIComponent(range.begin),end=encodeURIComponent(range.end);
 const common='tenant_id=eq.'+t+'&member_id=eq.'+m;
 const punches=await wfHistoryPages('wm_punches',
  'id,tenant_id,member_id,kind,punched_at,source,actor_id,idempotency_key',
  common+'&punched_at=gte.'+begin+'&punched_at=lt.'+end+
   '&punched_at=lt.'+asOf,Number(prepared.punch_count),read);
 const correctionFilters=common+'&kind=eq.correction&starts_at=lt.'+end+
  '&ends_at=gt.'+begin+'&created_at=lt.'+asOf;
 const corrections=await wfHistoryPages('wm_requests',
  'id,tenant_id,member_id,kind,correction_type,starts_at,ends_at,reason,status,created_at,reviewer_id,decided_at,decision_note',
  correctionFilters,Number(prepared.correction_count),read);
 const adjustments=await wfHistoryPages('wm_attendance_adjustments',
  'id,tenant_id,member_id,request_id,corrected_start,corrected_end,created_at',
  common+'&corrected_start=lt.'+end+'&corrected_end=gt.'+begin+
  '&created_at=lt.'+asOf,Number(prepared.adjustment_count),read);
 const actions=[];
 // Request IDs are selected by an RLS-authorized fetch, not derived from user input.
 for(let i=0;i<corrections.length;i+=25){
  const requestIds=corrections.slice(i,i+25).map(r=>r.id);
  const ids=requestIds.join(',');
  for(let actionOffset=0;;actionOffset+=500){
   const chunk=await read('wm_request_actions','select=id,tenant_id,request_id,actor_id,action,note,at'+
     '&tenant_id=eq.'+t+'&request_id=in.('+ids+')&at=lt.'+asOf+
     '&order=at.asc,id.asc&limit=500&offset='+actionOffset);
   if(!Array.isArray(chunk))throw Error('補卡審核歷程回傳資料不正確');
   actions.push(...chunk);
   if(actions.length>Number(prepared.action_count))
     throw Error('補卡審核歷程筆數異常，取消匯出');
   if(chunk.length<500)break;
  }
 }
 if(actions.length!==Number(prepared.action_count)||
  new Set(actions.map(r=>r.id)).size!==actions.length)
  throw Error('補卡審核歷程筆數不一致，取消不完整匯出');
 assertScope();
 const csv=[
  ['LINE Workforce｜出勤與補正原始紀錄'],
  ['匯出驗證編號',prepared.export_id],
  ['企業識別',tenant],['員工',member.display_name],['員工編號',member.employee_code||''],
  ['開始日期',from],['結束日期',to],['資料截止 UTC',prepared.as_of],
  ['原始打卡筆數',punches.length],['補卡申請筆數',corrections.length],
  ['申請簽核動作筆數',actions.length],['補卡更正筆數',adjustments.length],
  [],
  ['種類','紀錄 ID','所屬申請 ID','台灣時間','原始時間 UTC','狀態／動作',
   '期間開始 UTC','期間結束 UTC','說明','來源／類型','操作者 UUID']
 ];
 for(const p of punches)csv.push(['原始打卡',p.id,'',taiStamp(p.punched_at),p.punched_at,
  kind(p.kind),'','',p.idempotency_key||'',p.source||'',p.actor_id||'']);
 for(const r of corrections)csv.push(['補卡申請',r.id,r.id,taiStamp(r.created_at),r.created_at,
  status(r.status),r.starts_at,r.ends_at,r.reason||'',r.correction_type||'未分類',r.reviewer_id||'']);
 for(const h of actions)csv.push(['補卡審核歷程',h.id,h.request_id,taiStamp(h.at),h.at,
  h.action,'','',h.note||'','',h.actor_id||'']);
 for(const a of adjustments)csv.push(['補卡核准後更正',a.id,a.request_id,taiStamp(a.created_at),a.created_at,
  '更正紀錄',a.corrected_start,a.corrected_end,'保留原始打卡','資料庫更正', '']);
 const csvText='\uFEFF'+csv.map(row=>row.map(reportCell).join(',')).join('\r\n');
 const blob=new Blob([csvText],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob);
 try{
  const link=document.createElement('a');
  link.href=url;link.download='workforce-history-'+memberId.slice(0,8)+'-'+from+'-'+to+'.csv';
  document.body.appendChild(link);link.click();link.remove();
 }finally{setTimeout(()=>URL.revokeObjectURL(url),1500);}
 return {events:punches.length,corrections:corrections.length,
  actions:actions.length,adjustments:adjustments.length};
}
$('appContent').addEventListener('submit',async event=>{
 const form=event.target;
 if(form?.id!=='wfHistoryExportForm')return;
 event.preventDefault();
 const submit=form.querySelector('button[type="submit"]');
 if(submit?.disabled)return;
 if(submit)submit.disabled=true;
 try{
  const vals=Object.fromEntries(new FormData(form).entries());
  app.historyExportMemberId=vals.member_id;app.historyExportFrom=vals.from;app.historyExportTo=vals.to;
  const out=await wfExportAttendanceHistory(vals.from,vals.to,vals.member_id);
  banner('完整出勤歷史 CSV 已下載：打卡 '+out.events+'、補卡 '+out.corrections+
   '、審核 '+out.actions+'、更正 '+out.adjustments+' 筆');
 }catch(err){banner(err.message||'出勤歷史匯出失敗',true);}
 finally{if(submit&&submit.isConnected)submit.disabled=false;}
});


/* HR-OPS: manually downloadable owner/HR operational archive. Browser-only:
   no Cloudflare Worker, no scheduled jobs, no authentication secrets, no writes.
   This is NOT an atomic Supabase backup or a database restore mechanism. */
const WF_ARCHIVE_TABLES=[
 'wm_tenants',
 'wm_branches',
 'wm_departments',
 'wm_members',
 'wm_shifts',
 'wm_punches',
 'wm_requests',
 'wm_request_actions',
 'wm_notifications',
 'wm_leave_entitlements',
 'wm_leave_policies',
 'wm_period_closures',
 'wm_period_adjustments',
 'wm_attendance_adjustments',
 'wm_attendance_anomalies',
 'wm_attendance_rules',
 'wm_availability',
 'wm_availability_policies',
 'wm_shift_templates',
 'wm_staffing_requirements',
 'wm_schedule_rules',
 'wm_member_branches',
 'wm_branch_qr_settings',
 'wm_request_documents',
 'wm_leave_amendment_steps',
 'wm_leave_amendments',
 'wm_leave_cancellations',
 'wm_line_deliveries',
 'wm_org_role_audit',
 'wm_request_approval_steps',
 'wm_shift_revisions',
 'wm_audit',
 'wm_qr_uses'
];
const WF_ARCHIVE_PAGE_SIZE=500;
const WF_ARCHIVE_MAX_ROWS=50000;
TABS.backup=['企業營運資料匯出','由企業負責人或人資手動下載營運資料，供內部保存與稽核。'];
document.querySelector('#nav').insertAdjacentHTML('beforeend',
 '<button type="button" data-tab="backup"><span>▣</span> 資料匯出</button>');
app.archiveBusy=false;
const wfBeforeArchiveRender=render;
render=function(){
 wfBeforeArchiveRender();
 const archiveNav=document.querySelector('#nav [data-tab="backup"]');
 if(archiveNav)archiveNav.hidden=app.mode!=='real'||!app.data||!['owner','hr'].includes(role());
 if(!app.data||app.tab!=='backup')return;
 heading();
 if(app.mode!=='real'||!app.token||!['owner','hr'].includes(role())){
  $('appContent').innerHTML=panel('權限限制',
   '<p>只有正式企業的負責人或人資管理者可以匯出企業營運資料。</p>');
  return;
 }
 const content='<p>按下後會由此裝置直接向 Supabase 讀取企業資料，分頁核對後下載 JSON。'
  +'不使用 Cloudflare Worker，也不會將備份上傳到第三方儲存空間。</p>'+
  '<p class="muted">包含員工個資、班表、打卡、請假、簽核、通知、月結等營運紀錄。'
  +'不包含帳號密碼、Auth 工作階段、邀請密鑰、附件原始檔或整個資料庫的還原能力。'
  +'執行期間有人修改資料可能造成非同一時間點的結果；這不是完整或具交易一致性的備份。</p>'+
  '<div class="notice warning">檔案包含敏感個資，請儲存在受控、加密的裝置，'
  +'不要透過公開聊天群組或不受信任的雲端硬碟傳送。'
  +'雇主仍須另行確保出勤紀錄至少保存五年及可依法提供。</div>'+
  '<button type="button" class="btn primary" data-wf-archive="download"'+
  (app.archiveBusy?' disabled':'')+'>'+
  (app.archiveBusy?'正在整理資料…':'下載本企業營運資料 JSON')+'</button>'+
  '<p class="muted" id="wmArchiveProgress" role="status" aria-live="polite">'+
  (app.archiveBusy?'正在從資料庫分頁讀取，請勿切換企業。':'僅在按鈕觸發後查詢，不會自動排程。')+'</p>'+
  '<hr><p><strong>驗證已下載的資料檔案</strong></p>'+
  '<p class="muted">只在瀏覽器內檢查檔案格式、企業識別、33 類資料筆數、重複紀錄與資料歸屬；不會上傳。'+
  '這不是完整資料庫還原，也不是防竄改的數位簽章驗證。</p>'+
  '<div class="field"><label for="wmArchiveVerifyFile">選擇本企業的封存 JSON 檔</label>'+
  '<input type="file" id="wmArchiveVerifyFile" accept=".json,application/json"></div>'+
  '<button type="button" class="btn" data-wf-archive="verify">檢查封存檔案</button>';
 $('appContent').innerHTML=panel('企業營運資料匯出',content);
};
function wfAssertArchiveAccess(tenant,generation,userId){
 if(app.mode!=='real'||!app.token||!['owner','hr'].includes(role())||
  app.tenantId!==tenant||app.user?.id!==userId||wfAuthGeneration!==generation)
  throw Error('企業或登入身分已變更，取消資料匯出');
}
function wfArchiveRowKey(table,row){
 if(table==='wm_qr_uses')return row.challenge_id&&row.member_id
  ?row.challenge_id+':'+row.member_id:null;
 if(table==='wm_branch_qr_settings')return row.branch_id;
 if(['wm_attendance_rules','wm_availability_policies','wm_schedule_rules'].includes(table))
  return row.tenant_id;
 return row.id;
}
async function wfArchivePages(table,tenant,generation,userId,progress){
 const records=[],seen=new Set();
 let expected=null;
 for(let offset=0;;offset+=WF_ARCHIVE_PAGE_SIZE){
  wfAssertArchiveAccess(tenant,generation,userId);
  const page=await call('/rest/v1/rpc/wm_archive_table_page','POST',{
   p_tenant:tenant,p_table:table,p_offset:offset,p_limit:WF_ARCHIVE_PAGE_SIZE
  },app.token);
  wfAssertArchiveAccess(tenant,generation,userId);
  const total=page?.total_count,values=page?.rows;
  if(page?.tenant_id!==tenant||page?.table!==table||page?.offset!==offset||
   !Number.isSafeInteger(total)||total<0||!Array.isArray(values)||
   values.length>WF_ARCHIVE_PAGE_SIZE)
   throw Error(table+' 回傳資料格式或企業不正確，取消匯出');
  if(expected===null)expected=total;
  if(total!==expected)throw Error(table+' 匯出期間筆數變動，已取消匯出');
  if(expected>WF_ARCHIVE_MAX_ROWS)throw Error(table+' 超過每次匯出安全上限');
  for(const row of values){
   const key=row&&wfArchiveRowKey(table,row);
   const owner=table==='wm_tenants'?row?.id:row?.tenant_id;
   if(owner!==tenant||!key||seen.has(key))
    throw Error(table+' 含跨企業資料或重複識別碼，取消匯出');
   seen.add(key);records.push(row);
  }
  if(progress)progress.textContent='已取得 '+table+'：'+records.length+' / '+expected+' 筆';
  if(values.length<WF_ARCHIVE_PAGE_SIZE)break;
 }
 if(records.length!==expected)throw Error(table+' 筆數不足，已取消不完整匯出');
 return records;
}
async function wfExportTenantArchive(progress=null){
 const tenant=app.tenantId,generation=wfAuthGeneration,userId=app.user?.id;
 wfAssertArchiveAccess(tenant,generation,userId);
 const started=new Date().toISOString(),tables={},counts={};
 for(const table of WF_ARCHIVE_TABLES){
  const rows=await wfArchivePages(table,tenant,generation,userId,progress);
  tables[table]=rows;counts[table]=rows.length;
 }
 wfAssertArchiveAccess(tenant,generation,userId);
 const file={format:'workforce-operational-export-v2',tenant_id:tenant,
  started_at_utc:started,finished_at_utc:new Date().toISOString(),
  limitations:'Authorization-scoped non-transactional export. No Auth accounts, private wages, storage objects, LINE bindings, invite or QR secrets, or automated recovery.',
  table_counts:counts,tables};
 const text=JSON.stringify(file);
 const blob=new Blob([text],{type:'application/json;charset=utf-8'});
 const url=URL.createObjectURL(blob);
 try{
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download='workforce-export-'+tenant.slice(0,8)+'-'+today()+'.json';
  document.body.appendChild(anchor);anchor.click();anchor.remove();
 }finally{setTimeout(()=>URL.revokeObjectURL(url),5000);}
 return counts;
}
function wfValidateArchiveContent(content,tenant){
 let archive;
 try{archive=JSON.parse(content);}catch{throw Error('封存檔不是有效 JSON');}
 if(!archive||archive.format!=='workforce-operational-export-v2'||
  archive.tenant_id!==tenant||!archive.tables||!archive.table_counts)
  throw Error('封存格式或所屬企業不符合');
 const names=Object.keys(archive.tables);
 const counts=Object.keys(archive.table_counts);
 if(names.length!==WF_ARCHIVE_TABLES.length||
  counts.length!==WF_ARCHIVE_TABLES.length||
  names.some(x=>!WF_ARCHIVE_TABLES.includes(x))||
  counts.some(x=>!WF_ARCHIVE_TABLES.includes(x)))
  throw Error('封存資料類別不完整或含額外表格');
 let total=0;
 for(const table of WF_ARCHIVE_TABLES){
  const rows=archive.tables[table],expected=archive.table_counts[table];
  if(!Array.isArray(rows)||!Number.isSafeInteger(expected)||expected<0||
   expected>WF_ARCHIVE_MAX_ROWS||rows.length!==expected)
   throw Error(table+' 封存筆數不一致');
  const seen=new Set();
  for(const row of rows){
   const id=row&&wfArchiveRowKey(table,row);
   const parent=table==='wm_tenants'?row?.id:row?.tenant_id;
   if(!id||parent!==tenant||seen.has(id))
    throw Error(table+' 有重複識別碼或混入其他企業紀錄');
   seen.add(id);
  }
  total+=expected;
 }
 return {tables:names.length,records:total};
}
document.addEventListener('click',async event=>{
 if(!event.target.closest('#appContent, #pageActions'))return;
 const button=event.target.closest('[data-wf-archive]');
 if(!button||button.disabled||app.tab!=='backup'||app.archiveBusy)return;
 if(button.dataset.wfArchive==='verify'){
  const file=$('wmArchiveVerifyFile')?.files?.[0];
  if(!file){banner('請先選擇封存 JSON 檔',true);return;}
  if(file.size>100*1024*1024){banner('檔案超過 100 MB，請使用桌面資料驗證工具',true);return;}
  button.disabled=true;
  try{
   const result=wfValidateArchiveContent(await file.text(),app.tenantId);
   banner('檔案結構檢查通過：'+result.tables+' 類、'+result.records+' 筆。請妥善保管。');
  }catch(error){banner(error.message||'封存檔案驗證失敗',true);}
  finally{button.disabled=false;}
  return;
 }
 if(button.dataset.wfArchive!=='download')return;
 if(!confirm('此檔包含企業員工個資、出勤及假勤紀錄。確認在受控裝置下載並妥善加密保存？'))return;
 app.archiveBusy=true;button.disabled=true;
 const progress=$('wmArchiveProgress');
 try{
  const counts=await wfExportTenantArchive(progress);
  banner('企業營運資料已下載：'+Object.values(counts).reduce((sum,n)=>sum+n,0)+' 筆');
 }catch(error){banner(error.message||'匯出失敗，沒有產生不完整的檔案',true);}
 finally{app.archiveBusy=false;if(app.tab==='backup')render();}
});

/* Public product entry: feature links reuse the real tab router and authentication UI. */
if(wfWebExplicit){
 const requested=wfWebQuery.get('tab');
 if(wfWebTrial&&requested&&Object.prototype.hasOwnProperty.call(TABS,requested))setTab(requested);
 if(!app.token&&!wfWebDeepLink&&['login','register'].includes(wfWebView)){
  showAuth();if(wfWebView==='register')authTab(true);
 }
}
