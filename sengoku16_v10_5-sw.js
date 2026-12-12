'use strict';

self.addEventListener('push',event=>{
 let message;
 try{message=event.data.json();}catch{return;}
 if(typeof message.title!=='string'||typeof message.body!=='string')return;
 event.waitUntil(self.registration.showNotification(message.title,{
  body:message.body,
  tag:typeof message.tag==='string'?message.tag:'sengoku16-turn',
  icon:'./sengoku16_v10_5_icon192.png',
  renotify:false,
 }));
});

self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const game=new URL('./sengoku16_online_v10_5_GAME.html',self.registration.scope);
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=windows.find(client=>new URL(client.url).pathname===game.pathname);
  if(existing)return existing.focus();
  return self.clients.openWindow(game.href);
 })());
});
