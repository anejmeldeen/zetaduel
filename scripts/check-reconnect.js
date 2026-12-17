// Exercise the deployed WebSocket protocol with two real players and a spectator.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'

const base=process.argv[2]||'http://localhost:8787/'
const browser=await chromium.launch({channel:'chrome'})
const errors=[]
const seat=page=>page.evaluate(()=>JSON.parse(sessionStorage.seat))
const score=(page,n)=>page.waitForFunction(value=>document.querySelector('#player-1 b')?.textContent===String(value),n)
const restored=page=>page.waitForSelector('#connection svg',{state:'hidden'})

async function player(name){
  const page=await browser.newPage()
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(12000)
  const link={page,attempts:0,refuse:0}
  await page.routeWebSocket('**/room/*',client=>{
    link.client=client
    link.attempts++
    if(link.refuse){
      link.refuse--
      client.onMessage(()=>client.close({code:1001}))
      return
    }
    const server=client.connectToServer()
    client.onMessage(raw=>{
      const message=JSON.parse(raw)
      if(link.dropAnswer && message.answer!==undefined){
        link.dropAnswer=false
        return
      }
      server.send(raw)
    })
    server.onMessage(raw=>{
      const s=JSON.parse(raw)
      if(s.roundId) link.round=s.roundId
      if(!link.silent) client.send(raw)
    })
  })
  await page.goto(base,{waitUntil:'domcontentloaded'})
  await page.fill('#nickname',name)
  link.cut=async()=>{
    await link.client.close({code:1001,reason:'Connection test'})
    await page.waitForSelector('#connection svg')
    assert.equal(await page.isVisible('#home'),false)
  }
  return link
}
try{
  const [host,guest,other]=await Promise.all([player('Host'),player('Guest'),player('Guest')])
  const a=host.page,b=guest.page,c=other.page
  await a.click('#create')
  await a.waitForSelector('#pickColor')
  const code=await a.innerText('#title')
  const join=async page=>{
    await page.fill('#code',code)
    await page.click('#join')
  }
  await a.click('#settings')
  for(const op of ['Subtraction','Multiplication','Division']) await a.getByText(op,{exact:true}).click()
  const fields=a.locator('.ranges').first().locator('input')
  for(let i=0;i<4;i++) await fields.nth(i).fill('11')
  await a.click('#save')
  await join(b)
  await b.waitForSelector('#ready')
  const original=await seat(b)
  const color=await b.evaluate(()=>sessionStorage.getItem('zetaduel.color'))
  await host.cut()
  await restored(a)
  await a.waitForSelector('.kick')
  await b.click('#ready')
  await a.click('#start')
  await b.waitForSelector('#room[data-phase=count]')
  await guest.cut()
  await b.waitForSelector('#answer')
  const round=guest.round
  await b.evaluate(()=>{
    window.menuShown=false
    new MutationObserver(()=>{if(!document.getElementById('home').hidden) window.menuShown=true})
      .observe(document.getElementById('home'),{attributes:true})
  })
  await b.keyboard.type('22')
  await score(b,1)
  await b.keyboard.type('2')
  guest.refuse=2
  await guest.cut()
  await join(c)
  await c.waitForSelector('#error svg')
  assert.match(await c.innerText('#error'),/name is taken/)
  await restored(b)
  assert.equal(await b.inputValue('#answer'),'2')
  assert.equal(await b.evaluate(()=>document.activeElement.id),'answer')
  assert.equal(await b.evaluate(()=>sessionStorage.getItem('zetaduel.color')),color)
  assert.equal(guest.round,round)
  assert.deepEqual(await seat(b),original)
  assert.notEqual(await b.innerText('#title'),'2:00')
  await b.keyboard.type('2')
  await score(a,2)
  console.log('Host, countdown and player recover after failed retries. Another browser cannot claim the name.')

  // The answer reached the room, but its acknowledgement was lost.
  guest.silent=true
  await b.keyboard.type('222')
  await score(a,3)
  await guest.cut()
  guest.silent=false
  await restored(b)
  await score(b,3)
  assert.equal(await b.inputValue('#answer'),'2')
  // Drop the next answer before it gets to the room. An open socket with
  // other incoming score updates should still trigger recovery.
  guest.dropAnswer=true
  await b.keyboard.type('2')
  await a.keyboard.type('22')
  await score(a,4)
  await score(b,4)
  assert.equal(guest.round,round)
  assert.equal(await b.evaluate(()=>window.menuShown),false)
  console.log('Lost acknowledgement and lost submission recover exactly once without a menu flash.')

  // Return to the menu via a fresh navigation, preserving this tab's seat.
  await b.goto(base+'?room='+code,{waitUntil:'domcontentloaded'})
  await b.fill('#nickname','guest')
  await b.click('#join')
  await b.waitForSelector('#answer')
  await score(b,4)
  assert.equal(guest.round,round)
  assert.deepEqual(await seat(b),original)
  assert.equal(await a.locator('#scores .player').count(),2)
  await c.fill('#nickname','Spectator')
  await join(c)
  await c.waitForSelector('#room[data-phase=watch]')
  await other.cut()
  await restored(c)
  assert.equal(await c.getAttribute('#room','data-phase'),'watch')
  await c.click('#leave')
  await b.click('#leave')
  await b.waitForSelector('#room[data-phase=watch]')
  await b.click('#leave')
  await a.click('#leave')
  await a.waitForSelector('#room[data-phase=lobby]')
  await a.click('#leave')
  assert.deepEqual(errors,[])
  console.log('Manual same-tab rejoin restores the seat. Spectator reconnects and explicit exits work.')
}finally{
  await browser.close()
}
