"""Run against a local static server on port 8080. Simulates seller dispatch without sending email."""
import os
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlparse
with sync_playwright() as p:
 b=p.chromium.launch(headless=True, **({'executable_path':os.environ['CHROMIUM_PATH']} if os.getenv('CHROMIUM_PATH') else {}))
 for width in [360,1280]:
  page=b.new_page(viewport={'width':width,'height':870},reduced_motion='reduce')
  page.set_default_timeout(3600)
  page.add_init_script("sessionStorage.setItem('giftoori.session.v1',JSON.stringify({access_token:'qa',expires_at:Math.floor(Date.now()/1000)+900}));")
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  page.on('dialog',lambda d:d.accept())
  stamp='2026-12-28T04:40:00Z'
  data=dict(id='sale',order_no=24,items=[dict(name='Rose',sku='Q',qty=1,unit_price=475)],status='packed',payment_method='cod',payment='unpaid',subtotal=475,total=524,shipping_paid=49,shipping=49,created_at=stamp,updated_at=stamp,auto_checkout=True,customer_snapshot={'name':'QA'},website_request_id='abc')
  def request(r):
   u=urlparse(r.request.url)
   if u.hostname=='127.0.0.1' and not u.path.startswith('/api/'):return r.continue_()
   key=u.path.split('/')[-1]
   out={'gstore_settings':[dict(id=1,sample_mode=False,customer_auth_ready=True)],'gstore_is_admin':True,'user':{'id':'qa'},'gstore_sales':[data]}.get(key,[])
   if key=='gstore_shipment_update':
    args=r.request.post_data_json
    data.update(status='shipped',courier=args['p_courier'],shipping_reference=args['p_reference'],delivery_stage='in_transit' if args['p_step']=='shipped' else args['p_step'])
   return r.fulfill(json=out,headers={'access-control-allow-origin':'*'})
  page.route('**/*',request)
  try:
   page.goto('http://127.0.0.1:8080/#admin?section=orders')
   page.locator('[data-seller-action=open-order]:visible').first.click()
   f=page.locator('form[data-seller-form=shipment]')
   f.locator('[name=courier]').fill('Local courier')
   f.locator('[name=tracking]').fill('TRACK-001')
   f.locator('button').click()
   expect(f.locator('select')).to_be_visible()
   assert data['delivery_stage']=='in_transit'
   assert not page.locator('[data-transition=delivered]').count()
   f.locator('select').select_option('out_for_delivery')
   f.locator('button').click()
   expect(page.locator('.seller-shipment h3')).to_contain_text('Out for delivery')
   assert data['delivery_stage']=='out_for_delivery'
   page.reload()
   page.locator('[data-seller-action=open-order]:visible').first.click()
   expect(page.locator('.seller-shipment h3')).to_contain_text('Out for delivery')
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   assert not errors,errors
   print('PASS seller dispatch and publish',width)
  except Exception:
   print(errors,page.url,page.locator('body').inner_text()[:1200]);raise
  finally:page.close()
 b.close()
