// Public Supabase settings only. Never put a service-role or secret key here.
const GSTORE_CONFIG = Object.freeze({
  url: "https://usxrunyyvgvlvcfjgoyq.supabase.co",
  key: "sb_publishable_a8R7REIE-JY4Qms7AKFBuQ_b6AN-v6G",
  origin: "https://g-store-bice.vercel.app"
});

if(typeof module!=='undefined'&&module.exports)module.exports=GSTORE_CONFIG;else window.GSTORE_CONFIG=GSTORE_CONFIG;
