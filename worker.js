import {DurableObject} from 'cloudflare:workers'
import {hostGame} from './game.js'

export default {
  fetch(request,env){
    const url=new URL(request.url)
    const code=url.pathname.match(/^\/room\/([A-Z]{5})$/)?.[1]
    if(!code || request.headers.get('Upgrade')!=='websocket') return new Response(null,{status:404})
    const origin=request.headers.get('Origin')
    if(origin && origin!==url.origin) return new Response(null,{status:403})
    return env.ROOMS.getByName(code).fetch(request)
  }
}

export class Room extends DurableObject {
  fetch(request){
    const [client,socket]=Object.values(new WebSocketPair())
    socket.accept()
    this.add??=hostGame(new URL(request.url).pathname.split('/').pop())
    this.add({
      disconnect(reason='Reconnected'){if(socket.readyState===1) socket.close(1000,reason)},
      send(data){if(socket.readyState===1) socket.send(data)},
      on(event,fn){
        if(event==='data') socket.addEventListener('message',e=>{
          if(typeof e.data==='string' && e.data.length<512) fn(e.data)
          else socket.close(1009,'Invalid message')
        })
        else socket.addEventListener(event,fn)
      }
    })
    return new Response(null,{status:101,webSocket:client})
  }
}
