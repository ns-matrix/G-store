// Read-only configuration readiness; never send mail or expose credentials.
module.exports=(req,res)=>{res.setHeader('Cache-Control','no-store');if(req.method!=='GET')return res.status(405).end();return res.status(200).json({configured:Boolean(process.env.GMAIL_USER&&process.env.GMAIL_APP_PASSWORD?.trim()),verified:false});};
