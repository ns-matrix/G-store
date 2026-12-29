"""Local UI tests. No customer data, external messages or database writes."""
import os
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlparse
base='http://127.0.0.1:8080/'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
 for w in [320,1280]:
  page=browser.new_page(viewport={'width':w,'height':860},reduced_motion='reduce')
  page.set_default_timeout(4800)
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  profile=dict(id=1,sample_mode=False,customer_auth_ready=True,public_support='+91 9702185943',public_email='qa@example.com',public_name='G-store',public_hours='24/7',public_address='Mumbai 400072',public_domain='g-store.co.in',return_days=7,return_terms='Contact us to arrange a return.',delivery_terms='Check your PIN for delivery before payment.')
  def handle(r):
   u=urlparse(r.request.url)
   if u.hostname=='127.0.0.1' and not u.path.startswith('/api/'):return r.continue_()
   key=u.path.split('/')[-1]
   if key=='gstore_settings' and r.request.method=='PATCH':profile.update(r.request.post_data_json)
   data={'gstore_settings':[profile],'gstore_is_admin':True,'user':{'id':'qa'},'gstore_delivery_check':dict(eligible=True,min_days=3,max_days=7)}.get(key,[])
   return r.fulfill(json=data,headers={'access-control-allow-origin':'*'})
  page.route('**/*',handle)
  for path in ['about','legal','licenses','copyright','support','payments','gallery','delivery']:
   page.goto(base+path+'.html')
   expect(page.locator('h1')).to_have_count(1)
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,path)
   if path=='support':
    page.locator('summary').first.click()
    expect(page.locator('details p').first).to_be_visible()
    page.screenshot(path='/tmp/help'+str(w)+'.png')
  page.fill('#postcode','400072')
  page.locator('form button').click()
  expect(page.locator('output')).to_contain_text('3–7')
  page.add_init_script("sessionStorage.setItem('giftoori.session.v1',JSON.stringify({access_token:'qa',expires_at:Math.floor(Date.now()/1000)+900}));")
  page.goto(base+'#admin?section=settings')
  page.reload()
  expect(page.locator('#cloud-settings')).to_be_hidden()
  page.get_by_text('Edit store details',exact=True).click()
  page.locator('[name=return_days]').fill('8')
  page.locator('#cloud-settings [data-cloud=cancel-edit]').click()
  expect(page.locator('#cloud-settings')).to_be_hidden()
  page.get_by_text('Edit store details',exact=True).click()
  expect(page.locator('[name=return_days]')).to_have_value('7')
  page.locator('[name=return_days]').fill('9')
  page.locator('#cloud-settings button.primary').click()
  page.wait_for_timeout(650)
  assert profile['return_days']==9,(profile,errors,page.locator('body').inner_text()[-1100:])
  for i in range(2):
   page.goto(base+'about.html')
   page.goto(base+'#admin?section=insights')
   expect(page.locator('[data-answer]')).to_have_count(24)
   if not i:page.locator('[data-answer="0-0"]').select_option('Yes')
   expect(page.locator('[data-answer="0-0"]')).to_have_value('Yes')
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),('insights',w)
  assert not errors,errors
  page.close()
  print('PASS information pages, PIN, admin profile and visibility tracker',w)
 browser.close()
