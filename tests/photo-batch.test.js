import test from "node:test";
import assert from "node:assert/strict";
import {photoBatch,reveal} from "../public/terrain/photo-batch.js";
import {grid,columns,photoVersion} from "../public/terrain/photo-grid.js";

test("CTX · les 834 aperçus changent de version, sans invalider la HD ou la Lune",()=>{
  const {height}=grid(499,0);
  let count=0;
  for(let y=0;y<height;y++) count+=columns(height,y);
  assert.equal(count,834);
  assert.equal(photoVersion(499,0),"v4");
  assert.equal(photoVersion(499,1),"v3");
  for(const level of [0,1]) assert.equal(photoVersion(301,level),"v2");
});

test("Photos · priorité centrale en résolution normale et économique, y compris la tuile 0 de Valles",()=>{
  const wanted=new Set(["overview",0,"499/0/1-2","499/1/5-9",3,10,5]);
  const full=photoBatch(wanted,"overview",false);
  assert.deepEqual(full.previews,["overview","499/0/1-2"]);
  assert.deepEqual(full.core,[0,"499/1/5-9",3,10]);
  assert.deepEqual(full.outer,[5]);
  assert.deepEqual(photoBatch(wanted,"overview",true).outer,[10,5]);
});

test("Photos · le centre apparaît ensemble sans faire clignoter une page déjà visible",()=>{
  const cache=new Map([[0,{start:1,ready:1}],[1,{start:null,ready:15}]]);
  const keys=[0,1,2], failed=new Map();
  assert.equal(reveal(keys,cache,failed,20,650),665);
  assert.equal(cache.get(1).start,null);
  cache.set(2,{start:null,ready:30});
  assert.equal(reveal(keys,cache,failed,32,650),Infinity);
  assert.deepEqual([...cache.values()].map(e=>e.start),[1,32,32]);
});

test("Photos · les voisines en erreur ou trop lentes ne bloquent pas le fondu",()=>{
  for(const failed of [new Map(),new Map([[2,1000]])]){
    const cache=new Map([[1,{start:null,ready:40}]]);
    const now=failed.size ? 50 : 690;
    assert.equal(reveal([1,2],cache,failed,now,650),Infinity);
    assert.equal(cache.get(1).start,now);
    cache.set(2,{start:null,ready:720});
    reveal([1,2],cache,failed,720,650);
    assert.equal(cache.get(1).start,now);
    assert.equal(cache.get(2).start,720);
  }
});
