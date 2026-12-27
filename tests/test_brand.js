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
 assert.ok(d.html.includes('giftoori-mail-v2.png')&&d.html.includes('/account?email=preferences'));
 assert.ok(!d.html.includes('<script>danger')&&!d.html.includes('<img onerror'));
 console.log('PASS branded '+t+' email, escaped order data and state guard');
}
const html=brand.render({orders:[o]});
for(const expected of ['brand-guide.pdf','business-card-print.pdf','thank-you-card-print.pdf','gift-tag-print.pdf','packing-sticker-sheet.pdf','letterhead-print.pdf','giftoori-brand-kit.zip','Example preview','Personalised thank-you card'])assert.ok(html.includes(expected),expected);
for(const f of [...html.matchAll(/(?:href|src)="(\/assets\/brand\/kit\/[^"]+)"/g)])assert.ok(fs.existsSync(path.resolve(__dirname,'..','.'+f[1])),f[1]);
assert.ok(!brand.printCard('<img onerror="x">','<script>x</script>').includes('<script>'));
assert.ok(brand.printCard('Nitin','Thank you').includes('Thank you, Nitin'));
brand.clear();assert.ok(!brand.render({orders:[]}).includes('qa@example.invalid'));
console.log('PASS printable card escaping, files, and no customer data after clearing');
