"""Use a local static server on port 8080. Only synthetic records are edited."""
import os
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
 for width in (320,1280):
  page=browser.new_page(viewport=dict(width=width,height=900),reduced_motion='reduce')
  page.set_default_timeout(4200)
  page.add_init_script("sessionStorage.setItem('giftoori.session.v1',JSON.stringify({access_token:'qa',expires_at:Math.floor(Date.now()/1000)+900}));")
  data=dict(display_name='Alice',email='qa@example.invalid',verified_at='2026-12-30',delivery_phone='9876543210',delivery_pin='400072',delivery_address='Building 7, Main Street',delivery_city='Mumbai',delivery_state='Maharashtra',delivery_recipient='Alice')
  errors=[]
  page.on('pageerror',lambda err:errors.append(str(err)))
  def fixture(r):
   u=urlparse(r.request.url)
   if u.hostname=='127.0.0.1' and not u.path.startswith('/api/'):return r.continue_()
   key=u.path.split('/')[-1]
   if key=='gstore_customer_accounts' and r.request.method=='PATCH':data.update(r.request.post_data_json)
   result={'gstore_settings':[dict(id=1,sample_mode=False,customer_auth_ready=True)],'gstore_is_admin':False,'user':{'id':'qa'},'gstore_customer_accounts':[data]}.get(key,[])
   r.fulfill(json=result,headers={'access-control-allow-origin':'*'})
  page.route('**/*',fixture)
  page.goto('http://127.0.0.1:8080/#account')
  edit=page.get_by_text('Edit details',exact=True)
  expect(edit).to_be_visible()
  expect(page.locator('#cloud-profile')).to_be_hidden()
  expect(page.locator('#cloud-email-prefs')).to_be_hidden()
  edit.click()
  address=page.locator('#cloud-profile [name=address]')
  address.fill('Cancel this')
  page.locator('#cloud-profile .cancel-record').click()
  expect(address).to_be_hidden()
  edit.click()
  expect(address).to_have_value('Building 7, Main Street')
  address.fill('Building 9, Main Street')
  page.locator('#cloud-profile [type=submit]').click()
  expect(address).to_be_hidden()
  expect(page.locator('.account-sections p').filter(has_text='Building 9')).to_be_visible()
  page.locator('[data-cloud=account-refresh]').click()
  expect(page.locator('.account-hub .cloud-message')).to_be_hidden()
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  assert not errors,errors
  print('PASS account summary, cancel, save, refresh',width)
  page.close()
 browser.close()
