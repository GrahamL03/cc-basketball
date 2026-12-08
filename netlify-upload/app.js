import {ZONES,GRADES,uid,activeShots,pct,summarize,summarizeMedia,newShot,toCSV} from './model.js';
import {Store,usesNetlify} from './store.js';
const $=id=>document.getElementById(id);
const config=window.CC_CONFIG||{};
const netlifyMode=usesNetlify(config);
const demo=!netlifyMode&&(!config.apiKey||!config.databaseURL);
const useRoleSelection=netlifyMode||config.backend==='netlify';
let store,state={},draft=null,busy=false,contextBusy=false,selecting=false,messageTimer,gradingId=null,gameReady=false;
let dashboardTab='summary',dashboardPeriod='All',dashboardFilter='all',courtMode='results';
let mediaPeriod='All';
const can=role=>!!store?.user && store.can(role);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const zoneName=id=>id==='ft'?'Free throw':ZONES.find(z=>z.id===id)?.name||id;
const short=id=>id?.slice(0,8)||'—';
const ownsOrCoaches=s=>store?.user?.role==='coach'||s.createdBy===store?.user?.uid;
function tell(message){$('message').textContent=message;$('message').hidden=false;clearTimeout(messageTimer);messageTimer=setTimeout(()=>$('message').hidden=true,9000);}
function court(interactive,shots=[],mode='results'){
  return `<svg viewBox="0 0 340 260" class="court" aria-label="Basketball half court${interactive?' zone selection':''}" role="${interactive?'group':'img'}">${ZONES.map(z=>`<path class="zone ${draft?.zone===z.id&&interactive?'selected':''}" d="${z.path}" ${interactive?`data-zone="${z.id}" role="button" tabindex="0" aria-label="${z.name}" aria-pressed="${draft?.zone===z.id}"`:''}/>`).join('')}<path class="court-line" d="M8 8H332V250H8Z M128 8V139H212V8 M149 25H191 M170 25V37 M161 42a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M128 139a42 42 0 0 0 84 0"/>${ZONES.map(z=>{
    const attempts=shots.filter(s=>s.zone===z.id);const label=z.id==='left-corner'?'L corner':z.id==='right-corner'?'R corner':z.name.replace(' midrange',' mid').replace(' wing 3',' wing');
    const compact=['paint','center-mid','top'].includes(z.id),labelY=!interactive&&z.id==='top'?218:z.y;
    const markers=attempts.slice(0,compact?4:12).map((s,i)=>`<text class="marker ${s.made?'made':'missed'}" x="${z.x+(i%4-1.5)*11}" y="${z.id==='top'?200:z.y+29+Math.floor(i/4)*12}">${s.made?'●':'×'}</text>`).join('');
    if(!interactive&&mode==='quality'){
      const counts=GRADES.map(g=>attempts.filter(s=>s.grade===g).length),width=['left-corner','right-corner'].includes(z.id)?32:62,y=['paint','center-mid'].includes(z.id)?labelY-10:labelY;
      let offset=0;
      const bars=counts.map((n,i)=>{const w=attempts.length?width*n/attempts.length:0,x=z.x-width/2+offset;offset+=w;return `<rect class="court-grade-fill grade-${GRADES[i].toLowerCase()}" x="${x}" y="${y+21}" width="${w}" height="6"/>`;}).join('');
      return `<g><title>${esc(z.name)}: ${GRADES.map((g,i)=>`${g} ${counts[i]}`).join(', ')}</title><text x="${z.x}" y="${y}">${esc(label)}</text><text class="court-grade-count" x="${z.x}" y="${y+15}">${counts.slice(0,3).map((n,i)=>`<tspan class="grade-${GRADES[i].toLowerCase()}">${i?' / ':''}${n}</tspan>`).join('')}</text><rect class="court-grade-track" x="${z.x-width/2}" y="${y+21}" width="${width}" height="6"/>${bars}${counts[3]+counts[4]?`<text class="court-unresolved" x="${z.x}" y="${y+38}">P${counts[4]} R${counts[3]}</text>`:''}</g>`;
    }
    return `<text x="${z.x}" y="${labelY}">${esc(label)}</text>${!interactive?`<text x="${z.x}" y="${labelY+15}">${attempts.filter(s=>s.made).length}/${attempts.length}</text>${markers}`:''}`;
  }).join('')}</svg>`;
}
function row(shot,grading=false,showContext=true){
  return `<article class="shot-row" data-shot-id="${esc(shot.id)}"><div class="shot-heading"><div><span class="shot-id" title="${esc(shot.id)}">#${short(shot.id)}</span> · ${esc(shot.period)}<br><b>${esc(zoneName(shot.zone))} · ${shot.made?'Make':'Miss'}</b></div><span class="badge ${shot.grade.toLowerCase()}">${esc(shot.grade)}</span></div>${showContext?`<div class="shot-meta">${shot.possessionId?`${esc(shot.type)} · ${shot.reversals} reversal${shot.reversals===1?'':'s'}${grading?` · Poss. ${short(shot.possessionId)}`:''}`:'No possession context · quality tracker has not started a possession'}</div>`:''}${grading?`<div class="grade-buttons">${GRADES.filter(g=>g!=='Pending').map(g=>`<button data-grade="${g}" data-id="${shot.id}" aria-pressed="${shot.grade===g}" ${!can('shots')||busy?'disabled':''}>${g}</button>`).join('')}</div>`:''}</article>`;
}
const rows=(shots,grading=false,showContext=true)=>shots.length?shots.map(s=>row(s,grading,showContext)).join(''):'<p class="empty">No attempts yet.</p>';
function renderDashboard(allShots){
  const shots=allShots.filter(s=>dashboardPeriod==='All'||s.period===dashboardPeriod),s=summarize(shots);
  const pending=s.grades.Pending,review=s.grades.Review,unresolved=shots.filter(s=>['Pending','Review'].includes(s.grade));
  $('dashboard-scope').textContent=`${shots.length} attempt${shots.length===1?'':'s'} · ${dashboardPeriod==='All'?'full game':dashboardPeriod}`;
  $('stats').innerHTML=`<article class="coach-feature"><span>Half-court FG · 2+ reversals</span><div class="feature-numbers"><strong>${pct(s.swungMakes,s.swung.length)}</strong><span>${s.swungMakes} / ${s.swung.length}<small>makes / attempts</small></span></div><p>${s.swung.length?'Field goals only · '+s.swung.length+' qualifying attempt'+(s.swung.length===1?'':'s'):'No qualifying field-goal attempts yet'}</p></article>`+
    [['Overall field goals',s.fgm,s.fg.length],['Free throws',s.ftm,s.ft.length]].map(([label,m,a])=>`<article class="coach-small"><span>${label}</span><strong>${pct(m,a)}</strong><small>${m} / ${a} makes / attempts</small></article>`).join('');
  const graded=shots.length-pending-review;
  $('grade-coverage').textContent=`${graded}/${shots.length} graded`;
  $('grades').innerHTML=['Gold','Silver','Bronze'].map(g=>`<div class="${g.toLowerCase()}"><span>${g}</span><strong>${s.grades[g]}</strong></div>`).join('');
  $('quality-distribution').innerHTML=GRADES.map(g=>`<span class="distribution-${g.toLowerCase()}" style="width:${shots.length?100*s.grades[g]/shots.length:0}%"></span>`).join('');
  $('attention-jump').innerHTML=`<span><b>${pending}</b> Pending</span><span><b>${review}</b> Review</span><span class="attention-action">${pending+review?'View shots':shots.length?'All graded':'No attempts'}</span>`;
  $('attention-jump').disabled=!unresolved.length;
  $('dashboard-court').innerHTML=court(false,s.fg,courtMode);
  document.querySelectorAll('[data-court-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.courtMode===courtMode)));
  $('court-legend').innerHTML=courtMode==='quality'?GRADES.map(g=>`<span class="court-legend-${g.toLowerCase()}"><i></i>${g}</span>`).join(''):'<span class="made-key">● Make</span><span class="miss-key">× Miss</span>';
  $('court-note').textContent=courtMode==='quality'?'Counts: Gold / Silver / Bronze. Bars show all attempts by grade; P = Pending, R = Review. Free throws excluded.':'Grouped by zone, not exact location. Totals include every field-goal attempt.';
  $('zone-table').innerHTML=`<table class="zone-summary"><thead><tr><th>Zone</th><th>M / A</th><th>Share</th></tr></thead><tbody>${ZONES.map(z=>{const a=s.fg.filter(s=>s.zone===z.id),share=s.fg.length?100*a.length/s.fg.length:0;return `<tr><td><span>${z.name}</span><div class="zone-share-track"><span style="width:${share}%"></span></div></td><td>${a.filter(s=>s.made).length} / ${a.length}</td><td>${pct(a.length,s.fg.length)}</td></tr>`;}).join('')}</tbody></table>`;
  $('recent-heading').textContent=dashboardFilter==='unresolved'?'Pending / Review':'Recent shots';
  $('dashboard-list').innerHTML=dashboardFilter==='unresolved'?(unresolved.length?rows(unresolved):'<p class="empty">No Pending or Review shots in this period.</p>'):rows(shots.slice(0,20));
  document.querySelectorAll('[data-dashboard-tab]').forEach(b=>{const active=b.dataset.dashboardTab===dashboardTab;b.setAttribute('aria-selected',String(active));$('dash-'+b.dataset.dashboardTab).hidden=!active;});
  document.querySelectorAll('[data-shot-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.shotFilter===dashboardFilter)));
}
function renderMedia(allShots){
  const shots=allShots.filter(s=>mediaPeriod==='All'||s.period===mediaPeriod),s=summarizeMedia(shots);
  $('media-scope').textContent=`${shots.length} attempt${shots.length===1?'':'s'}`;
  $('media-stats').innerHTML=`<article class="coach-feature"><span>Tracked CC points${mediaPeriod==='All'?'':' · '+esc(mediaPeriod)}</span><div class="feature-numbers"><strong>${s.points}</strong><span>${s.threeMade}<small>three-pointers made</small></span></div><p>From made shots and free throws</p></article>`+
    [['Field goals',s.fgm,s.fga],['2-point shots',s.twoMade,s.twoAttempts],['3-point shots',s.threeMade,s.threeAttempts],['Free throws',s.ftm,s.fta]].map(([label,m,a])=>`<article class="coach-small"><span>${label}</span><strong>${pct(m,a)}</strong><small>${m} / ${a} makes / attempts</small></article>`).join('');
  const periodStats=summarizeMedia(allShots).periods;
  $('media-periods').innerHTML=`<table><thead><tr><th>Period</th><th>CC points</th></tr></thead><tbody>${periodStats.map(p=>`<tr><td>${p.period}</td><td>${p.points}</td></tr>`).join('')}</tbody></table>`;
  const update=`CC Basketball${mediaPeriod==='All'?'':' · '+mediaPeriod}: ${s.points} tracked points. FG ${s.fgm}/${s.fga} (${pct(s.fgm,s.fga)}), 3PT ${s.threeMade}/${s.threeAttempts} (${pct(s.threeMade,s.threeAttempts)}), FT ${s.ftm}/${s.fta} (${pct(s.ftm,s.fta)}). Based on logged attempts; verify with the official scorebook.`;
  $('media-update').textContent=update;
  $('media-recent').innerHTML=shots.length?shots.slice(0,15).map(s=>`<article class="shot-row"><div class="shot-heading"><div><b>${esc(zoneName(s.zone))} · ${s.made?'Make':'Miss'}</b><div class="shot-meta">${esc(s.period)} · #${short(s.id)}</div></div><span class="badge ${s.made?'media-made':''}">${s.made?'+'+s.points:'0'} pts</span></div></article>`).join(''):'<p class="empty">No attempts recorded in this period.</p>';
  $('media-copy').disabled=!gameReady;
}
function renderDraft(){
  $('entry-court').innerHTML=court(true);
  $('draft-info').textContent=selecting?'Selecting shot…':draft?`#${short(draft.id)} · ${draft.period} · ${zoneName(draft.zone)}`:'No attempt selected';
  $('cancel-draft').hidden=!draft;$('cancel-draft').disabled=busy;
  for(const id of ['make','miss'])$(id).disabled=!draft||busy||selecting||!store?.can('shots');
  if(draft?.made!==undefined){$('make').disabled||=draft.made===false;$('miss').disabled||=draft.made===true;}
  $('period').disabled=!!draft||selecting||busy;
  $('free-throw').disabled=!!draft||selecting||busy||!store?.can('shots');
}
function render(){
  const shots=activeShots(state),c=state.context;
  $('export').disabled=!gameReady;
  document.querySelectorAll('a[href="#shots"],a[href="#quality"],a[href="#dashboard"],a[href="#media"]').forEach(a=>{
    a.setAttribute('aria-disabled',String(!gameReady));
    const role=a.hash==='#shots'?'shots':a.hash==='#quality'?'quality':a.hash==='#media'?'media':null;
    a.hidden=!!(gameReady&&role&&!can(role));
  });
  document.querySelector('nav').style.setProperty('--nav-count',[...document.querySelectorAll('nav a')].filter(a=>!a.hidden).length);
  $('shot-context').textContent='Select location, then record the result.';
  $('possession-id').textContent=c?`Possession ${short(c.id)}`:'Start a possession here to attach type and reversals to new shots.';
  $('reversal-count').textContent=c?.reversals??0;
  document.querySelectorAll('[data-type]').forEach(b=>{b.classList.toggle('active',c?.type===b.dataset.type);b.setAttribute('aria-pressed',String(c?.type===b.dataset.type));b.disabled=!c||!can('quality')||contextBusy;});
  $('plus').disabled=!c||!can('quality')||contextBusy||c.reversals>=99;
  $('minus').disabled=!c||!can('quality')||contextBusy||c.reversals===0;
  $('new-possession').disabled=!can('quality')||contextBusy;
  $('undo').disabled=busy||!can('shots')||!shots.some(ownsOrCoaches);
  const unresolved=shots.filter(s=>['Pending','Review'].includes(s.grade));
  const resolved=shots.filter(s=>!['Pending','Review'].includes(s.grade));
  $('shot-list').innerHTML=[...unresolved,...resolved.slice(0,10)].map(s=>`${row(s,false,false)}<button class="wide quiet" data-edit-grade="${s.id}" ${!can('shots')||busy?'disabled':''}>${['Pending','Review'].includes(s.grade)?'Grade shot':'Edit grade'} #${short(s.id)}</button>`).join('')||'<p class="empty">No attempts yet.</p>';
  const gradingShot=shots.find(s=>s.id===gradingId);
  $('grade-sheet').hidden=!gradingShot;
  $('grade-entry').innerHTML=gradingShot?row(gradingShot,true,false):'';
  renderDashboard(shots);
  renderMedia(shots);
  renderDraft();
}
function route(){let page=['shots','quality','dashboard','media'].includes(location.hash.slice(1))?location.hash.slice(1):'home';if(!gameReady&&page!=='home'){page='home';history.replaceState(null,'','#home');}if(gameReady&&((page==='shots'&&!can('shots'))||(page==='quality'&&!can('quality'))||(page==='media'&&!can('media')))){page='dashboard';history.replaceState(null,'','#dashboard');}document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==page);document.querySelectorAll('nav a').forEach(a=>{if(a.hash===`#${page}`)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});document.body.dataset.view=page;window.scrollTo(0,0);$('home-footer').hidden=page!=='home';}
window.addEventListener('hashchange',route);
document.addEventListener('click',e=>{const link=e.target.closest('a[aria-disabled="true"]');if(link){e.preventDefault();$('game-code').focus();}});
$('credentials').hidden=demo&&!useRoleSelection;
$('netlify-role-field').hidden=!useRoleSelection;$('email-field').hidden=useRoleSelection;
$('email').required=!demo&&!useRoleSelection;$('password').required=!demo&&!useRoleSelection;
$('password').closest('label').hidden=useRoleSelection;
$('password-label').textContent='Password';
if(netlifyMode)$('setup-note').textContent='Use the same game code on all three phones. Choose the role for this phone.';
$('join-button').textContent='Open game';
$('join-form').addEventListener('submit',async e=>{
  e.preventDefault();$('join-button').disabled=true;
  const game=$('game-code').value.trim().toLowerCase();
  if(!/^[a-z0-9/-]{3,48}$/.test(game)){tell('Use 3–48 letters, numbers, hyphens, or slashes for the game code.');$('join-button').disabled=false;return;}
  if(draft||busy||contextBusy||selecting){tell('Finish the current entry before changing games.');$('join-button').disabled=false;return;}
  store?.close();state={};gradingId=null;gameReady=false;dashboardPeriod='All';dashboardTab='summary';dashboardFilter='all';mediaPeriod='All';$('dashboard-period').value='All';$('media-period').value='All';
  store=new Store(config,game,s=>{state=s;if(store.user)render();},text=>$('connection').textContent=text);
  try{await store.connect(useRoleSelection?$('netlify-role').value:$('email').value.trim(),$('password').value);$('password').value='';gameReady=true;$('game-label').textContent=game;$('identity').textContent=demo?'':`Role: ${store.user.role}`;$('setup-note').textContent=`Current game: ${game}`;render();route();}
  catch(error){store.close();store=null;state={};gameReady=false;render();route();tell(`Could not open game: ${error.message}`);}
  finally{$('join-button').disabled=false;}
});
async function selectZone(zone){
  if(busy||selecting||!can('shots'))return;
  if(draft){tell('Record or cancel the selected attempt before choosing another zone.');return;}
  selecting=true;renderDraft();
  const selectedAt=Date.now(),period=$('period').value;
  try{const context=await store.read('context');draft=newShot({zone,period,context,createdBy:store.user.uid,now:selectedAt});}
  catch(error){tell(`Attempt not selected: ${error.message}`);}
  finally{selecting=false;renderDraft();}
}
$('entry-court').addEventListener('click',e=>{const el=e.target.closest('[data-zone]');if(el)selectZone(el.dataset.zone);});
$('entry-court').addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.dataset.zone){e.preventDefault();selectZone(e.target.dataset.zone);}});
$('free-throw').onclick=()=>selectZone('ft');
$('cancel-draft').onclick=()=>{if(!busy){draft=null;renderDraft();}};
async function logShot(made){
  if(!draft||busy)return;busy=true;render();
  // Keep the same complete payload on retry. A timeout can occur after server acceptance.
  draft.made??=made;
  try{await store.write(`shots/${draft.id}`,draft,'shots');gradingId=draft.zone==='ft'?null:draft.id;draft=null;}
  catch(error){
    // Resolve ambiguous network outcomes without creating a second attempt or changing its grade.
    try{const saved=await store.read(`shots/${draft.id}`);if(saved?.id===draft.id){gradingId=draft.zone==='ft'?null:draft.id;draft=null;await store.refresh();tell('Attempt confirmed saved.');}else throw error;}
    catch{tell(`Save unconfirmed: ${error.message}. Keep this selection and retry the same result when connected.`);}
  }finally{busy=false;render();}
}
$('make').onclick=()=>logShot(true);$('miss').onclick=()=>logShot(false);
$('undo').onclick=async()=>{if(busy)return;const latest=activeShots(state).find(ownsOrCoaches);if(!latest)return;busy=true;render();try{await store.write(`shots/${latest.id}/deleted`,true,'shots');tell(`Removed #${short(latest.id)} from the scorebook.`);}catch(error){tell(`Undo failed: ${error.message}`);}finally{busy=false;render();}};
async function changeContext(change){
  if(contextBusy||!can('quality'))return;contextBusy=true;render();
  try{const current=await store.read('context');const next=change(current);if(next)await store.write('context',next,'quality');}
  catch(error){tell(`Possession update failed: ${error.message}`);}finally{contextBusy=false;render();}
}
$('new-possession').onclick=()=>changeContext(()=>({id:uid(),type:'Half Court',reversals:0}));
$('plus').onclick=()=>changeContext(c=>c&&({...c,reversals:Math.min(99,c.reversals+1)}));
$('minus').onclick=()=>changeContext(c=>c&&({...c,reversals:Math.max(0,c.reversals-1)}));
document.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>changeContext(c=>c&&({...c,type:b.dataset.type})));
$('grade-entry').onclick=async e=>{const b=e.target.closest('[data-grade]');if(!b||busy||!can('shots'))return;busy=true;render();try{await store.write(`shots/${b.dataset.id}/grade`,b.dataset.grade,'shots');gradingId=null;window.scrollTo(0,0);}catch(error){tell(`Grade not saved: ${error.message}`);}finally{busy=false;render();}};
$('grade-later').onclick=()=>{if(!busy){gradingId=null;render();window.scrollTo(0,0);}};
$('shot-list').onclick=e=>{const b=e.target.closest('[data-edit-grade]');if(b&&can('shots')){gradingId=b.dataset.editGrade;render();}};
document.querySelectorAll('[data-dashboard-tab]').forEach(b=>b.onclick=()=>{dashboardTab=b.dataset.dashboardTab;renderDashboard(activeShots(state));window.scrollTo(0,0);});
$('dashboard-period').onchange=e=>{dashboardPeriod=e.target.value;renderDashboard(activeShots(state));};
document.querySelectorAll('[data-court-mode]').forEach(b=>b.onclick=()=>{courtMode=b.dataset.courtMode;renderDashboard(activeShots(state));});
document.querySelectorAll('[data-shot-filter]').forEach(b=>b.onclick=()=>{dashboardFilter=b.dataset.shotFilter;renderDashboard(activeShots(state));});
$('attention-jump').onclick=()=>{dashboardTab='recent';dashboardFilter='unresolved';renderDashboard(activeShots(state));window.scrollTo(0,0);};
document.querySelector('.dashboard-tabs').onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...document.querySelectorAll('[data-dashboard-tab]')],index=tabs.indexOf(document.activeElement);const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[next].click();tabs[next].focus();};
$('media-period').onchange=e=>{mediaPeriod=e.target.value;renderMedia(activeShots(state));};
$('media-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('media-update').textContent);tell('Game update copied.');}catch{tell('Select and copy the game update text below.');}};
$('export').onclick=()=>{const blob=new Blob([toCSV(Object.values(state.shots||{}).sort((a,b)=>a.createdAt-b.createdAt))],{type:'text/csv;charset=utf-8;'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`cc-basketball-${store.game.replaceAll('/','-')}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
window.addEventListener('beforeunload',e=>{if(draft||busy){e.preventDefault();e.returnValue='';}});
$('game-code').value='cc-demo-12/7';
$('identity').textContent='';
render();route();




