'use strict';
// Eight radial patches. Each top / bottom face is an annulus between
// a bolt hole and the four sides of the patch, so the holes are real.
function flange() {
  const faces=[];
  const polar=(a,r,z)=>[r*Math.cos(a),r*Math.sin(a),z].map(x=>+x.toFixed(8));
  function quad(a,b,c,d) {faces.push([a,b,c],[a,c,d]);}
  const step=Math.PI/4, N=24;
  const radius=a=>38+4*Math.cos(8*a);
  for(let sector=0;sector<8;sector++) {
    const angle=sector*step;
    const pt=(i,r,z)=>polar(angle+(i/N-.5)*step,r,z);
    const outer=(i,delta,z)=>pt(i,radius(angle+(i/N-.5)*step)+delta,z);
    function rim(i,z) {
      if (i<=N) return outer(i,-1,z);
      if (i<=N+6) return pt(N,33-(i-N)*13/6,z);
      if (i<=2*N+6) return pt(2*N+6-i,20,z);
      return pt(0,20+(i-2*N-6)*13/6,z);
    }
    const M=2*N+12;
    function hole(i,z) {
      const [x,y]=polar(angle,30,z);
      const [dx,dy]=polar(angle+2*Math.PI*(i-N/2)/M,4.4,z);
      return [x+dx,y+dy,z];
    }
    for(let i=0;i<M;i++) {
      const j=(i+1)%M;
      quad(hole(i,0),hole(i,12),hole(j,12),hole(j,0));
      quad(rim(i,12),rim(j,12),hole(j,12),hole(i,12));
      quad(hole(i,0),hole(j,0),rim(j,0),rim(i,0));
    }
    function profile(i) {
      return [outer(i,-1,0),outer(i,0,1),outer(i,0,11),outer(i,-1,12),
        ...[[20,12],[18,14],[18,25],[16,27],[11,27],[10,26],[10,1],[11,0],[20,0]].map(([r,z])=>pt(i,r,z))];
    }
    for(let i=0;i<N;i++) {
      const a=profile(i),b=profile(i+1);
      for(let k=0;k<a.length-1;k++) if (k!==3) quad(a[k],b[k],b[k+1],a[k+1]);
    }
  }
  return faces;
}
if(typeof module!=='undefined') module.exports=flange;
