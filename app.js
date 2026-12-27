(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const state = { documents: [], filter: 'all', query: '' };
  const allowed = new Set(['pdf','doc','docx','ppt','pptx','xls','xlsx','txt','zip']);
  const taskPattern = /(^|\b)(tugas|laporan|makalah|praktikum|uts|uas|kuis|quiz|ujian)(\b|\d)/i;

  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const extensionOf = name => { const p=String(name||'').split('.'); return p.length>1?p.pop().toUpperCase():'FILE'; };
  function inferCategory(name, category='') {
    const cat=String(category).toLowerCase();
    if(cat.includes('tugas')) return 'tugas';
    if(cat.includes('materi')) return 'materi';
    return taskPattern.test(String(name||'').toLowerCase().replace(/[_-]+/g,' '))?'tugas':'materi';
  }
  function normalizeGitHub(file) {
    const ext=extensionOf(file.name).toLowerCase();
    if(!allowed.has(ext)) return null;
    return {id:'github:'+file.name,title:file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim(),description:'Dokumen '+ext.toUpperCase()+' dari folder arsip GitHub.',category:inferCategory(file.name),extension:ext.toUpperCase(),url:file.download_url||file.html_url,source:'GitHub'};
  }
  function normalizeSupabase(file,client) {
    const ext=extensionOf(file.file_name).toLowerCase();
    if(!allowed.has(ext)) return null;
    const url=client.storage.from('materi-tugas').getPublicUrl(file.storage_path).data.publicUrl;
    return {id:'supabase:'+file.id,title:String(file.file_name||'Dokumen').replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim(),description:file.description||'Dokumen '+ext.toUpperCase()+' yang diunggah melalui Admin Upload.',category:inferCategory(file.file_name,file.category),extension:ext.toUpperCase(),url,source:'Admin Upload'};
  }
  function render() {
    const query=state.query.trim().toLowerCase();
    const items=state.documents.filter(item=>(state.filter==='all'||item.category===state.filter)&&[item.title,item.description,item.category,item.extension].join(' ').toLowerCase().includes(query));
    $('#documentCount').textContent=items.length+' dokumen ditampilkan';
    $('#allCount').textContent=state.documents.length;
    $('#materiCount').textContent=state.documents.filter(x=>x.category==='materi').length;
    $('#tugasCount').textContent=state.documents.filter(x=>x.category==='tugas').length;
    const box=$('#documentList');
    if(!items.length){box.innerHTML='<div class="empty-state"><span class="material-symbols-rounded">folder_off</span><strong>'+(state.documents.length?'Dokumen tidak ditemukan':'Belum ada dokumen')+'</strong><p>'+(state.documents.length?'Coba kata kunci atau kategori yang berbeda.':'Unggah dokumen melalui Admin Upload atau tambahkan file ke folder assets di GitHub.')+'</p></div>';return;}
    box.innerHTML=items.map(item=>'<article class="document-card"><div class="document-card-top"><span class="document-icon '+(item.category==='tugas'?'task':'')+'"><span class="material-symbols-rounded">'+(item.category==='tugas'?'assignment':'menu_book')+'</span></span><span class="file-badge">'+escapeHTML(item.extension)+'</span></div><h3>'+escapeHTML(item.title)+'</h3><p class="document-description">'+escapeHTML(item.description)+'</p><div class="document-card-bottom"><span class="document-category">'+(item.category==='tugas'?'Tugas kuliah':'Materi kuliah')+' · '+escapeHTML(item.source)+'</span><a class="document-open" href="'+escapeHTML(item.url||'#')+'" target="_blank" rel="noopener noreferrer">Buka file <span class="material-symbols-rounded">arrow_outward</span></a></div></article>').join('');
  }
  async function loadGitHub() {
    const url='https://api.github.com/repos/amindani/Mahasiswa-Dasboard/contents/assets?ref=main';
    const response=await fetch(url,{headers:{Accept:'application/vnd.github+json'}});
    if(!response.ok) throw new Error('GitHub API '+response.status);
    const files=await response.json();
    return Array.isArray(files)?files.filter(f=>f.type==='file').map(normalizeGitHub).filter(Boolean):[];
  }
  async function loadSupabase() {
    if(!window.supabase||!window.SUPABASE_URL||!window.SUPABASE_ANON_KEY||String(window.SUPABASE_URL).includes('GANTI_')||String(window.SUPABASE_ANON_KEY).includes('GANTI_')) return [];
    const client=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_ANON_KEY);
    const {data,error}=await client.from('documents').select('id,file_name,storage_path,category,description,created_at').order('created_at',{ascending:false});
    if(error) throw error;
    return (data||[]).map(f=>normalizeSupabase(f,client)).filter(Boolean);
  }
  async function loadDocuments() {
    const results=await Promise.allSettled([loadGitHub(),loadSupabase()]);
    const gh=results[0].status==='fulfilled'?results[0].value:[];
    const sb=results[1].status==='fulfilled'?results[1].value:[];
    const seen=new Set();
    state.documents=[...sb,...gh].filter(item=>{const key=item.title.toLowerCase()+'|'+item.extension.toLowerCase();if(seen.has(key))return false;seen.add(key);return true;}).sort((a,b)=>a.title.localeCompare(b.title,'id'));
    const warnings=[];
    if(results[0].status==='rejected') warnings.push('Arsip GitHub belum dapat dibaca.');
    if(results[1].status==='rejected') warnings.push('Arsip Admin Upload belum dapat disinkronkan.');
    $('#archiveNote').textContent=warnings.length?warnings.join(' ')+' Periksa koneksi atau konfigurasi Supabase.':'Arsip disinkronkan dari folder assets GitHub dan file yang diunggah melalui Admin Upload.';
    render();
  }
  function initTheme() {
    const button=$('#themeToggle');
    if(localStorage.getItem('dashboard-theme')==='dark') document.body.classList.add('dark-theme');
    const update=()=>{const dark=document.body.classList.contains('dark-theme');button.innerHTML='<span class="material-symbols-rounded">'+(dark?'light_mode':'dark_mode')+'</span>';button.setAttribute('aria-label',dark?'Aktifkan mode terang':'Aktifkan mode gelap');document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#111827':'#f4f6fb');};
    update();
    button?.addEventListener('click',()=>{document.body.classList.toggle('dark-theme');localStorage.setItem('dashboard-theme',document.body.classList.contains('dark-theme')?'dark':'light');update();});
  }
  function initNavigation() {
    const sidebar=$('#sidebar'),backdrop=$('#sidebarBackdrop'),menu=$('#menuToggle');
    const close=()=>{sidebar.classList.remove('sidebar-open');backdrop.classList.remove('show');menu.setAttribute('aria-expanded','false');};
    menu?.addEventListener('click',()=>{const open=sidebar.classList.toggle('sidebar-open');backdrop.classList.toggle('show',open);menu.setAttribute('aria-expanded',String(open));});
    backdrop?.addEventListener('click',close);
    $$('.nav-link').forEach(link=>link.addEventListener('click',()=>{$$('.nav-link').forEach(x=>x.classList.remove('active'));link.classList.add('active');close();}));
    document.addEventListener('keydown',e=>{if(e.key==='Escape')close();if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();$('#searchDocument')?.focus();}});
  }
  document.addEventListener('DOMContentLoaded',()=>{
    initTheme();initNavigation();
    $('#searchDocument')?.addEventListener('input',e=>{state.query=e.target.value;render();});
    $$('.filter-button').forEach(button=>button.addEventListener('click',()=>{state.filter=button.dataset.filter||'all';$$('.filter-button').forEach(x=>x.classList.toggle('active',x===button));render();}));
    const now=new Date();
    $('#year').textContent=now.getFullYear();
    $('#todayLabel').textContent=new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(now);
    loadDocuments().catch(error=>{console.error('Gagal memuat arsip akademik:',error);$('#documentList').innerHTML='<div class="empty-state"><span class="material-symbols-rounded">cloud_off</span><strong>Arsip belum dapat dimuat</strong><p>Periksa koneksi internet dan muat ulang halaman.</p></div>';$('#documentCount').textContent='Gagal memuat dokumen';});
  });
})();