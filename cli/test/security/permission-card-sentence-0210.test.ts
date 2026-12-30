/*
 * 0.2.10, row 95: a permission card says what TALOS wants to do, with one clean piece of data («It wants to delete a note: Shopping
 * list»). The terminal shows that line from both shapes of the card (the v2 event and the raw one), and the raw fields that carry it do
 * not come back under «Other details». A research card has a sentence of its own and stays as it was.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {permissionActionFromApproval} from '../../src/security/from-approval.ts';
import {approvalDialogLines,approvalDialogModel} from '../../src/tui/overlays/approval-dialog.ts';
import {createV2EventBridge} from '../../src/protocol/v2/events.ts';

const LINE='It wants to delete a note: Shopping list';
const RAW_FIELDS=/fraseChiave|sentenceKey|fraseParams|sentenceParams|datoDellaCarta|cardDetail|server\.perm\./u;
const card={tipo:'notes_delete',toolCallId:'c1',frase:'It wants to delete a note',fraseChiave:'server.perm.notes_delete',fraseParams:{},datoDellaCarta:'Shopping list'};

const v2Of=(azione:Record<string,unknown>)=>(createV2EventBridge('s-1',()=>'2026-12-22T10:00:00.000Z')
  .translate({type:'ApprovalRequested',_sequenza:1,requestId:'q1',azione} as any)?.data as any).action as Record<string,unknown>;
const modelOf=(raw:Record<string,unknown>)=>{
  const pending:any={requestId:'q1',sessionId:'s-1',action:permissionActionFromApproval({azione:raw} as any),rawPayload:{...raw},reason:'no rule matched'};
  return approvalDialogModel(pending,{expanded:true});
};
const textOf=(raw:Record<string,unknown>)=>String(modelOf(raw).fullPayload);

test('the v2 card carries the clean data under its English name',()=>{
  const action=v2Of(card);
  assert.equal(action.cardDetail,'Shopping list');
  assert.equal('datoDellaCarta' in action,false);
});

for(const [shape,raw] of [['v2',v2Of(card)],['raw',card]] as const){
  test(`the ${shape} card says the sentence with its data, and no raw field under the other details`,()=>{
    const text=textOf(raw);
    assert.equal(text.split('\n').filter(line=>line.includes(LINE)).length,1,text);
    assert.doesNotMatch(text,RAW_FIELDS);
    assert.equal(text.split('Shopping list').length,2,'the data is said once');
  });
}

test('without the data the line is the sentence alone',()=>{
  const {datoDellaCarta:_omitted,...bare}=card;
  for(const raw of [v2Of(bare),bare]){
    const text=textOf(raw);
    assert.match(text,/It wants to delete a note(?!:)/u);assert.doesNotMatch(text,RAW_FIELDS);assert.doesNotMatch(text,/undefined/u);
  }
});

test('the data is someone else\'s text: no control character reaches the terminal',()=>{
  /* the payload is raw by design: what counts is the lines the person sees, made inert when they are drawn */
  const drawn=approvalDialogLines(modelOf({...card,datoDellaCarta:'x\u001b]52;c;ZXZpbA==\u0007\u001b[2Jy'}),{columns:80}).map((line:any)=>String(line.text??''));
  for(const text of drawn)assert.doesNotMatch(text,/[\u0000-\u001f\u007f-\u009f]/u);
  assert.match(drawn.join(''),/It wants to delete a note: x.*52;c;.*2Jy/u,'the rest of the text is still there');
});

test('a research card keeps its question and its own cost sentence as before',()=>{
  const research={tipo:'research_start',toolCallId:'c',question:'Which local models read images?',frase:'about 12 searches, 40 pages',fraseChiave:'server.approval.research.cost',fraseParams:{n:12}};
  for(const raw of [v2Of(research),research]){
    const text=textOf(raw);
    assert.match(text,/Which local models read images\?/u);assert.match(text,/about 12 searches, 40 pages/u);
    assert.match(text,/server\.approval\.research\.cost/u);
  }
});
