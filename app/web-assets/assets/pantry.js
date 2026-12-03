(function(){
 'use strict';
 const nav=document.querySelector('.nav'),main=document.querySelector('.main');
 nav.insertAdjacentHTML('beforeend','<button type="button" data-page="pantry">Pantry</button>');
 main.insertAdjacentHTML('beforeend',`<section class="section" id="pantry"><div class="panel">
 <div class="panel-head"><h3>Pantry inventory</h3><div class="kitchen-toolbar">
 <button type="button" class="primary" id="pantry-add">Add grocery item</button>
 <button type="button" class="secondary" id="pantry-scan">Scan barcode</button></div></div>
 <label class="form-field">Search groceries<input id="pantry-search" type="search" placeholder="Name, brand, barcode, or location"></label>
 <p id="pantry-count" role="status"></p><div id="pantry-grid" class="ops-table-wrap"></div>
 </div></section>`);
 const columns=[['Item','name'],['Brand','brand'],['Category','category'],['Food type','food_type'],
  ['Quantity','qty'],['Unit','unit'],['Package size','weight'],['Storage','storage'],['Location','location'],
  ['Calories per serving','calories_per_serving'],['Serving size','serving_size'],['Best by','bestBy'],['Barcode','barcode']];
 function pantryRender(){
  const query=$('#pantry-search').value.trim().toLowerCase().split(/\s+/);
  const groceries=items.filter(i=>PantryModes.isFood(i)&&query.every(word=>columns.some(([,key])=>String(i[key]??'').toLowerCase().includes(word))));
  $('#pantry-count').textContent=groceries.length+' grocery items';
  $('#pantry-grid').innerHTML=groceries.length?`<table><thead><tr>${columns.map(([label])=>`<th scope="col">${esc(label)}</th>`).join('')}<th scope="col">Edit</th></tr></thead><tbody>${groceries.map(item=>`<tr>${columns.map(([,key])=>`<td>${esc(item[key]??'')}</td>`).join('')}<td><button type="button" class="secondary" data-edit-item="${esc(item.id)}" aria-label="Edit ${esc(item.name)}">Edit</button></td></tr>`).join('')}</tbody></table>`:'<p>No groceries match.</p>';
 }
 function openPantry(){
  if(activeMode!=='kitchen')$('.mode-switch [data-mode=kitchen]').click();
  goto('pantry');$('#page-title').textContent='Pantry';$('#page-sub').textContent='Browse and update the groceries used by recipes and meal plans.';pantryRender();
 }
 $('[data-page=pantry]').onclick=openPantry;
 $('#pantry-search').oninput=pantryRender;
 $('#pantry-add').onclick=()=>$('#inventory-add').click();
 $('#pantry-scan').onclick=()=>$('#scan-open').click();
 const prior=render;
 render=function(){prior();if($('#pantry').classList.contains('active'))pantryRender()};
 window.addEventListener('pantry-account-updated',()=>{$('#pantry-search').value='';if($('#pantry').classList.contains('active'))pantryRender()});
})();
