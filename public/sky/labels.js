import { namedStars } from "./names.js";
import { projectStars, skyData } from "./catalogue.js";

export function drawStarNames(ctx, frame, hits, targets, family, size, belt) {
  if (!skyData.stars) return;
  const {width,height}=frame;
  const reserved = hits.filter(hit => hit.label).map(hit => hit.label);
  const ceiling = belt ? (width<=760?96:62) : width<=760 || height<=540 ? 61 : 37;
  const blocked = (x,y) => targets ? !!targets.front(x,y) :
    hits.some(h => !h.label && (x-h.x)**2+(y-h.y)**2 < (h.r+3)**2);
  ctx.save();
  ctx.font = "400 "+size+"px "+family;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#b3cde5";
  ctx.shadowColor = "#010510";
  ctx.shadowBlur = 4;
  projectStars(skyData.stars,frame,(i,x,y)=>{
    if (y<ceiling || y>height-51 || blocked(x,y)) return;
    const name=namedStars[i][1], w=ctx.measureText(name).width, h=size+4;
    for (const [left,cy] of [[x+8,y],[x-w-8,y],[x-w/2,y+15],[x-w/2,y-15]]) {
      const top=cy-h/2;
      if(left<6 || left+w>width-6 || top<ceiling || top+h>height-49) continue;
      if(reserved.some(([a,b,c,d])=>left<a+c+5 && left+w+5>a && top<b+d+3 && top+h+3>b)) continue;
      if([left,left+w/2,left+w].some(px=>blocked(px,cy)||blocked(px,top)||blocked(px,top+h))) continue;
      ctx.fillText(name,left,cy);
      reserved.push([left,top,w,h]);
      break;
    }
  },namedStars.length);
  ctx.restore();
}
