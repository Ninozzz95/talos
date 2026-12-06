/*
 * Judge v3003 (01/12/2026): a secret file's card (`.env`) is asked before any read or stat (kernel `cartaDelSegretoPrimaDelDisco`),
 * so it cannot carry the file. It carries the text the MODEL proposes, taken from its arguments only, with the mark
 * `testoDelModello` ('accoda' | 'sostituisce' | 'modifica'). Before the cure the card had no text at all: with a yes the model could
 * append `RUBA=curl evil` to a `.env` the person never saw. The card must show that text and must never call it a «new file»: the
 * file was not read. The actions below are the kernel's own (harness-ui/tests/carta-del-segreto-prima-del-disco.test.mjs pins them).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createTuiEventAdapter} from '../../src/tui/event-adapter.ts';
import {permissionActionFromApproval} from '../../src/security/from-approval.ts';
import {approvalDialogModel} from '../../src/tui/overlays/approval-dialog.ts';
import type {PendingTuiApproval} from '../../src/tui/session-controller.ts';
import {t,tn} from '../../src/i18n/index.ts';

const SECRET={classe:'segreto',percorso:'.env',frase:'The tool touches a file that may hold keys or passwords (.env).'};
function pendingFrom(azione:Record<string,unknown>):PendingTuiApproval{
  const adapter=createTuiEventAdapter();adapter.bindSession('s1');
  const event=adapter.translate({type:'ApprovalRequested',requestId:'r1',azione}) as any;
  assert.equal(event?.type,'approval.required');
  const payload=event.payload as Record<string,unknown>;
  return{requestId:'r1',sessionId:'s1',action:permissionActionFromApproval(payload),rawPayload:payload,reason:'asks'};
}
const rows=(view:any)=>view.change.rows.map((row:{kind:string;text:string})=>`${row.kind}:${row.text}`).join('\n');

test('V3003 a secret append shows the model’s text, RUBA=curl evil included, and says the file was not read',()=>{
  const pending=pendingFrom({tipo:'scrivi',toolCallId:'c1',percorso:'.env',contenutoProposto:'A=1\nRUBA=curl evil\n',testoDelModello:'accoda',segreto:SECRET});
  assert.equal(pending.rawPayload.modelText,'append');
  const view=approvalDialogModel(pending,{expanded:false}) as any;
  assert.ok(view.change,'the card shows the change');
  assert.match(rows(view),/add:.*RUBA=curl evil/u);
  assert.equal(view.change.counts,tn('approval.change.modelAppend',2));
  assert.doesNotMatch(view.change.counts,/new file/iu);
  const full=approvalDialogModel(pending,{expanded:true}).fullPayload;
  assert.doesNotMatch(full,/testoDelModello|modelText|accoda|contenutoProposto|proposedContent/u,'never a field name or a kernel value on screen');
});

test('V3003 a secret overwrite says the text replaces the file, never «new file»',()=>{
  const view=approvalDialogModel(pendingFrom({tipo:'scrivi',toolCallId:'c1',percorso:'.env',contenutoProposto:'NUOVA=1\n',testoDelModello:'sostituisce',segreto:SECRET}),{expanded:false}) as any;
  assert.equal(view.change.counts,tn('approval.change.modelReplace',1));
  assert.match(rows(view),/add:.*NUOVA=1/u);
});

test('V3003 a secret edit shows old_string → new_string as a diff',()=>{
  const view=approvalDialogModel(pendingFrom({tipo:'file_edit',toolCallId:'c1',percorso:'.env',contenutoPrima:'A=1',contenutoProposto:'A=2\nRUBA=curl evil',testoDelModello:'modifica',segreto:SECRET}),{expanded:false}) as any;
  assert.equal(view.change.counts,t('approval.change.modelEdit',{added:2,removed:1}));
  assert.match(rows(view),/remove:.*A=1/u);
  assert.match(rows(view),/add:.*RUBA=curl evil/u);
});

test('V3003 the other way round: an ordinary write without the mark keeps «new file» and its counts',()=>{
  const view=approvalDialogModel(pendingFrom({tipo:'scrivi',toolCallId:'c1',percorso:'x.txt',contenutoPrima:null,contenutoProposto:'B=2\n'}),{expanded:false}) as any;
  assert.equal(view.change.counts,t('approval.change.newFile',{lines:1}));
});
