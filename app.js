'use strict';

const $ = id => document.getElementById(id);
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const clean = v => String(v ?? '').trim();
const fmt = (v,d=2) => Number.isFinite(Number(v)) ? Number(v).toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d}) : '—';
const whole = v => Number.isFinite(Number(v)) ? Math.round(Number(v)).toLocaleString() : '—';
const esc = s => clean(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const displaySeason = y => clean(y) ? `${y}-${String(Number(y)+1).slice(-2)}` : '—';
const fullSeason = y => clean(y) ? `${y}-${Number(y)+1}` : '—';
const teamNames = {ANA:'Anaheim Ducks',ARI:'Arizona Coyotes',ATL:'Atlanta Thrashers',BOS:'Boston Bruins',BUF:'Buffalo Sabres',CAR:'Carolina Hurricanes',CBJ:'Columbus Blue Jackets',CGY:'Calgary Flames',CHI:'Chicago Blackhawks',COL:'Colorado Avalanche',DAL:'Dallas Stars',DET:'Detroit Red Wings',EDM:'Edmonton Oilers',FLA:'Florida Panthers',LAK:'Los Angeles Kings',MIN:'Minnesota Wild',MTL:'Montréal Canadiens',NJD:'New Jersey Devils',NSH:'Nashville Predators',NYI:'New York Islanders',NYR:'New York Rangers',OTT:'Ottawa Senators',PHI:'Philadelphia Flyers',PIT:'Pittsburgh Penguins',SEA:'Seattle Kraken',SJS:'San Jose Sharks',STL:'St. Louis Blues',TBL:'Tampa Bay Lightning',TOR:'Toronto Maple Leafs',UTA:'Utah Mammoth',VAN:'Vancouver Canucks',VGK:'Vegas Golden Knights',WPG:'Winnipeg Jets',WSH:'Washington Capitals'};

const state = {
  rawCore: [], rows: [], byKey: new Map(), byPlayer: new Map(), seasons: [], teamsBySeason: new Map(),
  fullSeasonCache: new Map(), fullManifest: null, teamAddedKey:'', teamRemoved:new Set(), rosterSelected:{}, rosterSlotSeasons:{}, rosterRookies:{}, rosterSearch:{},
  roleConfig:null, showPlayerLogo:true
};

function parseCSV(text){
  const rows=[]; let row=[],cell='',q=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(q){ if(ch==='"'){ if(text[i+1]==='"'){cell+='"';i++;} else q=false; } else cell+=ch; }
    else if(ch==='"') q=true;
    else if(ch===','){row.push(cell);cell='';}
    else if(ch==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}
    else cell+=ch;
  }
  if(cell.length||row.length){row.push(cell.replace(/\r$/,''));rows.push(row)}
  return rows;
}
function csvObjects(text){const rows=parseCSV(text);if(!rows.length)return[];const h=rows[0];return rows.slice(1).filter(r=>r.some(x=>clean(x))).map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??''])))}

function magpie(r){
  const numerator=num(r.hits)+num(r.blocked)+num(r.takeaways);
  const rate=num(r.avgtoi)>0?num(r.shotsAgainst)/num(r.avgtoi):0;
  const denominator=rate+num(r.goalsAgainst)+num(r.minors);
  return denominator>0?(numerator/denominator)*10:0;
}

function normalizeCore(r){
  return {
    season:clean(r.season),player:clean(r.player),team:clean(r.team),position:clean(r.position)==='D'?'D':'F',
    gp:num(r.gp),avgtoi:num(r.avgtoi),hits:num(r.hits),takeaways:num(r.takeaways),blocked:num(r.blocked),minors:num(r.minors),
    shotsAgainst:num(r.shots_against),goalsAgainst:num(r.goals_against),shotsFor:num(r.shots_for),goalsFor:num(r.goals_for),
    xGoalsFor:num(r.x_goals_for),xGoalsAgainst:num(r.x_goals_against),xShotsFor:num(r.x_shots_for),xShotsAgainst:num(r.x_shots_against)
  };
}

function aggregateCore(raw){
  const m=new Map();
  for(const x of raw){
    const r=normalizeCore(x); if(!r.player||!r.season)continue;
    const key=`${r.player.toLowerCase()}|${r.season}|${r.position}`;
    if(!m.has(key))m.set(key,{key,player:r.player,season:r.season,position:r.position,teams:new Set(),gp:0,totalTOI:0,hits:0,takeaways:0,blocked:0,minors:0,shotsAgainst:0,goalsAgainst:0,shotsFor:0,goalsFor:0,xGoalsFor:0,xGoalsAgainst:0,xShotsFor:0,xShotsAgainst:0});
    const a=m.get(key); if(r.team)a.teams.add(r.team); a.gp+=r.gp;a.totalTOI+=r.avgtoi*r.gp;a.hits+=r.hits;a.takeaways+=r.takeaways;a.blocked+=r.blocked;a.minors+=r.minors;a.shotsAgainst+=r.shotsAgainst;a.goalsAgainst+=r.goalsAgainst;a.shotsFor+=r.shotsFor;a.goalsFor+=r.goalsFor;a.xGoalsFor+=r.xGoalsFor;a.xGoalsAgainst+=r.xGoalsAgainst;a.xShotsFor+=r.xShotsFor;a.xShotsAgainst+=r.xShotsAgainst;
  }
  return [...m.values()].map(a=>{a.avgtoi=a.gp?a.totalTOI/a.gp:0;a.team=[...a.teams].join(', ');a.score=magpie(a);delete a.teams;return a;});
}

async function init(){
  try{
    const manifestResp=await fetch('data/manifest.json',{cache:'no-store'});
    if(!manifestResp.ok)throw new Error(`manifest.json ${manifestResp.status}`);
    state.fullManifest=await manifestResp.json();
    const coreFiles=['2008','2009','2010','2011','2012','2013','2014','2015','2016','2017','2018','2019','2020','2021a','2021b','2022','2023','2024','2025','2026'];
    const coreResponses=await Promise.all(coreFiles.map(name=>fetch(`data/core/${name}.csv`,{cache:'no-store'})));
    const bad=coreResponses.find(r=>!r.ok); if(bad)throw new Error(`Core season file failed: ${bad.status}`);
    const coreTexts=await Promise.all(coreResponses.map(r=>r.text()));
    state.rawCore=coreTexts.flatMap(csvObjects); state.rows=aggregateCore(state.rawCore);
    buildIndexes(); populateAllControls(); await initPlayerSimilarity(); bindEvents(); initSeasonPickers(); renderAll();
    $('dataStatus').className='data-status ready'; $('dataStatus').lastElementChild.textContent=`${state.rows.length.toLocaleString()} player seasons ready`;
  }catch(err){console.error(err);$('dataStatus').className='data-status error';$('dataStatus').lastElementChild.textContent='Data failed to load';}
}

function buildIndexes(){
  state.seasons=[...new Set(state.rows.map(r=>r.season))].sort((a,b)=>num(b)-num(a));
  for(const r of state.rows){state.byKey.set(r.key,r);if(!state.byPlayer.has(r.player))state.byPlayer.set(r.player,[]);state.byPlayer.get(r.player).push(r);}
  for(const arr of state.byPlayer.values())arr.sort((a,b)=>num(a.season)-num(b.season));
  for(const s of state.seasons){const teams=new Set();state.rows.filter(r=>r.season===s).forEach(r=>r.team.split(',').map(clean).filter(Boolean).forEach(t=>teams.add(t)));state.teamsBySeason.set(s,[...teams].sort());}
}
function opt(v,label=v){return `<option value="${esc(v)}">${esc(label)}</option>`}
function playerNames(){return [...state.byPlayer.keys()].sort((a,b)=>a.localeCompare(b))}
function setOptions(el,html,preferred){if(!el)return;el.innerHTML=html;if(preferred&&[...el.options].some(o=>o.value===preferred))el.value=preferred;refreshSeasonPicker(el);}
function populatePlayerSelect(el,preferred){setOptions(el,playerNames().map(p=>opt(p)).join(''),preferred||playerNames()[0]);}
function seasonsForPlayer(p){return (state.byPlayer.get(p)||[]).map(r=>r.season).sort((a,b)=>num(b)-num(a));}
function nhlLogoTeam(team){const parts=clean(team).split(',').map(clean).filter(Boolean);const raw=(parts[parts.length-1]||'').toUpperCase();return ({'L.A':'LAK','T.B':'TBL','N.J':'NJD','S.J':'SJS',LA:'LAK',TB:'TBL',NJ:'NJD',SJ:'SJS'})[raw]||raw}
function teamName(team,season){const code=nhlLogoTeam(team);return code==='UTA'&&Number(season)===2024?'Utah Hockey Club':teamNames[code]||code}
function setTeamLogo(img,team,enabled=true){if(!img)return;const code=nhlLogoTeam(team);if(!enabled||!code){img.classList.add('hidden');img.removeAttribute('src');img.alt='';return}img.alt=`${teamName(code)} logo`;img.onerror=()=>{if(!img.dataset.logoFallback){img.dataset.logoFallback='1';img.src=`https://assets.nhle.com/logos/nhl/svg/${encodeURIComponent(code)}_light.svg`}else img.classList.add('hidden')};img.dataset.logoFallback='';img.src=`assets/nhl/${encodeURIComponent(code)}.svg`;img.classList.remove('hidden')}
function applyMagpieLogos(){let saved='';try{saved=localStorage.getItem('magpie-score-player-magpie-logo-v1')||''}catch(_){}const src=/^data:image\/(png|jpeg|webp|svg\+xml);base64,/i.test(saved)?saved:'assets/magpie-hockey.png';document.querySelectorAll('.magpie-logo').forEach(img=>{img.src=src;img.onerror=()=>{if(img.src!==new URL('assets/magpie-hockey.png',location.href).href)img.src='assets/magpie-hockey.png'}})}
function updatePlayerLogo(r){
  const toggle=$('showPlayerLogo');if(!toggle)return;
  state.showPlayerLogo=toggle.checked;
  try{localStorage.setItem('magpieShowPlayerLogo',state.showPlayerLogo?'1':'0')}catch(_){}
  for(const id of ['playerTeamLogo','timelineTeamLogo'])setTeamLogo($(id),r?.team,state.showPlayerLogo);
}

function populateAllControls(){
  const names=playerNames(); const first=names.find(x=>x==='Cale Makar')||names[0];
  populatePlayerSelect($('playerSelect'),first); syncPlayerSeason();
  try{state.showPlayerLogo=localStorage.getItem('magpieShowPlayerLogo')!=='0'}catch(_){state.showPlayerLogo=true}
  if($('showPlayerLogo'))$('showPlayerLogo').checked=state.showPlayerLogo;
  populatePlayerSelect($('comparePlayerA'),first); populatePlayerSelect($('comparePlayerB'),names.find(x=>x==='Brady Tkachuk')||names[1]); syncCompareSeasons('A');syncCompareSeasons('B');
  const yearHtml=state.seasons.map(s=>opt(s,displaySeason(s))).join(''); setOptions($('rankingsSeason'),yearHtml,state.seasons[0]);syncRankingsSlider();setOptions($('teamSeason'),yearHtml,state.seasons[0]); setOptions($('rosterSeason'),yearHtml,state.seasons[0]);
  syncTeamList(); syncRosterTeamList();
  const logoTeams=[...new Set([...state.teamsBySeason.values()].flat().map(nhlLogoTeam))].filter(Boolean).sort((a,b)=>teamName(a).localeCompare(teamName(b)));
  setOptions($('rosterCardTeamLogo'),'<option value="">No team logo</option>'+logoTeams.map(t=>opt(t,teamName(t))).join(''),'');
  try{$('rosterCustomTitle').value=localStorage.getItem('magpieRosterTitle')||'Projected Lineup';$('rosterCustomSubtitle').value=localStorage.getItem('magpieRosterSubtitle')||'';$('rosterCardTeamLogo').value=localStorage.getItem('magpieRosterLogo')||'';$('rosterStatMode').value=localStorage.getItem('magpieRosterStatMode')==='blend'?'blend':'actual'}catch(_){}
  applyMagpieLogos();buildRoleSettings(); buildLineupEditor();
}

function bindEvents(){
  $('rankingsSeason').addEventListener('change',()=>{syncRankingsSlider();renderRankings()});$('rankingsMode').addEventListener('change',renderRankings);$('rankingsPosition').addEventListener('change',renderRankings);$('rankingsMinGP').addEventListener('input',renderRankings);
  document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view)));
  $('playerSearch').addEventListener('input',()=>{const q=clean($('playerSearch').value).toLowerCase();const names=playerNames().filter(p=>p.toLowerCase().includes(q));const prev=$('playerSelect').value;setOptions($('playerSelect'),names.slice(0,250).map(n=>opt(n)).join(''),names.includes(prev)?prev:names[0]);syncPlayerSeason();renderPlayer();});
  $('playerSelect').addEventListener('change',()=>{syncPlayerSeason();renderPlayer();});$('playerSeason').addEventListener('change',renderPlayer);$('timelineMetric').addEventListener('change',renderTimeline);
  $('showPlayerLogo').addEventListener('change',()=>updatePlayerLogo(currentPlayerRow()));
  $('comparePlayerA').addEventListener('change',()=>{syncCompareSeasons('A');renderCompare()});$('comparePlayerB').addEventListener('change',()=>{syncCompareSeasons('B');renderCompare()});$('compareSeasonA').addEventListener('change',renderCompare);$('compareSeasonB').addEventListener('change',renderCompare);
  $('compareStatsMode').addEventListener('change',renderCompare);
  $('showCompareTimeline').addEventListener('change',renderCompareTimeline);$('compareTimelineMetric').addEventListener('change',renderCompareTimeline);
  $('teamSeason').addEventListener('change',()=>{state.teamAddedKey='';state.teamRemoved.clear();syncTeamList();renderTeamCard()});$('teamSelect').addEventListener('change',()=>{state.teamAddedKey='';state.teamRemoved.clear();renderTeamCard()});['teamMinGP','teamPosition'].forEach(id=>$(id).addEventListener('input',renderTeamCard));['teamHighlightA','teamHighlightB'].forEach(id=>$(id).addEventListener('change',renderTeamTable));$('teamAddSearch').addEventListener('input',renderTeamAdjusters);$('teamRemoveSearch').addEventListener('input',renderTeamAdjusters);$('resetTeamChanges').addEventListener('click',()=>{state.teamAddedKey='';state.teamRemoved.clear();renderTeamCard()});
  $('rosterSeason').addEventListener('change',()=>{state.rosterSelected={};state.rosterSlotSeasons={};syncRosterTeamList();buildLineupEditor();renderRosterCard()});$('rosterTeam').addEventListener('change',()=>{buildLineupEditor();renderRosterCard()});$('rosterMinGP').addEventListener('input',()=>{buildLineupEditor();renderRosterCard()});$('clearRosterBtn').addEventListener('click',()=>{state.rosterSelected={};state.rosterSlotSeasons={};state.rosterRookies={};state.rosterSearch={};buildLineupEditor();renderRosterCard()});$('autoTeamBtn').addEventListener('click',autoLoadTeam);$('autoBestBtn').addEventListener('click',autoFillLineup);$('resetRoleBtn').addEventListener('click',()=>{state.roleConfig=defaultRoleConfig();buildRoleSettings();buildLineupEditor();renderRosterCard()});
  $('rosterCustomTitle').addEventListener('input',()=>{try{localStorage.setItem('magpieRosterTitle',$('rosterCustomTitle').value)}catch(_){}renderRosterCard()});
  $('rosterCustomSubtitle').addEventListener('input',()=>{try{localStorage.setItem('magpieRosterSubtitle',$('rosterCustomSubtitle').value)}catch(_){}renderRosterCard()});
  $('rosterCardTeamLogo').addEventListener('change',()=>{try{localStorage.setItem('magpieRosterLogo',$('rosterCardTeamLogo').value)}catch(_){}renderRosterCard()});
  $('rosterStatMode').addEventListener('change',()=>{try{localStorage.setItem('magpieRosterStatMode',$('rosterStatMode').value)}catch(_){}buildLineupEditor();renderRosterCard()});
  document.querySelectorAll('[data-export-card]').forEach(button=>button.addEventListener('click',()=>downloadCard(button)));
  window.addEventListener('hashchange',()=>{const v=location.hash.slice(1);if(['players','compare','teams','roster','rankings','similarity','graphs'].includes(v))switchView(v,false)});
}
function switchView(v,setHash=true){document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.dataset.viewPanel===v));document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.dataset.view===v));if(setHash)history.replaceState(null,'',`#${v}`);if(v==='players')renderPlayer();if(v==='compare')renderCompare();if(v==='teams')renderTeamCard();if(v==='roster')renderRosterCard();if(v==='rankings')renderRankings();if(v==='similarity')renderPlayerSimilarity();if(v==='graphs')window.MagpieGraphs?.render();}
function renderAll(){const hash=location.hash.slice(1);if(['players','compare','teams','roster','rankings','similarity','graphs'].includes(hash))switchView(hash,false);else switchView('players',false);renderPlayer();renderCompare();renderTeamCard();renderRosterCard();renderRankings();}

function syncPlayerSeason(){const p=$('playerSelect').value;const seasons=seasonsForPlayer(p);setOptions($('playerSeason'),seasons.map(s=>opt(s,displaySeason(s))).join(''),seasons[0]);}
function currentPlayerRow(){const p=$('playerSelect').value;return selectionRows('playerSeason',state.byPlayer.get(p)||[])[0]||null}
function poolForRow(r){return combinedRows(r.selectedSeasons||[r.season]).filter(x=>x.position===r.position)}
function rankOf(r,field){const pool=poolForRow(r).slice().sort((a,b)=>num(b[field])-num(a[field]));const idx=pool.findIndex(x=>x.key===r.key);return idx>=0?{rank:idx+1,n:pool.length}:null}
function rankText(r,field){const x=rankOf(r,field);return x?`#${x.rank} of ${x.n} ${r.position==='D'?'D':'F'}`:'—'}
function renderPlayer(){
  const r=currentPlayerRow();if(!r)return;
  $('playerCardSeason').textContent=rowSeasonCaption(r);$('playerCardName').textContent=r.player;$('playerCardMeta').textContent=`${r.position==='D'?'Defence':'Forward'} • ${whole(r.gp)} GP`;updatePlayerLogo(r);$('playerScore').textContent=fmt(r.score);$('playerRank').textContent=rankText(r,'score');$('playerHits').textContent=whole(r.hits);$('playerBlocks').textContent=whole(r.blocked);$('playerTakeaways').textContent=whole(r.takeaways);$('playerHitsRank').textContent=rankText(r,'hits');$('playerBlocksRank').textContent=rankText(r,'blocked');$('playerTakeawaysRank').textContent=rankText(r,'takeaways');$('playerGF').textContent=whole(r.goalsFor);$('playerSF').textContent=whole(r.shotsFor);$('playerGA').textContent=whole(r.goalsAgainst);$('playerSA').textContent=whole(r.shotsAgainst);$('playerTOI').textContent=fmt(r.avgtoi,1);
  renderTimeline();
}
function metricVal(r,m){return m==='score'?r.score:num(r[m])}
function metricLabel(m){return ({score:'Magpie Score',hits:'Hits',blocked:'Blocked Shots',takeaways:'Takeaways'})[m]||m}
function svg(tag,attrs={}){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));return e}
function renderTimeline(){
  const p=$('playerSelect').value,m=$('timelineMetric').value,arr=(state.byPlayer.get(p)||[]).filter(r=>selectedSeasons('playerSeason').length===1||selectedSeasons('playerSeason').includes(r.season)).slice().sort((a,b)=>num(a.season)-num(b.season)),chart=$('timelineChart');chart.innerHTML='';$('timelineTitle').textContent=`${p} • ${metricLabel(m)}`;
  if(!arr.length){chart.append($('emptyChartTemplate').content.cloneNode(true));return}
  const pts=arr.map(r=>({r,v:metricVal(r,m),avg:average(state.rows.filter(x=>x.season===r.season&&x.position===r.position).map(x=>metricVal(x,m)))}));let max=Math.max(...pts.flatMap(x=>[x.v,x.avg]),1)*1.12;let min=0;const W=1000,H=420,L=70,R=25,T=28,B=55;const x=i=>L+(pts.length===1?(W-L-R)/2:i*(W-L-R)/(pts.length-1));const y=v=>T+(max-v)/(max-min)*(H-T-B);
  for(let i=0;i<=4;i++){const yy=T+i*(H-T-B)/4;chart.append(svg('line',{x1:L,y1:yy,x2:W-R,y2:yy,class:'chart-grid'}));const tx=svg('text',{x:L-12,y:yy+4,'text-anchor':'end',class:'chart-axis'});tx.textContent=fmt(max-(max-min)*i/4,m==='score'?1:0);chart.append(tx)}
  pts.forEach((pt,i)=>{const tx=svg('text',{x:x(i),y:H-22,'text-anchor':'middle',class:'chart-axis'});tx.textContent=pt.r.season;chart.append(tx)});
  const pathFor=key=>pts.map((pt,i)=>`${i?'L':'M'} ${x(i)} ${y(pt[key])}`).join(' ');chart.append(svg('path',{d:pathFor('avg'),class:'chart-average'}));chart.append(svg('path',{d:pathFor('v'),class:'chart-player'}));pts.forEach((pt,i)=>{const c=svg('circle',{cx:x(i),cy:y(pt.v),r:5,class:'chart-dot'});const title=svg('title');title.textContent=`${displaySeason(pt.r.season)}: ${fmt(pt.v,m==='score'?2:0)}`;c.append(title);chart.append(c)});
  const best=pts.reduce((a,b)=>b.v>a.v?b:a,pts[0]),latest=pts[pts.length-1];$('timelineSummary').innerHTML=`<span class="summary-pill">Seasons <strong>${pts.length}</strong></span><span class="summary-pill">Peak <strong>${fmt(best.v,m==='score'?2:0)}</strong> (${displaySeason(best.r.season)})</span><span class="summary-pill">Latest <strong>${fmt(latest.v,m==='score'?2:0)}</strong></span>`;
}
function average(a){return a.length?a.reduce((s,v)=>s+num(v),0)/a.length:0}


function syncCompareSeasons(side){const p=$(`comparePlayer${side}`).value;const seasons=seasonsForPlayer(p);setOptions($(`compareSeason${side}`),seasons.map(s=>opt(s,displaySeason(s))).join(''),seasons[0])}
function compareRow(side){const p=$(`comparePlayer${side}`).value;return selectionRows('compareSeason'+side,state.byPlayer.get(p)||[])[0]||null}
function ordinal(n){const lastTwo=n%100;return `${n}${lastTwo>=11&&lastTwo<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th'}`}
function compareMetricValue(r,field,per60=false){
  if(!per60)return num(r[field]);
  const minutes=num(r.totalTOI)||num(r.gp)*num(r.avgtoi);
  return minutes>0?num(r[field])*60/minutes:0;
}
function percentile(r,field,per60=false){
  const pool=poolForRow(r).map(x=>compareMetricValue(x,field,per60)).sort((a,b)=>a-b);
  if(!pool.length)return 0;
  const value=compareMetricValue(r,field,per60);
  let below=0,equal=0;
  for(const x of pool){if(x<value)below++;else if(x===value)equal++}
  return ((below+.5*equal)/pool.length)*100;
}
function renderCompare(){
  const a=compareRow('A'),b=compareRow('B');if(!a||!b)return;
  $('compareNameA').textContent=`${a.player} • ${rowSeasonCaption(a)}`;
  $('compareNameB').textContent=`${b.player} • ${rowSeasonCaption(b)}`;
  setTeamLogo($('compareLogoA'),a.team);setTeamLogo($('compareLogoB'),b.team);
  setTeamLogo($('compareTimelineLogoA'),a.team);setTeamLogo($('compareTimelineLogoB'),b.team);
  const per60=$('compareStatsMode').value==='per60';
  const metrics=[['Games Played','gp',true,0],['Magpie Score','score',true,2],['Hits','hits',true,0],['Blocked Shots','blocked',true,0],['Takeaways','takeaways',true,0],['Goals For','goalsFor',true,0],['Shots For','shotsFor',true,0],['Goals Against','goalsAgainst',false,0],['Shots Against','shotsAgainst',false,0],['Avg TOI','avgtoi',true,1]];
  $('comparisonBody').innerHTML=metrics.map(([label,key,higher,decimals])=>{
    const isRate=per60&&key!=='gp'&&key!=='score'&&key!=='avgtoi';
    const av=compareMetricValue(a,key,isRate),bv=compareMetricValue(b,key,isRate);
    const leadA=higher?av>bv:av<bv,leadB=higher?bv>av:bv<av;
    const ap=key==='gp'?null:Math.round(percentile(a,key,isRate));
    const bp=key==='gp'?null:Math.round(percentile(b,key,isRate));
    const left=ap===null?'':`<span class="percentile">${ordinal(ap)} pct</span><span class="compare-meter" aria-hidden="true"><i style="width:${ap}%"></i></span>`;
    const right=bp===null?'':`<span class="compare-meter" aria-hidden="true"><i style="width:${bp}%"></i></span><span class="percentile">${ordinal(bp)} pct</span>`;
    return `<div class="compare-row"><div class="compare-value ${leadA?'lead':''}"><strong>${fmt(av,isRate?2:decimals)}</strong>${left}</div><div class="compare-label">${esc(label)}${isRate?' /60':''}</div><div class="compare-value right ${leadB?'lead':''}">${right}<strong>${fmt(bv,isRate?2:decimals)}</strong></div></div>`;
  }).join('');
  renderCompareTimeline();
}

function renderCompareTimeline(){const card=$('compareTimelineCard');card.classList.toggle('hidden',!$('showCompareTimeline').checked);$('exportCompareTimeline').classList.toggle('hidden',!$('showCompareTimeline').checked);if(!$('showCompareTimeline').checked)return;const a=compareRow('A'),b=compareRow('B');if(!a||!b)return;const timelineRows=(player,side)=>(state.byPlayer.get(player)||[]).filter(r=>selectedSeasons('compareSeason'+side).length===1||selectedSeasons('compareSeason'+side).includes(r.season));const metric=$('compareTimelineMetric').value,years=[...new Set([...timelineRows(a.player,'A'),...timelineRows(b.player,'B')].map(r=>Number(r.season)))].sort((x,y)=>x-y);const chart=$('compareTimelineChart');chart.innerHTML='';$('compareTimelineTitle').textContent=metricLabel(metric);$('compareLegendA').textContent=a.player;$('compareLegendB').textContent=b.player;const records=[a,b].map((r,i)=>new Map(timelineRows(r.player,i?'B':'A').map(x=>[Number(x.season),metricVal(x,metric)])));const values=records.flatMap(m=>[...m.values()]);const max=Math.max(1,...values)*1.12,W=1000,H=330,L=62,R=25,T=25,B=48;const x=i=>L+(years.length===1?(W-L-R)/2:i*(W-L-R)/(years.length-1)),y=v=>T+(max-v)/max*(H-T-B);for(let i=0;i<=4;i++){const yy=T+i*(H-T-B)/4;chart.append(svg('line',{x1:L,y1:yy,x2:W-R,y2:yy,class:'chart-grid'}));const tx=svg('text',{x:L-10,y:yy+4,'text-anchor':'end',class:'chart-axis'});tx.textContent=fmt(max*(1-i/4),metric==='score'?1:0);chart.append(tx)}years.forEach((year,i)=>{const tx=svg('text',{x:x(i),y:H-18,'text-anchor':'middle',class:'chart-axis'});tx.textContent=year;chart.append(tx)});records.forEach((m,side)=>{let path='';years.forEach((year,i)=>{if(m.has(year)){path+=`${path&&m.has(years[i-1])?'L':'M'} ${x(i)} ${y(m.get(year))} `}});chart.append(svg('path',{d:path,class:side?'chart-compare-b':'chart-player'}));years.forEach((year,i)=>{if(!m.has(year))return;const dot=svg('circle',{cx:x(i),cy:y(m.get(year)),r:4,class:side?'chart-compare-dot-b':'chart-dot'});const title=svg('title');title.textContent=`${side?b.player:a.player} ${displaySeason(year)}: ${fmt(m.get(year),metric==='score'?2:0)}`;dot.append(title);chart.append(dot)})})}

function syncTeamList(){const s=$('teamSeason').value,teams=selectedTeams('teamSeason');setOptions($('teamSelect'),teams.map(t=>opt(t,teamName(t,s))).join(''),teams[0]);}
function teamContextRows(includeChanges=true){const s=$('teamSeason').value,t=$('teamSelect').value,minGP=num($('teamMinGP').value),pos=$('teamPosition').value;let rows=teamSelectionRows().filter(r=>r.gp>=minGP&&(pos==='both'||r.position===pos)&&r.team.split(',').map(clean).includes(t));if(includeChanges){rows=rows.filter(r=>!state.teamRemoved.has(r.player));if(state.teamAddedKey){const add=resolvePlayerKey(state.teamAddedKey);if(add&&(add.selectedSeasons||[add.season]).some(y=>selectedSeasons('teamSeason').includes(y))&&add.gp>=minGP&&(pos==='both'||add.position===pos)&&!rows.some(r=>r.player===add.player))rows.push({...add,simAdded:true});}}return rows}
function renderTeamCard(){const rows=teamContextRows(true);const s=$('teamSeason').value,t=$('teamSelect').value;$('teamCardName').textContent=t?`${seasonCaption('teamSeason')} ${teamName(t,s)}`:'Select a team';setTeamLogo($('teamCardLogo'),t);const notes=[];if(state.teamAddedKey)notes.push('1 simulated addition');if(state.teamRemoved.size)notes.push(`${state.teamRemoved.size} removed`);$('teamCardSub').textContent=`Minimum ${whole(num($('teamMinGP').value))} GP${notes.length?' • '+notes.join(' • '):''}`;$('teamAvgScore').textContent=rows.length?fmt(average(rows.map(r=>r.score))):'—';renderTeamHighlights();renderTeamTable();renderTeamAdjusters()}
function renderTeamHighlights(){const rows=teamContextRows(true).slice().sort((a,b)=>b.score-a.score);for(const id of ['teamHighlightA','teamHighlightB']){const prev=$(id).value;setOptions($(id),'<option value="">None</option>'+rows.map(r=>opt(r.key,r.player)).join(''),rows.some(r=>r.key===prev)?prev:'')}}
function renderTeamTable(){const rows=teamContextRows(true).slice().sort((a,b)=>b.score-a.score||b.gp-a.gp);const hi=new Set([$ ('teamHighlightA').value,$('teamHighlightB').value].filter(Boolean));$('teamTable').innerHTML=rows.map((r,i)=>`<div class="team-row ${hi.has(r.key)?'highlight':''} ${r.simAdded?'added':''}"><span class="rank">${i+1}</span><span class="player-name">${esc(r.player)}${r.simAdded?'<b class="tag">Added</b>':''}</span><span>${r.position}</span><span>${whole(r.gp)}</span><span>${whole(r.hits)}</span><span>${whole(r.blocked)}</span><span>${whole(r.takeaways)}</span><span class="score">${fmt(r.score)}</span></div>`).join('')||'<div class="team-row"><span></span><span>No players match the filters.</span></div>'}
function renderTeamAdjusters(){const s=$('teamSeason').value,t=$('teamSelect').value,pos=$('teamPosition').value,minGP=num($('teamMinGP').value);const addq=clean($('teamAddSearch').value).toLowerCase();const outside=teamSelectionRows(false).filter(r=>r.gp>=minGP&&(pos==='both'||r.position===pos)&&!r.team.split(',').map(clean).includes(t)&&(!addq||r.player.toLowerCase().includes(addq))).sort((a,b)=>a.player.localeCompare(b.player)).slice(0,18);$('teamAddResults').innerHTML=outside.map(r=>`<button class="picker-btn" data-add="${esc(r.key)}"><strong>${esc(r.player)}</strong><small>${esc(r.team)} • ${r.position} • ${whole(r.gp)} GP</small></button>`).join('');$('teamAddResults').querySelectorAll('[data-add]').forEach(b=>b.addEventListener('click',()=>{state.teamAddedKey=b.dataset.add;renderTeamCard()}));const chip=$('teamAddedChip');if(state.teamAddedKey&&!!resolvePlayerKey(state.teamAddedKey)){const r=resolvePlayerKey(state.teamAddedKey);chip.classList.remove('hidden');chip.innerHTML=`Added: <strong>${esc(r.player)}</strong> <small>(${esc(r.team)})</small>`;chip.onclick=()=>{state.teamAddedKey='';renderTeamCard()}}else chip.classList.add('hidden');const remq=clean($('teamRemoveSearch').value).toLowerCase();const current=teamSelectionRows().filter(r=>r.gp>=minGP&&(pos==='both'||r.position===pos)&&r.team.split(',').map(clean).includes(t)&&(!remq||r.player.toLowerCase().includes(remq))).sort((a,b)=>a.player.localeCompare(b.player)).slice(0,24);$('teamRemoveResults').innerHTML=current.map(r=>`<button class="remove-btn ${state.teamRemoved.has(r.player)?'removed':''}" data-remove="${esc(r.player)}"><strong>${state.teamRemoved.has(r.player)?'Removed: ':''}${esc(r.player)}</strong><small>${state.teamRemoved.has(r.player)?'Click to add back':`${r.position} • ${whole(r.gp)} GP`}</small></button>`).join('');$('teamRemoveResults').querySelectorAll('[data-remove]').forEach(b=>b.addEventListener('click',()=>{const p=b.dataset.remove;state.teamRemoved.has(p)?state.teamRemoved.delete(p):state.teamRemoved.add(p);renderTeamCard()}))}

const roles=[
  {key:'f1',label:'Line 1 Forwards',position:'F',count:3},{key:'f2',label:'Line 2 Forwards',position:'F',count:3},{key:'f3',label:'Line 3 Forwards',position:'F',count:3},{key:'f4',label:'Line 4 Forwards',position:'F',count:3},{key:'d1',label:'Defence Pair 1',position:'D',count:2},{key:'d2',label:'Defence Pair 2',position:'D',count:2},{key:'d3',label:'Defence Pair 3',position:'D',count:2}
];
function defaultRoleConfig(){return {f1:{min:16,max:Infinity,toi:21},f2:{min:12,max:22,toi:17},f3:{min:9,max:18,toi:13},f4:{min:0,max:15,toi:9},d1:{min:19,max:Infinity,toi:25},d2:{min:15,max:26,toi:20},d3:{min:0,max:21,toi:15}}}
function buildRoleSettings(){if(!state.roleConfig)state.roleConfig=defaultRoleConfig();$('roleSettingsGrid').innerHTML=roles.map(role=>{const c=state.roleConfig[role.key];return `<div class="role-setting" data-role="${role.key}"><strong>${role.label}</strong><div class="range-inputs"><input data-field="min" type="number" step="0.1" value="${c.min}"><span>to</span><input data-field="max" type="text" value="${Number.isFinite(c.max)?c.max:'∞'}"></div><label class="assigned">Assigned TOI<input data-field="toi" type="number" step="0.1" value="${c.toi}"></label></div>`}).join('');$('roleSettingsGrid').querySelectorAll('input').forEach(inp=>inp.addEventListener('input',()=>{const wrap=inp.closest('[data-role]'),k=wrap.dataset.role,f=inp.dataset.field;let v=clean(inp.value);state.roleConfig[k][f]=(f==='max'&&['∞','inf','infinity',''].includes(v.toLowerCase()))?Infinity:num(v);buildLineupEditor();renderRosterCard()}))}
function syncRosterTeamList(){const s=$('rosterSeason').value,teams=selectedTeams('rosterSeason');const prev=$('rosterTeam').value;setOptions($('rosterTeam'),'<option value="">All teams</option>'+teams.map(t=>opt(t,teamName(t,s))).join(''),teams.includes(prev)?prev:'')}
function slotId(roleKey,i){return `${roleKey}-${i}`}
function rosterMagpieScore(r){if($('rosterStatMode').value!=='blend')return r.score;return magpie({...r,goalsAgainst:(r.goalsAgainst+r.xGoalsAgainst)/2,shotsAgainst:(r.shotsAgainst+r.xShotsAgainst)/2})}
function rosterCandidates(role,season=null){const t=$('rosterTeam').value,minGP=num($('rosterMinGP').value),c=state.roleConfig[role.key];return (season===null||season==='__selected__'?selectionRows('rosterSeason'):state.rows.filter(r=>r.season===season)).filter(r=>r.position===role.position&&r.gp>=minGP&&(!t||r.team.split(',').map(clean).includes(t))&&r.avgtoi>=c.min&&r.avgtoi<=c.max).sort((a,b)=>a.player.localeCompare(b.player)||b.score-a.score)}
function rosterPlayerOptions(candidates,query,selected){const matches=candidates.filter(r=>r.player.toLocaleLowerCase().includes(clean(query).toLocaleLowerCase()));const shown=selected&& !matches.some(r=>r.key===selected)?[candidates.find(r=>r.key===selected),...matches].filter(Boolean):matches;return {count:matches.length,html:`<option value="">Select player</option><option value="__rookie__">+ Add rookie</option>${shown.map(r=>`<option value="${esc(r.key)}">${esc(r.player)} • ${fmt(r.avgtoi,1)} TOI • ${fmt(rosterMagpieScore(r))}</option>`).join('')}${!matches.length?'<option disabled>No matching players</option>':''}`}}
function slotSeason(id){return state.rosterSlotSeasons[id]||(selectedSeasons('rosterSeason').length>1?'__selected__':$('rosterSeason').value)}
function buildLineupEditor(){
  if(!state.roleConfig)state.roleConfig=defaultRoleConfig();
  $('lineupEditor').innerHTML=roles.map(role=>{
    const slots=Array.from({length:role.count},(_,i)=>{
      const id=slotId(role.key,i),season=slotSeason(id),cand=rosterCandidates(role,season),rookie=Object.hasOwn(state.rosterRookies,id),cur=state.rosterSelected[id]||'';
      if(cur&&!cand.some(r=>r.key===cur))state.rosterSelected[id]='';
      const detail=rookie
        ? `<div class="rookie-entry"><label>Rookie name<input data-rookie="${id}" type="text" maxlength="60" value="${esc(state.rosterRookies[id])}" placeholder="Enter name" autocomplete="off"></label><button type="button" class="button ghost rookie-remove" data-remove-rookie="${id}">Remove</button></div>`
        : `<label class="slot-season">Season<select data-slot-season="${id}">${selectedSeasons('rosterSeason').length>1?`<option value="__selected__" ${season==='__selected__'?'selected':''}>Combined selected seasons</option>`:''}${state.seasons.map(s=>`<option value="${s}" ${s===season?'selected':''}>${displaySeason(s)}</option>`).join('')}</select></label>`;
      const label=`${role.position==='F'?'Forward':'Defence'} ${i+1}`,query=state.rosterSearch[id]||'',options=rosterPlayerOptions(cand,query,cur);
      return `<div class="slot"><div class="slot-fields"><label>${label}${rookie?'':`<input data-player-search="${id}" type="search" value="${esc(query)}" placeholder="Search players…" autocomplete="off">`}</label><select data-slot="${id}" data-role="${role.key}" aria-label="${label} player">${options.html}</select>${detail}</div><div class="slot-meta" data-slot-meta="${id}">${rookie?'Rookie • no projected stats':`${query?`${options.count} matching / `:''}${cand.length} eligible • ${fmt(state.roleConfig[role.key].toi,1)} assigned TOI`}</div></div>`;
    }).join('');
    return `<div class="line-group"><div class="line-group-title"><strong>${role.label}</strong><span>${state.roleConfig[role.key].min}–${Number.isFinite(state.roleConfig[role.key].max)?state.roleConfig[role.key].max:'∞'} pool TOI</span></div><div class="slot-grid ${role.position==='D'?'defence':''}">${slots}</div></div>`;
  }).join('');
  $('lineupEditor').querySelectorAll('select[data-slot]').forEach(select=>{const id=select.dataset.slot;select.value=Object.hasOwn(state.rosterRookies,id)?'__rookie__':state.rosterSelected[id]||''});
  $('lineupEditor').querySelectorAll('input[data-player-search]').forEach(input=>input.addEventListener('input',()=>{
    const id=input.dataset.playerSearch,role=roles.find(r=>id.startsWith(r.key+'-')),candidates=rosterCandidates(role,slotSeason(id));
    state.rosterSearch[id]=input.value;
    const selected=state.rosterSelected[id]||'',options=rosterPlayerOptions(candidates,input.value,selected),select=$('lineupEditor').querySelector(`select[data-slot="${id}"]`);
    select.innerHTML=options.html;select.value=selected;
    $('lineupEditor').querySelector(`[data-slot-meta="${id}"]`).textContent=`${input.value?`${options.count} matching / `:''}${candidates.length} eligible • ${fmt(state.roleConfig[role.key].toi,1)} assigned TOI`;
  }));
  $('lineupEditor').querySelectorAll('select[data-slot]').forEach(s=>s.addEventListener('change',()=>{
    const id=s.dataset.slot,rookie=s.value==='__rookie__';
    if(rookie){state.rosterRookies[id]='';state.rosterSelected[id]=''}
    else{delete state.rosterRookies[id];state.rosterSelected[id]=s.value;enforceUnique(id,s.value)}
    buildLineupEditor();renderRosterCard();
    if(rookie)$('lineupEditor').querySelector(`[data-rookie="${id}"]`)?.focus();
  }));
  $('lineupEditor').querySelectorAll('input[data-rookie]').forEach(input=>input.addEventListener('input',()=>{
    state.rosterRookies[input.dataset.rookie]=input.value;
    renderRosterCard();
  }));
  $('lineupEditor').querySelectorAll('button[data-remove-rookie]').forEach(button=>button.addEventListener('click',()=>{
    delete state.rosterRookies[button.dataset.removeRookie];buildLineupEditor();renderRosterCard();
  }));
  $('lineupEditor').querySelectorAll('select[data-slot-season]').forEach(s=>s.addEventListener('change',()=>{
    const id=s.dataset.slotSeason,old=resolvePlayerKey(state.rosterSelected[id]);
    state.rosterSlotSeasons[id]=s.value;
    const role=roles.find(r=>id.startsWith(r.key+'-'));
    const replacement=old&&rosterCandidates(role,s.value).find(r=>r.player===old.player);
    state.rosterSelected[id]=replacement?.key||'';
    enforceUnique(id,state.rosterSelected[id]);buildLineupEditor();renderRosterCard();
  }));
  updateSelectedCount();
}
function enforceUnique(changed,key){const chosen=resolvePlayerKey(key);if(!chosen)return;for(const [slot,v] of Object.entries(state.rosterSelected))if(slot!==changed&&resolvePlayerKey(v)?.player===chosen.player)state.rosterSelected[slot]=''}
function updateSelectedCount(){const n=Object.values(state.rosterSelected).filter(Boolean).length,rookies=Object.keys(state.rosterRookies).length;$('selectedCount').textContent=`${n} / 18 with stats${rookies?` • ${rookies} rookie${rookies===1?'':'s'}`:''}`}
function getSelectedEntries(){const out=[];for(const role of roles)for(let i=0;i<role.count;i++){const id=slotId(role.key,i),key=state.rosterSelected[id],row=resolvePlayerKey(key);if(row)out.push({slot:id,role,row})}return out}
function projectedPlayer(e){const r=e.row,gp=r.gp||1,actual=r.avgtoi||1,assigned=state.roleConfig[e.role.key].toi,k=assigned/actual,blend=$('rosterStatMode').value==='blend';const value=(recorded,expected)=>((blend?(recorded+expected)/2:recorded)/gp)*k;return {assigned,hits:(r.hits/gp)*k,blocked:(r.blocked/gp)*k,takeaways:(r.takeaways/gp)*k,minors:(r.minors/gp)*k,ga:value(r.goalsAgainst,r.xGoalsAgainst),sa:value(r.shotsAgainst,r.xShotsAgainst),gf:value(r.goalsFor,r.xGoalsFor),sf:value(r.shotsFor,r.xShotsFor)}}
function rosterTotals(){const entries=getSelectedEntries(),t={entries,hits:0,blocked:0,takeaways:0,minors:0,ga:0,sa:0,gf:0,sf:0,assigned:0,weightedScore:0};entries.forEach(e=>{const p=projectedPlayer(e);for(const k of ['hits','blocked','takeaways','minors','ga','sa','gf','sf','assigned'])t[k]+=p[k];t.weightedScore+=rosterMagpieScore(e.row)*p.assigned});t.score=t.assigned?t.weightedScore/t.assigned:0;for(const k of ['gf','sf','ga','sa'])t[k]=t.assigned?t[k]*60/t.assigned:0;return t}
function renderRosterCard(){
  updateSelectedCount();
  const t=rosterTotals(),s=$('rosterSeason').value;
  const preview=$('rosterStatMode').value==='blend';
  $('rosterStatDescription').textContent=preview?'Goals use 50% actual + 50% expected goals. Shots use 50% actual + 50% expected shots on goal (xOnGoal). Magpie Score uses the blended goals and shots against.':'Uses actual goals and shots from each player’s selected season, adjusted for assigned minutes.';
  $('rosterCardSeason').textContent=clean($('rosterCustomSubtitle').value)||seasonCaption('rosterSeason');
  $('rosterCardTitle').textContent=clean($('rosterCustomTitle').value)||'Projected Lineup';
  setTeamLogo($('rosterCardLogo'),$('rosterCardTeamLogo').value);
  $('rosterScore').textContent=fmt(t.score);
  $('rosterHits').textContent=fmt(t.hits,1);$('rosterBlocks').textContent=fmt(t.blocked,1);$('rosterTakeaways').textContent=fmt(t.takeaways,1);
  $('rosterGF').textContent=fmt(t.gf,1);$('rosterSF').textContent=fmt(t.sf,1);$('rosterGA').textContent=fmt(t.ga,1);$('rosterSA').textContent=fmt(t.sa,1);
  $('rosterCardLines').innerHTML=roles.map(role=>{
    const players=Array.from({length:role.count},(_,i)=>{
      const id=slotId(role.key,i),row=resolvePlayerKey(state.rosterSelected[id]);
      if(row)return `<div class="roster-player"><strong>${esc(row.player)}</strong><small>${rowSeasonCaption(row)} • ${fmt(state.roleConfig[role.key].toi,1)} min • ${fmt(rosterMagpieScore(row))} Magpie</small></div>`;
      if(Object.hasOwn(state.rosterRookies,id))return `<div class="roster-player rookie-player"><strong>${esc(state.rosterRookies[id])||'Rookie'}</strong><small>Rookie • No projected stats</small></div>`;
      return '<div class="roster-player"><strong>Open</strong><small>Select player</small></div>';
    }).join('');
    return `<div class="roster-line"><div class="roster-line-label">${esc(role.position==='F'?role.label.replace(' Forwards',''):role.label)}</div><div class="roster-players ${role.position==='D'?'defence':''}">${players}</div></div>`;
  }).join('');
}
function autoLoadTeam(){const team=$('rosterTeam').value;if(!team){alert('Choose a team first.');return}state.rosterSelected={};state.rosterSlotSeasons={};state.rosterRookies={};const used=new Set();for(const role of roles){const cand=rosterCandidates(role).filter(r=>!used.has(r.player)).sort((a,b)=>b.avgtoi-a.avgtoi||rosterMagpieScore(b)-rosterMagpieScore(a));for(let i=0;i<role.count;i++){const r=cand[i];if(r){state.rosterSelected[slotId(role.key,i)]=r.key;used.add(r.player)}}}$('rosterCardTeamLogo').value=nhlLogoTeam(team);buildLineupEditor();renderRosterCard()}
function autoFillLineup(){const metric=$('autoFillMetric').value,direction=$('autoFillDirection').value,lowerIsBetter=metric==='ga'||metric==='sa',ascending=direction==='best'?lowerIsBetter:!lowerIsBetter;state.rosterSelected={};state.rosterSlotSeasons={};state.rosterRookies={};const used=new Set();for(const role of roles){const value=r=>metric==='score'?rosterMagpieScore(r):projectedPlayer({row:r,role})[metric];const cand=rosterCandidates(role).filter(r=>!used.has(r.player)).sort((a,b)=>(ascending?value(a)-value(b):value(b)-value(a))||b.gp-a.gp||a.player.localeCompare(b.player));for(let i=0;i<role.count;i++){const r=cand[i];if(r){state.rosterSelected[slotId(role.key,i)]=r.key;used.add(r.player)}}}buildLineupEditor();renderRosterCard()}

const rankingsModes={
 'magpie-top':{title:'Top 20 · Magpie Score',metric:'score',label:'MAGPIE',ascending:false},
 'hits-top':{title:'Top 20 · Hits',metric:'hits',label:'HITS',ascending:false},
 'blocked-top':{title:'Top 20 · Blocked Shots',metric:'blocked',label:'BLOCKS',ascending:false},
 'takeaways-top':{title:'Top 20 · Takeaways',metric:'takeaways',label:'TKA',ascending:false},
 'magpie-bottom':{title:'Bottom 20 · Magpie Score',metric:'score',label:'MAGPIE',ascending:true}
};
function syncRankingsSlider(){const season=$('rankingsSeason').value,max=Math.max(1,...selectionRows('rankingsSeason').map(r=>r.gp)),slider=$('rankingsMinGP');slider.max=String(max);slider.value=String(Math.max(1,Math.min(max,num(slider.value)||5)));$('rankingsGPMax').textContent=`${max} GP`;}
function rankedPlayers(season,mode,minGP,position='both'){const config=rankingsModes[mode]||rankingsModes['magpie-top'];return combinedRows(Array.isArray(season)?season:[season]).filter(r=>r.gp>=minGP&&(position==='both'||r.position===position)&&Number.isFinite(r[config.metric])).slice().sort((a,b)=>(config.ascending?a[config.metric]-b[config.metric]:b[config.metric]-a[config.metric])||b.gp-a.gp||a.player.localeCompare(b.player)||a.key.localeCompare(b.key));}
function renderRankings(){
 const season=$('rankingsSeason').value,mode=$('rankingsMode').value||'magpie-top',config=rankingsModes[mode],minGP=Math.max(1,num($('rankingsMinGP').value)||1),position=$('rankingsPosition').value||'both',positionLabel=position==='F'?'Forwards':position==='D'?'Defence':'Forwards & Defence',eligible=rankedPlayers(selectedSeasons('rankingsSeason'),mode,minGP,position),shown=eligible.slice(0,20);
 $('rankingsGPValue').textContent=`${minGP} GP`;$('rankingsMinGP').setAttribute('aria-valuetext',`${minGP} games minimum`);$('rankingsCardSeason').textContent=`NHL · ${seasonCaption('rankingsSeason')}`;$('rankingsCardTitle').textContent=config.title;$('rankingsCardContext').textContent=(config.metric==='score'?'Magpie Score':'Selected season totals')+' · '+positionLabel;
 const row=(r,i)=>`<div class="ranking-row ${i<3?'ranking-podium':''}"><span class="ranking-place">${i+1}</span><div class="ranking-player"><img data-rank-team="${esc(r.team)}" class="ranking-team-logo" alt=""><div><strong>${esc(r.player)}</strong><small>${esc(r.team)} · ${r.position}</small></div></div><span class="ranking-gp">${whole(r.gp)}</span><strong class="ranking-value">${config.metric==='score'?fmt(r.score):whole(r[config.metric])}</strong></div>`;
 const column=(start,end)=>`<div class="ranking-column"><div class="ranking-table-head"><span>#</span><span>PLAYER</span><span>GP</span><span>${config.label}</span></div>${shown.slice(start,end).map((r,i)=>row(r,start+i)).join('')}</div>`;
 $('rankingsRows').innerHTML=shown.length?column(0,10)+(shown.length>10?column(10,20):''):'<div class="rankings-empty">No players meet this games-played minimum.</div>';
 $('rankingsRows').querySelectorAll('[data-rank-team]').forEach(img=>setTeamLogo(img,img.dataset.rankTeam));
 $('rankingsFooter').textContent=`${positionLabel} · Minimum ${minGP} GP · ${eligible.length.toLocaleString()} qualifying players${shown.length<20?' · Showing '+shown.length:''}`;
}

function exportCardName(id){
  const player=$('playerSelect').value,season=seasonCaption('playerSeason'),a=$('comparePlayerA').value,b=$('comparePlayerB').value;
  const names={similarityCard:`${similarityReference()?.player||'Player'}-${$('similarityMode').value}-${$('similarityMode').value==='career'?'career':seasonCaption('similaritySeason')}-similar-players`,rankingsCard:`NHL-${seasonCaption('rankingsSeason')}-${$('rankingsMode').value}-${$('rankingsPosition').value||'both'}-min-${$('rankingsMinGP').value}-GP`,playerCard:`${player}-${season}-magpie-card`,playerTimelineCard:`${player}-career-timeline`,comparisonCard:`${a}-vs-${b}-comparison`,compareTimelineCard:`${a}-vs-${b}-timeline`,teamCard:`${seasonCaption('teamSeason')}-${teamName($('teamSelect').value)}-team-card`,rosterCard:`${$('rosterCustomTitle').value}-${$('rosterCustomSubtitle').value||seasonCaption('rosterSeason')}-lineup`};
  return `${clean(names[id]||'magpie-card').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').slice(0,100)||'magpie-card'}.png`;
}
function waitForPngAsset(promise,ms=2000){
 return new Promise(resolve=>{const timer=setTimeout(()=>resolve(undefined),ms);Promise.resolve(promise).then(value=>{clearTimeout(timer);resolve(value)},()=>{clearTimeout(timer);resolve(undefined)});});
}
const pngPlaceholder='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
async function preparePngAssets(copy){
 await Promise.all([waitForPngAsset(document.fonts.ready),...Array.from(copy.querySelectorAll('img'),async img=>{
   if(!img.getAttribute('src'))return;
   img.loading='eager';
   const ready=await waitForPngAsset(img.decode().then(()=>true));
   if(!ready){img.removeAttribute('srcset');img.src=pngPlaceholder;}
 })]);
 const fontEmbedCSS=await waitForPngAsset(window.htmlToImage.getFontEmbedCSS(copy),2500);
 return {fontEmbedCSS,skipFonts:!fontEmbedCSS,imagePlaceholder:pngPlaceholder};
}
function offerPng(status,blob,filename){
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;link.download=filename;link.textContent='Save PNG';link.style.color='inherit';link.style.textDecoration='underline';
 status.replaceChildren(document.createTextNode('PNG ready. '),link);
 status.dataset.pngUrl=url;
 link.click();
}
function clearPngLink(status){
 if(status.dataset.pngUrl){URL.revokeObjectURL(status.dataset.pngUrl);delete status.dataset.pngUrl;}
 status.replaceChildren();
}
async function renderTimelinePng(card){
  const chart=card.querySelector('#timelineChart');
  if(!chart?.children.length)throw new Error('Select a player first');
  const copy=chart.cloneNode(true);
  const live=chart.querySelectorAll('line,path,circle,text');
  copy.querySelectorAll('line,path,circle,text').forEach((part,i)=>{
    const style=getComputedStyle(live[i]);
    part.removeAttribute('class');
    for(const key of ['fill','stroke','stroke-width','stroke-dasharray','stroke-linecap','stroke-linejoin','font-weight','font-size']){
      part.style.setProperty(key,style.getPropertyValue(key));
    }
    part.style.fontFamily='system-ui, sans-serif';
  });
  copy.setAttribute('width','1000');copy.setAttribute('height','420');
  const chartImage=new Image();
  chartImage.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy));
  await chartImage.decode();
  const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=744;
  const ctx=canvas.getContext('2d');
  const gradient=ctx.createLinearGradient(0,0,1200,744);
  gradient.addColorStop(0,'#102529');gradient.addColorStop(1,'#0d1416');ctx.fillStyle=gradient;ctx.fillRect(0,0,1200,744);
  ctx.fillStyle='#00d5c7';ctx.fillRect(0,0,1200,3);
  const images=[...card.querySelectorAll('img:not(.hidden)')].filter(img=>{
    try{const url=new URL(img.currentSrc||img.src,location.href);return url.origin===location.origin||url.protocol==='data:'}catch{return false}
  });
  await Promise.all(images.map(img=>waitForPngAsset(img.decode())));
  let right=1154;
  for(const img of images){if(!img.naturalWidth)continue;const size=Math.min(60,60*img.naturalWidth/img.naturalHeight);ctx.drawImage(img,right-size,34,size,size*img.naturalHeight/img.naturalWidth);right-=size+16;}
  ctx.font='bold 15px system-ui';ctx.fillStyle='#00d5c7';ctx.fillText('CAREER TIMELINE',42,51);
  ctx.font='bold 35px system-ui';ctx.fillStyle='#f7ffff';ctx.fillText(card.querySelector('#timelineTitle').textContent,42,99,Math.max(600,right-64));
  const legend=(label,color,x)=>{ctx.fillStyle=color;ctx.fillRect(x,134,27,3);ctx.fillStyle='#c7dadb';ctx.font='16px system-ui';ctx.fillText(label,x+37,141);};
  legend('Player','#00d5c7',42);legend('Position avg.','#88999a',152);
  ctx.fillStyle='#0b1518';ctx.fillRect(42,167,1116,485);
  ctx.drawImage(chartImage,42,175,1116,468);
  ctx.fillStyle='#d4e2e3';ctx.font='bold 17px system-ui';
  ctx.fillText([...card.querySelectorAll('.summary-pill')].map(el=>el.textContent).join('   •   '),42,698,1116);
  return canvas;
}
async function renderPlayerCardPng(card){
  if(!currentPlayerRow())throw new Error('Select a player first');
  const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=698;
  const ctx=canvas.getContext('2d');
  const mint='#00d5c7',white='#f7ffff',muted='#9db0b4';
  const text=(value,x,y,size,color=white,bold=false,maxWidth=1100)=>{
    ctx.fillStyle=color;ctx.font=(bold?'700 ':'')+size+'px system-ui, sans-serif';
    ctx.fillText(value,x,y,maxWidth);
  };
  const box=(x,y,w,h,r,fill,stroke)=>{
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();
    if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}
  };
  const label=id=>card.querySelector('#'+id).textContent.trim();
  const gradient=ctx.createLinearGradient(0,0,1200,698);
  gradient.addColorStop(0,'#102629');gradient.addColorStop(1,'#0d1416');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,1200,698);
  ctx.fillStyle=mint;ctx.fillRect(0,0,1200,4);
  const images=[card.querySelector('.magpie-logo'),card.querySelector('#playerTeamLogo')];
  const ready=await Promise.all(images.map(async img=>{
    if(!img||img.classList.contains('hidden')||!img.getAttribute('src'))return null;
    try{
      const url=new URL(img.currentSrc||img.src,location.href);
      if(url.origin!==location.origin&&url.protocol!=='data:')return null;
      return await waitForPngAsset(img.decode().then(()=>img))||null;
    }catch{return null;}
  }));
  const logo=(img,x,y,size)=>{
    if(!img?.naturalWidth||!img.naturalHeight)return;
    const scale=size/Math.max(img.naturalWidth,img.naturalHeight);
    const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    ctx.drawImage(img,x+(size-w)/2,y+(size-h)/2,w,h);
  };
  logo(ready[0],43,32,64);
  text('MAGPIE SCORE',126,60,24,mint,true);
  text(label('playerCardSeason'),126,86,17,muted,true);
  logo(ready[1],45,137,80);
  const nameX=ready[1]?147:44;
  text(label('playerCardName'),nameX,183,48,white,true,880-nameX);
  text(label('playerCardMeta'),nameX,219,20,muted,false,880-nameX);
  box(912,110,244,126,20,'#0a1b1e','#235456');
  text('MAGPIE',933,138,13,muted,true);
  text(label('playerScore'),932,187,48,mint,true,201);
  text(label('playerRank'),933,215,14,muted,false,202);
  for(const [i,stat] of [...card.querySelectorAll('.stat-box')].entries()){
    const x=44+(i%4)*282,y=274+Math.floor(i/4)*196;
    const primary=stat.classList.contains('focus');
    box(x,y,266,174,14,primary?'#112c2e':'#101c1f',primary?'#225457':'#26363a');
    text(stat.querySelector('span').textContent.trim(),x+19,y+36,18,muted,true,228);
    text(stat.querySelector('strong').textContent.trim(),x+19,y+101,44,primary?mint:white,true,228);
    text(stat.querySelector('small').textContent.trim(),x+19,y+144,16,muted,false,228);
  }
  return canvas;
}
async function downloadCard(button){
  const card=$(button.dataset.exportCard);if(!card||card.classList.contains('hidden')||button.disabled)return;
  button.disabled=true;const originalText=button.textContent;button.textContent='Creating PNG…';clearPngLink($('downloadStatus'));$('downloadStatus').textContent='Creating image…';
  const stage=document.createElement('div');stage.style.cssText='position:fixed;left:-20000px;top:0;width:900px;pointer-events:none';
  try{
    if(card.id==='playerTimelineCard'||card.id==='playerCard'){
      const canvas=await (card.id==='playerTimelineCard'?renderTimelinePng(card):renderPlayerCardPng(card));
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob)throw new Error('PNG encoding failed');offerPng($('downloadStatus'),blob,exportCardName(card.id));return;
    }
    if(!window.htmlToImage)throw new Error('Image renderer unavailable');
    const copy=card.cloneNode(true);copy.classList.add('export-card');copy.style.width='900px';copy.style.maxWidth='none';copy.style.margin='0';copy.style.position='relative';copy.style.top='auto';
    // SVG presentation styles can disappear when the chart is serialized into an image.
    // Resolve them against the live chart and carry the values onto its exported copy.
    const svgParts=card.querySelectorAll('svg line, svg path, svg circle, svg text');
    const svgCopies=copy.querySelectorAll('svg line, svg path, svg circle, svg text');
    svgParts.forEach((part,i)=>{
      const computed=getComputedStyle(part),target=svgCopies[i];
      for(const property of ['fill','stroke','stroke-width','stroke-dasharray','vector-effect','font-size','font-family','font-weight']){
        const value=computed.getPropertyValue(property);
        if(value)target.style.setProperty(property,value);
      }
    });
    stage.append(copy);document.body.append(stage);
    const assets=await preparePngAssets(copy);
    const height=Math.ceil(Math.max(copy.scrollHeight,copy.getBoundingClientRect().height));
    const canvas=await window.htmlToImage.toCanvas(copy,{width:900,height,canvasWidth:1200,canvasHeight:Math.ceil(height*4/3),pixelRatio:1,backgroundColor:'#0d1416',...assets});
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('PNG encoding failed');
    offerPng($('downloadStatus'),blob,exportCardName(card.id));
  }catch(error){console.error('Card download failed',error);$('downloadStatus').textContent='Could not create the PNG. Please try again.'}
  finally{stage.remove();button.disabled=false;button.textContent=originalText}
}

init();



