const $=id=>document.getElementById(id)
let peer,send,state,deadline,timeout
const invite=new URLSearchParams(location.search).get('room')
$('code').value=invite||''
$('nickname').value=sessionStorage.nickname||''
$('leave').onclick=()=>{
  sessionStorage.removeItem('seat')
  send({exit:true})
  location.replace(location.pathname)
}
$('start').onclick=()=>send(state.phase==='done'?{continue:true}:{start:true})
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
function fail(message){
  clearTimeout(timeout)
  const old=peer
  peer=null
  old?.close()
  state=null
  $('home').hidden=false
  $('room').hidden=true
  $('options').close()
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
  timeout=setTimeout(()=>fail('Could not connect. Check your network and try again.'),15000)
  const client=peer=new WebSocket(location.origin.replace(/^http/,'ws')+'/room/'+code)
  send=m=>client.send(JSON.stringify(m))
  client.onopen=()=>send(hello)
  client.onmessage=e=>{if(peer===client) receive(e.data)}
  client.onclose=()=>{if(peer===client) fail('Disconnected. Please try again.')}
}
$('code').onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();$('join').click()}
}
$('nickname').onkeydown=e=>{if($('code').value) $('code').onkeydown(e)}
function tick(){
  if(!state || !['play','count'].includes(state.phase)) return
  const t=Math.max(0,Math.ceil((deadline-performance.now())/1000))
  $('title').textContent=state.phase==='count'?t||'Go!':Math.floor(t/60)+':'+String(t%60).padStart(2,'0')
}
setInterval(tick,80)
function receive(raw){
  const s=JSON.parse(raw)
  if(s.error){
    sessionStorage.removeItem('seat')
    return fail(s.error)
  }
  sessionStorage.seat=JSON.stringify({code:s.code,token:s.token})
  clearTimeout(timeout)
  const host=s.players[0].id===s.you
  const lobby=s.phase==='lobby', play=s.phase==='play',done=s.phase==='done'
  const sorted=[...s.players].sort((a,b)=>b.score-a.score)
  const winners=sorted.filter(p=>p.score===sorted[0].score)
  const changed=state?.phase!==s.phase || state?.players.find(p=>p.id===s.you)?.score!==s.players.find(p=>p.id===s.you).score
  const previous=state
  state=s
  deadline=performance.now()+s.left
  $('home').hidden=true
  $('room').hidden=false
  $('copy').hidden=!lobby
  $('settings').hidden=!host || !lobby
  $('leave').hidden=!lobby
  $('room').dataset.phase=s.phase
  if(!lobby){
    $('options').close()
    $('inviteLink').hidden=true
  }
  $('start').hidden=!done && !(host && lobby)
  $('start').disabled=!done && !s.canStart
  $('start').textContent=done?'Continue':'Start match'
  $('math').hidden=!play
  if(lobby) $('title').textContent=s.code
  if(done) $('title').textContent=winners.length>1?'Tie game!':winners[0].name+' wins!'
  tick()
  if(play && changed){
    $('question').textContent=s.question.join(' ')+' ='
    $('answer').value=''
    $('answer').focus()
  }
  $('hint').hidden=lobby
  $('hint').textContent=done?'Final scores':play?'Live scores':'Get ready'
  const refocus=document.activeElement?.id==='ready'
  $('scores').replaceChildren(...sorted.map(p=>{
    const row=document.createElement('div')
    row.className='player'
    const icon=document.createElement('i'),score=document.createElement('b')
    icon.innerHTML='<svg viewBox="6 1 23 21" shape-rendering="crispEdges"><use href="#runner"/></svg>'
    icon.style.color=['#214bff','#ff6047','#009875','#e59b00','#9741ef','#dd4181','#009cc0','#444'][p.id]
    row.append(icon,p.name+(p.id===s.you?' (you)':''))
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
      row.append(score)
    }
    return row
  }))
  if(refocus) $('ready')?.focus({preventScroll:true})
}
$('answer').oninput=e=>{
  const value=e.target.value=e.target.value.replace(/\D/g,'')
  if(value && state?.phase==='play') send({index:state.players.find(p=>p.id===state.you).score,answer:Number(value)})
}

const defaults={ops:[0,1,2,3],ranges:[[2,100,2,100],[2,12,2,100]],seconds:120,shared:false}

const labels=['Addition','Subtraction','Multiplication','Division']
function edit(value){
  clearFeedback($('rules'))
  $('rules').elements.seconds.value=String(value.seconds)
  $('shared').checked=value.shared
  $('groups').innerHTML=value.ranges.map((range,i)=>{
    const toggle=op=>`<label><input type="checkbox" value="${op}" ${value.ops.includes(op)?'checked':''}>${labels[op]}</label>`
    const fields=range.map((n,j)=>`<input aria-label="${labels[i*2]} ${j<2?'first':'second'} ${j%2?'maximum':'minimum'}" inputmode="numeric" required value="${n}">`)
    return `<div class="group"><div class="toggles">${toggle(i*2)}${toggle(i*2+1)}</div>
      <div class="ranges">${fields[0]}–${fields[1]}<span>${i?'×':'+'}</span>${fields[2]}–${fields[3]}</div>
      <div class="note">${i?'Division reverses the product.':'Subtraction reverses the sum.'}</div></div>`
  }).join('')
}
$('settings').onclick=()=>{edit(state.config);$('options').showModal()}
$('cancel').onclick=()=>$('options').close()
$('reset').onclick=()=>edit(defaults)
$('rules').onsubmit=e=>{
  e.preventDefault()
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
  send({config:{ops,ranges,seconds,shared:$('shared').checked}})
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
