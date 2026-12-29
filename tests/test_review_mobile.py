"""Serve locally on port 8080. No external requests or real account."""
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlparse
import os
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True, **({'executable_path':os.environ['CHROMIUM_PATH']} if os.getenv('CHROMIUM_PATH') else {}))
 for width in (320,390,1280):
  page=browser.new_page(viewport={'width':width,'height':800},reduced_motion='reduce')
  page.set_default_timeout(4000)
  page.add_init_script("sessionStorage.setItem('giftoori.session.v1',JSON.stringify({access_token:'fixture',expires_at:Math.floor(Date.now()/1000)+900}));Object.defineProperty(navigator,'clipboard',{value:{readText:async()=> 'UPI Ref: 001234567890'}});")
  errors=[]; sent=[]
  page.on('pageerror',lambda e:errors.append(e.stack))
  def mock(r):
   u=urlparse(r.request.url)
   if u.hostname=='127.0.0.1':return r.continue_()
   k=u.path.split('/')[-1]
   data={'gstore_settings':[dict(id=1,sample_mode=False,customer_auth_ready=True,requests_open=True)],'gstore_products':[dict(sku='TEST',name='QA gift',price=1,stock=5,category='cards',contents=[],occasions=[],images=['a.jpg'],spin_paths=[],status='published',verified=True)],'gstore_is_admin':False,'user':{'id':'qa'},'gstore_customer_accounts':[dict(verified_at='2026-12-01')],'gstore_product_reviews':dict(count=0,reviews=[]),'gstore_review_eligibility':dict(sale='qa'),'gstore_my_tracking':dict(requests=[],orders=[dict(id='qa',order_no=12,items=[dict(name='Gift',sku='TEST',qty=1,unit_price=1)],total=26,shipping=25,status='awaiting_payment',payment='unpaid',payment_method='upi_manual',seller_upi_id='qa@fixture',auto_checkout=True)])}.get(k,[])
   if k=='gstore_submit_review':sent.append(r.request.post_data_json)
   return r.fulfill(json=data,headers={'access-control-allow-origin':'*'})
  page.route('**/*',mock)
  try:
   page.goto('http://127.0.0.1:8080/#product?sku=TEST')
   page.keyboard.press('Escape')
   page.get_by_text('Write a review',exact=True).click()
   f=page.locator('.purchase-review')
   f.locator('input[value="4"]').check()
   f.locator('textarea').fill('Nicely packed')
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   f.locator('button').click()
   expect(page.locator('.review-note')).to_contain_text('pending approval')
   assert sent==[dict(p_sale='qa',p_sku='TEST',p_rating=4,p_body='Nicely packed')]
   page.goto('http://127.0.0.1:8080/#track?order=qa')
   page.locator('[data-cloud=paste-utr]').click()
   expect(page.locator('[name=reference]')).to_have_value('001234567890')
   assert not errors,errors
   print('PASS verified review and UTR',width)
  except Exception:
   print(errors,page.locator('body').inner_text()[:550]);raise
  finally:page.close()
 browser.close()
