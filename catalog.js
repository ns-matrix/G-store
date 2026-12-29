/* Demonstration catalog. Prices and stock must be replaced with verified merchant data. */
const photo = id=>'/assets/editorial/'+id+'.webp';
const CATEGORIES=[
{id:'chocolate',name:'Chocolate & Teddy Hampers',short:'Chocolate & Teddy',photo:35579570},
{id:'roses',name:'Rose & Teddy Bouquets',short:'Roses & Bouquets',photo:30592534},
{id:'jewellery',name:'Jewellery & Keepsake Boxes',short:'Jewellery & Keepsakes',photo:34399026},
{id:'plush',name:'Plush & Add-ons',short:'Plush & Add-ons',photo:35579568}
];
const CATALOG=[
{sku:'CH-01',name:'Valentine Teddy & Truffle Treats Box',category:'chocolate',photo:35579570,images:[35579570,6657647],description:'A sweet little celebration with a cuddly teddy, truffles and an eggless cake.',contents:['Soft teddy bear','Chocolate truffles','Eggless cake','Gift box'],occasions:['Valentine’s','Anniversary','Birthday'],variants:[{sku:'CH-01',name:'Classic box',price:1499,stock:12,perishable:true}]},
{sku:'CH-02',name:'Chocolate Gift Hamper',category:'chocolate',photo:5713625,images:[5713625,6657647],description:'A classic assortment for the moments you want to make a little sweeter.',contents:['5 assorted chocolates','Greeting card','Decorative red rose','Soft toy'],occasions:['Valentine’s','Birthday','Thank you'],variants:[{sku:'CH-02',name:'Classic hamper',price:899,stock:18,perishable:false}]},
{sku:'CH-03',name:'Choco Charm Teddy & Rose Delight Basket',category:'chocolate',photo:36036190,images:[36036190,30592654],description:'A reusable woven basket with chocolate, a soft companion and a romantic rose detail.',contents:['Reusable woven basket','Assorted chocolates','Teddy bear','Rose detail'],occasions:['Valentine’s','Anniversary','Birthday'],variants:[{sku:'CH-03',name:'Signature basket',price:1299,stock:10,perishable:false}]},
{sku:'RB-01',name:'6 Red Roses, Teddy & Chocolate Bouquet',category:'roses',photo:30592534,images:[30592534,30592535],description:'Six romantic red roses, a cuddly teddy and chocolate, arranged with care.',contents:['6 red roses','Teddy bear','Chocolate bar','Bouquet wrap'],occasions:['Valentine’s','Anniversary'],variants:[{sku:'RB-01-F',name:'Fresh roses',price:1199,stock:10,perishable:true},{sku:'RB-01-A',name:'Artificial roses',price:999,stock:14,perishable:false}]},
{sku:'RB-02',name:'Special Surprise Arrangement',category:'roses',photo:30592654,images:[30592654,30592535],description:'A thoughtful arrangement of roses, chocolate and a teddy for an unforgettable surprise.',contents:['Decorative roses','Soft teddy','Assorted chocolates','Gift bag'],occasions:['Valentine’s','Birthday','Anniversary'],variants:[{sku:'RB-02',name:'Signature arrangement',price:1799,stock:8,perishable:false}]},
{sku:'JW-01',name:'Romantic Gift Box — Pendant & Golden Rose',category:'jewellery',photo:34399027,images:[34399027,37935208],description:'A little sparkle and a lasting keepsake, beautifully presented for someone special.',contents:['Pendant necklace','Decorative golden rose','Card','Teddy'],occasions:['Valentine’s','Anniversary'],variants:[{sku:'JW-01',name:'Signature gift box',price:1699,stock:7,perishable:false}]},
{sku:'JW-02',name:'Voylla Jewellery Gift Set',category:'jewellery',photo:34399026,images:[34399026,11139363],description:'Planned jewellery set. Genuine supplier availability and exact design must be verified before launch.',contents:['Jewellery set','Gift presentation box'],occasions:['Valentine’s','Anniversary','Birthday'],variants:[{sku:'JW-02',name:'Supplier verification pending',price:2299,stock:0,perishable:false}]},
{sku:'PL-01',name:'Valentine Soft Teddy Bear',category:'plush',photo:35579568,images:[35579568,264917],description:'A soft, huggable little companion, in three sizes for every kind of moment.',contents:['Plush teddy bear','Ribbon detail'],occasions:['Valentine’s','Birthday','Thank you'],variants:[{sku:'PL-01-12',name:'12 inches',price:449,stock:20,perishable:false},{sku:'PL-01-18',name:'18 inches',price:699,stock:15,perishable:false},{sku:'PL-01-24',name:'24 inches',price:999,stock:9,perishable:false}]}
];
const ADDONS=[{id:'card',name:'Greeting card',price:99,stock:80},{id:'lights',name:'LED fairy lights',price:149,stock:30},{id:'chocolates',name:'Extra chocolates',price:249,stock:40}];
const PACKAGES=[{id:'cream',name:'Classic cream box',price:199,color:'#eadcc9'},{id:'rose',name:'Rose ribbon box',price:249,color:'#a83f59'},{id:'basket',name:'Woven gift basket',price:299,color:'#b18c68'}];


if(typeof module!=='undefined'&&module.exports)module.exports={CATALOG,CATEGORIES,PACKAGES};
