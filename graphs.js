/* Shared scatter-plot tab. Existing site statistics remain the source of truth. */
(()=>{
'use strict';
const player=typeof state!=='undefined',byId=id=>document.getElementById(id),escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const metrics=player?[
 ['score','Magpie Score'],['hits','Hits','count'],['blocked','Blocked shots','count'],['takeaways','Takeaways','count'],['goalsFor','Goals for (on ice)','count'],['goalsAgainst','Goals against (on ice)','count'],['shotsFor','Shots for (on ice)','count'],['shotsAgainst','Shots against (on ice)','count'],['xGoalsFor','Expected goals for (on ice)','count'],['xGoalsAgainst','Expected goals against (on ice)','count'],['minors','Penalties','count'],['avgtoi','Average TOI (minutes)'],['gp','Games played']
]:[
 ['magpie','Magpie For'],['against','Magpie Against'],['differential','Magpie differential'],['hits','Hits','count'],['blocked','Blocked shots','count'],['takeaways','Takeaways','count'],['goalsFor','Goals for','count'],['goalsAgainst','Goals against','count'],['wins','Wins'],['points','Points'],['pointsPct','Points %'],['pct','Win %'],['leadingPct','Win % while leading in Magpie'],['trailingPct','Win % while trailing in Magpie'],['xgf60','Expected goals for / 60'],['xga60','Expected goals against / 60'],['pdo5v5','PDO (5-on-5)'],['gp','Games played']
];
const tab=document.createElement('button');tab.dataset.view='graphs';tab.textContent='Graphs';if(player)tab.className='tab';document.querySelector(player?'nav.tabs':'nav[aria-label="Views"]').append(tab);
const section=document.createElement('section');section.id='graphsPanel';if(player){section.className='view';section.dataset.viewPanel='graphs';}else{section.dataset.panel='graphs';section.hidden=true;}
section.innerHTML=`<div class="graph-controls"><label id="graphSingleSeason">Season<select id="graphSeason"></select></label>${player?'<details class="graph-season-picker"><summary id="graphSeasonSummary">Seasons</summary><div class="graph-season-actions"><button type="button" id="graphAllSeasons">Select all</button><button type="button" id="graphNoSeasons">Clear</button></div><div id="graphSeasonChoices" class="graph-season-choices"></div></details>':''}${player?'<label>Position<select id="graphPosition"><option value="both">Forwards & Defence</option><option value="F">Forwards</option><option value="D">Defence</option></select></label><label>Team<select id="graphTeam"><option value="">All teams</option></select></label>':'<label>Games<select id="graphScope"><option value="regular">Regular season</option><option value="playoffs">Playoffs</option><option value="all">Both</option></select></label>'}<label>X axis<select id="graphX"></select></label><label>Y axis<select id="graphY"></select></label><label>Counting stats<select id="graphRate"><option value="per60">Per 60 minutes</option><option value="perGame">Per game</option><option value="total">Totals</option></select></label><label>Minimum games<input id="graphGP" type="number" min="1" max="200" value="${player?10:1}"></label><label>Highlight<select id="graphHighlight"><option value="">None</option></select></label><label class="graph-label-toggle"><input type="checkbox" id="graphLabels" ${player?'':'checked'}> Show names</label><button type="button" id="graphSwap">Swap axes</button><button type="button" id="graphDownload">Download graph PNG</button></div><article id="graphCard" class="graph-card"><div class="graph-heading"><div><small>MAGPIE HOCKEY · ${player?'PLAYERS':'TEAMS'}</small><h2 id="graphTitle">Stat explorer</h2><p id="graphContext"></p></div><img src="https://notmyneon.github.io/MagpiePlayer/assets/magpie-hockey.png" alt="Magpie Hockey"></div><div class="graph-scroll"><svg id="graphSvg" viewBox="0 0 1200 680" role="img" aria-label="Statistics scatter plot"></svg></div><p id="graphDetail" role="status">Choose two statistics to explore.</p></article><div id="graphDownloadStatus" role="status"></div>`;
const main=document.querySelector('main');main.insertBefore(section,main.querySelector('footer'));
const chosenSeasons=new Set();
const selectedYears=()=>player?[...chosenSeasons].sort((a,b)=>+a-+b):[byId('graphSeason').value];
const yearCaption=()=>{const ys=selectedYears();return !ys.length?'No seasons selected':ys.length>4?`${ys.length} selected seasons (${seasonText(ys[0])} to ${seasonText(ys[ys.length-1])})`:ys.map(seasonText).join(', ');};
function seasonChecks(){
 if(!player)return;
 byId('graphSeasonSummary').textContent=chosenSeasons.size===1?seasonText([...chosenSeasons][0]):chosenSeasons.size+' seasons selected';
 byId('graphSeasonChoices').querySelectorAll('input').forEach(el=>el.checked=chosenSeasons.has(el.value));
}
let ready=false,lastPoints=[],lastSvg='',downloadURL='';
const seasonText=y=>`${y}–${String(+y+1).slice(-2)}`,format=v=>Number.isFinite(v)?v.toLocaleString(undefined,{maximumFractionDigits:2}):'—';
const options=(id,entries,value)=>{const el=byId(id);el.innerHTML=entries.map(([v,l])=>`<option value="${escape(v)}">${escape(l)}</option>`).join('');if(entries.some(([v])=>v===value))el.value=value;};
function initControls(){
 const seasons=player?[...new Set(state.rows.map(r=>r.season))].sort((a,b)=>+b-+a):years;
 if(!seasons.length)return false;
 options('graphSeason',seasons.map(y=>[y,seasonText(y)]),seasons[0]);
 if(player){
  chosenSeasons.add(seasons[0]);byId('graphSingleSeason').hidden=true;
  byId('graphSeasonChoices').innerHTML=seasons.map(y=>`<label><input type="checkbox" data-graph-year value="${escape(y)}">${seasonText(y)}</label>`).join('');
  seasonChecks();
 }
 for(const id of ['graphX','graphY'])options(id,metrics.map(([k,l])=>[k,l]),id==='graphX'?(player?'hits':'magpie'):(player?'score':'against'));
 updateTeams();ready=true;return true;
}
function updateTeams(){if(!player)return;const y=byId('graphSeason').value,previous=byId('graphTeam').value,teams=[...new Set(state.rows.filter(r=>chosenSeasons.has(r.season)).flatMap(r=>r.team.split(',').map(x=>x.trim())))].filter(Boolean).sort();options('graphTeam',[['','All teams'],...teams.map(t=>[t,teamName(t,y)])],previous);}
function sourceRows(){
 const y=byId('graphSeason').value,min=Math.max(1,Number(byId('graphGP').value)||1);
 if(player)return state.rows.filter(r=>chosenSeasons.has(r.season)&&r.gp>=min&&(byId('graphPosition').value==='both'||r.position===byId('graphPosition').value)&&(!byId('graphTeam').value||r.team.split(',').map(t=>t.trim()).includes(byId('graphTeam').value))).map(r=>({...r,id:r.key,name:r.player,minutes:r.totalTOI,team:nhlLogoTeam(r.team)}));
 const scope=byId('graphScope').value;
 return aggregates(y,scope).filter(a=>a.gp>=min).map(a=>{const p=comparableProfile(a),minutes=rows.filter(r=>r.team===a.team&&included(r,y,scope)).reduce((s,r)=>s+r.minutes,0);return {...p,id:a.team,name:title(a.team,y),differential:a.magpie-a.against,minutes};});
}
function metricLabel(key){const m=metrics.find(m=>m[0]===key);return m[1]+(m[2]?({per60:' / 60',perGame:' / game',total:' (total)'})[byId('graphRate').value]:'');}
function value(r,key){let v=r[key];if(!Number.isFinite(v))return NaN;if(metrics.find(m=>m[0]===key)?.[2]){const rate=byId('graphRate').value;if(rate==='per60')v=r.minutes>0?v*60/r.minutes:NaN;else if(rate==='perGame')v=r.gp>0?v/r.gp:NaN;}return v;}
function domain(vals){let min=Math.min(...vals),max=Math.max(...vals);if(min===max){const pad=Math.max(Math.abs(min)*.1,1);return [min-pad,max+pad];}const pad=(max-min)*.08;return [min-pad,max+pad];}
function render(){
 if(!ready&&!initControls())return;
 const pool=sourceRows(),previous=byId('graphHighlight').value;options('graphHighlight',[['','None'],...pool.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(r=>[r.id,r.name+(player&&chosenSeasons.size>1?' · '+seasonText(r.season):'')])],previous);
 const xKey=byId('graphX').value,yKey=byId('graphY').value,xName=metricLabel(xKey),yName=metricLabel(yKey),pts=pool.map(r=>({...r,x:value(r,xKey),y:value(r,yKey)})).filter(r=>Number.isFinite(r.x)&&Number.isFinite(r.y));lastPoints=pts;
 byId('graphTitle').textContent=`${yName} vs ${xName}`;
 const scope=player?(byId('graphPosition').selectedOptions[0].text+(byId('graphTeam').value?' · '+byId('graphTeam').value:'')):byId('graphScope').selectedOptions[0].text;
 byId('graphContext').textContent=`${yearCaption()} · ${scope} · Minimum ${Math.max(1,+byId('graphGP').value||1)} GP · ${pts.length} ${player?(chosenSeasons.size>1?'player-seasons':'players'):'teams'}${pool.length>pts.length?' · '+(pool.length-pts.length)+' without selected stats omitted':''}`;
 byId('graphDownload').disabled=!pts.length;
 const svg=byId('graphSvg');if(!pts.length){svg.innerHTML='<text x="600" y="320" text-anchor="middle" fill="#a7bec6" font-size="22">No data matches these stats and filters.</text>';byId('graphDetail').textContent='Try different statistics or reduce the minimum games.';return;}
 const [xmin,xmax]=domain(pts.map(r=>r.x)),[ymin,ymax]=domain(pts.map(r=>r.y)),L=110,R=55,T=35,B=95,W=1200,H=680;
 const x=v=>L+(v-xmin)/(xmax-xmin)*(W-L-R),y=v=>H-B-(v-ymin)/(ymax-ymin)*(H-T-B);
 let markup='<rect width="1200" height="680" fill="#0c191d" rx="12"/>';
 for(let i=0;i<=5;i++){const xx=L+i*(W-L-R)/5,yy=T+i*(H-T-B)/5;markup+=`<path d="M${xx} ${T}V${H-B} M${L} ${yy}H${W-R}" stroke="#294047" stroke-width="1"/><text x="${xx}" y="${H-B+30}" text-anchor="middle" fill="#aac2ca" font-size="16">${escape(format(xmin+i*(xmax-xmin)/5))}</text><text x="${L-16}" y="${yy+6}" text-anchor="end" fill="#aac2ca" font-size="16">${escape(format(ymax-i*(ymax-ymin)/5))}</text>`;}
 const mx=pts.reduce((s,r)=>s+r.x,0)/pts.length,my=pts.reduce((s,r)=>s+r.y,0)/pts.length;
 markup+=`<path d="M${x(mx)} ${T}V${H-B} M${L} ${y(my)}H${W-R}" stroke="#739198" stroke-dasharray="6 7"/><text x="${L}" y="${H-12}" fill="#aac2ca" font-size="13">Dashed lines: average of plotted ${player?'players':'teams'}</text><text x="${(L+W-R)/2}" y="${H-40}" text-anchor="middle" fill="#e9f4f6" font-size="20">${escape(xName)}</text><text transform="translate(26 ${(T+H-B)/2}) rotate(-90)" text-anchor="middle" fill="#e9f4f6" font-size="20">${escape(yName)}</text>`;
 const focus=byId('graphHighlight').value;
 const sorted=pts.slice().sort((a,b)=>(a.id===focus)-(b.id===focus));
 sorted.forEach(r=>{const hi=r.id===focus,c=hi?'#ffd16b':r.position==='D'?'#9db6ff':'#35ddc4',xx=x(r.x),yy=y(r.y),tip=`${r.name} · ${player?seasonText(r.season)+' · ':''}${r.team} · ${r.gp} GP\n${xName}: ${format(r.x)}\n${yName}: ${format(r.y)}`;
 markup+=`<g data-graph-point="${escape(r.id)}" tabindex="0" role="img" aria-label="${escape(tip)}"><title>${escape(tip)}</title><circle cx="${xx}" cy="${yy}" r="${hi?10:player?5:14}" fill="${c}" fill-opacity="${hi?1:.78}" stroke="#0c191d" stroke-width="1.5"/>${!player?`<image href="https://notmyneon.github.io/MagpiePlayer/assets/nhl/${encodeURIComponent(r.team==='ATL'?'WPG':r.team)}.svg" x="${xx-13}" y="${yy-13}" width="26" height="26" pointer-events="none"/>`:''}${byId('graphLabels').checked||hi?`<text x="${xx+12}" y="${yy-10}" fill="${hi?'#ffd16b':'#e8f4f5'}" stroke="#0c191d" stroke-width="3" paint-order="stroke" font-size="${player?13:15}">${escape(player?r.name+(chosenSeasons.size>1?' '+seasonText(r.season):''):r.team)}</text>`:''}</g>`;});
 svg.innerHTML=markup;lastSvg=markup;
 const detail=r=>{byId('graphDetail').textContent=`${r.name} · ${player?seasonText(r.season)+' · ':''}${r.team} · ${r.gp} GP | ${xName}: ${format(r.x)} | ${yName}: ${format(r.y)}`;};
 const pointIndex=new Map(pts.map(r=>[r.id,r]));svg.querySelectorAll('[data-graph-point]').forEach(el=>{const r=pointIndex.get(el.dataset.graphPoint);el.addEventListener('pointerenter',()=>detail(r));el.addEventListener('focus',()=>detail(r));el.addEventListener('click',()=>{byId('graphHighlight').value=r.id;render();detail(r);});});
 const selected=pts.find(r=>r.id===focus);if(selected)detail(selected);else byId('graphDetail').textContent=player?'Hover or select a point for details. Teal: forwards · Blue: defence · Gold: highlighted player.':'Hover or select a team for details. Gold marks the highlighted team.';
}
async function download(){
 const button=byId('graphDownload'),status=byId('graphDownloadStatus');button.disabled=true;status.textContent='Preparing PNG…';
 try{
 const outer=document.createElementNS('http://www.w3.org/2000/svg','svg');outer.setAttribute('xmlns','http://www.w3.org/2000/svg');outer.setAttribute('width','1200');outer.setAttribute('height','810');outer.innerHTML=`<rect width="1200" height="810" fill="#0c191d"/><text x="35" y="30" fill="#35ddc4" font-size="16" font-family="Arial">MAGPIE HOCKEY · ${player?'PLAYERS':'TEAMS'}</text><text x="35" y="65" fill="#edf6f7" font-size="24" font-family="Arial">${escape(byId('graphTitle').textContent)}</text><text x="35" y="94" fill="#aac2ca" font-size="15" font-family="Arial">${escape(byId('graphContext').textContent)}</text><g transform="translate(0 115)" font-family="Arial">${lastSvg}</g>`;
 await Promise.all([...outer.querySelectorAll('image')].map(async img=>{try{const response=await fetch(img.getAttribute('href'),{signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error();const blob=await response.blob();const url=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});img.setAttribute('href',url);}catch(_){img.remove();}}));
 const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(outer)],{type:'image/svg+xml;charset=utf-8'}));
 const image=new Image();try{await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=1215;canvas.getContext('2d').drawImage(image,0,0,1800,1215);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Empty image');if(downloadURL)URL.revokeObjectURL(downloadURL);downloadURL=URL.createObjectURL(blob);const link=document.createElement('a');link.href=downloadURL;link.download=`magpie-${player?'players':'teams'}-graph-${player&&chosenSeasons.size>1?'multiple-seasons':byId('graphSeason').value}.png`;link.textContent='Save graph PNG';status.replaceChildren(link);link.click();}finally{URL.revokeObjectURL(url);}
 }catch(e){status.textContent='Could not create the graph PNG. Please try again.';console.error(e);}finally{button.disabled=!lastPoints.length;}
}
tab.onclick=()=>player?switchView('graphs'):setView('graphs');
section.querySelectorAll('select,input').forEach(el=>el.addEventListener('change',()=>{if(el.id==='graphSeason')updateTeams();render();}));
if(player){
 byId('graphSeasonChoices').addEventListener('change',e=>{if(!e.target.matches('[data-graph-year]'))return;const y=e.target.value;if(e.target.checked)chosenSeasons.add(y);else chosenSeasons.delete(y);seasonChecks();updateTeams();render();});
 byId('graphAllSeasons').onclick=()=>{[...byId('graphSeason').options].forEach(o=>chosenSeasons.add(o.value));seasonChecks();updateTeams();render();};
 byId('graphNoSeasons').onclick=()=>{chosenSeasons.clear();seasonChecks();updateTeams();render();};
}
byId('graphGP').addEventListener('input',render);byId('graphSwap').onclick=()=>{const x=byId('graphX').value;byId('graphX').value=byId('graphY').value;byId('graphY').value=x;render();};byId('graphDownload').onclick=download;
window.MagpieGraphs={render,sourceRows,value,domain};
})();
