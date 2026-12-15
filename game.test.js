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
  host.emit('close')
  a.post({index:0,answer})
  a.post({index:0,answer})
  assert.equal(b.state.players[0].score,1)
  assert.deepEqual(b.state.question,original)
  await wait(100)
  assert.equal(b.state.phase,'done')
  assert.equal(b.state.players[1].score,0)
})
