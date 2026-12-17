// Input is already ordered by screen-space distance, including the margin.
export function photoBatch(wanted,overview,economy){
  const previews=[],details=[];
  for(const key of wanted){
    if(key===overview || (typeof key==="string" && key.includes("/0/"))) previews.push(key);
    else details.push(key);
  }
  const core=details.slice(0,economy?3:4);
  return {previews,core,outer:details.slice(core.length)};
}

// A common start time prevents the central tiles from revealing the
// underlying overview one rectangle at a time. Never wait indefinitely for
// a missing neighbour, or hide detail which was already on screen.
export function reveal(keys,cache,failed,now,delay){
  let first=Infinity,missing=false;
  for(const key of keys){
    const page=cache.get(key);
    if(!page){
      if(!(failed.get(key)>now)) missing=true;
    }else if(page.start===null) first=Math.min(first,page.ready);
  }
  if(first===Infinity) return Infinity;
  if(missing && now<first+delay) return first+delay;
  for(const key of keys){
    const page=cache.get(key);
    if(page?.start===null) page.start=now;
  }
  return Infinity;
}
