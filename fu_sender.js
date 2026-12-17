const { chromium } = require('playwright');const fs=require('fs');
// Riyadh "today" (UTC+3), computed at start
const TODAY=new Date(Date.now()+3*3600e3).toISOString().slice(0,10);
const DAY_START_ISO=new Date(Date.parse(TODAY+'T00:00:00Z')-3*3600e3).toISOString().slice(0,19);
const END=Date.parse(TODAY+'T00:00:00Z')+21*3600e3; // next midnight Riyadh
const DAY_START=DAY_START_ISO;
const TPL_ID='e6229b29-e049-416c-bfd8-45aaf861798c', TPL_NAME='crm_fu', ME='b93687cd-ad3a-452c-a675-6d9f8199afea';
const LOG='fu.log', STATE='fu_state.json';
const log=(...a)=>fs.appendFileSync(LOG,new Date().toISOString()+' '+a.join(' ')+'\n');
const st=fs.existsSync(STATE)?JSON.parse(fs.readFileSync(STATE)):{done:{}};const save=()=>fs.writeFileSync(STATE,JSON.stringify(st,null,1));
function norm(ph){let d=String(ph||'').replace(/\D/g,'');if(d.startsWith('00'))d=d.slice(2);if(d.startsWith('9660'))d='966'+d.slice(4);if(d.startsWith('05')&&d.length===10)d='966'+d.slice(1);if(d.startsWith('5')&&d.length===9)d='966'+d;return /^9665\d{8}$/.test(d)?d:null;}
(async()=>{const b=await chromium.launch();
 const crm=await (await b.newContext({storageState:'state.json'})).newPage();let ca=null;crm.on('request',r=>{if(r.url().includes('/api/')&&r.headers().authorization)ca=r.headers().authorization;});
 await crm.goto('https://crm.wareed.com.sa/my-leads',{waitUntil:'networkidle'});
 const gp=await (await b.newContext({storageState:'gen_state.json'})).newPage();let gt=null;gp.on('request',r=>{const a=r.headers().authorization;if(a&&r.url().includes('api.mypurecloud.de'))gt=a;});
 await gp.goto('https://apps.mypurecloud.de/directory/#/home',{waitUntil:'networkidle',timeout:60000}).catch(()=>{});await gp.waitForTimeout(5000);
 const crmGet=u=>crm.evaluate(async([u,a])=>{const r=await fetch(u,{headers:a?{authorization:a}:{},credentials:'include'});return {s:r.status,j:await r.json().catch(()=>null)};},[u,ca]);const crmRelogin=async()=>{try{const tok=await crm.evaluate(async([u,pw])=>{const r=await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:u,password:pw})});if(r.status!==200)return null;const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t)localStorage.setItem('token',t);return t;},[process.env.U,process.env.P]);if(tok){ca='Bearer '+tok;return true;}}catch(e){log('CRM RELOGIN ERR',e.message)}return false;};
 const g=(m,u,body)=>gp.evaluate(async([m,u,t,body])=>{const r=await fetch('https://api.mypurecloud.de'+u,{method:m,headers:{authorization:t,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {s:r.status,j:await r.json().catch(()=>null)};},[m,u,gt,body]);
 const queue=(await g('GET','/api/v2/routing/queues/me?pageSize=100')).j.entities.find(x=>/Doctors/.test(x.name));
 log('STARTED queue',queue.name);
 const alreadyGot=async num=>{
   const now=new Date();const from=new Date(now-30*864e5).toISOString();
   const q={interval:from+'/'+new Date(+now+36e5).toISOString(),order:'desc',paging:{pageSize:50,pageNumber:1},segmentFilters:[{type:'and',predicates:[{dimension:'mediaType',value:'message'}]},{type:'or',predicates:[{dimension:'addressTo',value:num},{dimension:'addressFrom',value:num},{dimension:'addressTo',value:'+'+num},{dimension:'addressFrom',value:'+'+num}]}]};
   const r=await g('POST','/api/v2/analytics/conversations/details/query',q);if(r.s===401)throw new Error('GEN401');if(r.s>=300)throw new Error('history '+r.s);
   for(const c of r.j.conversations||[]){const cv=await g('GET','/api/v2/conversations/messages/'+c.conversationId);
     for(const pt of (cv.j&&cv.j.participants)||[]){if(pt.purpose==='customer')continue;for(const m of pt.messages||[]){const d=await g('GET',`/api/v2/conversations/messages/${c.conversationId}/messages/${m.messageId}`);
       const tpl=(((d.j||{}).normalizedMessage||{}).content||[]).map(x=>x.template&&x.template.id).filter(Boolean);if(tpl.includes(TPL_NAME))return c.conversationId;}}}
   return null;};
 const send=async num=>{
   const c=await g('POST','/api/v2/conversations/messages',{queueId:queue.id,toAddress:num,toAddressMessengerType:'whatsapp',useExistingConversation:true});if(c.s>=300)throw new Error('create '+c.s+' '+JSON.stringify(c.j).slice(0,150));
   let comm=null;for(let i=0;i<15&&!comm;i++){await gp.waitForTimeout(1000);const cv=(await g('GET','/api/v2/conversations/'+c.j.id)).j;const ag=(cv.participants||[]).find(x=>x.purpose==='agent'&&x.userId===ME&&!x.endTime);const m=ag&&(ag.messages||[]).find(x=>x.state==='connected');if(m)comm=m.id;}
   if(!comm)throw new Error('no agent comm in '+c.j.id);
   const s=await g('POST',`/api/v2/conversations/messages/${c.j.id}/communications/${comm}/messages`,{messagingTemplate:{responseId:TPL_ID,parameters:[]}});if(s.s>=300)throw new Error('send '+s.s+' '+JSON.stringify(s.j).slice(0,150));
   return {conv:c.j.id,msg:s.j.id};};
 while(Date.now()<END){
  try{
   await crmRelogin();const r=await crmGet('/api/leads/mine?page=1&limit=100&status=no_answer');if(r.s===401){if(!(await crmRelogin())){log('CRM AUTH EXPIRED');process.exit(3);}}
   const cands=r.j.leads.filter(x=>x.status==='no_answer'&&(x.updated_at||'')>=DAY_START&&(!st.done[x.id]||(/^skip:active/.test(st.done[x.id].result||'')&&(st.done[x.id].at||'')<DAY_START)||(st.done[x.id].result==='wait:active-conversation'&&Date.now()>st.done[x.id].retryAt&&(st.done[x.id].tries||0)<6)));
   for(const x of cands){const num=norm(x.phone_number);const rec={name:x.full_name,phone:x.phone_number,num,updated:x.updated_at,at:new Date().toISOString()};
     if(!num){rec.result='skip:bad-number';}
     else if(Object.values(st.done).some(d=>d.num===num&&d.result==='sent')){rec.result='skip:sent-this-session';}
     else{try{const had=await alreadyGot(num);if(had){rec.result='skip:already-got-crm_fu';rec.conv=had;}else{const s=await send(num);rec.result='sent';Object.assign(rec,s);await gp.waitForTimeout(3000);}}
       catch(e){if(/GEN401/.test(e.message))throw e;if(/active\.conversation|already in progress/.test(e.message)){rec.result='skip:active-conversation';}else{rec.result='error';rec.err=e.message.slice(0,200);}}}
     st.done[x.id]=rec;save();log(rec.result,x.id,x.full_name,num||x.phone_number);}
  }catch(e){log('ERR',e.message);if(/GEN401/.test(e.message)){log('GENESYS AUTH EXPIRED');process.exit(4);}}
  await crm.waitForTimeout(30000);}
 log('END OF DAY');await b.close();})();
