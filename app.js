'use strict';
(() => {
  const el=id=>document.getElementById(id);
  const axes=[...document.querySelectorAll('.axis button')];
  const slider=el('height'),pos=el('position'),unit=el('unit');
  // Only round measured lengths. Rounding absolute coordinates can merge distinct slices far from the origin.
  const fmt=n=>String(Number(n.toPrecision(6)));
  let mesh,cut,view,axis,pending=false,drag;
  function draw() {
    pending=false;
    Drawing.model(el('model'),mesh,cut,view);
    Drawing.profile(el('profile'),cut,unit.value,fmt);
  }
  function redraw() {
    if(!pending) setTimeout(draw,8);
    pending=true;
  }
  function note(message='') {el('notice').textContent=message;el('notice').hidden=!message;}
  function update(height) {
    const {box}=mesh;
    cut=Section.slice(mesh,axis,height);
    slider.value=height;pos.value=height;
    slider.style.setProperty('--progress',(box.size[axis]?100*(height-box.lo[axis])/box.size[axis]:0)+'%');
    const plane=Section.planes[axis].map(i=>'XYZ'[i]).join('');
    el('plane').textContent=plane+' 平面 · '+'XYZ'[axis]+' = '+String(height);
    const closed=cut.paths.filter(p=>p.closed).length,open=cut.paths.length-closed;
    el('count').textContent=closed+' 闭合'+(open?' / '+open+' 开放':'');
    el('length').textContent='总长 '+fmt(cut.length)+' '+unit.value;
    el('size').textContent='XYZ   '+box.size.map(fmt).join(' × ')+' '+unit.value;
    el('save').disabled=!cut.paths.length;
    redraw();
  }
  function setAxis(i,height=mesh.box.center[i]) {
    axis=i;
    axes.forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
    const {lo,hi}=mesh.box;
    pos.min=slider.min=lo[i];pos.max=slider.max=hi[i];
    el('lo').textContent=String(lo[i]);el('hi').textContent=String(hi[i]);
    slider.disabled=pos.disabled=el('middle').disabled=lo[i]===hi[i];
    update(height);
  }
  function reset() {view={yaw:.61,pitch:.66,zoom:1};redraw();}
  function load(item,name,height) {
    mesh=item;reset();note();
    el('name').textContent=el('name').title=name;
    el('faces').textContent=mesh.faces.length.toLocaleString('en-US')+' 三角面';
    setAxis(2,height);
  }
  function demo(){unit.value='mm';load(Section.model(flange()),'八孔法兰.stl',6);}
  axes.forEach((b,i)=>b.onclick=()=>setAxis(i));
  slider.oninput=()=>{note();update(+slider.value);};
  pos.onchange=()=>{
    if(!pos.value || !pos.validity.valid) {pos.value=cut.height;note('请输入 '+slider.min+' 到 '+slider.max+' 之间的坐标。');return;}
    note();update(+pos.value);
  };
  unit.onchange=()=>update(cut.height);
  el('middle').onclick=()=>update(mesh.box.center[axis]);
  el('demo').onclick=demo;
  el('open').onclick=()=>el('file').click();
  el('file').onchange=async function(){
    const file=this.files[0]; if(!file)return;
    this.value='';
    el('open').disabled=el('demo').disabled=true;
    try {
      if(file.size>Section.maxBytes) throw Error('文件超过 16 MiB，请先简化模型。');
      load(Section.parse(await file.arrayBuffer()),file.name);
    } catch(error) {note(error.message);}
    finally {el('open').disabled=el('demo').disabled=false;}
  };
  el('save').onclick=()=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([Section.svg(cut,unit.value)],{type:'image/svg+xml'}));
    link.download=el('name').textContent.replace(/\.stl$/i,'')+'-'+'XYZ'[axis]+String(cut.height)+'.svg';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  function zoom(f){view.zoom=Math.min(5,Math.max(.3,view.zoom*f));redraw();}
  function orbit(dx,dy) {
    view.yaw-=dx*.01;view.pitch=Math.max(-1.56,Math.min(1.56,view.pitch+dy*.01));redraw();
  }
  const stage=el('model');
  stage.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0)return;
    if(e.isTrusted) stage.setPointerCapture(e.pointerId);
    drag=e;
  };
  stage.onpointermove=e=>{
    if(drag?.pointerId!==e.pointerId)return;
    orbit(e.clientX-drag.clientX,e.clientY-drag.clientY);drag=e;
  };
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=()=>drag=null;
  stage.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.002));};
  stage.onkeydown=e=>{
    const steps={ArrowRight:[12,0],ArrowLeft:[-12,0],ArrowDown:[0,12],ArrowUp:[0,-12]};
    if(steps[e.key])orbit(...steps[e.key]);
    else if(e.key==='+' || e.key==='=') zoom(1.2);
    else if(e.key==='-')zoom(1/1.2);
    else return;
    e.preventDefault();
  };
  el('home').onclick=reset;
  el('minus').onclick=()=>zoom(1/1.2);
  el('plus').onclick=()=>zoom(1.2);
  demo();new ResizeObserver(redraw).observe(stage);
})();
