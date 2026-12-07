"""Customer/browser scenarios on the actual screens; only synthetic fixtures, no external requests.
Requires Python Playwright and Chromium. Run: python QueueMonster/tests/browser/customer-role-smoke.py
Use --site /path/to/built/pages and --chrome /path/to/chromium for release-candidate checks.
Mobile/desktop use separate sessions. Demo orders and reservations stay in page memory.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlsplit,unquote
import argparse,json,mimetypes,os,sys
parser=argparse.ArgumentParser(description="Queue Monster customer UI smoke; localhost fixtures only, no backend/LINE traffic.")
parser.add_argument("--site",type=Path,default=Path(__file__).resolve().parents[2]/"saas",help="Source saas/ or the built Pages directory.")
parser.add_argument("--chrome",default=os.environ.get("CHROME_BIN"),help="Chromium path; defaults to Playwright's installed Chromium.")
args=parser.parse_args()
base=args.site.resolve()
assert (base/'my-records.html').is_file(),'Site must contain my-records.html'
sdk="""
export function createClient(){return {auth:{getSession:async()=>({data:{session:{user:{id:'qa'}}}}),getUser:async()=>({data:{user:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},rpc:async(n,p={})=>{
 window.qaRPC=(window.qaRPC||[]).concat([{n,p}]);
 const shop={slug:'qa-shop',name:'模擬早餐',address:'台北市中山區',category:'早餐店',modules:{pickup:true,queue:true,calling:true,reservation:true},popularity_rank:1};
 const orders=['NEW','ACCEPTED','PREPARING','READY','PICKED_UP','CANCELLED','REJECTED'].map((s,i)=>({id:'00000000-0000-4000-8000-00000000000'+i,shop_name:'模擬早餐',slug:'qa-shop',number:'QA-'+s,status:s,total:40}));
 const guest=location.search.includes('guest=1');
 const bothRooms=[{id:'00000000-0000-4000-8000-000000000001',name:'上午',unit:'第一診',current:'A12',next:['A13'],waiting:1},{id:'00000000-0000-4000-8000-000000000002',name:'下午',unit:'第二診',current:'',next:[],waiting:0}];
 if(n==='so_unit_public_board'&&p.p_slug==='closed-shop')return {data:null,error:{message:'找不到商家'}};
 const d={so_unit_public_board:{shop:'模擬診所',multi:true,sessions:bothRooms},so_pickup_public_board:{store:{name:'模擬早餐'},ready:[{number:'P013',pickup_time:'08:00',name:'NEVER-DISPLAY-QA',phone:'NEVER-DISPLAY-PHONE'}],preparing:[{number:'P014',pickup_time:'08:15'}],pending_count:1},so_public_directory:[shop],so_public_popular_stores:[shop],so_public_store_search:{items:p.p_query==='不存在'?[]:[shop],total:p.p_query==='不存在'?0:1},so_site_header_identity:guest?{}:{display_name:'測試客人'},so_my_platform_records_page:p.p_kind==='order'?orders:[]};
 return {data:d[n]||null,error:null};}}}
"""
passed=[]; failed=[]; snapshots={}
def case(k,f):
 try:f();passed.append(k);print('PASS',k,flush=True)
 except Exception as e:failed.append((k,str(e)[:2500]));print('FAIL',k,str(e)[-1100:],flush=True)
def check(ok,msg):assert ok,msg
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=args.chrome,chromium_sandbox=False)
 for width in [390,1366]:
  ctx=b.new_context(viewport={'width':width,'height':850},service_workers='block'); page=ctx.new_page(); page.set_default_timeout(5500)
  def route(r):
   url=urlsplit(r.request.url)
   if url.hostname=='qm.localhost':
    f=(base/unquote(url.path.strip('/') or 'index.html')).resolve()
    if f.is_file() and base in f.parents:return r.fulfill(path=str(f),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
    return r.fulfill(status=404,body='fixture 404')
   if url.hostname=='cdn.jsdelivr.net' and '@supabase/supabase-js' in url.path: return r.fulfill(content_type='text/javascript',headers={'Access-Control-Allow-Origin':'*'},body=sdk)
   if '/functions/v1/line-bridge' in url.path:return r.fulfill(content_type='application/json',headers={'Access-Control-Allow-Origin':'*'},body='{}')
   return r.abort()
  ctx.route('**/*',route); page.on('dialog',lambda d:d.accept())
  loc=lambda q:page.locator(q).first
  def go(path):page.goto('http://qm.localhost/'+path)
  def txt(q):return loc(q).inner_text()
  def click(q): loc(q).click()
  def act(v):click('[data-act="'+v+'"]')
  def demo(s):go('demo.html?role=customer&scene='+s)
  def apphas(x):check(x in txt('#root'),(x,txt('#root')[-300:]))
  def history(scope):
   go('my-records.html?scope='+scope); loc('#history-order').wait_for()
   cards=page.locator('#history-order article'); data=[(it.locator('.shop-desc strong').inner_text(),it.locator('.badge').inner_text()) for it in cards.all()]
   snapshots[str(width)+'/'+scope]=data
   got={v.replace('訂單 QA-',''):l for v,l in data}
   expected=({'NEW','ACCEPTED','PREPARING','READY'} if scope=='active' else {'PICKED_UP','CANCELLED','REJECTED'} if scope=='history' else {'NEW','ACCEPTED','PREPARING','READY','PICKED_UP','CANCELLED','REJECTED'})
   check(set(got)==expected,(got,expected))
   if scope!='history':
    check(got['PREPARING']=='製作中',got);loc('#keyword').fill('製作中');page.wait_for_function("document.querySelectorAll('#history-order article').length===1");check('QA-PREPARING' in txt('#history-order'),'Chinese filter')
  def guest():
   go('my-records.html?guest=1');loc('#results [data-site-line-login]').wait_for();check(not page.locator('#results article').count(),'guest saw records')
  def discovery():
   go('customer.html');page.get_by_text('模擬早餐',exact=True).wait_for();check('熱門店家排行' in txt('#results-heading'),'ranking'); click('[data-customer-service="點餐"]');page.wait_for_function("window.qaRPC?.some(x=>x.n==='so_public_store_search' && x.p.p_service==='點餐')");loc('#keyword').fill('不存在');page.get_by_text('找不到符合條件的店家',exact=True).wait_for();check(page.locator('[data-customer-service="點餐"]').get_attribute('aria-pressed')=='true','service not set')
  def redirects():
   go('customer.html?mode=mine');page.wait_for_url('**/my-records.html');go('customer.html?mode=game');page.wait_for_url('**/directory.html?mode=search')
  def queue():
   demo('repair');loc('#queue-party').fill('21');act('take-number');apphas('1～20');loc('#queue-party').fill('2');act('take-number');apphas('R015');apphas('2 組');click('[data-tab="mine"]');check(page.locator('[data-act="demo-open-detail"]').count()==1,'not own only');act('demo-open-detail');apphas('R015');click('[data-tab="queue"]');check(not page.locator('[data-act="take-number"]').count(),'duplicate take')
  def salon():
   demo('salon');act('review-reserve');apphas('有效');loc('#contact-name').fill('假資料');loc('#contact-phone').fill('0912345678');click('[data-act="unit"][data-value="Mina"]');click('[data-act="slot"][data-value="11:00"]');act('review-reserve');act('reserve-submit');apphas('S003');apphas('11:00')
   if width<=540:
    check(loc('#notifications').get_attribute('aria-expanded')=='false','automatic notice covered mobile form');check(loc('.mobile-bell-count').inner_text()=='1','notice missing');act('view-notice');check('預約成功' in txt('#notifications'),'notice unavailable');act('toggle-notify');check(loc('#notifications').get_attribute('aria-expanded')=='false','notice did not close')
   act('demo-edit-booking');loc('#demo-edit-name').fill('測試更名');act('demo-save-booking');apphas('測試更名');act('demo-cancel-booking');apphas('預約已取消')
  def clinic():
   demo('clinic');click('[data-tab="queue"]');apphas('先到現場報到');check(not page.locator('[data-act="take-number"]').count(),'clinic walkin');act('go-reserve');click('[data-act="unit"][data-value="2診"]');click('[data-act="slot"][data-value="15:00"]');loc('#contact-name').fill('模擬客');loc('#contact-phone').fill('0912345678');loc('#party-size').fill('6');act('review-reserve');act('reserve-submit');apphas('名額不足');loc('#party-size').fill('2');act('review-reserve');act('reserve-submit');apphas('P004');apphas('2診');apphas('15:00')
  def breakfast():
   demo('breakfast');check(loc('[data-act="review-order"]').is_disabled(),'empty cart');click('[data-act="method"][data-value="immediate"]');click('[aria-label="增加 招牌蛋餅"]');act('review-order');apphas('有效的臺灣');loc('#customer-phone-type').select_option('landline');loc('#customer-phone-local').fill('23456789');act('review-order');apphas('0223456789');apphas('NT$ 40');act('order-submit');apphas('B003');act('cancel-order');apphas('已取消');click('[data-tab="mine"]');check(page.locator('[data-act="demo-open-detail"]').count()==1,'own order missing')
  def boards():
   go('board.html?merchant=qa-shop');loc('#unit-board a').wait_for();check(page.locator('#unit-board a').count()==2,'room count');click('#unit-board a:nth-child(2)');page.wait_for_function("document.querySelector('#current').textContent==='尚未叫號'");check('A12' not in txt('#single-board'),'another room leaked');check('目前無人等候' in txt('#upcoming'),'empty queue');click('#board-all-link');loc('#unit-board a').wait_for();click('#unit-board a:nth-child(1)');page.wait_for_function("document.querySelector('#current').textContent==='A12'");check('A13' in txt('#upcoming'),'current room upcoming');go('board.html?merchant=closed-shop');page.wait_for_function("document.querySelector('#current').textContent==='暫停服務'");check('目前未開放' in txt('#health'),'closed board')
  def pickup_board():
   go('pickup-board.html?merchant=qa-shop');page.wait_for_function("document.querySelector('#ready').textContent.includes('P013')");check('P014' in txt('#preparing') and 'P014' not in txt('#ready'),'wrong pickup state');check('1 筆待接單' in txt('#pending'),'pending count');check('NEVER-DISPLAY-' not in txt('body'),'customer contact shown')
  def extras():
   go('privacy.html');check('隱私' in txt('h1'),'privacy title');go('terms.html');check('條款' in txt('h1'),'terms title');go('offline.html');check('目前無法連線' in txt('h1') and '離線時不會產生新預約' in txt('body'),'offline notice');page.get_by_role('button',name='重新連線').click();loc('h1').wait_for()
  for n,f in [('boards',boards),('pickup-board',pickup_board),('public-pages',extras),('discover',discovery),('redirect',redirects),('guest',guest),('active',lambda:history('active')),('history',lambda:history('history')),('all',lambda:history('all')),('repair',queue),('salon',salon),('clinic',clinic),('breakfast',breakfast)]:case(str(width)+'/'+n,f)
  ctx.close()
 b.close()
print(json.dumps({'passed':passed,'failed':failed,'snapshots':snapshots},ensure_ascii=False))
sys.exit(bool(failed))
