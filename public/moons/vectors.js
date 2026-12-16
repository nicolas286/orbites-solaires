import { plus, mul, osculatingOrbit } from "../vectors.js";

// GMs in km³/s². Only the displayed osculating ellipse uses these constants.
// For the Pluto–Charon relative orbit both masses matter.
const gm = {599:126686531.9,699:37931206.2,799:5793951.3,899:6835099.5,999:975.5};

export function decodeStates(bytes, {count}) {
  const size=count*6;
  if (bytes.length!==4*size) throw Error("Vecteurs lunaires incomplets");
  const values=new Int32Array(size);
  for (let i=0;i<size;i++) {
    values[i]=bytes[i] | bytes[i+size]<<8 | bytes[i+2*size]<<16 | bytes[i+3*size]<<24;
  }
  return values;
}

// Cardinal Hermite basis. The six packed channels contain position and
// derivative per time step in a uniformly rotating frame.
const order=10;
const nodes=Array.from({length:order},(_,i)=>{
  let derivative=0, denominator=1;
  for(let j=0;j<order;j++) if(i!==j) {
    derivative+=1/(i-j);
    denominator*=i-j;
  }
  return {derivative,denominator};
});

export function solveMoon(b, days, parent) {
  const {step,count,rate,scale,axes,values}=b.states;
  const t=days/step, start=Math.floor(t)-4;
  const r=[0,0,0], v=[0,0,0];
  for(let i=0;i<order;i++){
    const {derivative,denominator}=nodes[i];
    const d=t-start-i;
    let L=1/denominator, D=0;
    for(let j=0;j<order;j++) if(j!==i){
      const offset=t-start-j;
      D=D*offset+L;
      L*=offset;
    }
    const l2=L*L*scale, dl2=2*D*L*scale, h=1-2*d*derivative;
    for(let axis=0;axis<3;axis++){
      const index=start+i+axis*count;
      const p=values[index], u=values[index+3*count];
      const weighted=h*p+d*u;
      r[axis]+=l2*weighted;
      v[axis]+=dl2*weighted+l2*(u-2*derivative*p);
    }
  }
  const theta=t*rate, c=Math.cos(theta), s=Math.sin(theta);
  const rotate=([x,y,z])=>plus(plus(mul(axes[0],x*c-y*s),mul(axes[1],x*s+y*c)),mul(axes[2],z));
  const rel=rotate(r);
  v[0]-=rate*r[1];
  v[1]+=rate*r[0];
  const velocity=mul(rotate(v),1/(step*86400));
  b.rel=rel;
  b.xyz=plus(parent.xyz,rel);
  b.orbit=osculatingOrbit(rel,velocity,gm[parent.id]);
}
