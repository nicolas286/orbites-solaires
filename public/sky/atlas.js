import { skyData, panoramaIndex, projectStars } from "./catalogue.js";

function surface(w,h) {
  const c=document.createElement("canvas");
  c.width=w;
  c.height=h;
  return c.getContext("2d");
}

// Keep the atlas independent of Three.js, including the no-WebGL fallback.
export class AtlasSky {
  draw(ctx, frame, dpr) {
    const {width,height,right,up,fwd,f} = frame;
    const {preview,stars} = skyData;
    // Geographic camera transforms can change the last bits of the axes
    // on every zoom step, even with no visible angular motion.
    const axes = [...right,...up].map(x=>Math.round(x*1e6));
    const key = [width,height,dpr,f,...axes,!!preview,!!stars].join();
    if (key !== this.key) {
      this.key = key;
      if (this.layer?.canvas.width !== Math.round(width*dpr) ||
          this.layer.canvas.height !== Math.round(height*dpr)) {
        this.layer = surface(Math.round(width*dpr),Math.round(height*dpr));
        const w=Math.min(360,Math.round(width/3)), h=Math.min(240,Math.round(height/3));
        this.haze = surface(w,h);
        this.pixels = this.haze.createImageData(w,h);
      }
      const g = this.layer;
      g.setTransform(dpr,0,0,dpr,0,0);
      g.fillStyle="#040913";
      g.fillRect(0,0,width,height);
      if (preview) {
        if (!this.map) {
          const s=surface(preview.width,preview.height);
          s.drawImage(preview,0,0);
          this.map=s.getImageData(0,0,preview.width,preview.height).data;
        }
        const {width:w,height:h,data} = this.pixels;
        for (let j=0,k=0; j<h; j++) {
          const v=(.5-(j+.5)/h)*height/f;
          for (let i=0; i<w; i++) {
            const u=((i+.5)/w-.5)*width/f;
            const index=panoramaIndex(right[0]*u+up[0]*v-fwd[0],
              right[1]*u+up[1]*v-fwd[1],right[2]*u+up[2]*v-fwd[2],1024,512);
            data[k++]=4+this.map[index]*.18;
            data[k++]=9+this.map[index+1]*.19;
            data[k++]=19+this.map[index+2]*.225;
            data[k++]=255;
          }
        }
        this.haze.putImageData(this.pixels,0,0);
        g.drawImage(this.haze.canvas,0,0,width,height);
      }
      if (stars) {
        g.globalCompositeOperation="lighter";
        projectStars(stars,frame,(i,x,y)=>{
          const a=stars.power[i], c=stars.color;
          const tint = c[3*i]<.82 ? "#b6cfff" : c[3*i+2]<.72 ? "#ffbf87" :
            c[3*i+2]<.92 ? "#ffe5bf" : "#f1f5ff";
          g.fillStyle=tint;
          const r=.42+a*.84;
          g.globalAlpha=Math.min(1,a*1.1);
          g.fillRect(x-r,y-r,2*r,2*r);
          if(a>.55) {
            g.globalAlpha=.12;
            g.beginPath();
            g.arc(x,y,r*2.35,0,Math.PI*2);
            g.fill();
          }
        });
        g.globalAlpha=1;
        g.globalCompositeOperation="source-over";
      }
    }
    ctx.drawImage(this.layer.canvas,0,0,width,height);
  }
}
