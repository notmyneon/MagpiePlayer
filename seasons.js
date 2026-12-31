'use strict';
// Multi-season controls keep the existing select IDs and change events compatible.
const seasonSelections=new Map(),seasonPickerStates=new Map();
const multiSeasonControls=['playerSeason','compareSeasonA','compareSeasonB','similaritySeason','rankingsSeason','teamSeason','rosterSeason'];
function selectedSeasons(id){return [...(seasonSelections.get(id)||new Set([document.getElementById(id)?.value].filter(Boolean)))].sort((a,b)=>Number(a)-Number(b));}
function seasonCaption(value){const ys=(Array.isArray(value)?value:selectedSeasons(value)).slice().sort((a,b)=>Number(a)-Number(b));return !ys.length?'No seasons':ys.length===1?displaySeason(ys[0]):ys.length<=3?ys.map(displaySeason).join(', '):`${ys.length} seasons · ${displaySeason(ys[0])} to ${displaySeason(ys[ys.length-1])}`;}
function refreshSeasonPicker(select){
 const picker=seasonPickerStates.get(select?.id);if(!picker)return;
 const available=[...select.options].map(o=>o.value).filter(Boolean),previous=seasonSelections.get(select.id)||new Set();
 const valid=new Set([...previous].filter(y=>available.includes(y)));if(!valid.size&&select.value)valid.add(select.value);seasonSelections.set(select.id,valid);select.value=[...valid].sort((a,b)=>Number(a)-Number(b)).at(-1)||'';
 picker.summary.textContent=seasonCaption([...valid]);
 picker.list.innerHTML=available.map(y=>`<label><input type="checkbox" value="${esc(y)}" ${valid.has(y)?'checked':''}>${esc(displaySeason(y))}</label>`).join('');
}
function initSeasonPickers(){
 for(const id of multiSeasonControls){
 const select=document.getElementById(id);if(!select||seasonPickerStates.has(id))continue;
 const old=select.parentElement,wrapper=document.createElement('div');wrapper.className='season-control';if(old.id)wrapper.id=old.id;
 const label=document.createElement('span');label.className='season-control-label';label.textContent='Seasons';label.id=id+'-label';
 const picker=document.createElement('details');picker.className='season-picker';picker.dataset.seasonPicker=id;
 picker.innerHTML=`<summary aria-labelledby="${id}-label"></summary><div class="season-picker-menu"><button type="button" data-select-all>All available seasons</button><div class="season-picker-list"></div></div>`;
 old.replaceWith(wrapper);wrapper.append(label,select,picker);select.hidden=true;select.setAttribute('aria-labelledby',label.id);
 const data={summary:picker.querySelector('summary'),list:picker.querySelector('.season-picker-list'),dispatching:false};seasonPickerStates.set(id,data);refreshSeasonPicker(select);
 const commit=()=>{select.value=selectedSeasons(id).at(-1)||'';data.dispatching=true;select.dispatchEvent(new Event('change',{bubbles:true}));data.dispatching=false;refreshSeasonPicker(select);};
 data.list.addEventListener('change',e=>{if(e.target.tagName!=='INPUT')return;const chosen=seasonSelections.get(id);if(e.target.checked)chosen.add(e.target.value);else if(chosen.size>1)chosen.delete(e.target.value);else e.target.checked=true;commit();});
 picker.querySelector('[data-select-all]').onclick=()=>{seasonSelections.set(id,new Set([...select.options].map(o=>o.value).filter(Boolean)));commit();};
 select.addEventListener('change',()=>{if(!data.dispatching){seasonSelections.set(id,new Set([select.value].filter(Boolean)));refreshSeasonPicker(select);}},true);
 }
 document.addEventListener('click',e=>{document.querySelectorAll('.season-picker[open]').forEach(p=>{if(!p.contains(e.target))p.open=false;});});
}
const combinedPlayerRows=new Map(),combinedRowsCache=new Map();
function rowSeasonCaption(r){return r?seasonCaption(r.selectedSeasons||[r.season]):'—';}
function combinedRows(years,source=state.rows,keyScope=''){
 const ys=[...new Set(years)].sort((a,b)=>Number(a)-Number(b));if(ys.length<2)return source.filter(r=>ys.includes(r.season));
 const cacheKey=ys.join(',');if(source===state.rows&&combinedRowsCache.has(cacheKey))return combinedRowsCache.get(cacheKey);
 const groups=new Map(),counts=['gp','hits','blocked','takeaways','minors','shotsFor','shotsAgainst','goalsFor','goalsAgainst','xGoalsFor','xGoalsAgainst','xShotsFor','xShotsAgainst'];
 for(const r of source){if(!ys.includes(r.season))continue;const group=r.player.toLowerCase()+'|'+r.position;
 if(!groups.has(group))groups.set(group,{...r,key:r.player.toLowerCase()+'|'+cacheKey+'|'+r.position+keyScope,season:cacheKey,selectedSeasons:ys,contributingSeasons:[],totalTOI:0,...Object.fromEntries(counts.map(k=>[k,0])),teamCodes:new Set()});
 const a=groups.get(group);for(const k of counts)a[k]+=num(r[k]);a.totalTOI+=num(r.totalTOI)||num(r.avgtoi)*num(r.gp);a.contributingSeasons.push(r.season);r.team.split(',').map(clean).filter(Boolean).forEach(t=>a.teamCodes.add(t));
 }
 const result=[...groups.values()].map(a=>{a.avgtoi=a.gp?a.totalTOI/a.gp:0;a.score=magpie(a);a.team=[...a.teamCodes].join(', ');delete a.teamCodes;combinedPlayerRows.set(a.key,a);return a;});
 if(source===state.rows)combinedRowsCache.set(cacheKey,result);return result;
}
function selectionRows(id,source=state.rows,keyScope=''){return combinedRows(selectedSeasons(id),source,keyScope);}
function resolvePlayerKey(key){return state.byKey.get(key)||combinedPlayerRows.get(key);}
function teamSelectionRows(inside=true){const team=$('teamSelect').value;return selectionRows('teamSeason',state.rows.filter(r=>r.team.split(',').map(clean).includes(team)===inside),'|team-context:'+team+':'+inside);}
function selectedTeams(id){return [...new Set(selectedSeasons(id).flatMap(y=>state.teamsBySeason.get(y)||[]))].sort();}
const combinedSimilarityCache=new Map();
function selectedSimilarityProfiles(){
 const years=selectedSeasons('similaritySeason');if(years.length<2)return playerSimilarity.seasons.filter(r=>years.includes(r.season));
 const token=years.join(',');if(combinedSimilarityCache.has(token))return combinedSimilarityCache.get(token);
 const groups=new Map();for(const r of playerSimilarity.seasons){if(!years.includes(r.season))continue;if(!groups.has(r.uid))groups.set(r.uid,[]);groups.get(r.uid).push(r);}
 const profiles=[...groups].map(([uid,rs])=>{rs.sort((a,b)=>Number(a.season)-Number(b.season));const latest=rs.at(-1),counts=['gp','minutes','hits','blocked','takeaways','minors','shotsFor','shotsAgainst','goalsFor','goalsAgainst','xGoalsFor','xGoalsAgainst','xShotsFor','xShotsAgainst'];
 const a={...latest,key:uid+'|'+token,season:token,selectedSeasons:years,firstSeason:rs[0].season,lastSeason:latest.season,seasons:rs.length,...Object.fromEntries(counts.map(k=>[k,0]))};
 let d=0,f=0;for(const r of rs){for(const k of counts)a[k]+=num(r[k]);if(r.position==='D')d+=r.minutes;else f+=r.minutes;}
 a.position=d>f?'D':'F';a.totalTOI=a.minutes;a.avgtoi=a.gp?a.minutes/a.gp:0;a.score=magpie(a);
 for(const k of ['individualGoals','assists','pim'])a[k]=rs.every(r=>Number.isFinite(r[k]))?rs.reduce((n,r)=>n+r[k],0):null;
 return a;});combinedSimilarityCache.set(token,profiles);return profiles;
}
