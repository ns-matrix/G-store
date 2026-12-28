const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../cloud.js'),'utf8');
function environment({hash='',search=''}={}){
 const calls=[],listeners={},storage=new Map(),replacements=[];
 const ctx={URLSearchParams,URL,console,Date,JSON,encodeURIComponent,location:{pathname:'/account',hash,search},history:{replaceState(...args){replacements.push(args)}},window:{SNEHFETTI_CONFIG:{url:'https://example.invalid',key:'public-test',origin:'https://store.example.invalid'}},document:{addEventListener(n,fn){listeners[n]=fn},getElementById(){return {textContent:JSON.stringify({ok:true,rows:[],settings:{customer_auth_ready:true,requests_open:false}})}},querySelector(){return null},querySelectorAll(){return[]}},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},read:(k,v)=>v,save(){},catalog:[],CATALOG:[],ADDONS:[{}],cart:[],builder:{items:[]},heading:(h,d)=>'<h1>'+h+'</h1><p>'+d+'</p>',esc:s=>String(s??'').replaceAll('<','&lt;'),render(){},parse:()=>({page:'account',q:new URLSearchParams(search)}),FormData:class{constructor(form){this.data=form.testData}[Symbol.iterator](){return Object.entries(this.data)[Symbol.iterator]()}},fetch:async(url,opts)=>{calls.push({url,opts});return{ok:true,status:200,text:async()=>JSON.stringify({})}}};
 vm.createContext(ctx);vm.runInContext(source,ctx);ctx.window.CloudStore.hydrate();
 return {calls,storage,replacements,cloud:ctx.window.CloudStore,click(action){listeners.click({target:{closest:()=>({dataset:{cloud:action}})},preventDefault(){},stopImmediatePropagation(){}})},submit(id,data){listeners.submit({target:{id,testData:data},preventDefault(){},stopImmediatePropagation(){}})}};
}
(async()=>{
 const e=environment();
 e.click('auth-forgot');assert(e.cloud.accountHTML().includes('id="cloud-forgot"'));
 e.submit('cloud-forgot',{email:'qa@example.invalid'});await new Promise(setImmediate);
 assert(e.calls[0].url.endsWith('recover?redirect_to=https%3A%2F%2Fstore.example.invalid%2Faccount%3Frecovery%3D1'));
 assert(e.cloud.accountHTML().includes('If an eligible account exists'));
 const r=environment({search:'?recovery=1',hash:'#type=recovery&access_token=synthetic-token'});
 assert(r.cloud.accountHTML().includes('id="cloud-reset"'));assert.equal(r.storage.size,0);
 assert.equal(r.replacements[0][2],'/account?recovery=1');
 r.submit('cloud-reset',{password:'test-password',confirm:'bad'});await new Promise(setImmediate);assert.equal(r.calls.length,0);
 r.submit('cloud-reset',{password:'test-password',confirm:'test-password'});await new Promise(setImmediate);
 assert.equal(r.calls[0].opts.method,'PUT');assert.equal(r.calls[0].opts.headers.Authorization,'Bearer synthetic-token');
 assert(r.cloud.accountHTML().includes('Password updated'));assert.equal(r.storage.size,0);
 const invalid=environment({search:'?recovery=1',hash:'#type=signup&access_token=fake'});
 assert(!invalid.cloud.accountHTML().includes('id="cloud-reset"'));assert.equal(invalid.storage.size,0);
 console.log('PASS: recovery request, token removal + memory-only recovery, mismatch guard, secure API update, return to sign-in, wrong-type rejection');
})().catch(e=>{console.error(e);process.exitCode=1});
