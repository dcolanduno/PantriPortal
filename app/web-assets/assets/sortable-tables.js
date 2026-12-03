(function(){
 'use strict';
 const cmp=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
 const value=cell=>{
  const text=(cell?.dataset.sortValue??cell?.textContent??'').trim();
  const clean=text.replace(/[$,\s]/g,'');
  if(/^[-+]?\d+(?:\.\d+)?%?$/.test(clean))return Number(clean.replace('%',''));
  return text;
 };
 function activate(table){
  const head=table.tHead?.rows[0], body=table.tBodies[0];
  if(!head||!body||head.dataset.sortReady)return;
  head.dataset.sortReady='true';
  const headers=[...head.cells];
  const labels=headers.map(cell=>cell.textContent.trim());
  const host=table.closest('[id]');
  const key=host?'pp-columns:'+host.id+':'+JSON.stringify(labels):'';
  let source=null;
  function move(from,to,save=true){
   if(from===to||!headers[from]||!headers[to])return;
   for(const row of table.rows){
    if(row.cells.length!==headers.length||[...row.cells].some(cell=>cell.colSpan!==1||cell.rowSpan!==1))continue;
    const item=row.cells[from],target=row.cells[to];
    if(from<to)target.after(item);else target.before(item);
   }
   if(key&&save)try{localStorage.setItem(key,JSON.stringify([...head.cells].map(cell=>headers.indexOf(cell))))}catch{}
  }
  if(key)try{
   const order=JSON.parse(localStorage.getItem(key));
   if(Array.isArray(order)&&order.length===headers.length&&new Set(order).size===headers.length&&order.every(i=>Number.isInteger(i)&&headers[i]))
    order.forEach((original,index)=>move(headers[original].cellIndex,index,false));
  }catch{}
  for(const cell of headers){
   if(cell.tagName!=='TH'||cell.colSpan!==1||!cell.textContent.trim()||cell.querySelector('button,input,select'))continue;
   const button=document.createElement('button');
   button.type='button';button.className='table-sort';
   button.append(...cell.childNodes);
   const arrow=document.createElement('span');arrow.setAttribute('aria-hidden','true');arrow.textContent=' ↕';button.append(arrow);
   cell.append(button);
   const grip=document.createElement('button');
   grip.type='button';grip.className='table-column-grip';grip.draggable=true;grip.textContent='⠿';
   const label=labels[headers.indexOf(cell)];
   grip.setAttribute('aria-label','Move '+label+' column');
   grip.title='Drag to move. Use Left or Right arrow keys when focused.';
   cell.append(grip);
   grip.ondragstart=event=>{
    source=cell;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',label);
   };
   grip.ondragend=()=>{source=null;for(const header of head.cells)header.classList.remove('table-column-target')};
   grip.onkeydown=event=>{
    if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    const from=cell.cellIndex;
    move(from,from+(event.key==='ArrowLeft'?-1:1));grip.focus();
   };
   let touch=null;
   grip.onpointerdown=event=>{
    if(event.pointerType==='touch'){touch=event.pointerId;grip.setPointerCapture(touch)}
   };
   grip.onpointerup=event=>{
    if(touch!==event.pointerId)return;
    touch=null;
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('th');
    if(target?.parentElement===head)move(cell.cellIndex,target.cellIndex);
   };
   grip.onpointercancel=()=>{touch=null};
   cell.ondragover=event=>{if(source){event.preventDefault();cell.classList.add('table-column-target')}};
   cell.ondragleave=()=>cell.classList.remove('table-column-target');
   cell.ondrop=event=>{
    if(!source)return;
    event.preventDefault();move(source.cellIndex,cell.cellIndex);
    cell.classList.remove('table-column-target');source=null;
   };
   button.onclick=()=>{
    const index=cell.cellIndex;
    const ascending=cell.getAttribute('aria-sort')!=='ascending';
    for(const header of head.cells){header.removeAttribute('aria-sort');const icon=header.querySelector('.table-sort span:last-child');if(icon)icon.textContent=' ↕'}
    cell.setAttribute('aria-sort',ascending?'ascending':'descending');arrow.textContent=ascending?' ↑':' ↓';
    const rows=[...body.rows].filter(row=>row.cells.length===head.cells.length);
    rows.sort((a,b)=>{
     const left=value(a.cells[index]),right=value(b.cells[index]);
     if(left===''||right==='')return left===''?(right===''?0:1):-1;
     return (typeof left==='number'&&typeof right==='number'?left-right:cmp.compare(left,right))*(ascending?1:-1);
    });
    body.append(...rows);
   };
  }
 }
 window.PantrySortableTable=activate;
 new MutationObserver(records=>{
  for(const record of records){
   if(record.target.closest?.('table'))activate(record.target.closest('table'));
   for(const node of record.addedNodes)if(node.nodeType===1){
    if(node.matches('table'))activate(node);
    node.querySelectorAll('table').forEach(activate);
   }
  }
 }).observe(document.body,{childList:true,subtree:true});
 document.querySelectorAll('table').forEach(activate);
})();
