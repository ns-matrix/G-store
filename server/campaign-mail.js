const {campaignMessage}=require('../brand-studio');
async function sendCampaign(smtp,user,job){
 const {unsubscribe,...content}=campaignMessage(job);
 const result=await smtp.sendMail({...content,from:{name:'G-store',address:user},to:{address:job.email,name:''},
  messageId:'<'+job.id+'@g-store-bice.vercel.app>',
  headers:{'List-Unsubscribe':'<'+unsubscribe+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}});
 if(!result.accepted.length)throw Error('Email declined');
}
module.exports={sendCampaign};
