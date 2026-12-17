import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { mars, SurfaceFlight } from "../public/terrain/flight.js";
import { pickSurface, lockSurface, cameraOrigin } from "../public/terrain/target.js";
import { Mola, unpack, sector } from "../public/terrain/mola.js";
import { dot, minus, mul, RAD } from "../public/vectors.js";
import { focal } from "../public/earth/camera.js";
import { TilePyramid, decode, ground, width } from "../public/terrain/tiles.js";

const tile = id => decode(gunzipSync(readFileSync("public/terrain/melas/"+id+".bin")));
const pixel = (a,i,j) => a.subarray((i+width*j)*4,(i+width*j+1)*4);

test("Mars · mêmes mesures de part et d’autre de la ligne de changement de longitude et aux pôles",()=>{
  const m = new Mola(()=>{});
  for (const key of ["0-9","35-9","north","south","4-7","11-10"]) {
    const raw = gunzipSync(readFileSync("public/terrain/mola/"+key+".bin"));
    m.maps.set(key,unpack(raw,key.includes("-")?642:1345));
  }
  assert.ok(Math.abs(m.height(Math.PI-1e-10,0)-m.height(-Math.PI+1e-10,0))<.001);
  for (const sign of [-1,1]) {
    assert.equal(m.height(1,sign*Math.PI/2),m.height(-2,sign*Math.PI/2));
    assert.ok(Number.isFinite(m.height(0,sign*Math.PI/2)));
  }
  assert.ok(m.height(-133.8*RAD,18.65*RAD)>18000);
  assert.ok(m.height(-70*RAD,-11.5*RAD)<-2000);
  const keys=new Set();
  for (let lat=-90;lat<=90;lat+=5) for(let lon=-180;lon<=180;lon+=5)
    keys.add(sector(lon,lat));
  assert.equal(keys.size,578);
  for(const name of keys) assert.ok(existsSync("public/terrain/mola/"+name+".bin"));
  m.dispose();
});

for(const id of [499,301]) test((id===301?"Lune":"Mars")+" · conserver le pixel visé de l’orbite à 200 km",()=>{
  const {region}=new SurfaceFlight(null,id);
  const elevation=p=>.002*p[1]-.001*p[2];
  for (const lat of [-89,-43,0,52,89]) for(const [x,y] of [[105,60],[0,0],[-215,-160]]) {
    const c=Math.cos(lat*RAD), s=Math.sin(lat*RAD);
    const view={region,right:[1,0,0],up:[0,c,-s],fwd:[0,s,c]};
    const target=pickSurface(view,3,x,y,800,elevation);
    const p=mul(target,1+elevation(target));
    p[1]*=region.polar;
    for (const d of [3,1.4,1+region.limit,1+region.limit*.8,1+200000/region.radius]) {
      lockSurface(view,target,d,x,y,800,elevation);
      const ray=minus(p,cameraOrigin(view.fwd,d,elevation(view.fwd),region));
      const scale=-focal(800)/dot(ray,view.fwd);
      assert.ok(Math.hypot(dot(ray,view.right)*scale-x,dot(ray,view.up)*scale+y)<.01);
    }
  }
  const view={region,right:[1,0,0],up:[0,1,0],fwd:[0,0,1]};
  assert.equal(pickSurface(view,10,300,0,800,elevation),null);
});

test("Mars · une trajectoire passant sur le pôle conserve son repère tangent",()=>{
  const f=new SurfaceFlight();
  f.fwd=[1e-6,Math.sqrt(1-1e-12),0];
  f.right=[0,0,-1];
  f.up=[-f.fwd[1],f.fwd[0],0];
  f.locate();
  const initial=f.fwd;
  f.drag(0,100,800,false);
  assert.ok(f.fwd[0]<0 && dot(initial,f.fwd)>.999);
  assert.ok(Math.abs(dot(f.right,f.up))<1e-10);
});

test("Melas · l’altitude et la photo se raccordent, halo compris",()=>{
  const a=tile("7-63-63"), east=tile("7-64-63"), south=tile("7-63-64");
  for (let i=0;i<width;i++) for (let j=0;j<3;j++) {
    assert.deepEqual(pixel(a,i,256+j),pixel(south,i,j));
    assert.deepEqual(pixel(a,256+j,i),pixel(east,j,i));
  }
  const center=ground({data:a,x:-256,y:-256,size:256},0,0,64);
  assert.ok(center > -950 && center < -900);
  assert.throws(()=>decode(new Uint8Array(1024)));
});

test("Melas · le sol suit les deux triangles, sans interpolation à travers la diagonale",()=>{
  const data = new Uint8Array(width*width*4);
  const set = (x,y,h) => {
    const k=4*(1+x+width*(1+y));
    data[k]=128;
    data[k+1]=h*4;
  };
  set(0,0,0); set(4,0,4); set(0,4,8); set(4,4,40);
  const t = {data,x:0,y:0,size:256};
  assert.equal(ground(t,1,1,64),3);
  assert.equal(ground(t,2,2,64),6);
  assert.equal(ground(t,3,3,64),23);
});

test("Melas · une tuile absente conserve son parent, le survol se poursuit hors de la zone",()=>{
  const flight = new SurfaceFlight(["Melas",mars.east/mars.radius/RAD,mars.north/mars.radius/RAD]);
  const pyramid = new TilePyramid(flight.region,()=>{});
  flight.altitude = 500;
  for (const id of ["0-0-0","1-0-0","1-0-1","1-1-0"]) pyramid.cache.set(id,{id});
  pyramid.failed.add("1-1-1");
  assert.deepEqual(pyramid.select(flight,false).map(t=>t.id),["0-0-0"]);
  assert.ok(pyramid.degraded);
  flight.drag(-50000,50000,800,false);
  assert.ok(Math.max(Math.abs(flight.x),Math.abs(flight.y))>flight.region.size/2);
  assert.ok(Math.abs(Math.hypot(...flight.fwd)-1)<1e-10);
  flight.drag(0,50000,800,true);
  assert.ok(flight.angle <= 94*Math.PI/180);
  pyramid.dispose();
  assert.equal(pyramid.cache.size,0);
});
