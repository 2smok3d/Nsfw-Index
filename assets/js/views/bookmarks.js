/* Noir Index — video bookmarks. The app never fetches or previews these
   links; you paste one in yourself (or capture it with the bookmarklet,
   which reads the page you're already on) and it's stored locally,
   nothing more. Search/add/edit/export/import all operate on that same
   local list — nothing here ever leaves the browser.

   Layout puts the list first: the page is mostly visited to find
   something already saved, so search + the list sit at the top and
   adding is one button that opens the same sheet editing uses. */
(function(){
 const S={activeTags:new Set(),query:'',editId:null,opener:null};
 const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const norm=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\p{M}]/gu,'');
 const $=id=>document.getElementById(id);
 function isHttpUrl(s){if(/\s/.test(s))return false;try{const u=new URL(s);return u.protocol==='http:'||u.protocol==='https:'}catch(e){return false}}
 function popularTags(list,n){const f={};list.forEach(b=>(b.tags||[]).forEach(t=>f[t]=(f[t]||0)+1));return Object.keys(f).sort((a,b)=>f[b]-f[a]).slice(0,n)}
 function filtering(){return S.activeTags.size>0||!!S.query.trim()}
 function filtered(all){
  let list=S.activeTags.size?all.filter(b=>(b.tags||[]).some(t=>S.activeTags.has(t))):all;
  if(S.query.trim()){
   const q=norm(S.query);
   list=list.filter(b=>norm([b.title,b.note,NB.hostOf(b.url),...(b.tags||[])].join(' ')).includes(q));
  }
  return list;
 }

 // The bookmarklet: dragged to the browser's bookmarks bar, it runs
 // IN the page you're currently viewing — so reading that page's own
 // <title>/og: tags isn't a cross-origin fetch, it's the browser's
 // native same-page access, triggered by you. It only ever opens this
 // app's own Bookmarks page with those values as a prefilled draft;
 // nothing is sent anywhere and nothing auto-saves.
 function bookmarkletHref(){
  const target=location.origin+location.pathname+'#/bookmarks';
  const src=[
   '(function(){',
   'var d=document;',
   'function og(p){var m=d.querySelector(\'meta[property="og:\'+p+\'"]\');return m?m.content:""}',
   'var t=og("title")||d.title||"";',
   'var n=og("description")||"";',
   'var u=location.href;',
   'var b='+JSON.stringify(target)+';',
   'var q="?add=1&url="+encodeURIComponent(u)+"&title="+encodeURIComponent(t)+"&note="+encodeURIComponent(n);',
   'window.open(b+q,"_blank");',
   '})();',
  ].join('');
  return 'javascript:'+encodeURIComponent(src);
 }

 function card(b){
  const label=b.title||NB.hostOf(b.url);
  return `<a class="card richer-card faved" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">
    <div class="c-title-row">${NB.siteIcon(label,b.url)}<div class="c-name">${esc(label)}</div></div>
    ${b.note?`<div class="c-note">${esc(b.note)}</div>`:''}
    <div class="site-card-meta">${(b.tags||[]).slice(0,3).map(t=>`<span class="site-meta-chip">${esc(t)}</span>`).join('')}<span class="site-meta-chip">${esc(NB.hostOf(b.url))}</span></div>
    <div class="card-fav-group">
      <button class="c-fav" data-edit="${esc(b.id)}" title="Edit" aria-label="Edit ${esc(label)}">✎</button>
      <button class="c-fav on" data-remove="${esc(b.id)}" title="Remove" aria-label="Remove ${esc(label)} from saved">✕</button>
    </div>
  </a>`;
 }

 function renderList(){
  const el=$('bmList');
  if(!el)return;
  const all=Store.getVideoBookmarks(),list=filtered(all);
  const tags=popularTags(all,16);
  $('bmTagsRow').style.display=tags.length?'':'none';
  $('bmTags').innerHTML=tags.map(t=>`<button class="chip crimson${S.activeTags.has(t)?' on':''}" data-tag="${esc(t)}" aria-pressed="${S.activeTags.has(t)}">${esc(t)}</button>`).join('')
   +(filtering()?`<button class="chip" id="bmClear">✕ Clear filters</button>`:'');
  $('bmCount').textContent=all.length?(filtering()?`${list.length} of ${all.length}`:`${all.length} saved`):'';
  if(!all.length){
   el.innerHTML=`<div class="empty"><div class="empty-icon">♥</div><div class="empty-txt">Nothing saved yet. Tap <strong>+ Add</strong> and paste a video's link, or set up one-click saving below.</div></div>`;
  }else if(!list.length){
   el.innerHTML=`<div class="empty"><div class="empty-icon">⌕</div><div class="empty-txt">No matches for this search or tag filter.</div></div>`;
  }else{
   el.innerHTML=`<div class="card-grid bm-grid">${list.map(card).join('')}</div>`;
  }
  wire();
 }

 // ── add/edit sheet — one form, two modes (S.editId null = adding) ──
 function openSheet(mode,values,opener){
  S.editId=mode==='edit'?values.id:null;
  S.opener=opener||document.activeElement;
  $('sheetTitle').textContent=mode==='edit'?'Edit bookmark':'Add a video';
  $('sheetSave').textContent=mode==='edit'?'Save changes':'Add bookmark';
  $('fUrl').value=values.url||'';
  $('fTitle').value=values.title||'';
  $('fNote').value=values.note||'';
  $('fTags').value=(values.tags||[]).join(', ');
  $('bmSheet').classList.add('open');
  // synchronously, never on a timer: a deferred focus can land after the
  // user has already moved to another field and drag their typing back
  // into this one — and iOS only raises the keyboard for a focus() made
  // inside the tap itself
  (values.url?$('fTitle'):$('fUrl')).focus();
 }
 function closeSheet(){
  $('bmSheet').classList.remove('open');
  S.editId=null;
  if(S.opener&&document.contains(S.opener))S.opener.focus();
  S.opener=null;
 }
 function saveSheet(){
  const url=$('fUrl').value.trim();
  if(!isHttpUrl(url)){toast('Needs a valid http(s) link');$('fUrl').focus();return}
  const fields={url,title:$('fTitle').value,note:$('fNote').value,tags:$('fTags').value.split(',')};
  if(S.editId){
   Store.updateVideoBookmark(S.editId,fields);
   toast('Saved ✓','gold');
  }else{
   const dupe=Store.getVideoBookmarks().find(b=>b.url===url);
   if(dupe){
    toast('Already saved — opened it for editing','gold');
    openSheet('edit',dupe,S.opener);
    return;
   }
   Store.addVideoBookmark(fields);
   toast('Bookmarked ♥','crimson');
  }
  closeSheet();
  renderList();
 }

 function removeWithUndo(id){
  const removed=Store.removeVideoBookmark(id);
  if(!removed)return;
  renderList();
  toast('Removed',null,{label:'Undo',onClick:()=>{Store.restoreVideoBookmark(removed.entry,removed.index);renderList()}});
 }

 function exportBookmarks(){
  const all=Store.getVideoBookmarks();
  if(!all.length){toast('Nothing to export yet');return}
  const url=URL.createObjectURL(new Blob([JSON.stringify(all,null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;
  a.download=`noir-index-bookmarks-${new Date().toISOString().slice(0,10)}.json`;
  // Firefox only honors .click() on an anchor that's in the document,
  // and revoking the URL synchronously can cancel the download before
  // the browser has started reading it
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast(`Exported ${all.length} bookmark${all.length===1?'':'s'}`,'gold');
 }
 function importBookmarks(file){
  const reader=new FileReader();
  reader.onload=()=>{
   let incoming;
   try{incoming=JSON.parse(reader.result)}catch(e){toast("That file isn't valid JSON");return}
   if(!Array.isArray(incoming)){toast('Expected a bookmarks export file');return}
   const seen=new Set(Store.getVideoBookmarks().map(b=>b.url));
   let added=0;
   // oldest first, so addVideoBookmark's unshift leaves them in the
   // same newest-first order they were exported in
   incoming.slice().reverse().forEach(b=>{
    if(!b||!isHttpUrl(b.url)||seen.has(b.url))return;
    Store.addVideoBookmark({url:b.url,title:b.title,note:b.note,tags:Array.isArray(b.tags)?b.tags:[]});
    seen.add(b.url);
    added++;
   });
   toast(added?`Imported ${added} bookmark${added===1?'':'s'}`:'Nothing new to import','gold');
   renderList();
  };
  reader.readAsText(file);
 }

 function wire(){
  document.querySelectorAll('[data-tag]').forEach(b=>b.onclick=()=>{const t=b.dataset.tag;S.activeTags.has(t)?S.activeTags.delete(t):S.activeTags.add(t);renderList()});
  const clear=$('bmClear');
  if(clear)clear.onclick=()=>{S.activeTags.clear();S.query='';$('bmSearch').value='';renderList();$('bmSearch').focus()};
  document.querySelectorAll('[data-remove]').forEach(b=>b.addEventListener('click',e=>{
   e.preventDefault();e.stopPropagation();
   removeWithUndo(b.dataset.remove);
  }));
  document.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',e=>{
   e.preventDefault();e.stopPropagation();
   const bm=Store.getVideoBookmarks().find(x=>x.id===b.dataset.edit);
   if(bm)openSheet('edit',bm,b);
  }));
 }

 function render(container,params){
  S.activeTags=new Set();S.query='';S.editId=null;S.opener=null;
  NB.configureHeader(null);

  const prefill=params&&params.get('add')==='1'?{
   url:params.get('url')||'', title:params.get('title')||'', note:params.get('note')||'',
  }:null;

  container.innerHTML=`<div class="bm-head">
     <div><div class="eyebrow" style="margin-bottom:6px">Saved</div><h1 style="font-size:1.6rem">Your videos <span class="bm-count" id="bmCount"></span></h1></div>
     <button class="btn btn-gold" id="bmAddBtn" style="width:auto;padding:10px 18px">+ Add</button>
   </div>

   <div class="panel bm-toolbar">
     <input id="bmSearch" type="search" placeholder="Search titles, notes, tags, sites…" aria-label="Search your saved videos" autocomplete="off">
     <div id="bmTagsRow"><div id="bmTags" class="chip-row" style="margin-top:10px"></div></div>
   </div>
   <div id="bmList"></div>

   <details class="panel bm-more">
     <summary>One-click saving, backup &amp; restore</summary>
     <div class="small" style="margin:12px 0 10px">Drag this to your bookmarks bar once, then click it while viewing any video — it opens this page with the video's real title already filled in, ready to save.</div>
     <a class="btn btn-ghost" style="width:auto;padding:9px 16px;cursor:grab" href="${bookmarkletHref()}" onclick="return false" title="Drag me to your bookmarks bar">♥ Save to Noir Index</a>
     <div class="small" style="margin:18px 0 10px">Your saved videos only exist in this browser. Export a copy to keep them safe, or import one to move them to another device.</div>
     <div class="btn-row">
       <button class="btn btn-ghost" id="bmExport" style="width:auto;padding:9px 14px">⇩ Export</button>
       <button class="btn btn-ghost" id="bmImportBtn" style="width:auto;padding:9px 14px">⇧ Import</button>
       <input type="file" id="bmImportFile" accept="application/json,.json" style="display:none">
     </div>
   </details>`;

  // The sheet lives on <body>, not inside the view: #main is its own
  // stacking context (z-index:1), so anything rendered in it sits under
  // the mobile tab bar no matter its z-index — which hid Cancel.
  const sheet=document.createElement('div');
  sheet.className='modal-bg';
  sheet.id='bmSheet';
  sheet.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
     <div class="sheet-handle"></div>
     <div class="sheet-title" id="sheetTitle">Add a video</div>
     <div class="field"><label for="fUrl">Video URL</label><input id="fUrl" type="url" placeholder="https://…" autocomplete="off"></div>
     <div class="field"><label for="fTitle">Title <span class="opt">optional</span></label><input id="fTitle" type="text" placeholder="What is it?" autocomplete="off"></div>
     <div class="field"><label for="fNote">Note <span class="opt">optional</span></label><input id="fNote" type="text" placeholder="Anything to remember about it" autocomplete="off"></div>
     <div class="field"><label for="fTags">Tags <span class="opt">optional, comma separated</span></label><input id="fTags" type="text" placeholder="femdom, findom…" autocomplete="off"></div>
     <div class="btn-row">
       <button class="btn btn-gold" id="sheetSave" style="width:auto;padding:10px 18px">Add bookmark</button>
       <button class="btn btn-ghost" id="sheetCancel" style="width:auto;padding:10px 18px">Cancel</button>
     </div>
   </div>`;
  document.getElementById('bmSheet')?.remove();
  document.body.appendChild(sheet);

  $('bmAddBtn').onclick=e=>openSheet('add',{},e.currentTarget);

  const searchEl=$('bmSearch');
  searchEl.addEventListener('input',()=>{S.query=searchEl.value;renderList()});

  $('bmExport').onclick=exportBookmarks;
  const importFile=$('bmImportFile');
  $('bmImportBtn').onclick=()=>importFile.click();
  importFile.addEventListener('change',()=>{
   if(importFile.files[0])importBookmarks(importFile.files[0]);
   importFile.value='';
  });

  sheet.addEventListener('click',e=>{if(e.target===sheet)closeSheet()});
  sheet.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();closeSheet()}});
  $('sheetSave').onclick=saveSheet;
  $('sheetCancel').onclick=closeSheet;
  ['fUrl','fTitle','fNote','fTags'].forEach(id=>$(id).addEventListener('keydown',e=>{if(e.key==='Enter')saveSheet()}));

  renderList();

  if(prefill){
   history.replaceState(null,'',location.pathname+location.search+'#/bookmarks');
   openSheet('add',prefill,$('bmAddBtn'));
   if(prefill.url)toast('Review the captured details, then save','gold');
  }

  return()=>sheet.remove();
 }
 Router.register('/bookmarks',{id:'bookmarks',title:'Saved — Noir Index',render});
})();
