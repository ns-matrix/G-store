// Keep index.html for the server renderer. Publish only current brand downloads.
// Retain old email images because previously delivered messages still use them.
const fs=require('node:fs');
fs.mkdirSync('public',{recursive:true});
for(const file of fs.readdirSync('.')){
 if(file==='assets'||/\.(?:js|css|ico|webmanifest)$/.test(file)||['tracking.html','robots.txt','llms.txt','parcel-tracking.html'].includes(file))
   fs.cpSync(file,'public/'+file,{recursive:true});
}
for(const dir of ['public/assets/brand','public/assets/brand/kit','public/assets/fonts']){
 for(const file of fs.readdirSync(dir)){
  if(/^(giftoori-|snehfetti[.-]|stationery-mockup\.)/.test(file)&&!file.includes('-mail')) fs.rmSync(dir+'/'+file);
 }
}

for(const file of ['about.html','legal.html','licenses.html','copyright.html','assets/cutouts','assets/heartcraft-film.webm','assets/heartcraft-film-poster.webp']){
 fs.rmSync('public/'+file,{force:true,recursive:true});
}
