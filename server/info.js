// These are editorial examples only. Never derive offers or inventory from them.
const {merchantPolicy}=require('../discovery.js');
const artwork={
 35579570:'Teddy and truffles in a keepsake box',6657647:'Dark chocolate pralines',5713625:'Chocolate bark selection',36036190:'Rose and teddy basket',
 30592534:'Burgundy rose bouquet with a teddy',30592535:'Wrapped bouquet in profile',30592654:'Roses with a box of chocolates',34399027:'Rose brooch and pendant',
 34399026:'Gold jewellery pairing',37935208:'Heart pendant',11139363:'Pearl drop earrings',35579568:'Cream teddy with a satin bow',264917:'Dark chocolate pieces',1666065:'Champagne ribbon on a burgundy box'
};
const pages={
 '/about.html':['About G-store','Personalised gifts in Mumbai Suburban','Build a hamper around a favourite memory, add a personal note and check delivery to the recipient’s PIN in Mumbai Suburban district.','hamper','/builder','Build a hamper'],
 '/support.html':['Customer support','How can we help?','Track a parcel, check a payment or arrange a return with G-store. For help with an order, have your order number ready.','note','/tracking','Track a parcel'],
 '/delivery.html':['Mumbai delivery','Can we deliver your gift?','G-store delivers to eligible PIN codes in Mumbai Suburban district. Enter the recipient’s six-digit PIN to check the delivery estimate.',1666065,'#pin','Check a PIN'],
 '/payments.html':['Payments and invoices','How do I pay for my order?','Open My orders to see the amount due. Pay the full amount for prepaid orders or the delivery fee first for cash on delivery.',5713625,'/track','Open My orders'],
 '/legal.html':['Store policies','Returns, cancellations and privacy','Find the G-store return window, how to request a change, what information we use and where to raise a concern.','note','#returns','Return an item'],
 '/licenses.html':['Licences','Images, fonts and software','Learn how G-store uses gift illustrations, seller photography, typefaces and software, and where to find their licences.',34399027,'/credits','See gift ideas'],
 '/copyright.html':['Copyright','Using G-store content','Ask about using a G-store image, wordmark or piece of writing, or report a rights concern with the page link and a description.',30592534,'#contact','Contact us'],
 '/credits':['Gift gallery','A little inspiration','Explore 14 AI-generated gift ideas created for G-store. These illustrations show styling possibilities. Check the shop for actual products, contents and prices.',35579570,'/shop','Shop available gifts']
};
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function render(route,s,base){
 const [label,title,desc,photo,url,action]=pages[route];
 const name=esc(s.public_name||'G-store'),address=esc(s.public_address||'Powai, Ghatkopar, Mumbai 400072, Maharashtra, India');
 const email=esc(s.public_email||'ns077751@gmail.com'),hours=esc(s.public_hours||'24/7');
 const number=String(s.public_support||'+91 9702185943').replace(/\D/g,'').replace(/^(\d{10})$/,'91$1');
 const days=Number(s.return_days)||7;
 const links=routes=>routes.map(r=>'<a href="'+r+'">'+pages[r][0]+'</a>').join('');
 const section=(q,a,id='')=>`<section${id?' id="'+id+'"':''}><h2>${q}</h2><p>${a}</p></section>`;
 const faq=(q,a)=>`<details><summary>${q}</summary><p>${a}</p></details>`;
 const returns=section('How do I return a gift?',`Request a return within <strong>${days} days of delivery</strong>. ${esc(s.return_terms||'Contact support with your order number and the reason for the return. We will share the next steps before you send the item back.')} <a href="#contact">Contact support</a>.`,'returns');
 const content={
 '/about.html':section('What can I personalise?','Choose from the <a href="/shop">current collection</a> or combine up to four available items in the <a href="/builder">hamper builder</a>. Add a gift message at checkout. Ask us about special packaging before you pay.')+
 section('What makes a note feel personal?','Start with one detail only the two of you remember. For a friend who helped you settle in Mumbai, try “That first week, you took the long way home just to show me my bus stop. I still remember.” <a href="/gift-guide">Plan a gift by occasion</a>.')+
 section('Where do you deliver?','We serve eligible PIN codes in Mumbai Suburban district. Even within Powai or Ghatkopar, check the destination PIN before choosing a date. <a href="/delivery.html">Check delivery</a>.'),
 '/support.html':`<nav class="tasks">${links(['/delivery.html','/payments.html'])}<a href="/legal.html#returns">Start a return</a><a href="/track">My orders and bills</a></nav>`+
 faq('Where is my parcel?','Use your order number or the tracking ID in your confirmation email on <a href="/tracking">public tracking</a>. No sign-in is required. For a private invoice, sign in to <a href="/track">My orders</a>.')+
 faq('My account was debited. Should I pay again?','No. Check My orders and submit your UPI reference if requested. If verification is pending, send the order number and transaction reference to support. Never send a UPI PIN or OTP.')+
 faq('Can I change the delivery address?','Contact us immediately with the order number and corrected PIN. A change depends on delivery coverage and whether the parcel has left the seller.')+
 faq('What if an item arrives damaged or is missing?','Keep the packaging. Send your order number, a description and photos of the item and parcel to the support team below.')+returns,
 '/delivery.html':`<form id="pin"><label for="postcode">Recipient’s PIN code</label><div><input id="postcode" name="postcode" inputmode="numeric" autocomplete="postal-code" pattern="[1-9][0-9]{5}" maxlength="6" placeholder="400072" required><button>Check delivery</button></div><output aria-live="polite"></output></form><script defer src="/cloud-config.js"></script><script defer src="/pin.js"></script>`+
 section('When will my gift arrive?',esc(s.delivery_terms||'Review the delivery estimate and fee at checkout.')+' An estimate is not a guaranteed date. For a birthday or anniversary, confirm the date with support before you pay.')+
 section('What address details do I need?','Enter the recipient’s name, phone, flat or house number, building, street, city, state and PIN. You can type the address without sharing GPS. If you use a map pin, check the building and entrance before submitting.')+
 faq('Can I follow a shipment without an account?','Yes. Enter your order number or tracking ID on the <a href="/tracking">parcel tracker</a>. Share the delivery code only at handover.'),
 '/payments.html':section('How much cash will I owe at delivery?','For COD, pay the delivery fee online first. The remaining balance is due at handover. For example, on a ₹750 total including ₹50 delivery, you pay ₹50 now and ₹700 on arrival. Your own amounts appear in My orders.')+
 section('How does direct UPI work?','Use the QR code or app link shown for your order. If asked, copy the UTR from your payment app’s transaction details. A submitted reference is pending until the credit is verified. If money has left your account, do not pay again.')+
 section('Where is my invoice?','Sign in to <a href="/track">My orders</a> using your checkout email. Open the order and look under Documents for available downloads. If a confirmed payment is missing, contact us with the order number and payment reference.'),
 '/legal.html':returns+section('Can I cancel or change my order?','Contact us as soon as possible with the order number. We will check whether personalisation, packing or dispatch has begun and explain the available options and any refund before proceeding.')+
 section('How is my information used?','We use contact, delivery and payment details to process orders. Optional location lookup sends rounded coordinates to Photon for address suggestions. You can enter your address manually. See <a href="/policies">privacy and device storage</a> or manage <a href="/account?email=preferences">marketing email preferences</a>.','privacy')+
 section('Where can I raise a grievance?','Contact '+name+' below with the order number, what happened and your preferred resolution. For image or content issues, see our <a href="/copyright.html">copyright page</a>.'),
 '/licenses.html':section('How should I interpret gift images?','The <a href="/credits">gallery</a> and sample catalogue use AI-generated illustrations. The live shop uses seller-provided listing media. Check each description for the items included.')+
 section('Which fonts does G-store use?','Our typography pairs <a href="/assets/fonts/OFL-Bodoni-Moda.txt">Bodoni Moda</a> with <a href="/assets/fonts/OFL-DM-Sans.txt">DM Sans</a>. Each link opens its SIL Open Font License.')+
 section('Can I reuse site assets?','Third-party software and fonts have their own licences. Those licences do not grant permission to use the store’s branding. <a href="/copyright.html">Request permission</a>.'),
 '/copyright.html':section('May I share a product?','Share the link to a product page so the recipient sees the latest availability and price. For republication or advertising, send us the page URL, intended use and where the material will appear.')+
 section('How do I report a concern?','Email the page URL, a description of the work, your relationship to it and a way to reach you. Include a link to the original if available. Please leave out payment details and private customer information.')+
 section('Who owns the materials?','G-store reserves rights in its original branding and writing. Other creators retain their rights in their respective materials. See <a href="/licenses.html">licences and credits</a>.'),
 '/credits':'<div class="gallery">'+Object.entries(artwork).map(([id,alt])=>`<figure><img loading="lazy" src="/assets/editorial/${id}.webp" width="300" height="300" alt="${alt}"><figcaption>${alt}</figcaption></figure>`).join('')+'</div>'
 };
 const canonical=base+route, image='/assets/editorial/'+photo+'.webp';
 const schema={'@context':'https://schema.org','@graph':[{'@type':route==='/about.html'?'AboutPage':route==='/support.html'?'ContactPage':route==='/credits'?'CollectionPage':'WebPage',name:title,url:canonical,description:desc,inLanguage:'en-IN',publisher:{'@type':'OnlineStore','@id':base+'/#store',name:s.public_name||'G-store',url:base+'/',areaServed:'Mumbai Suburban district, Maharashtra, India',email,telephone:'+'+number,...merchantPolicy(s,base)}},{'@type':'BreadcrumbList',itemListElement:['Home',label].map((name,i)=>({'@type':'ListItem',name,position:i+1,item:i?canonical:base+'/'}))}]};
 return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="index,follow,max-image-preview:large"><title>${title} | G-store</title><meta name="description" content="${desc}"><link rel="canonical" href="${canonical}"><meta property="og:title" content="${title} | G-store"><meta property="og:description" content="${desc}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="${base+image}"><meta property="og:type" content="website">
<link rel="icon" href="/favicon.ico"><link rel="stylesheet" href="/info.css"><script type="application/ld+json">${JSON.stringify(schema).replace(/</g,'\\u003c')}</script><link rel="stylesheet" href="/mobile-forms.css"><script defer src="/mobile-forms.js"></script></head>
<body><header><a href="/"><img src="/assets/editorial/wordmark.webp" width="180" alt="G-store home"></a><nav><a href="/shop">Shop gifts</a><a href="/builder">Build a hamper</a><a href="/tracking">Track parcel</a><a href="/support.html">Support</a></nav></header>
<main><div class="crumb"><a href="/">Home</a>　/　${label}</div>
<div class="intro"><div><small>G-store　 /　 Mumbai Suburban</small><h1>${title}</h1><p>${desc}</p><a class="btn" href="${url}">${action}　→</a></div><img src="${image}" width="300" height="300" alt=""></div>
<div class="columns"><article>${content[route]}</article>
<aside id="contact"><small>Customer care</small><h2>${name}</h2><strong>Support · ${hours}</strong>
${/^\d{10,15}$/.test(number)?`<a class="btn" href="https://wa.me/${number}">WhatsApp us ↗</a><a href="tel:+${number}">+${number}</a>`:esc(s.public_support)}
<a href="mailto:${email}">${email}</a><address>${address}</address><p>For support or grievances, include your order number. Never share an OTP or UPI PIN.</p></aside></div></main>
<footer><strong>© 2026 G-store</strong><nav><a href="/gift-guide">Gift guide</a>${links(Object.keys(pages).filter(r=>r!==route))}</nav></footer></body></html>`;
}
module.exports={pages,render};

