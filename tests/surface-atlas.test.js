import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Group,PerspectiveCamera} from "../public/vendor/three.module.js";
import {SurfaceAtlas,feature} from "../public/terrain/atlas.js";

test("Atlas · coordonnées UAI et noms accentués du catalogue martien",()=>{
  const {places}=JSON.parse(readFileSync("public/terrain/mars-names.json","utf8"));
  assert.ok(places.length>2000);
  assert.ok(places.every(([name,code,x,y,d])=>name && code && Math.abs(x)<=180 && Math.abs(y)<=90 && d>=0));
  assert.ok(places.some(([name])=>/[^\x00-\x7f]/.test(name)));
  const summit=places.find(([name])=>name==="Olympus Mons");
  assert.ok(Math.abs(summit[2]+133.8)<.02 && Math.abs(summit[3]-18.65)<.02);
  const jezero=feature(places.find(([name])=>name==="Jezero"));
  assert.ok(jezero.direction.z<0 && jezero.direction.y>0);
});

test("Atlas · séparation des deux catalogues lunaires, repères des deux hémisphères",()=>{
  const primary=JSON.parse(readFileSync("public/terrain/moon-names.json","utf8"));
  const additional=JSON.parse(readFileSync("public/terrain/moon-satellites.json","utf8"));
  assert.equal(primary.sha256,additional.sha256);
  assert.ok(primary.places.length>=2000 && primary.places.every(p=>p[1]!=="SF"));
  assert.equal(primary.satellites,additional.places.length);
  assert.ok(additional.places.length>=7000 && additional.places.every(p=>p[1]==="SF"));
  const lookup=name=>feature(primary.places.find(p=>p[0]===name));
  assert.ok(lookup("Tycho").direction.y<0);
  assert.ok(lookup("Copernicus").direction.x>0);
  assert.ok(lookup("Tsiolkovskiy").direction.x<0);
  assert.ok(lookup("Mare Imbrium").region);
});

test("Atlas · rotation de Mars, occultation, collisions et détail progressif",()=>{
  const atlas=new SurfaceAtlas("mars");
  atlas.places=[["Face","AA",0,0,800],["Voisin","AA",.01,0,700],
    ["Dos","AA",180,0,600],["Détail","AA",5,0,20]].map(feature);
  const perspective=new PerspectiveCamera(40,1,.001,100);
  perspective.position.set(3,0,0);
  perspective.lookAt(0,0,0);
  const group=new Group();
  const current={group,profile:{radius:3396},uniforms:{polar:{value:.994}}};
  const labels=[];
  const noop=()=>{};
  const ctx={save:noop,restore:noop,beginPath:noop,arc:noop,stroke:noop,fill:noop,
    strokeText:noop,measureText:()=>({width:50}),fillText:name=>labels.push(name)};
  function draw(){
    labels.length=0;
    perspective.updateMatrixWorld();
    group.updateMatrixWorld();
    atlas.draw(ctx,{perspective,current},1000,1000,"sans-serif");
    return labels;
  }
  assert.deepEqual(draw(),["Face"]);
  group.rotation.y=Math.PI;
  assert.deepEqual(draw(),["Dos"]);
  group.rotation.y=0;
  perspective.position.x=1.1;
  perspective.lookAt(...atlas.places[3].direction.toArray());
  assert.deepEqual(draw(),["Détail"]);
});
