import {Matrix4,DataArrayTexture,LinearFilter,LinearMipmapLinearFilter,RedFormat} from "../vendor/three.module.js";
import {region,side} from "./ctx-grid.js";
import {grid,photoRoot,terrainCapabilities} from "./photo-grid.js";
import {overview,PhotoPages,visiblePhotos} from "./photo-view.js";
import {photoBatch,reveal} from "./photo-batch.js";
export {photoGLSL,photoUniforms} from "./photo-view.js";

const {count}=region;
const ramp=x=>Math.min(1,Math.max(0,x));


export class PhotoMosaic {
  pose=new Matrix4();
  projection=new Matrix4();
  cache=new Map();
  // Retain compressed data for quick reversals even after a GPU eviction.
  recent=new Map();
  recentBytes=0;
  pending=new Map();
  decoded=new Map();
  failed=new Map();
  active=false;

  constructor(model,invalidate) {
    this.model=model;
    this.invalidate=invalidate;
    this.u=model.uniforms;
    this.n=model.economy ? side/2 : side;
    this.limit=model.economy ? 9 : 13;
    this.pages=new PhotoPages(model.profile.id);
    this.u.photoPages.value=this.pages.texture;
    this.u.photoRows.value=grid(model.profile.id,1).height;
    terrainCapabilities().then(({enabled})=>{this.world=enabled;invalidate();});
  }

  update(camera,altitude,approaching=false,zooming=false) {
    const {model,limit}=this;
    clearTimeout(this.expiry);
    this.expiry=null;
    model.group.updateMatrixWorld();
    const detail=altitude<850 || (approaching && altitude<1250);
    const pose=new Matrix4().copy(model.group.matrixWorld).invert().multiply(camera.matrixWorld);
    if(!this.wanted || detail!==this.detail || this.enabled!==this.world ||
        !this.pose.equals(pose) || !this.projection.equals(camera.projectionMatrix)){
      this.pose.copy(pose);
      this.projection.copy(camera.projectionMatrix);
      this.enabled=this.world;
      this.detail=detail;
      this.wanted=visiblePhotos(model,camera,pose,detail?0:altitude,limit,this.world);
      this.batch=photoBatch(this.wanted,overview,model.economy);
    }
    const wanted=this.wanted;
    let now=performance.now();
    const {previews,core,outer}=this.batch;
    const center=core[0]??previews[0];
    if(center!==this.center){
      this.center=center;
      this.since=now;
      clearTimeout(this.timer);
      this.timer=setTimeout(this.invalidate,85);
    }
    const settled=now-this.since>=75;
    const blend=this.u.ctxBlend.value;
    blend[0]=wanted.size ? ramp((2000-altitude)/1200) : 0;
    blend[1]=ramp((800-altitude)/450);
    for(const [id,job] of this.pending) {
      if(!wanted.has(id)) {job.abort();this.pending.delete(id);}
    }
    for(const [id,bitmap] of this.decoded) if(!wanted.has(id)){
      bitmap.close();
      this.decoded.delete(id);
    }
    // Bound the Canvas readback and GPU array updates to one layer per frame.
    for(const id of wanted){
      const bitmap=this.decoded.get(id);
      if(!bitmap) continue;
      this.decoded.delete(id);
      try {this.publish(id,bitmap);}
      finally {bitmap.close();}
      if(this.decoded.size) this.invalidate();
      now=performance.now();
      break;
    }
    const capacity=model.economy?3:5;
    const enqueue=id=>{
      if(id===undefined || this.cache.has(id) || this.decoded.has(id) || this.pending.has(id) ||
        this.failed.get(id)>now || this.pending.size+this.decoded.size>=capacity) return;
      this.request(id);
    };
    // Never queue a full footprint from a transient high-altitude view.
    enqueue(previews[0]);
    if(altitude<2000){
      if(approaching || settled) enqueue(core[0]);
      if(settled){
        core.forEach(enqueue);
        // A wheel gesture can cross many different footprints in 100 ms.
        // Keep the central pages hot instead of evicting them for the margins.
        if(!zooming){
          previews.forEach(enqueue);
          outer.forEach(enqueue);
        }
      }
    }
    clearTimeout(this.wake);
    const next=Math.min(reveal(previews,this.cache,this.failed,now,95),
      reveal(core,this.cache,this.failed,now,650),
      reveal(outer,this.cache,this.failed,now,220));
    if(Number.isFinite(next)) this.wake=setTimeout(this.invalidate,Math.ceil(next-now));
    this.active=false;
    this.regional=false;
    for(const id of wanted){
      const entry=this.cache.get(id);
      if(entry){
        entry.used=now;
        if(entry.start===null) continue;
        const fade=ramp((now-entry.start)/200);
        this.pages.set(id,entry.layer,fade);
        if(fade>0 && (typeof id==="number" || id===overview)) this.regional=true;
        this.active ||= fade>0 && blend[0]>0;
        if(fade<1) this.invalidate();
      }
    }
  }

  async request(id){
    const job=new AbortController();
    this.pending.set(id,job);
    const global=typeof id==="string" && id!==overview;
    const key=global || id===overview ? id : id%count+"-"+Math.floor(id/count);
    let bitmap;
    try {
      const path=(global ? photoRoot(this.model.profile.id,id.includes("/0/")?0:1) : "./ctx/")+(this.model.economy?"eco/":"")+key+".webp";
      let blob=this.recent.get(id);
      if(!blob){
        const result=await fetch(new URL(path,import.meta.url),{signal:job.signal});
        if(result.status!==200) throw Error(key);
        blob=await result.blob();
      }
      bitmap=await createImageBitmap(blob,{colorSpaceConversion:"none"});
      if(job.signal.aborted) return;
      if(bitmap.width!==this.n || bitmap.height!==this.n) throw Error(key);
      this.decoded.set(id,bitmap);
      bitmap=null;
      if(!this.recent.delete(id)) this.recentBytes+=blob.size;
      this.recent.set(id,blob);
      const budget=(this.model.economy ? 4 : 14)*1024*1024;
      while(this.recentBytes>budget){
        const [old,data]=this.recent.entries().next().value;
        this.recentBytes-=data.size;
        this.recent.delete(old);
      }
    } catch {
      if(!job.signal.aborted){
        if(this.failed.size>=64) this.failed.delete(this.failed.keys().next().value);
        this.failed.set(id,performance.now()+15000);
      }
    } finally {
      bitmap?.close();
      if(this.pending.get(id)===job){
        this.pending.delete(id);
        this.invalidate();
      }
    }
  }

  publish(id,bitmap){
    const {n,limit,cache,pages}=this;
    if(!this.ctx){
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=n;
      this.ctx=canvas.getContext("2d",{willReadFrequently:true});
    }
    this.ctx.drawImage(bitmap,0,0,n,n);
    const rgba=this.ctx.getImageData(0,0,n,n).data;
    let layer=cache.size;
    if(layer>=limit){
      const [old,entry]=[...cache].filter(([key])=>!this.wanted.has(key)).sort((a,b)=>a[1].used-b[1].used)[0];
      layer=entry.layer;
      cache.delete(old);
      pages.set(old,0,0);
    }
    if(!this.texture){
      const tex=this.texture=new DataArrayTexture(new Uint8Array(n*n*limit),n,n,limit);
      tex.format=RedFormat;
      tex.magFilter=LinearFilter;
      tex.minFilter=LinearMipmapLinearFilter;
      tex.generateMipmaps=true;
      this.u.ctxImages.value=tex;
    }
    const tex=this.texture;
    const data=tex.image.data;
    const offset=layer*n*n;
    for(let i=0;i<n*n;i++) data[offset+i]=rgba[i*4];
    tex.addLayerUpdate(layer);
    tex.needsUpdate=true;
    const now=performance.now();
    cache.set(id,{layer,start:null,ready:now,used:now});
    pages.set(id,layer,0);
  }

  pause(){
    clearTimeout(this.timer);
    clearTimeout(this.wake);
    for(const job of this.pending.values()) job.abort();
    this.pending.clear();
    for(const bitmap of this.decoded.values()) bitmap.close();
    this.decoded.clear();
    this.u.ctxBlend.value.fill(0);
    this.active=false;
  }

  clear(){
    this.pause();
    clearTimeout(this.expiry);
    this.cache.clear();
    this.recent.clear();
    this.recentBytes=0;
    this.pages.texture.dispose();
    this.u.photoPages.value=null;
    this.u.ctxImages.value=null;
    this.texture?.dispose();
    this.texture=this.ctx=null;
    this.active=false;
  }
}
