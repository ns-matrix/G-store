/* Exercise the actual cloud-settings submit handler against a mock authenticated API. */
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const listeners={},writes=[],notice={hidden:true,textContent:''},hints={},fields={};
let settings={id:1,customer_auth_ready:true,requests_open:false,public_support:'',delivery_terms:'',sample_mode:false},confirmations=0,rendered=0,rejectWrite=false,allowAdmin=true;
for(const name of ['public_support','delivery_terms','requests_open'])fields[name]={value:'',checked:false,removeAttribute(){},setAttribute(){},focus(){this.focused=true}};
const form={id:'cloud-settings',elements:fields,querySelector(q){return hints[q]??=( {textContent:''} );}};
const ctx={console,URL,URLSearchParams,Date,JSON,encodeURIComponent,location:{pathname:'/admin',hash:'',search:''},history:{replaceState(){}},window:{SNEHFETTI_CONFIG:{url:'https://example.invalid',key:'qa',origin:'https://example.invalid'},SNEHFETTIStatus:require('../store-status.js')},document:{addEventListener(n,f){listeners[n]=f},getElementById(){return {textContent:JSON.stringify({ok:true,rows:[],settings})}},querySelector(q){return q==='#seller-message,.cloud-message'?notice:null},querySelectorAll(){return []}},sessionStorage:{getItem(){return JSON.stringify({access_token:'fixture',expires_at:Date.now()/1000+3600})},setItem(){},removeItem(){}},read:(k,v)=>v,save(){},catalog:[],CATALOG:[],ADDONS:[],cart:[],wish:[],builder:{items:[]},persistCart(){},parse:()=>({page:'admin'}),render(){rendered++},esc:s=>String(s??''),confirm(){confirmations++;return true},FormData:class{constructor(f){this.entries=Object.entries(f.elements).filter(([n,v])=>n!=='requests_open'||v.checked).map(([n,v])=>[n,v.value]);}[Symbol.iterator](){return this.entries[Symbol.iterator]();}},fetch:async(url,opts={})=>{
 const path=new URL(url).pathname;
 const out=value=>({ok:true,status:200,text:async()=>JSON.stringify(value)});
 if(path.endsWith('/rpc/gstore_is_admin'))return out(allowAdmin);
 if(path.endsWith('/auth/v1/user'))return out({id:'qa-admin'});
 if(path.endsWith('/gstore_settings')){
  if(opts.method==='PATCH'){
   assert.equal(opts.headers.Prefer,'return=representation');
   writes.push(JSON.parse(opts.body));
   if(rejectWrite)return {ok:false,status:400,json:async()=>({message:'new row violates check constraint "gstore_settings_check"'})};
   settings={...settings,...writes.at(-1)};return out([settings]);
  }return out([settings]);
 }
 return out([]);
}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../cloud.js'),'utf8'),ctx);
const cloud=ctx.window.CloudStore;
async function submit(){listeners.submit({target:form,preventDefault(){},stopImmediatePropagation(){}});await new Promise(r=>setTimeout(r,20));}
(async()=>{
 cloud.hydrate();await cloud.boot();
 fields.requests_open.checked=true;await submit();
 assert.equal(writes.length,0);assert.equal(confirmations,0);assert.match(notice.textContent,/Settings not saved.*support contact.*delivery/);assert(fields.public_support.focused);
 fields.requests_open.checked=false;await submit();
 assert.equal(writes.length,1);assert.equal(writes[0].requests_open,false);
 fields.public_support.value=' qa@example.invalid ';fields.delivery_terms.value=' QA fixture; no actual delivery policy. ';fields.requests_open.checked=true;
 settings.customer_auth_ready=false;await submit();assert.equal(writes.length,1);assert.match(notice.textContent,/registration must be ready/);
 settings.customer_auth_ready=true;await submit();assert.equal(writes.length,2);assert.equal(writes[1].public_support,'qa@example.invalid');assert.equal(settings.requests_open,true);assert.equal(confirmations,1);
 rejectWrite=true;await submit();assert.match(notice.textContent,/launch checklist/);assert(!notice.textContent.includes('gstore_settings_check'));
 console.log('PASS settings submission: invalid no write, draft save, fresh registration guard, valid opening, friendly constraint failure');
})().catch(e=>{console.error(e);process.exitCode=1});
