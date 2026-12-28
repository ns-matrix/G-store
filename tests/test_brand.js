const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const brand=require('../brand-studio.js');
const o={id:'test',order_no:123,status:'confirmed',payment:'unpaid',total:999,customer_snapshot:{name:'<script>danger</script>',email:'qa@example.invalid'},items:[{name:'<img onerror="bad()">',qty:1,line_total:999}]};
assert.ok(brand.eligible(o,'confirmed'));
assert.equal(brand.draft(o,'paid'),null);
assert.equal(brand.draft(o,'shipped'),null);
assert.equal(brand.draft({...o,status:'cancelled'},'thanks'),null);
for(const [t,v] of [['thanks',o],['confirmed',o],['paid',{...o,payment:'paid'}],['shipped',{...o,status:'shipped'}],['delivered',{...o,status:'delivered'}]]){
 const d=brand.draft(v,t); assert.ok(d.subject&&d.plain);
 assert.ok(d.html.includes('g-store-mail-v2.png')&&d.html.includes('/account?email=preferences'));
 assert.ok(!d.html.includes('<script>danger')&&!d.html.includes('<img onerror'));
 console.log('PASS branded '+t+' email, escaped order data and state guard');
}
const html=brand.render({orders:[o]});
for(const expected of ['brand-guide.pdf','business-card-print.pdf','thank-you-card-print.pdf','gift-tag-print.pdf','packing-sticker-sheet.pdf','letterhead-print.pdf','g-store-brand-kit.zip','Example preview','Personalised thank-you card'])assert.ok(html.includes(expected),expected);
for(const f of [...html.matchAll(/(?:href|src)="(\/assets\/brand\/kit\/[^"]+)"/g)])assert.ok(fs.existsSync(path.resolve(__dirname,'..','.'+f[1].split('?')[0])),f[1]);
assert.ok(!brand.printCard('<img onerror="x">','<script>x</script>').includes('<script>'));
assert.ok(brand.printCard('Nitin','Thank you').includes('Thank you, Nitin'));
brand.clear();assert.ok(!brand.render({orders:[]}).includes('qa@example.invalid'));
console.log('PASS printable card escaping, files, and no customer data after clearing');
const {pageHTML}=require('../api/render.js');
for(const route of ['/','/shop','/builder','/gift-guide','/story','/admin','/account','/policies','/track']){
 const src=pageHTML(route,[],{sample_mode:false},true).template;
 assert(src.includes('G-store')&&!/G[ ]store|giftoori|snehfetti|a little love in every box/i.test(src),route);
}
const templates=path.resolve(__dirname,'../supabase/templates');
for(const [name,subject] of Object.entries(JSON.parse(fs.readFileSync(templates+'/subjects.json')))){
 const markup=fs.readFileSync(templates+'/'+name+'.html','utf8');
 if(name==='confirmation')assert(markup.includes('{{ .Token }}'));
 assert(subject.includes('G-store')&&markup.includes('G-store')&&markup.includes('Make every gift a little more you.')&&markup.includes('g-store-mail-v2.png')&&(name==='magic_link'?markup.includes('{{ .Token }}')&&!markup.includes('.ConfirmationURL'):markup.includes('.ConfirmationURL'))&&!/G[ ]store|giftoori|snehfetti/i.test(markup),name);
}
assert.equal(JSON.parse(fs.readFileSync(path.resolve(__dirname,'../manifest.webmanifest'))).short_name,'G-store');
assert(!/snehfetti|giftoori/i.test(html));
console.log('PASS G-store on 9 pages, 5 sign-in templates, manifest and seller studio');
