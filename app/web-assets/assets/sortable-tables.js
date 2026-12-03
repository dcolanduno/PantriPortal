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
  for(const [index,cell] of [...head.cells].entries()){
   if(cell.tagName!=='TH'||cell.colSpan!==1||!cell.textContent.trim()||cell.querySelector('button,input,select'))continue;
   const button=document.createElement('button');
   button.type='button';button.className='table-sort';
   button.append(...cell.childNodes);
   const arrow=document.createElement('span');arrow.setAttribute('aria-hidden','true');arrow.textContent=' ↕';button.append(arrow);
   cell.append(button);
   button.onclick=()=>{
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
