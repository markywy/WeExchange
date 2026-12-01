const BASE='http://127.0.0.1:8080';
(async()=>{
  const sid='202'+String(Math.floor(Math.random()*900+100))+'1'+String(Math.floor(Math.random()*9000+1000));
  const r=await fetch(BASE+'/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Presence Test',sid,pin:'1234'})});
  const cookie=r.headers.getSetCookie()[0].split(';')[0];
  const s=await fetch(BASE+'/api/events',{headers:{cookie}});
  const reader=s.body.getReader();
  (async()=>{while(true){const {done}=await reader.read(); if(done)break;}})();
  await new Promise(r=>setTimeout(r,300));
  const w=await fetch(BASE+'/api/wall').then(r=>r.json());
  console.log('online with 1 logged-in viewer =', w.online);
  const me=await fetch(BASE+'/api/users?active=1',{headers:{cookie}}).then(r=>r.json());
  console.log('active users =', me.total, me.users.map(u=>u.name).join(','));
  process.exit(0);
})();
