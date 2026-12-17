// Closes crm_fu WhatsApp conversations where the customer has not replied within WAIT_MIN (default 15) minutes of the template.
const { chromium } = require('playwright');const fs=require('fs');
const ME='b93687cd-ad3a-452c-a675-6d9f8199afea', WAIT=(+process.env.WAIT_MIN||15)*60000, STATE='fu_state.json', CST='closer_state.json', LOG='closer.log';
const TODAY=new Date(Date.now()+3*3600e3).toISOString().slice(0,10);const DAY_START=new Date(Date.parse(TODAY+'T00:00:00Z')-3*3600e3).toISOString();
const log=(...a)=>fs.appendFileSync(LOG,new Date().toISOString()+' '+a.join(' ')+'\n');
const cs=fs.existsSync(CST)?JSON.parse(fs.readFileSync(CST)):{};const save=()=>fs.writeFileSync(CST,JSON.stringify(cs,null,1));
(async()=>{const b=await chromium.launch();const gp=await (await b.newContext({storageState:'gen_state.json'})).newPage();let gt=null;gp.on('request',r=>{const a=r.headers().authorization;if(a&&r.url().includes('api.mypurecloud.de'))gt=a;});
 await gp.goto('https://apps.mypurecloud.de/directory/#/home',{waitUntil:'networkidle',timeout:60000}).catch(()=>{});await gp.waitForTimeout(5000);
 const g=(m,u,body)=>gp.evaluate(async([m,u,t,body])=>{const r=await fetch('https://api.mypurecloud.de'+u,{method:m,headers:{authorization:t,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {s:r.status,j:await r.json().catch(()=>null)};},[m,u,gt,body]);
 log('STARTED wait',WAIT/60000,'min');
 while(true){try{
  const st=JSON.parse(fs.readFileSync(STATE)).done;
  for(const [lid,r] of Object.entries(st)){
   if(r.result!=='sent'||!r.conv||(r.at||'')<DAY_START||cs[r.conv])continue;
   if(Date.now()-Date.parse(r.at)<WAIT)continue;
   const cv=await g('GET','/api/v2/conversations/messages/'+r.conv);if(cv.s===401){log('GENESYS AUTH EXPIRED');process.exit(4);}if(cv.s>=300){log('ERR get',cv.s,r.conv);continue;}
   const ag=(cv.j.participants||[]).filter(p=>p.purpose==='agent'&&p.user&&p.user.id===ME&&!p.endTime).pop();
   if(!ag){if(process.env.DRY){console.log('DRY closed already',lid,r.name);continue;}cs[r.conv]={res:'already-closed',lid,at:new Date().toISOString()};save();log('already-closed',lid,r.name);continue;}
   let replied=false;
   const allMsgs=(cv.j.participants||[]).flatMap(p=>p.messages||[]);for(const m of allMsgs){if(m.messageId===r.msg)continue;const d=await g('GET',`/api/v2/conversations/messages/${r.conv}/messages/${m.messageId}`);if(d.j&&d.j.direction==='inbound'){replied=true;break;}}
   if(process.env.DRY){console.log('DRY',lid,r.name,'msgs',allMsgs.length,'replied',replied);continue;}if(replied){cs[r.conv]={res:'replied-left-open',lid,at:new Date().toISOString()};save();log('replied-left-open',lid,r.name);continue;}
   const p=await g('PATCH',`/api/v2/conversations/messages/${r.conv}/participants/${ag.id}`,{state:'disconnected'});
   cs[r.conv]={res:p.s<300?'closed':'close-failed '+p.s,lid,at:new Date().toISOString()};save();log(cs[r.conv].res,lid,r.name,p.s<300?'':JSON.stringify(p.j).slice(0,150));
  }}catch(e){log('ERR',e.message.slice(0,200));}
  if(process.env.DRY)process.exit(0);await gp.waitForTimeout(60000);}
})();
