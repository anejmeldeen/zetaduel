import {matches} from './docs/answers.js'
import {problem,soloProblem} from './docs/problems.js'
export {problem}

const abilities=['time','multiply','shield','rush','siphon']
function randomInt(min,max){
  return min+Math.floor(Math.random()*(max-min))
}
export const defaults={mode:'classic',abilities:false,ops:[0,1,2,3],ranges:[[2,100,2,100],[2,12,2,100]],shared:false,seconds:120}

export function valid(config){
  const {ops,ranges,seconds}=config||{}
  return ['classic','relay','survival','primes'].includes(config?.mode) &&
    typeof config.abilities==='boolean' && typeof config.shared==="boolean" && Array.isArray(ops) && ops.length>0 && ops.length<=4 &&
    new Set(ops).size===ops.length && ops.every(op=>[0,1,2,3].includes(op)) &&
    Array.isArray(ranges) && ranges.length===2 && ranges.every((r,i)=>
      Array.isArray(r) && r.length===4 &&
      r.every(n=>Number.isInteger(n) && n>=0 && n<=999) &&
      r[0]<=r[1] && r[2]<=r[3] && !(i===1 && ops.includes(3) && r[1]===0)) &&
    [30,60,120,180,300,600].includes(seconds)
}

export function hostGame(code,duration=null,countdown=3000){
  const room={code,members:[],phase:'lobby',until:0,nextSeat:1}
  function availableColor(color){
    return Number.isInteger(color) && color>=0 && color<8 && !room.members.some(p=>p.color===color)
  }
  function canStart(){
    const enough=room.members.length>=2 || ['classic','primes'].includes(room.config.mode)
    return room.phase==='lobby' && enough &&
      room.members.every((p,index)=>!p.offline && (index===0 || p.ready))
  }
  function reset(p){
    Object.assign(p,{score:0,index:0,position:0,ahead:null,question:null,queue:[],source:null,until:0,
      waiting:false,out:false,spent:false,effectUntil:0,charges:0,ready:false,streak:[],target:0})
  }
  function lobby(){
    clearTimeout(room.timer)
    room.phase='lobby'
    room.solo=false
    room.members.forEach(reset)
    room.notice=null
    room.winners=[]
  }
  function participants(){
    return room.members.filter(p=>!p.waiting)
  }
  function deckAt(index){
    if(room.solo) return soloProblem(room.config,room.roundId,index)
    return room.deck[index]??=problem(room.config)
  }
  function next(p){
    const incoming=p.queue.shift()
    p.source=incoming?.source??null
    if(incoming) return incoming.problem
    if(room.solo || room.config.shared) return deckAt(p.position)
    const question=p.ahead??problem(room.config)
    p.ahead=null
    return question
  }
  function preview(p){
    const incoming=p.queue[0]
    if(incoming) return {question:incoming.problem.slice(0,3),source:incoming.source}
    // Challenges and bonus points do not advance the shared sequence.
    const index=p.position+(p.source?0:1)
    const question=room.solo || room.config.shared
      ? deckAt(index)
      : (p.ahead??=problem(room.config))
    return {question:question.slice(0,3),source:null}
  }
  function survival(){
    return room.config.mode==='survival'
  }
  function broadcast(){
    const now=Date.now()
    const live=room.phase==='play'
    const watch={}
    if(live){
      for(const player of participants()){
        if(player.out) continue
        player.question??=next(player)
        watch[player.id]=player.question.slice(0,3)
      }
    }
    const players=room.members.map(({id,seat,color,name,score,offline,ready,out,until,ability,effectUntil,waiting})=>({
      id,seat,color,name,score,offline,ready,out,waiting,left:Math.max(0,until-now),
      effect:!out && effectUntil>now?{ability,left:effectUntil-now}:undefined
    }))
    for(const p of room.members){
      if(p.offline) continue
      const playing=live && !p.waiting && !p.out
      p.send(JSON.stringify({players,code:room.code,phase:room.phase,you:p.id,token:p.token,
        canStart:canStart(),config:room.config,left:Math.max(0,(room.phase==='count'?room.until:p.until)-now),
        streak:p.streak.map(t=>t+5000-now).filter(ms=>ms>0),
        solo:room.solo && !p.waiting,roundId:room.roundId,question:watch[p.id]??null,
        restart:playing && room.solo && p.index===0?{
          roundId:room.restart.roundId,questions:room.restart.questions.map(q=>q.slice(0,3))
        }:undefined,
        watch:p.waiting?watch:undefined,index:p.index,ability:p.ability,spent:p.spent,
        preview:playing?preview(p):null,effectLeft:Math.max(0,p.effectUntil-now),charges:p.charges,
        source:p.source,pending:p.queue.length,notice:room.notice,winners:room.winners}))
    }
  }
  function notice(text){
    room.notice={text,at:Date.now()}
  }
  // Recompute the next expiry whenever an answer or ability changes a clock.
  function advance(){
    if(room.phase==='lobby') return
    const roster=participants()
    if(!roster.length) return lobby()
    if(room.phase!=='play') return
    clearTimeout(room.timer)
    const now=Date.now()
    const active=roster.filter(p=>!p.out)
    for(const p of active) if(p.until<=now) p.out=true
    const alive=active.filter(p=>!p.out)
    if(alive.length<=(survival()?1:0)){
      room.phase='done'
      const finalists=survival()?(alive.length?alive:active):roster
      const best=Math.max(...finalists.map(p=>p.score))
      room.winners=finalists.filter(p=>p.score===best).map(p=>p.id)
      return
    }
    room.timer=setTimeout(()=>{
      advance()
      broadcast()
    },Math.min(...alive.map(p=>p.until))-now)
  }
  function beginPlay(elapsed=0){
    room.phase='play'
    const now=Date.now()
    room.limit=now+(duration??room.config.seconds*1000)-elapsed
    for(const p of participants()) p.until=survival()?Math.min(room.limit,now+15000):room.limit
    advance()
  }
  function start(opening,elapsed=0){
    clearTimeout(room.timer)
    const players=participants()
    room.solo=players.length===1
    room.roundId=opening?.roundId??crypto.randomUUID()
    players.forEach(reset)
    room.deck=[]
    room.winners=[]
    room.notice=null
    if(room.solo){
      // Prepare the next reload while connected. Only visible operands leave the room.
      const roundId=crypto.randomUUID()
      room.restart={roundId,questions:Array.from({length:12},(_,i)=>soloProblem(room.config,roundId,i))}
      return beginPlay(elapsed)
    }
    room.phase='count'
    room.until=Date.now()+countdown
    room.timer=setTimeout(()=>{
      beginPlay()
      broadcast()
    },countdown)
  }
  function opponents(p){
    const i=room.members.indexOf(p)
    return [...room.members.slice(i+1),...room.members.slice(0,i)].filter(other=>!other.waiting && !other.out)
  }
  function shielded(p,now){
    return p.ability==='shield' && p.effectUntil>now
  }
  function useAbility(p){
    if(room.solo || !room.config.abilities || p.spent) return false
    if(p.ability==='time'){
      const until=Math.min(p.until+10000,survival()?room.limit:Infinity)
      if(until===p.until) return false
      notice(p.name+' +'+Math.ceil((until-p.until)/1000)+'s')
      p.until=until
    }else if(p.ability==='shield'){
      p.effectUntil=Date.now()+15000
      notice(p.name+' raised a shield')
    }else if(p.ability==='rush'){
      p.effectUntil=Date.now()+12000
      p.charges=3
      notice(p.name+' started Rush')
    }else{
      const now=Date.now()
      const targets=opponents(p).filter(other=>!shielded(other,now) && other.until>now)
      if(!targets.length) return false
      if(p.ability==='multiply'){
        const a=randomInt(13,100), b=randomInt(13,100)
        for(const other of targets){
          other.queue.unshift({problem:[a,'×',b,a*b],source:p.name})
        }
        notice(p.name+' used Multiply!')
      }else if(p.ability==='siphon'){
        const leader=targets.sort((a,b)=>survival()?b.until-a.until:b.score-a.score)[0]
        // Steal whole seconds only. Never knock a rival out with a button.
        const roomLeft=survival()?room.limit-p.until:Infinity
        const seconds=Math.floor(Math.min(5000,leader.until-now-1000,roomLeft)/1000)
        if(seconds<1) return false
        leader.until-=seconds*1000
        p.until+=seconds*1000
        notice(p.name+' took '+seconds+'s from '+leader.name)
      }else return false
    }
    p.spent=true
    return true
  }
  function solve(p){
    const solved=p.question
    p.index++
    p.question=null
    // An incoming challenge is a detour. Never send it back or skip a shared problem.
    if(p.source){
      p.source=null
      notice(p.name+' cleared a challenge')
      return
    }
    const now=Date.now()
    const rush=p.ability==='rush' && p.charges>0 && p.effectUntil>now
    if(rush && --p.charges===0) p.effectUntil=0
    p.position++
    p.score+=rush && !survival()?2:1
    const targets=opponents(p)
    const rival=targets.length?targets[p.target++ % targets.length]:null
    const blocked=rival && shielded(rival,now)
    if(blocked) notice(rival.name+' blocked '+p.name)
    if(room.config.mode==='relay' && rival && !blocked && rival.queue.length<2){
      rival.queue.push({problem:solved,source:p.name})
      notice(p.name+' → '+rival.name)
    }
    if(survival()){
      const gain=Math.min(room.limit-p.until,rush?6000:2000)
      p.until+=gain
      p.streak=p.streak.filter(t=>now-t<=5000)
      p.streak.push(now)
      const combo=p.streak.length===3
      if(combo) p.streak=[]
      if(rival && !blocked){
        const hit=combo?4:1
        rival.until=Math.max(now,rival.until-hit*1000)
        notice((combo?'Triple! ':'')+p.name+(gain?' +'+Math.ceil(gain/1000)+'s':'')+' · '+rival.name+' −'+hit+'s')
      }
    }
  }
  return p=>{
    reset(p)
    p.ability="time"
    let joined=false
    const error=message=>p.send(JSON.stringify({error:message}))
    p.on('data',raw=>{
      let m
      try{m=JSON.parse(raw)}catch{return}
      if(!m) return
      if(!joined && m.resume){
        const index=room.members.findIndex(x=>x.token===m.resume)
        if(index<0) return error('Your seat expired. Join again with the room code.')
        const old=room.members[index]
        // A transport retry may only reconnect to its existing attempt.
        if(m.keepSolo && (!room.solo || old.waiting || m.keepSolo!==room.roundId)){
          return error('This solo round is no longer in the room.')
        }
        clearTimeout(old.expiry)
        for(const key of ['id','seat','color','name','score','question','token','queue','source','index',
          'ability','spent','until','out','streak','target','position','ahead','effectUntil','charges','waiting']) p[key]=old[key]
        room.members[index]=p
        joined=true
        old.disconnect?.()
        // The clock can expire while the solo player's page is reloading.
        const restart=m.restartSolo===room.roundId
        if(!m.keepSolo && room.solo && !p.waiting && (room.phase==='play' || (room.phase==='done' && restart))){
          const elapsed=Number.isInteger(m.elapsed)?Math.max(0,Math.min(15000,m.elapsed)):0
          // Another refresh before the first reply can request the same opening twice.
          if(room.phase==='play' && m.opening===room.roundId && p.index===0) beginPlay(elapsed)
          else start(restart?room.restart:undefined,restart?elapsed:0)
        }
      }else if(!joined){
        if(m.create && room.members.length) return error('Code in use. Try again.')
        if(!m.create && !room.members.length) return error('Room not found. Check your code.')
        const name=String(m.name??'').trim()
        if(!name || name.length>16) return error('Enter a name up to 16 characters.')
        p.waiting=room.phase!=='lobby'
        if(room.members.length>=8) return error('Room full. Try another code.')
        const existing=room.members.find(x=>x.name.toLowerCase()===name.toLowerCase())
        if(existing) return error(existing.offline?'That name is taken. Reconnect from the original tab.':'That name is taken.')
        if(m.create){
          room.solo=false
          room.config=defaults
          if(!valid(room.config)) return error('Check your game settings.')
        }
        joined=true
        // Slot IDs are reused. A pending confirmation must only affect the original seat.
        p.seat=room.nextSeat++
        p.id=Array.from({length:8},(_,i)=>i).find(i=>!room.members.some(x=>x.id===i))
        const free=Array.from({length:8},(_,i)=>i).filter(availableColor)
        p.color=free.includes(m.preferredColor)?m.preferredColor:free[randomInt(0,free.length)]
        p.token=crypto.randomUUID()
        p.name=name
        p.score=0
        room.members.push(p)
      }else if(!room.members.includes(p)) return
      else if(m.ping===true){
        p.send(JSON.stringify({pong:true}))
        return
      }else if(m.exit && (room.phase!=='done' || p.waiting)){
        remove(p)
        return
      }else if(m.kick!==undefined){
        if(room.phase!=='lobby' || room.members[0]!==p) return
        const target=room.members.find(other=>other.seat===m.kick)
        if(!target || target===p) return
        remove(target)
        if(!target.offline){
          target.send(JSON.stringify({kicked:true,error:'The host removed you from the lobby.'}))
          target.disconnect?.('Removed from lobby')
        }
        return
      }else if(p.waiting) return
      else if(m.lobby && (room.phase==='count' || room.phase==='play')){
        reset(p)
        p.waiting=true
        advance()
      }else if(m.replay && room.solo && room.members.length===1 && room.phase==='done'){
        start()
      }else if(m.continue && room.phase==='done'){
        lobby()
      }else if(room.phase==='lobby' && availableColor(m.color)){
        p.color=m.color
      }else if(room.phase==='lobby' && room.config.abilities && abilities.includes(m.equip)){
        p.ability=m.equip
      }else if(typeof m.ready==='boolean' && room.phase==='lobby' && p!==room.members[0]){
        p.ready=m.ready
      }else if(m.config && p===room.members[0] && room.phase==='lobby'){
        m.config={...defaults,...m.config}
        m.config.abilities=['survival','relay'].includes(m.config.mode)
        if(!valid(m.config)) return
        const previous=room.config
        if(previous.mode===m.config.mode && previous.abilities===m.config.abilities && previous.seconds===m.config.seconds && previous.shared===m.config.shared &&
          JSON.stringify(previous.ops)===JSON.stringify(m.config.ops) &&
          JSON.stringify(previous.ranges)===JSON.stringify(m.config.ranges)) return
        room.config=m.config
        room.members.forEach(x=>x.ready=false)
      }else if(m.start && p===room.members[0] && canStart()){
        start()
      }else if(room.phase==='play'){
        if(p.out || (m.roundId && m.roundId!==room.roundId)) return
        if(Date.now()>=p.until){
          advance()
        }else if(m.activate===true){
          if(!useAbility(p)){
            if(room.config.abilities && !p.spent){
              const feedback=p.ability==='time'?'Clock already at the limit':p.ability==='siphon'?
                'No time to steal yet':'No open targets yet'
              p.send(JSON.stringify({feedback}))
            }
            return
          }
          advance()
        }else if(m.index===p.index && p.question && matches(p.question,m.answer)){
          solve(p)
          advance()
        }else return
      }else return
      broadcast()
    })
    p.on('close',()=>{
      if(!joined || !room.members.includes(p)) return
      p.offline=true
      p.ready=false
      p.expiry=setTimeout(()=>remove(p),30000)
      broadcast()
    })
  }
  function remove(p){
    const index=room.members.indexOf(p)
    if(index<0) return
    clearTimeout(p.expiry)
    room.members.splice(index,1)
    if(!room.members.length) return lobby()
    room.members[0].ready=false
    advance()
    broadcast()
  }
}
