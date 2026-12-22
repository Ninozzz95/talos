/*
 * Cure 029 (judge 18/12/2026 16:18): cli/vendor/ was a copy of the kernel from 14/12 (sourceCommit a9f3e81d7) and nothing said so. The
 * package build must refuse a vendor/ built from another commit or from uncommitted kernel trees; the test runner only warns.
 */
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {buildKernel} from '../../scripts/bundle-kernel.mjs';
import {vendorFreshness,vendorWarning} from '../../scripts/vendor-freshness.mjs';

const HEAD='1111111111111111111111111111111111111111';
async function fakeVendor(manifest:object){
  const root=await mkdtemp(join(tmpdir(),'talos-vendor-fresh-'));
  await mkdir(join(root,'vendor'),{recursive:true});
  await writeFile(join(root,'vendor','manifest.json'),JSON.stringify({schema:'talos.cli.vendor.v1',files:0,sha256:{},...manifest}));
  return root;
}
const stale=(error:any)=>error?.code==='KERNEL_VENDOR_STALE';

test('the package build refuses a vendor/ copied from another commit', async()=>{
  const root=await fakeVendor({sourceCommit:'a9f3e81d7aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',sourceDirty:false});
  try{
    await assert.rejects(buildKernel({cliRoot:root,vendorRoot:join(root,'vendor'),outdir:join(root,'kernel'),checkFresh:true,head:HEAD}),(error:any)=>stale(error)&&/a9f3e81d7/.test(error.message)&&/1111111/.test(error.message));
  }finally{await rm(root,{recursive:true,force:true});}
});

test('the package build refuses a vendor/ copied from kernel trees with uncommitted changes', async()=>{
  const root=await fakeVendor({sourceCommit:HEAD,sourceDirty:true});
  try{
    await assert.rejects(buildKernel({cliRoot:root,vendorRoot:join(root,'vendor'),outdir:join(root,'kernel'),checkFresh:true,head:HEAD}),(error:any)=>stale(error)&&/uncommitted/.test(error.message));
  }finally{await rm(root,{recursive:true,force:true});}
});

test('a vendor/ from HEAD with clean trees is fresh; no git (an exported tree) checks only the dirty flag', async()=>{
  const root=await fakeVendor({sourceCommit:HEAD,sourceDirty:false});
  try{
    assert.deepEqual(vendorFreshness(join(root,'vendor'),{head:HEAD}).problems,[]);
    assert.deepEqual(vendorFreshness(join(root,'vendor'),{head:null}).problems,[]);
    assert.equal(vendorFreshness(join(root,'missing'),{head:HEAD}).present,false);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('the test runner warns, without failing, when cli/vendor is from another commit', async()=>{
  const root=await fakeVendor({sourceCommit:'a9f3e81d7aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',sourceDirty:false});
  try{
    assert.match(vendorWarning(join(root,'vendor'),{head:HEAD}),/WARNING: cli\/vendor .*a9f3e81d7.*pack-vendor/s);
    assert.equal(vendorWarning(join(root,'missing'),{head:HEAD}),'');
    assert.match(await readFile(join(import.meta.dirname,'..','..','scripts','run-tests.mjs'),'utf8'),/process\.stderr\.write\(vendorWarning\(/);
  }finally{await rm(root,{recursive:true,force:true});}
});
