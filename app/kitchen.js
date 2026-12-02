(function(){
'use strict';
const bridge=window.PantryAdminBridge;
const units=['each','g','kg','oz','lb','ml','l','tsp','tbsp','cup','can','box','bag','bottle','package','clove','slice'];
let owner=null,epoch=0,draft=null,stage=0,plans=[],lists=[],activeList='',lines=[],pickHandler=null,pickSequence=0,scanControls=null,preview=null,uploading=0;
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const options=(value='each')=>units.map(u=>`<option ${u===value?'selected':''}>${u}</option>`).join('');
const photo=p=>p?.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer">`:'';
const moneylessAmount=n=>n===null||n===undefined?'Check amount':Number(n).toLocaleString(undefined,{maximumFractionDigits:3});
const status=(message)=>{$('#kitchen-status').textContent=message};
async function api(path,method='GET',data){const e=epoch;const r=await bridge.api('kitchen/'+path,method,data);if(e!==epoch)throw new Error('The signed-in account changed. Reopen this page.');return r}
function signed(){if(bridge.current())return true;bridge.openAccount();return false}
function show(page){goto(page);$('#page-title').textContent=page==='recipe-builder'?'Create your recipe':'Meal plans and shopping';$('#page-sub').textContent=page==='recipe-builder'?'Ingredients, clear steps, and your own photos.':'Plan meals, shop with your phone, then confirm purchases.'}
const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='/kitchen.css';document.head.append(stylesheet);
$('.nav').insertAdjacentHTML('beforeend','<button id="kitchen-nav" data-page="kitchen-planner" hidden>▦ Plan & shop</button>');
$('.main').insertAdjacentHTML('beforeend',`<section class="section" id="recipe-builder"><div class="panel"><div class="kitchen-toolbar"><h2 id="builder-title">Create a recipe</h2><button class="secondary" id="builder-cancel">Leave editor</button></div><p id="builder-progress"></p><div id="builder-body"></div><p id="builder-error" role="alert"></p><div class="kitchen-toolbar"><button class="secondary" id="builder-back">Back</button><button class="primary" id="builder-next">Next</button></div><p class="fine-print">Recipe drafts stay in this page until saved. Ingredient data: TheMealDB and Open Food Facts (ODbL data, CC BY-SA product photos). Check ingredient choices, allergens and package labels.</p></div></section>
<section class="section" id="kitchen-planner"><div class="panel"><div class="kitchen-toolbar"><h2>Your kitchen companion</h2><button class="primary" id="new-guided-recipe">Create a recipe</button></div><p>Saved to your account for use on your phone and other devices. Plans and lists are private to you.</p><nav class="kitchen-toolbar" aria-label="Kitchen companion"><button class="secondary" id="show-meal-plans">Meal plans</button><button class="secondary" id="show-shopping">Shopping lists</button></nav><p id="kitchen-status" role="status"></p><div id="kitchen-content"></div></div></section>
<dialog id="ingredient-picker" class="kitchen-dialog"><div class="modal-head"><h2 id="ingredient-picker-title">Find an ingredient</h2><button class="close" id="ingredient-picker-close" aria-label="Close ingredient finder">×</button></div><p>Choose an item from your household pantry or a public food database. A generic ingredient may have no barcode; you can choose its exact packaged product while shopping.</p><form id="ingredient-search"><label>Ingredient or product name<input id="ingredient-query" maxlength="100" required></label><div class="kitchen-toolbar"><button class="secondary" value="pantry">Search pantry</button><button class="primary" value="public">Search public food databases</button></div></form><form id="ingredient-barcode"><label>Barcode digits<input id="ingredient-code" inputmode="numeric" pattern="[0-9]{8,14}" aria-label="Shopping barcode"></label><div class="kitchen-toolbar"><button class="secondary">Find barcode</button><button class="secondary" type="button" id="shopping-camera-start">Scan with camera</button><label class="file-button secondary">Scan barcode photo<input type="file" id="shopping-barcode-photo" accept="image/*" capture="environment"></label></div></form><video id="shopping-video" playsinline muted hidden></video><p id="ingredient-search-status" role="status"></p><div id="ingredient-results"></div><p class="fine-print">Public matches are suggestions. Confirm the exact food and package; product databases do not guarantee store availability. If nothing matches, try a simpler ingredient name. Saving an ingredient does not add it to inventory.</p></dialog>
<dialog id="purchase-review" class="kitchen-dialog"><div class="modal-head"><h2>Review the item in your basket</h2><button class="close" id="purchase-review-close" aria-label="Close basket review">×</button></div><form id="purchase-review-form"><div id="purchase-product"></div><p>Enter what you are actually buying. For a 500 g bag, use 1 bag and package size 500 g, or use 500 g as the inventory amount. Inventory changes only after checkout confirmation.</p><div class="kitchen-fields"><label>Actual amount<input name="purchase_qty" inputmode="decimal" required value="1"></label><label>Inventory unit<select name="purchase_unit">${options()}</select></label><label>Package size (optional)<input name="purchase_weight" maxlength="80" placeholder="e.g. 500 g per bag"></label><label>Storage location<input name="location" required maxlength="80" value="Pantry" list="purchase-locations"></label></div><datalist id="purchase-locations"><option>Pantry</option><option>Fridge</option><option>Freezer</option><option>Counter</option></datalist><label>Shopping notes<textarea name="notes" maxlength="500"></textarea></label><p id="purchase-error" role="alert"></p><button class="primary">Keep in shopping basket</button></form></dialog>
<dialog id="checkout-confirm" class="kitchen-dialog"><h2>Confirm your purchase</h2><p id="checkout-summary"></p><label class="checkbox-row"><input type="checkbox" id="checkout-affirm"> I have paid for these items and want to add them to my home inventory.</label><p id="checkout-error" role="alert"></p><div class="kitchen-toolbar"><button class="secondary" id="checkout-cancel">Not yet</button><button class="primary" id="checkout-submit">Confirm purchased and add to inventory</button></div></dialog>
<dialog id="grocery-edit-dialog" class="kitchen-dialog"><h2>Edit grocery needs</h2><form id="grocery-edit-form"><p id="grocery-edit-name"></p><label>Needed amount<input name="quantity" required inputmode="decimal"></label><label>Shopping unit<select name="unit">${options()}</select></label><label>Notes<textarea name="notes" maxlength="500"></textarea></label><p id="grocery-edit-error" role="alert"></p><div class="kitchen-toolbar"><button type="button" class="secondary" id="grocery-edit-close">Cancel</button><button class="primary">Save grocery needs</button></div></form></dialog>
<dialog id="plan-recipe-dialog" class="kitchen-dialog"><div class="modal-head"><h2>Plan this meal</h2><button class="close" id="plan-dialog-close" aria-label="Close meal planning">×</button></div><form id="plan-recipe-form"><p id="plan-recipe-name"></p><label>Day<input type="date" name="date" required></label><label>Meal<select name="slot"><option>Breakfast</option><option>Lunch</option><option selected>Dinner</option><option>Snack</option></select></label><label>Servings to make<input name="servings" type="number" min="0.1" max="1000" step="any" value="2" required></label><label id="plan-base-label">Original recipe servings<input name="base_servings" type="number" min="0.1" max="1000" step="any" value="2"></label><p class="fine-print">This saves a copy of the recipe for this meal. Later recipe edits do not silently change an existing plan. Older recipes without quantities are flagged for review on the shopping list.</p><p id="plan-error" role="alert"></p><button class="primary">Save planned meal</button></form></dialog>`);
$('.main').insertAdjacentHTML('beforeend',`
<dialog id="recipe-list-dialog" class="kitchen-dialog"><h2>Add recipe to shopping list</h2><form id="recipe-list-form">
 <p id="recipe-list-name"></p><label>Shopping list<select name="list_id"></select></label>
 <label id="recipe-new-list-label">New list name<input name="list_name" maxlength="100" value="Recipe groceries"></label>
 <label>Servings to make<input name="servings" type="number" min="0.1" max="1000" step="any" required></label>
 <label id="recipe-list-base-label">Original recipe servings<input name="base_servings" type="number" min="0.1" max="1000" step="any"></label>
 <p>Ingredients are combined with other recipes on this list. Pantry stock is deducted where amounts match.</p>
 <p id="recipe-list-error" role="alert"></p><div class="kitchen-toolbar"><button type="button" class="secondary" data-kitchen-close>Cancel</button><button class="primary">Add ingredients</button></div>
</form></dialog>
<dialog id="quick-recipe-editor" class="kitchen-dialog"><h2>Edit recipe</h2><form id="quick-recipe-form">
 <label>Recipe name<input name="name" maxlength="200" required></label>
 <label>Description<textarea name="description" maxlength="1500"></textarea></label>
 <label>Ingredients, one per line<textarea name="ingredients" rows="6" required></textarea></label>
 <label>Directions, one step per line<textarea name="instructions" rows="6" required></textarea></label>
 <p id="quick-recipe-error" role="alert"></p><div class="kitchen-toolbar"><button type="button" class="secondary" data-kitchen-close>Cancel</button><button class="primary">Save recipe</button></div>
</form></dialog>
<dialog id="grocery-item-offers" class="kitchen-dialog"><h2 id="grocery-offer-title">Compare prices</h2>
 <form id="grocery-offer-form"><label>US ZIP code<input name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required></label><label>Search radius (miles)<input name="radius" type="number" min="1" max="50" step="1" value="15" required></label><button class="primary">Find prices</button></form>
 <p id="grocery-offer-status" role="status"></p><div id="grocery-offer-results"></div>
 <button type="button" class="secondary" data-kitchen-close>Close comparison</button>
</dialog>
<dialog id="grocery-price-plan" class="kitchen-dialog"><h2>Shopping price sheet</h2><div id="grocery-sheet-table"></div>
 <div class="kitchen-toolbar"><button type="button" class="primary" id="download-grocery-prices">Download CSV</button><button type="button" class="secondary" data-kitchen-close>Close price sheet</button></div>
</dialog>
<dialog id="grocery-store-dialog" class="kitchen-dialog"><h2>Compare grocery stores</h2>
 <form id="grocery-store-lookup"><label>US ZIP code<input name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required></label><label>Search radius (miles)<input name="radius" type="number" min="1" max="50" step="1" value="15" required></label>
 <div class="kitchen-toolbar"><button class="primary">Find nearby stores</button><a id="grocery-map-search" href="https://www.google.com/maps/search/grocery+stores" target="_blank" rel="noopener">Search on map</a></div></form>
 <p id="grocery-store-status" role="status"></p><div id="grocery-store-results"></div>
 <form id="grocery-store-manual"><div class="kitchen-fields"><label>Store name<input name="name" maxlength="120" required></label><label>Store address<input name="address" maxlength="200"></label></div><button class="secondary">Add a store</button></form>
 <div id="grocery-store-comparison"></div><button type="button" class="secondary" data-kitchen-close>Close comparison</button>
</dialog>`);
const recipeTools=document.createElement('div');recipeTools.className='kitchen-toolbar';recipeTools.innerHTML='<button class="primary" data-create-guided>Create a recipe</button><button class="secondary" data-open-planner>Plan meals & shop</button>';$('#recipe-list')?.before(recipeTools);
if(!recipeTools.isConnected)$('#recipes').prepend(recipeTools);
function allRecipes(){return [...recipes,...(window.PantryImportedRecipes||[])]}
window.PantryKitchenActions=r=>`<div class="kitchen-recipe-actions"><button class="secondary" data-plan-recipe="${esc(recipeKey(r))}">Plan this meal</button><button class="secondary" data-recipe-to-list="${esc(recipeKey(r))}">Add to shopping list</button>${r.can_edit?`<button class="secondary" ${r.guided?'data-edit-guided':'data-edit-quick'}="${esc(r.id)}">Edit recipe</button>`:''}</div>`;
window.PantryKitchenDetail=(r,host)=>{
 host.insertAdjacentHTML('afterbegin',window.PantryKitchenActions(r));
 if(r.steps){const list=host.querySelector('.recipe-instructions');list.innerHTML=r.steps.map((s,i)=>`<li>${esc(s.text)}${s.image?`<img class="recipe-step-photo" src="${esc(s.image)}" alt="Photo for step ${i+1}" loading="lazy">`:''}</li>`).join('')}
 if(r.ingredient_lines){const list=host.querySelector('.recipe-ingredients');list.innerHTML=r.ingredient_lines.map((i,n)=>`<li><div>${recipeIngredientInStock(r,'',n)?'✓':'○'} ${esc(i.amount)} ${esc(i.unit)} ${esc(i.product.name)}${i.preparation?', '+esc(i.preparation):''}<small>${esc(i.product.source)}${i.product.barcode?' · Barcode '+esc(i.product.barcode):''}</small></div></li>`).join('')}
};

function emptyDraft(){return {name:'',servings:2,description:'',prep_minutes:10,cook_minutes:20,visibility:'personal',image:'',ingredient_lines:[],steps:[{text:'',image:''}]}}
async function startRecipe(id){if(!signed())return;if(draft&&!confirm('Discard the unsaved recipe draft and open another recipe?'))return;draft=emptyDraft();stage=0;if(id){const d=await api('recipes/'+id),r=d.recipe;draft={...r,revision:d.revision,prep_minutes:Number(String(r.prepTime||'').match(/(\d+)M/)?.[1]||10),cook_minutes:Number(String(r.cookTime||'').match(/(\d+)M/)?.[1]||20),ingredient_lines:r.ingredient_lines.map(i=>({...i,ref:i.product.ref})),steps:r.steps.map(s=>({...s}))}}show('recipe-builder');drawBuilder()}
function collect(){if(!draft)return;if(stage===0){for(const k of ['name','servings','description','prep_minutes','cook_minutes','visibility'])draft[k]=$('#recipe-basics').elements[k].value}else if(stage===1){document.querySelectorAll('[data-ingredient-row]').forEach(el=>{const i=draft.ingredient_lines[Number(el.dataset.ingredientRow)];for(const k of ['amount','unit','preparation'])i[k]=el.querySelector('[name="'+k+'"]').value})}else if(stage===2){document.querySelectorAll('[data-step-row]').forEach(el=>{draft.steps[Number(el.dataset.stepRow)].text=el.querySelector('textarea').value})}}
function validateStage(){if(uploading)throw new Error('Wait for the photo upload to finish.');if(stage===0&&!$('#recipe-basics').reportValidity())throw new Error('Complete the recipe details.');if(stage===1&&(!draft.ingredient_lines.length||draft.ingredient_lines.some(i=>!i.ref||!i.amount||!/^\d+(?:\.\d+)?(?:\s+\d+\/\d+)?$|^\d+\/\d+$/.test(String(i.amount).trim()))))throw new Error('Choose a pantry or public database match and enter an amount for every ingredient.');if(stage===2&&draft.steps.some(s=>!s.text.trim()))throw new Error('Write an instruction for every step, or remove unused steps.')}
function drawBuilder(){
 $('#builder-title').textContent=draft.id?'Edit your recipe':'Create a recipe';$('#builder-progress').textContent=`Step ${stage+1} of 4 · ${['Recipe details','Full ingredient list','Step-by-step instructions','Review and save'][stage]}`;$('#builder-back').disabled=stage===0;$('#builder-next').textContent=stage===3?'Save recipe':'Next';$('#builder-error').textContent='';
 const body=$('#builder-body');
 if(stage===0)body.innerHTML=`<form id="recipe-basics" class="kitchen-fields"><label>Recipe name<input name="name" required maxlength="200" value="${esc(draft.name)}"></label><label>Servings<input name="servings" required type="number" min="0.1" max="1000" step="any" value="${esc(draft.servings)}"></label><label>Preparation minutes<input name="prep_minutes" type="number" min="0" max="10000" required value="${esc(draft.prep_minutes)}"></label><label>Cooking minutes<input name="cook_minutes" type="number" min="0" max="10000" required value="${esc(draft.cook_minutes)}"></label><label>Visibility<select name="visibility"><option value="personal" ${draft.visibility==='personal'?'selected':''}>Private to me</option><option value="household" ${draft.visibility==='household'?'selected':''}>Share with my household</option></select></label><label class="kitchen-wide">Description<textarea name="description" maxlength="1500">${esc(draft.description)}</textarea></label></form><label>Finished dish photo (optional)<input type="file" id="recipe-cover-upload" accept="image/*"></label>${draft.image?`<img class="kitchen-cover" src="${esc(draft.image)}" alt="Your finished dish"> <button class="secondary" data-clear-cover>Remove photo</button>`:''}`;
 if(stage===1)body.innerHTML=`<p>Include every ingredient, including oils, seasonings, garnishes and water. Choose a real pantry or public database record for each one. Amounts accept decimals or fractions such as 1/2 and 1 1/2. Cup and spoon measures use US volumes.</p><div>${draft.ingredient_lines.map((i,n)=>`<div class="ingredient-row" data-ingredient-row="${n}"><div class="ingredient-reference">${photo(i.product)}<div><strong>${esc(i.product.name)}</strong><small>${esc(i.product.source)}${i.product.barcode?' · '+esc(i.product.barcode):''}</small></div></div><div class="kitchen-fields"><label>Amount<input name="amount" required inputmode="decimal" value="${esc(i.amount)}"></label><label>Unit<select name="unit">${options(i.unit)}</select></label><label>Preparation (optional)<input name="preparation" maxlength="200" value="${esc(i.preparation||'')}" placeholder="e.g. finely chopped"></label></div><button class="secondary" data-replace-ingredient="${n}">Change match</button> <button class="secondary" data-remove-ingredient="${n}">Remove ingredient</button></div>`).join('')}</div><button class="primary" id="add-recipe-ingredient">Find and add ingredient</button>`;
 if(stage===2)body.innerHTML=`<p>Write the complete method in order. Add an optional photo to any step.</p>${draft.steps.map((s,n)=>`<div class="ingredient-row" data-step-row="${n}"><label>Step ${n+1}<textarea maxlength="2500" required rows="4">${esc(s.text)}</textarea></label><label>Photo for step ${n+1} (optional)<input type="file" data-step-upload="${n}" accept="image/*"></label>${s.image?`<img class="recipe-step-photo" src="${esc(s.image)}" alt="Your photo for step ${n+1}"> <button class="secondary" data-clear-step-photo="${n}">Remove photo</button>`:''}<div class="kitchen-toolbar"><button class="secondary" data-step-up="${n}" ${n===0?'disabled':''}>Move up</button><button class="secondary" data-remove-step="${n}" ${draft.steps.length===1?'disabled':''}>Remove step</button></div></div>`).join('')}<button class="primary" id="add-recipe-step">Add another step</button>`;
 if(stage===3)body.innerHTML=`<h3>${esc(draft.name)}</h3><p>${esc(draft.servings)} servings · ${draft.visibility==='personal'?'Private to you':'Shared with household'}</p><p>${esc(draft.description)}</p><h4>Ingredients</h4><ul>${draft.ingredient_lines.map(i=>`<li>${esc(i.amount)} ${esc(i.unit)} ${esc(i.product.name)}${i.preparation?', '+esc(i.preparation):''}<small>${esc(i.product.source)}</small></li>`).join('')}</ul><h4>Instructions</h4><ol>${draft.steps.map(s=>`<li>${esc(s.text)}${s.image?`<img class="recipe-step-photo" src="${esc(s.image)}" alt="Your cooking step">`:''}</li>`).join('')}</ol><p>Check that the ingredient list and all amounts are complete before saving. This recipe will appear with your other recipes and can be added to meal plans.</p>`;
}
$('#builder-next').onclick=async()=>{try{collect();validateStage();if(stage<3){stage++;drawBuilder();return}$('#builder-next').disabled=true;const payload={...draft,ingredient_lines:draft.ingredient_lines.map(i=>({ref:i.ref,amount:i.amount,unit:i.unit,preparation:i.preparation||''}))};const saved=await api('recipes'+(draft.id?'/'+draft.id:''),draft.id?'PUT':'POST',payload);draft=null;await bridge.refreshRecipes();toast('Recipe saved.');window.PantryOpenRecipe(saved.recipe.id)}catch(e){$('#builder-error').textContent=e.message}finally{$('#builder-next').disabled=false}};
$('#builder-back').onclick=()=>{collect();if(stage>0){stage--;drawBuilder()}};
$('#builder-cancel').onclick=()=>{if(uploading){$('#builder-error').textContent='Wait for the photo upload to finish.';return}if(draft&&!confirm('Discard this unsaved recipe draft?'))return;draft=null;goto('recipes')};
window.addEventListener('beforeunload',e=>{if(draft){e.preventDefault();e.returnValue=''}});
async function upload(file,step){if(!file)return;const current=draft;collect();uploading++;$('#builder-error').textContent='Uploading photo…';try{const result=await bridge.uploadImage(file);if(draft!==current)return;if(step)step.image=result.image;else draft.image=result.image;drawBuilder()}catch(e){$('#builder-error').textContent=e.message}finally{uploading--}}
document.addEventListener('change',e=>{if(e.target.id==='recipe-cover-upload')upload(e.target.files[0],null);if(e.target.matches('[data-step-upload]'))upload(e.target.files[0],draft.steps[Number(e.target.dataset.stepUpload)])});
function picker(callback,title='Find an ingredient',query='') {if(!signed())return;pickHandler=callback;$('#ingredient-picker-title').textContent=title;$('#ingredient-query').value=query;$('#ingredient-code').value='';$('#ingredient-results').innerHTML='';$('#ingredient-search-status').textContent='Search your pantry first, or choose public food databases.';$('#ingredient-picker').showModal();if(query)findIngredient(false)}
async function findIngredient(publicSearch,code=''){const n=++pickSequence;$('#ingredient-search-status').textContent='Searching…';try{const d=await api('ingredients?'+new URLSearchParams({q:$('#ingredient-query').value.trim(),barcode:code,public:publicSearch?'1':'0'}));if(n!==pickSequence)return;$('#ingredient-search-status').textContent=(d.ingredients.length?d.ingredients.length+' matches. Confirm the correct ingredient.':'No matches. Try a simpler ingredient name or public search.')+' '+d.warnings.join(' ');$('#ingredient-results').innerHTML=d.ingredients.map((p,i)=>`<button class="ingredient-result" data-pick-result="${i}">${photo(p)}<span><strong>${esc(p.name)}</strong><small>${esc(p.brand)} ${esc(p.weight)}</small><small>${esc(p.source)}${p.barcode?' · '+esc(p.barcode):''}</small><small>${esc(p.description.slice(0,180))}</small></span></button>`).join('');$('#ingredient-results')._matches=d.ingredients}catch(e){$('#ingredient-search-status').textContent=e.message}}
$('#ingredient-search').onsubmit=e=>{e.preventDefault();findIngredient(e.submitter?.value==='public')};
$('#ingredient-barcode').onsubmit=e=>{e.preventDefault();findIngredient(true,$('#ingredient-code').value.trim())};
function stopScan(){scanControls?.stop();scanControls=null;const video=$('#shopping-video');if(video.srcObject)video.srcObject.getTracks().forEach(t=>t.stop());video.srcObject=null;video.hidden=true}
$('#ingredient-picker-close').onclick=()=>$('#ingredient-picker').close();$('#ingredient-picker').addEventListener('close',()=>{stopScan();pickSequence++;pickHandler=null});
async function scanner(){if(!window.ZXingBrowser)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/vendor/zxing-browser.min.js';script.onload=resolve;script.onerror=()=>reject(new Error('Barcode reader could not load. Type the digits instead.'));document.head.append(script)});return new ZXingBrowser.BrowserMultiFormatReader()}
$('#shopping-camera-start').onclick=async()=>{try{stopScan();if(!isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('Camera scanning needs HTTPS. Type the barcode digits or choose a photo instead.');const reader=await scanner();$('#shopping-video').hidden=false;scanControls=await reader.decodeFromConstraints({video:{facingMode:{ideal:'environment'}},audio:false},$('#shopping-video'),(result,error,controls)=>{if(result){controls.stop();stopScan();$('#ingredient-code').value=result.getText();findIngredient(true,result.getText())}})}catch(e){stopScan();$('#ingredient-search-status').textContent=e.name==='NotAllowedError'?'Camera access was declined. Use a barcode photo or type the digits.':e.message}};
$('#shopping-barcode-photo').onchange=async e=>{const file=e.target.files[0];if(!file)return;let url;try{const reader=await scanner();url=URL.createObjectURL(file);const result=await reader.decodeFromImageUrl(url);$('#ingredient-code').value=result.getText();await findIngredient(true,result.getText())}catch(e){$('#ingredient-search-status').textContent='No readable barcode. Try a clearer photo or type the digits.'}finally{if(url)URL.revokeObjectURL(url);e.target.value=''}};

let planningRecipe=null;
function planRecipe(id){if(!signed())return;const r=allRecipes().find(r=>recipeKey(r)===id);if(!r)return;planningRecipe=r;const form=$('#plan-recipe-form');form.elements.date.value=today();form.elements.servings.value=r.servings||String(r.yield||'').match(/\d+(?:\.\d+)?/)?.[0]||2;$('#plan-base-label').hidden=!!(r.servings||String(r.yield||'').match(/\d/));$('#plan-recipe-name').textContent=r.name;$('#plan-error').textContent='';$('#plan-recipe-dialog').showModal()}
$('#plan-dialog-close').onclick=()=>$('#plan-recipe-dialog').close();
$('#plan-recipe-form').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const form=e.target;await api('plans','POST',{recipe_id:recipeKey(planningRecipe),date:form.elements.date.value,slot:form.elements.slot.value,servings:form.elements.servings.value,base_servings:form.elements.base_servings.value});$('#plan-recipe-dialog').close();await openPlans();toast('Meal planned.')}catch(e){$('#plan-error').textContent=e.message}finally{button.disabled=false}};
async function openPlans(){if(!signed())return;show('kitchen-planner');status('Loading planned meals…');try{const d=await api('plans');plans=d.plans;lists=(await api('lists')).lists;const end=new Date(today()+'T12:00:00');end.setDate(end.getDate()+6);$('#kitchen-content').innerHTML=`<h3>Plan your meals</h3><p>Find a recipe to add to your meal plan.</p>${recipeFilterControls('plan-recipe-filter')}<div class="kitchen-fields"><label>Recipe<select id="plan-recipe-choice"></select></label><button class="primary" id="plan-chosen-recipe">Plan selected recipe</button></div><div class="kitchen-fields"><label>From<input type="date" id="plan-from" value="${today()}"></label><label>Through<input type="date" id="plan-through" value="${end.toISOString().slice(0,10)}"></label></div><div id="planned-meal-list"></div><div class="kitchen-toolbar"><button class="primary" id="review-shopping-needs">Review grocery needs for selected meals</button></div><div id="shopping-needs-preview"></div>`;mountRecipeFilters('plan-recipe-filter',drawRecipeChoices);drawRecipeChoices();drawPlans();status('')}catch(e){status(e.message)}}
function drawRecipeChoices(){
 const select=$('#plan-recipe-choice'), selected=select.value, rows=filterRecipes('plan-recipe-filter',allRecipes());
 select.replaceChildren(...rows.map(recipe=>new Option(recipe.name,recipeKey(recipe))));
 if(rows.some(recipe=>recipeKey(recipe)===selected))select.value=selected;
 if(!rows.length)select.add(new Option('No matching recipes',''));
 $('#plan-chosen-recipe').disabled=!rows.length;
}
function drawPlans(){const from=$('#plan-from').value,through=$('#plan-through').value;$('#planned-meal-list').innerHTML=plans.filter(p=>(!from||p.date>=from)&&(!through||p.date<=through)).map(p=>`<article class="planned-meal"><label class="checkbox-row"><input type="checkbox" name="selected-plan" value="${esc(p.id)}" checked><strong>${esc(p.date)} · ${esc(p.slot)}</strong></label><p>${esc(p.recipe.name)} · ${esc(p.servings)} servings</p><button class="secondary" data-remove-plan="${esc(p.id)}">Remove from plan</button></article>`).join('')||'<p>No meals in this date range. Plan a recipe to get started.</p>';preview=null;$('#shopping-needs-preview').innerHTML=''}
async function reviewNeeds(){try{const ids=Array.from(document.querySelectorAll('[name="selected-plan"]:checked')).map(e=>e.value);preview=await api('requirements','POST',{plan_ids:ids});preview.ids=ids;$('#shopping-needs-preview').innerHTML=`<h3>Review what you need</h3><p>${esc(preview.note)}</p><div class="kitchen-needs">${preview.ingredients.map(i=>`<article class="ingredient-row"><strong>${esc(i.product.name)}</strong><p>${i.required===null?'Recipe has no usable amount':`Need ${moneylessAmount(i.required)} ${esc(i.unit)} · Matched stock ${moneylessAmount(i.available)} ${esc(i.unit)} · Still needed ${moneylessAmount(i.needed)} ${esc(i.unit)}`}</p>${i.review?`<p class="kitchen-warning">Review amount or package size${i.stock_note?': '+esc(i.stock_note):''}. This is not a confirmed shortage.</p>`:''}<small>${i.recipes.map(esc).join(', ')}</small></article>`).join('')}</div><label>Shopping list<select id="needs-list"><option value="">Create a new list</option>${lists.map(l=>`<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('')}</select></label><label>New list name<input id="needs-list-name" value="Meals for ${today()}" maxlength="100"></label><button class="primary" id="save-grocery-needs">Add shortages and review items to shopping list</button><p>Repeatedly adding the same planned meals to the same list does not duplicate them.</p>`}catch(e){status(e.message)}}
async function openShopping(id=activeList){if(!signed())return;show('kitchen-planner');status('Loading shopping lists…');try{lists=(await api('lists')).lists;activeList=lists.some(l=>l.id===id)?id:lists[0]?.id||'';let data=activeList?await api('lists/'+activeList):null;lines=data?.lines||[];$('#kitchen-content').innerHTML=`<h3>Shopping lists</h3><p>Needed → In basket → Purchased. Scans and basket selections do not change your home inventory.</p><form id="new-shopping-list" class="kitchen-toolbar"><label>New list name<input name="name" required maxlength="100" placeholder="e.g. Saturday groceries"></label><button class="secondary">Create list</button></form>${lists.length?`<label>Your lists<select id="shopping-list-choice">${lists.map(l=>`<option value="${esc(l.id)}" ${l.id===activeList?'selected':''}>${esc(l.name)}</option>`).join('')}</select></label><div class="kitchen-toolbar"><button class="secondary" id="add-grocery-ingredient">Add grocery item</button><button class="primary" id="scan-store-product">Scan / find an item in store</button><button class="secondary" id="compare-grocery-stores" ${lines.some(line=>line.state!=='purchased')?'':'disabled'}>Compare nearby stores</button><button class="secondary" id="open-grocery-price-sheet">Shopping price sheet</button></div>${data.recipes?.length?`<h4>Recipes on this list</h4><ul>${data.recipes.map(recipe=>`<li>${esc(recipe.name)} · ${esc(recipe.servings)} servings</li>`).join('')}</ul>`:''}<div id="shopping-lines">${lines.map(lineCard).join('')||'<p>This list is empty. Add grocery items or build it from your planned meals.</p>'}</div><button class="primary checkout-button" id="confirm-checkout" ${lines.some(l=>l.state==='basket')?'':'disabled'}>Review checkout and add purchases to inventory</button>`:'<p>Create a shopping list, or start with the meals you want to cook.</p>'}<p class="fine-print">Mobile use requires a connection to load or save. If a purchase response is interrupted, retrying it will not add the same shopping line twice.</p>`;status('')}catch(e){status(e.message)}}
let listRecipe=null, listEntry='', quickRecipe=null;
const listForm=$('#recipe-list-form');
function entryId(){
 return [...crypto.getRandomValues(new Uint8Array(12))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function addRecipeDialog(id){
 if(!signed())return;
 const recipe=allRecipes().find(item=>recipeKey(item)===id);
 if(!recipe)return;
 const available=(await api('lists')).lists;
 listRecipe=recipe;listEntry=entryId();
 const servings=recipe.servings||String(recipe.yield||'').match(/\d+(?:\.\d+)?/)?.[0];
 listForm.elements.list_id.replaceChildren(new Option('Create a new list',''),...available.map(list=>new Option(list.name,list.id)));
 listForm.elements.list_id.value=available.some(list=>list.id===activeList)?activeList:available[0]?.id||'';
 listForm.elements.list_id.onchange();
 listForm.elements.servings.value=servings||2;
 listForm.elements.base_servings.value=servings||2;
 $('#recipe-list-base-label').hidden=!!servings;
 $('#recipe-list-name').textContent=recipe.name;
 $('#recipe-list-error').textContent='';
 $('#recipe-list-dialog').showModal();
}
listForm.elements.list_id.onchange=()=>{
 const creating=!listForm.elements.list_id.value;
 $('#recipe-new-list-label').hidden=!creating;
 listForm.elements.list_name.required=creating;
};
listForm.onsubmit=async event=>{
 event.preventDefault();const button=event.submitter;button.disabled=true;
 try{
  const data=Object.fromEntries(new FormData(listForm));
  const result=await api('recipe-list','POST',{...data,entry_id:listEntry,recipe_id:recipeKey(listRecipe)});
  $('#recipe-list-dialog').close();await openShopping(result.list_id);
  toast(result.already_added?'Recipe is already on this list.':'Recipe added to your shopping list.');
 }catch(error){$('#recipe-list-error').textContent=error.message}
 finally{button.disabled=false}
};
function editQuickRecipe(id){
 const recipe=allRecipes().find(item=>item.id===id&&item.can_edit&&!item.guided);
 if(!recipe)return;
 quickRecipe=recipe;
 const form=$('#quick-recipe-form');
 for(const field of ['name','description','ingredients','instructions'])
  form.elements[field].value=Array.isArray(recipe[field])?recipe[field].join('\n'):recipe[field]||'';
 $('#quick-recipe-error').textContent='';
 $('#quick-recipe-editor').showModal();
}
$('#quick-recipe-form').onsubmit=async event=>{
 event.preventDefault();const button=event.submitter;button.disabled=true;
 try{
  const values=Object.fromEntries(new FormData(event.target));
  for(const field of ['ingredients','instructions'])values[field]=values[field].split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  await bridge.api('recipes/'+quickRecipe.id,'PUT',{...values,revision:quickRecipe.edit_revision});
  const wasDetail=$('#recipe-detail').classList.contains('active');
  $('#quick-recipe-editor').close();await bridge.refreshRecipes();
  if(wasDetail)window.PantryOpenRecipe(quickRecipe.id,false);
  toast('Recipe updated.');
 }catch(error){$('#quick-recipe-error').textContent=error.message}
 finally{button.disabled=false}
};

let storeChoices=[],comparisonStores=new Map(),comparisonLines=[],comparisonList='';
const comparisonSessions=new Map();
const storeDialog=$('#grocery-store-dialog');
const usd=cents=>new Intl.NumberFormat(undefined,{style:'currency',currency:'USD'}).format(cents/100);
function openStoreComparison(){
 storeChoices=[];comparisonList=activeList;
 comparisonLines=lines.filter(line=>line.state!=='purchased');
 const signature=JSON.stringify(comparisonLines.map(line=>[line.id,line.revision,line.state,line.quantity,line.unit,line.purchase_qty,line.purchase_unit]));
 const saved=comparisonSessions.get(activeList);
 comparisonStores=saved?.signature===signature?saved.stores:new Map();
 if(comparisonSessions.size>=10&&!comparisonSessions.has(activeList))comparisonSessions.delete(comparisonSessions.keys().next().value);
 comparisonSessions.set(activeList,{signature,stores:comparisonStores});
 $('#grocery-store-results').replaceChildren();
 $('#grocery-store-status').textContent='';
 drawStoreComparison();
 storeDialog.showModal();
}
function storeDirections(store){
 return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(store.location||[store.name,store.address].filter(Boolean).join(' '));
}
function storeHeading(store){
 const icon=store.icon?`<img class="grocery-store-icon" src="${esc(store.icon)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`:'<span aria-hidden="true">🛒</span>';
 return `<div class="ingredient-reference">${icon}<div><strong>${esc(store.name)}</strong>
 <p>${esc(store.address||'Street address unavailable')}${store.distance==null?'':` · ${esc(store.distance)} mi from ZIP center`}${store.phone?' · '+esc(store.phone):''}</p>
 <a href="${esc(storeDirections(store))}" target="_blank" rel="noopener">Map and directions</a></div></div>`;
}
$('#grocery-store-lookup').onsubmit=async event=>{
 event.preventDefault();const button=event.submitter;button.disabled=true;
 const zip=event.target.elements.zip.value,status=$('#grocery-store-status');
 shoppingZip=zip;shoppingRadius=Number(event.target.elements.radius.value);
 $('#grocery-map-search').href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent('grocery stores near '+zip);
 status.textContent='Looking up grocery stores…';
 try{
  const result=await api('grocery-stores','POST',{zip,radius:shoppingRadius});
  if(!storeDialog.open)return;
  storeChoices=result.stores;
  status.textContent=[...(result.warnings||[]),result.live_prices_configured?'Automatic prices are available for exact packaged matches at supported locations.':'Automatic store prices are unavailable. Enter prices you see at each store to compare totals.'].join(' ');
  $('#grocery-store-results').innerHTML=storeChoices.length?`<p>Store directory from the <a href="https://www.fns.usda.gov/snap/retailer-locator" target="_blank" rel="noopener">USDA SNAP Retailer Locator</a>. ZIP coordinates from <a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a> via Zippopotam.us.</p>${storeChoices.map((store,i)=>`<article class="grocery-store-card">${storeHeading(store)}<button type="button" class="secondary" data-compare-store="${i}">Compare this store</button></article>`).join('')}`:'<p>No stores found for this ZIP. Try the map or add a store by name.</p>';
 }catch(error){status.textContent=error.message}
 finally{button.disabled=false}
};
function addStore(store){
 if(comparisonStores.size>=5&&!comparisonStores.has(store.id)){$('#grocery-store-status').textContent='Compare up to five stores at a time.';return}
 if(!comparisonStores.has(store.id))comparisonStores.set(store.id,{...store,prices:new Map()});
 drawStoreComparison();
 $('#grocery-store-comparison').scrollIntoView({block:'nearest'});
}
$('#grocery-store-manual').onsubmit=event=>{
 event.preventDefault();
 const form=event.target,name=form.elements.name.value.trim(),address=form.elements.address.value.trim();
 if(name){addStore({id:'manual:'+name.toLowerCase()+':'+address.toLowerCase(),name,address});form.reset()}
};
function drawStoreTotals(){
 const ranked=[...comparisonStores.values()].map(store=>{
  const prices=comparisonLines.map(line=>store.prices.get(line.id)?.cents);
  return {name:store.name,count:prices.filter(Number.isInteger).length,total:prices.reduce((sum,cents)=>sum+(cents||0),0)};
 }).filter(store=>store.count===comparisonLines.length).sort((a,b)=>a.total-b.total);
 const best=ranked[0];
 $('#grocery-best-total').textContent=best?'Lowest complete total: '+ranked.filter(store=>store.total===best.total).map(store=>store.name).join(' and ')+' · '+usd(best.total):comparisonStores.size?'Enter a price for every item at a store to compare its full list total.':'';
 for(const [index,store] of [...comparisonStores.values()].entries()){
  const prices=comparisonLines.map(line=>store.prices.get(line.id)?.cents).filter(Number.isInteger);
  $('#grocery-total-'+index).textContent=prices.length===comparisonLines.length?'Full list: '+usd(prices.reduce((a,b)=>a+b,0)):`${prices.length} of ${comparisonLines.length} items priced · partial subtotal ${usd(prices.reduce((a,b)=>a+b,0))}`;
 }
}
function drawStoreComparison(){
 $('#grocery-store-comparison').innerHTML=`<p id="grocery-best-total" role="status"></p>${[...comparisonStores.values()].map((store,index)=>`<article class="grocery-store-card">
 ${storeHeading(store)}<p id="grocery-total-${index}"></p><div class="kitchen-toolbar">${store.live_prices?`<button type="button" class="secondary" data-grocery-quote="${index}">Fetch matching store prices</button>`:''}<button type="button" class="secondary" data-grocery-unselect="${index}">Remove from comparison</button></div>
 <details><summary>Item prices for ${esc(store.name)}</summary><p>Enter the total price for the quantity shown. Prices exclude taxes, fees and discounts unless you include them.</p>
 ${comparisonLines.map(line=>{const price=store.prices.get(line.id),basket=line.state==='basket',product=line.purchase_product||line.product;
 return `<label class="grocery-price-line"><span>${esc(product.name)} · ${moneylessAmount(basket?line.purchase_qty:line.quantity)} ${esc(basket?line.purchase_unit:line.unit)}${line.review&&!basket?' · check amount':''}${price?.live?' · retailer price':''}</span>
 <input type="number" min="0" max="100000" step="0.01" inputmode="decimal" placeholder="Price in dollars" value="${price?(price.cents/100).toFixed(2):''}" data-store-index="${index}" data-grocery-price="${esc(line.id)}"></label>`;}).join('')}</details></article>`).join('')}`;
 drawStoreTotals();
}
$('#grocery-store-comparison').addEventListener('input',event=>{
 const input=event.target;
 if(!input.hasAttribute('data-grocery-price'))return;
 const store=[...comparisonStores.values()][Number(input.dataset.storeIndex)],id=input.dataset.groceryPrice;
 if(input.value&&input.validity.valid)store.prices.set(id,{cents:Math.round(input.valueAsNumber*100)});
 else store.prices.delete(id);
 drawStoreTotals();
});
async function fetchStoreQuote(index,button){
 const store=[...comparisonStores.values()][index],list=comparisonList,previous=comparisonStores;
 button.disabled=true;
 try{
  const result=await api('grocery-quote','POST',{list_id:list,store_id:store.id});
  if(!storeDialog.open||previous!==comparisonStores||!comparisonStores.has(store.id))return;
  for(const [id,cents] of Object.entries(result.prices))if(!store.prices.has(id))store.prices.set(id,{cents,live:true});
  $('#grocery-store-status').textContent=result.provider_failed?'The retailer did not finish the lookup. Unpriced items are still blank.':'Retailer prices added where the barcode and package count matched. Enter any missing prices.';
  drawStoreComparison();
 }catch(error){$('#grocery-store-status').textContent=error.message}
 finally{button.disabled=false}
}
let offerLine=null, offerOptions=[], shoppingZip='',shoppingRadius=15;
function compareIngredient(id){
 offerLine=lines.find(line=>line.id===id);
 if(!offerLine)return;
 offerOptions=[];
 $('#grocery-offer-title').textContent='Compare prices for '+offerLine.product.name;
 $('#grocery-offer-results').replaceChildren();
 $('#grocery-offer-status').textContent='';
 const form=$('#grocery-offer-form');
 form.elements.zip.value=shoppingZip||$('#grocery-store-lookup').elements.zip.value;
 form.elements.radius.value=shoppingRadius;
 $('#grocery-item-offers').showModal();
 if(form.elements.zip.validity.valid)form.requestSubmit();
}
$('#grocery-offer-form').onsubmit=async event=>{
 event.preventDefault();
 const line=offerLine,button=event.submitter,status=$('#grocery-offer-status');
 shoppingZip=event.target.elements.zip.value;shoppingRadius=Number(event.target.elements.radius.value);
 $('#grocery-store-lookup').elements.radius.value=shoppingRadius;
 button.disabled=true;status.textContent='Checking nearby stores…';
 $('#grocery-offer-results').replaceChildren();
 try{
  const result=await api('lines/'+line.id+'/offers','POST',{zip:shoppingZip,radius:shoppingRadius});
  if(offerLine!==line||!$('#grocery-item-offers').open)return;
  offerOptions=[];
  const rows=result.stores.flatMap(store=>store.offers.length?store.offers.map(offer=>{
   const index=offerOptions.push({store,offer})-1;
   const count=offer.exact&&result.unit==='each'&&Number.isInteger(Number(result.quantity))?Number(result.quantity):1;
   return `<tr><td>${storeHeading(store)}</td><td>${esc(offer.product)}<small>${esc(offer.size)} · ${offer.exact?'Exact barcode':'Suggested match'}</small></td><td>${usd(offer.cents)}</td><td><input type="number" value="${Math.min(1000,count)}" min="1" max="1000" step="1" aria-label="Packages for ${esc(offer.product)}" id="offer-packages-${index}"><button type="button" class="secondary" data-select-offer="${index}">Choose</button></td></tr>`;
  }):[`<tr><td>${storeHeading(store)}</td><td colspan="3">${{no_feed:'No connected price feed',unavailable:'Price lookup unavailable',no_match:'No priced products found'}[store.price_status]||'Price unavailable'}</td></tr>`]);
  for(const store of result.stores.filter(store=>!store.offers.length)){
   const index=offerOptions.push({store,offer:{product:line.product.name}})-1;
   rows.push(`<tr><td>${esc(store.name)}</td><td><a href="https://www.google.com/search?q=${encodeURIComponent([store.name,line.product.name,store.address||shoppingZip].join(' '))}" target="_blank" rel="noopener">Look up this item ↗</a><br>Enter a price you found</td><td><input type="number" min="0.01" max="100000" step="0.01" required placeholder="USD" aria-label="Package price at ${esc(store.name)}" id="offer-price-${index}"></td><td><input type="number" value="1" min="1" max="1000" step="1" required aria-label="Packages at ${esc(store.name)}" id="offer-packages-${index}"><button type="button" class="secondary" data-select-offer="${index}">Save entered price</button></td></tr>`);
  }
  status.textContent=[...result.warnings,`Shopping list needs ${moneylessAmount(result.quantity)} ${result.unit||''}. Prices are per package. Check the product and package count before choosing.`].join(' ');
  $('#grocery-offer-results').innerHTML=rows.length?`<div class="ops-table-wrap"><table><thead><tr><th>Store</th><th>Product and size</th><th>Package price</th><th>Packages</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`:'<p>No nearby stores found.</p>';
 }catch(error){status.textContent=error.message}
 finally{button.disabled=false}
};
async function chooseIngredientOffer(index,button){
 const {store,offer}=offerOptions[index];
 const input=$('#offer-packages-'+index), manual=$('#offer-price-'+index);
 if(!input.value||!input.reportValidity()||manual&&!manual.reportValidity())return;
 button.disabled=true;
 try{
  await api('lines/'+offerLine.id+'/price-choice','POST',{revision:offerLine.revision,
   choice:{...offer,cents:manual?Math.round(manual.valueAsNumber*100):offer.cents,store:store.name,address:store.address,packages:Number(input.value)}});
  $('#grocery-item-offers').close();await openShopping(activeList);
 }catch(error){$('#grocery-offer-status').textContent=error.message}
 finally{button.disabled=false}
}
const sheetHeaders=['Ingredient','Needed','Store','Address','Product','Package size','Barcode','Packages','Unit price (USD)','Total (USD)'];
function grocerySheetRows(){
 return lines.filter(line=>line.state!=='purchased').map(line=>{
  const p=line.price_choice;
  const quantity=line.state==='basket'?line.purchase_qty:line.quantity;
  const unit=line.state==='basket'?line.purchase_unit:line.unit;
  return [line.product.name,`${moneylessAmount(quantity)} ${unit}`,p?.store||'Unselected',p?.address,p?.product,p?.size,p?.barcode,p?.packages,
   p?(p.cents/100).toFixed(2):'',p?(p.cents*p.packages/100).toFixed(2):''];
 }).sort((a,b)=>a[2].localeCompare(b[2])||a[0].localeCompare(b[0]));
}
function openPriceSheet(){
 const rows=grocerySheetRows(),priced=rows.filter(row=>row[9]);
 const subtotal=priced.reduce((sum,row)=>sum+Math.round(Number(row[9])*100),0);
 $('#grocery-sheet-table').innerHTML=`<p>${priced.length} of ${rows.length} items priced · ${usd(subtotal)} ${priced.length===rows.length?'total':'subtotal'}</p><div class="ops-table-wrap"><table><thead><tr>${sheetHeaders.map(label=>`<th>${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${esc(cell??'')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 $('#grocery-price-plan').showModal();
}
function downloadPriceSheet(){
 const csv=[sheetHeaders,...grocerySheetRows()].map(row=>row.map((cell,index)=>{
  const value=String(cell??'');
  const safe=/^\s*[=+@-]|^[\t\r\n]/.test(value)||index===6&&/^0/.test(value)?"'"+value:value;
  return '"'+safe.replaceAll('"','""')+'"';
 }).join(',')).join('\r\n');
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
 link.download='PantriPortal-shopping-prices.csv';link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
function lineCard(l){const p=l.purchase_product||l.product;return `<article class="grocery-line ${l.state}" data-grocery-id="${esc(l.id)}"><div class="ingredient-reference">${photo(p)}<div><strong>${esc(p.name)}</strong><small>${esc(p.brand||'')}${p.barcode?' · '+esc(p.barcode):''}</small></div></div><p>${l.state==='purchased'?'✓ Purchased and added to inventory':l.state==='basket'?`In basket · ${moneylessAmount(l.purchase_qty)} ${esc(l.purchase_unit)} ${esc(l.purchase_weight||'')}`:`Needed · ${moneylessAmount(l.quantity)} ${esc(l.unit)}`}</p>${l.review&&l.state!=='purchased'?'<p class="kitchen-warning">Check recipe amount and package size before buying.</p>':''}${l.notes?`<p>${esc(l.notes)}</p>`:''}${l.price_choice?`<p>${esc(l.price_choice.store)} · ${esc(l.price_choice.product)} · ${usd(l.price_choice.cents*l.price_choice.packages)}</p>`:''}${l.state==='purchased'?'':`<div class="kitchen-toolbar">${l.state==='basket'?`<label class="checkbox-row"><input type="checkbox" name="checkout-line" value="${esc(l.id)}" checked> Include at checkout</label><button class="secondary" data-return-needed="${esc(l.id)}">Back to needed</button>`:''}${l.state==='needed'?`<button class="secondary" data-edit-needed="${esc(l.id)}">Edit needed amount</button>`:''}<button class="secondary" data-compare-ingredient="${esc(l.id)}">Compare prices</button><button class="primary" data-basket-review="${esc(l.id)}">${l.state==='basket'?'Edit basket item':'Put in basket'}</button><button class="secondary" data-scan-for-line="${esc(l.id)}">Scan actual product</button><button class="secondary" data-remove-grocery="${esc(l.id)}">Remove</button></div>`}</article>`}
let basketTarget=null,basketProduct=null,basketIsNew=false;
function reviewBasket(line,p=null,isNew=false){basketTarget=line;basketProduct=p;basketIsNew=isNew;const product=p||line.purchase_product||line.product;$('#purchase-product').innerHTML=`<div class="ingredient-reference">${photo(product)}<div><strong>${esc(product.name)}</strong><small>${esc(product.brand||'')} ${esc(product.weight||'')}</small></div></div>${line.quantity?`<p>On your list: ${moneylessAmount(line.quantity)} ${esc(line.unit)} ${esc(line.product.name)}</p>`:''}`;const f=$('#purchase-review-form');f.elements.purchase_qty.value=line.purchase_qty||1;f.elements.purchase_unit.value=line.purchase_unit||'each';f.elements.purchase_weight.value=line.purchase_weight||product.weight||'';f.elements.location.value=line.location||'Pantry';f.elements.notes.value=line.notes||'';$('#purchase-error').textContent='';$('#purchase-review').showModal()}
$('#purchase-review-close').onclick=()=>$('#purchase-review').close();
$('#purchase-review-form').onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;try{let line=basketTarget;if(basketIsNew){const d=await api('lists/'+activeList+'/lines','POST',{ref:basketProduct.ref,quantity:1,unit:'each'});const listing=await api('lists/'+activeList);line=listing.lines.find(x=>x.id===d.id);basketTarget=line;basketIsNew=false}const form=e.target;await api('lines/'+line.id,'PATCH',{revision:line.revision,state:'basket',purchase_ref:basketProduct?.ref,purchase_qty:form.elements.purchase_qty.value,purchase_unit:form.elements.purchase_unit.value,purchase_weight:form.elements.purchase_weight.value,location:form.elements.location.value,notes:form.elements.notes.value});$('#purchase-review').close();await openShopping();toast('In your shopping basket. Inventory is unchanged.')}catch(e){$('#purchase-error').textContent=e.message}finally{e.submitter.disabled=false}};
let neededTarget=null;
$('#grocery-edit-close').onclick=()=>$('#grocery-edit-dialog').close();
$('#grocery-edit-form').onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;try{const f=e.target;await api('lines/'+neededTarget.id,'PATCH',{revision:neededTarget.revision,state:'needed',quantity:f.elements.quantity.value,unit:f.elements.unit.value,notes:f.elements.notes.value});$('#grocery-edit-dialog').close();await openShopping()}catch(e){$('#grocery-edit-error').textContent=e.message}finally{e.submitter.disabled=false}};
let checkoutIds=[];
function checkout(){checkoutIds=Array.from(document.querySelectorAll('[name="checkout-line"]:checked')).map(e=>e.value);if(!checkoutIds.length){status('Select the basket items you have purchased.');return}$('#checkout-summary').textContent=checkoutIds.length+' basket item(s): '+lines.filter(l=>checkoutIds.includes(l.id)).map(l=>(l.purchase_product||l.product).name+' — '+l.purchase_qty+' '+l.purchase_unit).join('; ');$('#checkout-affirm').checked=false;$('#checkout-error').textContent='';$('#checkout-confirm').showModal()}
$('#checkout-cancel').onclick=()=>$('#checkout-confirm').close();
$('#checkout-submit').onclick=async()=>{const button=$('#checkout-submit');button.disabled=true;try{if(!$('#checkout-affirm').checked)throw new Error('Confirm that you have paid before adding these items to inventory.');await api('lists/'+activeList+'/checkout','POST',{confirmed:true,line_ids:checkoutIds});$('#checkout-confirm').close();await bridge.refresh();await openShopping();toast('Purchased items added to your home inventory.')}catch(e){$('#checkout-error').textContent=e.message}finally{button.disabled=false}};
$('#kitchen-nav').onclick=openPlans;$('#new-guided-recipe').onclick=()=>startRecipe();$('#show-meal-plans').onclick=openPlans;$('#show-shopping').onclick=()=>openShopping();
document.addEventListener('change',e=>{if(e.target.id==='plan-from'||e.target.id==='plan-through')drawPlans();if(e.target.id==='shopping-list-choice')openShopping(e.target.value);if(e.target.name==='selected-plan'){$('#shopping-needs-preview').innerHTML='';preview=null}});
document.addEventListener('submit',async e=>{if(e.target.id!=='new-shopping-list')return;e.preventDefault();e.submitter.disabled=true;try{const l=await api('lists','POST',{name:e.target.elements.name.value});await openShopping(l.id)}catch(e){status(e.message)}finally{e.submitter.disabled=false}});
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
 if(b.matches('[data-create-guided]'))return await startRecipe();
 if(b.matches('[data-open-planner]'))return await openPlans();
 if(b.dataset.planRecipe)return planRecipe(b.dataset.planRecipe);
 if(b.dataset.editGuided)return await startRecipe(b.dataset.editGuided);
 if(b.dataset.recipeToList)return await addRecipeDialog(b.dataset.recipeToList);
 if(b.dataset.editQuick)return editQuickRecipe(b.dataset.editQuick);
 if(b.hasAttribute('data-kitchen-close'))return b.closest('dialog').close();
 if(b.dataset.compareIngredient)return compareIngredient(b.dataset.compareIngredient);
 if(b.hasAttribute('data-select-offer'))return await chooseIngredientOffer(Number(b.dataset.selectOffer),b);
 if(b.id==='open-grocery-price-sheet')return openPriceSheet();
 if(b.id==='download-grocery-prices')return downloadPriceSheet();
 if(b.id==='compare-grocery-stores')return openStoreComparison();
 if(b.hasAttribute('data-compare-store'))return addStore(storeChoices[Number(b.dataset.compareStore)]);
 if(b.hasAttribute('data-grocery-unselect')){comparisonStores.delete([...comparisonStores.keys()][Number(b.dataset.groceryUnselect)]);return drawStoreComparison()}
 if(b.hasAttribute('data-grocery-quote'))return await fetchStoreQuote(Number(b.dataset.groceryQuote),b);

 if(b.dataset.pickResult){const p=$('#ingredient-results')._matches[Number(b.dataset.pickResult)];const callback=pickHandler;$('#ingredient-picker').close();return callback?.(p)}
 if(b.dataset.pickResult==='0'){const p=$('#ingredient-results')._matches[0];const callback=pickHandler;$('#ingredient-picker').close();return callback?.(p)}
 if(b.id==='add-recipe-ingredient'){collect();return picker(p=>{draft.ingredient_lines.push({ref:p.ref,product:p,amount:'',unit:'each',preparation:''});drawBuilder()})}
 if(b.hasAttribute('data-replace-ingredient')){collect();const n=Number(b.dataset.replaceIngredient);return picker(p=>{Object.assign(draft.ingredient_lines[n],{ref:p.ref,product:p});drawBuilder()})}
 if(b.hasAttribute('data-remove-ingredient')){collect();draft.ingredient_lines.splice(Number(b.dataset.removeIngredient),1);return drawBuilder()}
 if(b.id==='add-recipe-step'){collect();draft.steps.push({text:'',image:''});return drawBuilder()}
 if(b.hasAttribute('data-remove-step')){collect();draft.steps.splice(Number(b.dataset.removeStep),1);return drawBuilder()}
 if(b.hasAttribute('data-step-up')){collect();const n=Number(b.dataset.stepUp);[draft.steps[n-1],draft.steps[n]]=[draft.steps[n],draft.steps[n-1]];return drawBuilder()}
 if(b.hasAttribute('data-clear-step-photo')){collect();draft.steps[Number(b.dataset.clearStepPhoto)].image='';return drawBuilder()}
 if(b.hasAttribute('data-clear-cover')){collect();draft.image='';return drawBuilder()}
 if(b.id==='plan-chosen-recipe')return planRecipe($('#plan-recipe-choice').value);
 if(b.dataset.removePlan){await api('plans/'+b.dataset.removePlan,'DELETE',{});return await openPlans()}
 if(b.id==='review-shopping-needs')return await reviewNeeds();
 if(b.id==='save-grocery-needs'){if(!preview)return;b.disabled=true;let lid=$('#needs-list').value;if(!lid)lid=(await api('lists','POST',{name:$('#needs-list-name').value})).id;await api('lists/'+lid+'/from-plans','POST',{plan_ids:preview.ids});return await openShopping(lid)}
 if(b.id==='add-grocery-ingredient')return picker(async p=>{try{await api('lists/'+activeList+'/lines','POST',{ref:p.ref,quantity:1,unit:'each'});await openShopping()}catch(e){status(e.message)}},'Add a grocery item');
 if(b.id==='scan-store-product')return picker(p=>{const matches=lines.filter(l=>l.state==='needed'&&((p.barcode&&p.barcode===l.product.barcode)||p.name.toLowerCase()===l.product.name.toLowerCase()));reviewBasket(matches.length===1?matches[0]:{product:p},p,matches.length!==1)},'Scan or find the food in your basket');
 if(b.dataset.scanForLine){const line=lines.find(l=>l.id===b.dataset.scanForLine);return picker(p=>reviewBasket(line,p),'Scan the actual product',line.product.name)}
 if(b.dataset.editNeeded){neededTarget=lines.find(l=>l.id===b.dataset.editNeeded);const f=$('#grocery-edit-form');f.elements.quantity.value=neededTarget.quantity;f.elements.unit.value=neededTarget.unit;f.elements.notes.value=neededTarget.notes||'';$('#grocery-edit-name').textContent=neededTarget.product.name;$('#grocery-edit-error').textContent='';return $('#grocery-edit-dialog').showModal()}
 if(b.dataset.basketReview)return reviewBasket(lines.find(l=>l.id===b.dataset.basketReview));
 if(b.dataset.returnNeeded){const l=lines.find(l=>l.id===b.dataset.returnNeeded);await api('lines/'+l.id,'PATCH',{state:'needed',revision:l.revision});return await openShopping()}
 if(b.dataset.removeGrocery){await api('lines/'+b.dataset.removeGrocery,'DELETE',{});return await openShopping()}
 if(b.id==='confirm-checkout')return checkout();
}catch(error){if(document.querySelector('#recipe-builder.active'))$('#builder-error').textContent=error.message;else status(error.message)}finally{if(b.id==='save-grocery-needs')b.disabled=false}});
function accountChanged(){const current=bridge.current()?.name||null;if(current!==owner){owner=current;epoch++;draft=null;plans=[];lists=[];lines=[];activeList='';preview=null;comparisonSessions.clear();shoppingZip='';shoppingRadius=15;$('#grocery-store-lookup').reset();offerLine=null;offerOptions=[];comparisonStores=new Map();$('#kitchen-content').innerHTML='';$('#builder-body').innerHTML='';$('#ingredient-results').innerHTML='';for(const id of ['ingredient-picker','purchase-review','checkout-confirm','plan-recipe-dialog','grocery-edit-dialog','recipe-list-dialog','quick-recipe-editor','grocery-store-dialog','grocery-item-offers','grocery-price-plan'])if($('#'+id).open)$('#'+id).close();if(document.querySelector('#recipe-builder.active,#kitchen-planner.active'))goto('dashboard')}$('#kitchen-nav').hidden=!current}
window.addEventListener('pantry-account-updated',accountChanged);accountChanged();render();
})();
