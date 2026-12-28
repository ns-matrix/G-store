// Shared by the Vercel renderer and storefront. Never use private seller data here.
(function(root){
 const pages={
  '/': ['Personalised Gifts & Custom Hampers in Mumbai | Giftoori','Explore personalised gifts and plan a custom hamper with Giftoori. Preview your choices and check your delivery PIN in Mumbai Suburban district.','Make every gift a little more you.','Build a gift around the things they love. Check your Mumbai Suburban delivery PIN before requesting an order.'],
  '/shop':['Shop Personalised Gifts & Hampers in Mumbai | Giftoori','Explore the Giftoori collection by occasion, budget and gift type. Check delivery to your Mumbai Suburban PIN before sending an order request.','Shop gifts','Browse by occasion or budget, then check your delivery PIN.'],
  '/builder':['Build Your Own Personalised Gift Hamper | Giftoori','Pick a box, select individual gifts and preview your hamper in the interactive gift studio. Check your choices before sending an order request.','Build your own gift hamper','Start with a box, add gifts and explore your selection in the gift studio.'],
  '/story':['Our Story | Personalised Gifting in Mumbai | Giftoori','Meet Giftoori, a gifting studio serving Mumbai Suburban district. Learn how to plan a thoughtful present and preview your own hamper.','Our story','Giftoori helps you put together a personal gift, from choosing the contents to checking delivery.'],
  '/policies':['Delivery, Order Requests & Privacy | Giftoori Mumbai','Learn how to check delivery by PIN, request an order, follow your gift and manage your device storage and email preferences with Giftoori.','Delivery, support & privacy','Check your PIN for Mumbai Suburban delivery. Track confirmed orders and bills through your account.'],
  '/bulk':['Corporate & Bulk Gifting | Giftoori','Bulk ordering is currently closed. Browse individual gifts and plan a hamper with Giftoori.','Corporate & bulk gifting','Bulk ordering is currently closed.'],
  '/gift-guide':['How to Build a Gift Hamper in Mumbai | Giftoori Guide','Plan a birthday, anniversary or thank-you hamper. Choose a budget, pair gifts, write a note and check delivery in Mumbai Suburban district.','How to build a gift hamper','Choose a starting point for the person you have in mind.']
 };
 const guide=`<article class="gift-guide">
 <p class="eyebrow">Giftoori studio · Mumbai</p>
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
 <a class="button" href="/builder">Build my hamper</a></article>`;
 // Exclude explicit test copy. Avoid blocking legitimate sample packs.
 const eligible=p=>!!p.cloud && !/^(test|dummy|placeholder|sample)( gift| product| listing)?$/i.test(p.name.trim()) &&
   !/\b(?:dummy product|test product|placeholder text|sample.{0,60}\btest)\b/i.test(p.description);
 const page=route=>{
  if(!Object.hasOwn(pages,route))return null;
  const [title,description,heading,text]=pages[route];return {title,description,heading,text};
 };
 const filters=['search','category','occasion','budget','ready','sort'];
 function schema(route,p,settings,base,images=[]){
  const url=base+route,context='https://schema.org';
  if(route==='/')return {'@context':context,'@type':'WebSite',name:'Giftoori',url,description:page('/').description,publisher:{'@type':'Organization',name:'Giftoori',url,logo:base+'/assets/brand/giftoori-mail-v2.png',areaServed:'Mumbai Suburban, Maharashtra, India'}};
  if(!p||!eligible(p))return null;
  const item={'@context':context,'@type':'Product',name:p.name,description:p.description,image:images,sku:p.sku,brand:{'@type':'Brand',name:'Giftoori'},url};
  if(settings.requests_open&&Number(p.price)>0)item.offers={'@type':'Offer',price:p.price,priceCurrency:'INR',availability:Number(p.stock)>0?'https://schema.org/InStock':'https://schema.org/OutOfStock',url};
  return [item,{'@context':context,'@type':'BreadcrumbList',itemListElement:['Home','Shop gifts',p.name].map((name,i)=>({'@type':'ListItem',position:i+1,name,item:[base+'/',base+'/shop',url][i]}))}];
 }
 const api={pages,page,eligible,schema,guide,filters};
 if(typeof module!=='undefined')module.exports=api;else root.GiftSEO=api;
})(globalThis);
