const assert=require('node:assert/strict');
const health=require('../api/gateway-health.js');
function res(){return {code:0,body:null,setHeader(){},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
(async()=>{
 const original=global.fetch;
 try{
  global.fetch=async(url,opts)=>{assert(url.endsWith('/health'));assert.equal(opts.redirect,'error');return{ok:true,json:async()=>({ok:true,service:'famapp-gateway'})}};
  let r=res();await health({method:'GET'},r);assert.equal(r.body.reachable,true);assert.equal(r.body.paymentVerification,false);
  global.fetch=async()=>{throw Error('offline')};r=res();await health({method:'GET'},r);assert.equal(r.body.reachable,false);
  r=res();await health({method:'POST'},r);assert.equal(r.code,405);
  console.log('PASS gateway health is read-only and does not claim payment verification');
 }finally{global.fetch=original}
})().catch(e=>{console.error(e);process.exitCode=1});
