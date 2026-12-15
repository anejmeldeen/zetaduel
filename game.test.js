import test from 'node:test'
import assert from 'node:assert/strict'
import {hostGame} from './game.js'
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
  const config={seconds:30,ops:[3],shared:true,ranges:[[2,10,2,10],[5,5,6,6]]}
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
