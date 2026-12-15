function randomInt(min,max){
  return min+Math.floor(Math.random()*(max-min))
}
function problem(){
  const op=randomInt(0,4)
  const a=randomInt(2,op<2?101:13), b=randomInt(2,op<2?101:21)
  return [[a,'+',b,a+b],[a+b,'−',b,a],[a,'×',b,a*b],[a*b,'÷',a,b]][op]
}

export function hostGame(code,duration=120000,countdown=3000){
  const room={code,members:[],phase:'lobby',until:0}
  function broadcast(room){
    const players=room.members.map(({id,name,score})=>({id,name,score}))
    for(const p of room.members){
      const q=room.phase==='play' ? (room.questions[p.score]??=problem()) : null
      p.send(JSON.stringify({players,code:room.code,phase:room.phase,you:p.id,
        left:room.until-Date.now(),question:q?.slice(0,3)}))
    }
  }
  function finish(room){
    room.phase='done'
    broadcast(room)
  }
  return p=>{
    let joined=false
    const error=message=>p.send(JSON.stringify({error:message}))
    p.on('data',raw=>{
      let m
      try{m=JSON.parse(raw)}catch{return}
      if(!m) return
      if(!joined){
        if(m.create && room.members.length) return error('Code in use. Try again.')
        if(!m.create && !room.members.length) return error('Room not found. Check your code.')
        const name=String(m.name??'').trim()
        if(!name || name.length>16) return error('Enter a name up to 16 characters.')
        if(room.phase!=='lobby') return error('This match has already started.')
        if(room.members.length>=8) return error('Room full. Try another code.')
        if(room.members.some(x=>x.name.toLowerCase()===name.toLowerCase())) return error('That name is taken.')
        joined=true
        p.id=Array.from({length:8},(_,i)=>i).find(i=>!room.members.some(x=>x.id===i))
        p.name=name
        p.score=0
        room.members.push(p)
      }else if(m.start && p===room.members[0] && room.members.length>=2 && ['lobby','done'].includes(room.phase)){
        room.members.forEach(x=>x.score=0)
        room.questions=[]
        room.phase='count'
        room.until=Date.now()+countdown
        room.timer=setTimeout(()=>{
          room.phase='play'
          room.until=Date.now()+duration
          room.timer=setTimeout(()=>finish(room),duration)
          broadcast(room)
        },countdown)
      }else if(room.phase==='play' && Date.now()<room.until && m.index===p.score && m.answer===room.questions[p.score][3]){
        p.score++
      }else return
      broadcast(room)
    })
    p.on('close',()=>{
      if(!joined) return
      room.members.splice(room.members.indexOf(p),1)
      if(!room.members.length){
        clearTimeout(room.timer)
        room.phase="lobby"
        return
      }
      if(room.members.length===1 && room.phase==="done"){
        clearTimeout(room.timer)
        room.phase='lobby'
        room.members[0].score=0
      }
      broadcast(room)
    })
  }
}
