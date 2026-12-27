const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const listeners={},store=new Map();
const context={URLSearchParams,URL,console,Date,JSON,encodeURIComponent,location:{pathname:'/account',hash:'',search:''},history:{replaceState(){}},window:{GIFTOORI_CONFIG:{url:'https://example.invalid',key:'public-test',origin:'https://store.example.invalid'}},document:{addEventListener(n,fn){listeners[n]=fn},getElementById(){return {textContent:JSON.stringify({ok:true,rows:[],settings:{customer_auth_ready:true,requests_open:false}})}},querySelector(){return null}},sessionStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},read:(k,v)=>v,save(){},catalog:[],CATALOG:[],ADDONS:[{}],cart:[],builder:{items:[]},heading:(h,d)=>'<h1>'+h+'</h1><p>'+d+'</p>',esc:s=>String(s??'').replaceAll('<','&lt;'),render(){},parse:()=>({page:'account'})};
vm.createContext(context);vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../cloud.js'),'utf8'),context);
const cloud=context.window.CloudStore;
cloud.hydrate();
assert(cloud.accountHTML().includes('Create an account'));
assert(!cloud.adminHTML().includes('Create an account'));
assert(!cloud.adminHTML().includes('WACAM'));
function click(action){listeners.click({target:{closest:()=>({dataset:{cloud:action}})},preventDefault(){},stopImmediatePropagation(){}})}
click('auth-signup');assert(cloud.accountHTML().includes('id="cloud-signup"'));assert(cloud.accountHTML().includes('autocomplete="new-password"'));
click('auth-signin');assert(cloud.accountHTML().includes('id="cloud-signin"'));
click('auth-resend');assert(cloud.accountHTML().includes('id="cloud-resend"'));
click('auth-forgot');assert(cloud.accountHTML().includes('id="cloud-forgot"'));
assert(!cloud.settings.requests_open);
console.log('PASS: customer registration, sign-in, resend, separate admin gate and closed order requests');
