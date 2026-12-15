import test from 'node:test'
import assert from 'node:assert/strict'
import {hostGame,problem,defaults} from './game.js'
import {matches,confirmed} from './docs/answers.js'
import {EventEmitter} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'

test('eight players, independent progress, host exit and deadline',async t=>{
  let n=0
  t.mock.method(Math,'random',()=> (n++ % 12)/12)
  const add=hostGame('ABCDE',80,5)
  const players=Array.from({length:9},(_,i)=>{
    const p=new EventEmitter()
    p.send=data=>p.state=JSON.parse(data)
    p.post=m=>p.emit('data',JSON.stringify(m))
    add(p)
    p.post({name:'P'+i,create:i===0})
    return p
  })
  const [host,a,b]=players
  assert.match(players[8].state.error,/full/)
  players.slice(1,7).forEach(p=>p.post({ready:true}))
  host.post({start:true})
  assert.equal(host.state.phase,'lobby')
  players[7].post({ready:true})
  assert.equal(host.state.canStart,true)
  a.post({start:true})
  assert.equal(a.state.phase,'lobby')
  host.post({start:true})
  await wait(15)
  assert.notDeepEqual(a.state.question,b.state.question)
  const original=b.state.question
  const [x,op,y]=a.state.question
  const answer={'+':x+y,'−':x-y,'×':x*y,'÷':x/y}[op]
  a.post({index:0,answer:-1})
  assert.equal(a.state.players[1].score,0)
  const token=host.state.token
  host.emit('close')
  const replacement=new EventEmitter()
  replacement.send=data=>replacement.state=JSON.parse(data)
  add(replacement)
  replacement.emit('data',JSON.stringify({resume:token}))
  assert.equal(replacement.state.you,host.state.you)
  assert.deepEqual(replacement.state.question,host.state.question)
  a.post({index:0,answer})
  a.post({index:0,answer})
  assert.equal(b.state.players[1].score,1)
  assert.deepEqual(b.state.question,original)
  await wait(100)
  assert.equal(b.state.phase,'done')
  assert.equal(b.state.players[2].score,0)
})

test('custom ranges, shared sequence, and guest returning everyone to lobby',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date']})
  const add=hostGame('BCDEF')
  const [a,b]=['One','Two'].map((name,i)=>{
    const p=new EventEmitter()
    p.send=data=>p.state=JSON.parse(data)
    p.post=m=>p.emit('data',JSON.stringify(m))
    add(p)
    p.post({name,create:i===0})
    return p
  })
  const config={mode:'classic',abilities:false,seconds:30,ops:[3],shared:true,ranges:[[2,10,2,10],[5,5,6,6]]}
  b.post({config})
  assert.equal(a.state.config.seconds,120)
  a.post({ready:true})
  a.post({start:true})
  assert.equal(a.state.phase,'lobby')
  b.post({ready:true})
  assert.equal(b.state.players[0].ready,false)
  assert.equal(b.state.canStart,true)
  b.post({ready:false})
  assert.equal(a.state.canStart,false)
  a.post({start:true})
  assert.equal(a.state.phase,'lobby')
  b.post({ready:true})
  a.post({config})
  assert.equal(b.state.canStart,false)
  assert.ok(a.state.players.every(p=>!p.ready))
  b.post({ready:true})
  a.post({start:true})
  t.mock.timers.tick(3000)
  assert.deepEqual(a.state.question,[30,'÷',5])
  assert.deepEqual(a.state.question,b.state.question)
  b.post({index:0,answer:6})
  assert.equal(a.state.players[1].score,1)
  t.mock.timers.tick(29999)
  assert.equal(a.state.phase,'play')
  t.mock.timers.tick(1)
  assert.equal(b.state.phase,'done')
  b.post({continue:true})
  for(const p of [a,b]){
    assert.equal(p.state.phase,'lobby')
    assert.equal(p.state.canStart,false)
    assert.ok(p.state.players.every(x=>!x.ready))
    assert.equal(p.state.code,'BCDEF')
    assert.equal(p.state.players[1].score,0)
    assert.deepEqual(p.state.config,config)
  }
})

function match(t,mode,abilities=true,count=3,equipment=['multiply'],options={}){
  t.mock.timers.enable({apis:['setTimeout','Date']})
  const add=hostGame('CLOUD')
  function connect(msg){
    const p=new EventEmitter()
    p.send=data=>{
      const msg=JSON.parse(data)
      if(msg.feedback) p.feedback=msg.feedback
      else p.state=msg
    }
    p.post=m=>p.emit('data',JSON.stringify(m))
    p.answer=answer=>p.post({index:p.state.index,answer})
    add(p)
    p.post(msg)
    return p
  }
  const players=Array.from({length:count},(_,i)=>connect({name:'P'+i,create:i===0,preferredColor:i}))
  const [host]=players
  host.post({config:{mode,abilities,seconds:30,ops:[0],shared:true,ranges:[[2,2,3,3],[2,12,2,100]],...options}})
  equipment.forEach((equip,i)=>players[i].post({equip}))
  for(const p of players.slice(1)) p.post({ready:true})
  host.post({start:true})
  t.mock.timers.tick(3000)
  return {players,connect,advance:ms=>t.mock.timers.tick(ms)}
}

test('Relay rotates recipients and never bounces a challenge or awards a point for clearing it',t=>{
  const {players:[a,b,c]}=match(t,'relay')
  a.answer(5)
  assert.equal(b.state.pending,1)
  assert.equal(c.state.pending,0)
  a.answer(5)
  assert.equal(c.state.pending,1)
  b.answer(5)
  assert.equal(b.state.source,'P0')
  assert.deepEqual(b.state.question,[2,'+',3])
  assert.equal(c.state.pending,2)
  b.answer(5)
  assert.equal(b.state.players[1].score,1)
  assert.equal(b.state.index,2)
  assert.equal(b.state.source,null)
  assert.equal(c.state.pending,2)
  assert.equal(a.state.pending,0)
})
test('Multiply reaches all rivals once and survives a reconnect without interrupting an answer',t=>{
  const {players:[a,b,c],connect}=match(t,'survival')
  a.post({activate:true})
  a.post({activate:true})
  assert.equal(a.state.spent,true)
  for(const rival of [b,c]){
    assert.equal(rival.state.pending,1)
    assert.deepEqual(rival.state.question,[2,'+',3])
    rival.answer(5)
  }
  const [x,op,y]=b.state.question
  assert.ok(x>=13 && x<=99 && y>=13 && y<=99 && op==='×')
  assert.deepEqual(b.state.question,c.state.question)
  b.emit('close')
  const back=connect({resume:b.state.token})
  assert.deepEqual(back.state.question,c.state.question)
  back.answer(x*y)
  assert.equal(back.state.players[1].score,1)
  assert.equal(back.state.index,2)
  assert.deepEqual(back.state.question,[2,'+',3])
})
test('Time boost extends only one clock, expiring players spectate and cannot score',t=>{
  const {players:[a,b,c],advance}=match(t,'relay')
  b.post({activate:true})
  b.post({activate:true})
  assert.equal(b.state.left,40000)
  advance(30000)
  assert.equal(a.state.question,null)
  assert.equal(c.state.phase,'play')
  a.answer(5)
  b.answer(5)
  assert.deepEqual(b.state.players.map(p=>p.score),[0,1,0])
  advance(10000)
  assert.equal(b.state.phase,'done')
  assert.deepEqual(b.state.winners,[1])
})
test('Survival rewards a triple within five seconds and the last player standing',t=>{
  const {players:[a,b,c],advance}=match(t,'survival')
  a.answer(5)
  advance(2000)
  a.answer(5)
  advance(2000)
  a.answer(5)
  assert.deepEqual(a.state.players.map(p=>p.left),[17000,6000,10000])
  assert.match(a.state.notice.text,/Triple/)
  advance(6000)
  assert.equal(b.state.question,null)
  assert.equal(a.state.phase,'play')
  advance(4000)
  assert.equal(c.state.phase,'done')
  assert.deepEqual(c.state.winners,[0])
})
test('Survival ignores slow streaks and respects the cap',t=>{
  const {players:[a,b],advance}=match(t,'survival',true,2)
  a.answer(5)
  advance(5100)
  a.answer(5)
  a.answer(5)
  assert.equal(b.state.left,6900)
  for(let i=0;i<5;i++) a.answer(5)
  assert.equal(a.state.phase,'done')
  assert.ok(a.state.left<=24900)
})
test('Primes accepts repeated factors in any order, not composite shortcuts',t=>{
  const random=[.5,0,.18,0]
  t.mock.method(Math,'random',()=>random.shift()??0)
  const {players:[a,b]}=match(t,'primes',false)
  assert.deepEqual(a.state.question,[12,'factor',null])
  a.post({activate:true})
  assert.equal(a.state.spent,false)
  a.answer('2x6')
  a.answer('12')
  assert.equal(a.state.index,0)
  a.answer('3x2x2')
  b.answer('2x2x3')
  assert.equal(a.state.index,1)
  assert.deepEqual(a.state.question,b.state.question)
})

for(const mode of ['classic','primes']){
  test(mode+' solo uses a normal lobby, replays and restores multiplayer readiness',t=>{
    t.mock.timers.enable({apis:['setTimeout','Date']})
    const add=hostGame('ALONE')
    function player(name,create){
      const p=new EventEmitter()
      p.send=data=>p.state=JSON.parse(data)
      p.post=m=>p.emit('data',JSON.stringify(m))
      add(p)
      p.post({name,create})
      return p
    }
    const a=player('A',true)
    a.post({config:{mode:'relay'}})
    assert.equal(a.state.canStart,false)
    a.post({config:{mode:'survival'}})
    assert.equal(a.state.canStart,false)
    a.post({config:{mode,abilities:true,seconds:30}})
    assert.equal(a.state.canStart,true)
    a.post({start:true})
    t.mock.timers.tick(3000)
    const first=a.state.roundId
    assert.equal(a.state.solo,true)
    assert.equal(a.state.phase,'play')
    a.post({activate:true})
    assert.equal(a.state.spent,false)
    t.mock.timers.tick(30000)
    assert.equal(a.state.phase,'done')
    a.post({replay:true})
    assert.notEqual(a.state.roundId,first)
    t.mock.timers.tick(3000)
    t.mock.timers.tick(30000)
    a.post({continue:true})
    const b=player('B',false)
    assert.equal(a.state.canStart,false)
    assert.equal(a.state.solo,false)
    b.post({ready:true})
    assert.equal(a.state.canStart,true)
    b.post({exit:true})
    assert.equal(a.state.players.length,1)
    assert.equal(a.state.canStart,true)
  })
}

test('leaving a running game removes the seat immediately and transfers host control',t=>{
  const {players:[a,b,c],advance}=match(t,'classic',false)
  a.post({exit:true})
  a.emit('close')
  assert.deepEqual(b.state.players.map(p=>p.id),[1,2])
  b.answer(5)
  assert.equal(c.state.players[0].score,1)
  advance(30000)
  c.post({continue:true})
  c.post({config:{mode:'relay'}})
  assert.equal(b.state.config.mode,'classic')
  b.post({config:{mode:'relay'}})
  assert.equal(c.state.config.mode,'relay')
})

test('Main menu during countdown releases the guest without waiting for expiry',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date']})
  const add=hostGame('EARLY')
  const [a,b]=['One','Two'].map((name,i)=>{
    const p=new EventEmitter()
    p.send=data=>p.state=JSON.parse(data)
    p.post=m=>p.emit('data',JSON.stringify(m))
    add(p)
    p.post({name,create:i===0})
    return p
  })
  b.post({ready:true})
  a.post({start:true})
  b.post({exit:true})
  assert.equal(a.state.players.length,1)
  a.post({exit:true})
  t.mock.timers.tick(3000)
  assert.equal(a.state.phase,'count')
})

test('room color choices are unique, reserved on reconnect and released on exit',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date']})
  const add=hostGame('PAINT')
  function connect(message){
    const p=new EventEmitter()
    p.send=data=>p.state=JSON.parse(data)
    p.post=m=>p.emit('data',JSON.stringify(m))
    add(p)
    p.post(message)
    return p
  }
  const host=connect({name:'Blue',create:true,preferredColor:0})
  const guest=connect({name:'Red',preferredColor:1})
  guest.post({color:4})
  host.post({color:4})
  host.post({color:9})
  assert.deepEqual(host.state.players.map(p=>p.color),[0,4])
  guest.emit('close')
  host.post({color:4})
  const back=connect({resume:guest.state.token})
  assert.deepEqual(back.state.players.map(p=>p.color),[0,4])
  back.post({exit:true})
  host.post({color:4})
  assert.equal(host.state.players[0].color,4)
})

test('abilities are determined solely by the mode',t=>{
  const {players:[a,b]}=match(t,'classic',true,2)
  assert.equal(a.state.config.abilities,false)
  b.post({activate:true})
  assert.equal(b.state.spent,false)
  a.post({activate:true})
  assert.equal(b.state.pending,0)
  b.post({exit:true})
  a.post({exit:true})
})

test('fresh colors and taken preferences use a random free slot, including the last slot',t=>{
  const add=hostGame('PAINT')
  const rolls=[.625,.99,.5,0,0,0,0,0]
  t.mock.method(Math,'random',()=>rolls.shift())
  const colors=[]
  for(let i=0;i<8;i++){
    const p=new EventEmitter()
    p.send=data=>p.state=JSON.parse(data)
    add(p)
    p.emit('data',JSON.stringify({create:i===0,name:'player'+i,preferredColor:i?5:null}))
    colors.push(p.state.players[i].color)
  }
  assert.deepEqual(colors,[5,7,3,0,1,2,4,6])
})

test('local checks match generated arithmetic and prime answers, including zero and long products',()=>{
  for(const mode of ['classic','primes']){
    for(let i=0;i<200;i++){
      const q=problem({...defaults,mode})
      assert.ok(matches(q.slice(0,3),q[3]))
      assert.ok(!matches(q.slice(0,3),-1))
    }
  }
  assert.ok(matches([0,'÷',7],0))
  assert.ok(matches([999,'×',999],998001))
  assert.ok(matches([28561,'factor',null],'13x13x13x13'))
  for(const wrong of ['2x6','3x4','1x2x2x3','2x2x3x','12',12,null]){
    assert.ok(!matches([12,'factor',null],wrong))
  }
})

for(const shared of [true,false]){
  test('next question stays stable over reconnects, repeated answers and detours, shared='+shared,t=>{
    const {players:[a,b],connect}=match(t,'survival',true,2,['multiply'],{shared,ranges:defaults.ranges})
    const before=b.state.preview
    assert.equal(before.question.length,3)
    b.emit('close')
    const back=connect({resume:b.state.token})
    assert.deepEqual(back.state.preview,before)
    const pending={...before,index:1,roundId:back.state.roundId}
    a.post({activate:true})
    assert.equal(back.state.preview.source,'P0')
    const [x,,y]=back.state.question
    back.answer(x+y)
    assert.equal(confirmed(pending,back.state),false)
    assert.deepEqual(back.state.preview,before)
    const [u,,v]=back.state.question
    back.answer(u*v)
    assert.equal(confirmed({...pending,index:2},back.state),true)
    assert.equal(confirmed({...pending,index:2,roundId:'old'},back.state),false)
    assert.equal(back.state.players[1].score,1)
    back.post({index:0,answer:x+y})
    assert.equal(back.state.index,2)
  })
}

test('Shield blocks new deliveries for 15s, preserves queued math and restores on refresh',t=>{
  const {players:[a,b],connect,advance}=match(t,'relay',true,2,['multiply','shield'])
  a.answer(5)
  b.post({activate:true})
  a.answer(5)
  assert.equal(b.state.pending,1)
  a.post({activate:true})
  assert.match(a.feedback,/targets/)
  assert.equal(a.state.spent,false)
  advance(1000)
  b.emit('close')
  const back=connect({resume:b.state.token})
  assert.equal(back.state.effectLeft,14000)
  back.post({activate:true})
  assert.equal(back.state.effectLeft,14000)
  advance(14000)
  a.post({activate:true})
  assert.equal(back.state.pending,2)
  assert.equal(a.state.spent,true)
})

test('a shield blocks Survival combos and time steals without stopping its own clock',t=>{
  const {players:[a,b],advance}=match(t,'survival',true,2,['siphon','shield'])
  b.post({activate:true})
  advance(1000)
  a.post({activate:true})
  assert.equal(a.state.spent,false)
  for(let i=0;i<3;i++) a.answer(5)
  assert.equal(b.state.left,14000)
  assert.equal(a.state.left,20000)
})

test('Rush doubles only scoring solves, consumes three charges and preserves shared ordering',t=>{
  const {players:[a,b]}=match(t,'relay',true,2,['rush'],{ranges:defaults.ranges})
  const solve=p=>p.answer(p.state.question[0]+p.state.question[2])
  const next=a.state.preview.question
  solve(b)
  a.post({activate:true})
  solve(a)
  assert.equal(a.state.source,'P1')
  assert.equal(a.state.players[0].score,2)
  solve(a)
  assert.equal(a.state.charges,2)
  assert.deepEqual(a.state.question,next)
  assert.deepEqual(a.state.question,b.state.question)
  for(let i=0;i<3;i++) solve(a)
  assert.equal(a.state.players[0].score,7)
  assert.equal(a.state.charges,0)
  assert.equal(a.state.effectLeft,0)
})

test('Survival Rush expires, caps gains, and never grants free points',t=>{
  const {players:[a,b],advance}=match(t,'survival',true,2,['rush'])
  a.post({activate:true})
  a.post({equip:'time'})
  assert.equal(a.state.ability,'rush')
  assert.equal(a.state.players[0].score,0)
  a.answer(5)
  assert.equal(a.state.left,21000)
  advance(12000)
  a.answer(5)
  assert.equal(a.state.left,11000)
  assert.equal(b.state.left,1000)
})

test('Siphon takes time once from the highest-scoring eligible Relay rival',t=>{
  const {players:[a,b,c]}=match(t,'relay',true,3,['siphon'])
  c.answer(5)
  a.post({activate:true})
  a.post({activate:true})
  assert.deepEqual(a.state.players.map(p=>p.left),[35000,30000,25000])
  assert.equal(b.state.pending,0)
})

test('Siphon respects the Survival cap and never takes the last second',t=>{
  const {players:[a,b],advance}=match(t,'survival',true,2,['siphon','siphon'])
  advance(12000)
  a.post({activate:true})
  assert.deepEqual(a.state.players.map(p=>p.left),[5000,1000])
  b.post({activate:true})
  assert.deepEqual(a.state.players.map(p=>p.left),[1000,5000])
  advance(1000)
  assert.deepEqual(a.state.winners,[1])
})

test('Siphon only transfers the time that fits under the Survival limit',t=>{
  const {players:[a,b]}=match(t,'survival',true,2,['siphon'])
  for(let i=0;i<7;i++) a.answer(5)
  assert.deepEqual(a.state.players.map(p=>p.left),[29000,2000])
  a.post({activate:true})
  assert.deepEqual(b.state.players.map(p=>p.left),[30000,1000])
})
