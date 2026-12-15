function randomInt(min,max){
  return min+Math.floor(Math.random()*(max-min))
}
export const defaults={ops:[0,1,2,3],ranges:[[2,100,2,100],[2,12,2,100]],shared:false,seconds:120}

export function valid(config){
  const {ops,ranges,seconds}=config||{}
  return typeof config?.shared==="boolean" && Array.isArray(ops) && ops.length>0 && ops.length<=4 &&
    new Set(ops).size===ops.length && ops.every(op=>[0,1,2,3].includes(op)) &&
    Array.isArray(ranges) && ranges.length===2 && ranges.every((r,i)=>
      Array.isArray(r) && r.length===4 &&
      r.every(n=>Number.isInteger(n) && n>=0 && n<=999) &&
      r[0]<=r[1] && r[2]<=r[3] && !(i===1 && ops.includes(3) && r[1]===0)) &&
    [30,60,120,180,300,600].includes(seconds)
}

export function problem({ops,ranges}){
  const op=ops[randomInt(0,ops.length)]
  const [lo,hi,min,max]=ranges[op<2?0:1]
  const a=randomInt(op===3?Math.max(1,lo):lo,hi+1)
  const b=randomInt(min,max+1)
  return [[a,'+',b,a+b],[a+b,'−',b,a],[a,'×',b,a*b],[a*b,'÷',a,b]][op]
}

export function hostGame(code,duration=null,countdown=3000){
  const room={code,members:[],phase:'lobby',until:0}
  function canStart(){
    return room.phase==='lobby' && room.members.length>=2 &&
      room.members.every((p,index)=>!p.offline && (index===0 || p.ready))
  }
  function next(p){
    if(!room.config.shared) return problem(room.config)
    return room.deck[p.score]??=problem(room.config)
  }
  function broadcast(room){
    const players=room.members.map(({id,name,score,offline,ready})=>({id,name,score,offline,ready}))
    for(const p of room.members){
      if(p.offline) continue
      const q=room.phase==='play' ? (p.question??=next(p)) : null
      p.send(JSON.stringify({players,code:room.code,phase:room.phase,you:p.id,token:p.token,
        canStart:canStart(),config:room.config,left:room.until-Date.now(),question:q?.slice(0,3)}))
    }
  }
  function finish(room){
    room.phase='done'
    broadcast(room)
  }
  return p=>{
    p.ready=false
    let joined=false
    const error=message=>p.send(JSON.stringify({error:message}))
    p.on('data',raw=>{
      let m
      try{m=JSON.parse(raw)}catch{return}
      if(!m) return
      if(!joined && m.resume){
        const index=room.members.findIndex(x=>x.token===m.resume)
        if(index<0) return error('Your seat expired. Join a new room.')
        const old=room.members[index]
        clearTimeout(old.expiry)
        const {id,name,score,question,token}=old
        Object.assign(p,{id,name,score,question,token})
        room.members[index]=p
        joined=true
        old.disconnect?.()
      }else if(!joined){
        if(m.create && room.members.length) return error('Code in use. Try again.')
        if(!m.create && !room.members.length) return error('Room not found. Check your code.')
        const name=String(m.name??'').trim()
        if(!name || name.length>16) return error('Enter a name up to 16 characters.')
        if(room.phase!=='lobby') return error('This match has already started.')
        if(room.members.length>=8) return error('Room full. Try another code.')
        if(room.members.some(x=>x.name.toLowerCase()===name.toLowerCase())) return error('That name is taken.')
        if(m.create){
          room.config=defaults
          if(!valid(room.config)) return error('Check your game settings.')
        }
        joined=true
        p.id=Array.from({length:8},(_,i)=>i).find(i=>!room.members.some(x=>x.id===i))
        p.token=crypto.randomUUID()
        p.name=name
        p.score=0
        room.members.push(p)
      }else if(!room.members.includes(p)) return
      else if(m.exit && room.phase==='lobby'){
        remove()
        return
      }else if(m.continue && room.phase==='done'){
        room.phase='lobby'
        room.members.forEach(x=>x.score=0)
      }else if(typeof m.ready==='boolean' && room.phase==='lobby' && p!==room.members[0]){
        p.ready=m.ready
      }else if(m.config && p===room.members[0] && room.phase==='lobby'){
        if(!valid(m.config)) return
        const previous=room.config
        if(previous.seconds===m.config.seconds && previous.shared===m.config.shared &&
          JSON.stringify(previous.ops)===JSON.stringify(m.config.ops) &&
          JSON.stringify(previous.ranges)===JSON.stringify(m.config.ranges)) return
        room.config=m.config
        room.members.forEach(x=>x.ready=false)
      }else if(m.start && p===room.members[0] && canStart()){
        room.members.forEach(x=>{x.score=0; x.question=null; x.ready=false})
        room.deck=[]
        room.phase='count'
        room.until=Date.now()+countdown
        room.timer=setTimeout(()=>{
          room.phase='play'
          const ms=duration??room.config.seconds*1000
          room.until=Date.now()+ms
          room.timer=setTimeout(()=>finish(room),ms)
          broadcast(room)
        },countdown)
      }else if(room.phase==='play' && Date.now()<room.until && m.index===p.score && m.answer===p.question[3]){
        p.score++
        p.question=null
      }else return
      broadcast(room)
    })
    p.on('close',()=>{
      if(!joined || !room.members.includes(p)) return
      p.offline=true
      p.ready=false
      p.expiry=setTimeout(remove,30000)
      broadcast(room)
    })
    function remove(){
      if(!room.members.includes(p)) return
      joined=false
      room.members.splice(room.members.indexOf(p),1)
      if(!room.members.length){
        clearTimeout(room.timer)
        room.phase="lobby"
        return
      }
      room.members[0].ready=false
      broadcast(room)
    }
  }
}
