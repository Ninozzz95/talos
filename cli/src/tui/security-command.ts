/*
 * TALOS Cyber A2 (16/12/2026): `/security`, next to `/diff`. Like Claude Code's prompt-based `/security-review`
 * (claude-code CHANGELOG.md:2849), it sends a turn to the session's model; the request is the kernel's
 * (`harness-ui/src/kernel/revisione-sicurezza.mjs`, `preparaRevisione`): the same fixed rules as the review at commit,
 * the diff as fenced DATA the code under review cannot close, and only the files inside the open project folder.
 * An empty diff sends nothing.
 */
export type LocalFinding={file:string|null;riga:number|null;cwe:string;gravita:string;regola:string;dove?:string};
export type SecurityKernel={preparaRevisione:(input:{diff:string;formato:'json'|'testo'})=>{prompt:string;vuoto:boolean;fuoriDalProgetto:string[];locali?:LocalFinding[]}};
export type SecurityPlan={kind:'empty'}|{kind:'send';prompt:string;outside:string[];locals:LocalFinding[]};

/** What `/security` does with a diff: nothing to review, or one turn with the kernel's request. */
export function securityReviewPlan(diff:string,kernel:SecurityKernel):SecurityPlan{
  const ready=kernel.preparaRevisione({diff:String(diff??''),formato:'testo'});
  if(ready.vuoto)return {kind:'empty'};
  return {kind:'send',prompt:ready.prompt,outside:Array.isArray(ready.fuoriDalProgetto)?ready.fuoriDalProgetto:[],locals:Array.isArray(ready.locali)?ready.locali:[]};
}

/*
 * TALOS Cyber A2 round 2 (16/12/2026): the kernel's local checks (secrets, text that tries to instruct the reviewer) are shown
 * before the model answers, and no model answer can take them back: the count always, each finding, and «suspicious» on injection.
 */
export function securityLocalLines(locals:readonly LocalFinding[]):{key:string;params?:Record<string,string|number>}[]{
  const lines:{key:string;params?:Record<string,string|number>}[]=[{key:'panel.security.localChecks',params:{n:locals.length}}];
  for(const l of locals)lines.push({key:'panel.security.localFinding',params:{where:l.file===null?(l.dove??'-'):`${l.file}:${l.riga??'-'}`,cwe:l.cwe,severity:l.gravita}});
  if(locals.some((l)=>l.regola==='iniezione'))lines.push({key:'panel.security.suspicious'});
  return lines;
}

/** The staged diff first (what the next commit takes); with nothing staged, everything changed since HEAD. */
export async function securityReviewDiff(git:(args:string[])=>Promise<string>):Promise<string>{
  const flags=['--no-color','--no-ext-diff','--no-textconv','--unified=3'];
  let staged='';try{staged=await git(['diff','--cached',...flags]);}catch{/* no index readable */}
  if(staged.trim())return staged;
  try{return await git(['diff','HEAD',...flags]);}catch{return '';}
}

/*
 * TALOS Cyber A3 (16/12/2026): `/security deep` — the deep scan with a jury of three independent verifiers, from the kernel
 * (`harness-ui/src/kernel/scansione-profonda.mjs`). `/security deep [model…] [budget=N]` shows the estimate and the jury and calls
 * nobody; `/security deep go [model…] [budget=N]` runs it, capped at the budget (the shown estimate when none is given). Models are
 * `source:id` (local ones too); with fewer than three the session's model takes the first seat, as the owner decided on 15/12.
 */
export type DeepArgs={run:boolean;models:string[];budget:number|null;invalid:boolean};

/** The words after `/security deep`. */
export function deepScanArgs(args:readonly string[]):DeepArgs{
  const rest=args[0]==='deep'?args.slice(1):[...args];
  let run=false,budget:number|null=null,invalid=false;const models:string[]=[];
  for(const word of rest){
    if(word==='go'){run=true;continue;}
    const cap=/^budget=(\d{1,9})$/u.exec(word);
    if(cap){budget=Number(cap[1]);if(budget<=0)invalid=true;continue;}
    if(/^[a-z][a-z0-9_-]*:\S{1,200}$/u.test(word)&&models.length<3){models.push(word);continue;}
    invalid=true;
  }
  return {run,models:models.length<3?['',...models]:models,budget,invalid};
}

export type DeepLine={key:string;params?:Record<string,string|number>};

/** What the screen says before the scan: the jury, the warnings, the estimate and how to start it. */
export function deepEstimateLines(stima:any,giuria:any):DeepLine[]{
  const lines:DeepLine[]=[{key:'panel.security.deep.jury',params:{models:giuria.modelli.map((m:string|null)=>m??'?').join(', ')}}];
  if(giuria.avvisi.some((a:any)=>a.codice==='giuria-non-indipendente'))lines.push({key:'panel.security.deep.notIndependent',params:{n:giuria.diversi}});
  lines.push({key:'panel.security.deep.estimate',params:{tokens:stima.token,calls:stima.chiamate,times:stima.moltiplicatore,findings:stima.ipotesi.scoperte}});
  lines.push({key:'panel.security.deep.howToRun',params:{budget:stima.token}});
  return lines;
}

/** What the screen says after the scan: the outcome, each defect, the hints (closed by default: only their count), the stop. */
export function deepResultLines(esito:any):DeepLine[]{
  const lines:DeepLine[]=[{key:`panel.security.deep.state.${esito.stato}`,params:{defects:esito.difetti.length,hints:esito.indizi.length,unverified:esito.nonVerificate.length}}];
  for(const d of esito.difetti){
    if(d.verdetto==='regola-locale'){lines.push({key:'panel.security.deep.localDefect',params:{where:d.file===null?(d.dove??'-'):`${d.file}:${d.riga??'-'}`,cwe:d.cwe,severity:d.gravita}});continue;}
    lines.push({key:'panel.security.deep.defect',params:{where:`${d.file}:${d.riga}`,cwe:d.cwe,severity:d.gravita,votes:d.voti.filter((v:any)=>v.voto==='confermo').length}});
  }
  if((esito.avvisi??[]).some((a:any)=>a.codice==='revisione-sospetta'))lines.push({key:'panel.security.suspicious'});
  if(esito.fermata?.motivo==='tetto')lines.push({key:'panel.security.deep.capReached',params:{used:esito.token.usati,cap:esito.token.tetto}});
  else lines.push({key:'panel.security.deep.tokens',params:{used:esito.token.usati,cap:esito.token.tetto}});
  return lines;
}
