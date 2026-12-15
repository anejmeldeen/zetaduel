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
  await page.waitForFunction(()=>document.fonts.status==='loaded' && document.querySelector('#starCount').textContent==='12')
  await wait(100)
  assert.deepEqual(await bounds(),before)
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
  await host.click('#leave')
  console.log('Eight colors, live scores, keyboard and touchscreen abilities, refresh')
}

async function checkDelayedReplies(page){
  // Hold the room's confirmations until two answers have been entered.
  const messages=[]
  let hold=false,client
  await page.routeWebSocket('**/room/*',ws=>{
    client=ws
    const server=ws.connectToServer()
    server.onMessage(message=>{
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
  await page.waitForSelector('#answer')
  assert.equal(await page.innerText('#question'),'11 + 11 =')
  hold=true
  await page.keyboard.type('22')
  assert.equal(await page.inputValue('#answer'),'')
  await page.keyboard.type('22')
  assert.equal(await page.inputValue('#answer'),'22')
  assert.equal(await page.innerText('#player-0 b'),'0')
  hold=false
  for(const message of messages) client.send(message)
  await page.waitForFunction(()=>document.querySelector('#player-0 b').textContent==='2')
  assert.equal(await page.inputValue('#answer'),'')
  await page.click('#leave')
  console.log('Fast input survives delayed confirmations')
}

try{
  const [host,phone,small]=await Promise.all([menu(960,800),menu(375,750),menu(320,640)])
  await small.click('#create')
  await small.waitForSelector('#nameError svg')
  await Promise.all([checkMultiplayer(host,phone),checkDelayedReplies(small)])
  assert.deepEqual(errors,[])
}finally{
  for(const socket of sockets) socket.close()
  await browser.close()
}
