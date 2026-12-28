// Serve the homepage through the same renderer as /shop. Keep index.html
// available to the function and to local static preview servers.
const fs=require('node:fs');
fs.mkdirSync('public',{recursive:true});
for(const file of fs.readdirSync('.')){
 if(file==='assets'||/\.(?:js|css|ico|webmanifest)$/.test(file)||['robots.txt','llms.txt'].includes(file))
   fs.cpSync(file,'public/'+file,{recursive:true});
}
