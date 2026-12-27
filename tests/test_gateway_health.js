const assert=require('node:assert/strict');
const health=require('../api/gateway-health.js');
function res(){return {code:0,body:null,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
(async()=>{
 const original=global.fetch;
 try{
  global.fetch=async(url,opts)=>{assert.equal(url,'https://opal-portfolio-urologist.ngrok-free.dev/health');assert.equal(opts.redirect,'error');return{ok:true,json:async()=>({ok:true,service:'famapp-gateway'})}};
  let r=res();await health({method:'GET',query:{url:'http://127.0.0.1:5432/'}},r);assert.equal(r.body.reachable,true);assert.equal(r.body.paymentVerification,false);assert.equal(r.body.state,'unverified');assert.equal(r.headers['Cache-Control'],'private, no-store, max-age=0');
  global.fetch=async()=>{throw Error('offline')};r=res();await health({method:'GET'},r);assert.equal(r.body.reachable,false);
  r=res();await health({method:'POST'},r);assert.equal(r.code,405);
  console.log('PASS gateway health is read-only and does not claim payment verification');
 }finally{global.fetch=original}
})().catch(e=>{console.error(e);process.exitCode=1});
