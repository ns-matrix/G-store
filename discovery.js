// Shared by the Vercel renderer and storefront. Never use private seller data here.
(function(root){
 const pages={
  '/': ['Personalised Gifts & Custom Hampers in Mumbai | G-store','Explore personalised gifts and plan a custom hamper with G-store. Preview your choices and check your delivery PIN in Mumbai Suburban district.','Make every gift a little more you.','Build a gift around the things they love. Check your Mumbai Suburban delivery PIN before requesting an order.'],
  '/shop':['Shop Personalised Gifts & Hampers in Mumbai | G-store','Explore the G-store collection by occasion, budget and gift type. Check delivery to your Mumbai Suburban PIN before sending an order request.','Shop gifts','Browse by occasion or budget, then check your delivery PIN.'],
  '/builder':['Build Your Own Personalised Gift Hamper | G-store','Pick a box, select individual gifts and preview your hamper in the interactive gift studio. Check your choices before sending an order request.','Build your own gift hamper','Start with a box, add gifts and explore your selection in the gift studio.'],
  '/story':['Our Story | Personalised Gifting in Mumbai | G-store','Meet G-store, a gifting studio serving Mumbai Suburban district. Learn how to plan a thoughtful present and preview your own hamper.','Our story','G-store helps you put together a personal gift, from choosing the contents to checking delivery.'],
  '/policies':['Delivery, Order Requests & Privacy | G-store Mumbai','Learn how to check delivery by PIN, request an order, follow your gift and manage your device storage and email preferences with G-store.','Delivery, support & privacy','Check your PIN for Mumbai Suburban delivery. Track confirmed orders and bills through your account.'],
  '/bulk':['Corporate & Bulk Gifting | G-store','Bulk ordering is currently closed. Browse individual gifts and plan a hamper with G-store.','Corporate & bulk gifting','Bulk ordering is currently closed.'],
  '/gift-guide':['How to Build a Gift Hamper in Mumbai | G-store Guide','Plan a birthday, anniversary or thank-you hamper. Choose a budget, pair gifts, write a note and check delivery in Mumbai Suburban district.','How to build a gift hamper','Choose a starting point for the person you have in mind.']
 };
 const guide=`<article class="gift-guide">
 <p class="eyebrow">G-store studio · Mumbai</p>
 <h2>Start with a habit, then choose a gift</h2>
 <p>Think of a small moment you share. If they call you on their tea break, build a box around that pause. Choose one thing they will use, one treat they enjoy and a note to open first.</p>
 <h2>Three ways to fill a box</h2>
 <div class="gift-pairings"><section><h3>Birthday</h3><p>Choose a keepsake in their favourite colour. Pair it with a treat and a handwritten invitation to spend an afternoon together.</p></section>
 <section><h3>Anniversary</h3><p>Start with a photograph or a memory. Add something that recalls your first outing and write the date on the card.</p></section>
 <section><h3>Thank you</h3><p>Pick something useful for their desk or kitchen. Mention the specific thing they did and how it helped you.</p></section></div>
 <h2>Plan the cost and fit</h2>
 <p>Set aside part of your budget for the box and delivery. For a ₹1,000 budget, reserving ₹250 leaves ₹750 for gifts. This is a planning example. Check the seller’s final quote for actual charges.</p>
 <p>Check the <a href="/shop">current collection</a> for available items. In the <a href="/builder">hamper builder</a>, start with the largest item. Preview the arrangement and ask the seller to confirm fit and any special requests.</p>
 <h2>Sending a gift in Mumbai</h2>
 <p>Have the recipient’s six-digit PIN ready. Delivery is limited to eligible areas in Mumbai Suburban district. Check the PIN on the <a href="/">home page</a> before committing to a date. After you sign in and send your request, you can <a href="/track">track its status</a>.</p>
 <h2>Can I pay when the gift arrives?</h2><p>With cash on delivery, prepay the delivery fee and pay the balance at handover. See <a href="/payments.html">how payment works</a>.</p>
 <h2>Can I check delivery before ordering?</h2><p>Yes. <a href="/delivery.html">Check the recipient’s PIN</a> for a standard estimate. For returns or help with an order, visit <a href="/support.html">customer support</a>.</p>
 <a class="button" href="/builder">Build my hamper</a></article>`;
 // Exclude explicit test copy. Avoid blocking legitimate sample packs.
 const eligible=p=>!!p.cloud && !/^(test|dummy|placeholder|sample)( gift| product| listing)?$/i.test(p.name.trim()) &&
   !/\b(?:dummy product|test product|placeholder text|sample.{0,60}\btest)\b/i.test(p.description);
 const page=route=>{
  if(!Object.hasOwn(pages,route))return null;
  const [title,description,heading,text]=pages[route];return {title,description,heading,text};
 };
 // A single source of visible answers for direct requests and client-side navigation.
 function answers(route,packages){
  const costs=packages.map(p=>p.name+' ₹'+p.price).join(' · ');
  const sections={
   '/':['Gifting in Mumbai','How does G-store work?',[
    ['Where does G-store deliver?','G-store serves eligible PIN codes in Mumbai Suburban district, Maharashtra. Enter the recipient’s six-digit PIN on the home page to check eligibility before choosing a date.'],
    ['Can I put together my own hamper?','Yes. In the <a href="/builder">hamper builder</a>, choose a box or basket and add up to four gifts. Preview the arrangement before adding it to your bag. For help choosing a combination, read the <a href="/gift-guide">gift guide</a>.'],
    ['When will I know the final price?','Your bag shows an estimate. Review the total including packaging and delivery at checkout or after the seller quotes your delivery fee. You can follow the request in <a href="/track">My orders</a>.']
   ]],
   '/shop':['Shopping guide','Choosing a personalised gift',[
    ['What should I check before ordering?','Check the contents, price and stock on the product page. Use the recipient’s delivery PIN and include any colour, wrapping or gift note requests at checkout. The seller will confirm what is available.'],
    ['How do I compare a single gift with a hamper?','Start with the item price. In the <a href="/builder">hamper builder</a>, the estimate adds packaging to the prices of your selected gifts. Allow for delivery when planning your budget.'],
    ['What works for a birthday or anniversary?','Choose a keepsake tied to a shared memory, then add a short note about that moment. See <a href="/gift-guide">three gift combinations by occasion</a> for ideas.']
   ]],
   '/builder':['Inside the studio','Planning your custom hamper',[
    ['How much does packaging cost?',costs+'. The studio adds your selected items to this estimate. The delivery fee is shown at checkout or quoted by the seller.'],
    ['How many items can I add?','Choose one to four different gifts. Select an item again to remove it. Use the wrapped preview to see the presentation. The seller checks the physical fit.'],
    ['How can I include a message?','Add your hamper to your bag and sign in. Enter the message in the gift note field at checkout. Include the recipient’s name exactly as you want it written.']
   ]],
   '/story':['Our process','From an idea to an order',[
    ['Why build a box item by item?','G-store lets you start with one detail about the recipient, such as a favourite colour or something you do together. Pick the contents in the <a href="/builder">studio</a> and see the estimate change with each choice.'],
    ['Who checks my request?','The seller reviews the items, delivery details and packing instructions. Check <a href="/track">My orders</a> for the latest status and any bills issued for a confirmed order.']
   ]]
  };
  const section=sections[route];if(!section)return '';
  const [label,heading,entries]=section;
  return '<section class="gift-answers wrap" aria-labelledby="answer-title"><header><span class="eyebrow">'+label+'</span><h2 id="answer-title">'+heading+'</h2></header><div>'+entries.map(([q,a])=>'<details><summary><h3>'+q+'</h3></summary><p>'+a+'</p></details>').join('')+'</div></section>';
 }
 const policy=`<article class="panel policy maxwidth"><h2>Delivery in Mumbai</h2><p><a href="/delivery.html">Check your delivery PIN</a> · <a href="/legal.html">Returns and cancellations</a> · <a href="/support.html">Contact support</a></p><p>Enter your six-digit PIN to check eligibility in Mumbai Suburban district. Review the fee at checkout or wait for the seller’s quote in My orders.</p><h2>Payment and delivery</h2><p>Sign in or verify your email to order. For COD, prepay the delivery fee online and pay the remaining balance at handover. For prepaid orders, pay the full amount. Use Razorpay when offered. For direct UPI, scan the bank QR or use the app link in My orders and submit your reference. The seller verifies the credit before confirming your order. Share your delivery code only at handover and never share a login OTP or UPI PIN.</p><h2>Orders and changes</h2><p>Check <a href="/track">My orders</a> for progress and bills. See <a href="/legal.html#returns">how to request a return</a>. Use the contact on your bill and include the order number for help.</p><h2>Privacy and storage</h2><p>We use account and delivery details to process requests and manage orders. When you select Use current location, your browser sends rounded coordinates to Photon (Komoot) for nearby street and PIN suggestions. You can edit the address and clear the pin before submitting. The store uses browser storage for sign-in, your bag, wishlist and delivery preferences. With your permission, it also remembers up to four recently viewed gifts on this device.</p><button type="button" class="chip" data-privacy>Cookie settings</button><h2>Email preferences</h2><p>Manage optional promotions in <a href="/account?email=preferences">your account</a>. Essential account and order updates are separate.</p></article>`;
 const filters=['search','category','occasion','budget','ready','sort'];
 function schema(route,p,settings,base,images=[]){
  const url=base+route,context='https://schema.org';
  if(route==='/')return {'@context':context,'@type':'WebSite',name:'G-store',url,description:page('/').description,publisher:{'@type':'OnlineStore','@id':base+'/#store',name:settings?.public_name||'G-store',url,logo:base+'/assets/brand/g-store-mail-v2.png',areaServed:'Mumbai Suburban, Maharashtra, India'}};
  if(route==='/gift-guide')return {'@context':context,'@type':'Article',headline:page(route).heading,description:page(route).description,mainEntityOfPage:url,url,inLanguage:'en-IN',author:{'@type':'Organization',name:'G-store',url:base+'/story'}};
  if(['/shop','/builder','/story','/policies'].includes(route)){
   const meta=page(route);
   return {'@context':context,'@type':route==='/shop'?'CollectionPage':route==='/story'?'AboutPage':'WebPage',
    url,name:meta.heading,description:meta.description,inLanguage:'en-IN',
    isPartOf:{'@type':'WebSite',name:'G-store',url:base+'/'},
    publisher:{'@type':'OnlineStore','@id':base+'/#store',name:settings?.public_name||'G-store',url:base+'/',areaServed:'Mumbai Suburban district, Maharashtra, India'}};
  }
  if(!p||!eligible(p))return null;
  const item={'@context':context,'@type':'Product',name:p.name,description:p.description,image:images,sku:p.sku,brand:{'@type':'Brand',name:'G-store'},url};
  if(settings.requests_open&&Number(p.price)>0)item.offers={'@type':'Offer',price:p.price,priceCurrency:'INR',availability:Number(p.stock)>0?'https://schema.org/InStock':'https://schema.org/OutOfStock',url};
  return [item,{'@context':context,'@type':'BreadcrumbList',itemListElement:['Home','Shop gifts',p.name].map((name,i)=>({'@type':'ListItem',position:i+1,name,item:[base+'/',base+'/shop',url][i]}))}];
 }
 const api={pages,page,eligible,schema,guide,filters,answers,policy};
 if(typeof module!=='undefined')module.exports=api;else root.GiftSEO=api;
})(globalThis);
