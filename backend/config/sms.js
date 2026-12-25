// Simulated SMS: messages are written to sms-outbox.log instead of a paid gateway
const fs=require('node:fs'),path=require('node:path');
const {data}=require('./settings');
module.exports=(to,text)=>{if(to)fs.appendFileSync(path.join(data,'sms-outbox.log'),`${new Date().toISOString()} | ${to} | ${text}\n`)};
