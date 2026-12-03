(function(){
 'use strict';
 const nav=document.querySelector('.nav'),bridge=window.PantryAdminBridge;
 const home=nav.querySelector('[data-page="dashboard"]');home.textContent='⌂ Home';
 const icon=glyph=>`<span class="nav-icon" aria-hidden="true">${glyph}</span>`;
 function dropdown(id,label,glyph){const d=document.createElement('details');d.className='nav-dropdown';d.id=id;d.innerHTML=`<summary aria-controls="${id}-panel" aria-expanded="false">${icon(glyph)}${label}<span aria-hidden="true">⌄</span></summary><div class="nav-panel" id="${id}-panel"></div>`;return d}
 const organize=dropdown('organize-menu','Organize','🗂️'),account=dropdown('account-menu','Account','👤');
 for(const page of ['inventory','locations','storage','medicine'])organize.lastElementChild.append(nav.querySelector('[data-page="'+page+'"]'));
 account.classList.add('nav-account');
 for(const id of ['my-dashboard-nav','household-nav','admin-nav'])account.lastElementChild.append(document.getElementById(id));
 const entry=document.createElement('div');
 entry.className='nav-guest';
 entry.innerHTML='<button type="button" id="nav-sign-in">Login</button><span aria-hidden="true">/</span><button type="button" id="nav-new-user">New User</button>';
 entry.querySelector('#nav-sign-in').onclick=()=>bridge.openAccount();
 entry.querySelector('#nav-new-user').onclick=()=>bridge.openSignup();
 const logout=document.createElement('button');
 logout.type='button';
 logout.id='nav-logout';
 logout.textContent='Logout';
 logout.hidden=true;
 logout.onclick=()=>bridge.logout();
 account.lastElementChild.append(logout);
 const recipeLink=nav.querySelector('[data-page=recipes]');
 recipeLink.innerHTML=icon('📖')+'Recipes';
 const pantryLink=nav.querySelector('[data-page=pantry]');
 pantryLink.innerHTML=icon('🫙')+'Pantry';
 recipeLink.onclick=()=>{if(activeMode==='home')$('.mode-switch [data-mode=kitchen]').click();goto('recipes')};
 nav.append(organize,pantryLink,document.getElementById('kitchen-nav'),recipeLink,entry,account);
 function close(except){for(const menu of [organize,account])if(menu!==except)menu.open=false}
 function sync(){
  const u=bridge.current(),admin=document.getElementById('admin-nav');
  const allowed=!!u&&Array.isArray(u.permissions)&&u.permissions.length>0;
  if(admin.hidden===allowed)admin.hidden=!allowed;
  if(entry.hidden!==!!u)entry.hidden=!!u;
  if(account.hidden===!!u)account.hidden=!u;
  if(logout.hidden===!!u)logout.hidden=!u;
  for(const menu of [organize,account]){
   const selected=[...menu.querySelectorAll('button')].some(b=>!b.hidden&&b.classList.contains('active'));
   menu.firstElementChild.classList.toggle('active',selected);
   menu.firstElementChild.setAttribute('aria-expanded',String(menu.open));
  }
  const current=document.querySelector('.section.active')?.id;
  for(const b of nav.querySelectorAll('button')){
   const selected=!b.hidden&&(b.dataset.page===(current==='recipe-detail'?'recipes':current)||(b.id==='admin-nav'&&['admin','admin-center'].includes(current)));
   if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  }
 }
 for(const menu of [organize,account])menu.addEventListener('toggle',()=>{if(menu.open)close(menu);sync()});
 nav.addEventListener('click',e=>{if(e.target.closest('button')){close();queueMicrotask(sync)}});
 document.addEventListener('click',e=>{if(!nav.contains(e.target))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){const open=[organize,account].find(m=>m.open);if(open){close();open.firstElementChild.focus();e.preventDefault()}}});
 window.addEventListener('pantry-account-updated',()=>{close();sync()});
 new MutationObserver(sync).observe(document.querySelector('.main'),{subtree:true,attributes:true,attributeFilter:['class']});
 new MutationObserver(sync).observe(nav,{subtree:true,attributes:true,attributeFilter:['hidden']});
 sync();
})();
