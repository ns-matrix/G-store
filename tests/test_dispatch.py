"""Simulated parcel access, order queues, label downloads and publishing. No live traffic."""
import os
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect

code='1234ABCD000000001234ABCD'
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path=os.getenv('CHROMIUM_PATH'))
 for width in (320,360,1280):
  for admin in (False,True):
   page=b.new_page(viewport={'width':width,'height':850},reduced_motion='reduce')
   page.set_default_timeout(4500)
   errors=[]; prints=[]
   page.on('pageerror',lambda e: errors.append(str(e)))
   if admin:
    page.add_init_script("if(window===top)sessionStorage.setItem('giftoori.session.v1',JSON.stringify({access_token:'qa',expires_at:Math.floor(Date.now()/1000)+900}));")
   stamp='2026-12-29T05:00:00Z'
   order=dict(id='sale',order_no=22,items=[dict(name='Gift',qty=1,unit_price=250)],status='packed',payment_method='cod',payment='unpaid',subtotal=250,total=299,shipping_paid=49,shipping=49,created_at=stamp,updated_at=stamp,auto_checkout=True,customer_snapshot={'name':'QA','email':'qa@example.invalid'},website_request_id='abc',parcel_code=code)
   def route(r):
    u=urlparse(r.request.url)
    if u.hostname=='127.0.0.1' and not u.path.startswith('/api/'):return r.continue_()
    key=u.path.split('/')[-1]
    out={'gstore_settings':[dict(id=1,sample_mode=False,customer_auth_ready=True)],'gstore_is_admin':admin,'user':{'id':'qa'},'gstore_sales':[order]}.get(key,[])
    if key=='gstore_campaign':
     action=r.request.post_data_json['p_action']
     out={'status':dict(all=1,imported=1,subscribers=0,runs=[]),'import':dict(added=1),'queue':dict(queued=1)}[action]
    if key=='order-mail':out=dict(sent=1)
    if key=='dispatch':
     prints.append(r.request.post_data_json)
     return r.fulfill(body=b'%PDF-1.4',content_type='application/pdf')
    if key=='gstore_parcel_message':
     order['parcel_message']=r.request.post_data_json['p_note']
    if key=='gstore_track_parcel':
     assert r.request.post_data_json=={'p_code':code}
     out=dict(status='shipped',stage='out_for_delivery',message='Arriving soon',events=[dict(type='packed',at=stamp)],address='NEVER_SHOW',delivery_code='987654')
    return r.fulfill(json=out,headers={'access-control-allow-origin':'*'})
   page.route('**/*',route)
   try:
    if not admin:
     page.goto('http://127.0.0.1:8080/tracking.html')
     page.locator('#cloud-parcel input[name=tracking]').fill(code.lower())
     page.locator('#cloud-parcel button').click()
     expect(page.locator('#parcel-result')).to_contain_text('Arriving soon')
     page.reload()
     expect(page.locator('#parcel-result')).to_contain_text('Out for delivery')
     expect(page.locator('.parcel-id span')).to_have_text('1234-ABCD-0000-0000-1234-ABCD')
     assert page.locator('.parcel-id span').evaluate('el=>el.scrollWidth<=el.clientWidth')
     page.locator('.parcel-id summary').click()
     expect(page.locator('#cloud-parcel input[name=tracking]')).to_have_value('')
     assert 'NEVER_SHOW' not in page.inner_text('body') and '987654' not in page.inner_text('body')
     assert not page.locator('#cloud-signin').count()
    else:
     page.on('dialog',lambda d:d.accept())
     page.goto('http://127.0.0.1:8080/#admin?section=campaigns')
     page.locator('#news-room summary').click()
     page.locator('#news-import textarea').fill('Test <qa@example.invalid>, qa@example.invalid')
     expect(page.locator('#news-found')).to_contain_text('1 unique')
     page.locator('#news-import input[type=checkbox]').check()
     page.locator('#news-import button').click()
     expect(page.locator('#news-import [role=status]')).to_contain_text('1 added')
     page.locator('#news-compose button').click()
     expect(page.locator('#news-compose [role=status]')).to_contain_text('1 emails queued')
     assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
     page.goto('http://127.0.0.1:8080/#admin?section=orders')
     if width<961:page.locator('[data-stage]').select_option('packed')
     else:page.locator('[data-seller-action=queue][data-id=packed]').click()
     page.locator('[data-payment-filter]').select_option('prepaid')
     expect(page.locator('#seller-order-results')).to_contain_text('No orders found')
     page.locator('[data-payment-filter]').select_option('cod')
     page.locator('details.print-batch summary').click()
     page.locator('.print-batch [name=format]').select_option('a4')
     with page.expect_download():
      page.locator('.print-batch [data-seller-action=dispatch-pdf]').click()
     assert prints[0]['scope']=='issued' and prints[0]['kind']=='a4'
     page.locator('#seller-order-results [data-seller-action=open-order]').first.click()
     page.locator('.mail-buyer summary').click()
     page.locator('.mail-buyer button').click()
     expect(page.locator('.mail-buyer [role=status]')).to_contain_text('Accepted')
     page.locator('.parcel-tools summary').click()
     page.locator('.parcel-tools [data-id="1"]').click()
     f=page.locator('[data-seller-form=parcel-note]')
     assert f.locator('textarea').input_value().endswith('tomorrow.')
     f.locator('button').click()
     expect(page.locator('.parcel-tools')).to_contain_text('Current update')
    assert not errors,errors
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    print('PASS',width,'seller' if admin else 'guest')
   finally:
    page.close()
 b.close()
