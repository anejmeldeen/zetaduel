// The build embeds the public, self-contained page. Player data stays in the tab.
// This map is deliberately ephemeral. An unknown tab gets the normal network page.
const playing=new Map()
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('message',event=>{
  if(event.data?.type!=='solo') return
  const now=Date.now()
  for(const [id,expires] of playing) if(expires<=now) playing.delete(id)
  if(event.data.active) playing.set(event.source.id,now+45000)
  else playing.delete(event.source.id)
})
self.addEventListener('fetch',event=>{
  const {request}=event
  if(request.mode!=='navigate' || request.cache!=='no-cache' || request.method!=='GET') return
  if(new URL(request.url).pathname!=='/') return
  const id=event.replacesClientId || event.clientId
  if(!(playing.get(id)>Date.now())) return
  playing.delete(id)
  event.respondWith(new Response(page,{headers:{'Content-Type':'text/html; charset=utf-8'}}))
})
