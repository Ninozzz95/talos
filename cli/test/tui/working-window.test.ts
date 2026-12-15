import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSlashCommand,SLASH_COMMANDS,helpCommands} from '../../src/tui/slash-commands.ts';
import {parseWorkingWindowArgument,workingWindowLines} from '../../src/tui/working-window.ts';

/* Row 31 (owner 11/12/2026): /finestra reads the working window of the current model, chooses one, or goes back to automatic. */

test('row 31 — /finestra is a command with English help, and /window is its other name',()=>{
  assert.ok(SLASH_COMMANDS.some(command=>command.name==='finestra'));
  const row=helpCommands().find(command=>command.name==='finestra')!;
  assert.equal(row.usage,'[tokens|auto]');
  assert.equal(row.desc,'Show or choose the working window of the model');
  assert.deepEqual(parseSlashCommand('/window 400k'),{name:'finestra',args:['400k'],suggestions:[]});
  assert.deepEqual(parseSlashCommand('/finestra auto'),{name:'finestra',args:['auto'],suggestions:[]});
});

test('row 31 — the argument: nothing shows, auto goes back, tokens in the forms people type',()=>{
  assert.deepEqual(parseWorkingWindowArgument([]),{kind:'show'});
  for(const word of ['auto','Automatic','DEFAULT'])assert.deepEqual(parseWorkingWindowArgument([word]),{kind:'auto'},word);
  const cases:Array<[string[],number]>=[[['400000'],400_000],[['400,000'],400_000],[['400_000'],400_000],[['400.000'],400_000],[['400k'],400_000],[['400K'],400_000],
    [['1m'],1_000_000],[['1.5m'],1_500_000],[['400','000'],400_000],[['4096'],4_096],[['10000001'],10_000_001]];
  for(const [args,tokens] of cases)assert.deepEqual(parseWorkingWindowArgument(args),{kind:'set',tokens},args.join(' '));
  /* the range is the runtime's (the PC's rules): the parser only reads the number */
  for(const text of ['big','400kb','-5','4e5','40,00','1.5','k','400,000.5'])assert.deepEqual(parseWorkingWindowArgument([text]),{kind:'unreadable',text},text);
});

test('row 31 — the view says the window, where it comes from, the real one, and how to change it',()=>{
  const automatic=workingWindowLines({model:'openrouter:deepseek/deepseek-v4-pro',workingWindow:400_000,source:'automatic',realWindow:1_048_576});
  assert.equal(automatic[0],'Working window of openrouter:deepseek/deepseek-v4-pro: 400,000 tokens (automatic for this model).');
  assert.match(automatic[1]!,/1,048,576 tokens/u);
  assert.match(automatic.at(-1)!,/\/finestra auto/u);
  const chosen=workingWindowLines({model:'m:x',workingWindow:200_000,source:'chosen',realWindow:1_000_000});
  assert.match(chosen[0]!,/200,000 tokens \(your choice\)/u);
  const config=workingWindowLines({model:'m:x',workingWindow:600_000,source:'config',realWindow:1_000_000});
  assert.match(config.at(-1)!,/workingWindow/u);
  assert.doesNotMatch(config.join('\n'),/\/finestra auto goes back/u);
  const whole=workingWindowLines({model:'m:x',workingWindow:null,source:'real',realWindow:128_000});
  assert.equal(whole[0],'Working window of m:x: 128,000 tokens (the whole window of the model).');
  assert.equal(whole.length,2,'no «reads up to» line when the working window is the whole one');
  const asLarge=workingWindowLines({model:'m:x',workingWindow:1_000_000,source:'chosen',realWindow:1_000_000});
  assert.equal(asLarge.length,2,'no «reads up to» line when the working window is as large as the real one');
  const unknown=workingWindowLines({model:'m:x',workingWindow:null,source:'real',realWindow:null});
  assert.match(unknown[0]!,/no known window/u);
});
