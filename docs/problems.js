import {primes} from './answers.js'

export function problem({ops,ranges,mode},random=Math.random){
  const randomInt=(min,max)=>min+Math.floor(random()*(max-min))
  if(mode==='primes'){
    const factors=Array.from({length:randomInt(2,5)},()=>primes[randomInt(0,primes.length)])
    const product=factors.reduce((a,b)=>a*b)
    return [product,'factor',null,factors.sort((a,b)=>a-b).join('x')]
  }
  const op=ops[randomInt(0,ops.length)]
  const [lo,hi,min,max]=ranges[op<2?0:1]
  const a=randomInt(op===3?Math.max(1,lo):lo,hi+1)
  const b=randomInt(min,max+1)
  return [[a,'+',b,a+b],[a+b,'−',b,a],[a,'×',b,a*b],[a*b,'÷',a,b]][op]
}

// The room and tab can independently generate any solo problem by index.
// Mulberry32 is used for gameplay only. Seat tokens remain random UUIDs.
export function soloProblem(config,roundId,index){
  let seed=parseInt(roundId.slice(0,8),16)^Math.imul(index,0x9e3779b9)
  return problem(config,()=>{
    let t=seed+=0x6d2b79f5
    t=Math.imul(t^(t>>>15),t|1)
    t^=t+Math.imul(t^(t>>>7),t|61)
    return ((t^(t>>>14))>>>0)/4294967296
  })
}
