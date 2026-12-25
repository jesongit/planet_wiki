import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { origin, sha, schemaHash, latest, readSnapshot } from './planet/source.mjs';
import { publish } from './planet/sync.mjs';
import { active, marketData, recordKey, blobKey } from '../functions/_lib/site-data.ts';
import { onRequestGet } from '../functions/data/[[path]].ts';

const sample = new URL('../../planet-data/work/site-120.json', import.meta.url);
function fixture(data = {}) {
  const {privateKey, publicKey} = generateKeyPairSync('ed25519');
  const key = publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64');
  const game = { revision:'1829668', dataRevision:1831493, branch:'live_1.0' };
  const meta = { game, schemaVersion:'1.2.0', sourceId:'test' };
  const paths = new Map();
  const file = (name, obj) => {
    const body = JSON.stringify(obj);
    paths.set(`/releases/data-6/${name}`, body);
    return {sha256:sha(body), size:Buffer.byteLength(body)};
  };
  const files = Object.fromEntries(Object.entries(data).map(([k,v]) => [k, file(k,v)]));
  const manifest = file('manifest.json', {...meta,files});
  const branches = Object.fromEntries(['data','images-thumb','images-standard','images-hd'].map(k => [k, {
    commit:'1'.repeat(40), index:k==='data'?'manifest.json':'index.json', sha256:manifest.sha256,
  }]));
  const extra = {size:1,tag:'data-6',sha256:sha('')};
  const entry = {...meta, sequence:6, schemaSha256:schemaHash, branches, history:{...extra,name:'history.json'}, packages:{...extra,name:'index-packages.json'}};
  function encode() {
    const raw = Buffer.from(JSON.stringify(entry));
    paths.set('/planet-data.json',JSON.stringify({payload:raw.toString('base64'),signature:sign(null,raw,privateKey).toString('base64')}));
  }
  encode();
  const request = async (url,opts) => {
    assert.equal(new URL(url).origin, origin);
    assert.equal(opts.redirect, 'error');
    const text = paths.get(new URL(url).pathname);
    assert.ok(text, url);
    return new Response(text);
  };
  return { request, entry, paths, encode, key };
}
function memory() {
  const map = new Map();
  const keys = prefix => [...map.keys()].filter(k=>k.startsWith(prefix)).sort();
  return { map, first: prefix => keys(prefix)[0], put: (k,v)=>map.set(k,v),
    list: ({prefix})=>({keys:keys(prefix).map(name=>({name}))}),
    get(k,type) {
      const raw = map.get(k);
      if (raw == null) return null;
      return type==='json' ? JSON.parse(raw) : type==='arrayBuffer' ? new TextEncoder().encode(raw).buffer : raw;
    } };
}
const route = (KV,path) => onRequestGet({env:{KV},request:new Request('https://test.invalid'+path),next:()=>new Response('static')});

test('只信任原始签名字节、固定版本与同一数据清单', async () => {
  const {request, entry, paths, encode, key} = fixture({'../bad.json':{}});
  const signed = await latest(request,key);
  assert.equal(signed.sequence, 6);
  await assert.rejects(readSnapshot(signed,request), /集合/);
  paths.set('/releases/data-6/manifest.json','{}');
  await assert.rejects(readSnapshot(signed,request), /摘要/);
  const invalid = JSON.parse(paths.get('/planet-data.json'));
  invalid.payload = Buffer.from('{}').toString('base64');
  paths.set('/planet-data.json',JSON.stringify(invalid));
  await assert.rejects(latest(request,key), /签名/);
  entry.schemaVersion='1.1.0'; encode();
  await assert.rejects(latest(request,key), /1.1.0/);
  entry.schemaVersion='1.2.0'; entry.schemaSha256=sha('unknown'); encode();
  await assert.rejects(latest(request,key), /规范/);
});

test('中断、旧序号、同序号不同内容不能替换最后可用版', async () => {
  const kv = memory();
  const content = '{"v":1}', hash=sha(content);
  const manifest={releaseSequence:6,planetSchema:'1.2.0',hash:'0123456789',marketHash:hash,fileHashes:{'home.json':hash}};
  const bundle={manifest,market:content,contents:new Map([['home.json',content]])};
  const entry={sequence:6,id:sha('signed')};
  assert.equal(await (await route(kv,'/data/manifest.json')).text(),'static');
  await assert.rejects(publish({...kv,put:()=>{}},entry,bundle), /回读/);
  assert.equal(await active(kv),undefined);
  await publish(kv,entry,bundle);
  assert.equal((await publish(kv,entry,bundle)).written,0);
  await assert.rejects(publish(kv,{...entry,sequence:5},bundle), /回退/);
  await assert.rejects(publish(kv,{...entry,id:'other'},bundle), /同一序号/);
  assert.equal((await active({...kv})).id,entry.id);
  assert.ok(kv.get(recordKey(6)));
  kv.map.set(blobKey(hash),'{}');
  assert.equal((await route(kv,'/data/v/0123456789/home.json')).status,503);
});

test('图片地址限制、内容校验和访客参数隔离', async t => {
  const raw = 'webp';
  const path='/images/standard/4/'+sha(raw)+'.webp';
  const request = t.mock.method(globalThis,'fetch',async (url,opts) => {
    assert.equal(new URL(url).origin,origin);
    assert.equal(new URL(url).search,'');
    assert.equal(opts.redirect,'follow');
    assert.deepEqual(opts.headers,{accept:'image/webp'});
    return new Response(raw);
  });
  assert.equal(await (await route(null,'/data'+path+'?token=a')).text(),raw);
  assert.equal((await route(null,'/data'+path.replace(sha(raw),sha('wrong')))).status,503);
  await route(null,'/data/images/hd/a/other.png');
  assert.equal(request.mock.callCount(),2);
});

test('本地签名样本走完 59 张表、整版分片、手账与市场校验', {skip: !existsSync(sample)}, async () => {
  const source=JSON.parse(readFileSync(sample));
  const {request,key,paths}=fixture(source);
  const entry=await latest(request,key);
  const data=await readSnapshot(entry,request);
  const {project}=await import('./planet/project.mjs');
  const bundle=project(entry,data);
  const kv=memory();
  await publish(kv,entry,bundle);
  const m=await (await route(kv,'/data/manifest.json')).json();
  assert.equal(Object.keys(m.fileHashes).length,66);
  for(const name of Object.values(m.files).flat()) {
    const response=await route(kv,`${m.basePath}/${name}`);
    assert.equal(sha(await response.text()),m.fileHashes[name]);
  }
  const load=k=>JSON.parse(bundle.contents.get(m.files[k]));
  const metrics=load('home').homepageMetrics;
  assert.equal(metrics.reduce((n,x)=>n+x.total,0),2329);
  assert.equal(metrics.flatMap(r=>Object.values(JSON.parse(r.scores))).reduce((n,v)=>n+(Array.isArray(v)?v.at(-1):v),0),49479);
  assert.equal(load('searchIndex').length,5707);
  assert.equal((await marketData(kv,'consignment')).items.length,895);
  const market=await marketData(kv,'market');
  assert.equal(market.crops.crops.length,13);
  assert.deepEqual(await (await route(kv,m.releaseBase+'/data/market/catalog.json')).json(),market);
  paths.set('/releases/data-6/assets/images.json','{}');
  await assert.rejects(readSnapshot(entry,request),/校验失败/);
});
