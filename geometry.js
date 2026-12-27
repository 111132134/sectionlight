'use strict';
const Section = (() => {
  const maxFaces = 60000, maxBytes = 16 * 1024 * 1024;

  function bounds(points) {
    const lo = points[0].slice(), hi = lo.slice();
    for (const p of points) p.forEach((x, i) => {
      lo[i] = Math.min(lo[i], x);
      hi[i] = Math.max(hi[i], x);
    });
    const size = hi.map((x, i) => x - lo[i]);
    return {lo, hi, size, center: size.map((s,i) => lo[i] + s/2), span: Math.max(...size)};
  }

  function model(triangles) {
    if (!triangles.length || triangles.length > maxFaces) throw Error('请选含 1 至 60,000 个三角面的模型。');
    const points = triangles.flat();
    if (points.some(p => p.length !== 3 || p.some(x => !Number.isFinite(x) || Math.abs(x) > 1e9)))
      throw Error('顶点坐标无效或超出 ±10⁹。');
    const box = bounds(points);
    if (box.span < 1e-6) throw Error('模型跨度小于 0.000001，请先放大模型。');
    const faces = [];
    for (const [a,b,c] of triangles) {
      const [x,y,z] = b.map((v,i) => v-a[i]), [u,v,w] = c.map((v,i) => v-a[i]);
      const normal = [y*w-z*v,z*u-x*w,x*v-y*u];
      const length = Math.hypot(...normal);
      if (length) faces.push({vertices:[a,b,c], normal:normal.map(n => n/length)});
    }
    if (!faces.length) throw Error('模型只有退化三角形。');
    return {faces, box: faces.length === triangles.length ? box : bounds(faces.flatMap(f => f.vertices))};
  }

  function parse(buffer) {
    if (buffer.byteLength > maxBytes) throw Error('文件超过 16 MiB，请先简化模型。');
    const data = new DataView(buffer), triangles = [];
    const count = buffer.byteLength >= 84 ? data.getUint32(80,true) : 0;
    // Binary STL headers sometimes start with "solid" too.
    if (84 + count * 50 === buffer.byteLength) {
      if (count > maxFaces) throw Error('三角面超过 60,000，请先简化模型。');
      for (let k=0; k<count; k++) {
        const offset = 96 + k*50;
        triangles.push([0,1,2].map(i => [0,1,2].map(j => data.getFloat32(offset+12*i+4*j,true))));
      }
    } else {
      const text = new TextDecoder().decode(buffer).trim();
      const fail = () => {throw Error('读不到完整的 STL，请检查文件格式和长度。');};
      if (!/^solid\b/i.test(text) || text.includes('\0')) fail();
      const token = /\S+/g;
      function next() {return token.exec(text)?.[0] || fail();}
      function expect(s) {if (next().toLowerCase() !== s) fail();}
      function number() {
        const s = next();
        if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s) || !Number.isFinite(+s)) fail();
        return +s;
      }
      const triple = () => [number(),number(),number()];
      token.lastIndex = text.search(/[\r\n]/);
      while (true) {
        const word = next().toLowerCase();
        if (word === 'endsolid') {
          if (/[\n\r]/.test(text.slice(token.lastIndex))) fail();
          break;
        }
        if (word !== 'facet') fail();
        expect('normal'); triple(); expect('outer'); expect('loop');
        triangles.push([0,1,2].map(() => {expect('vertex'); return triple();}));
        if (triangles.length > maxFaces) throw Error('三角面超过 60,000，请先简化模型。');
        expect('endloop'); expect('endfacet');
      }
    }
    return model(triangles);
  }

  const planes = [[1,2],[0,2],[0,1]];
  function slice(mesh, axis, height) {
    const {box,faces} = mesh;
    if (!planes[axis] || !Number.isFinite(height)) throw Error('无效的切面。');
    const [u,v] = planes[axis];
    const eps = Math.max(box.span * 1e-9, ...box.center.map(x => Math.abs(x)*Number.EPSILON*4));
    const nodes = [], grid = new Map(), edges = new Map();
    function node(p) {
      const x = Math.round((p[u]-box.lo[u])/eps), y = Math.round((p[v]-box.lo[v])/eps);
      for (let i=x-1;i<=x+1;i++) for (let j=y-1;j<=y+1;j++) {
        const candidate = grid.get(i+','+j);
        if (candidate && Math.hypot(candidate.xy[0]-p[u],candidate.xy[1]-p[v]) <= eps) return candidate;
      }
      const n = {xy:[p[u],p[v]], links:[], id:nodes.length};
      grid.set(x+','+y,n); nodes.push(n);
      return n;
    }
    function edge(p,q,flat) {
      const a=node(p), b=node(q);
      if (a===b) return;
      const key = Math.min(a.id,b.id)*1000000 + Math.max(a.id,b.id);
      const old=edges.get(key);
      // Interior diagonals of a coplanar patch occur twice. An adjoining
      // non-coplanar triangle always contributes a single boundary edge.
      if (flat && old?.flat) edges.delete(key);
      else if (!old || !flat) edges.set(key,{a,b,flat});
    }
    for (const {vertices:t} of faces) {
      const d=t.map(p => Math.abs(p[axis]-height)<=eps ? 0 : p[axis]-height);
      if (d.every(n=>!n)) {
        t.forEach((p,i)=>edge(p,t[(i+1)%3],true));
        continue;
      }
      const hits=[];
      for (let i=0;i<3;i++) {
        const j=(i+1)%3;
        if (!d[i]) hits.push(t[i]);
        if (d[i]*d[j]<0) {
          const f=d[i]/(d[i]-d[j]);
          hits.push(t[i].map((x,k)=>x+(t[j][k]-x)*f));
        }
      }
      if (hits.length===2) edge(...hits,false);
    }
    const paths=[];
    let length=0;
    for (const e of edges.values()) {
      e.a.links.push(e); e.b.links.push(e);
      length+=Math.hypot(e.b.xy[0]-e.a.xy[0],e.b.xy[1]-e.a.xy[1]);
    }
    function trace(start) {
      for (let e of start.links) {
        if (e.used) continue;
        let n=start;
        const points=[n.xy];
        while (e && !e.used) {
          e.used=true;
          n=e.a===n ? e.b : e.a;
          if (n===start) break;
          points.push(n.xy);
          e=n.links.length===2 && n.links.find(link=>!link.used);
        }
        paths.push({points,closed:n===start});
      }
    }
    nodes.filter(n=>n.links.length!==2).forEach(trace);
    nodes.forEach(trace);
    return {paths,length, box: paths.length ? bounds(paths.flatMap(p=>p.points)) : null, axis,height};
  }

  function svg(cut,unit) {
    if (!cut.box || !['mm','cm','in'].includes(unit)) throw Error('请检查截面和单位。');
    const {lo,hi,size,span}=cut.box;
    const pad=span*.005;
    const w=size[0]+pad*2, h=size[1]+pad*2;
    const fmt=n=>Number(n.toPrecision(12));
    const paths=cut.paths.map(p => '<path d="M'+p.points.map(([x,y]) =>
      fmt(x-lo[0]+pad)+' '+fmt(hi[1]-y+pad)).join('L')+(p.closed?'Z':'')+'"/>').join('\n');
    return '<svg xmlns="http://www.w3.org/2000/svg" width="'+fmt(w)+unit+'" height="'+fmt(h)+unit+
      '" viewBox="0 0 '+fmt(w)+' '+fmt(h)+'" fill="none" stroke="#172932" stroke-width="'+fmt(span/900)+'">\n'+paths+'\n</svg>';
  }
  return {parse,model,slice,planes,svg,maxBytes};
})();
if (typeof module !== 'undefined') module.exports=Section;
