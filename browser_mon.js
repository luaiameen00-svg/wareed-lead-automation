const { chromium } = require('playwright');const fs=require('fs');const LOG='browser_mon.log';
function lab(u){if(!u)return'';let n=String(u).split('?')[0].split('#')[0].replace(/^https?:\/\/[^/]+/,'').replace(/^\/+|\/+$/g,'');n=n&&n.replace(/^.*\//,'');if(!n)return'';try{if(n.includes('%'))n=decodeURIComponent(n)}catch{}return n.replace(/-+/g,' ').trim();}
const log=(...a)=>fs.appendFileSync(LOG,new Date().toISOString()+' '+a.join(' ')+'\n');
const TODAY=new Date(Date.now()+3*3600e3).toISOString().slice(0,10);
(async()=>{const b=await chromium.launch();const p=await (await b.newContext({storageState:'state.json'})).newPage();
let a=null;p.on('request',r=>{if(r.url().includes('/api/')&&r.headers().authorization)a=r.headers().authorization;});
const get=u=>p.evaluate(async([u,a])=>{const r=await fetch(u,{headers:a?{authorization:a}:{},credentials:'include'});return {s:r.status,j:await r.json().catch(()=>null)};},[u,a]);const relogin=async()=>{try{const tok=await p.evaluate(async([u,pw])=>{const r=await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:u,password:pw})});if(r.status!==200)return null;const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t)localStorage.setItem('token',t);return t;},[process.env.U,process.env.P]);if(tok){a='Bearer '+tok;return true;}}catch(e){log('RELOGIN ERR',e.message)}return false;};
const seen=new Set();
async function check(d,tries){
  await relogin();const m=await get('/api/leads/mine?page=1&limit=50');if(m.s===401){if(!(await relogin()))process.exit(3);}
  const mine=(m.j.leads||[]).find(x=>x.id===d.id);
  if(mine){const lag=(Date.parse(mine.assigned_at)-Date.parse(d.created_at))/1000;log('RESULT',d.id,'MINE lag',lag.toFixed(2)+'s',lab(d.url),'|',d.full_name);return;}
  const av=await get(`/api/leads/available?page=1&limit=100&date_from=${TODAY}&date_to=${TODAY}`);const tp=av.j.totalPages||1;
  const last=tp>1?(await get(`/api/leads/available?page=${tp}&limit=100&date_from=${TODAY}&date_to=${TODAY}`)).j.leads:av.j.leads;
  const still=(last||[]).some(x=>x.id===d.id);
  if(still&&tries<3){setTimeout(()=>check(d,tries+1),10000);return;}
  log('RESULT',d.id,still?'STILL_AVAILABLE (browser did not take it)':'TAKEN_BY_OTHER',lab(d.url),'|',d.full_name);
}
const onFrame=s=>{for(const part of String(s).split('\x1e')){const mm=part.match(/^\d*42(?:\/[^,]*,)?(\[.*\])$/s);if(!mm)continue;try{const [ev,d]=JSON.parse(mm[1]);if(ev!=='lead:new'||!d||!d.id||seen.has(d.id))continue;seen.add(d.id);const l=lab(d.url);
  if(!l||/inbody/i.test(l))continue;if(Date.now()-Date.parse(d.created_at)>120e3){continue;}if(d.agent_id){log('EVENT',d.id,'already assigned at event',l);continue;}
  log('HQ',d.id,l,'|',d.full_name,'created',d.created_at);setTimeout(()=>check(d,0),3000);}catch{}}};
p.on('websocket',ws=>ws.on('framereceived',f=>onFrame(f.payload)));
p.on('response',async r=>{if(r.url().includes('/socket.io/')&&r.request().method()==='GET'){try{onFrame(await r.text())}catch{}}});
await p.goto('https://crm.wareed.com.sa/',{waitUntil:'networkidle'});await relogin();await p.reload({waitUntil:'networkidle'}).catch(()=>{});log('MON START (observe only, no claiming)');
while(true){await p.waitForTimeout(60000);await relogin();if(!p.url().includes('crm.wareed'))await p.goto('https://crm.wareed.com.sa/',{waitUntil:'networkidle'});}
})();
