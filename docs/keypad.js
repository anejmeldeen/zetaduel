// Some tablets report desktop browsing mode, even with a touch keyboard.
export function mobileDevice({userAgentData,userAgent='',platform='',maxTouchPoints=0}){
  if(userAgentData?.mobile || userAgentData?.platform==='Android') return true
  if(/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk\//i.test(userAgent)) return true
  return maxTouchPoints>1 && (platform==='MacIntel' || /Macintosh/.test(userAgent))
}

const key='zetaduel.keypad'
export function keypadPreference(device,storage){
  const locked=mobileDevice(device)
  let enabled=locked
  if(!locked){
    try{enabled=storage().getItem(key)==='on'}catch{}
  }
  return {
    locked,
    get enabled(){return enabled},
    save(value){
      if(locked) return
      enabled=value
      // Keep the preference for this tab even if persistent storage is blocked.
      try{storage().setItem(key,value?'on':'off')}catch{}
    }
  }
}
