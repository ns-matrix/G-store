"""Run against a local static server on port 8080. All buyer and seller data is simulated."""
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlparse
import os
import json
with sync_playwright() as p:
 b=p.chromium.launch(headless=True, **({'executable_path':os.environ['CHROMIUM_PATH']} if os.getenv('CHROMIUM_PATH') else {}))
 for width in [360,320,1280]:
  page=b.new_page(viewport={'width':width,'height':870},reduced_motion='reduce')
  page.set_default_timeout(3200)
  page.add_init_script("""sessionStorage.setItem('giftoori.session.v1',JSON.stringify({access_token:'qa',expires_at:Math.floor(Date.now()/1000)+900}));""")
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  stamp='2026-12-28T04:40:00Z'
  base=dict(id='12345678-0123-4567-abcd-123456789012',items=[dict(name='Rose hamper',qty=1,unit_price=475)],status='reviewing',payment_method='cod',subtotal=475,created_at=stamp,updated_at=stamp)
  feed=dict(requests=[base],orders=[])
  def request(r):
   u=urlparse(r.request.url)
   if u.hostname=='127.0.0.1':return r.continue_()
   key=u.path.split('/')[-1]
   out={'gstore_settings':[dict(id=1,sample_mode=False,customer_auth_ready=True)],'gstore_is_admin':False,'user':{'id':'qa'},'gstore_customer_accounts':[dict(verified_at=stamp)],'gstore_my_tracking':feed}.get(key,[])
   return r.fulfill(json=out,headers={'access-control-allow-origin':'*'})
  page.route('**/*',request)
  try:
   page.goto('http://127.0.0.1:8080/#track')
   page.locator('.journey-row').first.click()
   expect(page.locator('.journey-hero')).to_contain_text('Checking delivery')
   url=page.url
   order={**base,'id':'sale-id','request_id':base['id'],'order_no':24,'shipping':49,'total':524,'status':'awaiting_payment','payment':'unpaid','auto_checkout':True,'seller_upi_id':'qa@fixture'}
   feed={'orders':[order],'requests':[]}
   if width != 360:
    page.locator('[data-cloud=track]').click()
   expect(page.locator('.pay-window[open]')).to_be_visible(timeout=19500)
   page.locator('dialog > button').click()
   order.update(upi_submission=dict(status='pending',reference='ABC123'))
   page.locator('[data-cloud=track]').click()
   expect(page.locator('.journey-hero')).to_contain_text('Payment under review')
   assert page.locator('[data-upi-qr]').count()==0
   order.update(status='shipped',delivery_stage='out_for_delivery',shipping_paid=49,delivery_code='018099',upi_submission=dict(status='verified'),courier='Local delivery',shipping_reference='TRACK-007',eta_from='2027-03-01',eta_to='2027-03-03',history=[dict(type=t,at=stamp) for t in ('submitted','verify_shipping','packing','packed','shipped','out_for_delivery')])
   page.locator('[data-cloud=track]').click()
   expect(page.locator('.journey-hero')).to_contain_text('Out for delivery')
   expect(page.locator('.delivery-code')).to_contain_text('018099')
   assert page.url==url
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   order.update(status='delivered',payment='paid',delivery_code=None)
   page.locator('[data-cloud=track]').click()
   expect(page.locator('.journey-hero')).to_contain_text('Delivered')
   assert page.locator('.delivery-code').count()==0
   page.locator('.journey-back').click()
   page.locator('.journey-filter a').nth(1).click()
   expect(page.locator('.journey-list')).to_contain_text('No active orders')
   assert not errors,errors
   print('PASS',width,url)
  except Exception:
   print(errors,page.url,page.locator('body').inner_text()[:540]);raise
  finally:page.close()
 b.close()
