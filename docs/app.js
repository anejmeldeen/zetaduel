import {soloProblem} from './problems.js'
import {matches,confirmed} from './answers.js'
import {keypadPreference} from './keypad.js'

const $=id=>document.getElementById(id)
let peer,state,deadline,timeout,preview,run
let recovery,lastReply,pingSent
function savedSeat(){
  try{return JSON.parse(sessionStorage.getItem('seat'))}catch{return null}
}
const invite=new URLSearchParams(location.search).get('room')
$('code').value=invite||''
$('nickname').value=sessionStorage.nickname||''
$('leave').onclick=()=>{
  if(state && !state.watch && ['count','play'].includes(state.phase)){
    if(run) return soloAction('lobby')
    if(recovery){
      recovery.withdraw=state.roundId
      mascot($('connection'),'Returning to the lobby when you reconnect…')
      return
    }
    send({lobby:true})
    return
  }
  sessionStorage.removeItem('seat')
  if(peer?.readyState===WebSocket.OPEN) send({exit:true})
  clearInvite()
  showMenu('')
}
function clearInvite(){
  history.replaceState(null,'',location.pathname)
  $('code').value=''
  $('inviteLink').hidden=true
  $('copy').textContent='Copy invite link'
}
$('start').onclick=()=>run?soloAction('continue'):send(state.phase==='done'?{continue:true}:{start:true})
$('replay').onclick=()=>soloAction('replay')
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
  mascot(note,message)
  field.setAttribute('aria-invalid','true')
  field.setAttribute('aria-describedby',note.id)
  field.focus()
}
function mascot(note,message){
  if(!message) return note.replaceChildren()
  if(note.textContent===message && note.querySelector('svg')) return
  const bubble=document.createElement('span')
  bubble.textContent=message
  note.innerHTML='<svg viewBox="6 1 23 21" shape-rendering="crispEdges" aria-hidden="true"><use href="#runner"/></svg>'
  note.append(bubble)
}
$('entry').oninput=()=>{
  clearFeedback($('entry'))
  if(!peer) $('error').textContent=''
}
$('rules').oninput=()=>clearFeedback($('rules'))
function closePeer(){
  clearTimeout(timeout)
  const old=peer
  peer=null
  old?.close()
}
function showMenu(message){
  closePeer()
  setRecovery(null)
  state=preview=run=null
  syncSoloReload()
  updatePad()
  $('home').hidden=false
  $('room').hidden=true
  $('options').close()
  $('colors').close()
  $('kickDialog').close()
  mascot($('error'),message)
  $('entry').removeAttribute('aria-busy')
  $('create').textContent='Create room'
  $('join').textContent='Join room'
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
  const seat=savedSeat()
  const owner=seat?.name??sessionStorage.nickname
  if(joining && seat?.code===code && seat.token && owner?.toLowerCase()===name.toLowerCase()){
    return connect(code,{resume:seat.token})
  }
  sessionStorage.nickname=name
  const saved=sessionStorage.getItem('zetaduel.color')
  connect(code,{name,create:!joining,preferredColor:saved===null?null:Number(saved)})
}
function send(message){
  if(recovery && !message.resume) return
  if(peer?.readyState===WebSocket.OPEN) peer.send(JSON.stringify(message))
}
function setRecovery(value){
  recovery=value
  for(const id of ['setup','actions','scores','battle']) $(id).inert=!!value
  if(!value) mascot($('connection'),'')
}
function resumeRoom(){
  if(!recovery || peer) return
  clearTimeout(timeout)
  connect(recovery.code,{resume:recovery.token})
}
function retryRoom(code,token){
  closePeer()
  if(!recovery){
    setRecovery({code,token,started:performance.now(),attempts:0})
    if(state){
      mascot($('connection'),'Reconnecting to your room…')
      for(const id of ['options','colors','kickDialog']) $(id).close()
    }else{
      $('home').hidden=false
      mascot($('error'),'Reconnecting to your room…')
    }
  }
  const remaining=30000-(performance.now()-recovery.started)
  if(remaining<=0){
    $('code').value=code
    return showMenu('Couldn’t reconnect. Try joining your room again.')
  }
  timeout=setTimeout(resumeRoom,Math.min(remaining,2000,250*2**recovery.attempts++))
}
function checkRoom(now){
  if(!state || run || recovery) return
  // A stalled answer or an unanswered idle check can signal a half-open socket.
  if((preview && now-preview.sentAt>=3500) || (pingSent && now-pingSent>=4000)){
    retryRoom(state.code,state.token)
  }else if(!pingSent && now-lastReply>=10000){
    pingSent=now
    send({ping:true})
  }
}
function connect(code,hello){
  $('create').disabled=$('join').disabled=true
  $('entry').setAttribute('aria-busy','true')
  $(hello.create?'create':'join').textContent='Connecting…'
  const client=peer=new WebSocket(location.origin.replace(/^http/,'ws')+'/room/'+code)
  function lost(message){
    if(peer!==client) return
    if(run) return retrySolo()
    const token=state?.token??hello.resume
    if(token) return retryRoom(code,token)
    showMenu(message)
  }
  timeout=setTimeout(()=>{
    lost('Could not connect. Check your network and try again.')
  },recovery?4000:run || hello.resume?5000:15000)
  client.onopen=()=>{
    if(peer!==client) return
    if(run?.restartSolo){
      hello.opening=state.roundId
      hello.elapsed=Math.round(performance.now()-run.started)
    }
    send(hello)
  }
  client.onmessage=e=>{if(peer===client) receive(e.data,hello.resume)}
  client.onclose=e=>{
    if(peer!==client) return
    console.warn('Room connection closed',{code:e.code,online:navigator.onLine,phase:state?.phase})
    // Another tab took this seat. Don't fight it for the connection.
    if(e.reason==='Reconnected'){
      if(run) return detachSolo()
      sessionStorage.removeItem('seat')
      return showMenu('This seat is open in another tab.')
    }
    lost('Disconnected. Please try again.')
  }
}
function reconnectSolo(){
  if(!run || run.detached || peer) return
  clearTimeout(timeout)
  const resume=state.token
  connect(state.code,run.restartSolo?{resume,restartSolo:run.restartSolo}:{resume,keepSolo:state.roundId})
}
function retrySolo(){
  closePeer()
  run.connected=false
  if(run.action==='replay') return soloAction('replay')
  run.disconnectedAt??=performance.now()
  if(performance.now()-run.disconnectedAt>=30000) return detachSolo()
  mascot($('connection'),state.phase==='play'?'Keep playing! Reconnecting…':'Reconnecting…')
  timeout=setTimeout(reconnectSolo,Math.min(4000,400*2**run.attempts++))
}
window.addEventListener('online',()=>recovery?resumeRoom():reconnectSolo())
// A socket closing as the old page unloads shouldn't switch it back to the menu.
window.addEventListener('pagehide',e=>{
  if(!e.persisted && peer) peer.onclose=null
})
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
const powers={
  time:{name:'Time',color:'#214bff',path:'M5 0h6v2H9v1h3v1h2v2h1v6h-1v2h-2v1H4v-1H2v-2H1V6h1V4h2V3h3V2H5zM5 5v1H4v1H3v4h1v1h1v1h6v-1h1v-1h1V7h-1V6h-1V5zM7 6h2v3h2v2H7z',
    hint:'Add 10 seconds to your clock.',survival:'Add 10 seconds, up to the round limit.'},
  multiply:{name:'Multiply',color:'#d44632',path:'M2 1h3v2h2v2h2V3h2V1h3v3h-1v2h-2v1h-1v2h1v1h2v2h1v3h-3v-2H9v-2H7v2H5v2H2v-3h1v-2h2V9h1V7H5V6H3V4H2z',
    hint:'Give every unshielded rival a problem like 97 × 46 after their current one.'},
  shield:{name:'Shield',color:'#008166',path:'M6 0h4v1h3v1h2v7h-1v2h-2v2h-2v2H9v1H7v-1H6v-2H4v-2H2V9H1V2h2V1h3zM8 3v10h1v-2h2V9h1V8h1V4h-3V3z',
    hint:'Block new attacks for 15 seconds. Queued challenges stay.',
    survival:'Block new attacks and time steals for 15 seconds. Your clock keeps ticking.'},
  rush:{name:'Rush',color:'#c17600',path:'M7 0h7v2h-2v2h-2v2h4v2h-2v2h-2v2H8v2H6v2H4v-3h1v-3h1V9H2V7h1V5h1V3h2V1h1z',
    hint:'Earn double points on your next 3 scoring solves within 12 seconds.',
    survival:'Gain 6s per scoring solve for 12 seconds, up to 3 solves.'},
  siphon:{name:'Siphon',color:'#853cdb',path:'M0 1h2v1h2v1h2v2h2v6H6v2H4v1H2v1H0v-4h2V9h2V7H2V5H0zM8 1h2v1h2v1h2v2h2v6h-2v2h-2v1h-2v1H8v-4h2V9h2V7h-2V5H8z',
    hint:'Take up to 5s from the top unshielded scorer. They keep at least 1s.',
    survival:'Take up to 5s from the longest unshielded clock. Leave at least 1s.'}
}
function powerIcon(power){
  return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${power.path}"/></svg>`
}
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
for(const [key,power] of Object.entries(powers)){
  const button=document.createElement('button')
  button.dataset.equip=key
  button.style.setProperty('--icon',power.color)
  button.innerHTML=powerIcon(power)
  button.append(power.name)
  button.onclick=()=>send({equip:key})
  $('powers').append(button)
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
function confirmKick(player){
  const dialog=$('kickDialog')
  dialog.dataset.seat=player.seat
  drawBlob($('kickBlob'),player.color)
  $('kickName').textContent=player.name
  dialog.showModal()
}
$('cancelKick').onclick=()=>$('kickDialog').close()
$('confirmKick').onclick=()=>{
  const dialog=$('kickDialog')
  if(!dialog.open) return
  send({kick:Number(dialog.dataset.seat)})
  dialog.close()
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
    const power=powers[s.ability]
    mascot($('equipmentHint'),mode==='survival' && power.survival || power.hint)
  }
}
function setClock(el,value){
  if(el.textContent!==value) el.textContent=value
}
function playerEffect(row,player){
  const icon=row.querySelector('i')
  const effect=player.effect
  if(!effect){
    icon.querySelector('.effect')?.remove()
    return
  }
  let badge=icon.querySelector('.effect')
  if(!badge){
    const power=powers[effect.ability]
    badge=document.createElement('span')
    badge.className='effect'
    badge.style.color=power.color
    badge.title=power.name+' active'
    badge.setAttribute('role','img')
    badge.setAttribute('aria-label',badge.title)
    badge.innerHTML=powerIcon(power)
    icon.append(badge)
  }
  badge.dataset.expires=receivedAt+effect.left
}
function tick(){
  const now=performance.now()
  checkRoom(now)
  // A broken link can go silent without delivering a WebSocket close event.
  if(run?.connected && run.awaitingSince!=null && now-run.awaitingSince>=5000) retrySolo()
  if(!state || !['play','count'].includes(state.phase)) return
  const remaining=deadline-now
  if(run && remaining<=0) return finishSolo()
  if(state.watch){
    if(state.phase==='count') setClock($('matchStatus'),'Starting in '+Math.max(1,Math.ceil(remaining/1000)))
  }else if(state.phase==='count'){
    setClock($('title'),String(Math.max(0,Math.ceil(remaining/1000))||'Go!'))
    return
  }
  if(!state.watch){
    setClock($('title'),me(state).out?'Time’s up':clock(remaining))
    $('title').classList.toggle('urgent',!me(state).out && remaining<=5000)
  }
  if(state.question && state.config.abilities){
    const elapsed=now-receivedAt
    const effect=Math.ceil((state.effectLeft-elapsed)/1000)
    const rush=state.ability==='rush'
    const label=state.spent && effect>0?(rush?state.charges+' left · ':'')+effect+'s':
      powers[state.ability].name+(state.spent?' · Used':'')
    setClock($('powerName'),label)
    $('activate').classList.toggle('active',effect>0)
    const source=preview?preview.source:state.source
    const incoming=Math.max(0,state.pending-(preview?.source?1:0))
    const streak=state.streak.filter(t=>t>elapsed).length
    const info=source?'Challenge from '+source+' · No points':
      state.config.mode==='survival'?'Combo '+streak+'/3':''
    setClock($('roundInfo'),[info,incoming?incoming+' incoming':''].filter(Boolean).join(' · '))
  }
  for(const badge of document.querySelectorAll('[data-expires]')){
    if(now>=Number(badge.dataset.expires)) badge.remove()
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
  if($('answer').value!==value) $('answer').value=value
  if(!value || preview) return
  const answer=factor?value.replaceAll('×','x'):Number(value)
  if(!matches(state.question,answer)) return
  if(run){
    if(performance.now()>=deadline) return finishSolo()
    const message={roundId:state.roundId,index:state.index,answer}
    if(!run.detached) run.pending.set(state.index,message)
    if(run.connected){
      run.awaitingSince??=performance.now()
      send(message)
    }
    state.index++
    me(state).score=state.index
    state.question=soloProblem(state.config,state.roundId,state.index).slice(0,3)
    $('player-'+state.you).querySelector('b').textContent=state.index
    displayQuestion(state.question)
    return
  }
  const submission={roundId:state.roundId,index:state.index,answer}
  send(submission)
  if(state.preview){
    preview={...state.preview,roundId:state.roundId,index:state.index+1,submission,sentAt:performance.now()}
    displayQuestion(preview.question)
    tick()
  }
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
  if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing) return
  const replayKey=e.key===' ' || e.key==='Enter'
  if(replayKey && !e.shiftKey && state?.phase==='done' && !$('replay').hidden && e.target!==$('start')){
    e.preventDefault()
    if(!e.repeat) $('replay').click()
    return
  }
  if(state?.phase!=='play' || !state.question) return
  // Holding Space through a replay must not type separators into the next Primes answer.
  if(e.key===' ' && e.repeat) return e.preventDefault()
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
function displayQuestion(question){
  $('question').textContent=(question[1]==='factor'?question[0]:question.join(' '))+' ='
  $('answer').value=''
  focusAnswer()
}
function notify(message){
  clearTimeout(noticeTimer)
  $('notice').textContent=message
  if(message) noticeTimer=setTimeout(()=>$('notice').textContent='',2300)
}
function renderRound(s,previous){
  const factor=s.question?.[1]==='factor'
  const active=s.phase==='play' && !!s.question
  const abilities=active && s.config.abilities
  const changed=!previous || previous.phase!==s.phase || previous.roundId!==s.roundId ||
    !!previous.question!==active || !!previous.watch!==!!s.watch
  if(changed){
    $('math').hidden=!active
    $('math').classList.toggle('factor',factor)
    const wide=s.config.ranges.some((range,i)=>range[1]>(i?12:100) || range[3]>100)
    $('math').classList.toggle('wide',!factor && wide)
    $('roundInfo').hidden=s.phase!=='play' || !!s.watch || (active && !abilities && !factor)
    $('battle').hidden=$('activate').hidden=!abilities
    if(abilities) $('powerIcon').innerHTML=powerIcon(powers[s.ability])
    $('extra').textContent=factor?'×':'C'
    $('extra').setAttribute('aria-label',factor?'Multiply':'Clear')
    $('roundInfo').textContent=!active?'Watching the remaining players':factor?'Use × or *':''
    $('answer').maxLength=factor?11:6
    $('answer').inputMode=factor?'text':'numeric'
    updatePad()
  }
  if(abilities && (changed || s.spent!==previous.spent)){
    $('activate').disabled=s.spent
    $('hotkey').hidden=s.spent || keypad.enabled
    $('activate').setAttribute('aria-label',s.spent?powers[s.ability].name+' used':'Use '+powers[s.ability].name)
  }
  if(s.notice?.at!==previous?.notice?.at || changed) notify(s.notice?.text||'')
  if(!active) preview=null
  else if(changed || previous.index!==s.index){
    const keep=confirmed(preview,s)
    preview=null
    if(!keep) displayQuestion(s.question)
    else if($('answer').value) typeAnswer($('answer').value)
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
    const newBest=record.recent.find(item=>item.id===s.roundId)?.newBest
    $('best').classList.toggle('feedback',!!newBest)
    if(newBest) mascot($('best'),'New personal best!')
    else $('best').textContent='Personal best · '+record.best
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
function watchedProblem(question){
  if(!question) return ''
  return question[1]==='factor'?'Factor '+question[0]:question.join(' ')
}
function activeSoloRound(s){
  return s?.solo && s.phase==='play'?s.roundId:undefined
}
// Only an active solo tab gets the fast navigation path. Refresh the marker
// while playing so it expires by itself if the tab disappears.
let soloMarker
function markSolo(){
  navigator.serviceWorker?.controller?.postMessage({type:'solo',active:!!activeSoloRound(state)})
}
function syncSoloReload(){
  if(!navigator.serviceWorker) return
  clearInterval(soloMarker)
  if(activeSoloRound(state)){
    navigator.serviceWorker.register('/solo-worker.js').catch(()=>{})
    soloMarker=setInterval(markSolo,20000)
  }
  markSolo()
}
navigator.serviceWorker?.addEventListener('controllerchange',markSolo)
// A solo attempt owns its clock, input and score. The room independently
// checks the same problems for spectators and acknowledges solves by index.
function restoreSolo({code,token,restartSolo,solo}){
  const {config,player,roundId}=solo
  render({code,token,config,roundId,solo:true,phase:'play',index:0,
    players:[{...player,score:0,out:false}],you:player.id,
    question:soloProblem(config,roundId,0).slice(0,3),left:config.seconds*1000})
  run.connected=false
  run.restartSolo=restartSolo
}
function finishSolo(){
  if(!activeSoloRound(state)) return
  run.awaitingSince??=performance.now()
  if(!run.detached) sessionStorage.seat=JSON.stringify({code:state.code,token:state.token})
  render({...state,phase:'done',question:null,left:0,winners:[state.you]})
}
function detachSolo(){
  closePeer()
  sessionStorage.removeItem('seat')
  run.connected=false
  run.detached=true
  run.pending.clear()
  state.players=[me(state)]
  $('replay').hidden=state.phase!=='done'
  mascot($('connection'),state.phase==='play'?'Playing offline. Keep going!':'Offline · You can play again')
  if(run.action) soloAction(run.action)
}
function soloAction(action){
  if(run.detached || (!run.connected && (action==='replay' || !run.restartSolo))){
    if(action==='replay'){
      const solo={player:me(state),config:state.config,roundId:crypto.randomUUID()}
      closePeer()
      restoreSolo({code:state.code,solo})
      return detachSolo()
    }
    sessionStorage.removeItem('seat')
    clearInvite()
    return showMenu('Room disconnected. Create a room to play online.')
  }
  // Results can appear just before the room's final message.
  if(!run.connected || (state.phase==='done' && !run.roomDone)){
    run.action=action
    return
  }
  run.awaitingSince??=performance.now()
  send({[action]:true})
}
function syncSolo(s){
  const rejoined=!run.connected
  run.connected=true
  run.restartSolo=null
  run.disconnectedAt=null
  run.attempts=0
  run.roomDone=s.phase==='done'
  if(rejoined) mascot($('connection'),'')
  const before=run.pending.size
  for(const index of run.pending.keys()){
    if(index<s.index || run.roomDone) run.pending.delete(index)
  }
  if(rejoined || before!==run.pending.size || run.roomDone){
    run.awaitingSince=run.pending.size?performance.now():null
  }
  if(rejoined && !run.roomDone){
    for(const message of run.pending.values()) send(message)
  }
  if(run.action && (run.roomDone || state.phase==='play')){
    const action=run.action
    run.action=null
    send({[action==='lobby' && run.roomDone?'continue':action]:true})
  }
  // Acknowledgements can arrive after further solves or even local expiry.
  if(state.phase==='done' && !run.roomDone){
    run.awaitingSince??=performance.now()
    return
  }
  if(s.index<state.index){
    s.index=state.index
    me(s).score=me(state).score
    if(!run.roomDone) s.question=state.question
  }
  render(s)
}
function receive(raw,resume){
  const s=JSON.parse(raw)
  lastReply=performance.now()
  pingSent=null
  if(s.pong) return
  if(s.feedback) return notify(s.feedback)
  if(s.error){
    if(s.kicked || resume){
      const seat=savedSeat()
      if(seat && !s.kicked) $('code').value=seat.code
      sessionStorage.removeItem('seat')
    }
    if(s.kicked) clearInvite()
    if(run && !s.kicked) return detachSolo()
    return showMenu(s.error)
  }
  clearTimeout(timeout)
  if(recovery){
    const {withdraw}=recovery
    setRecovery(null)
    mascot($('error'),'')
    if(withdraw && withdraw===s.roundId && !s.watch && ['count','play'].includes(s.phase)){
      send({lobby:true})
    }else if(preview && s.phase==='play' && s.question && s.roundId===preview.roundId &&
      s.index===preview.submission.index && s.source===state.source &&
      s.question.every((v,i)=>v===state.question[i])){
      // Retry a lost answer only if the room still expects that exact problem.
      preview.sentAt=lastReply
      send(preview.submission)
    }
  }
  if(run && state.phase==='done' && s.phase==='play' && s.roundId===state.roundId) return syncSolo(s)
  const restartSolo=activeSoloRound(s)
  if(state?.token!==s.token || activeSoloRound(state)!==restartSolo || (run?.restartSolo && s.restart)){
    const solo=s.restart && {roundId:s.restart.roundId,config:s.config,player:me(s)}
    sessionStorage.seat=JSON.stringify({code:s.code,token:s.token,name:me(s).name,restartSolo,solo})
  }
  if(!state || me(state).color!==me(s).color) sessionStorage.setItem('zetaduel.color',me(s).color)
  if(run && s.solo && s.roundId===state.roundId) return syncSolo(s)
  render(s)
}
function render(s){
  const host=s.players[0].id===s.you
  const lobby=s.phase==='lobby', play=s.phase==='play',done=s.phase==='done'
  const watching=!!s.watch
  const sorted=s.players.filter(p=>!p.waiting).sort((a,b)=>
    Number(s.winners?.includes(b.id))-Number(s.winners?.includes(a.id)) ||
    (play && s.config.mode==='survival'?b.left-a.left:0) || b.score-a.score)
  const winners=s.players.filter(p=>s.winners?.includes(p.id))
  const previous=state
  if(!s.solo){
    if(run) mascot($('connection'),'')
    run=null
  }else if(!run || previous.roundId!==s.roundId){
    run={pending:new Map(),connected:true,attempts:0,started:performance.now(),roomDone:done}
  }
  state=s
  if(activeSoloRound(s)!==activeSoloRound(previous)) syncSoloReload()
  receivedAt=performance.now()
  const sameSolo=s.solo && s.phase==='play' && previous?.roundId===s.roundId
  deadline=sameSolo?Math.min(deadline,receivedAt+s.left):receivedAt+s.left
  const sameView=play && previous?.phase==='play' && !!previous.watch===watching
  if(sameView){
    renderRound(s,previous)
    // Most messages only change scores and clocks. Keep the input and SVGs mounted.
    if(s.players.length===previous.players.length && s.players.every((p,i)=>{
      const old=previous.players[i]
      return old.id===p.id && old.offline===p.offline && old.out===p.out && old.waiting===p.waiting
    })){
      for(const [order,p] of sorted.entries()){
        const row=$('player-'+p.id)
        if(!p.offline) setClock(row.querySelector('b'),String(p.score))
        if(watching) setClock(row.querySelector('.problem'),watchedProblem(s.watch[p.id]))
        if(s.config.abilities) playerEffect(row,p)
        if(row.style.order!==String(order)) row.style.order=order
        const timer=row.querySelector('[data-clock]')
        if(timer) timer.dataset.clock=p.left
      }
      tick()
      return
    }
  }
  $('home').hidden=true
  $('room').hidden=false
  $('copy').hidden=!lobby
  $('settings').hidden=!lobby
  $('leave').hidden=done && !watching
  $('leave').textContent=lobby || watching?'← Exit lobby':'← Go to lobby'
  $('room').dataset.phase=watching?'watch':s.phase
  $('watchHint').hidden=$('matchStatus').hidden=!watching
  if(watching){
    $('matchStatus').textContent=done?'Round over':'In game'
    mascot($('watchHint'),done?'Waiting for the players to return.':'You’re spectating. You can play next round!')
  }
  $('room').classList.toggle('solo',s.solo)
  if($('kickDialog').open){
    const target=s.players.find(p=>p.seat===Number($('kickDialog').dataset.seat))
    if(!host || !lobby || !target) $('kickDialog').close()
    else drawBlob($('kickBlob'),target.color)
  }
  if(lobby && $('options').open && (previous?.players[0].id!==s.players[0].id ||
    (!host && JSON.stringify(previous?.config)!==JSON.stringify(s.config)))){
    edit(s.config)
  }
  if(!lobby){
    $('options').close()
    $('colors').close()
    $('inviteLink').hidden=true
  }
  $('start').hidden=watching || (!done && !(host && lobby))
  $('start').disabled=!done && !s.canStart
  $('start').textContent=done?'Continue':s.players.length===1 && s.canStart?'Start solo':'Start match'
  $('record').hidden=!(done && s.solo)
  $('replay').hidden=$('record').hidden || s.players.length>1
  $('scores').hidden=done && s.solo
  $('setup').hidden=!lobby
  if(lobby) setup(s,host)
  $('title').classList.remove('urgent')
  if(lobby || watching) $('title').textContent=s.code
  if(done && !watching) $('title').textContent=!winners.length?'Game over':winners.length>1?'Tie game!':winners[0].name+' wins!'
  if(!sameView) renderRound(s,previous)
  $('hint').hidden=lobby || play || watching
  $('hint').textContent=done?'Final scores':'Get ready'
  if(done && s.solo){
    soloResults(s)
    if(run.detached) mascot($('connection'),'Offline · You can play again')
    else if(!run.connected) mascot($('connection'),'Reconnecting…')
  }
  const refocus=document.activeElement?.id
  if($('colors').open) updateColors()
  $('scores').replaceChildren(...sorted.map(p=>{
    const row=document.createElement('div')
    row.className='player'
    row.id='player-'+p.id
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
    if(play && p.effect) playerEffect(row,p)
    if(watching && play){
      const problem=document.createElement('div')
      problem.className='problem'
      problem.textContent=watchedProblem(s.watch[p.id])
      row.append(problem)
    }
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
      if(host) icon.append(star)
      else row.prepend(star)
    }
    if(lobby && p.id===s.you){
      const toggle=document.createElement('button')
      toggle.id='ready'
      toggle.setAttribute('aria-pressed',String(p.ready))
      toggle.textContent=p.ready?'Ready ✓':'Ready'
      toggle.onclick=()=>send({ready:!p.ready})
      row.append(toggle)
    }else{
      score.textContent=p.offline?'Reconnecting…':lobby?(p.ready?'Ready ✓':'Not ready'):p.score
      if(lobby && p.ready) score.className='ready'
      if(play && !s.solo && !p.offline && (watching || s.config.abilities)){
        const timer=document.createElement('time')
        if(p.out) timer.textContent='Out'
        else timer.dataset.clock=p.left
        row.append(timer)
      }
      if(done && s.winners.includes(p.id)) row.classList.add('winner')
      row.append(score)
      if(lobby && host){
        const button=document.createElement('button')
        button.className='kick'
        button.innerHTML='<svg viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M0 0h2v1h1v1h2V1h1V0h2v2H7v1H6v2h1v1h1v2H6V7H5V6H3v1H2v1H0V6h1V5h1V3H1V2H0z"/></svg>'
        button.title='Kick '+p.name
        button.setAttribute('aria-label',button.title)
        button.setAttribute('aria-haspopup','dialog')
        button.onclick=()=>confirmKick(p)
        row.prepend(button)
      }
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

const seat=performance.getEntriesByType('navigation')[0]?.type==='reload'?savedSeat():null
if(seat?.token && /^[A-Z]{5}$/.test(seat.code)){
  const {code,token,restartSolo,solo}=seat
  connect(code,{resume:token,restartSolo})
  if(restartSolo && solo?.roundId) restoreSolo(seat)
}else $('home').hidden=false

const starKey='zetaduel.githubStars'
function showStars(count){
  if(!Number.isSafeInteger(count) || count<0) return
  const formatted=count.toLocaleString()
  $('starCount').textContent=formatted
  $('stars').classList.remove('pending')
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
