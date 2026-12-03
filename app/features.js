(function(){
'use strict';
let account=null,csrf='',editId=null,selectedImage='',selectedSource='',chosenProduct=null,photoData='',recognitionText='',camera=null,recipeOnboarding=false,setup='',adminTarget=null,auditTimer,photoForEntry=false,lookupSequence=0,imageLookupReviewed=false,entryVersion=0,recipeProviders=[];
window.PantryImportedRecipes=[];
window.PantryCustomLocations=[];
const localKey='pp-items',logoutNotice='pp-logout';
let logoutPending=false,leavingAccount=false;const previousRender=render,previousOpen=openAdd;
const uid=i=>String(i.id);const categoryPhoto=category=>{const c=String(category||'').toLowerCase();if(/personal|bath|beauty|hygien/.test(c))return'item-personal-care.jpg';if(/clean|household|laundry/.test(c))return'item-cleaning.jpg';if(/meat|seafood|poultry|fish/.test(c))return'item-meat.jpg';if(/dairy|egg|milk|cheese/.test(c))return'item-dairy.jpg';if(/beverage|drink|juice/.test(c))return'item-beverages.jpg';if(/frozen|freezer/.test(c))return'frozen-peas.png';if(/produce|fruit|vegetab/.test(c))return'item-produce.jpg';return'item-pantry.jpg'};
const productPhoto=(name,brand)=>{const n=String(name||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(),b=String(brand||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();if(/barilla/.test(b)&&/penne/.test(n))return'barilla-penne.jpg';if(/bob.?s red mill/.test(b)&&/oat/.test(n))return'bobs-red-mill-rolled-oats.jpg';if(/hunt/.test(b)&&/tomato/.test(n))return'hunts-crushed-tomatoes.jpg';if(/goya/.test(b)&&/black bean/.test(n))return'goya-black-beans.jpg';if(/organic valley/.test(b)&&/whole milk/.test(n))return'organic-valley-whole-milk.jpg';if(/tillamook/.test(b)&&/cheddar/.test(n))return'tillamook-cheddar.jpg';if(/california olive ranch/.test(b)&&/olive oil/.test(n))return'california-olive-ranch-oil.jpg';if(/green giant/.test(b)&&/pea/.test(n))return'frozen-peas.png';if(/dawn/.test(b)&&/soap/.test(n))return'dish-soap.png';if(/baby spinach/.test(n))return'baby-spinach.jpg';if(/store brand/.test(b)&&/chicken breast/.test(n))return'chicken-breast-real.jpg';return''};
const imageURL=(v,category='',name='',brand='')=>typeof v==='string'&&(/^\/media\/[a-f0-9]{64}\.jpg$/.test(v)||/^https:\/\//.test(v))?v:'/web-assets/assets/'+(productPhoto(name,brand)||categoryPhoto(category));
async function api(path,method='GET',data){const r=await fetch('/api/'+path,{method,cache:'no-store',headers:{...(data?{'Content-Type':'application/json'}:{}),...(method!=='GET'?{'X-CSRF-Token':csrf}:{})},...(data?{body:JSON.stringify(data)}:{})});let d;try{d=await r.json()}catch{throw new Error('The server did not respond. Please try again.')}if(leavingAccount)throw new Error('The browser has signed out.');if(!r.ok){const error=new Error((d.error||'The request did not finish.')+(d.code?' ['+d.code+']':'')+(d.reference?' Reference '+d.reference:''));error.code=d.code;error.reference=d.reference;throw error;}return d}
function showError(id,e){$(id).textContent=e.message||String(e)}
function localSave(){if(leavingAccount)return;try{localStorage.setItem(localKey,JSON.stringify(items));if(account)localStorage.setItem('pp-items-owner',account.name)}catch{toast('Browser backup storage is full; signed-in changes are still saved on the server.')}render()}
function busy(el,flag){if(el)el.disabled=flag}
function freezeForm(form,flag){form.setAttribute('aria-busy',String(flag));form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=flag)}
function ensureAccount(){if(account)return true;openAccount();toast('Sign in or create a household to save items and photos.');return false}
function updateAccount(){const recoveryButton=$('#manage-recovery');if(recoveryButton)recoveryButton.textContent=account?.email_verified?'Manage recovery email':'Verify email for account recovery';const b=$('#account-control');b.textContent=account?'👤 '+account.name:'Sign in / create household';b.setAttribute('aria-label',account?'Open your profile and recipe dashboard':'Sign in or create a household');$('#admin-nav').hidden=!(account?.permissions?.length);window.dispatchEvent(new Event('pantry-account-updated'));$('#household-nav').hidden=!account;$('#my-dashboard-nav').hidden=!account;$('#account-form').hidden=!!account;$('#account-signed').hidden=!account;$('#account-current').textContent=account?account.name+' · '+(account.home_role==='admin'?'Household admin':'Household member'):'';$('#import-local').checked=!localStorage.getItem('pp-items-owner');$('#import-local-row').hidden=!items.length}
function openAccount(){updateAccount();$('#account-error').textContent='';$('#account-dialog').showModal()}
function captureLegacy(){const raw=localStorage.getItem(localKey);if(raw&&!localStorage.getItem('pp-legacy-inventory'))localStorage.setItem('pp-legacy-inventory',raw)}
async function refreshItems(){if(account){items=(await api('items')).items;localSave();await loadLocations()}}
function appendDOM(){
 const style=document.createElement('link');style.rel='stylesheet';style.href='/features.css';document.head.append(style);const brandStyle=document.createElement('link');brandStyle.rel='stylesheet';brandStyle.href='/pantriportal.css';document.head.append(brandStyle);
$('.topline .avatar').outerHTML='<button id="account-control" class="secondary">Sign in / create household</button>';
$('.nav').insertAdjacentHTML('beforeend','<button id="admin-nav" hidden>⚙ Image administration</button>');
 $('.nav').insertAdjacentHTML('beforeend','<button id="household-nav" data-page="household" hidden>♧ Household</button>');
 $('.nav').insertAdjacentHTML('beforeend','<button id="my-dashboard-nav" data-page="my-dashboard" hidden>♙ My dashboard</button>');
$('#inventory .panel-head').insertAdjacentHTML('afterend','<div class="inventory-actions"><button class="secondary" id="photo-review">▧ Check my product photos</button><button class="secondary" id="export-inventory">↓ Export all items</button><span id="sync-label">Saved in this browser · sign in to sync</span></div>');
$('#item-form .form-grid').insertAdjacentHTML('beforeend',`<label class="form-field">Weight / package size<input name="weight" maxlength="80" placeholder="e.g. 16 oz / 454 g"></label><label class="form-field">Calories per serving<input name="calories_per_serving" type="number" min="0" max="100000" step="any"></label><label class="form-field">Serving size<input name="serving_size" maxlength="80" placeholder="e.g. 30 g"></label><label class="form-field">Is this food?<select name="is_food"><option value="true">Yes — food or drink</option><option value="false">No — household or other</option></select></label><label class="form-field">Food / item type<input name="food_type" maxlength="120" placeholder="e.g. cereal, fresh fruit, detergent"></label><label class="form-field">Product image<input id="entry-photo" type="file" accept="image/*" capture="environment"></label><div class="span2 entry-image-row"><img id="entry-image" src="/web-assets/assets/item-pantry.jpg" alt="Selected product photo" data-product-image data-category="Grains &amp; pasta"><div><p id="entry-image-status">Choose a catalog photo, upload yours, or create a free AI illustration.</p><button type="button" class="secondary" id="entry-find-photo">Find a product photo</button><button type="button" class="secondary" id="entry-generate">Generate New Image</button><button type="button" class="secondary" id="entry-use-camera-photo" hidden>Use the photo I took</button></div></div><label class="form-field span2">Notes<textarea name="notes" rows="2" maxlength="1500"></textarea></label><div class="span2 lookup-details" id="entry-lookup-details"></div><label class="checkbox-row span2"><input type="checkbox" id="auto-image" checked> If catalogs have no usable product photo, choose from three AI images before saving.</label><p class="span2 fine-print">AI illustrations are temporary and may differ from the actual product. Replace them with a real photo whenever available.</p><p class="span2 form-error" id="entry-error" role="alert"></p>`);
$('#item-form .modal-actions').insertAdjacentHTML('afterbegin','<button class="danger-button" type="button" id="entry-delete" hidden>Delete item</button>');
document.body.insertAdjacentHTML('beforeend',`
 <dialog id="account-dialog"><div class="modal-head"><h2 id="account-title">Welcome back</h2><button class="close" data-dialog-close aria-label="Close">×</button></div><form id="account-form"><label class="form-field"><span id="account-name-label">Username or email</span><input name="name" autocomplete="username" maxlength="254" required></label><label class="form-field">Password<input id="account-password" name="password" type="password" minlength="12" maxlength="128" required autocomplete="current-password" placeholder="At least 12 characters"></label><label id="import-local-row" class="checkbox-row"><input id="import-local" type="checkbox"> Bring the inventory currently saved in this browser into this account</label><p id="account-error" class="form-error" role="alert"></p><button class="primary" id="account-submit">Sign in</button><a class="link-button" id="forgot-password" href="#forgot-password">Forgot password?</a><button type="button" class="link-button" id="account-switch">New User</button></form><div id="account-signed" hidden><h3 id="account-current"></h3><p id="account-transfer-status" role="status"></p><p>Your household stock is shared with approved members.</p><button class="secondary" id="account-dashboard">My account dashboard</button> <button class="secondary" id="account-refresh">Refresh inventory</button> <button class="secondary" id="account-logout">Sign out</button></div></dialog>
<dialog id="recovery-dialog" aria-labelledby="recovery-title"><div class="modal-head"><h2 id="recovery-title">Account recovery</h2><button type="button" class="close" data-dialog-close aria-label="Close">×</button></div>
 <form id="recovery-forgot"><label class="form-field">Username or email<input name="name" autocomplete="username" maxlength="254" required></label><button class="primary">Email a reset link</button></form>
 <form id="recovery-reset" hidden><label class="form-field">New password<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label class="form-field">Confirm new password<input name="confirmation" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><button class="primary">Change password</button></form>
 <form id="recovery-signup" hidden><label class="form-field">Password chosen during signup<input name="password" type="password" autocomplete="current-password" minlength="12" maxlength="128" required></label><button class="primary">Verify email and create account</button></form>
 <form id="recovery-verify" hidden><button class="primary">Verify recovery email</button></form>
 <form id="recovery-enroll" hidden><p id="recovery-email"></p><label class="form-field">Recovery email<input name="email" type="email" autocomplete="email" maxlength="254" required></label><label class="form-field">Current password<input name="password" type="password" autocomplete="current-password" minlength="12" maxlength="128" required></label><button class="primary">Send verification email</button></form>
 <p id="recovery-status" role="status"></p><a href="/" id="recovery-done" hidden>Return to PantriPortal</a></dialog>
 <dialog id="capture-dialog" class="capture-dialog"><div class="modal-head"><h2>Add with your camera</h2><button class="close" data-dialog-close aria-label="Close camera dialog">×</button></div><div class="capture-tabs"><button class="secondary" id="capture-barcode">▥ Barcode</button><button class="secondary" id="capture-photo">▧ Product photo</button></div><div id="barcode-area"><p>Point the rear camera at a UPC/EAN barcode. You can also photograph the barcode or type its digits.</p><video id="barcode-video" playsinline muted hidden></video><div class="capture-actions"><button class="primary" id="camera-start">Open barcode camera</button><button class="secondary" id="camera-stop" hidden>Stop camera</button><label class="file-button secondary">Take / choose barcode photo<input type="file" id="barcode-photo" accept="image/*" capture="environment"></label></div><form id="barcode-lookup" class="search-row"><input id="lookup-barcode" placeholder="8–14 barcode digits" pattern="[0-9]{8,14}" inputmode="numeric" required aria-label="Barcode digits"><button class="primary">Look up</button></form></div><div id="photo-area" hidden><p>Take a clear photo of the item or its package. Recognition suggests possible matches; you choose the right item.</p><label class="file-button secondary">Take / choose an item photo<input id="recognition-photo" type="file" accept="image/*" capture="environment"></label><img id="recognition-preview" alt="Your selected item" hidden><div class="capture-actions"><button class="secondary" id="read-label">Read package text</button><button class="secondary" id="recognize-object">Recognize the item</button></div><p class="fine-print">Recognition runs on your device. The free recognition model downloads the first time you use it; no photo is sent to a vision service. Search words go to the product catalogs.</p><div id="recognition-labels"></div></div><div class="product-search"><label>Product words<input id="lookup-words" maxlength="100" placeholder="Brand and product name"></label><select id="lookup-source" aria-label="Product catalog"><option value="food">Food & drink</option><option value="beauty">Beauty & personal care</option><option value="general">General household products</option><option value="all">All catalogs</option></select><button class="primary" id="lookup-search">Search products</button></div><p id="lookup-status" role="status"></p><div id="lookup-results"></div><button class="secondary" id="lookup-create">No correct match? Create an item</button><p class="fine-print">Free data: <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a> / <a href="https://world.openbeautyfacts.org" target="_blank" rel="noopener">Open Beauty Facts</a> (ODbL data, CC BY-SA product photos), and <a href="https://www.upcitemdb.com/api/" target="_blank" rel="noopener">UPCitemdb</a>. Provider coverage and free quotas vary. Review details, allergens and storage instructions on the actual package.</p></dialog>`);
$('.main').insertAdjacentHTML('beforeend','<section class="section" id="admin"><div class="panel"><div class="panel-head"><h3>Product image administration</h3><button class="primary" id="admin-audit">Scan all saved items</button></div><p>Checks images across all saved accounts. Missing or broken images are repaired automatically only when an exact barcode has one unambiguous catalog image. Other entries remain available for review.</p><label class="checkbox-row"><input type="checkbox" id="audit-generate" checked> Create free AI illustrations when no catalog image is found</label><p id="generator-status" role="status"></p><div id="audit-results"></div><h3>Accounts and administrators</h3><div id="admin-users"></div><h3>System recipe library</h3><p class="fine-print">Review recipe records across all households. Removing a recipe is permanent.</p><div id="admin-recipes"></div><p id="admin-progress" role="status"></p><div id="admin-results"></div></div></section>');
 $('.main').insertAdjacentHTML('beforeend','<section class="section" id="household"><div class="panel"><div class="panel-head"><div><h3 id="home-name">Household</h3><p class="sub">Approved members share inventory and recipe suggestions. Actions are recorded by account.</p></div></div><div id="home-invite" class="notice" hidden></div><h3>Members and access requests</h3><div id="home-members"></div><h3 style="margin-top:22px">Recent activity</h3><div id="home-activity"></div><p id="home-status" role="status"></p></div></section>');
 $('.main').insertAdjacentHTML('beforeend',`<section class="section" id="new-user">
  <div class="panel signup-panel"><form id="new-user-form">
   <h2>Account details</h2>
   <div class="signup-grid">
    <label class="form-field">Full name<input name="display_name" autocomplete="name" maxlength="100" required></label>
    <label class="form-field">Username (optional)<input name="name" autocomplete="username" maxlength="40"></label>
    <label class="form-field">Email address<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
    <label class="form-field">Household invite code (optional)<input name="join_code" autocomplete="off" maxlength="30"></label>
    <label class="form-field">Password<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>
    <label class="form-field">Confirm password<input name="confirmation" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>
   </div>
   <p class="signup-note">Use at least 12 characters for your password. We’ll email a link to verify your address.</p>
   <details class="signup-options"><summary>Recipe preferences (optional)</summary>
    <div class="signup-grid">
     <label class="form-field">Diet or eating style<input name="diet" maxlength="80"></label>
     <label class="form-field">Ingredients to avoid<input name="allergens" maxlength="500"></label>
     <label class="form-field">Typical servings<input name="servings" type="number" min="1" max="999"></label>
     <label class="form-field">Maximum cook time (minutes)<input name="max_time" type="number" min="1" max="999"></label>
    </div>
    <fieldset><legend>Recipe services you use</legend>
     <p>Choose services to see their import instructions first after signing in.</p>
     <div id="signup-recipe-services" class="signup-services"><p>Loading recipe services…</p></div>
    </fieldset>
   </details>
   <p id="signup-status" role="status" aria-live="polite"></p>
   <div class="signup-actions"><button class="primary" type="submit">Create account and send verification</button><button class="link-button" type="button" id="signup-login">Already have an account? Log in</button></div>
  </form></div>
 </section>`);
 $('.main').insertAdjacentHTML('beforeend',`<section class="section" id="my-dashboard"><div class="panel"><div class="panel-head"><div><h3>Recipe services and imports</h3><p class="sub">Choose a service to see how to bring its recipes into PantriPortal. Your source history and personal recipes are managed here.</p></div></div><div class="recipe-guide-methods" role="group" aria-label="Start a recipe import"><button class="primary" type="button" data-source-import="other" data-source-method="link">Import a link</button><button class="secondary" type="button" data-source-import="other" data-source-method="bulk">Import multiple links</button><button class="secondary" type="button" data-source-import="other" data-source-method="file">Upload a file</button><button class="secondary" type="button" data-source-import="other" data-source-method="paste">Paste a recipe</button></div><label class="form-field source-search-label">Find a recipe service<input id="recipe-source-search" type="search" placeholder="Search services, e.g. Epicurious or Paprika"></label><div id="recipe-source-cards" class="source-grid"></div><p id="source-status" role="status"></p></div><div class="panel"><div class="panel-head"><div><h3 id="personal-recipe-heading" tabindex="-1">Your recipe library</h3><p class="sub">Personal imports belong to you. Household recipes remain visible to approved home members.</p></div><button class="secondary" data-goto="recipes">Browse recipes →</button></div>${recipeFilterControls('personal-recipe-filter')}<div id="personal-recipe-list"></div></div><div class="panel"><div class="panel-head"><div><h3>Recipe preferences</h3><p class="sub">Use these to guide suggestions for your account.</p></div></div><form id="user-settings-form" class="settings-grid"><label class="form-field span2">Full name<input name="display_name" maxlength="100" autocomplete="name"></label><label class="form-field">Diet or eating style<input name="diet" maxlength="80" placeholder="e.g. vegetarian"></label><label class="form-field">Typical servings<input name="servings" type="number" min="1" max="999" placeholder="e.g. 4"></label><label class="form-field">Maximum cook time (minutes)<input name="max_time" type="number" min="1" max="999" placeholder="Any"></label><label class="form-field span2">Allergens or ingredients to avoid<input name="allergens" maxlength="500" placeholder="e.g. peanuts, shellfish"></label><fieldset class="span2"><legend>Preferred recipe services</legend><div id="profile-recipe-services" class="signup-services"></div></fieldset><div class="span2"><button class="primary" type="submit">Save preferences</button> <span id="settings-status" role="status"></span></div></form><p class="fine-print">These filters check recipe title, ingredients, and listed time only. Always review the full recipe and package labels for allergy or dietary safety.</p></div></section>`);
}
appendDOM();

document.body.insertAdjacentHTML('beforeend',`<dialog id="ai-image-dialog" aria-labelledby="ai-image-title"><div class="modal-head"><h2 id="ai-image-title">Choose an alternative image.</h2><button type="button" class="close" id="ai-image-close" aria-label="Close image choices">×</button></div><p id="ai-image-item"></p><p class="fine-print">Choose the image you like. These are AI illustrations and may differ from the actual product.</p><p id="ai-image-status" role="status" aria-live="polite"></p><div id="ai-image-options" class="ai-image-options"></div><div class="ai-image-actions"><button type="button" class="secondary" id="ai-image-regenerate">generate new options</button><button type="button" class="secondary" id="ai-image-cancel">Cancel</button></div></dialog>`);

$('#item-form').elements.storage.add(new Option('Check package label','Check package label'));
itemCard=function(i){const photo=productPhoto(i.name,i.brand),image=i.image_generated&&photo?'':i.image,missing=!image&&!photo,source=photo&&!image?'Product package photo':i.image_source||'';return `<div class="item"><div class="product-thumb"><img class="${missing?'photo-fallback':''}" src="${esc(imageURL(image,i.category,i.name,i.brand))}" alt="${esc(i.brand?i.brand+' ':'' )}${esc(i.name)}${missing?' · sample image':''}" loading="lazy" data-product-image data-category="${esc(i.category||'')}">${missing?'<small>Sample photo · choose a product photo</small>':''}</div><div><button class="item-name item-edit-link" data-edit-item="${esc(uid(i))}">${esc(i.name)}</button><div class="item-meta">${esc(i.brand||i.category)} · ${esc(i.location)}${i.weight?' · '+esc(i.weight):''}${i.bestBy?' · Best by '+esc(i.bestBy):''}</div>${source?`<div class="image-credit">${i.image_generated&&!photo?'AI illustration · temporary':'Photo: '+esc(source)}</div>`:''}</div><div class="item-right"><div class="qty">${esc(i.qty)} <span style="font-weight:500;font-size:12px">${esc(i.unit||'units')}</span></div><div class="location">${i.cost?'$'+Number(i.cost).toFixed(2)+'/unit':''}</div><button class="mini-btn" data-adjust="${esc(uid(i))}" data-delta="-1" aria-label="Use one ${esc(i.name)}">−</button> <button class="mini-btn" data-adjust="${esc(uid(i))}" data-delta="1" aria-label="Add one ${esc(i.name)}">＋</button></div></div>`};
render=function(){previousRender();if($('#sync-label'))$('#sync-label').textContent=account?'Saved to '+account.name+' · shared across your signed-in devices':'Saved in this browser · sign in to sync'};
document.addEventListener('error',e=>{const img=e.target;if(!img.matches?.('[data-product-image]'))return;img.classList.add('photo-fallback');if(!img.dataset.failed){img.dataset.failed='1';img.src=imageURL('',img.dataset.category);img.alt+=' (sample category photo)';return}if(img.dataset.failed==='1'&&!img.src.endsWith('/product-placeholder.svg')){img.dataset.failed='2';img.src='/product-placeholder.svg';return}img.hidden=true},true);
function setEntryImage(url,source){selectedImage=url||'';selectedSource=source||'';const f=$('#item-form'),img=$('#entry-image'),category=f.elements.category.value,name=f.elements.name.value,brand=f.elements.brand.value,matched=productPhoto(name,brand);img.dataset.category=category;img.src=imageURL(url,category,name,brand);img.alt=url?'Selected product photo':matched?'Exact '+brand+' '+name+' package photo':'Sample photo for '+category+'; choose an exact product photo when available';img.classList.toggle('photo-fallback',!url&&!matched);$('#entry-image-status').textContent=url?(source?.startsWith('AI-')?'Temporary AI illustration: ':'Product photo: ')+(source||'selected image'):matched?`Showing the matched ${brand} package photo. Save the product name and brand to keep this match.`:'No exact package photo found. A category-matched sample photo is shown. Find a catalog photo, upload yours, or create an AI illustration.'}
for(const field of ['name','brand'])$('#item-form').elements[field].addEventListener('input',()=>{if(!selectedImage)setEntryImage('','')});
$('#item-form').elements.category.addEventListener('change',e=>{if(!selectedImage){const img=$('#entry-image');img.dataset.category=e.target.value;img.src=imageURL('',e.target.value)}});
openAdd=function(){++entryVersion;freezeForm($('#item-form'),false);imageLookupReviewed=false;previousOpen();editId=null;chosenProduct=null;setEntryImage('','');$('#entry-error').textContent='';$('#entry-delete').hidden=true;$('#entry-lookup-details').textContent='';$('#entry-use-camera-photo').hidden=!photoData};
for(const id of ['#hero-add','#inventory-add','#location-add'])$(id).onclick=()=>{photoData='';openAdd()};
function fillEntry(p){openAdd();chosenProduct=p;const f=$('#item-form');for(const key of ['name','brand','barcode','weight','food_type','notes','calories_per_serving','serving_size'])if(p[key]!==undefined&&f.elements[key])f.elements[key].value=String(p[key]);if(p.category&&[...f.elements.category.options].some(o=>o.value===p.category))f.elements.category.value=p.category;else{f.elements.category.value='Other';f.elements.food_type.value=p.food_type||p.category||'';}f.elements.storage.value=p.storage||'Check package label';/* Keep the active inventory mode and its default location from openAdd(); catalog metadata must not redirect a new item to another area. */const exactPhoto=productPhoto(p.name,p.brand),useSavedPhoto=p.image_generated&&exactPhoto?'':p.image;setEntryImage(useSavedPhoto,p.image_generated&&exactPhoto?'':p.image_source);$('#entry-lookup-details').textContent=[p.ingredients?'Ingredients: '+p.ingredients:'',p.allergens?'Allergens: '+p.allergens:''].filter(Boolean).join('\n');f.elements.qty.focus();toast('Confirm the item, enter how many units, then save.');}
function editItem(id){const i=items.find(x=>uid(x)===id);if(!i)return;fillEntry(i);editId=id;const f=$('#item-form');for(const key of ['name','brand','category','location','qty','unit','cost','store','storage','bestBy','barcode','weight','is_food','food_type','notes','home_section','calories_per_serving','serving_size'])if(f.elements[key]&&i[key]!==undefined)f.elements[key].value=String(i[key]);$('#modal-title').textContent='Edit item';$('#entry-delete').hidden=false;window.dispatchEvent(new CustomEvent('pantry-entry-ready',{detail:i}))}
let scripts={};function script(url,global){if(window[global])return Promise.resolve();return scripts[url]||(scripts[url]=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=url;s.onload=resolve;s.onerror=()=>{delete scripts[url];s.remove();reject(new Error('The recognition library could not load. Try again or enter the details manually.'))};document.head.append(s)}))}
async function shrink(file){if(!file||!file.type.startsWith('image/'))throw new Error('Choose an image file.');if(file.size>15*1024*1024)throw new Error('Choose a photo smaller than 15 MB.');const url=URL.createObjectURL(file);try{const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas'),r=Math.min(1,900/Math.max(im.width,im.height));c.width=Math.max(1,Math.round(im.width*r));c.height=Math.max(1,Math.round(im.height*r));c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.8)}finally{URL.revokeObjectURL(url)}}
async function upload(data){if(!ensureAccount())return null;return api('upload','POST',{image:data})}
$('#entry-photo').onchange=async e=>{try{const data=await shrink(e.target.files[0]);const d=await upload(data);if(d)setEntryImage(d.image,'Your photo')}catch(err){showError('#entry-error',err)}};
$('#entry-use-camera-photo').onclick=async()=>{try{if(!photoData)return;const d=await upload(photoData);if(d)setEntryImage(d.image,'Your photo')}catch(e){showError('#entry-error',e)}};
$('#item-form').onsubmit=async e=>{e.preventDefault();if(!ensureAccount())return;const f=e.target,version=entryVersion,targetId=editId;const d=Object.fromEntries(new FormData(f));delete d[''];d.qty=Number(d.qty);d.cost=Number(d.cost||0);d.is_food=d.is_food==='true';d.image=selectedImage;const knownPhoto=productPhoto(d.name,d.brand);d.image_source=selectedSource;d.source_url=chosenProduct?.source_url||'';d.ingredients=chosenProduct?.ingredients||'';d.allergens=chosenProduct?.allergens||'';$('#entry-error').textContent='';const b=f.querySelector('[type=submit]');busy(b,true);freezeForm(f,true);try{if(!d.image&&!knownPhoto){if(!imageLookupReviewed){$('#entry-error').textContent='Checking product catalogs for the brand and a real package photo first…';imageLookupReviewed=true;let found;try{found=await api('products?'+new URLSearchParams(d.barcode?{barcode:d.barcode}:{q:[d.brand,d.name].filter(Boolean).join(' ').slice(0,100),source:'all'}))}catch{}if(version!==entryVersion||!$('#item-modal').classList.contains('show'))return;if(found?.products.some(p=>p.image)){photoForEntry=true;$('#lookup-source').value='all';openCapture('photo');await searchProducts(d.barcode?{barcode:d.barcode}:{q:[d.brand,d.name].filter(Boolean).join(' ').slice(0,100)},'all');$('#lookup-status').textContent='Review the brand and choose the matching product photo. If no catalog photo matches, return to the item and choose an illustration.';return}}if($('#auto-image').checked){openEntryImages(d,version);return;}}if(version!==entryVersion||!$('#item-modal').classList.contains('show'))return;const r=await api(targetId?'items/'+targetId:'items',targetId?'PUT':'POST',d);await refreshItems();if(r.item)window.PantryModeView?.showItem(r.item);hideModals();goto('inventory');toast(r.merged?'Added to the existing item’s quantity.':d.image?'Item and image saved to your household.':knownPhoto?'Item saved with its matched product photo.':'Item saved. You can add an image later.')}catch(err){showError('#entry-error',err)}finally{busy(b,false);if(version===entryVersion)freezeForm(f,false)}};
$('#entry-delete').onclick=async()=>{if(!account||!editId)return;if(!confirm('Delete this item from your household inventory?'))return;try{await api('items/'+editId,'DELETE');await refreshItems();hideModals();toast('Item removed.')}catch(e){showError('#entry-error',e)}};
document.addEventListener('click',async e=>{const edit=e.target.closest('[data-edit-item]');if(edit){editItem(edit.dataset.editItem);return}const b=e.target.closest('[data-adjust]');if(!b||!account)return;e.preventDefault();e.stopImmediatePropagation();busy(b,true);try{const r=await api('items/'+b.dataset.adjust+'/adjust','POST',{delta:Number(b.dataset.delta)});items=items.map(i=>uid(i)===b.dataset.adjust?r.item:i);localSave()}catch(err){toast(err.message)}finally{busy(b,false)}},true);
function stopCamera(){if(camera)camera.stop();camera=null;const v=$('#barcode-video');if(v.srcObject)v.srcObject.getTracks().forEach(t=>t.stop());v.srcObject=null;v.hidden=true;$('#camera-start').hidden=false;$('#camera-stop').hidden=true}
function openCapture(mode='barcode'){stopCamera();++lookupSequence;if(mode==='photo'){recognitionText='';$('#recognition-labels').innerHTML=''}$('#lookup-create').textContent=photoForEntry?'No suitable photo? Return to item':'No correct match? Create an item';$('#barcode-area').hidden=mode!=='barcode';$('#photo-area').hidden=mode!=='photo';$('#lookup-status').textContent='';$('#lookup-results').innerHTML='';$('#capture-dialog').showModal()}
$('#scan-open').onclick=()=>{photoForEntry=false;adminTarget=null;photoData='';$('#lookup-barcode').value='';$('#lookup-words').value='';openCapture()};$('#add-scan-barcode').onclick=()=>{photoForEntry=false;adminTarget=null;$('#lookup-barcode').value='';$('#lookup-words').value='';hideModals();openCapture()};$('#barcode-option').onclick=()=>{photoForEntry=false;adminTarget=null;hideModals();openCapture()};$('#photo-option').onclick=()=>{photoForEntry=false;adminTarget=null;hideModals();openCapture('photo')};$('#scan-notice').textContent='Use your phone camera to scan a product barcode, or take a product photo.';
$('#capture-barcode').onclick=()=>{stopCamera();$('#barcode-area').hidden=false;$('#photo-area').hidden=true};$('#capture-photo').onclick=()=>{stopCamera();$('#barcode-area').hidden=true;$('#photo-area').hidden=false};$('#camera-stop').onclick=stopCamera;$('#capture-dialog').addEventListener('close',stopCamera);$('#capture-dialog').addEventListener('cancel',stopCamera);
$('#camera-start').onclick=async()=>{busy($('#camera-start'),true);$('#lookup-status').textContent='Opening the rear camera…';try{if(!isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('Camera scanning requires HTTPS and a supported mobile browser. You can use a barcode photo or type the digits.');await script('/vendor/zxing-browser.min.js','ZXingBrowser');const reader=new ZXingBrowser.BrowserMultiFormatReader();$('#barcode-video').hidden=false;camera=await reader.decodeFromConstraints({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false},$('#barcode-video'),(result,error,controls)=>{if(result){controls.stop();stopCamera();$('#lookup-barcode').value=result.getText();searchProducts({barcode:result.getText()},'all')}});$('#camera-start').hidden=true;$('#camera-stop').hidden=false;$('#lookup-status').textContent='Hold the barcode steady and fill most of the frame.'}catch(e){stopCamera();$('#lookup-status').textContent=e.name==='NotAllowedError'?'Camera permission was denied. Allow the camera for this site or use a barcode photo.':e.message}finally{busy($('#camera-start'),false)}};
$('#barcode-photo').onchange=async e=>{if(!e.target.files[0])return;$('#lookup-status').textContent='Reading the barcode photo…';try{await script('/vendor/zxing-browser.min.js','ZXingBrowser');const photo=await shrink(e.target.files[0]),reader=new ZXingBrowser.BrowserMultiFormatReader(),result=await reader.decodeFromImageUrl(photo);$('#lookup-barcode').value=result.getText();await searchProducts({barcode:result.getText()},'all')}catch(e){$('#lookup-status').textContent='No barcode was readable. Try a sharper, tightly framed photo or type the digits.'}};
let matches=[];
async function searchProducts(q,sourceOverride){const sequence=++lookupSequence;stopCamera();if(sourceOverride)$('#lookup-source').value=sourceOverride;$('#lookup-status').textContent=sourceOverride==='all'?'Searching food, household, and product catalogs for the brand and a package photo…':'Searching product catalogs…';$('#lookup-results').innerHTML='';busy($('#lookup-search'),true);try{const d=await api('products?'+new URLSearchParams({...q,source:sourceOverride||$('#lookup-source').value}));if(sequence!==lookupSequence)return;matches=d.products;$('#lookup-status').textContent=(matches.length?`${matches.length} possible ${matches.length===1?'match':'matches'}. Check the brand and package before choosing.`:'No catalog match found. Try better brand or package words, or create the item.')+(d.warnings.length?' Some sources could not respond; retry or enter more product details.':'');$('#lookup-results').innerHTML=matches.map((p,n)=>`<button class="lookup-card" data-match="${n}"><img class="${p.image?'':'photo-fallback'}" src="${esc(imageURL(p.image,p.category))}" alt="${esc(p.name)}" data-product-image data-category="${esc(p.category||'')}"><div><strong>${esc(p.name)}</strong><span>${esc(p.brand||'Brand not listed')} ${p.weight?' · '+esc(p.weight):''}</span><small>${esc(p.image_source)} · ${p.image?'Catalog product photo':'No catalog photo · choose or upload a product photo'}</small><b>Choose this item →</b></div></button>`).join('')}catch(e){showError('#lookup-status',e)}finally{busy($('#lookup-search'),false)}}
$('#barcode-lookup').onsubmit=e=>{e.preventDefault();searchProducts({barcode:$('#lookup-barcode').value.trim()},'all')};$('#lookup-search').onclick=()=>{const q=$('#lookup-words').value.trim();if(q.length<3){$('#lookup-status').textContent='Enter at least three letters from the item or brand.';return}searchProducts({q},photoData?'all':undefined)};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-match]');if(!b)return;const p=matches[Number(b.dataset.match)];if(!p)return;if(adminTarget){try{if(!p.image)throw new Error('This match has no catalog photo. Choose another match or upload a photo.');await api('admin/image','POST',{id:adminTarget,image:p.image,image_source:p.image_source});$('#capture-dialog').close();toast('Product image updated.');adminTarget=null;await loadAdminItems()}catch(err){showError('#lookup-status',err)}return}$('#capture-dialog').close();if(photoForEntry){setEntryImage(p.image,p.image_source);photoForEntry=false}else fillEntry(p)});
$('#lookup-create').onclick=()=>{if(photoForEntry){photoForEntry=false;$('#capture-dialog').close();return}adminTarget=null;$('#capture-dialog').close();openAdd();$('#item-form').elements.name.value=$('#lookup-words').value.trim();$('#item-form').elements.barcode.value=$('#lookup-barcode').value.trim();$('#entry-use-camera-photo').hidden=!photoData};
for(const id of ['#hero-add','#inventory-add','#location-add'])$(id).onclick=()=>{photoData='';openAdd()};
$('#entry-find-photo').onclick=()=>{imageLookupReviewed=true;adminTarget=null;photoForEntry=true;openCapture('photo');$('#lookup-words').value=[$('#item-form').elements.brand.value,$('#item-form').elements.name.value].filter(Boolean).join(' ').slice(0,100);if($('#lookup-words').value.length>=3)searchProducts({q:$('#lookup-words').value},'all')};
$('#recognition-photo').onchange=async e=>{if(!e.target.files[0])return;recognitionText='';try{photoData=await shrink(e.target.files[0]);$('#recognition-preview').src=photoData;$('#recognition-preview').hidden=false;$('#lookup-status').textContent='Photo ready. Reading package text and looking for the brand first…';await readLabel()}catch(err){showError('#lookup-status',err)}};
async function readLabel(){if(!photoData){$('#lookup-status').textContent='Choose a photo first.';return}busy($('#read-label'),true);busy($('#recognize-object'),true);busy($('#recognition-photo'),true);let worker;try{await script('/vendor/tesseract.min.js','Tesseract');$('#lookup-status').textContent='Reading the package text on your device…';worker=await Tesseract.createWorker('eng',1,{logger:m=>{if(m.status==='recognizing text')$('#lookup-status').textContent='Reading label… '+Math.round(m.progress*100)+'%'}});const r=await worker.recognize(photoData);const lines=(r.data.confidence<45?[]:r.data.text.split('\n')).map(s=>s.replace(/[^a-zA-Z0-9 '&-]/g,' ').replace(/\s+/g,' ').trim()).filter(s=>s.length>3);recognitionText=lines.slice(0,3).join(' ').slice(0,100);$('#lookup-words').value=recognitionText;if(recognitionText.length>=3){$('#lookup-source').value='all';await searchProducts({q:recognitionText},'all');$('#lookup-status').textContent=matches.length?'Package text found possible products. Confirm the brand and package photo before adding one.':'Package text was searched across catalogs, but no match appeared. Improve the brand or product words, or use object recognition.'}else $('#lookup-status').textContent='No confident package text found. Try object recognition or enter the brand and product name.'}catch(e){$('#lookup-status').textContent='Package text could not be searched. Try object recognition or enter the brand and product name.'}finally{if(worker)await worker.terminate();busy($('#read-label'),false);busy($('#recognize-object'),false);busy($('#recognition-photo'),false)}}
$('#read-label').onclick=readLabel;
let classifier;
const productLabels=['apple', 'banana', 'orange', 'lemon', 'tomato', 'potato', 'onion', 'carrot', 'leafy greens', 'berries', 'grapes', 'bread', 'cereal', 'oats', 'rice', 'pasta', 'flour', 'sugar', 'salt', 'coffee', 'tea', 'chocolate', 'peanut butter', 'hazelnut spread', 'ketchup', 'canned beans', 'canned tomatoes', 'cooking oil', 'milk', 'cheese', 'yogurt', 'eggs', 'butter', 'chicken', 'beef', 'fish', 'frozen peas', 'frozen food', 'bottled water', 'juice', 'soda', 'soup', 'chips', 'crackers', 'cookies', 'dish soap', 'laundry detergent', 'cleaning spray', 'paper towels', 'toilet paper', 'shampoo', 'toothpaste', 'lotion', 'battery', 'light bulb', 'hand tool', 'electronic device', 'jar', 'bottle', 'can', 'cardboard package'];
$('#recognize-object').onclick=async()=>{if(!photoData){$('#lookup-status').textContent='Choose an item photo first.';return}busy($('#recognize-object'),true);busy($('#read-label'),true);busy($('#recognition-photo'),true);try{$('#lookup-status').textContent='Loading the free recognition model on your device. The first download can take a moment…';if(!classifier){const t=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');t.env.backends.onnx.wasm.numThreads=1;t.env.localModelPath='/models/';t.env.allowLocalModels=true;t.env.allowRemoteModels=false;classifier=await t.pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{device:'wasm',dtype:'q8'})}const r=(await classifier(photoData,productLabels)).slice(0,5);$('#recognition-labels').innerHTML=r.map((p,n)=>`<button class="chip" data-recognized="${esc(p.label.split(',')[0])}">${esc(p.label.split(',')[0])} · ${Math.round(p.score*100)}%</button>`).join('');$('#lookup-status').textContent='Possible item types. Scores compare these suggestions; they do not verify a brand or package. Choose a label to search, or enter better words.'}catch(e){console.warn('Object recognition unavailable',e);$('#lookup-status').textContent='Object recognition could not load on this device. Package-text reading and manual product search are still available.'}finally{busy($('#recognize-object'),false);busy($('#read-label'),false);busy($('#recognition-photo'),false)}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-recognized]');if(b){const recognized=b.dataset.recognized,words=[recognitionText,recognized].filter(Boolean).join(' ').slice(0,100);$('#lookup-words').value=words;searchProducts({q:words},'all')}});
$('#account-control').onclick=()=>{if(!account){openAccount();return}goto('my-dashboard');loadSources();loadSettings();renderPersonalRecipes()};$('#account-dashboard').onclick=()=>{$('#account-dialog').close();goto('my-dashboard');loadSources();loadSettings();renderPersonalRecipes()};$('#account-switch').onclick=openSignup;$('#signup-login').onclick=openAccount;$$('[data-dialog-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
 const profileFields=['display_name','diet','allergens','servings','max_time'];
 function formProfile(form){
  const data=new FormData(form);
  return Object.fromEntries([...profileFields.map(field=>[field,data.get(field)||'']),
   ['recipe_services',data.getAll('recipe_services')]]);
 }
 function providerChoices(host,providers,selected=[]){
  const sorted=[...providers].sort((a,b)=>Number(b.bulk_export)-Number(a.bulk_export)||a.name.localeCompare(b.name));
  const id=host.id;
  host.innerHTML=`<div class="service-picker-toolbar">
    <label for="${id}-search">Find a service</label><input id="${id}-search" type="search" placeholder="Search recipe services">
    <span class="service-picker-count" aria-live="polite"></span>
   </div><div class="service-picker-options">${sorted.map(provider=>`
    <label class="service-choice" data-service="${esc(provider.id)}">
     <input type="checkbox" name="recipe_services" value="${esc(provider.id)}" aria-labelledby="${id}-${esc(provider.id)}-name" aria-describedby="${id}-${esc(provider.id)}-method" ${selected.includes(provider.id)?'checked':''}>
     <span><strong id="${id}-${esc(provider.id)}-name">${esc(provider.name)}</strong><small id="${id}-${esc(provider.id)}-method">${provider.bulk_export?'Library export':provider.id==='other'?'File, link or paste':'Recipe link or paste'}</small></span>
    </label>`).join('')}</div>
   <p class="service-picker-empty" hidden>No services match your search.</p>
   <button class="link-button service-picker-more" type="button" aria-expanded="false">Show all services</button>
   <div class="service-picker-help" hidden></div>`;
  const search=host.querySelector('input[type=search]'),more=host.querySelector('.service-picker-more');
  const rows=[...host.querySelectorAll('.service-choice')],help=host.querySelector('.service-picker-help');
  let expanded=false;
  function update(){
   const query=search.value.trim().toLowerCase();
   const chosen=rows.filter(row=>row.firstElementChild.checked);
   const choices=new Set(chosen.map(row=>row.dataset.service));
   rows.forEach((row,index)=>{
    row.hidden=query?!sorted[index].name.toLowerCase().includes(query):!expanded&&index>=3&&!choices.has(row.dataset.service);
   });
   host.querySelector('.service-picker-count').textContent=chosen.length?chosen.length+' selected':'Optional';
   host.querySelector('.service-picker-empty').hidden=rows.some(row=>!row.hidden);
   more.hidden=!!query||rows.length<=3;
   more.textContent=expanded?'Show fewer services':'Show all services';
   more.setAttribute('aria-expanded',String(expanded));
   const exports=sorted.filter(provider=>choices.has(provider.id)&&provider.bulk_export&&provider.help);
   help.hidden=!exports.length;
   help.innerHTML=exports.map(provider=>`<p><strong>${esc(provider.name)}</strong> <a href="${esc(provider.help)}" target="_blank" rel="noopener">How to export your library</a></p>`).join('');
  }
  search.addEventListener('input',update);
  host.querySelector('.service-picker-options').addEventListener('change',update);
  more.addEventListener('click',()=>{expanded=!expanded;update()});
  update();
 }
 async function openSignup(){
  if(account)return;
  if($('#account-dialog').open)$('#account-dialog').close();
  goto('new-user');
  $('#page-title').textContent=setup?'Set up your administrator account':'Create your PantriPortal account';
  $('#page-sub').textContent='Set up your account and bring your recipes with you.';
  $('#new-user-form').elements.display_name.focus();
  const services=$('#signup-recipe-services');
  if(services.querySelector('input'))return;
  try{providerChoices(services,(await api('signup/recipe-services')).providers)}
  catch(error){services.textContent='Recipe services could not load. You can choose them after signing in.'}
 }
 $('#new-user-form').onsubmit=async e=>{
  e.preventDefault();
  const form=e.target,button=form.querySelector('button[type=submit]'),status=$('#signup-status');
  const data=Object.fromEntries(new FormData(form));
  if(!data.display_name.trim()){status.textContent='Enter your full name.';return}
  if(data.password!==data.confirmation){status.textContent='The passwords do not match.';return}
  busy(button,true);status.textContent='';
  try{
   const result=await api('register','POST',{name:data.name.trim(),email:data.email.trim(),password:data.password,
    join_code:data.join_code.trim(),setup,profile:formProfile(form)});
   status.textContent=result.message;
   form.elements.password.value='';form.elements.confirmation.value='';
  }catch(error){status.textContent=error.message}
  finally{busy(button,false)}
 };
 $('#account-form').onsubmit=async e=>{
  e.preventDefault();busy($('#account-submit'),true);$('#account-error').textContent='';
  try{
   captureLegacy();
   const importItems=$('#import-local').checked?JSON.parse(JSON.stringify(items)):null;
   const data=Object.fromEntries(new FormData(e.target));
   data.name=data.name.trim();
   const user=await api('login','POST',data);
   account=user;csrf=user.csrf;setup='';
   Object.assign(account,await api('me'));
   let importError='';
   if(importItems?.length){try{await api('import','POST',{items:importItems})}catch(err){importError='Signed in, but the browser inventory was not imported: '+err.message}}
   await refreshItems();await loadRecipes();await loadSources();await loadSettings();
   $('#account-transfer-status').textContent=importError;
   updateAccount();
   if(!importError)$('#account-dialog').close();
   e.target.reset();
   if(recipeOnboarding||$('.section.active')?.id==='new-user'){
    recipeOnboarding=false;
    goto('my-dashboard');$('#recipe-source-search').focus();
   }
   toast('Welcome back.');
  }catch(err){showError('#account-error',err)}
  finally{busy($('#account-submit'),false)}
 };

let recoveryToken='';
 const recoveryDialog=$('#recovery-dialog');
 function openRecovery(mode,token=''){
  recoveryToken=token;
  for(const form of recoveryDialog.querySelectorAll('form')){
   form.reset();form.hidden=form.id!=='recovery-'+mode;
  }
  $('#recovery-title').textContent={signup:'Verify your new account',forgot:'Forgot password',reset:'Choose a new password',verify:'Verify recovery email',enroll:'Recovery email'}[mode];
  $('#recovery-status').textContent='';
  $('#recovery-done').hidden=true;
  if($('#account-dialog').open)$('#account-dialog').close();
  if(!recoveryDialog.open)recoveryDialog.showModal();
 }
 function recoveryLink(){
  if(location.hash==='#recipe-onboarding'){
   history.replaceState(null,'','/');
   if(recoveryDialog.open)recoveryDialog.close();
   recipeOnboarding=true;
   if(account){recipeOnboarding=false;goto('my-dashboard');$('#recipe-source-search').focus()}
   else if(!$('#account-dialog').open)openAccount();
   return;
  }
  const match=location.hash.match(/^#(reset|verify|signup)-account=([A-Za-z0-9_-]{43})$/);
  if(match){history.replaceState(null,'',location.pathname+location.search);openRecovery(match[1],match[2]);return}
  if(location.hash==='#forgot-password'){history.replaceState(null,'',location.pathname+location.search);openRecovery('forgot')}
 }
 $('#forgot-password').onclick=e=>{e.preventDefault();const name=$('#account-form').elements.name.value;openRecovery('forgot');$('#recovery-forgot').elements.name.value=name};
 $('#my-dashboard .panel').insertAdjacentHTML('afterbegin','<button type="button" class="secondary" id="manage-recovery">Manage recovery email</button>');
 $('#manage-recovery').onclick=async()=>{
  openRecovery('enroll');const form=$('#recovery-enroll'),button=form.querySelector('button');
  button.disabled=true;$('#recovery-email').textContent='';
  try{
   const result=await api('account/recovery');
   $('#recovery-email').textContent=result.email?'Verified address: '+result.email:'Add an email address to recover your account.';
   button.disabled=!result.mail_configured;
   if(!result.mail_configured)$('#recovery-status').textContent='Email delivery is unavailable. Contact support.';
  }catch(error){showError('#recovery-status',error)}
 };
 for(const form of recoveryDialog.querySelectorAll('form')){
  form.onsubmit=async e=>{
   e.preventDefault();
   const mode=form.id.replace('recovery-',''),data=Object.fromEntries(new FormData(form)),button=form.querySelector('button');
   if(mode==='reset'&&data.password!==data.confirmation){$('#recovery-status').textContent='The passwords do not match.';return}
   delete data.confirmation;
   if(['reset','verify','signup'].includes(mode))data.token=recoveryToken;
   busy(button,true);$('#recovery-status').textContent='';
   try{
    const result=await api('account/'+(mode==='enroll'?'recovery':mode),'POST',data);
    if(!recoveryDialog.open||form.hidden)return;
    form.reset();form.hidden=true;recoveryToken='';
    $('#recovery-status').textContent=result.message;
    const done=$('#recovery-done');
   done.href=mode==='signup'&&!result.pending_approval?'#recipe-onboarding':'/';
   done.textContent=mode==='signup'&&!result.pending_approval?'Log in and import recipes':'Return to PantriPortal';
   done.hidden=false;
   }catch(error){showError('#recovery-status',error)}
   finally{busy(button,false)}
  };
 }
 recoveryDialog.addEventListener('close',()=>{recoveryToken='';for(const form of recoveryDialog.querySelectorAll('form'))form.reset()});
 window.addEventListener('hashchange',recoveryLink);recoveryLink();
 $('#account-refresh').onclick=async()=>{try{await refreshItems();$('#account-dialog').close();toast('Inventory refreshed.')}catch(e){toast(e.message)}};
function resetAfterLogout(notifyTabs){
 if(leavingAccount)return;
 leavingAccount=true;
 account=null;csrf='';items=[];
 stopCamera();
 document.documentElement.style.visibility='hidden';
 try{
  for(const key of [localKey,'pp-items-owner','pp-mode','pp-home-sections'])localStorage.removeItem(key);
  if(notifyTabs){
   localStorage.setItem(logoutNotice,String(Date.now()));
   localStorage.removeItem(logoutNotice);
  }
 }catch{}
 try{sessionStorage.removeItem('pp-move-result')}catch{}
 location.replace('/');
}
async function logout(){
 if(logoutPending||leavingAccount)return;
 logoutPending=true;
 try{
  await api('logout','POST',{});
  resetAfterLogout(true);
 }catch(error){
  if(!leavingAccount)toast(error.message);
 }finally{logoutPending=false}
}
$('#account-logout').onclick=logout;
window.addEventListener('storage',event=>{
 if(event.key===logoutNotice&&event.newValue)resetAfterLogout(false);
});
window.addEventListener('pagehide',event=>{
 if(account&&event.persisted)document.documentElement.style.visibility='hidden';
});
window.addEventListener('pageshow',event=>{
 if(event.persisted&&account)location.reload();
});

$('#export-inventory').onclick=()=>{const b=new Blob([JSON.stringify(items,null,2)],{type:'application/json'}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download='pantry-portal-inventory.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('#photo-review').onclick=()=>{const missing=modeItems().find(i=>!i.image);if(!missing){toast('All entries have an image. Administrators can also check for broken image links.');return}editItem(uid(missing));$('#entry-error').textContent='This entry needs a product photo. Find its exact product image or upload your own.'};
 $('#household-nav').onclick=()=>{if(!account)return;goto('household');loadHousehold()};
 $('#my-dashboard-nav').onclick=async()=>{if(!account){openAccount();return}goto('my-dashboard');await loadSources();await loadSettings();renderPersonalRecipes()};$('#recipe-source-search').oninput=e=>renderSources(e.target.value);
 async function loadHousehold(){try{const h=await api('home');$('#home-name').textContent=h.name;$('#home-invite').hidden=!h.join_code;$('#home-invite').textContent=h.join_code?'Household invite code: '+h.join_code+' · New members enter this code at sign-up, then wait for your approval.':'';$('#home-members').innerHTML=h.members.map(m=>`<div class="account-row"><span><strong>${esc(m.name)}</strong> · ${m.home_role==='admin'?'Household admin':m.approved?'Member':'Waiting for approval'}</span>${!m.approved&&h.home_role==='admin'?`<span><button class="primary" data-home-approve="${esc(m.id)}">Approve</button> <button class="secondary" data-home-deny="${esc(m.id)}">Deny</button></span>`:''}</div>`).join('')||'<p>No household members yet.</p>';$('#home-activity').innerHTML=h.activity.map(a=>`<div class="account-row"><span><strong>${esc(a.actor)}</strong> ${esc(a.action.replaceAll('_',' '))} · ${esc(a.detail)}</span><small>${new Date(a.created*1000).toLocaleString()}</small></div>`).join('')||'<p>No household activity recorded yet.</p>';$('#home-status').textContent=''}catch(e){showError('#home-status',e)}}
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-home-approve],[data-home-deny]');if(!b)return;busy(b,true);try{await api('home/approve','POST',{id:b.dataset.homeApprove||b.dataset.homeDeny,action:b.dataset.homeApprove?'approve':'deny'});await loadHousehold();toast(b.dataset.homeApprove?'Member approved.':'Request denied.')}catch(err){showError('#home-status',err)}finally{busy(b,false)}});
 async function loadLocations(){if(!account){window.PantryCustomLocations=[];$('#custom-location-list').innerHTML='<p class="fine-print">Sign in to manage household locations. Default locations are always available.</p>';render();return}try{window.PantryCustomLocations=(await api('locations')).locations;$('#custom-location-list').innerHTML=window.PantryCustomLocations.length?'<h4>Your added locations</h4>'+window.PantryCustomLocations.map(l=>`<div class="account-row"><span><strong>${esc(l.name)}</strong> · ${l.mode==='kitchen'?'Kitchen':'Home inventory'} · ${l.items} ${l.items===1?'item':'items'}</span><button class="secondary" data-remove-location="${esc(l.mode)}" data-location-name="${esc(l.name)}" ${l.items?'disabled title="Move items out of this location before removing it"':''}>Remove</button></div>`).join(''):'<p class="fine-print">No added locations yet. Built-in locations remain available in both inventories.</p>';render()}catch(e){showError('#location-status',e)}}
 window.PantryRefreshLocations=loadLocations;
 function openRecipeFromHash(){const m=location.hash.match(/^#recipe\/(.+)$/);if(m)window.PantryOpenRecipe?.(decodeURIComponent(m[1]),false)}
 const recipeExportGuide={
  pepperplate:['Export your Pepperplate library','Sign in on Pepperplate, then open My Account → Export Recipes and choose Export Recipe Data. Save the ZIP file.'],
  paprika:['Export your Paprika library','In Paprika, open Export Recipes in Settings (mobile) or File → Export (desktop). Select All Recipes and the Paprika Recipe Format.'],
  cookbook:['Export your CookBook library','Open CookBook, then go to Settings → Backup / Export recipes. Choose CookBook format and save the ZIP file.']
 };
 let recipeImportMethod='link',savedRecipePage='';
 function updateRecipeGuide(method=recipeImportMethod){
  recipeImportMethod=method;
  $('#recipe-import-fallback').hidden=true;
  $('#recipe-import-saved-page').hidden=true;
  const provider=recipeProviders.find(p=>p.id===$('#recipe-provider').value);
  const name=provider?.id&&provider.id!=='other'?provider.name:'your recipe service';
  const archive=provider&&recipeExportGuide[provider.id];
  let title,description;
  if(method==='bulk'){
   title='Copy the links you want to import';
   description='Use links to individual public recipes. For a list from several sites, choose Other service or website.';
  }else if(method==='file'){
   if(savedRecipePage){
    title='Save the recipe page as HTML';
    description='Open the recipe in your browser. Choose Save Page As in the browser menu, select Webpage, HTML only, and save the .html file.';
   }else [title,description]=archive||['Get an export or save a recipe page',`Open ${name} and download a recipe export if available. You can also open an individual recipe and use your browser’s Save Page As menu to save it as HTML.`];
  }else if(method==='paste'){
   title='Copy the recipe text';
   description=provider?.id==='anylist'
    ?'Open a recipe in AnyList, choose Email, Print & AirDrop, then Send Recipe. Copy the recipe text from the message.'
    :`Open the recipe on ${name} and copy the title, ingredients, and directions.`;
  }else{
   title='Copy a public recipe link';
   description=provider?.id==='anylist'
    ?'Open the recipe in AnyList and choose Send Recipe Link to copy its original source link.'
    :`Open a public recipe on ${name} and copy its address from the browser.`;
  }
  $('#recipe-guide-step').innerHTML=`<strong>${esc(title)}</strong><p>${esc(description)}</p>`;
  const openingSavedPage=method==='file'&&savedRecipePage;
  const help=method==='file'?provider?.help:provider?.id==='anylist'?'https://help.anylist.com/articles/send-recipe/':null;
  $('#recipe-guide-links').innerHTML=[
   openingSavedPage?`<a href="${esc(savedRecipePage)}" target="_blank" rel="noopener">Open the original recipe ↗</a>`:
   provider?.url?`<a href="${esc(provider.url)}" target="_blank" rel="noopener">Open ${esc(provider.name)} ↗</a>`:'',
   help?`<a href="${esc(help)}" target="_blank" rel="noopener">Official instructions ↗</a>`:''
  ].join('');
  $('#recipe-guide-return').textContent=method==='bulk'?'Paste your list of recipe links':method==='file'?'Upload the saved file':method==='paste'?'Paste and save the recipe':'Paste and import the link';
  $('#recipe-guide-return-text').textContent=method==='bulk'?'Paste one link per line, up to 30. Each link gets its own result.':method==='file'?'Return to this tab and choose the downloaded file.':method==='paste'?'Enter the title, ingredients, a blank line, then the cooking steps.':'Return to this tab and paste the recipe address.';
  for(const choice of ['file','link','bulk','paste']){
   $(`#recipe-guide-${choice}`).hidden=choice!==method;
   $(`[data-recipe-method="${choice}"]`).setAttribute('aria-pressed',String(choice===method));
  }
 }
 function chooseRecipeProvider(method){
  savedRecipePage='';
  const provider=recipeProviders.find(p=>p.id===$('#recipe-provider').value);
  updateRecipeGuide(method||(provider?.bulk_export?'file':['anylist','copyme','recipekeeper','traderjoes'].includes(provider?.id)?'paste':'link'));
  $('#recipe-import-status').textContent='';
  $('#recipe-import-library').hidden=true;
 }
 for(const button of $$('[data-recipe-method]'))button.onclick=()=>{
  updateRecipeGuide(button.dataset.recipeMethod);
  $('#recipe-import-status').textContent='';
  $('#recipe-import-library').hidden=true;
 };
 $('#recipe-provider').onchange=()=>chooseRecipeProvider();
 $('#recipe-import-saved-page').onclick=()=>{
  updateRecipeGuide('file');$('#recipe-import-status').textContent='';$('#recipe-guide-links a')?.focus();
 };
 $('#recipe-import-fallback').onclick=()=>{
  updateRecipeGuide('paste');$('#recipe-import-status').textContent='';$('#recipe-paste-text').focus();
 };
 $('#recipe-import-library').onclick=()=>{
  goto('my-dashboard');
  $('#personal-recipe-heading').focus();
 };
 updateRecipeGuide();
 async function loadSources(){if(!account)return;try{const d=await api('recipe-sources');recipeProviders=d.providers;recipeSearchProviders=d.providers;renderRecipeList();renderPersonalRecipes();const select=$('#recipe-provider'),chosen=select.value;select.innerHTML=d.providers.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');select.value=d.providers.some(p=>p.id===chosen)?chosen:'other';updateRecipeGuide();renderSources($('#recipe-source-search').value)}catch(e){showError('#source-status',e)}}
 function renderSources(filter=''){const query=filter.trim().toLocaleLowerCase();const preferred=new Set(window.PantryUserSettings?.recipe_services||[]);
  const visible=recipeProviders.filter(p=>!query||(p.name+' '+p.method+' '+p.note).toLocaleLowerCase().includes(query))
   .sort((a,b)=>Number(preferred.has(b.id))-Number(preferred.has(a.id)));$('#recipe-source-cards').innerHTML=visible.map(p=>`<article class="source-card"><div class="source-card-head"><div><h4>${esc(p.name)}</h4><span class="source-status ${p.connected?'source-imported':''}">${p.connected?'Import history saved':preferred.has(p.id)?'Preferred service':'Import available'}</span></div><div>${p.url?`<a href="${esc(p.url)}" target="_blank" rel="noopener">Visit service ↗</a>`:''} ${p.help?`<a href="${esc(p.help)}" target="_blank" rel="noopener">Export help ↗</a>`:''}</div></div><p><strong>${esc(p.method)}.</strong> ${esc(p.note)}</p><div class="source-card-foot">${p.connected?`${p.recipe_count||0} recipes added · ${p.last_import?'Last import '+new Date(p.last_import*1000).toLocaleDateString():'No date recorded'}`:'No imports recorded yet'}<button class="secondary" data-source-import="${esc(p.id)}">Start guided import</button>${p.connected?`<button class="link-button" data-source-remove="${esc(p.id)}">Clear history</button>`:''}</div></article>`).join('')||'<p>No services match that search.</p>'}
 function renderPersonalRecipes(){const library=(window.PantryImportedRecipes||[]).filter(r=>r.owner===account?.name||r.visibility==='personal');const rows=filterRecipes('personal-recipe-filter',library);$('#personal-recipe-list').innerHTML=rows.length?rows.map(r=>`<div class="account-row"><span><strong>${esc(r.name)}</strong> ${recipeSourceMark(r)} · ${r.visibility==='personal'?'Private':'Shared with household'}</span>${r.guided?`<button class="secondary" data-edit-guided="${esc(r.id)}">Edit recipe</button>`:''}<button class="secondary" data-plan-recipe="${esc(r.id)}">Plan meal</button><button class="secondary" data-recipe-remove="${esc(r.id)}">Remove</button></div>`).join(''):library.length?'<p class="empty">No recipes match your search and source filters.</p>':'<p class="empty">Your saved recipes will appear here.</p>'}
 mountRecipeFilters('personal-recipe-filter',renderPersonalRecipes);
 async function loadSettings(){if(!account)return;try{const d=await api('settings');window.PantryUserSettings=d.settings||{};const form=$('#user-settings-form');for(const key of profileFields)form.elements[key].value=d.settings[key]||'';
  providerChoices($('#profile-recipe-services'),recipeProviders,d.settings.recipe_services||[]);
  renderSources($('#recipe-source-search').value)}catch(e){showError('#settings-status',e)}}
 $('#user-settings-form').onsubmit=async e=>{e.preventDefault();if(!ensureAccount())return;const settings=formProfile(e.target);try{const result=await api('settings','PUT',{settings});$('#settings-status').textContent='Saved to your account.';window.PantryUserSettings=result.settings;render();renderSources($('#recipe-source-search').value)}catch(err){showError('#settings-status',err)}};
 function openRecipeImport(provider,method){
  const select=$('#recipe-provider');
  select.value=[...select.options].some(option=>option.value===provider)?provider:'other';
  $('#recipe-share-home').checked=false;
  if(activeMode==='home')$('.mode-switch [data-mode=kitchen]').click();
  goto('recipes');
  chooseRecipeProvider(method);
  const field={link:'#recipe-url',bulk:'#recipe-bulk-urls',paste:'#recipe-paste-text'}[method];
  $(field||'#recipe-import-title').focus();
 }
 document.addEventListener('click',async e=>{const source=e.target.closest('[data-source-import]');
  if(source){openRecipeImport(source.dataset.sourceImport,source.dataset.sourceMethod);return}
  const removeSource=e.target.closest('[data-source-remove]');if(removeSource){const provider=removeSource.dataset.sourceRemove;try{await api('recipe-sources?provider='+encodeURIComponent(provider),'DELETE');await loadSources();toast('Source removed. Imported recipes remain in your library.')}catch(err){showError('#source-status',err)}return}const removeRecipe=e.target.closest('[data-recipe-remove]');if(removeRecipe){if(!confirm('Remove this recipe from PantriPortal?'))return;try{await api('recipes/'+encodeURIComponent(removeRecipe.dataset.recipeRemove),'DELETE');await loadRecipes();await loadSources();renderPersonalRecipes();toast('Recipe removed.')}catch(err){toast(err.message)}}});
 async function loadRecipes(){if(!account){window.PantryImportedRecipes=[];render();openRecipeFromHash();return}try{window.PantryImportedRecipes=(await api('recipes')).recipes;render();renderPersonalRecipes();openRecipeFromHash()}catch(e){$('#recipe-import-status').textContent=e.message}}
 window.PantryRequestRecipeImage=async function(id,onUpdate){if(!account)return;try{const request=await api('recipes/'+encodeURIComponent(id)+'/image','POST',{});if(request.image){const recipe=window.PantryImportedRecipes.find(r=>r.id===id);if(recipe){recipe.image=request.image;recipe.image_generated=request.image_generated;render()}onUpdate?.(request.image,'Dish image ready.');return}onUpdate?.('',"Creating a finished-dish image locally. This can take a little while…");for(let attempt=0;attempt<150;attempt++){await new Promise(resolve=>setTimeout(resolve,2000));const job=await api('recipes/image-job?job='+encodeURIComponent(request.job));if(job.state==='complete'){const recipe=window.PantryImportedRecipes.find(r=>r.id===id),image=job.result?.image||recipe?.image||'';if(recipe&&image){recipe.image=image;recipe.image_generated=true;render()}onUpdate?.(image,'Dish image ready.');return}if(job.state==='failed')throw new Error((job.code?'['+job.code+'] Reference '+job.reference+' · ':'')+(job.error||'The dish image could not be created.'))}onUpdate?.('',"The image is still being created. Reopen this recipe in a moment to check again.")}catch(e){onUpdate?.('',e.message||'Dish image could not be created right now.')}};
 $('#location-form').onsubmit=async e=>{e.preventDefault();if(!ensureAccount())return;const b=e.target.querySelector('[type=submit]'),status=$('#location-status');busy(b,true);status.textContent='';try{await api('locations','POST',{name:$('#location-name').value.trim(),mode:$('#location-mode').value});$('#location-name').value='';await loadLocations();toast('Storage location added for your household.')}catch(err){showError('#location-status',err)}finally{busy(b,false)}};
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-remove-location]');if(!b)return;busy(b,true);const query=new URLSearchParams({mode:b.dataset.removeLocation,name:b.dataset.locationName});try{await api('locations?'+query,'DELETE');await loadLocations();toast('Storage location removed.')}catch(err){showError('#location-status',err);await loadLocations()}finally{busy(b,false)}});
 $('#refresh-recipes').onclick=async()=>{await loadRecipes();toast('Recipe matches refreshed from your household stock.')};
 function normalizeRecipeURL(value){
  const url=new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value)?value:'https://'+value);
  if(url.protocol==='http:')url.protocol='https:';
  if(url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.'))throw new Error();
  url.hash='';
  if(url.href.length>1500)throw new Error();
  return url;
 }
 let stopBulkImport=false;
 $('#recipe-bulk-stop').onclick=()=>{
  stopBulkImport=true;
  $('#recipe-bulk-stop').disabled=true;
  $('#recipe-import-status').textContent='Stopping after the current link…';
 };
 $('#recipe-guide-bulk').onsubmit=async event=>{
  event.preventDefault();
  if(!ensureAccount())return;
  const button=$('#recipe-bulk-submit'),stop=$('#recipe-bulk-stop'),input=$('#recipe-bulk-urls');
  const status=$('#recipe-import-status'),results=$('#recipe-bulk-results');
  if(button.disabled)return;
  const entries=input.value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  results.replaceChildren();results.hidden=true;$('#recipe-import-library').hidden=true;
  if(!entries.length||entries.length>30){status.textContent='Paste between 1 and 30 recipe links, one per line.';input.focus();return}
  const provider=$('#recipe-provider').value,visibility=$('#recipe-share-home').checked?'household':'personal';
  const seen=new Set(),blocked=new Set(),failed=[];
  let added=0,skipped=0,processed=0;
  stopBulkImport=false;busy(button,true);busy(input,true);stop.hidden=false;stop.disabled=false;
  for(const control of $$('[data-recipe-method], #recipe-provider, #recipe-share-home'))busy(control,true);
  try{
   for(const value of entries){
    if(stopBulkImport||leavingAccount)break;
    processed++;
    status.textContent=`Processing link ${processed} of ${entries.length}…`;
    let url,message;
    try{url=normalizeRecipeURL(value)}
    catch{message='Invalid recipe link.';failed.push(value)}
    if(url){
     if(seen.has(url.href)){message='Repeated in this list.';skipped++}
     else if(blocked.has(url.hostname)){message='Skipped because this site blocked an earlier link.';failed.push(url.href)}
     else{
      seen.add(url.href);
      try{
       const result=await api('recipes/import-url','POST',{url:url.href,provider,visibility,skip_existing:true});
       if(result.duplicate){message= 'Already in your library.';skipped++}
       else{message='Saved '+result.recipe.name+'.';added++}
      }catch(error){
       if(error.code==='PP-RECIPE-BLOCKED')blocked.add(url.hostname);
       message=error.message;failed.push(url.href);
      }
     }
    }
    const row=document.createElement('li');
    const label=document.createElement('strong');
    label.textContent=url?.href||value;row.append(label,document.createTextNode(message));
    results.append(row);results.hidden=false;
   }
   if(leavingAccount)return;
   input.value=[...failed,...entries.slice(processed)].join('\n');
   if(added){await loadRecipes();await loadSources()}
   $('#recipe-import-library').hidden=!(added||skipped);
   const remaining=entries.length-processed;
   status.textContent=`${added} saved. ${skipped} already present or repeated. ${failed.length} failed.`+(remaining?` ${remaining} left unprocessed.`:'');
  }finally{
   busy(button,false);busy(input,false);stop.hidden=true;
   for(const control of $$('[data-recipe-method], #recipe-provider, #recipe-share-home'))busy(control,false);
  }
 };
 $('#recipe-guide-link').onsubmit=async event=>{
  event.preventDefault();
  if(!ensureAccount())return;
  const input=$('#recipe-url'),status=$('#recipe-import-status'),button=$('#recipe-import-url');
  const value=input.value.trim();
  if(!value){status.textContent='Paste a public recipe link first.';input.focus();return}
  let url;
  try{url=normalizeRecipeURL(value)
  }catch{
   status.textContent='Enter the address of an individual public recipe page.';
   input.focus();return;
  }
  savedRecipePage='';
  busy(button,true);$('#recipe-import-library').hidden=true;$('#recipe-import-fallback').hidden=true;$('#recipe-import-saved-page').hidden=true;
  status.textContent='Reading the public recipe page…';
  const provider=$('#recipe-provider').value,visibility=$('#recipe-share-home').checked?'household':'personal';
  try{
   const result=await api('recipes/import-url','POST',{url:url.href,provider,visibility});
   input.value='';await loadRecipes();await loadSources();
   status.textContent='Added “'+result.recipe.name+'” to your '+(visibility==='personal'?'private':'household')+' recipe library.';
   $('#recipe-import-library').hidden=false;
  }catch(error){
   status.textContent=error.message;
   if(recipeImportMethod==='link'&&provider===$('#recipe-provider').value){
    savedRecipePage=url.href;
    $('#recipe-import-fallback').hidden=false;
    $('#recipe-import-saved-page').hidden=false;
   }
  }finally{busy(button,false)}
 };

 function parseCSV(text){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c}else if(c==='"')quoted=true;else if(c===','){row.push(cell);cell=''}else if(c==='\n'){row.push(cell);rows.push(row);row=[];cell=''}else if(c!=='\r')cell+=c}if(cell||row.length){row.push(cell);rows.push(row)}if(rows.length<2)return[];const headers=rows.shift().map(x=>x.trim().toLowerCase());return rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]||'']))).map(r=>({name:r.name||r.title||r.recipename||r['recipe name'],ingredients:r.ingredients||r.ingredient||r['recipe ingredients'],instructions:r.instructions||r.directions||r.method,url:r.url||r.source_url,source:r.source||r.website||'Recipe file',image:r.image||r.image_url||r.recipe_image||r.photo,totalTime:r.total_time||r.totaltime||r['total time'],prepTime:r.prep_time||r.preptime||r['prep time'],cookTime:r.cook_time||r.cooktime||r['cook time'],yield:r.yield||r.servings,category:r.category||r.recipe_category,cuisine:r.cuisine||r.recipe_cuisine,author:r.author,keywords:r.keywords,rating:r.rating||r.rating_value,ratingCount:r.rating_count||r.review_count}))}
 $('#recipe-file').onchange=async e=>{
  const input=e.target,file=input.files[0];
  if(!file)return;
  if(!ensureAccount()){input.value='';return}
  const status=$('#recipe-import-status'),provider=$('#recipe-provider').value;
  const visibility=$('#recipe-share-home').checked?'household':'personal';
  busy(input,true);
  $('#recipe-import-library').hidden=true;
  status.textContent='Importing '+file.name+'…';
  try{
   if(file.size>16_000_000)throw new Error('Choose a recipe export smaller than 16 MB.');
   const lower=file.name.toLowerCase();
   let result;
   if(lower.endsWith('.csv')||lower.endsWith('.json')){
    let data=lower.endsWith('.csv')?parseCSV(await file.text()):JSON.parse(await file.text());
    if(data&&!Array.isArray(data))data=data.recipes||data.items||[data];
    if(!Array.isArray(data)||!data.length)throw new Error('No recipes were found in that file.');
    const recipes=data.map(recipe=>({...recipe,source:recipe.source||file.name}));
    result=await api('recipes/import','POST',{recipes,provider,visibility});
   }else{
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary='';
    for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    result=await api('recipes/import-export','POST',{filename:file.name,file:btoa(binary),provider,visibility});
   }
   await loadRecipes();await loadSources();
   status.textContent=result.duplicate?'This export was already imported.':`Imported ${result.added} recipe${result.added===1?'':'s'} into your ${visibility==='personal'?'private':'household'} library.`;
   $('#recipe-import-library').hidden=false;
  }catch(error){status.textContent=error.message||'This recipe file could not be imported.'}
  finally{input.value='';busy(input,false)}
 };

 function parsePastedRecipe(raw){
  const lines=raw.replace(/\r/g,'').trim().split('\n').map(line=>line.trim());
  const name=lines.shift();
  const headings={ingredient:'ingredients',ingredients:'ingredients',direction:'instructions',
   directions:'instructions',instruction:'instructions',instructions:'instructions',method:'instructions',
   preparation:'instructions',steps:'instructions',notes:'notes'};
  const recipe={name,ingredients:[],instructions:[],notes:[]};
  let part='ingredients',hasHeadings=false;
  for(const line of lines){
   if(!line)continue;
   const heading=line.toLowerCase().replace(/:$/,'');
   if(Object.hasOwn(headings,heading)){part=headings[heading];hasHeadings=true}
   else recipe[part].push(line.replace(/^[-•]\s+/, ''));
  }
  if(!hasHeadings){
   const blocks=lines.join('\n').trim().split(/\n\s*\n/);
   recipe.ingredients=(blocks.shift()||'').split('\n').filter(Boolean);
   recipe.instructions=blocks.flatMap(block=>block.split('\n')).filter(Boolean);
  }
  return recipe;
 }
 $('#recipe-screenshot').onchange=async event=>{
  const input=event.target,file=input.files[0],status=$('#recipe-import-status');
  if(!file)return;
  if(!ensureAccount()){input.value='';return}
  let worker;
  busy(input,true);busy($('#recipe-import-paste'),true);
  status.textContent='Reading the screenshot on this device…';
  try{
   if(file.size>16_000_000)throw new Error('Choose a screenshot smaller than 16 MB.');
   await script('/vendor/tesseract.min.js','Tesseract');
   worker=await Tesseract.createWorker('eng');
   const result=await worker.recognize(file);
   if(!result.data.text.trim())throw new Error('No recipe text was found. Try a clearer screenshot.');
   const text=$('#recipe-paste-text');
   text.value=[text.value.trim(),result.data.text.trim()].filter(Boolean).join('\n');
   status.textContent='Review the text. Add Ingredients and Directions headings if needed, then save.';
   text.focus();
  }catch(error){status.textContent=error.message||'The screenshot could not be read.'}
  finally{if(worker)worker.terminate().catch(()=>{});input.value='';busy(input,false);busy($('#recipe-import-paste'),false)}
 };
 $('#recipe-import-paste').onclick=async()=>{
  if(!ensureAccount())return;
  const input=$('#recipe-paste-text'),status=$('#recipe-import-status'),button=$('#recipe-import-paste');
  $('#recipe-import-library').hidden=true;
  const {name,ingredients,instructions,notes}=parsePastedRecipe(input.value);
  if(!name||!ingredients.length||!instructions.length){
   status.textContent='Add a title, the ingredients, and the cooking steps. Separate them with headings or a blank line.';
   input.focus();return;
  }
  const provider=$('#recipe-provider').value,visibility=$('#recipe-share-home').checked?'household':'personal';
  busy(button,true);status.textContent='Saving the recipe…';
  try{
   const result=await api('recipes/import','POST',{recipes:[{name,ingredients,instructions,description:notes.join('\n'),source:'Pasted recipe'}],provider,visibility});
   input.value='';await loadRecipes();await loadSources();
   status.textContent=`Added “${result.recipes[0].name}” to your ${visibility==='personal'?'private':'household'} recipe library.`;
   $('#recipe-import-library').hidden=false;
  }catch(error){status.textContent=error.message}
  finally{busy(button,false)}
 };

 function adminPage(){$$('.section').forEach(x=>x.classList.toggle('active',x.id==='admin'));$$('.nav button').forEach(x=>x.classList.toggle('active',x.id==='admin-nav'));$('#page-title').textContent='Product images';$('#page-sub').textContent='Check, repair, and review photos across saved inventories.'}
let adminItems=[];
async function loadAdminItems(){try{adminItems=(await api('admin/items')).items;$('#admin-results').innerHTML=adminItems.map(i=>{const photo=productPhoto(i.name,i.brand),image=i.image_generated&&photo?'':i.image,hasPhoto=!!(image||photo);return `<div class="admin-image-row"><img class="${hasPhoto?'':'photo-fallback'}" src="${esc(imageURL(image,i.category,i.name,i.brand))}" alt="${esc(i.brand?i.brand+' ':'')}${esc(i.name)}" data-product-image data-category="${esc(i.category||'')}"><div><strong>${esc(i.name)}</strong><small>${esc(i.owner||'')} · ${esc(i.brand||'')} · ${i.barcode?'Barcode '+esc(i.barcode):'No barcode'} · ${hasPhoto?'Product photo available':'Sample photo shown · product photo needed'}</small></div><button class="secondary" data-admin-image="${esc(uid(i))}">Find / replace photo</button><label class="file-button secondary">Upload photo<input type="file" accept="image/*" data-admin-upload="${esc(uid(i))}"></label><button class="secondary" data-admin-generate="${esc(uid(i))}">Generate New Image</button></div>`}).join('')||'<p>No signed-in users have saved inventory yet.</p>'}catch(e){showError('#admin-progress',e)}}
$('#admin-nav').onclick=()=>{if(account?.role!=='admin')return;adminPage();loadAdminItems();loadUsers();loadAdminRecipes()};
document.addEventListener('click',e=>{const b=e.target.closest('[data-admin-image]');if(!b)return;const i=adminItems.find(x=>uid(x)===b.dataset.adminImage);if(!i)return;adminTarget=uid(i);photoForEntry=false;openCapture('photo');$('#lookup-words').value=(i.brand+' '+i.name).trim().slice(0,100);searchProducts(i.barcode?{barcode:i.barcode}:{q:$('#lookup-words').value},'all')});
$('#admin-audit').onclick=async()=>{busy($('#admin-audit'),true);try{const d=await api('admin/audit','POST',{generate:$('#audit-generate').checked});async function poll(){try{const j=await api('admin/audit?job='+d.job);$('#admin-progress').textContent=`Checked ${j.checked} of ${j.total} entries. ${j.repaired} catalog images repaired; ${j.generated} AI illustrations created; ${j.unresolved} need a photo, review, or another attempt.`;$('#audit-results').innerHTML=(j.results||[]).filter(r=>r.status!=='ok').map(r=>`<p><strong>${esc(r.name)}</strong> · ${esc(r.status)}${r.message?' · '+esc(r.message):''}</p>`).join('');if(j.state==='complete'){busy($('#admin-audit'),false);await loadAdminItems();await refreshItems();toast('Image check complete. Review unresolved entries below.')}else auditTimer=setTimeout(poll,3000)}catch(e){busy($('#admin-audit'),false);showError('#admin-progress',e)}}poll()}catch(e){busy($('#admin-audit'),false);showError('#admin-progress',e)}};
document.addEventListener('change',async e=>{const input=e.target.closest('[data-admin-upload]');if(!input||!input.files[0])return;try{const uploaded=await upload(await shrink(input.files[0]));if(!uploaded)return;await api('admin/image','POST',{id:input.dataset.adminUpload,image:uploaded.image,image_source:'Household photo'});await loadAdminItems();await refreshItems();toast('Replacement image saved for that item.')}catch(err){showError('#admin-progress',err)}});

$('#item-form').addEventListener('input',e=>{if(['name','brand','barcode'].includes(e.target.name))imageLookupReviewed=false});
let imagePicker=null;
function openEntryImages(details,version){
 openImageChoices(details,async result=>{
  if(version!==entryVersion||!$('#item-modal').classList.contains('show'))throw new Error('This item draft changed. Open the image choices again.');
  setEntryImage(result.image,result.image_source);
  $('#entry-error').textContent='Image selected. Save the item to apply your choice.';
 });
}
function openImageChoices(details,apply){
 const context={details:{...details},apply,request:0,job:null,images:[]};imagePicker=context;
 $('#ai-image-item').textContent=details.name||'Choose a replacement image for this item';
 $('#ai-image-options').innerHTML='';$('#ai-image-dialog').showModal();
 createImageOptions(context);
}
async function createImageOptions(context){
 const request=++context.request;context.images=[];context.job=null;
 $('#ai-image-options').innerHTML='';busy($('#ai-image-regenerate'),true);
 $('#ai-image-status').textContent='Creating three different images… The first set may take a little longer.';
 try{
  const {job}=await api('images/generate','POST',{...context.details,options:true});
  for(let count=0;count<900;count++){
   if(imagePicker!==context||request!==context.request)return;
   await new Promise(resolve=>setTimeout(resolve,2000));
   if(imagePicker!==context||request!==context.request)return;
   const state=await api('images/job?job='+job);
   if(imagePicker!==context||request!==context.request)return;
   $('#ai-image-status').textContent=`Creating your images · ${state.completed||0} of 3 ready…`;
   if(state.state==='failed')throw new Error((state.code?'['+state.code+'] Reference '+state.reference+' · ':'')+state.error);
   if(state.state==='complete'){
    context.job=job;context.images=state.result.options;
    $('#ai-image-options').innerHTML=context.images.map((im,n)=>`<button type="button" class="ai-image-choice" data-ai-choice="${n}"><img src="${esc(imageURL(im.image))}" alt="AI image option ${n+1}" data-product-image data-category="Other"><span>Use image ${n+1}</span></button>`).join('');
    $('#ai-image-status').textContent='Choose one of these three images, or generate new options.';
    $('#ai-image-options button')?.focus();return;
   }
  }
  throw new Error('This set is taking longer than expected. Close this window and try again later.');
 }catch(e){if(imagePicker===context&&request===context.request)showError('#ai-image-status',e)}
 finally{if(imagePicker===context&&request===context.request)busy($('#ai-image-regenerate'),false)}
}
$('#ai-image-regenerate').onclick=()=>{if(imagePicker)createImageOptions(imagePicker)};
$('#ai-image-close').onclick=$('#ai-image-cancel').onclick=()=>$('#ai-image-dialog').close();
$('#ai-image-dialog').addEventListener('close',()=>{imagePicker=null});
$('#ai-image-options').addEventListener('click',async e=>{
 const button=e.target.closest('[data-ai-choice]'),context=imagePicker;
 if(!button||!context||!context.job)return;
 const choice=context.images[Number(button.dataset.aiChoice)];if(!choice)return;
 const request=context.request;
 $$('#ai-image-options button').forEach(b=>busy(b,true));busy($('#ai-image-regenerate'),true);
 $('#ai-image-status').textContent='Selecting your image…';
 try{
  const result=await api('images/select','POST',{job:context.job,image:choice.image});
  if(imagePicker!==context||request!==context.request)return;
  await context.apply(result);$('#ai-image-dialog').close();
 }catch(err){if(imagePicker===context)showError('#ai-image-status',err)}
 finally{if(imagePicker===context){$$('#ai-image-options button').forEach(b=>busy(b,false));busy($('#ai-image-regenerate'),false)}}
});
$('#entry-generate').onclick=()=>{
 if(!ensureAccount())return;
 const f=$('#item-form'),name=f.elements.name.value.trim();
 if(!name){$('#entry-error').textContent='Enter an item name first.';f.elements.name.focus();return}
 openEntryImages({name,category:f.elements.category.value,food_type:f.elements.food_type.value},entryVersion);
};
async function loadUsers(){try{const data=await api('admin/users');$('#admin-users').innerHTML=data.users.map(u=>`<div class="account-row"><span>${esc(u.name)} · ${esc(u.role)}</span><button class="secondary" data-role-user="${esc(u.id)}" data-next-role="${u.role==='admin'?'user':'admin'}">${u.role==='admin'?'Make regular user':'Make administrator'}</button></div>`).join('')}catch(e){showError('#admin-progress',e)}}
async function loadAdminRecipes(){try{const data=await api('admin/recipes');$('#admin-recipes').innerHTML=data.recipes.map(r=>`<div class="account-row"><span><strong>${esc(r.name)}</strong> · ${esc(r.owner)} · ${esc(r.home)} · ${r.visibility==='personal'?'Personal':'Household'}</span><button class="secondary" data-admin-recipe-remove="${esc(r.id)}">Remove</button></div>`).join('')||'<p>No recipes have been imported yet.</p>'}catch(e){showError('#admin-progress',e)}}
document.addEventListener('click',async e=>{
 const role=e.target.closest('[data-role-user]');
 if(role){busy(role,true);try{await api('admin/role','POST',{id:role.dataset.roleUser,role:role.dataset.nextRole});const me=await api('me');account=me;csrf=me.csrf;updateAccount();if(account.role==='admin')await loadUsers();else goto('inventory')}catch(err){showError('#admin-progress',err)}finally{busy(role,false)}}
 const recipeRemove=e.target.closest('[data-admin-recipe-remove]');if(recipeRemove){if(!confirm('Permanently remove this recipe for its owner?'))return;busy(recipeRemove,true);try{await api('admin/recipes/'+encodeURIComponent(recipeRemove.dataset.adminRecipeRemove),'DELETE');await loadAdminRecipes();toast('Recipe removed.')}catch(err){showError('#admin-progress',err)}finally{busy(recipeRemove,false)}}
 const gen=e.target.closest('[data-admin-generate]');
 if(gen){const item=adminItems.find(i=>uid(i)===gen.dataset.adminGenerate);openImageChoices({id:gen.dataset.adminGenerate,name:item?.name||''},async()=>{await loadAdminItems();await refreshItems();$('#admin-progress').textContent='Selected AI image saved.'})}
});
api('features').then(d=>{$('#generator-status').textContent=d.local_images?'Free local AI image generation is installed.':'AI model dependencies are not installed yet. Items can still be saved without an image.'}).catch(()=>{});

 async function start(){render();api('signup/recipe-services').then(d=>{if(!recipeSearchProviders.length){recipeSearchProviders=d.providers;renderRecipeList()}}).catch(()=>{});try{const u=await api('me');if(u.name){account=u;csrf=u.csrf;await refreshItems();await loadRecipes();await loadSources();await loadSettings()}updateAccount();if(location.hash.startsWith('#admin-setup=')){setup=location.hash.slice(13);history.replaceState(null,'','/');if(!/^[A-Za-z0-9_-]{43}$/.test(setup)){setup='';toast('The administrator setup link was not valid.');return}await openSignup()}}catch(e){toast('Connection unavailable. Your browser inventory backup is still preserved.')}}
window.PantryAdminBridge={api,refreshRecipes:loadRecipes,uploadImage:async file=>upload(await shrink(file)),current:()=>account,refresh:async()=>{const me=await api('me');account=me.name?me:null;csrf=me.csrf||'';updateAccount();await refreshItems()},images:loadAdminItems,openAccount,openSignup,logout};
start();
})();
