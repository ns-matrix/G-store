// Shared by the Vercel renderer and storefront. Never use private seller data here.
(function(root){
 const pages={
  '/': ['Personalised Gifts & Custom Hampers in Mumbai | G-store','Explore personalised gifts and plan a custom hamper with G-store. Preview your choices and check your delivery PIN in Mumbai Suburban district.','Personalised gifts and hampers','Check your Mumbai Suburban delivery PIN before you order.'],
  '/shop':['Shop Personalised Gifts & Hampers in Mumbai | G-store','Explore the G-store collection by occasion, budget and gift type. Check delivery to your Mumbai Suburban PIN before sending an order request.','Shop gifts','Browse by occasion or budget, then check your delivery PIN.'],
  '/builder':['Build Your Own Personalised Gift Hamper | G-store','Pick a box, select individual gifts and preview your hamper in the interactive gift studio. Check your choices before sending an order request.','Build your own gift hamper','Start with a box, add gifts and explore your selection in the gift studio.'],
  '/story':['Our Story | Personalised Gifting in Mumbai | G-store','Meet G-store, a gifting studio serving Mumbai Suburban district. Learn how to plan a thoughtful present and preview your own hamper.','Our story','G-store helps you put together a personal gift, from choosing the contents to checking delivery.'],
  '/policies':['Delivery, Order Requests & Privacy | G-store Mumbai','Learn how to check delivery by PIN, request an order, follow your gift and manage your device storage and email preferences with G-store.','Delivery, support & privacy','Check your PIN for Mumbai Suburban delivery. Track confirmed orders and bills through your account.'],
  '/bulk':['Corporate & Bulk Gifting | G-store','Bulk ordering is currently closed. Browse individual gifts and plan a hamper with G-store.','Corporate & bulk gifting','Bulk ordering is currently closed.'],
  '/gift-guide':['How to Build a Gift Hamper in Mumbai | G-store','Plan a birthday, anniversary or thank-you hamper. Choose a budget, pair gifts, write a note and check delivery in Mumbai Suburban district.','How to build a gift hamper in Mumbai','Choose a starting point for the person you have in mind.']
 };
 const topics={
  '/birthday-hamper-ideas':{
   title:'3 Birthday Hamper Ideas for Mumbai Deliveries',description:'Plan a birthday hamper for a tea lover, a desk companion or a friend across town. Pick a personal note and check the delivery PIN.',
   body:`<p>Start with the part of their day you know best. Here are three combinations to plan around. These are styling ideas, so check the current collection before choosing items.</p>
   <h2>1. The afternoon tea break</h2><p>Choose a cup they can keep at work and a small packet of their favourite tea. Slip a card inside the empty cup with a time for your next call. For someone who avoids caffeine, swap the tea for a familiar snack and check the ingredients.</p>
   <h2>2. A desk reset</h2><p>Pair a pocket notebook with a pen that clips inside the cover. Write a birthday wish on a removable card so the first page is theirs. Measure the notebook before picking the box and allow room for protective wrapping.</p>
   <h2>3. A birthday from across town</h2><p>If you are unsure about colours or dietary preferences, consider a gift card with a specific plan. Try “Pick something for our Sunday picnic. I’ll bring the sandwiches.” Confirm the recipient can accept a parcel before arranging delivery.</p>
   <h2>Before choosing a delivery date</h2><p>Check the six-digit PIN and the estimated window for Mumbai Suburban. For a surprise, give the courier a reachable contact and confirm building access. Choose prepaid delivery if you want to avoid asking the recipient for cash.</p>`
  },
  '/anniversary-hamper-ideas':{
   title:'Anniversary Hamper Ideas for Two',description:'Turn a shared memory into a personalised anniversary hamper with a keepsake, a treat and a plan for your next day together.',
   body:`<p>A good place to start is a small detail you both remember. A particular café, a rainy train ride or a favourite Sunday breakfast can guide the entire box.</p>
   <h2>Recreate a first date</h2><p>For a café date, choose a tea or coffee that recalls your order. Add a small print from that day, protected inside a firm envelope. Put the date on the outside and one detail only the two of you know inside.</p>
   <h2>Give the next date</h2><p>Write two invitations for the same weekend. One could be a walk and a picnic, the other an indoor breakfast if it rains. Include a treat you can share either way. Check dietary preferences before choosing it.</p>
   <h2>Pack it in the order they should open it</h2><p>Place heavier items at the bottom and separate anything fragile. Lay the invitation on top. Close the lid gently to check that the contents fit without pressing on the photograph or card.</p>
   <h2>Plan a surprise in Mumbai</h2><p>Verify the delivery PIN and estimated dates before committing to an anniversary evening. If the window is too late, give the invitation in person and save the box for the date itself.</p>`
  }
 };
 for(const [route,t] of Object.entries(topics))pages[route]=[t.title+' | G-store',t.description,t.title,t.description];
 const isGuide=route=>route==='/gift-guide'||Object.hasOwn(topics,route);
 const cover='/assets/guide/hamper.webp';
 const coverAlt='Open hamper with a cup, tea and a note on ivory linen';
 function article(route){
  const photo=`<figure class="guide-cover"><img src="${cover}" srcset="/assets/guide/hamper-small.webp 640w, ${cover} 1280w" sizes="(max-width:960px) 92vw,930px" width="1280" height="720" fetchpriority="high" alt="${coverAlt}"><figcaption>Illustrative hamper · G-store gifting guides</figcaption></figure>`;
  const links=['/gift-guide',...Object.keys(topics)].filter(r=>r!==route).map(r=>'<li><a href="'+r+'">'+page(r).heading+'</a></li>').join('');
  return photo+(route==='/gift-guide'?guide:'<article class="gift-guide">'+topics[route].body+'<a class="button" href="/builder">Build a hamper</a></article>')+'<nav class="guide-links" aria-label="Related guides"><h2>More gift ideas</h2><ul>'+links+'<li><a href="/delivery.html">Check delivery availability</a></li></ul></nav>';
 }
 const guide=`<article class="gift-guide">
 <p class="eyebrow">G-store studio · Mumbai</p>
 <h2>Choose a gift they’ll use</h2>
 <p>Think of a small moment you share. If they call you on their tea break, build a box around that pause. Choose one thing they will use, one treat they enjoy and a note to open first.</p>
 <h2>Hamper ideas by occasion</h2>
 <div class="gift-pairings"><section><h3>Birthday</h3><p>Choose a keepsake in their favourite colour. Pair it with a treat and a handwritten invitation to spend an afternoon together.</p></section>
 <section><h3>Anniversary</h3><p>Start with a photograph or a memory. Add something that recalls your first outing and write the date on the card.</p></section>
 <section><h3>Thank you</h3><p>Pick something useful for their desk or kitchen. Mention the specific thing they did and how it helped you.</p></section></div>
 <h2>Check the price and fit</h2>
 <p>Set aside part of your budget for the box and delivery. For a ₹1,000 budget, reserving ₹250 leaves ₹750 for gifts. This is a planning example. Check the seller’s final quote for actual charges.</p>
 <p>Check the <a href="/shop">current collection</a> for available items. In the <a href="/builder">hamper builder</a>, start with the largest item. Preview the arrangement and ask the seller to confirm fit and any special requests.</p>
 <h2>Mumbai delivery</h2>
 <p>Have the recipient’s six-digit PIN ready. Delivery is limited to eligible areas in Mumbai Suburban district. Check the PIN on the <a href="/">home page</a> before committing to a date. After you sign in and send your request, you can <a href="/track">track its status</a>.</p>
 <h2>Can I pay when the gift arrives?</h2><p>With cash on delivery, prepay the delivery fee and pay the balance at handover. See <a href="/payments.html">how payment works</a>.</p>
 <h2>Can I check delivery before ordering?</h2><p>Yes. <a href="/delivery.html">Check the recipient’s PIN</a> for a standard estimate. For returns or help with an order, visit <a href="/support.html">customer support</a>.</p>
 <a class="button" href="/builder">Build my hamper</a></article>`;
 // Exclude explicit test copy. Avoid blocking legitimate sample packs.
 const eligible=p=>!!p.cloud && p.verified!==false && (!p.status||p.status==='published') && !/^(test|dummy|placeholder|sample)( gift| product| listing)?$/i.test(p.name.trim()) &&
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
 // Shared by initial HTML, browser navigation and the merchant feed.
 function merchantPolicy(settings,base){
  const days=Number(settings?.return_days);
  if(!Number.isInteger(days)||days<1||days>365)return {};
  return {hasMerchantReturnPolicy:{
   '@type':'MerchantReturnPolicy','@id':base+'/legal.html#returns',
   applicableCountry:'IN',returnPolicyCategory:'https://schema.org/MerchantReturnFiniteReturnWindow',
   merchantReturnDays:days,merchantReturnLink:base+'/legal.html#returns'
  }};
 }
 function merchant(settings,base){
  return {'@type':'OnlineStore','@id':base+'/#store',name:settings?.public_name||'G-store',
   alternateName:['G Store','GStore'],url:base+'/',logo:base+'/assets/brand/g-store-mail-v2.png',
   areaServed:'Mumbai Suburban district, Maharashtra, India',...merchantPolicy(settings,base)};
 }
 function offer(p,settings,base,url){
  const price=Number(p.price);
  if(!eligible(p)||!settings?.requests_open||!Number.isFinite(price)||price<1||price>1000000)return null;
  return {'@type':'Offer',price,priceCurrency:'INR',url,
   availability:Number(p.stock)>0?'https://schema.org/InStock':'https://schema.org/OutOfStock',
   seller:merchant(settings,base)};
 }
 function schema(route,p,settings,base,images=[],rows=[]){
  const url=base+route,context='https://schema.org';
  if(route==='/')return {'@context':context,'@type':'WebSite',name:'G-store',alternateName:['G Store','GStore'],url,description:page('/').description,publisher:merchant(settings,base)};
  if(isGuide(route))return {'@context':context,'@type':'Article',image:base+cover,publisher:{'@type':'Organization',name:'G-store',url:base+'/'},headline:page(route).heading,description:page(route).description,mainEntityOfPage:url,url,inLanguage:'en-IN',author:{'@type':'Organization',name:'G-store',url:base+'/story'}};
  if(['/shop','/builder','/story','/policies'].includes(route)){
   const meta=page(route);
   const links=route==='/shop'?rows.filter(eligible).map((row,i)=>({
    '@type':'ListItem',position:i+1,name:row.name,url:base+'/gifts/'+encodeURIComponent(row.slug||row.sku.toLowerCase())
   })):[];

   return {'@context':context,'@type':route==='/shop'?'CollectionPage':route==='/story'?'AboutPage':'WebPage',
    url,name:meta.heading,description:meta.description,inLanguage:'en-IN',
    isPartOf:{'@type':'WebSite',name:'G-store',url:base+'/'},
    publisher:merchant(settings,base),
    ...(links.length?{mainEntity:{'@type':'ItemList',numberOfItems:links.length,itemListElement:links}}:{})};
  }
  if(!p||!eligible(p))return null;
  const item={'@context':context,'@type':'Product',name:p.name,description:p.description,image:images,sku:p.sku,brand:{'@type':'Brand',name:'G-store'},url};
  const current=offer(p,settings,base,url);if(current)item.offers=current;
  return [item,{'@context':context,'@type':'BreadcrumbList',itemListElement:['Home','Shop gifts',p.name].map((name,i)=>({'@type':'ListItem',position:i+1,name,item:[base+'/',base+'/shop',url][i]}))}];
 }
 const api={merchantPolicy,offer,topics,article,isGuide,cover,coverAlt,pages,page,eligible,schema,guide,filters,answers,policy};
 if(typeof module!=='undefined')module.exports=api;else root.GiftSEO=api;
})(globalThis);
