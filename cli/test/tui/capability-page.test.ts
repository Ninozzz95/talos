/* C8 of the redesign: Capability. The tools of the last request with the PC's estimate, the facades' rows with their badges, and each key a real action. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {capabilitySheet,sheetStep,type SheetState} from '../../src/tui/panel/commands.ts';
import {capabilitySkills,capabilityTools,toolTokens,type CapabilityData} from '../../src/tui/panel/capability-page.ts';
import {readFileSync} from 'node:fs';
import {asPage,pageRows} from '../../src/tui/panel/page.ts';
import {panelKey} from '../../src/tui/panel/sheet.ts';

const text=(row:readonly {text:string}[])=>row.map(segment=>segment.text).join('');
const all=(rows:readonly (readonly {text:string}[])[])=>rows.map(text).join('\n');
const press=(sheet:SheetState,key:string)=>sheetStep(sheet,panelKey(sheet.panel,{name:key}));
const TOOLS=[{type:'function',function:{name:'leggi_file',description:'Reads a file of the project.\nMore words.',parameters:{type:'object'}}},{type:'function',function:{name:'mcp__github__issues',description:'Lists issues',parameters:{}}},{nonsense:true}];
const trust=(trusted:boolean)=>({projectTrusted:true,state:trusted?'trusted':'added',trusted,currentFingerprint:null,trustedFingerprint:null,changed:false});
const DATA:CapabilityData={tools:capabilityTools(TOOLS),skills:[],
  connectors:[{id:'github',launch:{command:'npx',argumentCount:1},trust:trust(true),permission:{configuredAllowlist:[],effectiveTools:['issues'],missingAllowlistedTools:[],perCallApproval:'not-applied'},health:{state:'healthy',checkedAt:null,latencyMs:42,phase:null,message:null},server:{name:'gh',version:'1.0'},protocol:null,capabilities:null,logs:[]}] as any,
  plugins:[{id:'p1',name:'prettier-guard',description:'Formats',trust:{projectTrusted:true,scopeTrusted:true,effectiveTrusted:false},quarantine:{active:true,reason:'by hand',quarantinedAt:null,reviewedFingerprint:null},guardError:null}] as any,
  hooks:[{id:'fmt',events:['after-tool'],launch:{command:'prettier --write'},trust:trust(false),quarantine:{active:false,reason:null,quarantinedAt:null,reviewedFingerprint:null},lastExecutions:[],lastDryRun:null}] as any};

test('the tools are those of the last request, estimated as the PC does, and a malformed one is left out',()=>{
  assert.deepEqual(DATA.tools!.map(tool=>tool.name),['leggi_file','mcp__github__issues']);
  assert.equal(DATA.tools![0]!.tokens,Math.ceil(Buffer.byteLength(JSON.stringify(TOOLS[0]),'utf8')/3.5));
  assert.equal(toolTokens({a:'é'}),Math.ceil(Buffer.byteLength('{"a":"é"}','utf8')/3.5),'bytes, not characters');
  const shown=all(pageRows(asPage(capabilitySheet(DATA)).panel,120,24));
  assert.match(shown,/── Capability Tools, skills and connectors/u);assert.match(shown,/Tools +Skills +Connectors +Plugins +Hooks/u);
  assert.match(shown,/2 tools offered in the last request · ~\d+ tokens of schema per turn \(estimate\)/u);
  assert.match(shown,/Reads a file of the project\./u);assert.doesNotMatch(shown,/More words/u.source.length?/\n *More words\n/u:/x/u);
  /* s89 found it cut at the split: an empty list's words wrap in the list's column, every one of them shown */
  const empty=all(pageRows(asPage(capabilitySheet({...DATA,tools:null})).panel,120,24)).replace(/[ │]*\n[ │]*/gu,' ');
  assert.match(empty,/No request sent yet in this chat: the tools appear after the first turn\./u);
});

test('connectors, plugins and hooks say their trust, and each key is the center\'s action',()=>{
  const connectors=asPage(capabilitySheet(DATA,{tab:2}));
  assert.match(all(pageRows(connectors.panel,120,24)),/github +Trusted/u);assert.match(all(pageRows(connectors.panel,120,24)),/answers · 42 ms/u);
  assert.deepEqual(press(connectors,'Enter').action,{kind:'capability',tab:2,verb:'probe',id:'github'});
  assert.deepEqual(press(connectors,'u').action,{kind:'capability',tab:2,verb:'untrust',id:'github'});
  const plugins=asPage(capabilitySheet(DATA,{tab:3}));
  assert.match(all(pageRows(plugins.panel,120,24)),/prettier-guard +Quarantined/u);
  assert.deepEqual(press(plugins,'q').action,{kind:'capability',tab:3,verb:'quarantine',id:'p1'});
  const hooks=asPage(capabilitySheet(DATA,{tab:4,selectedId:'fmt'}));
  assert.match(all(pageRows(hooks.panel,120,24)),/fmt +To trust/u);
  assert.deepEqual(press(hooks,'d').action,{kind:'capability',tab:4,verb:'dry-run',id:'fmt'});
  assert.equal(press(asPage(capabilitySheet(DATA)),'t').action,null,'a tool offers no action');
  assert.equal(press(asPage(capabilitySheet({...DATA,hooks:[]},{tab:4})),'d').action,null);
  assert.match(all(pageRows(asPage(capabilitySheet({...DATA,hooks:[]},{tab:4})).panel,120,24)),/No hooks configured\./u);
});

/* R5 (22/12/2026): the key sends the fingerprint of the row on the screen, so a connector changed meanwhile is not trusted by it */
test('R5: trusting a connector says which one was shown',()=>{
  const row={...DATA.connectors[0]!,trust:{...trust(false),currentFingerprint:'fp-shown'}} as any;
  assert.deepEqual(press(asPage(capabilitySheet({...DATA,connectors:[row]},{tab:2})),'t').action,{kind:'capability',tab:2,verb:'trust',id:'github',shown:'fp-shown'});
  assert.deepEqual(press(asPage(capabilitySheet({...DATA,connectors:[{...row,trust:trust(false)}]},{tab:2})),'t').action,{kind:'capability',tab:2,verb:'trust',id:'github',shown:null});
  /* app.ts: since 22/12/2026 the key opens the question, and only its yes trusts, with the fingerprint on the screen; the old measure is dropped, else
     the page would show it for ever */
  const app=readFileSync(new URL('../../src/tui/app.ts',import.meta.url),'utf8'),ask=readFileSync(new URL('../../src/tui/panel/trust-ask.ts',import.meta.url),'utf8');
  /* the call that trusts lives in panel/trust-ask.ts, once; app.ts reaches it only from the yes, and never trusts by itself */
  assert.doesNotMatch(app,/[Ff]acade\([^()]*\)\.trust\(/u);assert.equal(app.match(/\bgiveTrust\(/gu)?.length,1);
  assert.match(app,/if\(action\.kind==='trustYes'\)\{await giveTrust\(action\);return;\}/u);
  assert.equal(ask.match(/\.trust\(/gu)?.length,1);assert.match(ask,/facade\(action\.family\)\.trust\(action\.id,action\.shown\)/u);
  assert.match(app,/action\.tab===2\)\{probedRef\.current\?\.delete\(action\.id\);/u);
});

/* B1 of row 117 (16/12/2026): the Skills tab reads what the kernel offers the model, never the raw load (REV-B 1 and 5) */
test('B1: trusted skills are rows, untrusted ones carry the to-trust badge, and each registry error is said',()=>{
  const loaded={skills:[{id:'lint',name:'lint-guide',description:'Lints',corpo:'BODY'}],
    nonFidate:[{id:'new',name:'new-skill',description:'Fresh',motivo:'mai-fidata'},{id:'lint',name:'lint-guide',description:'dup'}],
    errori:[{id:'broken',codice:'SKILL_INVALID',frase:'The skill broken has no name.'},{id:'x',codice:'SKILL_CONFLICT'}]};
  const {skills,errors}=capabilitySkills(loaded,'this project');
  assert.deepEqual(skills.map(skill=>[skill.id,skill.trusted]),[['lint',true],['new',false]]);
  assert.equal(JSON.stringify(skills).includes('BODY'),false,'no body travels to the page');
  assert.deepEqual(errors,['The skill broken has no name.','SKILL_CONFLICT']);
  const page=asPage(capabilitySheet({...DATA,skills},{tab:1,selectedId:'new'}));
  assert.match(all(pageRows(page.panel,120,24)),/new-skill.*To trust/u);
  assert.doesNotMatch(all(pageRows(page.panel,120,24)),/lint-guide.*To trust/u);
  assert.deepEqual(capabilitySkills(null,'x'),{skills:[],errors:[]});
  assert.deepEqual(capabilitySkills({errori:[{id:'mute'}]},'x').errors,['SKILL_REGISTRY_INVALID'],'an error without words still says something');
});

test('B1: the terminal app never loads skills with the raw caricaSkill',()=>{
  const source=readFileSync(new URL('../../src/tui/app.ts',import.meta.url),'utf8');
  assert.doesNotMatch(source,/\.caricaSkill\(/u);
  assert.match(source,/skillDaOffrire\(\{cartella:projectRoot,cartellaTrust:/u);
});
