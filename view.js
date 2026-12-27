'use strict';
const Drawing = (() => {
  function surface(canvas) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const d=Math.min(2,devicePixelRatio,Math.sqrt(2600000/(w*h)));
    canvas.width=Math.round(w*d); canvas.height=Math.round(h*d);
    const c=canvas.getContext('2d');
    c.scale(d,d);
    return {w,h,c,d};
  }
  function line(c,a,b,color,width=1) {
    c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.lineWidth=width;c.strokeStyle=color;c.stroke();
  }
  function contour(c,paths,project) {
    c.beginPath();
    for (const {points,closed} of paths) {
      c.moveTo(...project(points[0]));
      for(let i=1;i<points.length;i++) c.lineTo(...project(points[i]));
      if (closed) c.closePath();
    }
  }
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

  // Rasterize into a depth buffer. Sorting triangles by their centers gives
  // incorrect occlusion around the bore and on long, narrow faces.
  function raster(canvas,mesh,project,eye,right,up) {
    const w=canvas.width,h=canvas.height;
    const img=new ImageData(w,h), pixels=img.data, depths=new Float32Array(w*h).fill(-Infinity);
    for(const {vertices,normal} of mesh.faces) {
      const [[x,y,z],[bx,by,bz],[cx,cy,cz]]=vertices.map(project);
      const x0=Math.max(0,Math.ceil(Math.min(x,bx,cx))),x1=Math.min(w-1,Math.floor(Math.max(x,bx,cx)));
      const y0=Math.max(0,Math.ceil(Math.min(y,by,cy))),y1=Math.min(h-1,Math.floor(Math.max(y,by,cy)));
      const dx=bx-x,dy=by-y,ex=cx-x,ey=cy-y,det=dx*ey-dy*ex;
      if (!det || x1<x0 || y1<y0) continue;
      const facing=dot(normal,eye), flip=facing<0?-1:1;
      const nx=dot(normal,right)*flip,ny=dot(normal,up)*flip,nz=Math.abs(facing);
      const diffuse=Math.max(0,.46*nz+.78*ny-.42*nx);
      const glint=65*Math.pow(Math.max(0,.85*nz+.26*ny-.46*nx),18);
      const light=41+145*diffuse+glint+26*(1-nz)+24*Math.sin(6*nx+ny*2);
      for(let j=y0;j<=y1;j++) for(let i=x0;i<=x1;i++) {
        const s=((i-x)*ey-(j-y)*ex)/det,t=(dx*(j-y)-dy*(i-x))/det;
        if (s< -1e-7 || t< -1e-7 || s+t>1.0000001) continue;
        const depth=z+s*(bz-z)+t*(cz-z), k=j*w+i;
        if(depth<=depths[k])continue;
        depths[k]=depth;
        const v=light+18*(.5-j/h)+14*depth/w;
        pixels[4*k]=v*.87;pixels[4*k+1]=v+13;pixels[4*k+2]=v*1.03+25;pixels[4*k+3]=255;
      }
    }
    const buffer=document.createElement('canvas');
    buffer.width=w;buffer.height=h;
    buffer.getContext('2d').putImageData(img,0,0);
    return buffer;
  }

  function model(canvas,mesh,cut,{yaw,pitch,zoom}) {
    const {c,w,h,d}=surface(canvas);
    const {box}=mesh;
    const [u,v]=Section.planes[cut.axis];
    const a=Math.cos(yaw),b=Math.sin(yaw),r=Math.cos(pitch),s=Math.sin(pitch);
    const right=[a,b,0],up=[-b*s,a*s,r],eye=[b*r,-a*r,s];
    const projectSize=axis=>axis.reduce((v,x,i)=>v+Math.abs(x)*box.size[i],0);
    const scale=Math.min(w*.75/box.span,h*.92/box.span,w*.96/projectSize(right),(h-82)/projectSize(up))*zoom;
    const projection=p=>{
      const q=p.map((x,i)=>x-box.center[i]);
      return [w/2+scale*dot(q,right),h*.49-scale*dot(q,up),scale*dot(q,eye)];
    };
    const floor=(x,y)=>projection([box.center[0]+x,box.center[1]+y,box.lo[2]]);
    for (let i=-20;i<=20;i++) {
      const k=box.span/10;
      line(c,floor(i*k,-20*k),floor(i*k,20*k),'#52738317');
      line(c,floor(-20*k,i*k),floor(20*k,i*k),'#52738317');
    }
    c.save(); const center=floor(0,0);
    c.translate(center[0],center[1]); c.scale(scale*box.span,scale*box.span*(Math.abs(s)*.8+.2));
    const shadow=c.createRadialGradient(0,0,0,0,0,.58);
    shadow.addColorStop(0,'#0e2638a8');shadow.addColorStop(.65,'#243f5455');shadow.addColorStop(1,'#16304200');
    c.fillStyle=shadow;c.fillRect(-1,-1,2,2);c.restore();
    c.drawImage(raster(canvas,mesh,p=>projection(p).map(x=>x*d),eye,right,up),0,0,w,h);
    function onPlane([x,y]) {
      const p=[];p[cut.axis]=cut.height;p[u]=x;p[v]=y;
      return projection(p);
    }
    const margin=box.span*.04;
    const vertices=[[0,0],[1,0],[1,1],[0,1]].map(pair=>onPlane(pair.map((bit,i)=>{
      const ax=i?v:u;
      return bit?box.hi[ax]+margin:box.lo[ax]-margin;
    })));
    c.beginPath();for(const p of vertices)c.lineTo(...p);c.closePath();
    c.fillStyle='#fa75261d';c.fill();c.strokeStyle='#d95b27';c.lineWidth=1;c.stroke();
    for (const [x,y] of vertices) {c.fillStyle='#d95b27';c.fillRect(x-2,y-2,4,4);}
    contour(c,cut.paths,onPlane);
    c.lineJoin='round';
    c.strokeStyle='#72260377';c.lineWidth=3;c.stroke();
    c.strokeStyle='#ffad61';c.lineWidth=1.6;c.stroke();

    const origin=[w<500?40:58,h-(h<420?82:103)];
    c.font='bold 11px Menlo, monospace'; c.textAlign='center';
    for(let i=0;i<3;i++) {
      const pt=m=>[origin[0]+right[i]*m,origin[1]-up[i]*m];
      const color=i===cut.axis?'#c6470f':'#264557';
      line(c,origin,pt(23),color,1.6);c.fillStyle=color;
      const [x,y]=pt(33); c.fillText('XYZ'[i],x,y+4);
    }
  }

  function profile(canvas,cut,unit,fmt) {
    const {c,w,h}=surface(canvas);
    const small=h<420 || w<420;
    const cx=w*.48,cy=h*.51;
    c.textAlign='center';c.font=(small?11:13)+'px Menlo, monospace';
    c.fillStyle='#b6d2db';
    if (!cut.box) {c.fillText('此处没有轮廓，试试移动切面。',w/2,h/2);return;}
    const {size,span,center}=cut.box;
    const k=Math.min((w-(small?93:143))/(size[0]||span*.01),(h-(small?124:200))/(size[1]||span*.01));
    const xy=([x,y])=>[cx+(x-center[0])*k,cy-(y-center[1])*k];
    const grid=Math.pow(10,Math.floor(Math.log10(55/k)))*k;
    for(let i=0;i<=w/grid/2+2;i++) for(const sign of i?[1,-1]:[1]) {
      const x=cx+i*sign*grid;line(c,[x,0],[x,h],i%5?'#c2e5f609':'#c2e5f615');
    }
    for(let i=0;i<=h/grid/2+2;i++) for(const sign of i?[1,-1]:[1]) {
      const y=cy+i*sign*grid;line(c,[0,y],[w,y],i%5?'#c2e5f609':'#c2e5f615');
    }
    c.setLineDash([8,4,2,4]);
    line(c,[0,cy],[w,cy],'#9ac9d67a'); line(c,[cx,0],[cx,h],'#9ac9d67a'); c.setLineDash([]);
    const closed=cut.paths.filter(p=>p.closed);
    contour(c,closed,xy);
    c.save();c.clip('evenodd');c.fillStyle='#ed773128';c.fillRect(0,0,w,h);
    for(let x=-h;x<w;x+=small?6:8)line(c,[x,h],[x+h,0],'#ffa56580',.85);
    c.restore();
    contour(c,closed,xy);c.strokeStyle='#ffae77';c.lineWidth=1.7;c.stroke();
    contour(c,cut.paths.filter(p=>!p.closed),xy);c.setLineDash([6,4]);c.strokeStyle='#fff';c.stroke();c.setLineDash([]);
    function measure(x,y,length) {
      if(!length)return;
      const gap=small?21:34, color='#aed1da';
      line(c,[x,y-gap],[x+length*k,y-gap],color);
      for (const i of [x,x+length*k]) {
        line(c,[i,y-3],[i,y-gap-5],color);line(c,[i-3,y-gap+3],[i+3,y-gap-3],color,1.6);
      }
      c.fillStyle='#e3f7fc';c.fillText(fmt(length)+' '+unit,x+length*k/2,y-gap-6);
    }
    c.translate(cx,cy);
    measure(-size[0]*k/2,-size[1]*k/2,size[0]);
    c.rotate(Math.PI/2);
    measure(-size[1]*k/2,-size[0]*k/2,size[1]);
  }
  return {model,profile};
})();
