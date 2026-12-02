(function(){
 'use strict';
 const bridge=window.PantryAdminBridge,api=bridge.api;
 const link=document.createElement('link');link.rel='stylesheet';link.href='/admin.css';document.head.append(link);
 const groups=[
  ['Workspace',[['overview','Overview'],['users','Users and permissions','users.read']]],
  ['Content',[['content','Inventory and recipes','content.read'],['sections','Home inventory sections','content.read'],['integrations','Recipe connections','integrations.read'],['images','Image checks and repairs','images.manage']]],
  ['Operations',[['diagnostics','Health diagnostics','health.read'],['database','Database and recovery','database.read'],['metrics','Activity metrics','audit.read'],['logs','Activity and error logs','audit.read'],['errors','Error reference and guide','audit.read']]]
 ];
 let grants=[],info=null,offset=0,filter={},editing=null,editingUser=null,sectionEditing=null,contentKind='inventory',contentQuery='',contentOffset=0,contentRequest=0;
 const host=document.createElement('section');
 host.id='admin-center';
 host.className='section';
 host.innerHTML='<div class="ops-layout"><nav id="ops-nav" aria-label="Administration sections"></nav><div class="panel ops-workspace"><p id="ops-status" role="status" aria-live="polite"></p><div id="ops-view"></div></div></div>';
 $('.main').append(host);
 const images=$('#admin');
 const legacyUsers=$('#admin-users'),legacyRecipes=$('#admin-recipes');
 legacyUsers.hidden=true;legacyUsers.previousElementSibling.hidden=true;
 legacyRecipes.hidden=true;legacyRecipes.previousElementSibling.hidden=true;legacyRecipes.previousElementSibling.previousElementSibling.hidden=true;
 images.classList.remove('section');
 images.hidden=true;
 $('.ops-workspace').append(images);
 document.body.insertAdjacentHTML('beforeend','<dialog id="ops-error-dialog" aria-labelledby="ops-error-title"><div class="modal-head"><h2 id="ops-error-title">Error reference</h2><button type="button" id="ops-error-close" aria-label="Close error reference">×</button></div><div id="ops-error-detail"></div></dialog>');
 document.body.insertAdjacentHTML('beforeend','<dialog id="ops-delete-dialog" aria-labelledby="ops-delete-title"><h3 id="ops-delete-title">Delete user</h3><p id="ops-delete-description"></p><p>Deletion permanently removes personal records and ends all sessions. Audit history and records shared with remaining active household members are retained. Deleting the only account in a household also removes that household&#39;s inventory and recipes.</p><form id="ops-user-delete-form"><label class="form-field">Type the account username<input name="confirmation" autocomplete="off" required></label><label class="form-field">Your administrator password<input name="password" type="password" autocomplete="current-password" required></label><p id="ops-delete-error" role="alert"></p><div class="ops-nav"><button class="danger-button">Delete user permanently</button><button type="button" class="secondary" id="ops-delete-cancel">Cancel</button></div></form></dialog>');
 document.body.insertAdjacentHTML('beforeend',`<dialog id="ops-credential-dialog" aria-labelledby="ops-credential-title">
  <h3 id="ops-credential-title"></h3><p id="ops-credential-description"></p>
  <form id="ops-credential-form">
   <div id="ops-credential-fields"></div>
   <label class="form-field">Your administrator password<input name="administrator_password" type="password" autocomplete="current-password" minlength="12" maxlength="128" required></label>
   <p id="ops-credential-error" class="form-error" role="alert"></p>
   <div class="ops-nav"><button class="primary" id="ops-credential-submit"></button><button type="button" class="secondary" id="ops-credential-cancel">Cancel</button></div>
  </form></dialog>`);
 const credentialDialog=$('#ops-credential-dialog');
 let credentialTarget=null;
 $('#ops-credential-cancel').onclick=()=>credentialDialog.close();
 credentialDialog.addEventListener('close',()=>{
  $('#ops-credential-form').reset();
  $('#ops-credential-fields').replaceChildren();
  credentialTarget=null;
 });
 const deleteDialog=$('#ops-delete-dialog');
 let deleteTarget=null;
 $('#ops-delete-cancel').onclick=()=>deleteDialog.close();
 deleteDialog.addEventListener('close',()=>{
  $('#ops-user-delete-form').reset();
  deleteTarget=null;
 });
 $('#ops-error-close').onclick=()=>$('#ops-error-dialog').close();
 function has(p){return grants.includes(p)}
 function status(text){$('#ops-status').textContent=text}
 function view(html){$('#ops-view').innerHTML=html;status('')}
 function failure(error){status(error.message||String(error))}
 async function open(tab='overview'){
  try{
   info=await api('admin/ops/overview');grants=info.permissions;
   $$('.section').forEach(x=>x.classList.toggle('active',x===host));$$('.nav button').forEach(b=>b.classList.toggle('active',b.id==='admin-nav'));
   $('#page-title').textContent='Administration';
   $('#page-sub').textContent='Manage accounts, content, and site operations.';
   const restoreNavFocus=$('#ops-nav').contains(document.activeElement);
   $('#ops-nav').innerHTML=groups.map(([title,sections])=>{
    const items=sections.filter(([, ,permission])=>!permission||has(permission));
    return items.length?`<div class="ops-nav-group"><h2>${esc(title)}</h2>${items.map(([id,label])=>
     `<button type="button" data-ops-tab="${id}" ${id===tab?'aria-current="page"':''}>${esc(label)}</button>`).join('')}</div>`:'';
   }).join('');
   if(restoreNavFocus)$('#ops-nav [aria-current=page]')?.focus();
   images.hidden=tab!=='images';
   $('#ops-view').hidden=tab==='images';
   $('#ops-view').replaceChildren();
   status('Loading…');
   await show(tab);
  }catch(e){failure(e)}
 }
 function accountLinks(){
  const allowed=!!bridge.current()?.permissions?.length;
  $('#admin-nav').textContent='⚙ Administration';
  $('#admin-nav').hidden=!allowed;
  if(allowed)return;
  grants=[];info=null;
  $('#ops-nav').replaceChildren();$('#ops-view').replaceChildren();
  images.hidden=true;$('#admin-results').replaceChildren();
  if(deleteDialog.open)deleteDialog.close();
  if(credentialDialog.open)credentialDialog.close();
  if($('#ops-error-dialog').open)$('#ops-error-dialog').close();
  if(host.classList.contains('active'))goto('dashboard');
 }
 window.addEventListener('pantry-account-updated',accountLinks);
 accountLinks();
 $('#admin-nav').onclick=()=>open();
 async function show(tab){
  if(tab==='overview'){
   const summary=info.events===undefined?[]:[[info.events,'Recorded activity events'],[info.errors_24h,'Errors in the past 24 hours']];
   return view(`<h3>Overview</h3><p>${info.full_admin?'Full administrator':'Delegated access'} · PantriPortal ${esc(info.version)}</p>
    <dl class="ops-summary">${summary.map(([value,label])=>`<div><dt>${label}</dt><dd>${value.toLocaleString()}</dd></div>`).join('')}<div><dt>Assigned permissions</dt><dd>${grants.length}</dd></div></dl>
    ${has('audit.read')?`<p class="fine-print">${esc(info.logging.policy)}</p>`:''}`);
  }
  if(tab==='users'){
   const d=await api('admin/ops/users');
   return view('<h3>Users and access</h3><p>Platform permissions are separate from household membership. Changes take effect on the next request.</p><label>Find an account<input id="ops-user-search" type="search" placeholder="Filter by account name"></label><div id="ops-user-list">'+d.users.map(u=>`<div class="ops-row" data-account-name="${esc(u.name)}"><div><strong>${esc(u.name)}</strong><p>${u.primary_admin?'Main administrator':esc(u.role)} · ${u.disabled?'Disabled':u.approved?'Active':'Waiting for household approval'} · ${esc(u.home||'')} · ${u.sessions} sessions</p><small>${u.permissions.length} admin permissions</small></div><button class="secondary" data-ops-user="${esc(u.id)}">${has('users.manage')?'Edit access':'View account'}</button></div>`).join('')+'</div>');
  }
  if(tab==='database'){
   const d=await api('admin/ops/database');return view(`<h3>Database and recovery</h3><p>SQLite ${esc(d.sqlite_version)} · ${esc(d.journal_mode)} · ${(d.database_bytes/1048576).toFixed(1)} MB database · ${(d.free_bytes/1073741824).toFixed(1)} GB free disk · ${d.media_files} private image files</p><div class="ops-table-wrap"><table><thead><tr><th>Table</th><th>Records</th></tr></thead><tbody>${Object.entries(d.tables).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join('')}</tbody></table></div>${has('database.backup')&&info.full_admin?'<button class="primary" id="ops-backup">Create private recovery backup</button><p>A verified database snapshot, image files, and audit key are stored privately on the server. Credentials are never downloaded here. Restore requires private host access.</p>':''}${has('maintenance.manage')?'<button class="secondary" id="ops-cache-clear">Clear catalog response cache</button><p>Saved inventory, recipes and audit history are retained.</p>':''}`);
  }
  if(tab==='diagnostics')return view('<h3>Application health</h3><p>Check database integrity, disk space, model readiness, application assets, private data permissions and the audit signature chain. These checks do not modify inventory.</p><button class="primary" id="ops-run-health">Run health tests</button><div id="ops-health-results"></div>');
  if(tab==='metrics')return metrics();
  if(tab==='logs')return logs();
  if(tab==='errors')return errors();
  if(tab==='integrations'){
   const d=await api('admin/ops/integrations');return view('<h3>Recipe connections</h3><p>Manage which services can import recipes and review their import history. Open the import guide to add a recipe to your own library.</p>'+d.providers.map(p=>{const stats=d.connections.find(x=>x.provider===p.id);return `<form class="ops-integration" data-provider="${esc(p.id)}"><h4>${esc(p.name)}</h4><p>${esc(p.method)}. ${esc(p.note||'')}</p><p>${stats?`${stats.accounts} accounts · ${stats.imported_recipes||0} recorded imports`:'No recorded imports'}</p><label class="checkbox-row"><input name="enabled" type="checkbox" ${p.settings.enabled?'checked':''} ${has('integrations.manage')?'':'disabled'}> Allow new imports from this connection</label><label>Administrator notes<textarea name="notes" maxlength="500" ${has('integrations.manage')?'':'disabled'}>${esc(p.settings.notes||'')}</textarea></label>${has('integrations.manage')?'<button class="secondary">Save connection settings</button>':''}${p.settings.enabled?` <button type="button" class="secondary" data-source-import="${esc(p.id)}">Open import guide</button>`:''}${p.url?` <button type="button" class="secondary" data-ops-provider-test="${esc(p.id)}">Test public website</button>`:''}</form>`}).join(''));
  }
  if(tab==='sections')return sections();
  if(tab==='content'){
   view('<h3>Inventory and recipe records</h3><div class="ops-nav"><button class="secondary" data-ops-kind="inventory">All inventory</button><button class="secondary" data-ops-kind="recipes">All recipes</button></div><form id="ops-content-search" class="search-row"><label>Find a record<input name="q" type="search" placeholder="Title, account, category, author or tags" maxlength="120"></label><button class="secondary">Search</button></form><div id="ops-recipe-filters" hidden>'+recipeFilterControls('ops-recipe-filter')+'</div><div id="ops-content-pages" class="ops-nav"></div><div id="ops-content-list"></div><div id="ops-content-editor"></div>');contentQuery='';
   let timer;const recipeFilters=$('#ops-recipe-filters');
   mountRecipeFilters('ops-recipe-filter',()=>{clearTimeout(timer);timer=setTimeout(()=>{
    if(recipeFilters.isConnected&&contentKind==='recipes')content('recipes').catch(failure);
   },250)});
   return content('inventory');
  }
  if(tab==='images'){status('');return bridge.images()}
 }
 function params(){const p=new URLSearchParams(filter);p.set('offset',offset);return p}
 async function metrics(days='7'){
  const d=await api('admin/ops/metrics?'+new URLSearchParams({days}));
  const table=(heading,headers,rows)=>'<h4>'+heading+'</h4><div class="ops-table-wrap"><table><thead><tr>'+headers.map(value=>'<th scope="col">'+value+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
  const cells=values=>values.map(value=>'<td>'+esc(value)+'</td>').join('');
  view('<h3>Activity metrics</h3><form id="ops-metrics-form" class="search-row"><label>Time window<select name="days">'+['1','7','30'].map(n=>'<option value="'+n+'" '+(n===days?'selected':'')+'>'+n+' days</option>').join('')+'</select></label><button class="secondary">Refresh metrics</button></form><p>Counts reflect recorded audit events. '+d.suppressed_since_start+' anonymous events were sampled out since startup.</p>'+
   table('Daily activity (UTC)',['Date','Events','Errors','Accounts','Average ms'],d.daily.map(row=>'<tr>'+cells([row.day,row.events,row.errors,row.accounts,row.average_ms])+'</tr>'))+
   table('Most active routes',['Route','Events','Errors','Average ms','Maximum ms'],d.routes.map(row=>'<tr>'+cells([row.route,row.events,row.errors,row.average_ms,row.max_ms])+'</tr>'))+
   table('Most frequent errors',['Code','Occurrences','Last seen'],d.errors.map(row=>'<tr><td><button class="link-button" data-ops-error="'+esc(row.error_code)+'">'+esc(row.error_code)+'</button></td>'+cells([row.events,new Date(row.last_seen*1000).toLocaleString()])+'</tr>')));
 }
 async function logs(){
  const d=await api('admin/ops/logs?'+params());view(`<h3>Activity and error logs</h3><p>Search by account, action, date, error code, or request reference. Click an error code to open its meaning and troubleshooting checks.</p><form id="ops-log-filter" class="ops-form"><label>Account<input name="actor" value="${esc(filter.actor||'')}"></label><label>Action<input name="action" value="${esc(filter.action||'')}"></label><label>Error code<input name="code" value="${esc(filter.code||'')}"></label><label>HTTP status<input name="status" inputmode="numeric" value="${esc(filter.status||'')}"></label><label>Request reference<input name="reference" value="${esc(filter.reference||'')}"></label><label>From<input type="datetime-local" name="from"></label><label>Until<input type="datetime-local" name="to"></label><label>Search text<input name="q" value="${esc(filter.q||'')}"></label><label class="checkbox-row"><input name="errors" type="checkbox" ${filter.errors==='1'?'checked':''}> Errors only</label><button class="primary">Search logs</button></form><p>${d.total} matching events · page ${Math.floor(offset/50)+1}</p><div class="ops-nav"><button class="secondary" id="ops-log-prev" ${offset===0?'disabled':''}>Previous</button><button class="secondary" id="ops-log-next" ${offset+50>=d.total?'disabled':''}>Next</button>${has('audit.export')?'<button class="secondary" id="ops-log-export">Download CSV up to 5000 events</button>':''}<button class="secondary" id="ops-log-verify">Verify audit integrity</button></div><div class="ops-table-wrap"><table><thead><tr><th>Time and reference</th><th>Account and action</th><th>Result</th><th>Details</th></tr></thead><tbody>${d.events.map(e=>`<tr><td>${esc(new Date(e.created*1000).toLocaleString())}<br><small>${esc(e.request_id)}</small></td><td>${esc(e.actor)}<br>${esc(e.action)}<br><small>${esc(e.target)}</small></td><td>${e.status}${e.error_code?`<br><button class="link-button" data-ops-error="${esc(e.error_code)}" data-ops-reference="${esc(e.request_id)}">${esc(e.error_code)}</button>`:''}</td><td>${esc(e.route)}<br>${esc(e.message)}<br><small>${e.duration_ms} ms</small></td></tr>`).join('')||'<tr><td colspan="4">No matching events</td></tr>'}</tbody></table></div>`);
  for(const key of ['from','to'])if(filter[key])$('#ops-log-filter').elements[key].value=new Date(Number(filter[key])*1000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 }
 async function errors(query=''){
  const d=await api('admin/ops/errors?q='+encodeURIComponent(query));view('<h3>Error reference</h3><p>Every code has its displayed message, meaning, and checks. Dynamic values appear as {detail}. Error log entries link directly to this same reference.</p><a class="primary ops-download" href="/api/admin/ops/guide.docx">Download administrator Word guide</a><form id="ops-error-search" class="search-row"><input name="q" aria-label="Search error reference" placeholder="Search code, message or troubleshooting" value="'+esc(query)+'"><button class="secondary">Search</button></form><div>'+d.errors.map(e=>`<div class="ops-row"><div><strong>${esc(e.code)}</strong><p>${esc(e.message)}</p></div><button class="secondary" data-ops-error="${esc(e.code)}">Read guidance</button></div>`).join('')+'</div>');
 }
 async function errorDetail(code,reference){const d=await api('admin/ops/errors?code='+encodeURIComponent(code));const e=d.errors[0];if(!e)throw new Error('Error reference not found.');$('#ops-error-title').textContent=e.code;$('#ops-error-detail').innerHTML=`<h3>${esc(e.message)}</h3><h4>What it means</h4><p>${esc(e.meaning)}</p><h4>What to check</h4><p>${esc(e.checks)}</p><p>Keep the request reference when reporting this problem.</p>`;if(reference){const incident=await api('admin/ops/incident?reference='+encodeURIComponent(reference));$('#ops-error-detail').insertAdjacentHTML('beforeend',`<h4>This occurrence</h4><p>Reference ${esc(reference)} · ${esc(incident.event.actor)} · ${esc(new Date(incident.event.created*1000).toLocaleString())}</p>${incident.context?`<details><summary>Diagnostic details</summary><p>${esc(incident.context.error_class)}</p>${incident.context.frames.map(f=>`<p>${esc(f.file)} line ${f.line} · ${esc(f.function)}</p>`).join('')}</details>`:''}`)}if(!$('#ops-error-dialog').open)$('#ops-error-dialog').showModal()}
 async function content(kind,offset=0){
  contentKind=kind;contentOffset=offset;
  const recipesMode=kind==='recipes', request=++contentRequest, pages=$('#ops-content-pages');
  $('#ops-content-search').hidden=recipesMode;
  $('#ops-recipe-filters').hidden=!recipesMode;
  let filters={q:contentQuery};
  if(recipesMode){updateRecipeSourceOptions('ops-recipe-filter',[]);filters=recipeFilterState('ops-recipe-filter')}
  const d=await api('admin/ops/content?'+new URLSearchParams({kind,offset,...filters}));
  if(request!==contentRequest||pages!==$('#ops-content-pages'))return;
  if(recipesMode)$('#ops-recipe-filter-count').textContent=`${d.records.length} recipes on this page`;
  $('#ops-content-pages').innerHTML=`<button class="secondary" id="ops-content-prev" ${offset===0?'disabled':''}>Previous</button><span>Page ${offset/50+1}</span><button class="secondary" id="ops-content-next" ${d.has_more?'':'disabled'}>Next</button>`;
  $('#ops-content-list').innerHTML=d.records.map(r=>`<div class="ops-row" data-content-name="${esc((r.name+' '+r.owner).toLowerCase())}"><div><strong>${esc(r.name)}</strong><p>${esc(r.owner||'')} · ${esc(r.kind)}${r.home_section?' · '+esc(r.home_section):''}</p></div>${r.kind!=='builtin'&&has('content.manage')?`<button class="secondary" data-ops-edit="${esc(r.id)}" data-kind="${esc(r.kind)}">Edit record</button>`:''}</div>`).join('')||'<p>No records</p>'}
 async function editRecord(id,kind){const d=await api('admin/ops/content/detail?'+new URLSearchParams({id,kind}));editing={id,kind,revision:d.revision};const sectionOptions=kind==='inventory'?(await api('home-sections')).sections:[];const keys=kind==='inventory'?['name','brand','category','location','unit','qty','notes','home_section','is_food','weight','bestBy','store','storage']:['name','description','ingredients','instructions','notes','time','prepTime','cookTime','totalTime','yield','category','cuisine','keywords','author'].filter(key=>!d.record.guided||!['ingredients','yield'].includes(key));$('#ops-content-editor').innerHTML='<h4>Edit saved record</h4><p>Only these fields are changed. A concurrent edit will prevent this save.</p><form id="ops-content-form" class="ops-form">'+keys.map(k=>k==='home_section'?`<label>Home section<select name="home_section"><option value="">Choose a Home section</option>${sectionOptions.map(s=>`<option value="${esc(s.id)}" ${d.record[k]===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label>`:k==='is_food'?`<label>Item belongs to<select name="is_food"><option value="true" ${d.record[k]!==false?'selected':''}>Kitchen</option><option value="false" ${d.record[k]===false?'selected':''}>Home inventory</option></select></label>`:`<label>${esc(k==='qty'?'Quantity':k.replaceAll('_',' '))}<textarea name="${k}">${esc(Array.isArray(d.record[k])?d.record[k].join('\n'):d.record[k]??'')}</textarea></label>`).join('')+'<button class="primary">Save record</button><button type="button" class="secondary" id="ops-edit-cancel">Cancel</button></form>'+(has('images.manage')?'<label class="file-button secondary">Upload replacement image<input type="file" accept="image/*" id="ops-content-photo"></label><p>Save text edits before replacing the image. The old image is retained.</p>':'');editing.original=Object.fromEntries(new FormData($('#ops-content-form')));$('#ops-content-editor').scrollIntoView({block:'start',behavior:'smooth'})}
 async function editUser(id){
  const [d,detail]=await Promise.all([api('admin/ops/users'),api('admin/ops/users/detail?'+new URLSearchParams({id}))]);
  const u=d.users.find(account=>account.id===id);
  if(!u)throw new Error('Account not found.');
  editingUser={...u,current_user_id:d.current_user_id};
  const heading=`<a id="ops-back-users" href="#admin-center">← Back to users</a><h3>Account access for ${esc(u.name)}</h3>`;
  const rows=[['Account ID',u.id],['Created',new Date(u.created*1000).toLocaleString()],['Account status',u.disabled?'Disabled':u.approved?'Active':'Awaiting household approval'],['Platform role',u.role],['Household',detail.home||'None'],['Household role',u.home_role],['Active sessions',u.sessions]];
  if(info.full_admin)rows.push(['Verified email',detail.email||'None']);
  const accountDetails='<dl class="ops-user-details">'+rows.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')+'</dl>';
  if(u.primary_admin||!has('users.manage')){
   view(heading+accountDetails+(u.primary_admin?'<p>The protected main administrator manages their own credentials.</p>':''));
   return;
  }
  const actions=info.full_admin?`<div class="ops-user-actions"><h4>Account actions</h4><div class="ops-nav">
   <button type="button" class="secondary" id="ops-user-reset" ${u.recovery_verified&&d.mail_configured&&u.approved&&!u.disabled?'':'disabled'}>Send password reset email</button>
   <button type="button" class="secondary" data-ops-credential="password" ${u.recovery_verified&&d.mail_configured?'':'disabled'}>Set new password</button>
   <button type="button" class="secondary" data-ops-credential="email" ${d.mail_configured&&u.approved&&!u.disabled?'':'disabled'}>Verify new email</button>
   ${u.id!==d.current_user_id?'<button type="button" class="danger-button" id="ops-user-delete">Delete user</button>':''}
   </div><p>${!d.mail_configured?'Email delivery is unavailable.':u.recovery_verified?'Recovery email is verified.':'This user needs to verify a recovery email.'}</p></div>`:'';
  view(heading+actions+accountDetails+`<form id="ops-user-form">${info.full_admin?`<label class="form-field">Username<input name="name" value="${esc(u.name)}" minlength="3" maxlength="40" required></label>`:''}<label>Role<select name="role" ${info.full_admin?'':'disabled'}>${['user','author','admin'].map(r=>`<option ${u.role===r?'selected':''}>${r}</option>`).join('')}</select></label><p>Authors identify recipe contributors. Admin tools require explicit permissions. An administrator has all permissions by default; Deny removes individual abilities.</p>${info.full_admin?`<div class="ops-table-wrap"><table><thead><tr><th>Permission</th><th>Default</th><th>Allow</th><th>Deny</th></tr></thead><tbody>${Object.entries(info.permission_labels).map(([key,label])=>`<tr><td>${esc(label)}<br><small>${esc(key)}</small></td>${['default','allow','deny'].map(mode=>`<td><input aria-label="${esc(label+' '+mode)}" type="radio" name="perm-${key}" value="${mode}" ${mode===(u.deny.includes(key)?'deny':u.allow.includes(key)?'allow':'default')?'checked':''}></td>`).join('')}</tr>`).join('')}</tbody></table></div>`:''}<label class="checkbox-row"><input type="checkbox" name="disabled" ${u.disabled?'checked':''}> Disable account access</label><label class="checkbox-row"><input type="checkbox" name="revoke"> Sign out all sessions for this account</label><button class="primary">Save account access</button></form>`);
 }
 async function sections(){const d=await api('admin/ops/sections');view('<h3>Customize Home inventory</h3><p>Create your own sections for clothing, tools, medicines, supplies, or any other home inventory. Renaming and archiving keep saved items intact. Archived sections remain visible for existing items.</p>'+d.sections.map(s=>`<div class="ops-row"><div><strong>${esc(s.icon)} ${esc(s.name)}</strong><p>${esc(s.description)}</p><small>Order ${s.position} · ${s.archived?'Archived':'Active'}</small></div>${has('content.manage')?`<button class="secondary" data-ops-section="${esc(s.id)}">Edit section</button>`:''}</div>`).join('')+(has('content.manage')?'<button class="primary" id="ops-new-section">Create Home inventory section</button><div id="ops-section-editor"></div>':''))}
 async function sectionEditor(id){const d=await api('admin/ops/sections');const s=d.sections.find(s=>s.id===id)||{name:'',description:'',icon:'🏠',position:d.sections.length,archived:false};sectionEditing=id||null;$('#ops-section-editor').innerHTML=`<h4>${id?'Edit section':'Create section'}</h4><form id="ops-section-form" class="ops-form"><label>Section name<input name="name" maxlength="80" required value="${esc(s.name)}"></label><label>Icon<select name="icon">${['🏠','🧴','🧹','👕','🛠','🩹','📦','👟','🔌','🪴','🧵'].map(icon=>`<option ${icon===s.icon?'selected':''}>${icon}</option>`).join('')}</select></label><label>Description<textarea name="description" maxlength="500">${esc(s.description)}</textarea></label><label>Display order<input name="position" type="number" min="0" max="1000" value="${s.position}"></label><label class="checkbox-row"><input name="archived" type="checkbox" ${s.archived?'checked':''}> Archive this section</label><button class="primary">Save section</button></form>`}
 document.addEventListener('input',e=>{if(e.target.closest('#ops-content-form')&&editing)editing.dirty=true;if(e.target.id==='ops-user-search')$$('[data-account-name]').forEach(x=>x.hidden=!x.dataset.accountName.includes(e.target.value.toLowerCase()))});
 document.addEventListener('click',async e=>{
  const tab=e.target.closest('[data-ops-tab]');if(tab){e.preventDefault();return open(tab.dataset.opsTab)}
  const error=e.target.closest('[data-ops-error]'),user=e.target.closest('[data-ops-user]'),kind=e.target.closest('[data-ops-kind]'),edit=e.target.closest('[data-ops-edit]'),section=e.target.closest('[data-ops-section]');
  try{
   const providerTest=e.target.closest('[data-ops-provider-test]');if(providerTest){providerTest.disabled=true;try{const d=await api('admin/ops/integrations/test','POST',{provider:providerTest.dataset.opsProviderTest});status((d.available?'Public website responded. ':'Website check needs attention. ')+(d.http_status?'Status '+d.http_status+'. ':'No response. ')+d.message)}finally{providerTest.disabled=false}return}
   if(error)return await errorDetail(error.dataset.opsError,error.dataset.opsReference);
   if(user)return await editUser(user.dataset.opsUser);
   if(e.target.id==='ops-back-users'){
    e.preventDefault();await show('users');$('#ops-user-search').focus();return;
   }
   const credential=e.target.closest('[data-ops-credential]');
   if(credential){
    const action=credential.dataset.opsCredential;
    credentialTarget={action,id:editingUser.id};
    const password=action==='password';
    $('#ops-credential-title').textContent=(password?'Set new password for ':'Verify a new email for ')+editingUser.name;
    $('#ops-credential-description').textContent=password?'This ends all of the user’s sessions and sends a notification to their verified email.':'The new address must be verified before it can be used for sign-in and recovery.';
    $('#ops-credential-fields').innerHTML=password
     ?'<label class="form-field">New password<input type="password" name="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label class="form-field">Confirm new password<input type="password" name="confirmation" autocomplete="new-password" minlength="12" maxlength="128" required></label>'
     :'<label class="form-field">New email address<input type="email" name="email" autocomplete="email" maxlength="254" required></label>';
    $('#ops-credential-submit').textContent=password?'Change password':'Send verification email';
    $('#ops-credential-error').textContent='';
    credentialDialog.showModal();return;
   }
   if(e.target.id==='ops-user-delete'){
    deleteTarget=editingUser;
    $('#ops-delete-description').textContent='Permanently delete '+deleteTarget.name+'?';
    $('#ops-delete-error').textContent='';
    deleteDialog.showModal();return;
   }
   if(kind){$('#ops-content-editor').innerHTML='';return await content(kind.dataset.opsKind)}
   if(e.target.id==='ops-content-prev'||e.target.id==='ops-content-next'){
    $('#ops-content-editor').innerHTML='';
    return await content(contentKind,contentOffset+(e.target.id==='ops-content-prev'?-50:50));
   }
   if(edit)return await editRecord(edit.dataset.opsEdit,edit.dataset.kind);
   if(section)return await sectionEditor(section.dataset.opsSection);
   if(e.target.id==='ops-user-reset'){
    if(!confirm('Send a password reset link to '+editingUser.name+'?'))return;
    e.target.disabled=true;
    try{const result=await api('admin/ops/users/reset-password','POST',{id:editingUser.id});status(result.message)}
    finally{e.target.disabled=false}
    return;
   }
   if(e.target.id==='ops-new-section')return await sectionEditor();
   if(e.target.id==='ops-edit-cancel'){$('#ops-content-editor').innerHTML='';return}
   if(e.target.id==='ops-log-prev'){offset=Math.max(0,offset-50);return await logs()}
   if(e.target.id==='ops-log-next'){offset+=50;return await logs()}
   if(e.target.id==='ops-log-export'){const p=params();p.set('export','csv');location.href='/api/admin/ops/logs?'+p;return}
   if(e.target.id==='ops-log-verify'){const d=await api('admin/ops/integrity','POST',{});return status(d.ok?`Audit signatures verified for ${d.checked} records.`:'Audit integrity failed. Preserve the database and open PP-AUDIT in the error reference.')}
   if(e.target.id==='ops-run-health'){e.target.disabled=true;const d=await api('admin/ops/diagnostics','POST',{});$('#ops-health-results').innerHTML=`<h4>${d.ok?'All checks passed':'Some checks need attention'}</h4>`+d.checks.map(x=>`<p>${x.ok?'✓':'⚠'} <strong>${esc(x.name)}</strong>: ${esc(x.detail)}</p>`).join('')+`<p>${d.jobs.images} image jobs and ${d.jobs.audits} image audits in progress.</p>`;e.target.disabled=false;return}
   if(e.target.id==='ops-backup'){e.target.disabled=true;const d=await api('admin/ops/backup','POST',{});e.target.disabled=false;return status(d.message+' '+d.name+' · SHA256 '+d.sha256)}
   if(e.target.id==='ops-cache-clear'){const d=await api('admin/ops/maintenance','POST',{action:'clear_catalog_cache'});return status(d.message)}
  }catch(error){if(e.target.tagName==='BUTTON')e.target.disabled=false;failure(error)}
 });
 document.addEventListener('change',async e=>{if(e.target.id!=='ops-content-photo'||!e.target.files[0])return;try{if(editing.dirty)throw new Error('Save your text changes before replacing the image.');e.target.disabled=true;const image=await bridge.uploadImage(e.target.files[0]);await api('admin/ops/content/image','POST',{id:editing.id,kind:editing.kind,revision:editing.revision,image:image.image});await editRecord(editing.id,editing.kind);status('Replacement image saved.')}catch(error){failure(error)}finally{e.target.disabled=false}});
 document.addEventListener('submit',async e=>{
  const f=e.target;if(!f.id.startsWith('ops-')&&!f.classList.contains('ops-integration'))return;e.preventDefault();const button=f.querySelector('button[type=submit],button:not([type])');if(button)button.disabled=true;
  try{
   if(f.id==='ops-log-filter'){filter={};for(const [k,v] of new FormData(f))if(v)filter[k]=['from','to'].includes(k)?String(new Date(v).getTime()/1000):v;filter.errors=f.elements.errors.checked?'1':'';offset=0;await logs()}
   else if(f.id==='ops-content-search'){contentQuery=f.elements.q.value.trim();$('#ops-content-editor').innerHTML='';await content(contentKind)}
   else if(f.id==='ops-metrics-form')await metrics(f.elements.days.value);
   else if(f.id==='ops-error-search')await errors(f.elements.q.value);
   else if(f.id==='ops-user-delete-form'){
    $('#ops-delete-error').textContent='';
    const result=await api('admin/ops/users','DELETE',{id:deleteTarget.id,...Object.fromEntries(new FormData(f))});
    deleteDialog.close();
    await show('users');
    status(result.message);
   }
   else if(f.id==='ops-credential-form'){
    const {id,action}=credentialTarget,data=Object.fromEntries(new FormData(f));
    $('#ops-credential-error').textContent='';
    if(action==='password'&&data.password!==data.confirmation)throw new Error('The new passwords do not match.');
    delete data.confirmation;
    const result=await api('admin/ops/users/'+action,'POST',{id,...data});
    credentialDialog.close();
    if(action==='password'&&id===editingUser.current_user_id){location.reload();return;}
    status(result.message);
   }
   else if(f.id==='ops-user-form'){const d={id:editingUser.id,disabled:f.elements.disabled.checked,revoke_sessions:f.elements.revoke.checked};if(info.full_admin){d.name=f.elements.name.value.trim();d.role=f.elements.role.value;d.allow=[];d.deny=[];for(const key of Object.keys(info.permission_labels)){const value=f.elements['perm-'+key].value;if(value!=='default')d[value].push(key)}}await api('admin/ops/users','PATCH',d);await bridge.refresh();await open('users');status('Account access saved.')}
   else if(f.id==='ops-content-form'){const changes=Object.fromEntries(Array.from(new FormData(f)).filter(([key,value])=>editing.original[key]!==value));if(!Object.keys(changes).length)return status('No fields changed.');if('qty' in changes)changes.qty=Number(changes.qty);if('is_food' in changes)changes.is_food=changes.is_food==='true';for(const key of ['ingredients','instructions'])if(key in changes)changes[key]=changes[key].split('\n').filter(line=>line.trim());await api('admin/ops/content','PATCH',{id:editing.id,kind:editing.kind,revision:editing.revision,changes});await content(contentKind,contentOffset);$('#ops-content-editor').innerHTML='';status('Saved record updated.');await bridge.refresh()}
   else if(f.id==='ops-section-form'){const d=Object.fromEntries(new FormData(f));d.position=Number(d.position);d.archived=f.elements.archived.checked;if(sectionEditing)d.id=sectionEditing;await api('admin/ops/sections',sectionEditing?'PUT':'POST',d);window.dispatchEvent(new Event('pantry-sections-updated'));await sections();status('Home inventory section saved.')}
   else if(f.classList.contains('ops-integration')){await api('admin/ops/integrations','PUT',{provider:f.dataset.provider,enabled:f.elements.enabled.checked,notes:f.elements.notes.value});status('Recipe connection settings saved.')}
  }catch(error){if(f.id==='ops-user-delete-form')$('#ops-delete-error').textContent=error.message;else if(f.id==='ops-credential-form')$('#ops-credential-error').textContent=error.message;else failure(error)}finally{if(button)button.disabled=false}
 });
 function report(kind,error_class,filename,line){if(!bridge.current())return;let asset='unknown';try{asset=new URL(filename||'',location.href).pathname.split('/').pop()}catch{}api('telemetry','POST',{kind,error_class,asset,line:Number(line)||0}).catch(()=>{})}
 window.addEventListener('error',e=>{if(e.message)report('script',e.error?.name||'Error',e.filename,e.lineno)});window.addEventListener('unhandledrejection',e=>report('promise',e.reason?.name||'UnhandledRejection','',0));
 window.PantryAdmin={open};
})();
