const assert=require('node:assert/strict'),fs=require('node:fs');
const {pages,render}=require('../server/info');
const config=require('../cloud-config');
const rules=require('../vercel.json');
for(const path of Object.keys(pages)){
 const html=render(path,{},config.origin);
 assert(rules.rewrites.some(r=>r.source===path&&r.destination==='/api/render?route='+path));
 assert.equal(html,fs.readFileSync(path==='/credits'?'gallery.html':path.slice(1),'utf8'));
 assert(!/pexels|before commercial launch/i.test(html));
 for(const [,file] of html.matchAll(/(?:href|src)="\/(assets\/[^"]+)"/g)) assert(fs.existsSync(file),file);
 JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1]);
}
const test=render('/legal.html',{public_name:'</script><img>',return_days:15,return_terms:'<b>test</b>'},config.origin);
assert(!test.includes('</script><img>')&&!test.includes('<b>test')&&test.includes('15 days'));
console.log('PASS profile escaping, links, schema and static snapshots');
