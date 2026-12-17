import {
  BufferAttribute, BufferGeometry, DataTexture, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, ShaderMaterial, Sphere, Vector2, Vector3,
} from "../vendor/three.module.js";
import { ground, TilePyramid, width } from "./tiles.js";
import { vertexShader, fragmentShader } from "./shaders.js";
import { PlanetSurface, segmentsOf } from "./planet.js";
import { mars } from "./flight.js";
import { cameraOrigin } from "./target.js";

// Read just the DEM texels of a picked triangle. ImageBitmaps
// have already been flipped for WebGL, HTML images are flipped at upload.
const samples=new WeakMap();
function orbitalHeight(model,lon,lat) {
  const {heightMap,elevation} = model.uniforms;
  const texture=heightMap.value;
  if (!texture?.image) return 0;
  const image=texture.heightImage ?? texture.image, {width,height}=image;
  const n=segmentsOf(model);
  let state=samples.get(model);
  if(!state || state.texture!==texture || state.n!==n){
    const ctx=document.createElement("canvas");
    ctx.width=ctx.height=2;
    state={texture,n,c:ctx.getContext("2d",{willReadFrequently:true}),vertices:new Map()};
    samples.set(model,state);
  }
  const {c,vertices}=state;
  const u=(.5+lon/(2*Math.PI))*n, v=(.5+lat/Math.PI)*n/2;
  let x=Math.floor(u), y=Math.floor(v), a=u-x, b=v-y, step=1;
  if(a+b>1) { x++; y++; a=1-a; b=1-b; step=-1; }
  function sample(i,j) {
    const key=j*(n+1)+i;
    if(vertices.has(key)) return vertices.get(key);
    const tx=(i/n*width+width-.5)%width;
    const ty=Math.max(0,Math.min(height-1,(texture.flipY ? 1-j*2/n : j*2/n)*height-.5));
    const ix=Math.floor(tx), iy=Math.floor(ty);
    c.drawImage(image,ix,iy,2,2,0,0,2,2);
    if(ix===width-1) c.drawImage(image,0,iy,1,2,1,0,1,2);
    const pixels=c.getImageData(0,0,2,2).data;
    const value=k=>(16*pixels[k]+pixels[k+1]/17)/4095;
    const row=k=>value(k)*(1-tx+ix)+value(k+4)*(tx-ix);
    const result=row(0)*(1-ty+iy)+row(8)*(ty-iy);
    if(vertices.size>=2048) vertices.clear();
    vertices.set(key,result);
    return result;
  }
  const f=(1-a-b)*sample(x,y)+a*sample(x+step,y)+b*sample(x,y+step);
  return elevation.value.x+(elevation.value.y-elevation.value.x)*f;
}

// A ring of duplicate edge vertices forms vertical skirts at LOD boundaries.
function grid(n) {
  const positions = [], indices = [];
  const stride = n+3;
  for (let j=-1; j<=n+1; j++) for (let i=-1; i<=n+1; i++) {
    positions.push(Math.min(1,Math.max(0,i/n)), Math.min(1,Math.max(0,j/n)),
      i<0 || j<0 || i>n || j>n ? 1 : 0);
    if (i>n || j>n) continue;
    const k = (j+1)*stride+i+1;
    indices.push(k,k+stride,k+1,k+1,k+stride,k+stride+1);
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position",new BufferAttribute(new Float32Array(positions),3));
  return geometry;
}

// The Moon already has a displaced LOLA globe. Use that very mesh for
// picking, label heights and camera clearance without allocating MOLA grids.
export class OrbitalSurface {
  constructor(model){this.model=model;}
  get detailed(){return true;}
  elevation(direction){
    return orbitalHeight(this.model,Math.atan2(-direction[2],direction[0]),
      Math.asin(Math.min(1,Math.max(-1,direction[1]))));
  }
  update(camera,distance){
    const {flight,model}=this;
    const {region,fwd}=flight;
    flight.altitude=Math.max(region.clearance,(distance-1)*region.radius);
    const h=this.elevation(fwd);
    camera.position.fromArray(cameraOrigin(fwd,distance,h,region)).applyQuaternion(model.group.quaternion);
    camera.rotateX(flight.angle);
    const sun=model.uniforms.localSun.value;
    flight.night=sun.x*fwd[0]+sun.y*fwd[1]+sun.z*fwd[2]<.04;
    flight.status=flight.night && !model.uniforms.fillLight.value ? "Nuit locale" : "Relief "+region.relief;
    flight.ready=true;
  }
  leaveFlight(){this.flight=null;}
  dispose(){this.leaveFlight();}
}

export class TerrainRenderer extends OrbitalSurface {
  group = new Group();

  constructor(model, renderer, resources) {
    super(model);
    this.invalidate = resources.invalidate;
    this.planet = new PlanetSurface(model,resources.invalidate);
    this.segments = model.economy ? 32 : 64;
    this.geometry = grid(this.segments);
    this.filter = Math.min(4,renderer.capabilities.getMaxAnisotropy());
    const { east, north, radius, size } = mars;
    const lon = east/radius, lat = north/radius;
    const radial = new Vector3(Math.cos(lon)*Math.cos(lat),Math.sin(lat),-Math.sin(lon)*Math.cos(lat));
    const eastward = new Vector3(-Math.sin(lon),0,-Math.cos(lon));
    const northward = radial.clone().cross(eastward);
    const center = new Vector2(.5+lon/(2*Math.PI), .5+lat/Math.PI);
    this.uniforms = {
      ...model.uniforms, radial:{value:radial}, eastward:{value:eastward},
      northward:{value:northward}, radius:{value:radius}, center:{value:center},
      extent:{value:size/2},
    };
    this.group.position.copy(radial);
    this.group.position.y *= model.uniforms.polar.value;
    model.group.add(this.group);
    // Hold a reference to the regional program while Mars is in view.
    // Link on a detached group before any texture or mesh is visible.
    this.regional = new ShaderMaterial({vertexShader,fragmentShader});
    const preview = new Group();
    preview.add(this.planet.mesh);
    if (mars.clearance<80000) preview.add(new Mesh(this.geometry,this.regional));
    this.compilation = resources.compile(preview).catch(()=>{});
    this.planet.mesh.visible=false;
    model.group.add(this.planet.mesh);
  }

  mesh(tile) {
    if (tile.mesh) return tile.mesh;
    const texture = new DataTexture(tile.data,width,width);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = this.filter;
    texture.needsUpdate = true;
    const material = new ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: {
        ...this.uniforms, samples:{value:texture},
        tile:{value:new Vector3(tile.x,tile.y,tile.size)},
      },
    });
    tile.mesh = new Mesh(this.geometry, material);
    // The displaced bounds belong to the tile, not the shared unit grid.
    // Keep the outer collar uncullable where it joins the planetary mesh.
    const {eastward,northward,radial,radius} = this.uniforms;
    const x = tile.x+tile.size/2, y = tile.y+tile.size/2;
    if (Math.max(Math.abs(x),Math.abs(y))+tile.size/2 < this.flight.region.size*.34) {
      let low = Infinity, high = -Infinity;
      for (let i=0; i<tile.data.length; i+=4) {
        const h = tile.data[i]*64+tile.data[i+1]*.25-8192;
        low = Math.min(low,h);
        high = Math.max(high,h);
      }
      const local = eastward.value.clone().multiplyScalar(x*Math.hypot(radial.value.x,radial.value.z))
        .addScaledVector(northward.value,-y).addScaledVector(radial.value,(low+high)/2);
      local.y *= this.uniforms.polar.value;
      tile.mesh.boundingSphere = new Sphere(local.divideScalar(radius.value),
        (Math.hypot(tile.size*.72,(high-low)/2)+100+tile.size*.02)/radius.value);
    } else tile.mesh.frustumCulled = false;
    tile.dispose = () => {
      tile.mesh.removeFromParent();
      texture.dispose();
      material.dispose();
    };
    return tile.mesh;
  }

  get detailed(){return this.planet.mesh.visible;}
  elevation(direction) {
    if (!this.detailed) return super.elevation(direction);
    const lon=Math.atan2(-direction[2],direction[0]);
    const lat=Math.asin(Math.min(1,Math.max(-1,direction[1])));
    const h=this.planet.height(lon,lat);
    return this.groundAt(lon*mars.radius-mars.east,mars.north-lat*mars.radius,h)/mars.radius;
  }

  groundAt(x,y,base) {
    const anchor=this.leaves.find(t=>x>=t.x && y>=t.y && x<t.x+t.size && y<t.y+t.size);
    if (!anchor) return base;
    const t=Math.min(1,Math.max(0,(Math.max(Math.abs(x),Math.abs(y))/mars.size-.34)/.14));
    return base+(ground(anchor,x,y,this.segments)-base)*(1-t*t*(3-2*t));
  }

  update(camera, distance) {
    const { flight, model, uniforms, planet } = this;
    const { region, x, y } = flight;
    const { radius, size } = region;
    const altitude = flight.altitude = Math.max(region.clearance, (distance-1)*radius);
    const nearby = Math.max(Math.abs(x),Math.abs(y)) < size && altitude < 80000;
    this.group.clear();
    let leaves = [];
    if (nearby) {
      this.tiles ??= new TilePyramid(region,this.invalidate);
      leaves = this.tiles.select(flight,model.economy);
    } else if (this.tiles) {
      this.tiles.dispose();
      this.tiles = null;
    }
    this.leaves=leaves;
    const base = planet.update(flight,leaves.length>0);
    flight.ready = base !== null;
    flight.local = false;
    flight.night = false;
    if (!flight.ready) {
      flight.status = planet.data.failed.has("overview") ? "Relief indisponible" : "Chargement du relief…";
      camera.position.setLength(Math.max(distance,1.015));
      return;
    }
    for (const tile of leaves) this.group.add(this.mesh(tile));
    const offset=this.groundAt(x,y,base);
    flight.local=leaves.length>0 && Math.max(Math.abs(x),Math.abs(y))<size*.48;
    const radial = planet.uniforms.radial.value;
    camera.position.fromArray(cameraOrigin(flight.fwd,distance,offset/radius,region)).applyQuaternion(model.group.quaternion);
    camera.rotateX(flight.angle);
    const day = radial.dot(uniforms.localSun.value);
    const level = Math.max(0,...leaves.map(tile => tile.level));
    const resolution = flight.local ? level>=4 ? "Pas min. " + (128 >> level) + " m" : "CTX + HiRISE"
      : planet.stereo.local.area.w>0 ? "MOLA + CTX / HiRISE"
      : planet.stereo.regional.area.w>0 ? "HRSC / MOLA · 200 m"
      : planet.data.maps.has(planet.data.primary) ? "MOLA 64 px/°" : "MOLA · aperçu";
    flight.status = this.tiles?.degraded ? "MOLA · détail réduit" :
      day < .04 ? uniforms.fillLight.value ? "Éclairage pédagogique" : "Nuit locale" : resolution;
    flight.night = day < .04;
  }

  // Keep the intermediate HRSC survey and compiled shaders across the
  // orbital handover. Hide the displaced patch until the next descent.
  leaveFlight() {
    this.flight=null;
    this.leaves=[];
    this.group.clear();
    this.tiles?.dispose();
    this.tiles=null;
    this.planet.mesh.visible=false;
    this.model.uniforms.patchCenter.value.set(0,0,0);
  }

  dispose() {
    this.planet.dispose(this.compilation);
    this.group.removeFromParent();
    this.tiles?.dispose();
    this.compilation.then(()=>{
      this.regional.dispose();
      this.geometry.dispose();
    });
  }
}
