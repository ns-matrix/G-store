/* Demonstration catalog. Prices and stock must be replaced with verified merchant data. */
const photo = id=>'/assets/editorial/'+id+'.webp';
const CATEGORIES=[
{id:'chocolate',name:'Chocolate & Teddy Hampers',short:'Chocolate & Teddy',photo:35579570},
{id:'roses',name:'Rose & Teddy Bouquets',short:'Roses & Bouquets',photo:30592534},
{id:'jewellery',name:'Jewellery & Keepsake Boxes',short:'Jewellery & Keepsakes',photo:34399026},
{id:'plush',name:'Plush & Add-ons',short:'Plush & Add-ons',photo:35579568}
];
const CATALOG=[
{sku:'CH-01',name:'Burgundy Teddy & Truffle Box',category:'chocolate',photo:35579570,images:[35579570],description:'A ribboned teddy beside six chocolate truffles in a burgundy box.',contents:['1 plush teddy', '6 chocolate truffles', 'Gift box'],occasions:['Valentine’s','Anniversary','Birthday'],variants:[{sku:'CH-01',name:'Classic box',price:1499,stock:12,perishable:true}]},
{sku:'CH-02',name:'Chocolate Bark Gift Box',category:'chocolate',photo:5713625,images:[5713625],description:'Three slabs of chocolate bark with nut and fruit toppings, wrapped with ribbon.',contents:['3 chocolate bark slabs (75 g each)', 'Gift box'],occasions:['Valentine’s','Birthday','Thank you'],variants:[{sku:'CH-02',name:'Classic hamper',price:899,stock:18,perishable:false}]},
{sku:'CH-03',name:'Rose & Teddy Basket',category:'chocolate',photo:36036190,images:[36036190],description:'Red roses and a ribboned teddy in a reusable woven basket.',contents:['6 decorative roses', '1 plush teddy', 'Woven basket'],occasions:['Valentine’s','Anniversary','Birthday'],variants:[{sku:'CH-03',name:'Signature basket',price:1299,stock:10,perishable:false}]},
{sku:'RB-01',name:'Red Rose & Teddy Bouquet',category:'roses',photo:30592534,images:[30592534],description:'Choose fresh or decorative roses wrapped in kraft paper around a small teddy.',contents:['6 red roses', '1 plush teddy', 'Kraft paper wrap'],occasions:['Valentine’s','Anniversary'],variants:[{sku:'RB-01-F',name:'Fresh roses',price:1199,stock:10,perishable:true},{sku:'RB-01-A',name:'Artificial roses',price:999,stock:14,perishable:false}]},
{sku:'RB-02',name:'Red Roses & Pralines',category:'roses',photo:30592654,images:[30592654],description:'A ribboned arrangement of red roses paired with a four-piece chocolate box.',contents:['Decorative red roses', '4 pralines', 'Gift box'],occasions:['Valentine’s','Birthday','Anniversary'],variants:[{sku:'RB-02',name:'Roses and pralines',price:1799,stock:8,perishable:false}]},
{sku:'JW-01',name:'Golden Rose & Pendant Box',category:'jewellery',photo:34399027,images:[34399027],description:'A filigree pendant and a gold-tone decorative rose in a velvet-lined box.',contents:['Pendant necklace', 'Decorative rose', 'Presentation box'],occasions:['Valentine’s','Anniversary'],variants:[{sku:'JW-01',name:'Signature gift box',price:1699,stock:7,perishable:false}]},
{sku:'JW-02',name:'Floral Necklace & Earring Set',category:'jewellery',photo:34399026,images:[34399026],description:'A gold-tone floral necklace with matching drop earrings.',contents:['1 necklace', '1 pair of earrings', 'Presentation box'],occasions:['Valentine’s','Anniversary','Birthday'],variants:[{sku:'JW-02',name:'Necklace and earrings',price:2299,stock:0,perishable:false}]},
{sku:'PL-01',name:'Teddy Bear with Burgundy Bow',category:'plush',photo:35579568,images:[35579568],description:'A cream plush teddy with a satin bow. Choose the seated height below.',contents:['1 plush teddy', 'Satin bow'],occasions:['Valentine’s','Birthday','Thank you'],variants:[{sku:'PL-01-12',name:'30 cm (approx. 12 in)',price:449,stock:20,perishable:false},{sku:'PL-01-18',name:'46 cm (approx. 18 in)',price:699,stock:15,perishable:false},{sku:'PL-01-24',name:'61 cm (approx. 24 in)',price:999,stock:9,perishable:false}]}
];
const ADDONS=[{id:'card',name:'Greeting card',price:99,stock:80},{id:'lights',name:'LED fairy lights',price:149,stock:30},{id:'chocolates',name:'Extra chocolates',price:249,stock:40}];
const PACKAGES=[{id:'cream',name:'Classic cream box',price:199,color:'#eadcc9'},{id:'rose',name:'Rose ribbon box',price:249,color:'#a83f59'},{id:'basket',name:'Woven gift basket',price:299,color:'#b18c68'}];


// Read-only public data adapter shared by server rendering and browser hydration.
// Never infer sample mode from an empty or malformed production response.
function publicGift(p){
 const list=x=>Array.isArray(x)?x.filter(v=>typeof v==='string'&&v.trim()):[];
 const integer=x=>typeof x==='number'||(typeof x==='string'&&/^\d+$/.test(x))?Number(x):NaN;
 const price=typeof p?.price==='number'||typeof p?.price==='string'?Number(p.price):NaN, stock=integer(p?.stock);
 if(typeof p?.sku!=='string'||!p.sku.trim()||!Number.isFinite(price)||price<1||price>1000000)
  throw Error('A gift has missing listing details.');
 return {...p,cloud:true,price,stock:Number.isSafeInteger(stock)&&stock>=0&&stock<=100000?stock:0,
   name:typeof p.name==='string'&&p.name.trim()?p.name.trim():'Gift '+p.sku,
   description:typeof p.description==='string'?p.description:'',
   images:list(p.images),spin_paths:list(p.spin_paths),contents:list(p.contents),occasions:list(p.occasions)};
}
function publicListings(rows){
 if(!Array.isArray(rows))throw Error('Store listings unavailable.');
 const listings=[];
 for(const row of rows){
  try{listings.push(publicGift(row))}
  catch(e){console.warn('Unavailable listing:',e.message)}
 }
 if(rows.length&&!listings.length)throw Error('No valid listings returned.');
 return listings;
}
if(typeof module!=='undefined'&&module.exports)module.exports={publicGift,publicListings,CATALOG,CATEGORIES,PACKAGES};
