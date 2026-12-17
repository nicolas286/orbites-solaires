// MESA images have independent stretches. Estimate illumination only from
// the same exposure. Neither heights nor the RGB atlas are modified here.
const logDN=Float32Array.from({length:256},(_,i)=>Math.log(i+36));
function smooth(t){
  const u=Math.min(1,Math.max(0,t));
  return u*u*(3-2*u);
}

// Manhattan distance on each side of a frame change. The categorical map
// can be slightly coarser than the resampled image, so also protect a collar
// from contributing to a neighbouring exposure's illumination estimate.
export function boundaryDistance(image,ids,n){
  const d=new Uint8Array(image.length).fill(100);
  for(let i=0;i<d.length;i++){
    if(!image[i]) d[i]=0;
    if(i%n && ids[i]!==ids[i-1]) d[i]=d[i-1]=0;
    if(i>=n && ids[i]!==ids[i-n]) d[i]=d[i-n]=0;
  }
  for(let i=n+1;i<d.length;i++) d[i]=Math.min(d[i],d[i-n]+1,d[i-1]+1);
  for(let i=d.length-n-2;i>=0;i--) d[i]=Math.min(d[i],d[i+n]+1,d[i+1]+1);
  return d;
}

// Undecimated, separable binomial pyramid. Restrict each tap to its source
// frame and carry the valid sample mass through both axes. The three stages use
// at most 46 + 15 + 10 pixels inside the 72 px photographic halo.
function filter(src,weight,out,mass,ids,step,limit){
  for(let i=limit;i<src.length-limit;i++){
    const id=ids[i],l=i-step,r=i+step;
    const a=ids[l]===id?weight[l]:0,b=2*weight[i],c=ids[r]===id?weight[r]:0;
    const w=a+b+c;
    mass[i]=.25*w;
    out[i]=w>0 ? (src[l]*a+src[i]*b+src[r]*c)/w : src[i];
  }
}

export function ctxDetail(image,ids,n,level){
  const size=image.length;
  const distance=boundaryDistance(image,ids,n);
  const base=new Float32Array(size),weight=new Float32Array(size);
  const tmp=new Float32Array(size),mass=new Float32Array(size);
  const bands=new Float32Array(size);
  const guard=1;
  for(let i=0;i<size;i++){
    base[i]=logDN[image[i]];
    weight[i]=smooth((distance[i]-guard)/2);
  }
  let margin=0;
  // Preview samples span four times the ground distance. The broad bands
  // would reintroduce the illumination of entire camera tracks. Restrict
  // their support and keep the orbital atlas in charge of large features.
  const scales=level ? [[1,1],[2,1],[4,.94],[8,.72],[16,.45]]
    : [[1,.72],[2,.45],[4,.18]];
  for(const [step,gain] of scales){
    // Accumulate differences between successive low-pass levels.
    for(let i=0;i<size;i++) bands[i]+=gain*base[i];
    for(let pass=0;pass<(step===16?1:2);pass++){
      filter(base,weight,tmp,mass,ids,step,margin*n+step);
      margin+=step;
      filter(tmp,mass,base,weight,ids,step*n,margin*n);
    }
    for(let i=0;i<size;i++) bands[i]-=gain*base[i];
  }

  // Match local contrast with a bounded gain. Clip the energy estimator
  // so a single bright rim or shadow cannot flatten the entire crater.
  for(let i=0;i<size;i++){
    base[i]=Math.min(.18,Math.abs(bands[i]));
    weight[i]=smooth((distance[i]-guard)/3);
  }
  for(const step of [1,2,4,8]){
    filter(base,weight,tmp,mass,ids,step,step);
    filter(tmp,mass,base,weight,ids,step*n,step*n);
  }
  // Interpolate only the narrow uncertain collar, using reliable contrast
  // on both sides. A linear ramp to zero would leave a grey ribbon cutting
  // through every scarp. Never interpolate a nodata pixel.
  let count=0;
  const collar=new Int32Array(tmp.buffer);
  const out=Buffer.alloc(size,128);
  for(let i=0;i<size;i++){
    if(!image[i]) continue;
    const alpha=smooth((distance[i]-guard)/3);
    const gain=2.85/Math.sqrt(.45+base[i]*13);
    const signal=126*Math.tanh(gain*bands[i]);
    if(alpha===1) out[i]=Math.round(128+signal);
    else if(i>=n && i<size-n){
      collar[count++]=i;
      base[i]=alpha*signal;
      weight[i]=1-alpha;
    }
  }
  for(let k=0;k<10;k++){
    for(let j=0;j<count;j++){
      const i=collar[j];
      const neighbours=out[i-1]+out[i+1]+out[i-n]+out[i+n]-512;
      mass[i]=Math.round(128+base[i]+weight[i]*neighbours*.243);
    }
    for(let j=0;j<count;j++) out[collar[j]]=mass[collar[j]];
  }
  return out;
}
