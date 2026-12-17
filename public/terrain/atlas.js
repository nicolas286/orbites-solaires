import {Matrix4,Vector3} from "../vendor/three.module.js";

const radians=Math.PI/180;
const major=new Set(["Olympus Mons","Valles Marineris","Hellas Planitia","Tharsis Montes","Utopia Planitia",
  "Tycho","Copernicus","Tsiolkovskiy","Mare Imbrium","Mare Tranquillitatis","Oceanus Procellarum"]);
const broad=new Set(["TA","PL","VS","PM","AL","ME","OC","SI","LC","PA"]);
const ramp=x=>Math.min(1,Math.max(0,x));

export function feature([name,code,lon,lat,diameter]){
  const phi=lat*radians, lambda=lon*radians, c=Math.cos(phi);
  const direction=new Vector3(c*Math.cos(lambda),Math.sin(phi),-c*Math.sin(lambda));
  // Ranking is editorial, independent of the recorded geographic extent.
  const region=broad.has(code);
  const scale=diameter || (code==="AL" ? 350 : code==="ST" || code==="LF" ? 4 : 30);
  const rank=major.has(name) ? 10000 : scale*(code==="SF" ? .35 : code==="AL" ? .2 : region ? .6 : 1);
  return {name,code,region,direction,scale,rank};
}

export class SurfaceAtlas {
  constructor(key){this.key=key;}
  eye=new Vector3();
  point=new Vector3();
  transform=new Matrix4();
  widths=new Map();

  load(invalidate,detail=false){
    if(this.loading || performance.now()<this.retryAt) return;
    this.loading=true;
    const suffix=detail ? "-satellites.json" : "-names.json";
    fetch(new URL("./"+this.key+suffix,import.meta.url))
      .then(response=>{
        if(!response.ok) throw Error(response.status);
        return response.json();
      })
      .then(data=>{
        if(detail){
          // Secondary names are already sorted by diameter. Give the primary
          // features first choice of space, even after the close-up arrives.
          this.close=this.places.concat(data.places.map(feature));
        }else{
          this.places=data.places.map(feature).sort((a,b)=>b.rank-a.rank);
          this.satellites=data.satellites;
        }
        invalidate();
      })
      .catch(()=>{this.retryAt=performance.now()+15000;})
      .finally(()=>{this.loading=false;});
  }

  draw(ctx,engine,width,height,family){
    if(!this.places){
      this.load(engine.resources.invalidate);
      return;
    }
    const {perspective:camera,current:model,terrain}=engine;
    const {eye,point,transform}=this;
    const polar=model.uniforms.polar.value;
    const world=model.group.matrixWorld;
    eye.copy(camera.position).applyMatrix4(transform.copy(world).invert());
    eye.y/=polar;
    transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(world);
    const focal=height*camera.projectionMatrix.elements[5]/2;
    const radius=model.profile.radius;
    const pixelRadius=focal/Math.sqrt(Math.max(.001,eye.lengthSq()-1));
    const compact=width<650;
    const opacity=ramp((pixelRadius-90)/85);
    if(!opacity) return;
    const boxes=[];
    const limit=Math.min(compact?9:20,Math.ceil(width*height/32000),Math.ceil(pixelRadius/30));
    const altitude=(eye.length()-1)*radius;
    if(altitude<1250 && this.satellites && !this.close) this.load(engine.resources.invalidate,true);
    const places=altitude<850 && this.close ? this.close : this.places;
    ctx.save();
    ctx.textAlign="center";
    ctx.textBaseline="middle";
    ctx.lineJoin="round";
    ctx.lineWidth=3;
    ctx.strokeStyle="rgba(17,11,11,.77)";
    for(const place of places){
      const {name,direction,scale,region,rank,code}=place;
      // Horizon in the unflattened body frame. Cull before sampling terrain.
      const facing=direction.dot(eye)-1;
      if(facing<=0) continue;
      const distance=eye.distanceTo(direction);
      const incidence=facing/distance;
      const span=scale*focal/(radius*distance);
      const threshold=rank===10000 ? 9 : region ? 70 : 36;
      let alpha=opacity*ramp((incidence-.13)/.22)*ramp((span/threshold-.55)/.65);
      if(code==="AL") alpha*=ramp((320-span)/110);
      if(code==="SF") alpha*=ramp((850-altitude)/350);
      if(alpha<.18) continue;
      point.copy(direction);
      point.y*=polar;
      point.applyMatrix4(transform);
      if(terrain?.detailed && Math.abs(point.x)<1.15 && Math.abs(point.y)<1.15 && Math.abs(point.z)<=1){
        const h=terrain.elevation(direction.toArray());
        point.copy(direction).multiplyScalar(1+h);
        point.y*=polar;
        point.applyMatrix4(transform);
      }
      if(Math.abs(point.z)>1 || Math.abs(point.x)>1 || Math.abs(point.y)>1) continue;
      const x=(1+point.x)*width/2, y=(1-point.y)*height/2;
      const cy=region ? y : y-15;
      const size=(compact?11:12)+(region || rank===10000 ? 2 : 0);
      ctx.font=(region?"italic 500 ":"600 ")+size+"px "+family;
      const key=size+name;
      if(!this.widths.has(key)) this.widths.set(key,ctx.measureText(name).width/2);
      const half=this.widths.get(key);
      const left=x-half,right=x+half,top=cy-size/2,bottom=region?cy+size/2:y+4;
      const margin=Math.min(left-9,width-9-right,top-44,height-61-bottom,
        right>width-330 ? top-(compact?106:86) : Infinity);
      alpha*=ramp(margin/14);
      if(alpha<.18) continue;
      if(boxes.some(b=>left<b.right+18 && right>b.left-18 && top<b.bottom+9 && bottom>b.top-9)) continue;
      boxes.push({left,right,top,bottom});
      ctx.globalAlpha=alpha;
      if(!region){
        ctx.beginPath();
        ctx.arc(x,y,2.2,0,Math.PI*2);
        ctx.stroke();
        ctx.fillStyle="#88f5e1";
        ctx.fill();
      }
      ctx.fillStyle=region?"#ffe9c3":"#fffaf1";
      ctx.strokeText(name,x,cy);
      ctx.fillText(name,x,cy);
      if(boxes.length>=limit) break;
    }
    ctx.restore();
  }
}
