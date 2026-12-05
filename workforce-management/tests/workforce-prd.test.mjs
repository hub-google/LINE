import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const src=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');

test('Latest Work GPS migration rejects spoofable accuracy and preserves punch idempotency',()=>{
 const sql=migration('20261117151000_workforce_gps_accuracy_guard.sql');
 assert.match(sql,/p_accuracy > 100/);
 assert.match(sql,/least\(p_accuracy,30\)/);
 assert.match(sql,/v_row\.member_id is distinct from p_member/);
 assert.match(src,/gpsRequired/);
 assert.match(src,/payload\.accuracy>100/);
 assert.match(src,/補卡申請/);
});

test('Workforce client remains syntactically valid and contains only publishable key',()=>{
 assert.doesNotThrow(()=>new vm.Script(src));
 assert.match(src,/sb_publishable_/);
 assert.doesNotMatch(src,/sb_secret_[A-Za-z0-9]|service_role\s*[:=]\s*['"]/);
});
test('existing public demo routes remain available',()=>{
 for(const marker of ['const DEMO_ID=','wm_demo_api','wm_clock','wm_submit_request','wm_decide_request',
  'function schedule()','function punch()','function employees()','function reports()'])assert.ok(src.includes(marker),marker);
});
test('extended HR PRD UI is wired to real server actions',()=>{
 for(const marker of ['wm_create_invite','wm_accept_invite','wm_import_employees','wm_copy_week',
  'wm_insert_draft_schedule','wm_create_swap','wm_consent_swap','wm_review_swap',
  'wm_month_report','wm_close_month','wm_adjust_closed_month','wm_withdraw_request',
  'TABS.inbox','TABS.periods','newDepartment','newAvailability','newRequirement','newTemplate',
  'csvRows','proposeWorkforceWeek','newAdjustment'])assert.ok(src.includes(marker),marker);
});
test('auto schedule makes fair, nonoverlapping Monday suggestions',()=>{
 const start=src.indexOf('function wfAutoWeekWindows(');
 const end=src.indexOf('const wfAutoMaxRows=',start);
 assert.ok(start>0&&end>start);
 const body=src.slice(start,end);
 const dayAdd=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
 const taiDay=s=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s));
 const data={date:'2026-11-09',data:{
  members:[{id:'one',branch_id:'branch',employee_code:'001',status:'active'},
   {id:'two',branch_id:'branch',employee_code:'002',status:'active'}],
  requirements:[{branch_id:'branch',weekday:1,starts_local:'09:00:00',ends_local:'17:00:00',needed:2}],
  shifts:[],requests:[],availability:[]}};
 const result=new Function('app','dayAdd','taiDay',body+';return proposeWorkforceWeek();')(data,dayAdd,taiDay);
 assert.equal(result.suggestions.length,2);
 assert.equal(result.gaps.length,0);
 assert.notEqual(result.suggestions[0].member_id,result.suggestions[1].member_id);
 assert.equal(result.suggestions[0].starts_at,'2026-11-09T01:00:00.000Z');
});
test('CSV parser supports Chinese headers, quoted commas and branch lookup',()=>{
 const start=src.indexOf('function csvRows(text){'),end=src.indexOf('function downloadCsv(){',start);
 assert.ok(start>0&&end>start);
 const fn=new Function('app',src.slice(start,end)+';return csvRows;')({
  mode:'demo',data:{branches:[{id:'b1',name:'台北,中山店'}]}});
 const {rows,issues}=fn('員工編號,姓名,分店,角色,聘僱類型\nCSV003,"王,小明","台北,中山店",員工,兼職\n');
 assert.equal(issues.length,0);
 assert.equal(rows.length,1);
 assert.equal(rows[0].name,'王,小明');
 assert.equal(rows[0].branch_id,'b1');
 assert.equal(rows[0].employment_type,'part_time');
});
test('all critical database RPCs and tenant RLS guards are versioned',()=>{
 const base=migration('20261104_workforce_prd_departments_invitations_inbox.sql');
 const swap=migration('20261104_workforce_prd_shift_swap_approval.sql');
 const monthly=migration('20261104_workforce_prd_monthly_reports_corrections.sql');
 const gps=migration('20261104_workforce_prd_gps_punch_guard.sql');
 const importSql=migration('20261104_workforce_prd_bulk_employee_import.sql');
 for(const fragment of ['wm_create_invite','wm_accept_invite','wm_notifications',
  'wm_departments','wm_staffing_requirements','wm_private.is_owner'])assert.ok(base.includes(fragment),fragment);
 for(const fragment of ['wm_create_swap','wm_consent_swap','wm_review_swap','wm_shift_revisions','target_accepted_at'])assert.ok(swap.includes(fragment),fragment);
 for(const fragment of ['wm_month_report','wm_close_month','wm_adjust_closed_month','wm_attendance_adjustments'])assert.ok(monthly.includes(fragment),fragment);
 for(const fragment of ['wm_punch_validate','v_branch.gps_required','same']){if(fragment!=='same')assert.ok(gps.includes(fragment),fragment);}
 assert.match(importSql,/on conflict\(tenant_id,employee_code\) do nothing/);
 assert.match(swap,/private\.can_manage|wm_private\.can_manage/);
});


test('HR-LVE policy version and reserved balances cannot be approved without required stages',()=>{
 const policy=migration('20261104_workforce_prd_leave_policy_versions.sql');
 const ledger=migration('20261104_workforce_prd_leave_pending_ledger.sql');
 const stages=migration('20261104_workforce_prd_request_approval_stages.sql');
 const decision=migration('20261104_workforce_prd_approval_policy_balances.sql');
 const demo=migration('20261104_workforce_prd_demo_leave_api.sql');
 for(const term of ['wm_leave_policies','effective_from','yearly_basis','balance_required',
 'approval_levels','wm_save_leave_policy','wm_grant_leave_hours'])assert.ok(policy.includes(term),term);
 for(const term of ['wm_private.leave_balance_core','pending_hours','remaining_hours',
 'wm_leave_request_guard','wm_leave_balances'])assert.ok(ledger.includes(term),term);
 for(const term of ['wm_request_approval_steps','wm_review_request_step','wm_leave_final_approval_guard',
 'wm_request_step_status','leave_policy_id','不同主管'])assert.ok(stages.includes(term),term);
 assert.match(decision,/wm_private\.leave_balance_core/);
 assert.match(demo,/98d3505c-cbe6-46ed-a95a-13672e6d98f4/);
 assert.match(src,/wm_demo_leave_api/);
 assert.match(src,/wm_save_leave_policy/);
 assert.match(src,/wm_review_request_step/);
 assert.match(src,/showLeavePolicyForm/);
 assert.match(src,/showLeaveGrantForm/);
 assert.match(src,/pending_hours/);
});
test('HR-ORG sensitive wage columns are isolated from ordinary employee REST reads',()=>{
 const sql=migration('20261104_workforce_prd_private_wages.sql');
 assert.match(sql,/REVOKE SELECT ON TABLE public\.wm_members FROM authenticated/);
 assert.match(sql,/GRANT SELECT \(id,tenant_id,branch_id,user_id/);
 assert.doesNotMatch(sql,/GRANT SELECT \([^)]*hourly_rate/);
 assert.match(sql,/wm_staff_wages/);
 assert.match(src,/wm_staff_wages/);
 assert.match(src,/x\.tenant_id===app\.tenantId&&x\.user_id===app\.user\?\.id/);
});
function leavePolicyFormFixture(){
 const app={mode:'real',token:'synthetic',tenantId:'test-tenant',data:{leavePolicies:[]}};
 let scope='test-tenant|user-a|0';
 const fields={starts_at:{value:'2026-12-05T23:59'},ends_at:{value:'2026-12-06T03:00'},
  leave_kind:{value:'annual',innerHTML:''},reason:{value:'synthetic note'}};
 const status={textContent:''},form={elements:fields,querySelector:()=>status};
 const env=vm.createContext({app,esc:String,wfWorkspaceScope:()=>scope});
 const part=(start,end)=>{
  const a=src.indexOf(start),b=src.indexOf(end,a+start.length);assert.ok(a>0&&b>a);return src.slice(a,b);
 };
 vm.runInContext(part('function taiDay(','function status(')+
  part('const wfBuiltinLeaveChoices=',"function showRequest("),env);
 env.fixtureForm=form;
 vm.runInContext('wfLeaveFormScopes.set(fixtureForm,wfWorkspaceScope());',env);
 const policy=(kind,day,label,is_active,tenant=app.tenantId)=>({tenant_id:tenant,leave_kind:kind,effective_from:day,label,is_active});
 return {env,app,fields,form,status,policy,changeScope:()=>{scope='test-tenant|user-b|1';}};
}
test('leave form uses the latest effective version at the selected Taipei start day, preserving still-valid content',()=>{
 const f=leavePolicyFormFixture();
 f.app.data.leavePolicies=[
  f.policy('annual','2026-12-01','舊特休',true),f.policy('annual','2026-12-06','新特休',true),
  f.policy('retired','2026-12-06','已停用假別',false),f.policy('retired','2026-12-01','舊排休',true),
  f.policy('new_kind','2026-12-06','新假別',true)
 ];
 f.env.wfRefreshLeavePolicyChoices(f.form);assert.match(f.fields.leave_kind.innerHTML,/舊特休.*舊排休/);
 f.fields.starts_at.value='2026-12-06T00:00';f.env.wfRefreshLeavePolicyChoices(f.form);
 const html=f.fields.leave_kind.innerHTML;
 assert.match(html,/新特休.*新假別/);assert.doesNotMatch(html,/舊特休|舊排休/);
 assert.equal(f.fields.leave_kind.value,'annual');
 assert.equal(f.fields.ends_at.value,'2026-12-06T03:00');assert.equal(f.fields.reason.value,'synthetic note');
 assert.match(f.status.textContent,/2026-12-06/);
 f.env.wfCheckLeavePolicyChoice(f.form,f.fields.starts_at.value,'new_kind');
 assert.throws(()=>f.env.wfCheckLeavePolicyChoice(f.form,f.fields.starts_at.value,'retired'),/選擇有效假別/);
 // The preloaded default still uses today's Taipei date; the period lookup explicitly uses its selected date.
 assert.match(src,/const balanceOn=today\(\);[\s\S]*?p_on:balanceOn[\s\S]*?data\.leaveBalanceOn=balanceOn/);
 assert.match(src,/rpc\/wm_leave_balances','POST',\s*\{p_tenant:tenant,p_member:id,p_on:on\}/);
});
test('a disappearing selection is cleared rather than silently replaced, and missing history has precise legacy defaults',()=>{
 const f=leavePolicyFormFixture();
 assert.deepEqual(Array.from(f.env.wfLeavePolicyOptions('2026-12-06'),x=>x[0]),['annual','sick','personal','other']);
 f.app.data.leavePolicies=[f.policy('annual','2026-12-06','停用特休',false),f.policy('custom','2026-12-07','明日新別',true)];
 f.fields.starts_at.value='2026-12-06T09:00';
 f.env.wfRefreshLeavePolicyChoices(f.form);assert.equal(f.fields.leave_kind.value,'');
 assert.doesNotMatch(f.fields.leave_kind.innerHTML,/value="annual"|明日新別/);
 assert.match(f.fields.leave_kind.innerHTML,/value="sick"/);
 f.app.data.leavePolicies=['annual','sick','personal','other'].map(k=>f.policy(k,'2026-12-06','停用',false));
 f.env.wfRefreshLeavePolicyChoices(f.form);assert.match(f.fields.leave_kind.innerHTML,/沒有可選假別/);
});
test('malformed dates, wrong-tenant data and stale signed form scope fail closed',()=>{
 const f=leavePolicyFormFixture();
 for(const v of ['', '2026-02-30T09:00','2026-12-01T24:00','2026-12-01 09:00'])
  assert.equal(f.env.wfLeaveStartDay(v),'');
 f.app.data.leavePolicies=[f.policy('annual','2026-12-01','foreign',true,'other-tenant')];
 assert.equal(f.env.wfLeavePolicyOptions('2026-12-06').length,0);
 f.app.data.leavePolicies=[];
 f.changeScope();f.env.wfRefreshLeavePolicyChoices(f.form);
 assert.equal(f.fields.leave_kind.value,'');assert.match(f.status.textContent,/登入已變更/);
 assert.throws(()=>f.env.wfCheckLeavePolicyChoice(f.form,'2026-12-06T09:00','annual'),/登入已變更/);
});


test('HR-ATT-05 missing punch, late and early cases are tenant-scoped and immutable',()=>{
 const sql=migration('20261104_workforce_prd_attendance_anomalies.sql');
 for(const term of ['wm_attendance_anomalies','wm_private.scan_attendance_core',
  "missing_in","missing_out","late","early","wm_demo_attendance_api",
  "status='approved'","UNIQUE(tenant_id,shift_id,kind)"])assert.ok(sql.includes(term),term);
 assert.match(sql,/wm_private\.member_visible\(tenant_id,member_id\)/);
 assert.match(src,/TABS\.anomalies/);
 assert.match(src,/wm_demo_attendance_api/);
 assert.match(src,/wm_resolve_attendance_anomaly/);
 assert.match(src,/renderAttendanceCases/);
});

test('HR-LVE-07 private evidence requires per-request authorization, verified storage object and approval gate',()=>{
 const sql=migration('20261104_workforce_prd_private_evidence_bucket.sql');
 const guards=migration('20261104_workforce_prd_evidence_approval_guard.sql');
 for(const term of ['wm-private-evidence','5242880','image/jpeg','image/png','application/pdf',
   'wm_request_documents','wm_private.can_access_evidence','wm_request_evidence_storage_download',
   'wm_request_evidence_storage_upload','wm_request_evidence_guard'])assert.ok(sql.includes(term),term);
 assert.match(sql,/FOR INSERT TO authenticated/);
 assert.match(sql,/FOR SELECT TO authenticated/);
 assert.match(sql,/r.status='pending'/);
 assert.match(sql,/wm_private\.can_manage\(r\.tenant_id\)/);
 assert.match(guards,/JOIN storage\.objects o/);
 assert.match(guards,/此假別需要上傳證明附件後才能核准/);
 assert.match(src,/wm_request_documents/);
 assert.match(src,/\/storage\/v1\/object\/wm-private-evidence\//);
 assert.match(src,/\/storage\/v1\/object\/authenticated\/wm-private-evidence\//);
 assert.match(src,/app\.mode!=='real'/);
});

test('all employee app enhancements preserve the same static Github Pages app and backend',()=>{
 assert.match(src,/const API='https:\/\/unapiwajmgqqtdkixaab\.supabase\.co'/);
 assert.match(src,/const DEMO_ID='98d3505c-cbe6-46ed-a95a-13672e6d98f4'/);
 const open=src.match(/function openModal\(/g)||[];
 assert.equal(open.length,1);
 assert.doesNotThrow(()=>new vm.Script(src));
});



test('HR-SCH-05 tenant-defined hour/rest and cross-store permissions protect real shifts',()=>{
 const limits=migration('20261105_workforce_company_schedule_rules.sql');
 const assignment=migration('20261105_workforce_cross_branch_assignments.sql');
 const demo=migration('20261105_workforce_demo_company_schedule_rules.sql');
 for(const marker of ['wm_schedule_rules','min_rest_minutes','max_shift_minutes',
  'max_week_minutes','guard_shift_overlap'])assert.ok(limits.includes(marker),marker);
 for(const marker of ['wm_member_branches','wm_assign_branch','cross_branch_assigned',
  '員工未獲授權跨店'])assert.ok(assignment.includes(marker),marker);
 assert.match(demo,/98d3505c-cbe6-46ed-a95a-13672e6d98f4/);
 assert.match(src,/showScheduleRulesForm/);
 assert.match(src,/showBranchSupportForm/);
});
test('HR-ATT-04 QR is 90 seconds, identity checked, replay-guarded and locally rendered',()=>{
 const code=migration('20261105_workforce_dynamic_qr_clock.sql');
 const replay=migration('20261105_workforce_qr_replay_guard.sql');
 for(const term of ['wm_qr_challenges','wm_branch_qr_settings','wm_clock_qr','wm_issue_qr',
  '90 seconds','extensions.digest','allow_gps_replacement','wm.qr_verified_branch'])
  assert.ok(code.includes(term),term);
 for(const term of ['FOR UPDATE','wm_qr_uses','同一個 QR','idempotent'])
  assert.ok(replay.includes(term),term);
 const vendor=readFileSync(new URL('../vendor/qrcode.min.js',import.meta.url),'utf8');
 const license=readFileSync(new URL('../vendor/QR-CODE-LICENSE',import.meta.url),'utf8');
 assert.ok(vendor.length>10000);
 assert.match(license,/MIT License/);
 assert.match(src,/TABS\.qr/);
 assert.match(src,/wm_issue_qr/);
 assert.match(src,/wm_clock_qr/);
 assert.match(src,/\.\/vendor\/qrcode\.min\.js/);
});
test('HR-RPT personal attendance report excludes breaks across Taiwan midnight',()=>{
 const start=src.indexOf('function attendanceRows(');
 const end=src.indexOf('async function runAttendanceDetail(',start);
 assert.ok(start>0&&end>start);
 const taiDay=s=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s));
 const taiStamp=s=>String(s);
 const person=id=>id==='u1'?{employee_code:'EM001',display_name:'虛構員工',
  branch_id:'b1',department_id:'d1'}:null;
 const parse=new Function('taiDay','taiStamp','person',
  src.slice(start,end)+';return attendanceRows;')(taiDay,taiStamp,person);
 const punch=(kind,at)=>({member_id:'u1',kind,punched_at:at});
 const out=parse([
  punch('IN','2026-11-04T23:00:00+08:00'),
  punch('BREAK_START','2026-11-05T00:00:00+08:00'),
  punch('BREAK_END','2026-11-05T00:30:00+08:00'),
  punch('OUT','2026-11-05T01:30:00+08:00')
 ],'2026-11-04','2026-11-05');
 assert.equal(out.length,1);
 assert.equal(out[0].day,'2026-11-04');
 assert.equal(out[0].workMinutes,120);
 assert.equal(out[0].incomplete,false);
});


test('HR sidebar remains usable with expanded PRD sections on desktop and mobile',()=>{
 const css=readFileSync(new URL('../style.css',import.meta.url),'utf8');
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(css,/\.sidebar nav\{[^}]*overflow-y:auto/);
 assert.match(css,/\.sidebar \.sidebar-foot\{[^}]*flex:0 0 auto/);
 assert.match(css,/@media \(max-width:760px\)\{[^}]*100dvh/);
 assert.match(src,/organizeWorkforceMenu/);
 for(const tab of ['overview','schedule','punch','requests','approvals','employees','reports',
  'inbox','periods','anomalies','line','qr','settings']) {
  assert.match(src,new RegExp("'"+tab+"'"));
 }
 assert.match(html,/<nav id="nav"/);
});

test('real Auth onboarding uses safe minimal-response inserts without exposing private wage columns',()=>{
 const sql=migration('20261105101037_workforce_tenant_creator_bootstrap_read.sql');
 assert.match(sql,/created_by = \(SELECT auth\.uid\(\)\)/);
 assert.match(sql,/is_demo = false/);
 assert.match(src,/\['\/rest\/v1\/wm_tenants','\/rest\/v1\/wm_members'\]\.includes\(url\)/);
 assert.match(src,/return=minimal/);
 assert.match(src,/newTenantId=crypto\.randomUUID\(\)/);
});

test('evidence RLS invokes only a granted, identity-checked private predicate',()=>{
 const sql=migration('20261105102630_workforce_evidence_rls_authenticated_execute.sql');
 assert.match(sql,/GRANT EXECUTE ON FUNCTION wm_private\.can_access_evidence\(text, boolean\)/);
 assert.match(sql,/TO authenticated/);
 assert.doesNotMatch(sql,/TO anon\b|TO PUBLIC\b/i);
});


test('HR-LVE approved leave cancellation and lifecycle have audited RPCs',()=>{
 const sql=migration('20261111_workforce_leave_cancel_lifecycle.sql');
 for(const m of ['wm_leave_cancellations','wm_request_leave_cancellation','wm_decide_leave_cancellation',
  'wm_list_leave_cancellations','wm_set_employment_status','wm_request_actions',
  'wm_private.can_approve_member','wm_period_closures',
  'ENABLE ROW LEVEL SECURITY','REVOKE ALL ON TABLE public.wm_leave_cancellations'])assert.ok(sql.includes(m),m);
 assert.match(sql,/m\.user_id=v_actor/);
 assert.match(sql,/m\.role='owner'/);
 assert.match(sql,/r\.status<>'approved'/);
 assert.match(src,/data-wf-lifecycle="requestCancel"/);
 assert.match(src,/data-wf-lifecycle="decideCancel"/);
 assert.match(src,/data-wf-lifecycle="employment"/);
 assert.match(src,/wm_list_leave_cancellations/);
});
test('HR-LVE correction subtype persists independently from display text',()=>{
 const sql=migration('20261111_workforce_structured_correction_type.sql');
 for(const key of ['correction_type','漏上班卡','漏下班卡','上下班皆漏卡',
  '出勤時間更正','未分類','wm_request_correction_type'])assert.ok(sql.includes(key),key);
 assert.match(src,/x\.correction_type/);
});
test('weekly hours reuse break-aware session engine, including midnight shifts',()=>{
 const begin=src.indexOf('function attendanceRows('),end=src.indexOf('async function runAttendanceDetail()',begin);
 assert.ok(begin>0&&end>begin);
 const taiDay=s=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s));
 const taiStamp=s=>new Date(s).toISOString();
 const fn=new Function('person','taiDay','taiStamp',src.slice(begin,end)+';return attendanceRows;')(
  id=>({id,employee_code:'E01',display_name:'Test Staff',branch_id:'B',department_id:'D'}),taiDay,taiStamp);
 const punches=[
  {member_id:'M',kind:'IN',punched_at:'2026-11-11T14:00:00Z'},
  {member_id:'M',kind:'BREAK_START',punched_at:'2026-11-11T16:00:00Z'},
  {member_id:'M',kind:'BREAK_END',punched_at:'2026-11-11T16:30:00Z'},
  {member_id:'M',kind:'OUT',punched_at:'2026-11-11T22:00:00Z'}
 ];
 const rows=fn(punches,'2026-11-11','2026-11-17');
 assert.equal(rows.length,1);
 assert.equal(rows[0].day,'2026-11-11');
 assert.equal(rows[0].workMinutes,450); // 8 hours elapsed less 30 minutes break
 assert.equal(rows[0].incomplete,false);
 const unpaired=fn(punches.slice(0,3),'2026-11-11','2026-11-17');
 assert.equal(unpaired[0].incomplete,true);
 assert.equal(unpaired[0].workMinutes,0);
 assert.match(src,/wfRunAttendanceQuery\(\{from,to,check\}\)/);
 assert.match(src,/d\.comparisonStatus==='原始打卡不完整'/);
});


test('HR-SCH employee availability requires manager review and tenant cutoff',()=>{
 const sql=migration('20261111_workforce_availability_review_cutoff.sql');
 for(const symbol of ['wm_availability_policies','wm_review_availability',
  'wm_withdraw_availability','wm_get_availability_policy',
  'wm_set_availability_policy','wm_availability_submit_guard',
  'wm_private.can_approve_member','wm_private.guard_availability_submission'])
  assert.ok(sql.includes(symbol),symbol);
 assert.match(sql,/NEW\.status:='pending'/);
 assert.match(sql,/wm_private\.my_role\(p_tenant\) NOT IN \('owner','hr'\)/);
 assert.match(sql,/REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER/);
 assert.match(src,/data-wf-availability="review"/);
 assert.match(src,/data-wf-availability="withdraw"/);
 assert.match(src,/const pendingBlackout=/);
 assert.match(src,/wm_get_availability_policy/);
});


test('HR-LVE-03 retains the original approved leave until date amendment final approval',()=>{
 const sql=migration('20261111_workforce_approved_leave_amendment.sql');
 for(const v of ['wm_leave_amendments','wm_leave_amendment_steps',
  'wm_request_leave_amendment','wm_review_leave_amendment','wm_list_leave_amendments',
  'wm_private.can_approve_member','wm_private.leave_balance_core',
  'wm_period_closures','wm_request_actions','wm_audit',
  'approved','rejected','pending'])assert.ok(sql.includes(v),v);
 assert.match(sql,/original_starts_at timestamptz NOT NULL/);
 assert.match(sql,/proposed_starts_at timestamptz NOT NULL/);
 assert.match(sql,/UNIQUE\(amendment_id,reviewer_id\)/);
 assert.match(sql,/status='pending'/);
 assert.match(sql,/IF v_steps\+1<v_required THEN/);
 assert.match(sql,/UPDATE public\.wm_requests\s+SET starts_at=a\.proposed_starts_at/);
 assert.match(sql,/other\.id<>r\.id/);
 assert.match(sql,/REVOKE ALL ON public\.wm_leave_amendments FROM PUBLIC,anon,authenticated/);
 assert.match(sql,/auth\.uid\(\)/);
 assert.match(src,/wm_list_leave_amendments/);
 assert.match(src,/data-wf-leave-amend="submit"/);
 assert.match(src,/data-wf-leave-amend="review"/);
 assert.match(src,/wf_leave_amend_request/);
 assert.match(src,/wf_leave_amend_review/);
});


test('HR-LVE-05 labels overtime advance/retroactive without altering attendance',()=>{
 const sql=migration('20261111_workforce_overtime_advance_retroactive.sql');
 for(const symbol of ['overtime_timing','advance','retroactive',
 'wm_submit_overtime_request','wm_period_closures','wm_submit_request',
 'wm_private.autofill_workforce_overtime_timing','wm_audit',
 'REVOKE ALL ON FUNCTION public.wm_submit_overtime_request'])
 assert.ok(sql.includes(symbol),symbol);
 assert.match(sql,/p_end>p_start\+interval '24 hours'/);
 assert.match(sql,/p_timing='advance' AND p_start<=clock_timestamp\(\)/);
 assert.match(sql,/p_timing='retroactive' AND p_end>clock_timestamp\(\)/);
 assert.doesNotMatch(sql,/UPDATE public\.wm_punches|DELETE FROM public\.wm_punches/i);
 assert.match(src,/name:'overtime_timing',label:'加班申請時點'/);
 assert.match(src,/name==='request'&&data.kind==='overtime'/);
 assert.match(src,/wm_submit_overtime_request/);
});


test('HR-ATT-10 / HR-RPT-05 export audits identity and reports exact source counts',()=>{
 const sql=migration('20261111_workforce_attendance_history_export.sql');
 for(const marker of ['wm_prepare_attendance_export','wm_private.member_visible',
  'wm_punches','wm_requests','wm_request_actions','wm_attendance_adjustments',
  'wm_audit','attendance_history_export_requested','p_from','p_to','p_member',
  'REVOKE ALL ON FUNCTION public.wm_prepare_attendance_export'])
  assert.ok(sql.includes(marker),marker);
 assert.match(sql,/IF v_actor IS NULL/);
 assert.match(sql,/m\.tenant_id=p_tenant/);
 assert.match(sql,/wm_private\.member_visible\(p_tenant,p_member\)/);
 assert.match(sql,/p_to>\(p_from\+interval '5 years'\)::date/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.wm_prepare_attendance_export/);
 assert.doesNotMatch(sql,/UPDATE public\.wm_punches|DELETE FROM public\.wm_punches/i);
 for(const marker of ['wfHistoryExportForm','wfExportAttendanceHistory',
  'wm_prepare_attendance_export','wm_request_actions','wm_attendance_adjustments',
  'wfHistoryPages','reportCell','下載完整出勤歷程 CSV'])assert.ok(src.includes(marker),marker);
});
test('HR-RPT-05 range validation uses Taipei date boundaries and rejects over-five-year spans',()=>{
 const start=src.indexOf('function wfHistoryRange(from,to){');
 const end=src.indexOf('async function wfHistoryPages(',start);
 assert.ok(start>0&&end>start);
 const dayAdd=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
 const fn=new Function('dayAdd',src.slice(start,end)+';return wfHistoryRange;')(dayAdd);
 const good=fn('2026-11-11','2031-11-11');
 assert.equal(good.begin,'2026-11-10T16:00:00.000Z');
 assert.equal(good.end,'2031-11-11T16:00:00.000Z');
 assert.throws(()=>fn('2026-11-11','2031-11-12'),/五年/);
 assert.throws(()=>fn('2026-11-12','2026-11-11'),/不正確/);
 assert.throws(()=>fn('bad date','2026-11-11'),/不正確/);
});
test('HR-ATT-10 / HR-RPT-05 audited CSV export rejects incomplete pages and duplicate records',async()=>{
 const start=src.indexOf('async function wfHistoryPages(');
 const end=src.indexOf('async function wfExportAttendanceHistory(',start);
 assert.ok(start>0&&end>start);
 let callCount=0;
 const good=new Function('query',src.slice(start,end)+';return wfHistoryPages;')(
  async()=>{callCount++;return [{id:'r1'},{id:'r2'}];});
 assert.equal((await good('wm_punches','id','tenant_id=eq.test',2)).length,2);
 assert.equal(callCount,1);
 const missing=new Function('query',src.slice(start,end)+';return wfHistoryPages;')(
  async()=>[{id:'r1'}]);
 await assert.rejects(missing('wm_punches','id','tenant_id=eq.test',2),/缺少資料/);
 const duplicate=new Function('query',src.slice(start,end)+';return wfHistoryPages;')(
  async()=>[{id:'r1'},{id:'r1'}]);
 await assert.rejects(duplicate('wm_punches','id','tenant_id=eq.test',2),/分頁重複/);
 const failCount=new Function('query',src.slice(start,end)+';return wfHistoryPages;')(
  async()=>{throw Error('No network should be used');});
 await assert.rejects(failCount('wm_requests','id','tenant_id=eq.test',NaN),/格式錯誤/);
 assert.deepEqual(await good('wm_punches','id','tenant_id=eq.test',0),[]);
});
