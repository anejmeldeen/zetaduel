// Both sides verify the same visible operands. Only the room awards points.
export const primes=[2,3,5,7,11,13]
export function matches([a,op,b],answer){
  switch(op){
    case '+': return answer===a+b
    case '−': return answer===a-b
    case '×': return answer===a*b
    case '÷': return answer===a/b
    case 'factor': {
      if(typeof answer!=='string' || !/^\d{1,2}(x\d{1,2}){1,3}$/.test(answer)) return false
      const factors=answer.split('x').map(Number)
      return factors.every(n=>primes.includes(n)) && factors.reduce((x,y)=>x*y)===a
    }
    default: return false
  }
}

// Keep typing into the preview while the score is in flight. An incoming
// challenge can change the next problem before the room accepts our solve.
export function confirmed(preview,state){
  return !!preview && state.phase==='play' && state.roundId===preview.roundId &&
    state.index===preview.index && state.source===preview.source &&
    state.question?.every((part,i)=>part===preview.question[i])===true
}
