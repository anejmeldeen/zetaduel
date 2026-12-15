import test from 'node:test'
import assert from 'node:assert/strict'
import {keypadPreference,mobileDevice} from './docs/keypad.js'

test('phones and tablets always use the keypad, even with desktop mode on an iPad',()=>{
  for(const device of [
    {userAgentData:{mobile:true}},
    {userAgentData:{mobile:false,platform:'Android'}},
    {userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel Tablet)'},
    {userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)'},
    {userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'},
    {platform:'MacIntel',maxTouchPoints:5}
  ]){
    const pad=keypadPreference(device,()=>({getItem:()=> 'off'}))
    assert.equal(pad.locked,true)
    pad.save(false)
    assert.equal(pad.enabled,true)
  }
})

test('desktop devices including touchscreen laptops follow their saved choice',()=>{
  const store=new Map()
  const storage=()=>({getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)})
  const desktop={userAgentData:{mobile:false},platform:'Win32',maxTouchPoints:10}
  assert.equal(mobileDevice({platform:'MacIntel',maxTouchPoints:0}),false)
  const pad=keypadPreference(desktop,storage)
  assert.equal(pad.locked,false)
  assert.equal(pad.enabled,false)
  pad.save(true)
  assert.equal(keypadPreference(desktop,storage).enabled,true)
  pad.save(false)
  assert.equal(keypadPreference(desktop,storage).enabled,false)
})

test('a desktop player can use the keypad even when storage is unavailable',()=>{
  const pad=keypadPreference({},()=>{throw Error('Storage blocked')})
  pad.save(true)
  assert.equal(pad.enabled,true)
})
