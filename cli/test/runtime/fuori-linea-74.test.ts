/*
 * Owner registry row 74 (decision 11/11/2026 13:56, point 2): one switch, "no network unless needed", in the CLI too.
 * `TALOS_OFFLINE=1` turns off both requests the CLI makes on its own: the models.dev catalogue and OpenRouter's public model list.
 * The older variables still work. A value nobody understands keeps the network off.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {modelsDevSwitch} from '../../src/runtime/model-profile.ts';
import {publicCatalogAllowed} from '../../src/remote/public-catalog.ts';

test('74: TALOS_OFFLINE turns off models.dev and says why',()=>{
  for(const v of ['1','on','true','YES','sì'])assert.deepEqual(modelsDevSwitch({env:{TALOS_OFFLINE:v},config:undefined,testProfile:false}),{enabled:false,reason:'environment'},v);
  for(const v of ['','0','off','false','no'])assert.deepEqual(modelsDevSwitch({env:{TALOS_OFFLINE:v},config:undefined,testProfile:false}),{enabled:true,reason:'on'},v);
});

test('74: TALOS_OFFLINE keeps the public model list off, even with an OpenRouter key',()=>{
  for(const v of ['1','on','true','yes','sì'])assert.equal(publicCatalogAllowed({env:{TALOS_OFFLINE:v},hasOpenRouterKey:()=>true}),false,v);
  for(const v of ['','0','off','false','no'])assert.equal(publicCatalogAllowed({env:{TALOS_OFFLINE:v},hasOpenRouterKey:()=>true}),true,v);
});
