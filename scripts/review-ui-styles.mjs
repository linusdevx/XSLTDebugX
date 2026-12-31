// Capture before a UI edit, then compare afterward. Reports stay in .test-cache/.
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const stage = process.argv[2];
if (!['baseline', 'compare'].includes(stage)) {
  console.error('Usage: node scripts/review-ui-styles.mjs baseline|compare');
  process.exit(2);
}
const outputDir = '.test-cache/ui-review';
await mkdir(outputDir, { recursive: true });
const baselinePath = outputDir + '/baseline.json';
const baseline = stage === 'compare' ? JSON.parse(await readFile(baselinePath, 'utf8')) : null;
const selectors = ['body','.header','.header .logo','.header-session-controls','#explorerToggle','.header .current-item','#sessionMenuTrigger','#saveNamedSessionBtn','.header nav','#workspaceViewSwitcher','#workspaceViewSwitcher button','.header-document-actions','#shareBtn','#exBtn','.header-execution-context','#modeSwitcher','#modeSwitcher button','#runtimeProfileSwitcher','#runtimeProfileSwitcher button','.header-utilities','#themeToggle','#runBtn','.workspace','#workspaceExplorer','.explorer-header','.explorer-heading','.explorer-header-actions','.explorer-new-btn','.explorer-search','.explorer-filters','.explorer-filter','.explorer-list','.explorer-empty','#colLeft','#colCenter','#colRight','#xmlPaneBar','#xmlPaneBar .pane-actions','#xmlPaneBar .pane-icon-btn','#colCenter > .pane-bar','#colCenter > .pane-bar .pane-actions','#outputSection > .pane-bar','#outputSection > .pane-bar .pane-actions','.pane-splitter','#hdrPanel .kv-header','.kv-row input','.console-bar','.console-body','.console-filter-btn','.panel-search-toggle','.status-bar','#savedIndicator','.stat-build-btn','#mobilePaneNav','#mobilePaneNav button','#xpathBar','.xpath-input','.xpath-namespaces','.xpath-share-note','#xpathResultsPanel','.empty-output-hint','.empty-output-caption'];
const dialogSelectors = ['.share-modal','.help-modal','.ex-modal','.settings-modal','.settings-row','.settings-action','.settings-row select','.share-modal-header','.help-modal-header','.ex-modal-header','.share-modal-body','.help-modal-body','.ex-modal-body','.ex-card','.ex-card-desc','.ex-card-detail','.ex-card-load','.share-hint','.help-guide-link','.about-body'];
const properties = ['display','position','flex','flexDirection','flexWrap','alignItems','justifyContent','gap','width','height','minWidth','maxWidth','minHeight','maxHeight','padding','margin','borderWidth','borderStyle','borderColor','borderRadius','backgroundColor','backgroundImage','color','fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','textTransform','boxShadow','opacity','overflowX','overflowY','top','right','bottom','left','zIndex','visibility','transform','backdropFilter'];
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, reducedMotion: 'reduce' });
  await page.goto(process.env.BASE_URL || 'http://localhost:8000/', { waitUntil: 'domcontentloaded' });
  await page.locator('#loadingOverlay').waitFor({ state: 'hidden' });
  await page.evaluate(async () => { await window.initialSessionRestore; await document.fonts.ready; });
  const snapshots = {};
  async function capture(key, targets) {
    await page.waitForTimeout(250);
    snapshots[key] = await page.evaluate(({ targets, properties }) => Object.fromEntries(targets.map(selector => [selector,[...document.querySelectorAll(selector)].map(el => {
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      if (!el.getClientRects().length || !r.width || !r.height) return { visible: false };
      return { visible: true, ...Object.fromEntries(properties.map(p => [p,s[p]])), rect: { x:r.x, y:r.y, width:r.width, height:r.height } };
    })])), { targets, properties });
  }
  for (const width of [1600,1440,1280,1024,828,390,320]) {
    await page.setViewportSize({ width, height:900 });
    for (const mode of ['XSLT','XPATH']) for (const light of [true,false]) for (const explorerOpen of [false,true]) {
      await page.evaluate(async ({ mode, light, explorerOpen }) => {
        modeManager.setMode(mode);
        if (document.body.classList.contains('light') !== light) toggleTheme();
        setWorkspaceView('all');
        await resetPaneLayout();
        toggleExplorer(explorerOpen);
        await restorePaneLayout();
      }, { mode, light, explorerOpen });
      await capture(['editor',width,mode,light?'light':'dark',explorerOpen?'explorer':'closed'].join('/'),selectors);
    }
  }
  for (const width of [1600,390]) for (const light of [true,false]) {
    await page.setViewportSize({ width, height:900 });
    await page.evaluate(({ light }) => {
      modeManager.setMode('XSLT'); setWorkspaceView('all'); toggleExplorer(false);
      if (document.body.classList.contains('light') !== light) toggleTheme();
    }, { light });
    for (const name of ['Settings','Help','About','Examples','Share']) {
      await page.evaluate(async name => {
        if (name==='Settings') await openWorkspaceSettings();
        else if (name==='Help') openHelpModal();
        else if (name==='About') openAboutDialog();
        else if (name==='Examples') openExModal();
        else openShareModal();
      },name);
      await capture(['dialog',width,light?'light':'dark',name].join('/'),dialogSelectors);
      await page.evaluate(name => {
        if (name==='Settings') closeWorkspaceSettings();
        else if (name==='Help') closeHelpModal();
        else if (name==='About') closeAboutDialog();
        else if (name==='Examples') closeExModal();
        else closeShareModal();
      },name);
    }
  }
  await writeFile(outputDir + '/' + (stage==='baseline'?'baseline':'current') + '.json',JSON.stringify(snapshots,null,2));
  if (baseline) {
    const differences = [];
    for (const [scenario, entries] of Object.entries(snapshots)) for (const [selector, items] of Object.entries(entries)) {
      const previous=baseline[scenario]?.[selector];
      if (!previous || previous.length!==items.length) { differences.push({scenario,selector,property:'count'}); continue; }
      items.forEach((item,index) => Object.entries(item).forEach(([property,value]) => {
        const old=previous[index][property];
        const changed=property==='rect' ? Object.keys(value).some(p=>Math.abs(value[p]-old?.[p])>.6) : value!==old;
        if (changed) differences.push({scenario,selector,index,property,old,value});
      }));
    }
    await writeFile(outputDir+'/differences.json',JSON.stringify(differences,null,2));
    console.log('Compared '+Object.keys(snapshots).length+' scenarios; differences: '+differences.length);
    if (differences.length) { console.log(JSON.stringify(differences.slice(0,20),null,2)); process.exitCode=1; }
  } else console.log('Captured '+Object.keys(snapshots).length+' UI baseline scenarios in '+baselinePath);
} finally {
  await browser.close();
}
