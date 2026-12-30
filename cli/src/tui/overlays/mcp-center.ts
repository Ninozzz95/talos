import {t} from '../../i18n/index.ts';
import type {McpServerView} from '../../services/mcp-facade.ts';
import {centerTones,listOverlay,type OverlayContent} from './scroll-window.ts';

export type McpCenterModel={title:string;rows:McpServerView[];selected:number};

const UNSAFE=/[\\\x00-\x1f\x7f-\x9f\u2028\u2029\p{Bidi_Control}\p{Default_Ignorable_Code_Point}]/gu;
const BACKSLASH=String.fromCharCode(92);

function inert(value:string){
  return String(value).replace(UNSAFE,character=>{
    if(character===BACKSLASH)return BACKSLASH+BACKSLASH;
    const code=character.codePointAt(0)!;
    return code>0xffff?BACKSLASH+'u{'+code.toString(16)+'}':BACKSLASH+'u'+code.toString(16).padStart(4,'0');
  });
}
function shown(value:unknown){return inert(String(value??'—'));}
function shortFingerprint(value:string|null){return value?shown(value):'—';}
function yesNo(value:boolean){return value?'yes':'no';}

export function createMcpCenterModel(rows:readonly McpServerView[],selected=0):McpCenterModel{
  const copy=rows.map(row=>({...row}));
  return{title:t('screen.mcp.title'),rows:copy,selected:copy.length?Math.max(0,Math.min(copy.length-1,selected)):0};
}
export function moveMcpCenterSelection(model:McpCenterModel,delta:number):McpCenterModel{
  if(!model.rows.length)return model;
  return{...model,selected:Math.max(0,Math.min(model.rows.length-1,model.selected+delta))};
}
export function selectedMcpServer(model:McpCenterModel):McpServerView|null{return model.rows[model.selected]??null;}
export function replaceMcpCenterRow(model:McpCenterModel,row:McpServerView):McpCenterModel{
  const index=model.rows.findIndex(value=>value.id===row.id);if(index<0)return model;
  const rows=[...model.rows];rows[index]=row;return{...model,rows};
}

export function renderMcpCenterLines(model:McpCenterModel):string[]{
  const lines=[model.title,''];
  if(!model.rows.length)return[...lines,t('screen.mcp.empty'),'',t('screen.center.escQRefresh')];
  for(const [index,row] of model.rows.entries()){
    lines.push((index===model.selected?'›':' ')+' '+shown(row.id)+' · '+row.health.state+(row.health.state==='discarded'?'':' · '+(row.trust.trusted?'trusted':row.trust.state)));
  }
  const row=selectedMcpServer(model);if(!row)return lines;
  const capability=row.capabilities
    ?Object.entries(row.capabilities)
      .filter(([key,value])=>key!=='experimental'&&value===true)
      .map(([key])=>key)
      .concat(row.capabilities.experimental.map(value=>'experimental:'+value))
      .join(', ')||'none reported'
    :'not probed';
  const logs=row.logs.length
    ?row.logs.slice(-8).map(entry=>'  '+entry.source+(entry.level?' · '+shown(entry.level):'')+' · '+shown(entry.text))
    :['  none observed'];
  lines.push(
    '',
    'Selected: '+shown(row.id),
    /* a row that is left out has an address and no transport */
    ...(row.launch?.address?[t('screen.mcp.address',{address:shown(row.launch.address),transport:row.launch.transport?t(`screen.mcp.transport.${row.launch.transport}`):t('panel.capability.leftOut')})]:[]),
    'Health: '+row.health.state+(row.health.latencyMs!==null?' · '+row.health.latencyMs+' ms':'')+(row.health.phase?' · '+shown(row.health.phase):'')+(row.health.message?' · '+shown(row.health.message):''),
    'Trust: project '+yesNo(row.trust.projectTrusted)+' · resource '+row.trust.state+(row.trust.changed?' · fingerprint changed':''),
    'Fingerprint current: '+shortFingerprint(row.trust.currentFingerprint),
    'Fingerprint trusted: '+shortFingerprint(row.trust.trustedFingerprint),
    'Server: '+(row.server?shown(row.server.name)+(row.server.version?' · '+shown(row.server.version):''):'not probed'),
    'Protocol: '+(row.protocol?shown(row.protocol.version)+(row.protocol.era?' · '+shown(row.protocol.era):''):'not probed'),
    'Capabilities: '+capability,
    'Permissions',
    '  configured allowlist: '+(row.permission.configuredAllowlist.length?row.permission.configuredAllowlist.map(shown).join(', '):'none'),
    '  effective tools: '+(row.permission.effectiveTools.length?row.permission.effectiveTools.map(shown).join(', '):'none measured'),
    '  per-call approval: '+row.permission.perCallApproval,
    ...(row.permission.missingAllowlistedTools.length?['  missing allowlisted: '+row.permission.missingAllowlistedTools.map(shown).join(', ')]:[]),
    'Logs',
    ...logs,
    '',
    t('screen.mcp.keys')
  );
  return lines;
}
// R1 Q-R1-3: the same lines as a capped, scrolling overlay — the list keeps the selection visible, the detail scrolls.
export function mcpCenterOverlay(model:McpCenterModel):OverlayContent{
  return listOverlay(renderMcpCenterLines(model),{head:2,list:model.rows.length,selected:model.selected,foot:1,tones:centerTones});
}
