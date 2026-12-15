import {keypadPreference} from './keypad.js'

const $=id=>document.getElementById(id)
let peer,send,state,deadline,timeout
const invite=new URLSearchParams(location.search).get('room')
$('code').value=invite||''
$('nickname').value=sessionStorage.nickname||''
$('leave').onclick=()=>{
  sessionStorage.removeItem('seat')
  if(peer?.readyState===WebSocket.OPEN) send({exit:true})
  history.replaceState(null,'',location.pathname)
  $('code').value=''
  $('inviteLink').hidden=true
  $('copy').textContent='Copy invite link'
  showMenu('')
}
$('start').onclick=()=>send(state.phase==='done'?{continue:true}:{start:true})
$('replay').onclick=()=>send({replay:true})
$('copy').onclick=async()=>{
  const link=location.origin+location.pathname+'?room='+state.code
  try{
    await navigator.clipboard.writeText(link)
    $('copy').textContent='Copied!'
    setTimeout(()=>$('copy').textContent='Copy invite link',1800)
  }catch{
    const field=$('inviteLink')
    field.value=link
    field.hidden=false
    field.focus()
    field.select()
  }
}
function clearFeedback(form){
  for(const field of form.querySelectorAll('[aria-invalid]')){
    field.removeAttribute('aria-invalid')
    field.removeAttribute('aria-describedby')
  }
  for(const note of form.querySelectorAll('.feedback')) note.replaceChildren()
}
function feedback(field,message){
  const note=field===$('nickname')?$('nameError'):field===$('code')?$('codeError'):$('invalid')
  const bubble=document.createElement('span')
  bubble.textContent=message
  note.innerHTML='<svg viewBox="6 1 23 21" shape-rendering="crispEdges" aria-hidden="true"><use href="#runner"/></svg>'
  note.append(bubble)
  field.setAttribute('aria-invalid','true')
  field.setAttribute('aria-describedby',note.id)
  field.focus()
}
$('entry').oninput=()=>{
  clearFeedback($('entry'))
  if(!peer) $('error').textContent=''
}
$('rules').oninput=()=>clearFeedback($('rules'))
function showMenu(message){
  clearTimeout(timeout)
  const old=peer
  peer=null
  old?.close()
  state=null
  updatePad()
  $('home').hidden=false
  $('room').hidden=true
  $('options').close()
  $('colors').close()
  $('error').textContent=message
  $('create').disabled=$('join').disabled=false
}
$('entry').onsubmit=e=>{
  e.preventDefault()
  clearFeedback($('entry'))
  $('error').textContent=''
  const name=$('nickname').value.trim()
  const joining=e.submitter===$('join') || (e.submitter==null && $('code').value)
  const code=joining?$('code').value.trim().toUpperCase():Array.from({length:5},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random()*24)]).join('')
  if(!name) return feedback($('nickname'),'Pick a name to play!')
  if(!/^[A-Z]{5}$/.test(code)) return feedback($('code'),'Use 5 letters.')
  sessionStorage.nickname=name
  connect(code,{name,create:!joining})
}
function connect(code,hello){
  $('create').disabled=$('join').disabled=true
  $('error').textContent='Connecting…'
  timeout=setTimeout(()=>showMenu('Could not connect. Check your network and try again.'),15000)
  const client=peer=new WebSocket(location.origin.replace(/^http/,'ws')+'/room/'+code)
  send=m=>client.send(JSON.stringify(m))
  client.onopen=()=>send(hello)
  client.onmessage=e=>{if(peer===client) receive(e.data)}
  client.onclose=()=>{if(peer===client) showMenu('Disconnected. Please try again.')}
}
$('code').onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();$('join').click()}
}
$('nickname').onkeydown=e=>{if($('code').value) $('code').onkeydown(e)}
const modes={
  classic:['Classic','Highest score wins.'],
  survival:['Survival','Start with 15s. Gain 2s per solve and take 1s from a rival. Solve 3 in 5s to take 4s. Last player wins.'],
  relay:['Relay','Each solve sends a problem to the next rival. Clear incoming problems for no points. Highest score wins.'],
  primes:['Primes','Split each number into primes. For 12, type 2×2×3 in any order.']
}
const powers={time:['+10 seconds','Add 10 seconds to your clock.'],multiply:['Multiply','Send every rival a problem like 97 × 46.']}
const keypad=keypadPreference(navigator,()=>localStorage)
$('useKeypad').disabled=keypad.locked
if(keypad.locked) $('keypadScope').textContent='Always on for mobile'
let receivedAt,noticeTimer
const me=s=>s.players.find(p=>p.id===s.you)
const clock=ms=>{
  const t=Math.max(0,Math.ceil(ms/1000))
  return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')
}
for(const [key,[name]] of Object.entries(modes)){
  const button=document.createElement('button')
  button.textContent=name
  button.dataset.mode=key
  button.onclick=()=>{
    if(key===state.config.mode) return
    send({config:{...state.config,mode:key}})
  }
  $('modes').append(button)
}
for(const button of document.querySelectorAll('[data-equip]')){
  button.onclick=()=>send({equip:button.dataset.equip})
}
const palette=[
  ['Blue','#214bff'],['Coral','#ff6047'],['Green','#009875'],['Gold','#e59b00'],
  ['Purple','#9741ef'],['Pink','#dd4181'],['Teal','#009cc0'],['Charcoal','#444']
]
function drawBlob(el,color){
  el.innerHTML='<svg aria-hidden="true" viewBox="6 1 23 21" shape-rendering="crispEdges"><use href="#runner"/></svg>'
  el.style.color=palette[color][1]
}
for(const [index,[name]] of palette.entries()){
  const button=document.createElement('button')
  drawBlob(button,index)
  button.append(name)
  button.onclick=()=>{
    if(me(state).color!==index) send({color:index})
    $('colors').close()
  }
  $('swatches').append(button)
}
function updateColors(){
  for(const [index,button] of [...$('swatches').children].entries()){
    const owner=state.players.find(p=>p.color===index)
    const mine=owner?.id===state.you
    button.disabled=!!owner && !mine
    button.setAttribute('aria-pressed',mine)
    button.setAttribute('aria-label',palette[index][0]+(button.disabled?' · Taken':''))
  }
}
$('closeColors').onclick=()=>$('colors').close()
function setup(s,host){
  const {mode,abilities,seconds}=s.config
  for(const button of $('modes').children){
    button.disabled=!host
    button.hidden=!host && button.dataset.mode!==mode
    button.setAttribute('aria-pressed',button.dataset.mode===mode)
  }
  const solo=s.players.length===1 && s.canStart
  const needsGuest=s.players.length===1 && !s.canStart
  $('modeHint').textContent=(needsGuest?'Needs 2+ players. ':'')+
    (solo && mode==='classic'?'Beat your best in '+clock(seconds*1000)+'.':modes[mode][1])+
    (mode==='survival'?' At '+clock(seconds*1000)+', score breaks ties.':'')
  $('equipment').hidden=!abilities || solo
  if(abilities){
    for(const button of document.querySelectorAll('[data-equip]')){
      button.setAttribute('aria-pressed',button.dataset.equip===s.ability)
    }
    $('equipmentHint').textContent=powers[s.ability][1]+' Once per round.'
  }
}
function setClock(el,value){
  if(el.textContent!==value) el.textContent=value
}
function tick(){
  if(!state || !['play','count'].includes(state.phase)) return
  const now=performance.now()
  const remaining=deadline-now
  if(state.phase==='count'){
    setClock($('title'),String(Math.max(0,Math.ceil(remaining/1000))||'Go!'))
    return
  }
  setClock($('title'),me(state).out?'Time’s up':clock(remaining))
  $('title').classList.toggle('urgent',!me(state).out && remaining<=5000)
  if(state.config.mode==='survival' && state.question && !state.source){
    const streak=state.streak.filter(t=>t>now-receivedAt).length
    $('roundInfo').textContent='Combo '+streak+'/3'+(state.pending?' · '+state.pending+' incoming':'')
  }
  for(const el of document.querySelectorAll('[data-clock]')){
    setClock(el,clock(Number(el.dataset.clock)-(now-receivedAt)))
  }
}
setInterval(tick,100)
function updatePad(){
  const visible=state?.phase==='play' && state.question && keypad.enabled
  $('pad').hidden=!visible
  $('answer').readOnly=Boolean(visible)
  $('room').classList.toggle('keypad',Boolean(visible))
}
function focusAnswer(){
  if(!$('answer').readOnly && !$('math').hidden) $('answer').focus({preventScroll:true})
}
$('activate').onclick=()=>{
  if(state?.phase==='play' && !state.spent && !me(state).out) send({activate:true})
  focusAnswer()
}
function typeAnswer(raw){
  if(state?.phase!=='play' || !state.question) return
  const factor=state.question[1]==='factor'
  const value=factor?raw.replace(/[Xx* ·]/g,'×').replace(/[^0-9×]/g,''):raw.replace(/\D/g,'')
  $('answer').value=value
  if(!value) return
  send({index:state.index,answer:factor?value.replaceAll('×','x'):Number(value)})
}
$('answer').oninput=e=>typeAnswer(e.target.value)
function keypress(key){
  const old=$('answer').value
  if(key==='⌫') typeAnswer(old.slice(0,-1))
  else if(key==='C') typeAnswer('')
  else if(old.length<$('answer').maxLength) typeAnswer(old+key)
}
for(const key of ['1','2','3','4','5','6','7','8','9','C','0','⌫']){
  const button=document.createElement('button')
  button.textContent=key
  if(key==='C') button.id='extra'
  if(key==='⌫') button.setAttribute('aria-label','Backspace')
  button.onclick=()=>keypress(button.textContent)
  $('pad').append(button)
}
document.addEventListener('keydown',e=>{
  if(state?.phase!=='play'||!state.question||e.ctrlKey||e.altKey||e.metaKey) return
  if(e.key.toLowerCase()==='a' && !$('activate').hidden){
    e.preventDefault()
    if(!e.repeat) $('activate').click()
    return
  }
  if(!$('answer').readOnly && document.activeElement===$('answer')) return
  if(/^\d$/.test(e.key)||e.key==='Backspace'||/^[*xX ]$/.test(e.key)){
    e.preventDefault()
    keypress(e.key==='Backspace'?'⌫':e.key)
    focusAnswer()
  }
})
function renderRound(s,previous){
  const {mode}=s.config
  const abilities=s.config.abilities && !s.solo
  const factor=s.question?.[1]==='factor'
  const active=s.phase==='play' && !!s.question
  $('math').hidden=!active
  $('math').classList.toggle('factor',factor)
  $('roundInfo').hidden=s.phase!=='play'
  $('battle').hidden=!active || (!abilities && !['relay','survival'].includes(mode))
  $('activate').hidden=!abilities || !active
  $('activate').disabled=s.spent
  $('activate').textContent=powers[s.ability][0]+(s.spent?' · Used':keypad.enabled?'':'  [A]')
  $('extra').textContent=factor?'×':'C'
  $('extra').setAttribute('aria-label',factor?'Multiply':'Clear')
  $('roundInfo').textContent=!active?'Watching the remaining players':s.source?
    'Challenge from '+s.source+' · No points':factor?'Prime factors · Use × or *':modes[mode][0]
  if(s.pending && active) $('roundInfo').textContent+=' · '+s.pending+' incoming'
  if(s.notice?.at!==previous?.notice?.at || s.phase!==previous?.phase){
    clearTimeout(noticeTimer)
    $('notice').textContent=s.notice?.text||''
    noticeTimer=setTimeout(()=>$('notice').textContent='',2200)
  }
  updatePad()
  if(active && (previous?.phase!=='play' || previous.index!==s.index)){
    $('question').textContent=factor?s.question[0]+' =':s.question.join(' ')+' ='
    $('answer').value=''
    $('answer').maxLength=factor?11:6
    $('answer').inputMode=factor?'text':'numeric'
    focusAnswer()
  }
}
function soloResults(s){
  const {mode,seconds,ops,ranges}=s.config
  const score=me(s).score
  const activeRanges=ranges.filter((_,i)=>ops.some(op=>Math.floor(op/2)===i))
  const key='zetaduel.solo.'+JSON.stringify([mode,seconds,...(mode==='primes'?[]:[ops,activeRanges])])
  $('title').textContent=score+(score===1?' point':' points')
  $('hint').textContent=modes[mode][0]+' · '+clock(seconds*1000)
  $('history').replaceChildren()
  try{
    const record=JSON.parse(localStorage.getItem(key))||{best:0,recent:[]}
    if(!record.recent.some(item=>item.id===s.roundId)){
      record.recent.unshift({id:s.roundId,score,at:Date.now(),newBest:score>record.best})
      record.recent.length=Math.min(10,record.recent.length)
      record.best=Math.max(record.best,score)
      localStorage.setItem(key,JSON.stringify(record))
    }
    $('best').textContent=record.recent.find(item=>item.id===s.roundId)?.newBest?
      'New personal best!':'Personal best · '+record.best
    const recent=record.recent.slice().reverse()
    if(recent.length>1){
      for(const item of recent){
        const column=document.createElement('div')
        column.textContent=item.score
        column.style.setProperty('--height',Math.round(item.score/Math.max(1,record.best)*45)+'px')
        if(item.id===s.roundId) column.className='current'
        $('history').append(column)
      }
    }
  }catch{
    $('best').textContent='Score history unavailable in this browser.'
  }
}
function receive(raw){
  const s=JSON.parse(raw)
  if(s.error){
    sessionStorage.removeItem('seat')
    return showMenu(s.error)
  }
  sessionStorage.seat=JSON.stringify({code:s.code,token:s.token})
  clearTimeout(timeout)
  const host=s.players[0].id===s.you
  const lobby=s.phase==='lobby', play=s.phase==='play',done=s.phase==='done'
  const sorted=[...s.players].sort((a,b)=>
    Number(s.winners?.includes(b.id))-Number(s.winners?.includes(a.id)) ||
    (play && s.config.mode==='survival'?b.left-a.left:0) || b.score-a.score)
  const winners=s.players.filter(p=>s.winners?.includes(p.id))
  const previous=state
  state=s
  receivedAt=performance.now()
  deadline=receivedAt+s.left
  $('home').hidden=true
  $('room').hidden=false
  $('copy').hidden=!lobby
  $('settings').hidden=!lobby
  $('leave').hidden=done
  $('leave').textContent=lobby?'← Exit lobby':'← Main menu'
  $('room').dataset.phase=s.phase
  $('room').classList.toggle('solo',s.solo)
  if(lobby && $('options').open && (previous?.players[0].id!==s.players[0].id ||
    (!host && JSON.stringify(previous?.config)!==JSON.stringify(s.config)))){
    edit(s.config)
  }
  if(!lobby){
    $('options').close()
    $('colors').close()
    $('inviteLink').hidden=true
  }
  $('start').hidden=!done && !(host && lobby)
  $('start').disabled=!done && !s.canStart
  $('start').textContent=done?'Continue':s.players.length===1 && s.canStart?'Start solo':'Start match'
  $('replay').hidden=$('record').hidden=!(done && s.solo)
  $('scores').hidden=done && s.solo
  $('setup').hidden=!lobby
  if(lobby) setup(s,host)
  $('title').classList.remove('urgent')
  if(lobby) $('title').textContent=s.code
  if(done) $('title').textContent=!winners.length?'Game over':winners.length>1?'Tie game!':winners[0].name+' wins!'
  renderRound(s,previous)
  $('hint').hidden=lobby || (play && s.solo)
  $('hint').textContent=done?'Final scores':play?'Live scores':'Get ready'
  if(done && s.solo) soloResults(s)
  const refocus=document.activeElement?.id
  if($('colors').open) updateColors()
  $('scores').replaceChildren(...sorted.map(p=>{
    const row=document.createElement('div')
    row.className='player'
    const canChoose=lobby && p.id===s.you
    const icon=document.createElement(canChoose?'button':'i'),score=document.createElement('b')
    drawBlob(icon,p.color??p.id)
    if(canChoose){
      icon.id='pickColor'
      icon.setAttribute('aria-label','Choose color')
      icon.setAttribute('aria-haspopup','dialog')
      icon.onclick=()=>{updateColors();$('colors').showModal()}
    }
    const label=document.createElement('div')
    label.className='playerName'
    label.textContent=play && s.solo?'Score':p.name+(p.id===s.you?' (you)':'')
    row.append(icon,label)
    if(lobby && p===s.players[0]){
      score.textContent=p.offline?'Reconnecting…':'Host'
      row.append(score)
      return row
    }
    if(lobby && p.ready){
      const star=document.createElement('span')
      star.className='ready-star'
      star.setAttribute('aria-hidden','true')
      star.innerHTML='<svg viewBox="0 0 11 11" shape-rendering="crispEdges"><path fill="currentColor" d="M5 0h1v2h1v2h4v1h-1v1H9v1H8v2h1v2H7v-1H6V9H5v1H4v1H2V9h1V7H2V6H1V5H0V4h4V2h1z"/></svg>'
      if(!previous?.players.some(x=>x.id===p.id && x.ready)) star.classList.add('new')
      row.prepend(star)
    }
    if(lobby && p.id===s.you){
      const toggle=document.createElement('button')
      toggle.id='ready'
      toggle.setAttribute('aria-pressed',String(p.ready))
      toggle.textContent=p.ready?'✓ Ready':'Ready up'
      toggle.onclick=()=>send({ready:!p.ready})
      row.append(toggle)
    }else{
      score.textContent=p.offline?'Reconnecting…':lobby?(p.ready?'✓ Ready':'Not ready'):p.score
      if(lobby && p.ready) score.className='ready'
      if(play && !s.solo && !p.offline && (s.config.mode==='survival'||s.config.abilities)){
        const timer=document.createElement('time')
        if(p.out) timer.textContent='Out'
        else timer.dataset.clock=p.left
        row.append(timer)
      }
      if(done && s.winners.includes(p.id)) row.classList.add('winner')
      row.append(score)
    }
    return row
  }))
  tick()
  if(['ready','pickColor'].includes(refocus)) $(refocus)?.focus({preventScroll:true})
}

const defaults={ops:[0,1,2,3],ranges:[[2,100,2,100],[2,12,2,100]],seconds:120,shared:false}

const labels=['Addition','Subtraction','Multiplication','Division']
function edit(value){
  const host=state.players[0].id===state.you
  $('roomSettings').disabled=$('reset').hidden=!host
  $('roomScope').hidden=host
  $('cancel').hidden=!host && keypad.locked
  $('save').textContent=host?'Save':'Done'
  clearFeedback($('rules'))
  $('rules').elements.seconds.value=String(value.seconds)
  $('shared').checked=value.shared
  $('groups').hidden=state.config.mode==='primes'
  $('durationTitle').textContent=state.config.mode==='survival'?'Survival time limit':'Duration'
  $('groups').innerHTML=value.ranges.map((range,i)=>{
    const toggle=op=>`<label><input type="checkbox" value="${op}" ${value.ops.includes(op)?'checked':''}>${labels[op]}</label>`
    const fields=range.map((n,j)=>`<input aria-label="${labels[i*2]} ${j<2?'first':'second'} ${j%2?'maximum':'minimum'}" inputmode="numeric" required value="${n}">`)
    return `<div class="group"><div class="toggles">${toggle(i*2)}${toggle(i*2+1)}</div>
      <div class="ranges">${fields[0]}–${fields[1]}<span>${i?'×':'+'}</span>${fields[2]}–${fields[3]}</div>
      <div class="note">${i?'Division reverses the product.':'Subtraction reverses the sum.'}</div></div>`
  }).join('')
}
$('settings').onclick=()=>{
  $('useKeypad').checked=keypad.enabled
  edit(state.config)
  $('options').showModal()
}
$('cancel').onclick=()=>$('options').close()
$('reset').onclick=()=>edit(defaults)
$('rules').onsubmit=e=>{
  e.preventDefault()
  if(state.players[0].id!==state.you){
    keypad.save($('useKeypad').checked)
    $('options').close()
    return
  }
  clearFeedback($('rules'))
  const ops=[...document.querySelectorAll('#groups :checked')].map(el=>+el.value)
  if(!ops.length) return feedback($('groups').querySelector('input'),'Pick at least one operation.')
  const fields=[...document.querySelectorAll('.ranges input')]
  for(const [i,field] of fields.entries()){
    if(!/^\d{1,3}$/.test(field.value)) return feedback(field,'Use a whole number from 0 to 999.')
    if(i%2 && +field.value < +fields[i-1].value) return feedback(field,'The maximum must be at least '+fields[i-1].value+'.')
  }
  const ranges=[...document.querySelectorAll('.ranges')].map(group=>[...group.querySelectorAll('input')].map(el=>+el.value))
  const seconds=+$('rules').elements.seconds.value
  if(ops.includes(3) && !ranges[1][1]) return feedback(fields[5],'Division needs a nonzero first factor.')
  keypad.save($('useKeypad').checked)
  const config={...state.config,ops,ranges,seconds,shared:$('shared').checked}
  if(JSON.stringify(config)!==JSON.stringify(state.config)) send({config})
  $('options').close()
}

if(sessionStorage.seat && performance.getEntriesByType('navigation')[0]?.type==='reload'){
  const {code,token}=JSON.parse(sessionStorage.seat)
  $('home').hidden=true
  connect(code,{resume:token})
}

const starKey='zetaduel.githubStars'
function showStars(count){
  if(!Number.isSafeInteger(count) || count<0) return
  const formatted=count.toLocaleString()
  $('starCount').textContent=formatted
  $('stars').hidden=false
  $('stars').closest('a').setAttribute('aria-label',
    'View ZetaDuel on GitHub, '+formatted+(count===1?' star':' stars'))
}
try{showStars(JSON.parse(localStorage.getItem(starKey)))}catch{}
async function updateStars(){
  if(document.hidden || $('home').hidden) return
  try{
    const response=await fetch('https://api.github.com/repos/anejmeldeen/zetaduel',{
      referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)
    })
    if(!response.ok) return
    const {stargazers_count:count}=await response.json()
    if(!Number.isSafeInteger(count) || count<0) return
    showStars(count)
    localStorage.setItem(starKey,JSON.stringify(count))
  }catch{
    // Leave the link usable and keep the last count if GitHub is unavailable.
  }
}
updateStars()
setInterval(updateStars,90000)
document.addEventListener('visibilitychange',updateStars)
