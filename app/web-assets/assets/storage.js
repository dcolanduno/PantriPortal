(function(){
 'use strict';
 const bridge=window.PantryAdminBridge;
 const empty=()=>({boxes:[],rooms:[],types:[],can_manage:false});
 let data=empty(), inventory=[], current=null, image='', generation=0, owner='';
 const main=$('.main');
 $('.nav').insertAdjacentHTML('beforeend','<button type="button" data-page="storage"><span aria-hidden="true">📦</span> Storage</button>');
 main.insertAdjacentHTML('beforeend',`
 <section id="storage" class="section"><div class="panel">
  <div class="storage-heading">
   <h3>Household storage</h3>
   <div class="kitchen-toolbar"><button type="button" class="primary" id="storage-add">New box</button>
   <button type="button" class="secondary" id="storage-quick-add">Add item to a box</button>
   <button type="button" class="secondary" id="storage-new-room" hidden>New room</button></div>
  </div>
  <p id="storage-status" role="status"></p>
  <div class="storage-browse"><label>Search storage<input id="storage-search" type="search" maxlength="200" placeholder="Item name, label code, or notes"></label>
  <label>View<select id="storage-view"><option value="boxes">Boxes</option><option value="stored">Stored items spreadsheet</option><option value="all">Household inventory spreadsheet</option></select></label></div>
  <details id="storage-filters-details"><summary>Filters and sorting</summary><div class="storage-filters">
   <label>Room<select id="storage-room-filter"></select></label>
   <label>Item type<select id="storage-type-filter"></select></label>
   <label>Handling<select id="storage-handling"><option value="">Any handling</option><option value="fragile">Fragile</option><option value="heat">Keep out of heat</option></select></label>
   <label>Sort by<select id="storage-sort"><option value="room">Room, then box</option><option value="name">Name A–Z</option><option value="quantity">Quantity, highest first</option><option value="weight">Estimated weight, highest first</option><option value="updated">Recently updated</option></select></label>
  </div></details>
  <div class="kitchen-toolbar"><button type="button" class="secondary" id="storage-export">Download filtered CSV</button><button type="button" class="secondary" id="storage-refresh">Refresh</button></div>
  <p id="storage-count" role="status"></p><div id="storage-results"></div>
  <details id="storage-organize" hidden><summary>Manage rooms and item types</summary>
   <div class="storage-admin" id="storage-admin-content"></div>
  </details>
 </div></section>
 <dialog id="storage-box-dialog" class="kitchen-dialog" aria-labelledby="storage-box-title">
  <h2 id="storage-box-title">Storage box</h2><form id="storage-box-form">
   <div class="storage-filters">
    <label>Box name<input name="name" maxlength="120" required></label>
    <label>Room<select name="room_id" required></select></label>
   </div>
   <details id="storage-box-details"><summary>Label, weight, and handling</summary><div class="storage-filters">
    <label>Label code<input name="code" maxlength="80" placeholder="e.g. GAR-014"></label>
    <label>Estimated box weight<input name="weight" type="number" min="0.01" max="100000" step="any"></label>
    <label>Weight unit<select name="weight_unit"><option value="lb">lb</option><option value="kg">kg</option></select></label>
   </div>
   <label>Box description and notes<textarea name="notes" maxlength="1000"></textarea></label>
   <label class="checkbox-row"><input type="checkbox" name="fragile"> Fragile box</label>
   <label class="checkbox-row"><input type="checkbox" name="heat"> Keep box out of heat</label>
   <div class="kitchen-toolbar"><label class="file-button secondary">Upload QR or label photo<input type="file" id="storage-label-file" accept="image/*"></label><button type="button" class="secondary" id="storage-remove-photo">Remove label photo</button></div>
   <img class="storage-label" id="storage-label-preview" alt="Photograph of the box label" hidden>
   </details>
   <details id="storage-edit-contents"><summary>Edit existing contents</summary><div id="storage-item-editor"></div>
   <button type="button" class="secondary" id="storage-add-row">Add another item row</button></details>
   <p id="storage-box-error" role="alert"></p>
   <div class="kitchen-toolbar"><button type="button" class="secondary" id="storage-close-box">Cancel</button><button type="submit" class="secondary" id="storage-save-box">Save box</button><button type="submit" class="primary" id="storage-save-add">Save box and add items</button></div>
  </form>
 </dialog>
 <dialog id="storage-item-dialog" class="kitchen-dialog" aria-labelledby="storage-item-title">
  <h2 id="storage-item-title">Add item to a box</h2><form id="storage-quick-form">
   <label>Box<select name="box" required></select></label>
   <div id="storage-quick-fields"></div>
   <p id="storage-item-message" role="status"></p>
   <div class="kitchen-toolbar"><button type="button" class="secondary" id="storage-close-item">Done</button><button type="submit" class="primary">Add item</button></div>
  </form>
 </dialog>
 <dialog id="storage-room-dialog" class="kitchen-dialog" aria-labelledby="storage-room-title">
  <h2 id="storage-room-title">New room</h2><form id="storage-new-room-form">
   <label>Room name<input name="name" maxlength="80" required placeholder="e.g. Garage"></label>
   <p id="storage-room-error" role="alert"></p>
   <div class="kitchen-toolbar"><button type="button" class="secondary" id="storage-close-room">Cancel</button><button type="submit" class="primary">Create room and box</button></div>
  </form>
 </dialog>`);

 const section=$('#storage'), boxForm=$('#storage-box-form'), dialog=$('#storage-box-dialog');
 const filters=$$('#storage .storage-filters select, #storage .storage-browse input, #storage .storage-browse select');
 const rooms=()=>new Map(data.rooms.map(room=>[room.id,room.name]));
 const types=()=>new Map(data.types.map(type=>[type.id,type.name]));
 const norm=value=>String(value??'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
 const matchText=(text,query)=>{
  const tokens=norm(query).match(/-?"[^"]*"|\S+/g)||[];
  const groups=[[]];
  for(const token of tokens){
   if(token==='or')groups.push([]);
   else if(token!=='and')groups.at(-1).push(token);
  }
  const active=groups.filter(group=>group.length);
  return !active.length||active.some(group=>group.every(token=>{
   const phrase=token.replace(/^-/,'').replace(/"/g,'');
   return text.includes(phrase)!==token.startsWith('-');
  }));
 };
 function options(records,placeholder){
  return [new Option(placeholder,''),...records.map(record=>new Option(record.name,record.id))];
 }
 function selectOptions(select,records,placeholder){
  const previous=select.value;
  select.replaceChildren(...options(records,placeholder));
  if(records.some(record=>record.id===previous))select.value=previous;
 }
 function listRows(){
  const roomNames=rooms(), typeNames=types(), query=$('#storage-search').value;
  const room=$('#storage-room-filter').value,type=$('#storage-type-filter').value,handling=$('#storage-handling').value;
  const view=$('#storage-view').value,sort=$('#storage-sort').value;
  const rows=data.boxes.flatMap(box=>{
   if(room&&box.room_id!==room)return [];
   const common={room:roomNames.get(box.room_id)||'',box,source:'Storage'};
   return (box.items.length?box.items:[null]).map((item,i)=>({...common,item,index:i+1,name:item?.name||box.name,category:typeNames.get(item?.type_id)||'',
    quantity:item?.quantity??null,fragile:box.fragile||item?.fragile,heat:box.heat||item?.heat,notes:item?.notes||''}));
  });
  if(view==='all'&&!handling)for(const item of inventory){
   if(room&&norm(item.location)!==norm(roomNames.get(room))||type&&norm(item.category)!==norm(typeNames.get(type)))continue;
   rows.push({name:item.name,room:item.location||'',category:item.category||'',
   quantity:item.qty,notes:item.notes||'',source:'Household inventory',unit:item.unit,updated:item.updated});
  }
  return rows.filter(row=>(!type||!row.box||row.item?.type_id===type)&&(!handling||row[handling])&&
   matchText(norm([row.name,row.room,row.category,row.notes,row.box?.name,row.box?.code,row.box?.notes,row.fragile?'fragile':'',row.heat?'keep out of heat':''].join(' ')),query))
   .sort((a,b)=>{
    if(sort==='quantity')return (b.quantity??-1)-(a.quantity??-1)||a.name.localeCompare(b.name);
    if(sort==='weight'){
     const kg=row=>(row.box?.weight??0)*(row.box?.weight_unit==='lb'?0.45359237:1);
     return kg(b)-kg(a)||a.name.localeCompare(b.name);
    }
    if(sort==='updated')return (b.box?.updated||b.updated||0)-(a.box?.updated||a.updated||0);
    if(sort==='name')return a.name.localeCompare(b.name);
    return a.room.localeCompare(b.room)||(a.box?.name||'').localeCompare(b.box?.name||'')||a.index-b.index||a.name.localeCompare(b.name);
   });
 }
 const handlingText=row=>[row.fragile?'Fragile':'',row.heat?'Keep out of heat':''].filter(Boolean).join(' · ');
 const weightText=box=>box?.weight==null?'':box.weight+' '+box.weight_unit;
 const headers=['Source','Room or location','Box','Label code','Item #','Item','Type','Quantity','Unit','Handling','Estimated box weight','Item notes','Box notes'];
 const cells=row=>[row.source,row.room,row.box?.name,row.box?.code,row.item?row.index:'',row.item||!row.box?row.name:'',row.category,row.quantity,row.unit,
  handlingText(row),weightText(row.box),row.notes,row.box?.notes];
 function draw(){
  const rows=listRows(),view=$('#storage-view').value,output=$('#storage-results');
  $('#storage-export').disabled=!rows.length;
  if(view!=='boxes'){
   $('#storage-count').textContent=`${rows.length} matching rows`;
   output.innerHTML=rows.length?`<div class="ops-table-wrap" tabindex="0" aria-label="Storage spreadsheet"><table><thead><tr>${headers.map(title=>`<th scope="col">${esc(title)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${cells(row).map(cell=>`<td>${esc(cell??'')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<p>No records match your filters.</p>';
   return;
  }
  const grouped=new Map();
  for(const row of rows){
   if(!grouped.has(row.box.id))grouped.set(row.box.id,[]);
   grouped.get(row.box.id).push(row);
  }
  $('#storage-count').textContent=`${grouped.size} matching boxes`;
  let previousRoom;
  output.innerHTML=[...grouped.values()].map(group=>{
   const {box,room}=group[0];
   const heading=$('#storage-sort').value==='room'&&room!==previousRoom?`<h4 class="storage-room-heading">${esc(room)}</h4>`:'';
   previousRoom=room;
   return `${heading}<article class="storage-card"><div class="panel-head"><div><h4>${esc(box.name)}</h4><p>${esc([room,box.code,weightText(box),handlingText(box)].filter(Boolean).join(' · '))}</p></div>
    <div class="kitchen-toolbar"><button type="button" class="primary" data-storage-add-item="${box.id}">Add item</button><button type="button" class="secondary" data-storage-edit="${box.id}">Edit box</button>${data.can_manage?`<button type="button" class="secondary" data-storage-delete="${box.id}">Delete box</button>`:''}</div></div>
    ${box.notes?`<p>${esc(box.notes)}</p>`:''}${box.image?`<a href="${esc(box.image)}" target="_blank" rel="noopener"><img class="storage-label" src="${esc(box.image)}" alt="Label for ${esc(box.name)}"></a>`:''}
    <p>${box.items.length} item rows · ${box.items.reduce((sum,item)=>sum+item.quantity,0).toLocaleString()} items${group.length<box.items.length?` · ${group.length} matching rows shown`:''}</p>
    ${box.items.length?'':'<p>This box is empty. Use Add item to put something in it.</p>'}<ol class="storage-contents">${group.filter(row=>row.item).map(row=>`<li value="${row.index}"><strong>${esc(row.name)}</strong> · ${esc(row.quantity)}${row.category?' · '+esc(row.category):''}${handlingText(row)?' · '+esc(handlingText(row)):''}${row.notes?`<p>${esc(row.notes)}</p>`:''}</li>`).join('')}</ol></article>`;
  }).join('')||'<p>No boxes match your filters.</p>';
 }
 function drawAdmin(){
  $('#storage-organize').hidden=!data.can_manage;
  $('#storage-admin-content').innerHTML=data.can_manage?['rooms','types'].map(kind=>`<div><h4>${kind==='rooms'?'Rooms':'Item types'}</h4>
   <form data-storage-taxonomy="${kind}"><label>Name<input name="name" maxlength="80" required></label><label>Description<input name="detail" maxlength="500"></label><button type="submit" class="primary">Add ${kind==='rooms'?'room':'item type'}</button></form>
   ${data[kind].map(record=>`<form data-storage-taxonomy="${kind}" data-id="${record.id}"><label>Name<input name="name" maxlength="80" required value="${esc(record.name)}"></label><label>Description<input name="detail" maxlength="500" value="${esc(record.detail)}"></label><div class="kitchen-toolbar"><button type="submit" class="secondary">Save</button><button type="button" class="secondary" data-storage-remove-taxonomy>Remove</button></div></form>`).join('')}</div>`).join(''):'';
 }
 async function load(){
  if(!bridge.current()){bridge.openAccount();return}
  const token=++generation;
  $('#storage-status').textContent='Loading storage…';
  try{
   const [result,items]=await Promise.all([bridge.api('storage'),bridge.api('items')]);
   if(token!==generation)return;
   data=result;inventory=items.items;
   selectOptions($('#storage-room-filter'),data.rooms,'All rooms');
   selectOptions($('#storage-type-filter'),data.types,'All types');
   $('#storage-add').disabled=!data.rooms.length&&!data.can_manage;
   $('#storage-quick-add').disabled=!data.boxes.length;
   $('#storage-new-room').hidden=!data.can_manage;
   $('#storage-status').textContent=data.rooms.length?'':data.can_manage?'Create your first room to start organizing boxes.':'Ask a household administrator to create a room.';
   if(!data.rooms.length&&data.can_manage)$('#storage-organize').open=true;
   drawAdmin();draw();
  }catch(error){if(token===generation)$('#storage-status').textContent=error.message}
 }
 function itemEditor(item={},target=$('#storage-item-editor')){
  const node=document.createElement('fieldset');node.className='storage-item-fields';
  node.innerHTML=`<legend>Item</legend><label>Item name<input maxlength="120" name="item_name" value="${esc(item.name||'')}" required></label>
   <label>Quantity<input name="quantity" type="number" min="0.001" max="100000" step="any" value="${item.quantity??1}" required></label>
   <label>Item type<select name="type_id"></select></label><label>Item notes<input name="item_notes" maxlength="500" value="${esc(item.notes||'')}"></label>
   <label class="checkbox-row"><input type="checkbox" name="item_fragile" ${item.fragile?'checked':''}> Fragile</label>
   <label class="checkbox-row"><input type="checkbox" name="item_heat" ${item.heat?'checked':''}> Keep out of heat</label>
   <button type="button" class="secondary" data-storage-remove-row>Remove item</button>`;
  const select=node.querySelector('select');
  select.replaceChildren(...options(data.types,'Uncategorized'));select.value=item.type_id||'';
  if(target.id==='storage-quick-fields')node.querySelector('[data-storage-remove-row]').remove();
  target.append(node);
 }
 function setImage(url){
  image=url;const preview=$('#storage-label-preview');preview.hidden=!image;
  if(image)preview.src=image;else preview.removeAttribute('src');
  $('#storage-remove-photo').disabled=!image;
 }
 function openBox(box=null){
  current=box;boxForm.reset();
  $('#storage-box-details').open=false;$('#storage-edit-contents').open=false;
  $('#storage-edit-contents').hidden=!box;
  $('#storage-save-box').className=box?'primary':'secondary';
  $('#storage-save-add').hidden=!!box;
  $('#storage-box-title').textContent=box?'Edit storage box':'New storage box';
  boxForm.elements.room_id.replaceChildren(...options(data.rooms,'Choose a room'));
  for(const key of ['name','room_id','code','weight','notes'])boxForm.elements[key].value=box?.[key]??'';
  if(!box&&data.rooms.length===1)boxForm.elements.room_id.value=data.rooms[0].id;
  boxForm.elements.weight_unit.value=box?.weight_unit||'lb';
  for(const key of ['fragile','heat'])boxForm.elements[key].checked=!!box?.[key];
  $('#storage-item-editor').replaceChildren();for(const item of box?.items||[])itemEditor(item);
  setImage(box?.image||'');$('#storage-box-error').textContent='';dialog.showModal();
 }
 $('[data-page=storage]').onclick=()=>{if(!bridge.current()){bridge.openAccount();return}goto('storage');$('#page-title').textContent='Storage';$('#page-sub').textContent='Find rooms, boxes, and household belongings.';load()};
 $('#storage-refresh').onclick=load;
 const roomDialog=$('#storage-room-dialog'),quickDialog=$('#storage-item-dialog'),quickForm=$('#storage-quick-form');
 function openRoom(){
  $('#storage-new-room-form').reset();$('#storage-room-error').textContent='';roomDialog.showModal();
 }
 $('#storage-add').onclick=()=>data.rooms.length?openBox():openRoom();
 $('#storage-new-room').onclick=openRoom;
 $('#storage-close-room').onclick=()=>roomDialog.close();
 $('#storage-new-room-form').onsubmit=async event=>{
  event.preventDefault();const button=event.submitter;button.disabled=true;
  try{
   const result=await bridge.api('storage/rooms','POST',{name:event.target.elements.name.value});
   roomDialog.close();await load();
   if(data.rooms.some(room=>room.id===result.id)){openBox();boxForm.elements.room_id.value=result.id}
  }catch(error){$('#storage-room-error').textContent=error.message}
  finally{button.disabled=false}
 };
 function openQuickItem(box=''){
  const names=rooms();
  quickForm.elements.box.replaceChildren(...options(data.boxes.map(b=>({...b,name:`${names.get(b.room_id)||''} · ${b.name}${b.code?' · '+b.code:''}`})),'Choose a box'));
  quickForm.elements.box.value=box||(data.boxes.length===1?data.boxes[0].id:'');
  const target=$('#storage-quick-fields');target.replaceChildren();itemEditor({},target);
  $('#storage-item-message').textContent='';quickDialog.showModal();
  if(quickForm.elements.box.value)quickForm.elements.item_name.focus();
 }
 $('#storage-quick-add').onclick=()=>openQuickItem();
 $('#storage-close-item').onclick=()=>quickDialog.close();
 quickForm.onsubmit=async event=>{
  event.preventDefault();const button=event.submitter;button.disabled=true;
  const f=quickForm.elements;
  try{
   await bridge.api('storage/boxes/'+f.box.value+'/items','POST',{name:f.item_name.value,quantity:f.quantity.valueAsNumber,type_id:f.type_id.value,notes:f.item_notes.value,fragile:f.item_fragile.checked,heat:f.item_heat.checked});
   $('#storage-item-message').textContent=f.item_name.value+' added. You can add another item or choose Done.';
   const target=$('#storage-quick-fields');target.replaceChildren();itemEditor({},target);
   f.item_name.focus();await load();
  }catch(error){$('#storage-item-message').textContent=error.message}
  finally{button.disabled=false}
 };

 $('#storage-close-box').onclick=()=>dialog.close();
 $('#storage-remove-photo').onclick=()=>setImage('');
 $('#storage-add-row').onclick=()=>{if($('#storage-item-editor').children.length<150)itemEditor()};
 for(const field of filters)field.addEventListener(field.type==='search'?'input':'change',draw);
 let photoPending=false;
 $('#storage-label-file').onchange=async event=>{
  const file=event.target.files[0];if(!file||photoPending)return;
  photoPending=true;$('#storage-save-box').disabled=true;$('#storage-save-add').disabled=true;const token=generation,editing=current;
  try{const result=await bridge.uploadImage(file);if(dialog.open&&token===generation&&current===editing)setImage(result.image)}
  catch(error){$('#storage-box-error').textContent=error.message}
  finally{photoPending=false;$('#storage-save-box').disabled=false;$('#storage-save-add').disabled=false;event.target.value=''}
 };
 boxForm.onsubmit=async event=>{
  event.preventDefault();if(photoPending)return;
  const button=event.submitter;$('#storage-save-box').disabled=true;$('#storage-save-add').disabled=true;
  const form=boxForm.elements;
  const body={revision:current?.revision,image,weight:form.weight.value?form.weight.valueAsNumber:null,
   fragile:form.fragile.checked,heat:form.heat.checked,items:[]};
  for(const key of ['name','room_id','code','weight_unit','notes'])body[key]=form[key].value;
  for(const row of $('#storage-item-editor').children){
   const field=name=>row.querySelector('[name="'+name+'"]');
   body.items.push({name:field('item_name').value,quantity:field('quantity').valueAsNumber,type_id:field('type_id').value,
    notes:field('item_notes').value,fragile:field('item_fragile').checked,heat:field('item_heat').checked});
  }
  try{const result=await bridge.api('storage/boxes'+(current?'/'+current.id:''),current?'PUT':'POST',body);dialog.close();await load();if(button.id==='storage-save-add')openQuickItem(result.id)}
  catch(error){$('#storage-box-error').textContent=error.message}
  finally{$('#storage-save-box').disabled=false;$('#storage-save-add').disabled=false}
 };
 section.addEventListener('submit',async event=>{
  const form=event.target;if(!form.dataset.storageTaxonomy)return;
  event.preventDefault();
  const button=event.submitter;button.disabled=true;
  try{await bridge.api('storage/'+form.dataset.storageTaxonomy+(form.dataset.id?'/'+form.dataset.id:''),form.dataset.id?'PUT':'POST',Object.fromEntries(new FormData(form)));await load()}
  catch(error){$('#storage-status').textContent=error.message}
  finally{button.disabled=false}
 });
 section.addEventListener('click',async event=>{
  const button=event.target.closest('button');if(!button)return;
  const {storageEdit,storageDelete}=button.dataset;
  if(button.dataset.storageAddItem){openQuickItem(button.dataset.storageAddItem);return}
  if(storageEdit){openBox(data.boxes.find(box=>box.id===storageEdit));return}
  try{
   if(storageDelete){
    const box=data.boxes.find(box=>box.id===storageDelete);
    if(confirm('Delete '+box.name+' and its item records?')){await bridge.api('storage/boxes/'+box.id,'DELETE',{revision:box.revision});await load()}
   }else if(button.hasAttribute('data-storage-remove-taxonomy')){
    const form=button.form;
    if(confirm('Remove '+form.elements.name.value+'?')){await bridge.api('storage/'+form.dataset.storageTaxonomy+'/'+form.dataset.id,'DELETE',{});await load()}
   }
  }catch(error){$('#storage-status').textContent=error.message}
 });
 dialog.addEventListener('click',event=>event.target.closest('[data-storage-remove-row]')?.closest('fieldset').remove());
 $('#storage-export').onclick=()=>{
  const csv=[headers,...listRows().map(cells)].map(row=>row.map(cell=>{
   const value=String(cell??'');
   return '"'+(/^[\s]*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value).replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='PantriPortal-storage.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 window.addEventListener('pantry-account-updated',()=>{
  const next=bridge.current()?.name||'';
  if(next===owner)return;owner=next;generation++;data=empty();inventory=[];current=null;
  dialog.close();roomDialog.close();quickDialog.close();$('#storage-results').replaceChildren();$('#storage-admin-content').replaceChildren();
  $('#storage-organize').hidden=true;
  for(const field of filters)if(field.type==='search')field.value='';
  if(section.classList.contains('active'))goto('dashboard');
 });
})();
