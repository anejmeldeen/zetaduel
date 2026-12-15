// Orthographic voxel renderer. Only exposed faces contribute to each frame.
;(()=>{
  const canvas=document.getElementById('art')
  const ctx=canvas.getContext('2d')
  const {sin,cos,PI,round}=Math
  const colors=['#214bff','#ff6047']
  const model=new Map()
  function box(x,y,z,w,h,d,material='body'){
    for(let i=x;i<x+w;i++) for(let j=y;j<y+h;j++) for(let k=z;k<z+d;k++){
      model.set([i,j,k].join(),{point:[i,j,k],material})
    }
  }
  box(-4,-4,-4,9,9,9)
  box(-5,-3,-3,11,7,7)
  box(-3,-5,-3,7,11,7)
  box(-3,-3,-5,7,7,11)
  for(const side of [-1,1]){
    box(side*6,1,-1,1,3,3)
    box(side*3-1,5,-1,3,2,4)
    box(side*2-1,-2,5,3,4,1,'eye')
    box(side*2,-1,6,2,3,1,'ink')
    box(side*2,-1,6,1,1,1,'eye')
    box(side*3,2,5,1,1,1,'cheek')
  }
  box(0,2,5,1,1,1,'ink')
  const faces=[]
  for(const {point,material} of model.values()){
    for(let axis=0;axis<3;axis++) for(const sign of [-1,1]){
      const neighbor=point.slice()
      neighbor[axis]+=sign
      if(model.has(neighbor.join())) continue
      const vertices=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>{
        const p=point.slice()
        p[axis]+=sign*.5
        p[(axis+1)%3]+=a*.5
        p[(axis+2)%3]+=b*.5
        return p
      })
      faces.push({vertices,axis,sign,material,point})
    }
  }
  const palettes=colors.map((color,i)=>({
    body:[color,i?'#dc3c31':'#1734bc',i?'#ff896a':'#6085ff'],
    eye:['#fff','#dce5ff','#fff'],ink:['#171931','#101126','#272748'],
    cheek:['#ffb093','#ff9a85','#ffd4aa']
  }))
  function blob(index,x,y,yaw,roll,hit){
    const a=cos(yaw),b=sin(yaw),c=cos(roll),d=sin(roll)
    const scale=2.35
    function project([i,j,k]){
      const u=a*i+b*k,depth=a*k-b*i,v=j*.986+depth*.16
      return [x+scale*(u*c-v*d),y+scale*(v*c+u*d),depth*.986-j*.16]
    }
    const toward=[-b*.986,-.16,a*.986]
    const visible=[]
    for(const face of faces){
      if(toward[face.axis]*face.sign<=0) continue
      face.depth=project(face.point)[2]
      visible.push(face)
    }
    visible.sort((p,q)=>p.depth-q.depth)
    for(const f of visible){
      const vertices=f.vertices.map(project)
      const shade=f.axis===1?2:toward[f.axis]*f.sign>.74?0:1
      ctx.fillStyle=hit && f.material==='body'?'#ffcf62':palettes[index][f.material][shade]
      // Rasterize on integer scan lines to keep hard pixel edges through turns.
      const ys=vertices.map(p=>p[1])
      for(let row=Math.ceil(Math.min(...ys));row<Math.max(...ys);row++){
        let left=Infinity,right=-Infinity
        for(let i=0;i<4;i++){
          const [x1,y1]=vertices[i],[x2,y2]=vertices[(i+1)%4]
          if((y1<=row)===(y2<=row)) continue
          const u=x1+(x2-x1)*(row-y1)/(y2-y1)
          left=Math.min(left,u)
          right=Math.max(right,u)
        }
        if(right>=left) ctx.fillRect(round(left),row,round(right)-round(left)+1,1)
      }
    }
  }
  const glyphs={'7':'111001010010010','3':'111001111001111','4':'101101111001001','9':'111101111001111','−':'000000111000000'}
  function digit(key,x,y,color){
    ctx.fillStyle=color
    for(const [i,v] of [...glyphs[key]].entries()) if(v==='1')
      ctx.fillRect(round(x)+2*(i%3),round(y)+2*Math.floor(i/3),2,2)
  }
  function frame(t){
    ctx.clearRect(0,0,192,62)
    const turn=Math.floor(t/1.8),phase=t%1.8,shooter=turn%2
    const dir=shooter?-1:1,number='7349'[turn%4]
    const travel=(phase-.3)/.72,impact=phase-1.02
    for(let i=0;i<2;i++){
      const side=i?-1:1
      const spin=Math.min(1,phase/.72)
      const thrower=i===shooter
      const recoil=!thrower && impact>0 && impact<.65?sin(PI*impact/.65):0
      const jump=thrower?sin(PI*spin):0
      const x=(i?153:39)-side*recoil*9
      const y=38-2*sin(4*t+i)-jump*7-recoil*5
      ctx.fillStyle='#e1e1dc'
      ctx.fillRect(round(x)-12,57,24,2)
      ctx.fillRect(round(x)-9,56,18,4)
      blob(i,x,y,side*(.34+PI*(1-cos(PI*spin))*Number(thrower)),side*(.07*sin(4*t)-recoil*.36),!thrower&&impact>=0&&impact<.14)
    }
    if(travel>=0 && travel<1){
      const x=96+dir*(travel-.5)*80,y=32-15*sin(PI*travel)
      digit(number,x-3,y-5,colors[shooter])
      ctx.fillStyle=colors[shooter]
      ctx.fillRect(round(x)-dir*8,round(y),3,2)
      ctx.fillRect(round(x)-dir*12,round(y)+3,2,2)
    }
    if(impact>=0 && impact<.65){
      const x=96+dir*56
      digit('−',x-7,12-impact*15,'#d33721')
      digit(number,x+1,12-impact*15,'#d33721')
      if(impact<.35) for(let j=0;j<7;j++){
        const r=5+impact*42
        ctx.fillStyle=j%2?'#ffb400':colors[shooter]
        ctx.fillRect(round(96+dir*40+r*cos(j*2.7)),round(30+r*sin(j*2.7)),2,2)
      }
    }
  }
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  let last=0,request
  function draw(now){
    if(document.hidden||canvas.parentElement.hidden) return
    if(reduce.matches) return frame(.97)
    if(now-last>=32){frame(now/1000);last=now}
    request=requestAnimationFrame(draw)
  }
  function resume(){
    cancelAnimationFrame(request)
    draw(performance.now())
  }
  new MutationObserver(resume).observe(canvas.parentElement,{attributes:true,attributeFilter:['hidden']})
  document.addEventListener('visibilitychange',resume)
  reduce.addEventListener('change',resume)
  resume()
})()
