const {chromium}=require('playwright'),fs=require('fs');
(async()=>{
 const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8765/#graphs');
 await page.waitForFunction(()=>document.querySelectorAll('#graphSvg [data-graph-point]').length>10,{timeout:90000});
 const player=await page.locator('#graphPosition').count()>0;
 const initial=await page.locator('#graphSvg [data-graph-point]').count();
 if(!await page.locator('#graphsPanel').isVisible())throw Error('Graphs deep link not active');
 await page.selectOption('#graphX','hits');await page.selectOption('#graphY',player?'blocked':'pct');
 const check=await page.evaluate(()=>{const r=MagpieGraphs.sourceRows()[0];return {actual:MagpieGraphs.value(r,'hits'),expected:r.hits*60/r.minutes};});
 if(Math.abs(check.actual-check.expected)>1e-8)throw Error('Per60 calculation incorrect');
 await page.selectOption('#graphRate','total');
 if(!await page.evaluate(()=>{const r=MagpieGraphs.sourceRows()[0];return MagpieGraphs.value(r,'hits')===r.hits;}))throw Error('Totals incorrect');
 await page.click('#graphSwap');if(await page.inputValue('#graphY')!=='hits')throw Error('Axis swap failed');
 await page.selectOption('#graphHighlight',{index:1});if(!(await page.locator('#graphDetail').textContent()).includes('GP |'))throw Error('Highlight details missing');
 await page.fill('#graphGP','200');await page.waitForFunction(()=>document.querySelector('#graphSvg').textContent.includes('No data'));if(!await page.locator('#graphDownload').isDisabled())throw Error('Empty graph download enabled');
 await page.fill('#graphGP','1');
 if(player){await page.selectOption('#graphPosition','D');if(!await page.evaluate(()=>MagpieGraphs.sourceRows().every(r=>r.position==='D')))throw Error('Defence filter failed');await page.selectOption('#graphTeam',{index:1});if(await page.locator('#graphSvg [data-graph-point]').count()>=initial)throw Error('Team filter failed');await page.selectOption('#graphTeam','');await page.selectOption('#graphPosition','both');}
 else{await page.selectOption('#graphScope','playoffs');await page.selectOption('#graphSeason','2024');await page.waitForFunction(()=>document.querySelectorAll('#graphSvg [data-graph-point]').length>5);}
 // Simulate unavailable logos: export must still produce a real PNG with fallback points.
 await page.route('https://notmyneon.github.io/MagpiePlayer/assets/nhl/**',r=>r.abort());
 const download=page.waitForEvent('download',{timeout:30000});await page.click('#graphDownload');const dl=await download;await dl.saveAs('graphs-export.png');const png=fs.readFileSync('graphs-export.png');if(png.readUInt32BE(16)!==1800||png.length<15000)throw Error('Invalid graph PNG');
 await page.screenshot({path:'graphs-desktop.png',fullPage:true});
 await page.click(player?'[data-view="players"]':'[data-view="standings"]');if(await page.locator('#graphsPanel').isVisible())throw Error('Existing tab navigation failed');await page.click('[data-view="graphs"]');if(!await page.locator('#graphsPanel').isVisible())throw Error('Graph navigation failed');
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'graphs-mobile.png',fullPage:true});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2))throw Error('Mobile page overflow');
 if(errors.length)throw Error(errors.join('\n'));await browser.close();console.log('PASS: deep links, axes, per60/totals, filters, highlights, empty states, navigation, PNG and mobile.');
})().catch(e=>{console.error(e);process.exit(1)});
