import test from "node:test";
import assert from "node:assert/strict";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {columns,grid,parseTile,photoBodies,photoTile} from "../public/terrain/photo-grid.js";
import {windowAt,reliefWindow} from "../public/terrain/hrsc/grid.js";
import {hrsc} from "../public/terrain/hrsc/sites.js";

test("Photos · repères, limites de longitude et lignes polaires aux deux niveaux",()=>{
  for(const body of Object.keys(photoBodies)) for(const level of [0,1]){
    const {height}=grid(body,level);
    for(let y=0;y<height;y++){
      const n=columns(height,y);
      const v=(y+.5)/height;
      assert.equal(photoTile(body,level,0,v),photoTile(body,level,1,v));
      assert.ok(Number.isInteger(n) && n<=192);
      for(let x=0;x<n;x++){
        const key=photoTile(body,level,(x+.5)/n,v);
        assert.deepEqual(parseTile(key),{body:Number(body),level,x,y,width:n,height});
      }
      assert.equal(parseTile(body+"/"+level+"/"+n+"-"+y),null);
    }
    for(const v of [0,1]) assert.equal(photoTile(body,level,.1,v),photoTile(body,level,.8,v));
  }
  assert.equal(photoTile(499,1,(180-133.8)/360,(90-18.65)/180),"499/1/24-38");
  assert.equal(photoTile(301,1,.5,.5),"301/1/48-24");
  for(const key of ["499/1/../12","399/0/1-2","499/2/0-0","301/0/0-12","499/1/01-2"])
    assert.equal(parseTile(key),null);
});

test("Relief · les quatre grilles HRSC/MOLA et le DTM de Melas conservent leurs hauteurs",()=>{
  function heights(name,n){
    const raw=gunzipSync(readFileSync("public/terrain/"+name+".bin"));
    assert.equal(raw.length,n*n*2);
    const data=new Int16Array(raw.buffer,raw.byteOffset,n*n);
    for(let i=0;i<data.length;i++) if(i%n) data[i]+=data[i-1];
    return data;
  }
  assert.equal(hrsc.length,4);
  for(const site of hrsc){
    const data=heights("hrsc/"+site.name,1024);
    assert.ok(data.every(h=>h>=-8500 && h<22500));
    if(site.name==="olympus") assert.ok(data[512*1024+512]>18000);
  }
  const stereo=heights("melas-orbit",512);
  assert.ok(stereo[256*512+256]>-8500 && stereo[256*512+256]<0);
  assert.ok(stereo.includes(-32768),"Lacunes conservées");
});

test("HRSC · la fenêtre contient la cible du pôle nord au pôle sud et franchit ±180°",()=>{
  for(let i=0;i<=720;i++) for(let lon=-180;lon<=180;lon+=2){
    const lat=i/4-90;
    const site=windowAt(lon,lat);
    const v=(site.north-lat)/site.span;
    const u=((lon-site.west+360)%360)/(site.span*site.stretch);
    assert.ok(v>.09 && v<.91);
    assert.ok(site.pole || (u>.09 && u<.91));
  }
  for(const lat of [-90,0,90]) assert.deepEqual(windowAt(-180,lat),windowAt(180,lat));
  for(const [x,y] of [[-1,4],[12,105],[10,0],[209,52],[.1,33]]) assert.equal(reliefWindow(x,y),null);
});
