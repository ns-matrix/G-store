// No permission prompt, network, session or order is needed for these tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const commerce = require('../customer-commerce');
const landmark = {countrycode:'IN',street:'V K Krishna Marg',locality:'Sutar Pakhadi',city:'Mumbai',state:'Maharashtra',postcode:'400099'};
const sample = {coords:{latitude:19.089611,longitude:72.865609,accuracy:15}};
let success,deny,requests=0,checks=0;
const root = {
 GStoreCommerce:commerce,
 navigator:{geolocation:{getCurrentPosition(ok,no){success=ok;deny=no}}},
 CloudStore:{checkDelivery:async pin=>{checks++;return {message:'Checked '+pin}}},
 fetch:async (url,opts)=>{
  requests++;
  assert.equal(url.origin,'https://photon.komoot.io');
  assert.equal(url.searchParams.get('lat'),'19.0896');
  assert.equal(url.searchParams.get('lon'),'72.8656');
  assert.equal(opts.credentials,'omit');
  assert.equal(opts.referrerPolicy,'no-referrer');
  return {ok:true,json:async()=>({features:[{properties:landmark}]})};
 }
};
vm.runInNewContext(fs.readFileSync(require.resolve('../delivery-address.js'),'utf8'),
 {window:root,document:{addEventListener(){}},URL,URLSearchParams,AbortController,setTimeout,clearTimeout,isPerishable:()=>false});
const api=root.GStoreAddress;
const btn=f=>f.querySelector('[data-cloud="locate-address"]');
const msg=f=>f.querySelector('[data-pin-message]').textContent;
const start=f=>api.locate(f,btn(f));
function form(overrides={},id='cloud-order'){
 const nodes={},values={recipient:'QA Buyer',phone:'9999999999',address:'',city:'',state:'',pin:'',lat:'',lng:'',...overrides};
 const f={id,isConnected:true,elements:{},querySelector(sel){
  if(id==='cloud-profile'&&sel==='[data-checkout-delivery]')return null;
  return nodes[sel]??={};
 }};
 for(const [name,value] of Object.entries(values))f.elements[name]={name,value,maxLength:name==='pin'?6:350,
  setAttribute(){},removeAttribute(){},closest(){return null},focus(){f.focused=name},scrollIntoView(){}};
 return f;
}
(async()=>{
 const f=form({city:'Mumbai',state:'Maharashtra',pin:'400072',address:'1tg'});
 assert.equal(api.validate(f),false);
 assert.equal(f.focused,'address');
 assert.match(f.querySelector('[data-address-error="address"]').textContent,/5–350/);
 f.elements.address.value='A-123';
 assert.equal(api.validate(f),true);
 assert.match(commerce.fields({display_name:'QA Buyer',delivery_recipient:''},true),/value="QA Buyer"/);
 const blank=form();
 start(blank); await success(sample);
 assert.equal(blank.elements.address.value,'V K Krishna Marg, Sutar Pakhadi');
 assert.equal(blank.elements.city.value,'Mumbai');
 assert.equal(blank.elements.state.value,'Maharashtra');
 assert.equal(blank.elements.pin.value,'400099');
 assert.equal(blank.elements.lat.value,'19.089611');
 assert.equal(blank.elements.phone.value,'9999999999');
 assert.equal(api.validate(blank),true);
 assert.equal(checks,1);
 api.clear(blank);
 assert.equal(blank.elements.lng.value,'');
 assert.equal(blank.elements.pin.value,'400099');
 const partial=form({address:'1tg'},'cloud-profile');
 start(partial);await success(sample);
 assert.match(partial.elements.address.value,/^1tg, V K Krishna/);
 assert.equal(checks,1);
 const edited=form();
 start(edited);edited.elements.address.value='My own street';await success(sample);
 assert.equal(edited.elements.address.value,'My own street');
 start(f);await success(sample);
 assert.equal(f.elements.pin.value,'400072');
 assert.equal(f.elements.lat.value,'');
 assert.match(msg(f),/differ/);
 const count=requests;
 start(f);deny();
 assert.match(msg(f),/Allow location/);
 assert.equal(btn(f).disabled,false);
 start(f);await success({coords:{...sample.coords,accuracy:2000}});
 assert.match(msg(f),/accuracy/);
 start(f);await success({coords:{...sample.coords,latitude:15}});
 assert.match(msg(f),/Outside/);
 start(f);api.clear(f);await success(sample);
 assert.equal(requests,count);
 assert.equal(f.elements.lat.value,'');
 root.fetch=async()=>{throw Error('Offline')};
 const offline=form();start(offline);await success(sample);
 assert.match(msg(offline),/manually/);
 assert.equal(offline.elements.lng.value,'72.865609');
 assert.equal(offline.elements.address.value,'');
 assert.equal(btn(offline).disabled,false);
 assert.equal(api.nearby({features:[]}),null);
 console.log('Address validation, GPS, checkout PIN, profile, conflicts, cancellation and fallback passed');
})().catch(e=>{console.error(e);process.exitCode=1});
