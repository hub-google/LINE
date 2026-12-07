"""Exercise real Work Monster HTML with an in-memory HTTP fixture; never contact Supabase.

Requires Python Playwright and Chromium. Run with WM_CHROME pointing to a Chrome executable
(or Playwright's bundled Chromium), and optional WM_EVIDENCE_DIR for fictional screenshots.
"""
import argparse
import zipfile
import csv
import io
import json
import mimetypes
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://workmonster-fixture.invalid"
NOW = datetime.now(timezone.utc).replace(microsecond=0)
TW = timezone(timedelta(hours=8))
TODAY = NOW.astimezone(TW).date()
MONDAY = TODAY - timedelta(days=TODAY.weekday())

def uid(i):
    return "14670000-0000-4000-a000-" + str(i).zfill(12)

def at(day, hours=0):
    return (datetime.combine(day, datetime.min.time(), TW) + timedelta(hours=hours)).isoformat()

T, OTHER, B = uid(1), uid(2), uid(3)
ROLE = ("owner", "hr", "manager", "employee", "peer")
MEMBERS = {
    role: dict(id=uid(10+i), tenant_id=T, branch_id=B, user_id=uid(20+i),
               role="employee" if role == "peer" else role, status="active",
               display_name=("測試負責人", "測試人資", "測試主管", "測試員工小林", "不在主管範圍的同事")[i],
               employee_code=f"QA-{i+1:02}", employment_type="full_time",
               reports_to=uid(12) if role == "employee" else None)
    for i, role in enumerate(ROLE)
}

def assert_closed(page):
    page.locator("#overlay").wait_for(state="hidden")

class Fixture:
    def __init__(self):
        self.shifts = [
            dict(id=uid(41), tenant_id=T, member_id=MEMBERS["employee"]["id"], branch_id=B, status="published",
                 starts_at=at(MONDAY, 22), ends_at=at(MONDAY+timedelta(days=1), 6), updated_at=NOW.isoformat()),
            dict(id=uid(42), tenant_id=T, member_id=MEMBERS["peer"]["id"], branch_id=B, status="published",
                 starts_at=at(MONDAY, 9), ends_at=at(MONDAY, 18), updated_at=NOW.isoformat()),
        ]
        self.punches, self.requests, self.notes, self.decisions, self.trace = [], [], [], [], []
        self.errors, self.writes = [], []
        self.receipt_lost = True
        self.fail_detail_reads = False
        self.headers = {"access-control-allow-origin":"*", "access-control-allow-methods":"GET,POST,PATCH,HEAD,OPTIONS",
                        "access-control-allow-headers":"*", "access-control-expose-headers":"content-range",
                        "content-type":"application/json"}

    def rows(self, endpoint, role):
        own = MEMBERS.get(role, MEMBERS["employee"])["id"]
        scoped = set(m["id"] for m in MEMBERS.values()) if role in ("owner", "hr") else (
            {own, MEMBERS["employee"]["id"]} if role == "manager" else {own})
        visible = lambda rows: [r for r in rows if r["member_id"] in scoped]
        return {
            "wm_shift_templates": [dict(id=uid(51), tenant_id=T, name="虛構夜班", starts_local="22:00:00", ends_local="06:00:00", break_minutes=30)],
            "wm_tenants": [dict(id=T, name="工作怪獸驗收公司", is_demo=False)],
            "wm_branches": [dict(id=B, tenant_id=T, name="測試中山門市", gps_required=False, radius_m=100)],
            "wm_members": [m for m in MEMBERS.values() if m["id"] in scoped],
            "wm_shifts": [r for r in visible(self.shifts) if role != "employee" or r["status"] == "published"],
            "wm_punches": visible(self.punches), "wm_requests": visible(self.requests),
            "wm_request_actions": [r for r in self.decisions if role in ("owner","hr","manager","employee")],
            "wm_notifications": [r for r in self.notes if r["recipient_member_id"] == own],
            "wm_leave_policies": [dict(id=uid(50), tenant_id=T, leave_kind="annual", label="特休",
                                       is_active=True, effective_from="2020-01-01", accrual_basis="calendar")],
        }.get(endpoint, [])

    def select(self, endpoint, role, q):
        data = self.rows(endpoint, role)
        for field in ("id","tenant_id","member_id","user_id","reports_to","status","kind","request_id",
                      "starts_at","ends_at","created_at","punched_at","idempotency_key","actor_id","recipient_member_id","read_at"):
            for expr in q.get(field, []):
                op, x = expr.split(".", 1)
                if op == "eq": data = [r for r in data if r.get(field) == x]
                elif op == "in": data = [r for r in data if r.get(field) in x[1:-1].split(",")]
                elif op == "is" and x == "null": data = [r for r in data if r.get(field) is None]
                elif op in ("gte", "lt", "gt"):
                    def compare(r):
                        value = r.get(field)
                        if value is None: return False
                        a,b = (datetime.fromisoformat(value),datetime.fromisoformat(x)) if field.endswith("_at") else (value,x)
                        return a >= b if op == "gte" else a < b if op == "lt" else a > b
                    data = [r for r in data if compare(r)]
        order = q.get("order", ["id.asc"])[0]
        for criterion in reversed(order.split(",")):
            field, _, direction = criterion.partition('.')
            data.sort(key=lambda r: str(r.get(field) or ""), reverse=direction == "desc")
        return data

    def route(self, r):
        try:
            return self._route(r)
        except Exception as error:
            self.errors.append(("fixture", r.request.method, urlparse(r.request.url).path, str(error)))
            return r.abort("failed")

    def _route(self, r):
        u = urlparse(r.request.url)
        q = parse_qs(u.query)
        method = r.request.method
        endpoint = u.path.split("/")[-1]
        def response(value, status=200, **headers):
            return r.fulfill(status=status,headers={**self.headers,**headers},body=json.dumps(value,ensure_ascii=False))
        if u.hostname == "workmonster-fixture.invalid":
            path = ROOT / (u.path.lstrip("/") or "index.html")
            if path.is_file() and ROOT in path.resolve().parents:
                return r.fulfill(body=path.read_bytes(),content_type=mimetypes.guess_type(str(path))[0] or "application/octet-stream")
            return r.fulfill(status=404,body="not found")
        # Only synthesize the app's selected API and block all network egress.
        if u.hostname != "unapiwajmgqqtdkixaab.supabase.co":
            self.errors.append((method,u.hostname,u.path))
            return r.abort()
        if method == "OPTIONS": return r.fulfill(status=204,headers=self.headers)
        body = json.loads(r.request.post_data or "{}")
        role = r.request.headers.get("authorization","").removeprefix("Bearer wm-fixture-")
        self.trace.append((role,method,endpoint))
        if u.path == "/auth/v1/token" and q.get("grant_type")==["password"]:
            role = body["email"].split("@")[0]
            return response(dict(access_token="wm-fixture-"+role, user={"id":MEMBERS[role]["user_id"],"email":body["email"]}))
        if endpoint == "wm_demo_api" and body.get("p_action") == "snapshot":
            return response(dict(tenant=dict(id=T,name="公開驗收示範"),members=[],branches=[],shifts=[],punches=[],requests=[]))
        if endpoint in ("wm_demo_leave_api","wm_demo_attendance_api","wm_demo_schedule_api","wm_demo_branch_support"):
            if body.get("p_action")=="snapshot": return response({})
        if role not in MEMBERS:
            self.errors.append((method,endpoint,"unexpected identity"));return r.abort()
        if "/rest/v1/" in u.path and method in ("GET","HEAD"):
            if self.fail_detail_reads and endpoint=="wm_members" and "offset" in q:
                return response({"message":"隔離測試：明細查詢服務暫時不可用"},503)
            data=self.select(endpoint,role,q)
            if method=="HEAD": return r.fulfill(headers={**self.headers,"content-range":"*/"+str(len(data))},body="")
            return response(data[:int(q.get("limit",[10000])[0])])
        if endpoint in ("wm_list_leave_cancellations","wm_get_availability_policy","wm_list_leave_amendments",
                        "wm_leave_balances","wm_request_step_status","wm_staff_wages"):
            return response([])
        if endpoint == "wm_archive_table_page":
            assert role in ("owner","hr") and body["p_tenant"]==T and body["p_limit"]==500
            rows=self.rows(body["p_table"],role)
            return response(dict(tenant_id=T,table=body["p_table"],offset=body["p_offset"],total_count=len(rows),
                                 rows=rows[body["p_offset"]:body["p_offset"]+500]))
        if endpoint == "wm_shifts" and method=="POST":
            assert role=="manager" and body["member_id"]==MEMBERS["employee"]["id"] and body["tenant_id"]==T
            assert body["status"]=="draft"
            row=dict(**body,id=uid(43),updated_at=NOW.isoformat());self.shifts.append(row)
            self.writes.append((role,"draft"));return response([row])
        if endpoint == "wm_shifts" and method=="PATCH":
            assert role=="manager" and q.get("tenant_id")==["eq."+T]
            row=next(r for r in self.shifts if q.get("id")==["eq."+r["id"]])
            assert q["updated_at"]==["eq."+row["updated_at"]] and q["status"]==["eq."+row["status"]]
            row.update(body);self.writes.append((role,"publish"));return response([row])
        if endpoint == "wm_clock":
            m=MEMBERS["employee"]
            assert role=="employee" and body["p_member"]==m["id"] and body["p_key"].startswith("wm-")
            row=dict(id=uid(60),member_id=m["id"],tenant_id=T,actor_id=m["user_id"],branch_id=B,
                     kind=body["p_kind"],punched_at=NOW.isoformat(),source="web",idempotency_key=body["p_key"])
            assert not self.punches;self.punches.append(row);self.writes.append((role,"clock"))
            if self.receipt_lost: return r.abort("failed")
            return response(row)
        if endpoint == "wm_submit_request":
            assert role=="employee" and body["p_kind"]=="leave" and body["p_member"]==MEMBERS["employee"]["id"]
            row=dict(id=uid(70),member_id=body["p_member"],tenant_id=T,kind="leave",status="pending",
                     leave_kind=body["p_leave_kind"],starts_at=body["p_start"],ends_at=body["p_end"],created_at=NOW.isoformat())
            self.requests.append(row);self.writes.append((role,"leave"));return response(row)
        if endpoint == "wm_review_request_step":
            assert role=="manager" and body["p_approved"] is True and body["p_request"]==self.requests[0]["id"]
            self.requests[0]["status"]="approved";self.writes.append((role,"approve"))
            self.notes.append(dict(id=uid(80),tenant_id=T,recipient_member_id=MEMBERS["employee"]["id"],
                                   title="請假已核准",body="隔離驗收通知",created_at=NOW.isoformat(),read_at=None))
            return response(dict(id=body["p_request"],status="approved",request_status="approved"))
        if endpoint == "wm_mark_notification_read":
            assert role=="employee" and body["p_id"]==self.notes[0]["id"]
            self.notes[0]["read_at"]=NOW.isoformat();self.writes.append((role,"read"));return response(True)
        self.errors.append((role,method,endpoint));return r.abort()

def capture(page, evidence, name):
    if evidence: page.screenshot(path=str(evidence/(name+".png")),full_page=True,animations="disabled")

def go(page, tab):
    if page.viewport_size["width"]<761 and not page.locator(".sidebar").evaluate("(e)=>e.classList.contains('open')"):
        page.locator("#menuToggle").click()
    page.locator(f'#nav [data-tab="{tab}"]').click()

def sign_in(browser, f, role, width):
    c=browser.new_context(viewport=dict(width=width,height=900),service_workers="block")
    c.route("**/*",f.route)
    page=c.new_page()
    page.on("pageerror",lambda e:f.errors.append(("pageerror",str(e))))
    page.on("dialog",lambda dialog:dialog.accept())
    page.goto(ORIGIN+"/?view=workspace")
    page.locator("#authBtn").click()
    email=page.get_by_label("電子郵件",exact=True)
    password=page.get_by_label("密碼",exact=True)
    assert email.count()==1 and password.count()==1, "Sign-in inputs need programmatic labels"
    assert email.evaluate("(e)=>e===document.activeElement")
    if role=="owner":
        page.locator("#registerTab").press("Space")
        assert page.locator("#registerTab").get_attribute("aria-pressed")=="true"
        assert password.get_attribute("autocomplete")=="new-password"
        page.locator("#loginTab").press("Enter")
        assert page.locator("#loginTab").get_attribute("aria-pressed")=="true"
        assert password.get_attribute("autocomplete")=="current-password"
    email.fill(role+"@fixture.invalid")
    password.fill("test-only-password")
    page.locator("#authSubmit").click()
    page.wait_for_function("document.querySelector('#connectionLabel')?.textContent.includes('資料已同步') && sessionStorage.getItem('wm_auth')",timeout=8000)
    return c,page

def week(page):
    go(page,"schedule")
    page.locator('[data-extra="scheduleView"][data-view="week"]').click()
    field=page.locator("#weekPicker");field.fill(MONDAY.isoformat());field.dispatch_event("change")
    page.locator("#wfScheduleDetails").wait_for()

def check_new_shift_date(page, fixture):
    before = json.dumps(fixture.shifts, sort_keys=True)
    before_writes = list(fixture.writes)
    anchor = TODAY.replace(day=1)
    chosen = anchor + timedelta(days=17)
    edit = chosen + timedelta(days=3)
    day = lambda d: d.isoformat()
    go(page,"schedule")
    page.locator('[data-extra="scheduleView"][data-view="month"]').click()
    picker=page.locator("#weekPicker");picker.fill(day(anchor));picker.dispatch_event("change")
    page.locator("#wfScheduleDetails").wait_for()
    page.locator('[data-extra="monthScheduleDay"][data-day="'+day(chosen)+'"]').click()
    trigger=page.locator('[data-action="newShift"]')
    trigger.click()
    form=page.locator('form[data-form="shift"]')
    start=form.locator('[name="starts_at"]')
    end=form.locator('[name="ends_at"]')
    template=form.locator("#shiftTemplate")
    assert start.input_value()==day(chosen)+"T09:00", "New shift starts on the day selected on the calendar"
    assert end.input_value()==day(chosen)+"T18:00"
    assert trigger.get_attribute("aria-label")==day(chosen)+" 新增班次"
    template.select_option(uid(51))
    assert start.input_value()==day(chosen)+"T22:00" and end.input_value()==day(chosen+timedelta(days=1))+"T06:00"
    start.fill(day(edit)+"T20:45");end.fill(day(edit+timedelta(days=1))+"T05:10")
    template.select_option("")
    assert start.input_value()==day(edit)+"T20:45" and end.input_value()==day(edit+timedelta(days=1))+"T05:10"
    template.select_option(uid(51))
    assert start.input_value()==day(edit)+"T22:00" and end.input_value()==day(edit+timedelta(days=1))+"T06:00"
    template.select_option("");start.fill("");template.select_option(uid(51))
    assert start.input_value()==day(chosen)+"T22:00" and end.input_value()==day(chosen+timedelta(days=1))+"T06:00"
    page.locator('#overlay [data-action="closeModal"]').first.click()
    assert_closed(page)
    page.locator('[data-extra="allMonthSchedule"]').click()
    trigger.click();assert start.input_value()==day(anchor)+"T09:00"
    page.locator('#overlay [data-action="closeModal"]').first.click()
    page.locator('[data-extra="monthScheduleDay"][data-day="'+day(chosen)+'"]').click()
    page.locator('[data-extra="scheduleView"][data-view="week"]').click()
    trigger.click();assert start.input_value()==day(anchor)+"T09:00"
    page.locator('#overlay [data-action="closeModal"]').first.click()
    assert json.dumps(fixture.shifts,sort_keys=True)==before and fixture.writes==before_writes
    print("PASS: new-shift context",page.viewport_size["width"],"px; night template, explicit edits, cancel/reset; zero writes")

def download(page, selector):
    with page.expect_download() as value: page.locator(selector).click()
    return Path(value.value.path()).read_bytes()

def check_detail_refresh(browser, role, width, mode):
    f=Fixture()
    member=MEMBERS["employee"]["id"]
    f.requests.append(dict(id=uid(95),member_id=member,tenant_id=T,kind="leave",status="approved",
                           leave_kind="annual",starts_at=at(TODAY,9),ends_at=at(TODAY,11),created_at=NOW.isoformat()))
    for i, kind in enumerate(("IN","OUT")):
        f.punches.append(dict(id=uid(96+i),member_id=member,tenant_id=T,branch_id=B,kind=kind,
                             punched_at=at(TODAY,9+2*i),source="web"))
    context,page=sign_in(browser,f,role,width)
    go(page,"reports")
    mode_field=page.locator("#detailMode");mode_field.select_option(mode)
    page.locator("#detailMember").select_option(member)
    page.locator("#detailBranch").select_option(B)
    start=(TODAY-timedelta(days=3)).isoformat()
    page.locator("#detailFrom").fill(start)
    if mode=="leave":page.locator("#detailLeaveKind").fill("annual")
    weekly_date=page.locator("#reportDate")
    weekly_date.fill((TODAY-timedelta(days=2)).isoformat());weekly_date.dispatch_event("change")
    assert mode_field.input_value()==mode and page.locator("#detailMember").input_value()==member,         "Changing the weekly report must not reset the detail filter draft"
    assert page.locator("#detailFrom").input_value()==start and page.locator("#detailBranch").input_value()==B
    if mode=="leave":assert page.locator("#detailLeaveKind").input_value()=="annual"
    page.locator('[data-action="refreshReport"]').click()
    page.wait_for_function("document.querySelector('[data-action=exportCsv]')?.disabled===false",timeout=6000)
    assert mode_field.input_value()==mode and page.locator("#detailMember").input_value()==member
    assert page.locator("#detailFrom").input_value()==start and page.locator("#detailBranch").input_value()==B
    if mode=="leave":assert page.locator("#detailLeaveKind").input_value()=="annual"
    assert page.locator('[data-extra="exportAttendanceDetail"]').is_disabled()
    search=page.locator('[data-extra="runAttendanceDetail"]')
    csv_button=page.locator('[data-extra="exportAttendanceDetail"]')
    xlsx_button=page.locator('[data-extra="exportAttendanceXlsx"]')
    report_rows=page.locator('#detailResultRows')
    person=MEMBERS['employee']['display_name']
    search.click()
    report_rows.get_by_text(person,exact=True).first.wait_for()
    assert csv_button.is_enabled() and xlsx_button.is_enabled()
    confirmed=download(page,'[data-extra="exportAttendanceDetail"]')
    assert person in confirmed.decode("utf-8-sig")
    f.fail_detail_reads=True
    search.click()
    page.locator('#toast').get_by_text(re.compile("明細查詢服務暫時不可用")).wait_for()
    assert csv_button.is_disabled() and xlsx_button.is_disabled(), "Failed report refresh must not leave a previous report downloadable"
    assert person not in report_rows.inner_text()
    assert "查詢失敗" in page.locator("#detailResultStatus").inner_text()
    assert mode_field.input_value()==mode and page.locator("#detailMember").input_value()==member
    assert search.is_enabled()
    f.fail_detail_reads=False
    search.click()
    report_rows.get_by_text(person,exact=True).first.wait_for()
    assert csv_button.is_enabled() and xlsx_button.is_enabled()
    assert page.locator("#detailMode").input_value()==mode
    # A→B→A must not bring back results that were invalidated by the edit.
    page.locator("#detailMember").select_option("")
    page.locator("#detailMember").select_option(member)
    assert csv_button.is_disabled() and xlsx_button.is_disabled()
    assert person not in report_rows.inner_text()
    # A deliberate tab departure clears only the draft; the last submitted form criteria remain.
    page.locator("#detailBranch").select_option("")
    go(page,"overview");go(page,"reports")
    assert page.locator("#detailBranch").input_value()==B
    assert csv_button.is_disabled()
    assert not f.errors and not f.writes,(f.errors,f.writes)
    context.close()
    print("PASS: detail reports",role,width,"px",mode,"draft kept across weekly renders→503 blocked→retry→A/B/A blocked→draft discarded on clear scope")

def main(evidence):
    f=Fixture()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("WM_CHROME") or None,args=["--no-sandbox"])
        for role,width,mode in (("hr",1366,"leave"),("hr",390,"compare"),("owner",1366,"punch")):
            check_detail_refresh(browser,role,width,mode)
        mgr, manager=sign_in(browser,f,"manager",1366)
        assert manager.locator('[data-tab="backup"]').is_hidden()
        check_new_shift_date(manager,f)
        phone, mobile_manager=sign_in(browser,f,"manager",390)
        check_new_shift_date(mobile_manager,f)
        phone.close()
        week(manager)
        manager.locator('[data-action="newShift"]').click()
        form=manager.locator('[data-form="shift"]')
        form.locator('[name="member_id"]').select_option(MEMBERS["employee"]["id"])
        # The following day leaves the Monday night shift intact.
        shift_day=MONDAY+timedelta(days=1)
        form.locator('[name="starts_at"]').fill(shift_day.isoformat()+"T12:00")
        form.locator('[name="ends_at"]').fill(shift_day.isoformat()+"T17:00")
        form.locator('[name="status"]').select_option("draft")
        form.locator('[type="submit"]').click();assert_closed(manager)
        manager.locator('[data-action="publishShift"][data-id="'+uid(43)+'"]').wait_for()
        capture(manager,evidence,"manager-draft")
        emp, employee=sign_in(browser,f,"employee",390)
        assert employee.locator('[data-tab="backup"]').is_hidden()
        week(employee)
        assert employee.locator('[data-action="publishShift"]').count()==0
        assert employee.locator('#wfScheduleDetails tbody tr').count()==1
        manager.locator('[data-action="publishShift"][data-id="'+uid(43)+'"]').click()
        manager.locator('[data-action="cancelShift"][data-id="'+uid(43)+'"]').wait_for()
        employee.reload();employee.wait_for_function("document.querySelector('#connectionLabel')?.textContent.includes('資料已同步')")
        week(employee)
        assert employee.locator('#wfScheduleDetails tbody tr').count()==2
        assert MEMBERS["peer"]["display_name"] not in employee.locator('#wfScheduleDetails').inner_text()
        capture(employee,evidence,"employee-calendar-mobile")
        schedules=list(csv.reader(io.StringIO(download(employee,'[data-extra="exportSchedule"]').decode("utf-8-sig"))))
        assert len(schedules)==3 and all(r[0]==MEMBERS["employee"]["employee_code"] for r in schedules[1:])

        go(employee,"punch")
        employee.locator('[data-kind="IN"][data-action="clock"]').click()
        employee.locator('[data-action="checkPunch"]').wait_for()
        employee.locator('[data-action="checkPunch"]').click()
        employee.get_by_text("上班未結束",exact=True).wait_for()
        assert len(f.punches)==1 and f.writes.count(("employee","clock"))==1
        capture(employee,evidence,"employee-punch-recovered")
        go(employee,"requests")
        for action,kind in [("newOvertimeRequest","overtime"),("newCorrectionRequest","correction")]:
            employee.locator(f'[data-action="{action}"]').click()
            employee.locator(f'form[data-request-kind="{kind}"]').wait_for()
            employee.locator('#overlay [data-action="closeModal"]').first.click()
        employee.locator('[data-action="newLeaveRequest"]').click()
        form=employee.locator('form[data-request-kind="leave"]')
        form.locator('[name="starts_at"]').fill((TODAY+timedelta(days=1)).isoformat()+"T09:00")
        form.locator('[name="ends_at"]').fill((TODAY+timedelta(days=1)).isoformat()+"T11:00")
        form.locator('[name="leave_kind"]').select_option("annual")
        form.locator('[name="reason"]').fill("隔離驗收請假，不含個人資料")
        capture(employee,evidence,"employee-leave-form")
        form.locator('[type="submit"]').click();assert_closed(employee)
        assert len(f.requests)==1 and f.requests[0]["status"]=="pending"

        manager.reload();manager.wait_for_function("document.querySelector('#connectionLabel')?.textContent.includes('資料已同步')")
        go(manager,"approvals")
        manager.locator('[data-action="approve"][data-id="'+uid(70)+'"]').wait_for()
        capture(manager,evidence,"manager-approval")
        manager.locator('[data-action="approve"][data-id="'+uid(70)+'"]').click()
        manager.locator('[data-action="approve"][data-id="'+uid(70)+'"]').wait_for(state="detached")
        assert f.requests[0]["status"]=="approved" and len(f.notes)==1
        employee.reload();employee.wait_for_function("document.querySelector('#connectionLabel')?.textContent.includes('資料已同步')")
        go(employee,"inbox")
        employee.get_by_text("請假已核准",exact=True).wait_for()
        employee.locator('[data-action="readNotice"]').click()
        employee.get_by_text("已讀",exact=True).wait_for()
        assert f.notes[0]["read_at"]
        capture(employee,evidence,"employee-inbox-read")

        go(employee,"reports")
        employee.locator('#detailMode').select_option("events")
        employee.locator('[data-extra="runAttendanceDetail"]').click()
        employee.get_by_text(re.compile("原始打卡 1 筆")).wait_for()
        raw_csv=list(csv.reader(io.StringIO(download(employee,'[data-extra="exportAttendanceDetail"]').decode("utf-8-sig"))))
        assert len(raw_csv)==2 and MEMBERS["employee"]["employee_code"] in raw_csv[1] and "上班" in raw_csv[1]
        raw_excel=download(employee,'[data-extra="exportAttendanceXlsx"]')
        with zipfile.ZipFile(io.BytesIO(raw_excel)) as xlsx:
            sheet=xlsx.read("xl/worksheets/sheet1.xml").decode()
            assert MEMBERS["employee"]["employee_code"] in sheet and MEMBERS["peer"]["employee_code"] not in sheet
        capture(employee,evidence,"employee-raw-report")
        go(manager,"reports")
        manager.locator('[data-action="refreshReport"]').click()
        weekly=list(csv.reader(io.StringIO(download(manager,'[data-action="exportCsv"]').decode("utf-8-sig"))))
        assert {row[0] for row in weekly[1:]}=={MEMBERS["manager"]["employee_code"],MEMBERS["employee"]["employee_code"]}
        observed=next(row for row in weekly[1:] if row[0]==MEMBERS["employee"]["employee_code"])
        assert observed[3:] == ["1","","有"]
        capture(manager,evidence,"manager-weekly-report")
        for role in ("owner","hr"):
            c,page=sign_in(browser,f,role,1366)
            go(page,"backup")
            archive_bytes=download(page,'[data-wf-archive="download"]')
            archive=json.loads(archive_bytes)
            assert archive["tenant_id"]==T and len(archive["tables"])==33
            assert archive["table_counts"]["wm_shifts"]==3 and archive["table_counts"]["wm_punches"]==1
            page.locator('#wmArchiveVerifyFile').set_input_files({"name":"fixture.json","mimeType":"application/json","buffer":archive_bytes})
            page.locator('[data-wf-archive="verify"]').click()
            page.locator("#toast").get_by_text(re.compile("檔案結構檢查通過：33 類")).wait_for()
            capture(page,evidence,role+"-archive")
            c.close()
        assert not f.errors,f.errors
        assert f.writes==[("manager","draft"),("manager","publish"),("employee","clock"),
                          ("employee","leave"),("manager","approve"),("employee","read")],f.writes
        print("PASS: four role logins; manager draft/publish; employee visibility and CSV; lost receipt reconciliation (one punch); "
              "three forms; leave→approval→in-app notification→read; weekly/own raw CSV/XLSX; Owner/HR archive + local validation; all synthetic.")
        browser.close()

if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--evidence-dir",type=Path)
    options=cli.parse_args()
    if options.evidence_dir: options.evidence_dir.mkdir(parents=True,exist_ok=True)
    main(options.evidence_dir)
