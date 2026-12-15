const $=id=>document.getElementById(id)
let peer,send,state,deadline,timeout
const invite=new URLSearchParams(location.search).get('room')
$('code').value=invite||''
$('nickname').value=sessionStorage.nickname||''
$('leave').onclick=()=>location.assign(location.pathname)
$('start').onclick=()=>send({start:true})
$('copy').onclick=async()=>{
  const link=location.origin+location.pathname+'?room='+state.code
  try{
    await navigator.clipboard.writeText(link)
    $('copy').textContent='Copied!'
    setTimeout(()=>$('copy').textContent='Copy invite link',1800)
  }catch{prompt('Invite link',link)}
}
function fail(message){
  clearTimeout(timeout)
  const old=peer
  peer=null
  old?.close()
  state=null
  $('home').hidden=false
  $('room').hidden=true
  $('error').textContent=message
  $('create').disabled=$('join').disabled=false
}
$('entry').onsubmit=e=>{
  e.preventDefault()
  const name=$('nickname').value.trim()
  const joining=e.submitter===$('join') || (e.submitter==null && $('code').value)
  const code=joining?$('code').value.trim().toUpperCase():Array.from({length:5},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random()*24)]).join('')
  if(!name) return fail('Enter your name.')
  if(!/^[A-Z]{5}$/.test(code)) return fail('Enter a five-letter room code.')
  sessionStorage.nickname=name
  $('create').disabled=$('join').disabled=true
  $('error').textContent='Connecting…'
  timeout=setTimeout(()=>fail('Could not connect. Check your network and try again.'),15000)
  const client=peer=new WebSocket(location.origin.replace(/^http/,'ws')+'/room/'+code)
  send=m=>client.send(JSON.stringify(m))
  client.onopen=()=>send({name,create:!joining})
  client.onmessage=e=>{if(peer===client) receive(e.data)}
  client.onclose=()=>{if(peer===client) fail('Disconnected. Please try again.')}
}
$('code').onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();$('join').click()}
}
if(invite) $('nickname').onkeydown=$('code').onkeydown
function tick(){
  if(!state || !['play','count'].includes(state.phase)) return
  const t=Math.max(0,Math.ceil((deadline-performance.now())/1000))
  $('title').textContent=state.phase==='count'?t||'Go!':Math.floor(t/60)+':'+String(t%60).padStart(2,'0')
}
setInterval(tick,80)
function receive(raw){
  const s=JSON.parse(raw)
  if(s.error) return fail(s.error)
  clearTimeout(timeout)
  const host=s.players[0].id===s.you
  const lobby=s.phase==='lobby', play=s.phase==='play',done=s.phase==='done'
  const sorted=[...s.players].sort((a,b)=>b.score-a.score)
  const winners=sorted.filter(p=>p.score===sorted[0].score)
  const changed=state?.phase!==s.phase || state?.players.find(p=>p.id===s.you)?.score!==s.players.find(p=>p.id===s.you).score
  state=s
  deadline=performance.now()+s.left
  $('home').hidden=true
  $('room').hidden=false
  $('copy').hidden=!lobby
  $('start').hidden=!host || !(lobby||done)
  $('start').disabled=s.players.length<2
  $('start').textContent=done?'Play again':'Start match'
  $('math').hidden=!play
  if(lobby) $('title').textContent='Room '+s.code
  if(done) $('title').textContent=winners.length>1?'Tie game!':winners[0].name+' wins!'
  tick()
  if(play && changed){
    $('question').textContent=s.question.join(' ')+' ='
    $('answer').value=''
    $('answer').focus()
  }
  $('hint').textContent=lobby?s.players.length+'/8 players · '+(host?'Share the code to invite friends':'Waiting for host'):done?'Final scores':play?'Live scores':'Get ready'
  $('scores').replaceChildren(...sorted.map(p=>{
    const row=document.createElement('div')
    row.className='player'
    const icon=document.createElement('i'),score=document.createElement('b')
    icon.style.background=['#214bff','#ff6047','#009875','#e59b00','#9741ef','#dd4181','#009cc0','#444'][p.id]
    score.textContent=lobby?(p===s.players[0]?'Host':'Ready'):p.score
    row.append(icon,p.name+(p.id===s.you?' (you)':''),score)
    return row
  }))
}
$('answer').oninput=e=>{
  const value=e.target.value=e.target.value.replace(/\D/g,'')
  if(value && state?.phase==='play') send({index:state.players.find(p=>p.id===state.you).score,answer:Number(value)})
}
