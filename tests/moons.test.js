import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { allOrbits } from "./orbits.mjs";
import { activeBodies, solve, byId, len, minus, moons, DAY, AU, start } from "../public/astronomy.js";
import { DetailGroups, detailScale, asteroidScale } from "../public/detail.js";
import { additions } from "../public/moons/catalogue.js";
import { ringProfile, gapToRing } from "../public/system/ring-profiles.js";

await allOrbits();

test("45 lunes • 368 positions Horizons intermédiaires relatives aux planètes",async()=>{
  const {jd,positions}=JSON.parse(await readFile("tests/moon-samples.json","utf8"));
  assert.equal(moons.length,45);
  assert.equal(additions.length,22);
  assert.equal(jd.length,16);
  for(const [index,date] of jd.entries()){
    solve((date-2440587.5)*DAY-69184);
    for(const b of [...additions, byId[901]]){
      const error=len(minus(b.rel,positions[b.id][index]));
      assert.ok(error<.25,b.name+" "+date+" "+error+" km");
      assert.ok(b.orbit.e<1 && b.orbit.a>byId[b.parent].r);
    }
  }
});

test("Les astéroïdes apparaissent avant les lunes et disparaissent au dézoom",()=>{
  const details=new DetailGroups();
  solve(start);
  for(const [width,height] of [[1280,700],[390,664],[844,240]]){
    const limit=detailScale(width,height), first=asteroidScale(width,height);
    // Simulate Jupiter in the field and the projected belt crossing a corner.
    const view={width,height,target:byId[10],normal:.7,belt:true};
    for(const [scale,expected] of [[first*.99,[]],[first,["belt"]],[limit*.99,["belt"]],[limit,[599,"belt"]],[first,["belt"]],[first*.99,[]]]) {
      const project=xyz=>xyz===byId[599].xyz ? [50,70] : xyz[0]===0 ? [-scale*3*AU,0] : [1e6,1e6];
      details.update({...view,scale,project});
      assert.deepEqual([...details.active],expected);
      solve(start,details.active);
      assert.equal(activeBodies.length,9+(expected.includes(599)?9:0)+(expected.includes("belt")?20:0));
    }
  }
});

test("La division d’Encke reste ouverte autour de Pan",()=>{
  const rings=ringProfile(699,60268);
  for (const km of [133422,133746]) assert.equal(gapToRing(rings,km/60268),0);
  assert.ok(gapToRing(rings,133584/60268)*60268>150);
});
