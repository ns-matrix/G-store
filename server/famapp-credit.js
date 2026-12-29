// Only called with original MIME messages read directly from the merchant's Gmail inbox.
const {simpleParser}=require('mailparser');
const {createHash}=require('node:crypto');
const paise=s=>{
 const m=/^([0-9]{1,9})(?:\.([0-9]{1,2}))?$/.exec(s.replace(/,/g,''));
 return m?Number(m[1])*100+Number((m[2]||'').padEnd(2,'0')):0;
};
async function credit(source,received,user,now=Date.now()){
 if(!Buffer.isBuffer(source)||source.length>350000)return null;
 const mail=await simpleParser(source,{skipHtmlToText:true,skipTextToHtml:true,skipImageLinks:true});
 const lines=k=>mail.headerLines.filter(h=>h.key===k).map(h=>h.line.replace(/\r?\n\s+/g,' '));
 if(['from','to','date','subject','message-id'].some(k=>lines(k).length!==1)||mail.attachments.length)return null;
 const auth=lines('authentication-results');
 if(auth.length!==1||!/^authentication-results:\s*mx\.google\.com;/i.test(auth[0])||
    !/;\s*dkim=pass\b[^;]*\bheader\.i=@famapp\.in(?=\s|;|$)/i.test(auth[0])||
    !/;\s*dmarc=pass\b[^;]*\bheader\.from=famapp\.in(?=\s|;|$)/i.test(auth[0]))return null;
 if(!lines('received').some(s=>/\bby mx\.google\.com\b/i.test(s)))return null;
 if(mail.from?.value?.length!==1||mail.from.value[0].address?.toLowerCase()!=='no-reply@famapp.in'||
    mail.to?.value?.length!==1||mail.to.value[0].address?.toLowerCase()!==user.toLowerCase())return null;
 const stamp=mail.date?.getTime(), arrival=+new Date(received);
 if(!Number.isFinite(stamp)||!Number.isFinite(arrival)||Math.abs(stamp-arrival)>600000||stamp>now+60000||stamp<now-86400000)return null;
 const sub=/^You received ₹([\d,.]+) in your FamX account$/i.exec(mail.subject||'');
 const plain=(mail.text||'').replace(/\s+/g,' ').trim();
 const body=/^Hey .{1,160}?\sYou have successfully received ₹([\d,.]+) from .{1,180}? Transaction id (FMPI[\da-f-]{8,64})\. Your updated balance is ₹[\d,.]+\. UTR:\s*(\d{12})\./i.exec(plain);
 if(!sub||!body||!paise(sub[1])||paise(sub[1])!==paise(body[1])||(plain.match(/UTR\s*:/gi)||[]).length!==1)return null;
 return {utr:body[3],amount:paise(body[1]),at:new Date(stamp).toISOString(),receipt:createHash('sha256').update(body[2]).digest('hex')};
}
async function readCredits(user,pass,refs){
 const {ImapFlow}=require('imapflow');
 const box=new ImapFlow({host:'imap.gmail.com',port:993,secure:true,auth:{user,pass},logger:false,disableAutoIdle:true,connectionTimeout:7000,greetingTimeout:5000,socketTimeout:10000});
 box.on('error',()=>{}); // ImapFlow can also emit a socket error after a rejected command.
 const out=[];
 try{
  await box.connect();
  await box.mailboxOpen('INBOX',{readOnly:true});
  if(refs.length){
   const ids=await box.search({from:'no-reply@famapp.in',subject:'You received',since:new Date(Date.now()-2*86400000),smaller:350000},{uid:true});
   if(ids?.length)for await(const msg of box.fetch(ids.slice(-60),{source:true,internalDate:true},{uid:true})){
    const c=await credit(msg.source,msg.internalDate,user);
    if(c&&refs.includes(c.utr))out.push(c);
   }
  }
 }finally{box.close()}
 return out;
}
module.exports={credit,readCredits};
