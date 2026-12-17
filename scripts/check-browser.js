// Run against a separate local Wrangler process with Chrome installed.
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {chromium} from 'playwright-core'

const base='http://localhost:8787/'
const browser=await chromium.launch({channel:'chrome'})
const errors=[]
const sockets=[]

async function menu(width,height){
  const mobile=width<500?{userAgent:'iPhone Mobile',isMobile:true,hasTouch:true}:{}
  const page=await browser.newPage({viewport:{width,height},...mobile})
  page.setDefaultTimeout(10000)
  page.on('pageerror',error=>errors.push(error))
  await page.addInitScript(()=>{
    window.shifts=[]
    window.menuTops=new Set()
    function sample(){
      if(!window.menuTops) return
      const input=document.querySelector('#nickname')
      if(input && input.getClientRects().length) window.menuTops.add(input.getBoundingClientRect().top)
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
    new PerformanceObserver(list=>{
      for(const item of list.getEntries()) if(!item.hadRecentInput) window.shifts.push(item.value)
    }).observe({type:'layout-shift',buffered:true})
  })
  await page.route('**/jersey-10.woff2',async route=>{
    await wait(1500)
    await route.continue()
  })
  await page.route('https://api.github.com/**',async route=>{
    await wait(2100)
    await route.fulfill({json:{stargazers_count:12}})
  })
  await page.goto(base,{waitUntil:'domcontentloaded'})
  const bounds=()=>page.locator('#art,#nickname,#create,#join,#code').evaluateAll(
    elements=>elements.map(el=>el.getBoundingClientRect().toJSON()))
  const before=await bounds()
  // Browser extensions can append an empty root outside the game after first paint.
  await wait(500)
  await page.evaluate(()=>document.body.append(document.createElement('div')))
  await page.waitForFunction(()=>document.fonts.status==='loaded' && document.querySelector('#starCount').textContent==='12')
  await wait(100)
  assert.deepEqual(await bounds(),before)
  assert.equal(await page.evaluate(()=>{
    const count=window.menuTops.size
    window.menuTops=null
    return count
  }),1)
  assert.deepEqual(await page.evaluate(()=>window.shifts),[])
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  console.log('Stable menu at '+width+'px')
  return page
}

async function joinBot(code,i){
  const socket=new WebSocket('ws://localhost:8787/room/'+code)
  sockets.push(socket)
  const post=msg=>socket.send(JSON.stringify(msg))
  socket.onopen=()=>post({name:'Guest '+i,preferredColor:4})
  socket.onmessage=e=>{
    const s=JSON.parse(e.data)
    if(s.phase==='lobby' && !s.players.find(p=>p.id===s.you).ready) post({ready:true})
  }
}

async function solve(page){
  const [x,op,y]=(await page.innerText('#question')).split(' ')
  const answer={'+':+x + +y,'−':x-y,'×':x*y,'÷':x/y}[op]
  for(const digit of String(answer)) await page.getByRole('button',{name:digit,exact:true}).tap()
}

async function checkMultiplayer(host,phone){
  await host.fill('#nickname','A')
  await host.click('#create')
  await host.click('#pickColor')
  await host.getByRole('button',{name:'Purple'}).click()
  const isPurple=()=>sessionStorage.getItem('zetaduel.color')==='4'
  await host.waitForFunction(isPurple)
  await host.click('#leave')
  await host.click('#create')
  await host.waitForSelector('#pickColor')
  assert.ok(await host.evaluate(isPurple))
  const code=await host.innerText('#title')
  await phone.fill('#nickname','B')
  await phone.fill('#code',code)
  await phone.click('#join')
  await phone.waitForSelector('#ready')
  await host.click('[data-mode=survival]')
  await host.click('[data-equip=rush]')
  await phone.tap('[data-equip=shield]')
  await phone.tap('#ready')
  for(let i=0;i<6;i++) await joinBot(code,i)
  await host.waitForSelector('#scores .player:nth-child(8)')
  await host.waitForSelector('#start:enabled')
  const colors=await host.locator('#scores :is(i,#pickColor)').evaluateAll(nodes=>nodes.map(el=>el.style.color))
  assert.equal(new Set(colors).size,8)
  await host.click('#start')
  await host.waitForSelector('#room[data-phase=count]')
  await host.waitForSelector('#answer')
  await host.keyboard.press('a')
  await phone.tap('#activate')
  await phone.waitForSelector('#activate.active')
  await host.waitForSelector('#player-1 .effect')
  await solve(phone)
  await host.waitForFunction(()=>document.querySelector('#player-1 b').textContent==='1')
  await phone.reload()
  await phone.waitForSelector('#activate.active')
  assert.equal(await phone.innerText('#player-1 b'),'1')
  await phone.tap('#leave')
  await phone.waitForSelector('#room[data-phase=watch]')
  assert.equal(await phone.locator('#scores .player').count(),7)
  assert.equal(await phone.locator('#pad').isVisible(),false)
  await phone.tap('#leave')
  await host.click('#leave')
  await host.waitForSelector('#room[data-phase=watch]')
  await host.click('#leave')
  console.log('Eight colors, live scores, keyboard and touchscreen abilities, refresh')
}

async function checkDelayedReplies(page){
  // HTTP interception disables the normal Chrome reload cache.
  await page.unrouteAll({behavior:'wait'})
  // Hold the room's confirmations until two answers have been entered.
  const messages=[]
  let hold=false,client,serverScore
  await page.routeWebSocket('**/room/*',ws=>{
    client=ws
    const server=ws.connectToServer()
    server.onMessage(message=>{
      serverScore=JSON.parse(message).players?.[0]?.score
      if(hold) messages.push(message)
      else ws.send(message)
    })
  })
  await page.fill('#nickname','Fast')
  await page.click('#create')
  await page.click('#settings')
  for(const op of ['Subtraction','Multiplication','Division']) await page.getByText(op,{exact:true}).click()
  const ranges=page.locator('.ranges').first().locator('input')
  for(let i=0;i<4;i++) await ranges.nth(i).fill('11')
  await page.click('#save')
  await page.click('#start')
  await page.waitForSelector('#room:is([data-phase=count],[data-phase=play])')
  assert.equal(await page.getAttribute('#room','data-phase'),'play')
  await page.waitForSelector('#answer')
  assert.equal(await page.innerText('#question'),'11 + 11 =')
  hold=true
  await page.keyboard.type('22')
  assert.equal(await page.inputValue('#answer'),'')
  await page.keyboard.type('22')
  assert.equal(await page.inputValue('#answer'),'')
  assert.equal(await page.innerText('#player-0 b'),'2')
  hold=false
  for(const message of messages.splice(0)) client.send(message)
  await page.waitForFunction(()=>document.querySelector('#player-0 b').textContent==='2')
  assert.equal(await page.inputValue('#answer'),'')
  const seat=()=>page.evaluate(()=>JSON.parse(sessionStorage.seat))
  const first=await seat()
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await page.waitForFunction(()=>document.querySelector('#title').textContent==='1:59')
  // No data can get back from the room. Even the first frame must skip the menu.
  hold=true
  const reload=await page.reload({waitUntil:'domcontentloaded'})
  assert.ok(reload.fromServiceWorker())
  await page.waitForSelector('#answer')
  assert.equal(await page.innerText('#title'),'2:00')
  assert.equal(await page.innerText('#question'),'11 + 11 =')
  assert.equal(await page.innerText('#player-0 b'),'0')
  assert.equal(await page.inputValue('#answer'),'')
  await page.keyboard.type('22222')
  assert.equal(await page.innerText('#player-0 b'),'2')
  assert.equal(await page.inputValue('#answer'),'2')
  await page.waitForFunction(()=>document.querySelector('#title').textContent==='1:59')
  assert.equal(await page.evaluate(()=>window.menuTops.size),0)
  assert.ok(messages.length)
  hold=false
  for(const message of messages.splice(0)) client.send(message)
  await page.waitForFunction(id=>JSON.parse(sessionStorage.seat).restartSolo!==id,first.restartSolo)
  const next=await seat()
  assert.equal(next.code,first.code)
  assert.equal(next.token,first.token)
  assert.equal(next.restartSolo,first.solo.roundId)
  assert.notEqual(await page.innerText('#title'),'2:00')
  assert.equal(await page.inputValue('#answer'),'2')
  await page.keyboard.type('2')
  await page.waitForFunction(()=>document.querySelector('#player-0 b').textContent==='3')
  for(let i=0;serverScore!==3 && i<100;i++) await wait(20)
  assert.equal(serverScore,3)
  // Drop the acknowledgement for solve 4. Keep solving while the new
  // connection is waiting for its first reply, beyond the old 12 problem limit.
  hold=true
  await page.keyboard.type('22')
  for(let i=0;serverScore!==4 && i<100;i++) await wait(20)
  assert.equal(serverScore,4)
  messages.length=0
  await client.close({code:1001,reason:'Test network drop'})
  await page.waitForSelector('#connection svg')
  await page.keyboard.type('22'.repeat(16)+'2')
  assert.equal(await page.innerText('#player-0 b'),'20')
  for(let i=0;!messages.length && i<100;i++) await wait(20)
  assert.equal(JSON.parse(messages[0]).roundId,next.restartSolo)
  hold=false
  for(const message of messages.splice(0)) client.send(message)
  for(let i=0;serverScore!==20 && i<100;i++) await wait(20)
  assert.equal(serverScore,20)
  await page.waitForSelector('#connection svg',{state:'hidden'})
  assert.equal(await page.inputValue('#answer'),'2')
  assert.equal(await page.innerText('#player-0 b'),'20')
  assert.notEqual(await page.innerText('#title'),'2:00')
  // Keep the socket open but discard server replies. The client should
  // detect the stall without a close event and preserve its local progress.
  const stalled=client
  hold=true
  await page.keyboard.type('222')
  assert.equal(await page.innerText('#player-0 b'),'22')
  await page.waitForSelector('#connection svg')
  hold=false
  await page.waitForSelector('#connection svg',{state:'hidden'})
  assert.notEqual(client,stalled)
  assert.equal(serverScore,22)
  assert.equal(await page.innerText('#player-0 b'),'22')
  await page.click('#leave')
  await page.waitForSelector('#room[data-phase=lobby]')
  const lobby=await page.reload({waitUntil:'domcontentloaded'})
  assert.equal(lobby.fromServiceWorker(),false)
  await page.waitForSelector('#room[data-phase=lobby]')
  await page.click('#leave')
  console.log('Solo refresh, disconnect and stalled socket preserve input and sync 22 solves without duplicates')
}

async function checkOfflineFinish(mode){
  const page=await browser.newPage()
  page.on('pageerror',error=>errors.push(error))
  let socket,offline=false
  await page.routeWebSocket('**/room/*',ws=>{
    if(offline){
      ws.onMessage(()=>ws.close({code:1001}))
      return
    }
    socket=ws
    ws.connectToServer()
  })
  try{
    await page.goto(base,{waitUntil:'domcontentloaded'})
    await page.fill('#nickname','Offline')
    await page.click('#create')
    await page.click('[data-mode='+mode+']')
    await page.waitForSelector('[data-mode='+mode+'][aria-pressed=true]')
    await page.click('#settings')
    await page.check('#seconds input[value="30"]')
    await page.click('#save')
    await page.click('#start')
    await page.waitForSelector('#answer')
    offline=true
    await socket.close({code:1001})
    await page.waitForSelector('#connection svg')
    for(let i=0;i<15;i++){
      const [a,op,b]=(await page.innerText('#question')).split(' ')
      const factors=[]
      if(mode==='primes'){
        let n=Number(a)
        for(let j=2;n>1;j++) while(n%j===0){n/=j;factors.push(j)}
      }
      const answer=mode==='primes'?factors.join('*'):String({'+':+a + +b,'−':a-b,'×':a*b,'÷':a/b}[op])
      await page.keyboard.type(answer)
      assert.equal(await page.innerText('#player-0 b'),String(i+1))
    }
    await page.waitForSelector('#replay',{timeout:35000})
    assert.equal(await page.innerText('#title'),'15 points')
    const record=await page.evaluate(()=>JSON.parse(localStorage[Object.keys(localStorage).find(k=>k.startsWith('zetaduel.solo.'))]))
    assert.equal(record.best,15)
    assert.equal(record.recent.length,1)
    await page.keyboard.press('Enter')
    await page.waitForSelector('#answer')
    assert.equal(await page.innerText('#player-0 b'),'0')
    console.log(mode+' finishes offline, saves a personal best and replays')
  }finally{
    await page.close()
  }
}

async function checkReplayShortcut(mode,key){
  const page=await browser.newPage()
  page.on('pageerror',error=>errors.push(error))
  try{
    await page.goto(base,{waitUntil:'domcontentloaded'})
    await page.fill('#nickname','Replay')
    await page.click('#create')
    await page.click('[data-mode='+mode+']')
    await page.waitForSelector('[data-mode='+mode+'][aria-pressed=true]')
    await page.click('#settings')
    await page.check('#seconds input[value="30"]')
    await page.click('#save')
    await page.click('#start')
    await page.waitForSelector('#answer')
    if(mode==='primes'){
      await page.keyboard.type('2')
      await page.keyboard.press('Space')
      assert.equal(await page.inputValue('#answer'),'2×')
    }
    await page.waitForSelector('#replay',{timeout:35000})
    await page.keyboard.down(key)
    await page.waitForSelector('#answer')
    await page.keyboard.down(key)
    await page.keyboard.up(key)
    assert.equal(await page.inputValue('#answer'),'')
    assert.equal(await page.evaluate(()=>document.activeElement.id),'answer')
    assert.equal(await page.innerText('#title'),'0:30')
    await page.click('#leave')
    await page.waitForSelector('#room[data-phase=lobby]')
    await page.click('#leave')
    console.log(mode+' solo replay with '+key+' and immediate answer focus')
  }finally{
    await page.close()
  }
}

async function checkSpectators(host,phone,guest){
  await host.fill('#nickname','Host')
  await host.click('#create')
  await host.waitForSelector('#pickColor')
  const code=await host.innerText('#title')
  async function join(page,name){
    await page.fill('#nickname',name)
    await page.fill('#code',code)
    await page.click('#join')
  }
  await join(phone,'Froggy')
  await phone.waitForSelector('#ready')
  assert.equal(await phone.locator('.kick').count(),0)
  await join(guest,'Visitor')
  const kick=host.getByRole('button',{name:'Kick Visitor',exact:true})
  await kick.click()
  assert.equal(await host.innerText('#kickName'),'Visitor')
  await host.click('#cancelKick')
  const before=await kick.boundingBox()
  assert.equal(await guest.innerText('#ready'),'Ready')
  await guest.tap('#ready')
  const star=host.locator('#player-2 .ready-star')
  await star.waitFor()
  await guest.waitForSelector('#ready[aria-pressed=true]')
  assert.equal(await guest.innerText('#ready'),'Ready ✓')
  assert.equal(await host.innerText('#player-2 b'),'Ready ✓')
  assert.ok((await kick.locator('svg').boundingBox()).width>=12)
  assert.deepEqual(await kick.boundingBox(),before)
  assert.ok(before.x+before.width<=(await star.boundingBox()).x)
  await kick.click()
  await host.click('#confirmKick')
  await guest.waitForSelector('#error svg')
  assert.match(await guest.innerText('#error'),/host removed you/)
  assert.equal(await guest.evaluate(()=>sessionStorage.getItem('seat')),null)
  assert.equal(await guest.inputValue('#code'),'')
  await kick.waitFor({state:'detached'})
  assert.equal(await host.locator('.kick').count(),1)
  console.log('Host-only kick, cancellation, removal and seat cleanup')
  await phone.tap('#ready')
  await host.click('#start')
  await phone.waitForSelector('#answer')
  assert.doesNotMatch(await phone.innerText('#room'),/Live scores|Classic|Main menu/i)
  await join(guest,'Visitor')
  await guest.waitForSelector('#room[data-phase=watch]')
  assert.equal(await guest.innerText('#matchStatus'),'In game')
  assert.equal(await guest.innerText('#title'),code)
  assert.equal(await guest.locator('#scores .player').count(),2)
  assert.equal(await guest.locator('#room button:visible').count(),1)
  assert.equal(await guest.locator('#room input:visible').count(),0)
  assert.equal(await guest.innerText('#player-1 .problem'),(await phone.innerText('#question')).replace(' =',''))
  await solve(phone)
  await guest.waitForFunction(()=>document.querySelector('#player-1 b').textContent==='1')
  await guest.reload()
  await guest.waitForSelector('#room[data-phase=watch]')
  await host.getByRole('button',{name:/Go to lobby/}).click()
  await host.waitForSelector('#room[data-phase=watch]')
  await guest.waitForFunction(()=>document.querySelectorAll('#scores .player').length===1)
  assert.ok(await phone.isVisible('#answer'))
  await phone.tap('#leave')
  for(const page of [host,phone,guest]){
    await page.waitForSelector('#room[data-phase=lobby]')
    assert.equal(await page.innerText('#title'),code)
    assert.equal(await page.locator('#scores .player').count(),3)
  }
  assert.ok(await host.isDisabled('#start'))
  await guest.tap('#ready')
  await phone.tap('#ready')
  await host.click('#start')
  await guest.waitForSelector('#answer')
  assert.equal(await guest.locator('#scores .player').count(),3)
  console.log('Late spectator, refresh, host return and next round in the same room')
}

try{
  const [host,phone,small]=await Promise.all([menu(960,800),menu(375,750),menu(320,640)])
  await small.click('#create')
  await small.waitForSelector('#nameError svg')
  await Promise.all([checkMultiplayer(host,phone),checkDelayedReplies(small),
    checkOfflineFinish('classic'),checkOfflineFinish('primes'),
    checkReplayShortcut('classic','Space'),checkReplayShortcut('primes','Space'),
    checkReplayShortcut('classic','Enter'),checkReplayShortcut('primes','Enter')])
  await checkSpectators(host,phone,small)
  assert.deepEqual(errors,[])
}finally{
  for(const socket of sockets) socket.close()
  await browser.close()
}
