/* Row 86, lot L5: /bug (alias /feedback) on the CLI, built on the same core the PC uses (src/report/segnalazione-comune.mjs). */
import assert from 'node:assert/strict';
import test from 'node:test';
import {hostname} from 'node:os';
import {anteprimaDaIndirizzo,indirizzoAmmesso} from '../../src/report/segnalazione-comune.mjs';
import {bugDiagnostics,prepareBugReport,blockedMessage,openBugReport,saveBugReport,headlessBugReport,BUG_COPY_LINK} from '../../src/report/bug-report.ts';
import {bugSheet,bugConfirmSheet,sheetStep,type SheetState} from '../../src/tui/panel/commands.ts';
import {panelKey} from '../../src/tui/panel/sheet.ts';
import {parseSlashCommand} from '../../src/tui/slash-commands.ts';

const SECRET='sk-proj-' + 'Q7wErTy8UiOp9AsDf0GhJkLz';
const diagnostics=bugDiagnostics({version:'0.7.3',platform:'win32',arch:'x64',release:'10.0.26200',provider:'openrouter',model:'openrouter:deepseek/deepseek-v4'});
const ready=()=>prepareBugReport({kind:'bug',title:'The diff pane froze',description:'After /compact the diff pane stopped updating.',diagnostics,secrets:[SECRET],now:new Date(2026,11,17,10,5)});
const press=(sheet:SheetState,name:string)=>sheetStep(sheet,panelKey(sheet.panel,{name}));

test('/bug and /feedback are the same command, and the words after it are the title', () => {
  const a=parseSlashCommand('/bug the diff pane froze');const b=parseSlashCommand('/feedback the diff pane froze');
  assert.equal(a.name,'bug');assert.equal(b.name,'bug');assert.deepEqual(b.args,['the','diff','pane','froze']);
  const sheet=bugSheet({title:a.args.join(' ')});const body=sheet.panel.tabs[0]!.body;
  assert.equal(body.kind,'form');if(body.kind!=='form')return;
  assert.deepEqual(body.fields[0]!.options,['Bug','Wrong answer','Idea']);
  assert.equal(body.fields[1]!.value,'the diff pane froze');
  const after=(body.after?.(120)??[]).map(row=>row.map(s=>s.text).join('')).join('\n');
  assert.match(after,/public/u);assert.match(after,/passwords, keys or personal data/u);
});

test('the sheet hands the kind, title and description to the preview step', () => {
  let sheet:SheetState=bugSheet({title:'froze'});
  sheet=press(sheet,'ArrowRight').sheet!;/* Bug → Wrong answer */
  sheet=press(sheet,'ArrowDown').sheet!;sheet=press(sheet,'ArrowDown').sheet!;
  for(const ch of 'it hung')sheet=press(sheet,ch).sheet!;
  const out=press(sheet,'Enter');
  assert.deepEqual(out.action,{kind:'bugPreview',report:'wrong_answer',title:'froze',description:'it hung'});
});

test('the diagnostics carry version, OS name and arch, provider and model, never the host name', () => {
  const result=ready();assert.equal(result.stato,'pronta');
  for(const line of ['Product: cli','Version: 0.7.3','OS name: Windows 11','Arch: x64','Provider: openrouter','Model family: deepseek'])assert.ok(result.anteprima!.includes(line),line);
  assert.ok(!result.anteprima!.toLowerCase().includes(hostname().toLowerCase()));
  assert.equal(bugDiagnostics({platform:'win32',release:'10.0.19045',arch:'x64'}).sistema.nome,'Windows 10');
});

test('the answer is No by default: repeated Enter never opens the report', () => {
  let sheet:SheetState|null=bugConfirmSheet(ready());const opened:string[]=[];
  const list=sheet.panel.tabs[0]!.body;assert.equal(list.kind,'list');if(list.kind==='list'){assert.equal(list.sel,0);assert.equal(list.items[0]!.label,'No');}
  for(let i=0;i<3&&sheet;i++){const out=press(sheet,'Enter');if(out.action?.kind==='bugOpen')opened.push('open');sheet=out.sheet;}
  assert.deepEqual(opened,[]);assert.equal(sheet,null);
  const yes=press(press(bugConfirmSheet(ready()),'ArrowDown').sheet!,'Enter');assert.equal(yes.action?.kind,'bugOpen');
  const save=press(press(press(bugConfirmSheet(ready()),'ArrowDown').sheet!,'ArrowDown').sheet!,'Enter');assert.equal(save.action?.kind,'bugSave');
});

test('the full preview in the sheet is the body the link carries, byte for byte', () => {
  const result=ready();assert.ok(result.url&&indirizzoAmmesso(result.url));
  assert.equal(result.anteprima,anteprimaDaIndirizzo(result.url));
  const sheet=bugConfirmSheet(result);assert.equal(sheet.context?.bugReport?.preview,anteprimaDaIndirizzo(result.url));
  const tab=sheet.panel.tabs[1]!.body;assert.equal(tab.kind,'info');
  if(tab.kind==='info')assert.equal(tab.lines(10000).map(row=>row.map(s=>s.text).join('')).join('\n'),anteprimaDaIndirizzo(result.url));
});

test('a known secret in the title or description blocks: the refusal names the field, never the secret', () => {
  const blocked=prepareBugReport({kind:'bug',title:'froze',description:`my key is ${SECRET} sorry`,diagnostics,secrets:[SECRET]});
  assert.equal(blocked.stato,'bloccata');assert.equal(blocked.url,null);
  const text=blockedMessage(blocked);assert.match(text,/description/u);assert.ok(!text.includes(SECRET)&&!text.includes(SECRET.slice(0,12)));
  const inTitle=prepareBugReport({kind:'idea',title:`use ${SECRET}`,description:'',diagnostics,secrets:[SECRET]});
  assert.match(blockedMessage(inTitle),/title/u);
});

test('on yes the browser opens the core link, and the copy line is ALWAYS printed with that same link', () => {
  const result=ready();
  for(const opens of [true,false]){
    const asked:string[]=[];const lines=openBugReport(result,{open:url=>{asked.push(url);return opens;}});
    assert.deepEqual(asked,[result.url]);assert.ok(lines.includes(`${BUG_COPY_LINK}${result.url}`),lines.join('\n'));
  }
  assert.equal(BUG_COPY_LINK,'If no browser opened, copy this link: ');
  const asked:string[]=[];const refused=openBugReport({...result,url:'https://github.com.evil.example/x'},{open:url=>{asked.push(url);return true;}});
  assert.deepEqual(asked,[]);assert.ok(!refused.join('\n').includes('evil'));
});

test('without a terminal nothing opens: only the markdown is printed', async () => {
  const out:string[]=[];const err:string[]=[];const asked:string[]=[];
  const code=await headlessBugReport({args:['the','diff','pane','froze'],diagnostics,env:{},savedSecrets:async()=>[SECRET],write:s=>out.push(s),writeErr:s=>err.push(s),open:url=>{asked.push(url);return true;}});
  assert.equal(code,0);assert.deepEqual(asked,[]);
  const expected=prepareBugReport({kind:'bug',title:'the diff pane froze',description:'',diagnostics,secrets:[SECRET]});
  assert.equal(out.join(''),`${expected.anteprima}\n`);assert.deepEqual(err,[]);
  const blockedOut:string[]=[];const blockedErr:string[]=[];
  const refused=await headlessBugReport({args:[SECRET],diagnostics,env:{},savedSecrets:async()=>[SECRET],write:s=>blockedOut.push(s),writeErr:s=>blockedErr.push(s),open:()=>true});
  assert.equal(refused,1);assert.deepEqual(blockedOut,[]);assert.ok(!blockedErr.join('').includes(SECRET));assert.match(blockedErr.join(''),/title/u);
});

test('save as file writes the same markdown to a local file and says where', async () => {
  const result=ready();const writes:Array<[string,string]>=[];
  const path=await saveBugReport(result,{dataRoot:'C:/T/finto',makeDir:async()=>{},write:async(p,text)=>{writes.push([p,text]);}});
  assert.equal(writes.length,1);assert.equal(writes[0]![1],result.file!.testo);assert.ok(path.endsWith(result.file!.nome));assert.equal(writes[0]![0],path);
});

test('talos -p "/bug ..." through main prints only the markdown and never builds a runtime nor opens anything', async () => {
  const {main}=await import('../../src/main.ts');const {hermetic}=await import('../provider/first-run-fixture.ts');
  await hermetic(async h=>{
    const out:string[]=[];const err:string[]=[];let runtimes=0;
    const io={writeOut:(s:string)=>{out.push(s);},writeErr:(s:string)=>{err.push(s);},stdinIsTTY:false,stdoutIsTTY:false,readStdin:async()=>''};
    const code=await main(['--project',h.project,'--model','openrouter:vendor/live-model-a','-p','/feedback The diff pane froze'],{io:io as any,createRuntime:(()=>{runtimes++;throw new Error('no runtime for /bug');}) as any,loadSavedSecrets:async()=>[SAVED]});
    assert.equal(code,0,err.join(''));assert.equal(runtimes,0);
    const text=out.join('');assert.match(text,/The diff pane froze/);assert.match(text,/Provider: openrouter/);assert.match(text,/Model family: /);
    assert.doesNotMatch(text,new RegExp(hostname().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i'));
    /* cure L5b: through main, a saved key in the title blocks, and a store that cannot be read blocks too */
    const err2:string[]=[];const out2:string[]=[];const io2={...io,writeOut:(s:string)=>{out2.push(s);},writeErr:(s:string)=>{err2.push(s);}};
    assert.equal(await main(['--project',h.project,'--model','openrouter:vendor/live-model-a','-p',`/bug froze ${SAVED}`],{io:io2 as any,createRuntime:(()=>{runtimes++;throw new Error('no runtime for /bug');}) as any,loadSavedSecrets:async()=>[SAVED]}),1);
    assert.deepEqual(out2,[]);assert.ok(!err2.join('').includes(SAVED));
    assert.equal(await main(['--project',h.project,'--model','openrouter:vendor/live-model-a','-p','/bug froze'],{io:io2 as any,createRuntime:(()=>{runtimes++;throw new Error('no runtime for /bug');}) as any,loadSavedSecrets:async()=>{throw new Error('locked');}}),1);
    assert.match(err2.join(''),/saved keys could not be read/u); assert.equal(runtimes,0);
  });
});

/* Review L5 finding 2 (cure L5b): a key saved in the CLI keyring with no recognisable prefix must block like the PC's keyring does. */
const SAVED='QwErTyUiOpAsDfGhJkLzXcVbNmQwErTy';// 32 letters, no vendor prefix: only the saved-key list can catch it
test('a saved key with no prefix blocks the report and the refusal names only the field', async () => {
  const {prepareCheckedBugReport}=await import('../../src/report/bug-report.ts');
  const checked=await prepareCheckedBugReport({kind:'bug',title:'The diff pane froze',description:`my key is ${SAVED} sorry`,diagnostics,env:{},savedSecrets:async()=>[SAVED]});
  assert.equal(checked.report,null);assert.ok(checked.refusal);assert.match(checked.refusal!,/description/u);assert.doesNotMatch(checked.refusal!,/title/u);assert.ok(!checked.refusal!.includes(SAVED));
  const clean=await prepareCheckedBugReport({kind:'bug',title:'The diff pane froze',description:'nothing secret',diagnostics,env:{},savedSecrets:async()=>[SAVED]});
  assert.equal(clean.refusal,null);assert.equal(clean.report?.stato,'pronta');
  const out:string[]=[];const err:string[]=[];
  const code=await headlessBugReport({args:['froze',SAVED],diagnostics,savedSecrets:async()=>[SAVED],write:s=>out.push(s),writeErr:s=>err.push(s)});
  assert.equal(code,1);assert.deepEqual(out,[]);assert.ok(!err.join('').includes(SAVED));assert.match(err.join(''),/title/u);
});

test('when the saved keys cannot be read the report is blocked, never prepared with a short list', async () => {
  const {prepareCheckedBugReport}=await import('../../src/report/bug-report.ts');
  const broken=async()=>{throw new Error('keychain read failed');};
  const checked=await prepareCheckedBugReport({kind:'bug',title:'The diff pane froze',description:'nothing secret',diagnostics,env:{},savedSecrets:broken});
  assert.equal(checked.report,null);assert.match(checked.refusal!,/saved keys could not be read/u);
  const missing=await prepareCheckedBugReport({kind:'bug',title:'The diff pane froze',description:'nothing secret',diagnostics,env:{}});
  assert.equal(missing.report,null);
  const err:string[]=[];const out:string[]=[];
  assert.equal(await headlessBugReport({args:['froze'],diagnostics,savedSecrets:broken,write:s=>out.push(s),writeErr:s=>err.push(s)}),1);
  assert.deepEqual(out,[]);assert.match(err.join(''),/saved keys could not be read/u);
});

test('the saved secrets are the provider store keys plus every saved search key; a failing read throws', async () => {
  const {savedSecrets}=await import('../../src/report/known-secrets.ts');
  const keyring={get:(service:string,account:string)=>service==='talos-harness-search'&&account==='brave'?'BSAbraveSavedKey0123456789':null};
  const rows=await savedSecrets({providerSecrets:()=>[SAVED,' '],keyring,searchService:'talos-harness-search',searchIds:['tavily','brave']});
  assert.deepEqual(rows.sort(),[SAVED,'BSAbraveSavedKey0123456789'].sort());
  await assert.rejects(savedSecrets({providerSecrets:()=>[SAVED],keyring:{get:()=>{throw new Error('locked');}},searchService:'s',searchIds:['brave']}),/BUG_SECRETS_UNAVAILABLE/u);
  await assert.rejects(savedSecrets({providerSecrets:undefined,keyring,searchService:'s',searchIds:[]}),/BUG_SECRETS_UNAVAILABLE/u);
  await assert.rejects(savedSecrets({providerSecrets:()=>[SAVED],keyring:null,searchService:'s',searchIds:[]}),/BUG_SECRETS_UNAVAILABLE/u);
});

/* Row 86 round 3 (judge 17/12): the list comes from what the keyring REALLY holds: the ChatGPT plan tokens, the remote pairing secrets,
   and every entry the CLI owns when its keyring can list (a key under a provider id no list knows). A failed list refuses. */
test('round 3: /bug -p checks the plan tokens, the remote identity and every listed keyring entry; a failed list refuses', async () => {
  const {loadSavedSecrets,savedSecrets}=await import('../../src/report/known-secrets.ts');
  const {createMemoryKeyring}=await import('../../src/provider/store.ts');const {scopeCliKeyring}=await import('../../src/runtime/talos-composition.ts');
  const {mkdtemp}=await import('node:fs/promises');const {join}=await import('node:path');const {tmpdir}=await import('node:os');const {fileURLToPath}=await import('node:url');
  const repoRoot=fileURLToPath(new URL('../../../',import.meta.url));const dataRoot=await mkdtemp(join(tmpdir(),'bug-g3-'));
  const PLAN='rt_plan-refresh-token-0123456789abcdef';const REMOTE='iroh-secret-of-this-cli-0123456789';const RESTORED='restored-key-unknown-provider-4242';
  const raw=createMemoryKeyring(dataRoot);
  raw.set('talos-cli-chatgpt','sessione:indice',JSON.stringify({g:'g1',n:1}));raw.set('talos-cli-chatgpt','sessione:g1:0',JSON.stringify({refreshToken:PLAN,email:'someone@example.com'}));
  raw.set('talos-cli-remote','endpoint',REMOTE);raw.set('talos-cli-provider-pool','unknown-provider:fp1',RESTORED);
  const found=await loadSavedSecrets({repoRoot,paths:{dataRoot} as any,env:{TALOS_CREDENTIAL_STORE:'memory',TALOS_TEST_PROFILE:'1'}});
  for(const value of [PLAN,REMOTE,RESTORED])assert.ok(found.includes(value),`missing ${value.slice(0,6)}…`);
  assert.ok(!found.includes('someone@example.com'));
  const scoped=scopeCliKeyring(raw as any)! as any;assert.deepEqual(await scoped.elenca('talos-harness-provider-pool'),['unknown-provider:fp1']);
  const {segretiDelPortachiavi}=await import(new URL('../../../harness-ui/src/segnalazione-segreti-portachiavi.mjs',import.meta.url).href);
  const locked={get:()=>null,elenca:()=>{throw new Error(`locked ${RESTORED}`);}};
  await assert.rejects(savedSecrets({providerSecrets:()=>[],keyring:locked,searchService:'s',searchIds:[],keyringSecrets:segretiDelPortachiavi}),(e:any)=>e.message==='BUG_SECRETS_UNAVAILABLE');
});

/* Row 86 round 4 (F2): the CLI's system keyring cannot list and its get swallows errors; the report reader uses a strict get. */
test('round 4: the system keyring reads every account the code writes, and a read failure other than not-found refuses', async () => {
  const {savedSecrets}=await import('../../src/report/known-secrets.ts');
  const {systemKeyringAdapter}=await import('../../src/provider/system-keyring.ts');const {scopeCliKeyring,keyringRigoroso}=await import('../../src/runtime/talos-composition.ts');
  const {segretiDelPortachiavi}=await import(new URL('../../../harness-ui/src/segnalazione-segreti-portachiavi.mjs',import.meta.url).href);
  const POOL='sk-or-v1-pool-key-of-the-cli-123456';const SEARCH='ab12';const BROKEN=new Set<string>();const store=new Map<string,string>();
  class FakeEntry{s:string;a:string;constructor(s:string,a:string){this.s=s;this.a=a;}
    getPassword(){if(BROKEN.has(this.s))throw new Error(`locked ${POOL}`);return store.get(`${this.s}|${this.a}`)??null;}
    setPassword(v:string){store.set(`${this.s}|${this.a}`,v);} deletePassword(){store.delete(`${this.s}|${this.a}`);}}
  const adapter=systemKeyringAdapter(FakeEntry as any);
  assert.equal(typeof (adapter as any).elenca,'undefined');
  store.set('talos-cli-provider-pool-index|openrouter:indice',JSON.stringify({version:1,chiavi:[['fp7',0,null,null]]}));
  store.set('talos-cli-provider-pool|openrouter:fp7',POOL);store.set('talos-cli-search|brave',SEARCH);
  const read=(keyring:any)=>savedSecrets({providerSecrets:()=>[],keyring,searchService:'talos-harness-search',searchIds:['brave'],
    keyringSecrets:(o:any)=>segretiDelPortachiavi({...o,idsFornitori:['openrouter']})});
  const strict=scopeCliKeyring(keyringRigoroso(adapter as any));
  const found=await read(strict);for(const v of [POOL,SEARCH])assert.ok(found.includes(v),`missing ${v.slice(0,4)}…`);
  BROKEN.add('talos-cli-remote');
  await assert.rejects(read(strict),(e:any)=>e.message==='BUG_SECRETS_UNAVAILABLE'&&!e.message.includes(POOL));
  /* the plain get still swallows (the app's own reads stay as they were): only the report reader is strict */
  assert.ok((await read(scopeCliKeyring(adapter as any))).includes(POOL));
});

/* Review L5 finding 5 (cure L5b): the file goes to the CLI's data folder, never the project; a second save in the same minute gets a suffix. */
test('save as file goes to the CLI data folder and a name clash gets a numeric suffix', async () => {
  const {mkdtemp,readFile}=await import('node:fs/promises');const {join,isAbsolute,dirname}=await import('node:path');const {tmpdir}=await import('node:os');
  const dataRoot=await mkdtemp(join(tmpdir(),'bug-save-'));const result=ready();
  const first=await saveBugReport(result,{dataRoot});const second=await saveBugReport(result,{dataRoot});
  assert.ok(isAbsolute(first));assert.equal(dirname(first),join(dataRoot,'reports'));assert.notEqual(first,second);
  assert.equal(second,join(dataRoot,'reports',result.file!.nome.replace(/\.md$/u,'-2.md')));
  assert.equal(await readFile(first,'utf8'),result.file!.testo);assert.equal(await readFile(second,'utf8'),result.file!.testo);
});
