import {rm} from 'node:fs/promises';
import {join} from 'node:path';
import type {CliPaths} from '../paths.ts';
import {createRedactor,redactObject,secretValuesFromEnvironment} from '../diagnostics/redact.ts';
import {findTalosRepoRoot,importTalosModule} from '../runtime/repo.ts';
import {fingerprintExecutableResourceContent} from '../security/project-trust.ts';
import {projectConfigFileFor} from '../security/project-config-positions.ts';
import {mcpRowSettings,mcpSemanticContent,shownMcpAddress} from '../security/project-resource-inventory.ts';
import {createTrustAuthority,type TrustAuthority,type TrustAuthoritySnapshot} from '../security/trust-authority.ts';

/** 'discarded': the row is wrong, so the kernel leaves it out and `health.message` says why; it is never started nor trusted. */
export type McpHealthState='not-probed'|'healthy'|'degraded'|'failed'|'discarded';
export type McpLogSource='protocol'|'stderr'|'probe';
export type McpLogEntry={source:McpLogSource;level:string|null;text:string};
export type McpCapabilities={
  tools:boolean;
  resources:boolean;
  prompts:boolean;
  logging:boolean;
  completions:boolean;
  tasks:boolean;
  experimental:string[];
};
export type McpRemoteTransport='http'|'sse'|'auto';
export type McpServerView={
  id:string;
  /** A connector that starts a program has a `command`; one with an address has `address` (the names of its parameters, never their
      values) and `transport` instead: 'auto' tries Streamable HTTP, then SSE. */
  launch:{command:string|null;argumentCount:number;address?:string;transport?:McpRemoteTransport};
  trust:{
    projectTrusted:boolean;
    state:'trusted'|'changed'|'added'|'removed';
    trusted:boolean;
    currentFingerprint:string|null;
    trustedFingerprint:string|null;
    changed:boolean;
  };
  permission:{
    configuredAllowlist:string[];
    effectiveTools:string[];
    missingAllowlistedTools:string[];
    perCallApproval:'not-applied';
  };
  health:{state:McpHealthState;checkedAt:string|null;latencyMs:number|null;phase:string|null;message:string|null};
  server:{name:string;version:string|null}|null;
  protocol:{version:string|null;era:string|null}|null;
  capabilities:McpCapabilities|null;
  logs:McpLogEntry[];
};

type McpConfiguredServer={
  id:string;
  allowlist:readonly string[];
  hash?:string;
  nome?:string;
  versione?:string;
}&({comando:string;argomenti?:readonly string[]}|{url:string;trasporto?:'http'|'sse'});
type McpDiscardedRow={id:string;address:string;discarded:string};
type RawLog={source:McpLogSource;level?:string|null;text:string};
type ProbeRaw={
  latencyMs?:number;
  serverInfo?:{name?:unknown;version?:unknown}|null;
  protocolVersion?:unknown;
  protocolEra?:unknown;
  capabilities?:unknown;
  tools?:Array<{name?:unknown}>;
  logs?:RawLog[];
};
export type McpFacadeDependencies={
  authority?:TrustAuthority;
  /** `scartate`: the rows the kernel left out (mcp-registry.mjs `caricaServerMcp`), each with its reason */
  loadServers?:()=>Promise<{server:McpConfiguredServer[];scartate?:ReadonlyArray<{id:string;url?:unknown;errore:string}>}>;
  probeServer?:(server:McpConfiguredServer)=>Promise<ProbeRaw>;
  trustCompatibility?:(server:McpConfiguredServer)=>Promise<void>;
  untrustCompatibility?:(id:string)=>Promise<void>;
  fingerprintServer?:(server:McpConfiguredServer,snapshot:TrustAuthoritySnapshot)=>Promise<string|null>;
  secretValues?:readonly string[];
};
export type McpFacadeInput={
  projectRoot:string;
  repoRoot?:string;
  paths:CliPaths;
  env?:Record<string,string|undefined>;
  clock?:()=>string;
  now?:()=>number;
};

const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,120}$/u;
const MAX_LOGS=100;
const MAX_LOG_TEXT=4096;
const UNSAFE=/[\\\x00-\x1f\x7f-\x9f\u2028\u2029\p{Bidi_Control}\p{Default_Ignorable_Code_Point}]/gu;
const BACKSLASH=String.fromCharCode(92);

function fail(code:string,message=code):never{throw Object.assign(new Error(message),{code});}
function serverId(value:string){if(!ID.test(value)||value.includes('..'))fail('MCP_SERVER_ID_INVALID');return value;}
function objectValue(value:unknown):Record<string,unknown>|null{return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;}
function textValue(value:unknown):string|null{return typeof value==='string'&&value.length>0?value:null;}
function inert(value:string){
  return String(value).replace(UNSAFE,character=>{
    if(character===BACKSLASH)return BACKSLASH+BACKSLASH;
    const code=character.codePointAt(0)!;
    return code>0xffff?BACKSLASH+'u{'+code.toString(16)+'}':BACKSLASH+'u'+code.toString(16).padStart(4,'0');
  });
}
function safeText(value:unknown,redact:(value:string)=>string){return inert(redact(String(value??''))).slice(0,MAX_LOG_TEXT);}
/* `shown` comes from the kernel's rule, which already hides every value after the path: the redactor looks only at the path. */
function safeAddress(shown:string,redact:(value:string)=>string){const at=(shown+'?').search(/[?#]/u);return inert(redact(shown.slice(0,at))+shown.slice(at)).slice(0,MAX_LOG_TEXT);}
function normalizeCapabilities(value:unknown,redact:(value:string)=>string):McpCapabilities|null{
  const row=objectValue(value);if(!row)return null;
  const experimental=objectValue(row.experimental);
  return{
    tools:Boolean(row.tools),
    resources:Boolean(row.resources),
    prompts:Boolean(row.prompts),
    logging:Boolean(row.logging),
    completions:Boolean(row.completions),
    tasks:Boolean(row.tasks),
    experimental:experimental?Object.keys(experimental).map(value=>safeText(value,redact)).sort():[]
  };
}
function boundedLogs(rows:readonly RawLog[],redact:(value:string)=>string):McpLogEntry[]{
  return rows.slice(-MAX_LOGS).map(row=>({
    source:row.source,
    level:row.level?safeText(row.level,redact):null,
    text:safeText(row.text,redact)
  }));
}
/* the row's settings are read by the same rule as the project inventory (mcpRowSettings), a remote row included */
async function configuredServer(value:any):Promise<McpConfiguredServer|{discarded:string}>{
  const settings=await mcpRowSettings(value);if('discarded'in settings)return settings;
  return{
    id:value.id,...settings,
    ...(typeof value.hash==='string'?{hash:value.hash}:{}),
    ...(typeof value.nome==='string'?{nome:value.nome}:{}),
    ...(typeof value.versione==='string'?{versione:value.versione}:{})
  };
}
/* The name on the screen of a row that is left out: its own id when the terminal can use it, else the same text made inert. The latter
   never reads as a usable id, so it cannot be taken for the row of another connector. */
function leftOutName(id:string,redact:(value:string)=>string){
  if(ID.test(id)&&!id.includes('..'))return id;
  const name=safeText(id,redact);return ID.test(name)?`[${name}]`:name;
}
/* The rows that can start and the ones left out, each with its reason: a bad row never takes the others down. The first row keeps a
   repeated id, even when it is the bad one. A row without a free name is called by its place, `server[2]`, which no usable id reads like. */
async function readRows(loaded:{server:readonly any[];scartate?:readonly any[]},redact:(value:string)=>string){
  const rows:McpConfiguredServer[]=[];const discarded:McpDiscardedRow[]=[];const taken=new Set<string>();
  const leaveOut=async(value:any,index:number,reason:string)=>{
    const place=`server[${index}]`;let id=typeof value?.id==='string'&&value.id?leftOutName(value.id,redact):place;
    if(taken.has(id))id=place;
    for(let turn=2;taken.has(id);turn+=1)id=`${place} (${turn})`;
    taken.add(id);discarded.push({id,address:await shownMcpAddress(value?.url),discarded:reason});
  };
  const read=await Promise.all(loaded.server.map(configuredServer));
  for(const [index,row] of read.entries()){
    if('discarded'in row)await leaveOut(loaded.server[index],index,row.discarded);
    else if(taken.has(row.id))await leaveOut(loaded.server[index],index,`repeats the id ${JSON.stringify(row.id)} of an earlier row`);
    else{taken.add(row.id);rows.push(row);}
  }
  for(const [index,row] of (loaded.scartate??[]).entries())await leaveOut(row,index,String(row.errore));
  return{rows,discarded};
}

/* a malformed file keeps the reason it was refused for: it names the row */
function malformed(error:unknown):never{const message=(error as any)?.message;return fail('MCP_CONFIG_MALFORMED',typeof message==='string'&&message&&message!=='RESOURCE_CONFIG_MALFORMED'?message:undefined);}

type TextRedactor={text(value:string):string};
/* R5: `shown` is the fingerprint the person was looking at; a yes to anything else is refused before any trust file is written. */
function rowAsShown(snapshot:TrustAuthoritySnapshot,id:string,shown:string|null|undefined){
  const row=trustRow(snapshot,id);
  if(!row?.current)fail('MCP_RESOURCE_NOT_FOUND');
  if(!shown||shown!==row.currentFingerprint)fail('MCP_CHANGED');
  return row;
}
function trustRow(snapshot:TrustAuthoritySnapshot,id:string){
  return snapshot.resources.find(row=>row.kind==='mcp'&&row.id===id&&row.current);
}
/* a row that never starts: its name, its address for the screen and why, nothing to trust and nothing to try */
function discardedView(row:McpDiscardedRow,snapshot:TrustAuthoritySnapshot,redactor:TextRedactor):McpServerView{
  return{
    id:row.id,launch:{command:null,argumentCount:0,...(row.address?{address:safeAddress(row.address,redactor.text)}:{})},
    trust:{projectTrusted:snapshot.trusted,state:'added',trusted:false,currentFingerprint:null,trustedFingerprint:null,changed:false},
    permission:{configuredAllowlist:[],effectiveTools:[],missingAllowlistedTools:[],perCallApproval:'not-applied'},
    health:{state:'discarded',checkedAt:null,latencyMs:null,phase:null,message:safeText(row.discarded,redactor.text)},
    server:null,protocol:null,capabilities:null,logs:[]
  };
}
async function serverView(server:McpConfiguredServer,snapshot:TrustAuthoritySnapshot,redactor:TextRedactor):Promise<McpServerView>{
  const row=trustRow(snapshot,server.id);const state=(row?.state??'added') as McpServerView['trust']['state'];
  const current=row?.currentFingerprint??null;const trusted=row?.trustedFingerprint??null;
  return{
    id:server.id,
    launch:'url'in server
      ?{command:null,argumentCount:0,address:safeAddress(await shownMcpAddress(server.url),redactor.text),transport:server.trasporto??'auto'}
      :{command:safeText(server.comando,redactor.text),argumentCount:server.argomenti?.length??0},
    trust:{
      projectTrusted:snapshot.trusted,state,trusted:state==='trusted',
      currentFingerprint:current,trustedFingerprint:trusted,
      changed:state==='changed'||Boolean(current&&trusted&&current!==trusted)
    },
    permission:{
      configuredAllowlist:server.allowlist.map(value=>safeText(value,redactor.text)),
      effectiveTools:[],missingAllowlistedTools:[],perCallApproval:'not-applied'
    },
    health:{state:'not-probed',checkedAt:null,latencyMs:null,phase:null,message:null},
    server:null,protocol:null,capabilities:null,logs:[]
  };
}

/** what the person reads before the yes: the whole command with its arguments, never cut, or the address */
async function consentView(server:McpConfiguredServer,snapshot:TrustAuthoritySnapshot,redactor:TextRedactor,repoRoot:string,projectRoot:string){
  const row=trustRow(snapshot,server.id);
  if(!row?.currentFingerprint)fail('MCP_RESOURCE_NOT_FOUND');
  const what='url'in server?safeAddress(await shownMcpAddress(server.url),redactor.text)
    :inert(redactor.text([server.comando,...(server.argomenti??[])].map(part=>/^[^\s"']+$/u.test(part)?part:JSON.stringify(part)).join(' ')));
  /* 22/12/2026: what TALOS has not checked (the package `npx` runs), the same sentences as the page */
  const {avvisiDelConnettore}=await importTalosModule(repoRoot,'lanciatore-connettore.mjs') as any;
  const notes:string[]=(await avvisiDelConnettore(server,projectRoot)).map((note:{frase:string})=>note.frase);
  return{id:server.id,what,fingerprint:row.currentFingerprint,notes};
}

export function createMcpFacade(input:McpFacadeInput,deps:McpFacadeDependencies={}){
  const authority=deps.authority??createTrustAuthority({projectRoot:input.projectRoot,trustRoot:input.paths.trust.projects});
  const clock=input.clock??(()=>new Date().toISOString());
  const now=input.now??(()=>Date.now());
  const secrets=deps.secretValues??secretValuesFromEnvironment(input.env??process.env);
  const redactor=createRedactor(secrets);
  const repoRoot=()=>input.repoRoot??findTalosRepoRoot(input.projectRoot);
  let registryPromise:Promise<any>|null=null;
  let clientPromise:Promise<any>|null=null;
  const registry=()=>registryPromise??=(importTalosModule(repoRoot(),'mcp-registry.mjs') as Promise<any>);
  const clientModule=()=>clientPromise??=(importTalosModule(repoRoot(),'mcp-client.mjs') as Promise<any>);

  async function defaultLoadServers(){
    try{
      const loaded=await (await registry()).caricaServerMcp({cartella:input.projectRoot});
      if(!loaded||!Array.isArray(loaded.server))fail('MCP_CONFIG_MALFORMED');
      return loaded;
    }catch(error){
      if((error as any)?.code==='RESOURCE_CONFIG_MALFORMED')malformed(error);
      throw error;
    }
  }
  const loadServers=deps.loadServers??defaultLoadServers;

  async function compatibilityRoot(){return(await authority.compatibilityRoots()).mcp;}
  async function defaultUntrustCompatibility(id:string){await rm(join(await compatibilityRoot(),serverId(id)+'.json'),{force:true});}
  async function defaultTrustCompatibility(server:McpConfiguredServer){
    if(!server.hash)fail('MCP_COMPATIBILITY_HASH_MISSING');
    const root=await compatibilityRoot();await rm(join(root,serverId(server.id)+'.json'),{force:true});
    await(await registry()).fidaServerMcp({cartellaTrust:root,serverId:server.id,hash:server.hash,cartella:input.projectRoot});
  }
  const untrustCompatibility=deps.untrustCompatibility??defaultUntrustCompatibility;
  const trustCompatibility=deps.trustCompatibility??defaultTrustCompatibility;

  async function defaultFingerprintServer(server:McpConfiguredServer,snapshot:TrustAuthoritySnapshot){
    /* 0.6.9 (F-C-001): the inventory's own content, the project scripts the server runs included (mcpSemanticContent) */
    const semantic=await mcpSemanticContent(snapshot.workspace,server);
    const resource=await fingerprintExecutableResourceContent({
      workspace:snapshot.workspace,
      kind:'mcp',
      id:server.id,
      path:await projectConfigFileFor(snapshot.workspace.canonicalRoot,'mcp',server.id),/* F-H-001: `.talos/mcp.json` too */
      content:semantic.content,
      ...(semantic.beforeScriptsContent!==undefined?{beforeScriptsContent:semantic.beforeScriptsContent}:{})
    });
    return resource.fingerprint;
  }
  const fingerprintServer=deps.fingerprintServer??defaultFingerprintServer;

  async function defaultProbeServer(server:McpConfiguredServer):Promise<ProbeRaw>{
    const rawLogs:RawLog[]=[];
    const push=(entry:RawLog)=>{
      if(rawLogs.length>=MAX_LOGS)return;
      rawLogs.push({...entry,text:String(entry.text).slice(0,MAX_LOG_TEXT)});
    };
    /* P-F (owner 08/10/2026): the MCP client SDK is bundled into the CLI (a chunk loaded on use) and into the kernel bundle (its own copy), so no copy of it is
       installed beside the kernel to resolve. The probe hands its subclasses to the kernel (`ClientCls`, `TransportCls` below): they bring their own SDK. */
    const [clientSdk,stdioSdk]=await Promise.all([
      import('@modelcontextprotocol/client'),
      import('@modelcontextprotocol/client/stdio')
    ]);
    const ClientBase:any=(clientSdk as any).Client;
    const TransportBase:any=(stdioSdk as any).StdioClientTransport;
    class CapturingClient extends ClientBase{
      constructor(...args:any[]){
        super(...args);
        this.setNotificationHandler?.('notifications/message',(notification:any)=>{
          const params=notification?.params??{};
          let text:string;
          try{text=typeof params.data==='string'?params.data:JSON.stringify(redactObject(params.data,secrets)??'');}
          catch{text=String(redactObject(params.data,secrets)??'');}
          push({source:'protocol',level:typeof params.level==='string'?params.level:null,text});
        });
      }
      async connect(transport:any,options?:any){
        try{
          return options===undefined?await super.connect(transport):await super.connect(transport,options);
        }catch(error){
          try{await this.close();}catch{/* The original connect failure remains authoritative. */}
          throw error;
        }
      }
    }
    class CapturingTransport extends TransportBase{
      constructor(params:any){
        super({...params,stderr:'pipe'});
        this.stderr?.on?.('data',(chunk:any)=>push({
          source:'stderr',level:'stderr',
          text:Buffer.isBuffer(chunk)?chunk.toString('utf8'):String(chunk)
        }));
      }
    }
    const mcp=await clientModule();let connection:any=null;let phase='connect';const started=now();
    try{
      connection=await mcp.connettiServerMcp({...server,cwd:input.projectRoot},{ClientCls:CapturingClient,TransportCls:CapturingTransport});
      phase='discovery';
      const tools=await mcp.elencaToolMcp(connection);
      const client=connection.client;
      return{
        latencyMs:Math.max(0,now()-started),
        serverInfo:client.getServerVersion?.()??null,
        protocolVersion:client.getNegotiatedProtocolVersion?.()??null,
        protocolEra:client.getProtocolEra?.()??null,
        capabilities:client.getServerCapabilities?.()??null,
        tools:Array.isArray(tools)?tools:[],
        logs:rawLogs
      };
    }catch(error){
      throw Object.assign(new Error(error instanceof Error?error.message:String(error)),{
        code:typeof (error as any)?.code==='string'?(error as any).code:'MCP_PROBE_FAILED',
        mcpProbePhase:phase,
        mcpProbeLogs:rawLogs
      });
    }finally{
      try{await connection?.chiudi?.();}
      catch(error){push({source:'probe',level:'warning',text:'close failed: '+(error instanceof Error?error.message:String(error))});}
    }
  }
  const probeServer=deps.probeServer??defaultProbeServer;

  async function servers(){
    try{
      const loaded=await loadServers();
      if(!loaded||!Array.isArray(loaded.server))fail('MCP_CONFIG_MALFORMED');
      return await readRows(loaded,redactor.text);
    }catch(error){
      if((error as any)?.code==='RESOURCE_CONFIG_MALFORMED')malformed(error);
      throw error;
    }
  }
  const view=(server:McpConfiguredServer,snapshot:TrustAuthoritySnapshot)=>serverView(server,snapshot,redactor);
  async function target(id:string){
    /* the rows left out come first: one without a usable id says its reason too */
    const{rows,discarded}=await servers();const bad=discarded.find(row=>row.id===id);
    if(bad)fail('MCP_CONFIG_MALFORMED',`MCP server ${JSON.stringify(bad.id)}: ${safeText(bad.discarded,redactor.text)}`);
    const wanted=serverId(id);const server=rows.find(row=>row.id===wanted);
    if(!server)fail('MCP_SERVER_NOT_FOUND');return server;
  }
  async function assertTrustedLoaded(server:McpConfiguredServer,snapshot:TrustAuthoritySnapshot){
    const row=trustRow(snapshot,server.id);
    if(!row||row.state!=='trusted')fail('MCP_TRUST_REQUIRED');
    if(!snapshot.trusted)fail('PROJECT_TRUST_REQUIRED');
    const loadedFingerprint=await fingerprintServer(server,snapshot);
    if(!loadedFingerprint||loadedFingerprint!==row.currentFingerprint)fail('MCP_TRUST_INVALIDATED');
  }

  return{
    async list():Promise<McpServerView[]>{
      const [{rows,discarded},snapshot]=await Promise.all([servers(),authority.inspect()]);
      return[...await Promise.all(rows.map(server=>view(server,snapshot))),...discarded.map(row=>discardedView(row,snapshot,redactor))];
    },
    async probe(id:string):Promise<McpServerView>{
      const server=await target(id);const snapshot=await authority.inspect();const base=await view(server,snapshot);
      await assertTrustedLoaded(server,snapshot);
      try{
        const measured=await probeServer(server);
        const advertised=[...new Set((measured.tools??[])
          .map(row=>textValue(row?.name))
          .filter((row):row is string=>Boolean(row)))];
        const allowedRaw=server.allowlist.filter(name=>advertised.includes(name));
        const missingRaw=server.allowlist.filter(name=>!advertised.includes(name));
        const effective=allowedRaw.map(name=>safeText(name,redactor.text));
        const missing=missingRaw.map(name=>safeText(name,redactor.text));
        const info=objectValue(measured.serverInfo);
        return{
          ...base,
          permission:{...base.permission,effectiveTools:effective,missingAllowlistedTools:missing},
          health:{
            state:missing.length?'degraded':'healthy',
            checkedAt:clock(),
            latencyMs:typeof measured.latencyMs==='number'&&Number.isFinite(measured.latencyMs)?Math.max(0,measured.latencyMs):null,
            phase:null,
            message:missing.length?'Configured tools not advertised: '+missing.join(', '):null
          },
          server:info&&textValue(info.name)?{
            name:safeText(info.name,redactor.text),
            version:textValue(info.version)?safeText(info.version,redactor.text):null
          }:null,
          protocol:{
            version:textValue(measured.protocolVersion)?safeText(measured.protocolVersion,redactor.text):null,
            era:textValue(measured.protocolEra)?safeText(measured.protocolEra,redactor.text):null
          },
          capabilities:normalizeCapabilities(measured.capabilities,redactor.text),
          logs:boundedLogs(measured.logs??[],redactor.text)
        };
      }catch(error){
        const raw=(error as any)?.mcpProbeLogs;const logs:RawLog[]=Array.isArray(raw)?[...raw]:[];
        logs.push({source:'probe',level:'error',text:error instanceof Error?error.message:String(error)});
        return{
          ...base,
          health:{
            state:'failed',checkedAt:clock(),latencyMs:null,
            phase:textValue((error as any)?.mcpProbePhase),
            message:safeText(error instanceof Error?error.message:String(error),redactor.text)
          },
          logs:boundedLogs(logs,redactor.text)
        };
      }
    },
    async forConsent(id:string){return consentView(await target(id),await authority.inspect(),redactor,repoRoot(),input.projectRoot);},
    async trust(id:string,shown:string|null|undefined){
      const server=await target(id);const reviewed=await authority.inspect();
      const row=rowAsShown(reviewed,server.id,shown);
      const loadedFingerprint=await fingerprintServer(server,reviewed);
      if(!loadedFingerprint||loadedFingerprint!==row.currentFingerprint)fail('MCP_TRUST_INVALIDATED');
      const result=await authority.trustScope({kind:'mcp',id:server.id},{expected:reviewed});
      await trustCompatibility(server);
      return{ok:true,id:server.id,changed:result.changed,snapshot:result.snapshot};
    },
    async untrust(id:string){
      /* trust given before the row went bad can still be taken back */
      const wanted=serverId(id);if(!(await servers()).discarded.some(row=>row.id===wanted))await target(wanted);
      const result=await authority.untrustScope({kind:'mcp',id:wanted});
      await untrustCompatibility(wanted);
      return{ok:true,id:wanted,changed:result.changed,snapshot:result.snapshot};
    }
  };
}
