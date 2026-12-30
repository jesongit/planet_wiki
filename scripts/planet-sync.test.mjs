import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { sha, schemaHash, latest, readSnapshot } from './planet/source.mjs';
import { publish, imageIndex, directoryCache, dispatchEntry } from './planet/sync.mjs';
import { getBytes } from '../functions/_lib/distributor.ts';
import { active, marketData, recordKey, blobKey, currentKey } from '../functions/_lib/site-data.ts';
import { onRequestGet } from '../functions/data/[[path]].ts';

const sample = new URL('../../planet-data/work/site-120.json', import.meta.url);
const origin = 'https://cdn.pid.im';
const mirror = 'https://cdn.posase.net/sub';
const other = 'https://r2.pid.im';
const dir = '/projects/data/data-6/';
const catalog = '/api/v2/catalog.json';
const release = '/api/v2/projects/data/releases/1.json';
const ready = '/v2/ready/data.json';
const object = hash => '/v2/objects/data/sha256/' + hash.slice(0,2) + '/' + hash;
const target = {protocol:2, project:'data'};
function fixture(data = {}, schemaVersion = '1.2.0') {
  const {privateKey, publicKey} = generateKeyPairSync('ed25519');
  const key = publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64');
  const game = { revision:'1829668', dataRevision:1831493, branch:'live_1.0' };
  const meta = { game, schemaVersion, sourceId:'test' };
  const paths = new Map();
  const file = (name, obj) => {
    const body = JSON.stringify(obj);
    paths.set(dir + 'json/' + name, body);
    return {sha256:sha(body), size:Buffer.byteLength(body)};
  };
  const files = Object.fromEntries(Object.entries(data).map(([k,v]) => [k, file(k,v)]));
  const manifest = file('manifest.json', {...meta,files});
  const branches = Object.fromEntries(['data','images-thumb','images-standard','images-hd'].map(k => [k, {
    commit:'1'.repeat(40), index:k==='data'?'manifest.json':'index.json', sha256:manifest.sha256,
  }]));
  const extra = {size:1,tag:'data-6',sha256:sha('')};
  const entry = {...meta, sequence:6, schemaSha256:schemaVersion === '1.2.0' ? schemaHash :
    sha(readFileSync(new URL(`./planet/contract/${schemaVersion}/catalog.schema.json`, import.meta.url))), branches, history:{...extra,name:'history.json'}, packages:{...extra,name:'index-packages.json'}};
  function envelope(value) {
    const raw = Buffer.from(JSON.stringify(value));
    return JSON.stringify({key_id:sha(Buffer.from(key,'base64')).slice(0,16),payload:raw.toString('base64'),signature:sign(null,raw,privateKey).toString('base64')});
  }
  const nodes = [other,mirror].map((root,i) => ({id:'n'+i,enabled:true,priority:2-i,type:'agent',projects:['data'],endpoints:{dual:root}}));
  const objects = new Map();
  function encode(planet = envelope(entry), revision = 2, change = () => {}) {
    paths.set(dir+'planet-data.json',planet);
    const groups = ['metadata','online-json','online-hd','online-standard','online-thumb'].map(id => {
      const prefix = id === 'metadata' ? 'planet-data.json' : id === 'online-json' ? 'json/' : id.replace('online-', 'images-') + '/';
      if (!Array.from(paths.keys()).some(p => p.startsWith(dir+prefix))) paths.set(dir+prefix+'index.json','{}');
      const rows = [...paths.keys()].filter(name => name.startsWith(dir+prefix)).sort().map(name => {
        const text = paths.get(name), sha256 = sha(text);
        objects.set(object(sha256),name);
        return {path:name.slice(dir.length),size:Buffer.byteLength(text),sha256};
      });
      const bytes = JSON.stringify(rows), hash = sha(bytes);
      paths.set('/api/v2/projects/data/index/'+hash+'.json', bytes);
      return {id, indexes:[{prefix:'',sha256:hash,size:Buffer.byteLength(bytes)}]};
    });
    const manifest = {...target,kind:'release',version:'data-6',revision:1,groups};
    const readyIds = groups.map(g=>g.id);
    change(manifest);
    const latest = {project:'data',version:manifest.version,revision:manifest.revision,
      path:'projects/data/releases/'+manifest.revision+'.json',sha256:sha(JSON.stringify(manifest))};
    paths.set('/api/v2/'+latest.path,envelope(manifest));
    paths.set(catalog,envelope({protocol:2,kind:'catalog',revision,nodes,projects:[{id:'data',enabled:true,latest}]}));
    for (const n of nodes) paths.set(n.endpoints.dual+ready, JSON.stringify({protocol:2,node:n.id,...latest,groups:readyIds}));
  }
  encode();
  const calls = [];
  const request = async (url,opts) => {
    calls.push(url);
    assert.equal(opts.redirect, 'manual');
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.headers, undefined);
    assert.ok(opts.signal);
    const root = [origin,mirror,other].find(r=>url.startsWith(r+'/'));
    assert.ok(root,url);
    const path = url.slice(root.length);
    const text = paths.get(url) ?? paths.get(objects.get(path) ?? path);
    if (text instanceof Error) throw text;
    return text ? new Response(text) : new Response(null,{status:404});
  };
  return { options:{request,key,planetKey:key,bootstrap:[origin]}, entry, paths, encode, envelope, calls, nodes };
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
  const {options, entry, paths, encode} = fixture({'extra.json':{}});
  const signed = await latest(options);
  assert.equal(signed.sequence, 6);
  await assert.rejects(readSnapshot(signed), /集合/);
  paths.set(dir+'json/manifest.json','{}');
  await assert.rejects(readSnapshot(signed), /校验失败/);
  const invalid = JSON.parse(paths.get(dir+'planet-data.json'));
  invalid.payload = Buffer.from('{}').toString('base64');
  encode(JSON.stringify(invalid));
  await assert.rejects(latest(options), /签名/);
  entry.schemaVersion='1.1.0'; encode();
  await assert.rejects(latest(options), /1.1.0/);
  entry.schemaVersion='1.2.0'; entry.schemaSha256=sha('unknown'); encode();
  await assert.rejects(latest(options), /规范/);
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

test('v2 分发签名、协议、持久化与回退保护', async () => {
  const {options,paths,encode,nodes,envelope}=fixture();
  const kv=memory();
  const load=async()=>latest({...options,...await directoryCache(kv,'.')});
  const {source}=await load();
  assert.deepEqual(source.online,[mirror,other]);
  const original=paths.get(catalog);
  paths.set(catalog,original.replace(/"key_id":"[^"]+"/,'"key_id":"wrong"'));
  await assert.rejects(load(), /公钥/);
  encode(undefined,1);
  await assert.rejects(load(),/回退/);
  paths.set(catalog,envelope({protocol:1,kind:'catalog',revision:3,nodes,projects:[]}));
  await assert.rejects(load(),/目录无效/);
  nodes[1].enabled=false;
  encode();
  await assert.rejects(load(),/冲突/);
  encode(undefined,3);
  assert.deepEqual((await load()).source.online,[other]);
});

test('发布通知仅接受 GitHub 事件中的精确版本、修订和摘要，已发布与过期通知不写 KV', async () => {
  const { options, calls } = fixture();
  const kv = memory();
  const payload = { ...target, version:'data-6', revision:1, sha256:sha('manifest') };
  const run = (client_payload, action = 'planet-data-ready') => dispatchEntry(kv, { action, client_payload }, options);
  for (const bad of [undefined, null, {}, {...payload, protocol:1}, {...payload, project:'toolbox'}, {...payload, version:'data-06'}, {...payload, version:'data-6;exit'},
    {...payload, version:'data-9007199254740992'}, {...payload, revision:'1'}, {...payload, revision:0},
    {...payload, sha256:'A'.repeat(64)}, {...payload, url:other}]) {
    await assert.rejects(run(bad), /无效的资料就绪通知/);
  }
  await assert.rejects(run(payload, 'other'), /无效的资料就绪通知/);
  assert.equal(kv.map.size, 0);
  const active = JSON.stringify({manifest:{releaseSequence:6}});
  kv.map.set(currentKey, active);
  for (const version of ['data-5','data-6']) assert.equal(await run({...payload,version}), undefined);
  assert.deepEqual([...kv.map], [[currentKey, active]]);
  assert.equal(calls.length, 0);
});

test('通知须匹配已验签的最新目标和 R2 就绪状态，其他镜像不能代替 R2 触发发布', async () => {
  const { options, nodes, paths, encode } = fixture();
  const kv = memory();
  const {version,revision,sha256} = JSON.parse(paths.get(other+ready));
  const run = changes => dispatchEntry(kv, {
    action:'planet-data-ready', repository:{}, sender:{}, client_payload:{...target,version,revision,sha256,...changes},
  }, options);
  assert.equal(await run({version:'data-5'}), undefined);
  for (const bad of [{version:'data-7'}, {revision:2}, {sha256:sha('other')}]) {
    await assert.rejects(run(bad), /通知与已验签/);
  }
  await assert.rejects(run(), /R2 尚未就绪/);
  nodes[0].id = 'xdata';
  encode();
  const status = paths.get(other+ready);
  paths.set(other+ready,status.replace(sha256,sha('other')));
  await assert.rejects(run(), /R2 尚未就绪/);
  assert.equal(kv.map.size, 0);
  paths.set(other+ready,status);
  const entry = await run();
  assert.equal(entry.sequence, 6);
  assert.deepEqual((await directoryCache(kv,'.')).previous, entry.source.state);
});

test('选择最高修订，不混用入口，拒绝同修订冲突和错误清单', async () => {
  const {options,paths,encode,nodes}=fixture();
  options.bootstrap.push(other);
  const keep=()=>paths.set(other+catalog,paths.get(catalog));
  keep();
  encode(undefined,3);
  assert.equal((await latest(options)).source.state.revision,3);
  keep();
  nodes[0].priority=9;
  encode(undefined,3);
  await assert.rejects(latest(options),/冲突/);
  options.bootstrap=[origin];
  paths.set(release,paths.get(catalog));
  await assert.rejects(latest(options),/清单/);
});

test('跳过过期状态，支持中心清单，同修订重试超时、截断及错误摘要', async () => {
  const {options,paths,calls}=fixture();
  const status=paths.get(mirror+ready);
  paths.set(mirror+ready,status.replace('"revision":1','"revision":0'));
  assert.deepEqual((await latest(options)).source.online,[other]);
  assert.ok(calls.includes(origin+release));
  paths.set(mirror+ready,status);
  const name=object(sha(paths.get(dir+'planet-data.json')));
  for (const failed of [new Error('timeout'),'short','x'.repeat(paths.get(dir+'planet-data.json').length)]) {
    calls.length=0;
    paths.set(mirror+name,failed);
    assert.equal((await latest(options)).sequence,6);
    assert.deepEqual(calls.slice(-2),[mirror+name,other+name]);
  }
  paths.set(other+name,'short');
  await assert.rejects(latest(options),/校验失败/);
});

test('迁移旧目录只继承业务序号，v2 项目修订独立防回退', async () => {
  const {options,encode} = fixture();
  const kv = memory(), key = 'planet:distributor:directory';
  const legacy = JSON.stringify({revision:11,ref:{version:'data-6',revision:5}});
  kv.put(key,legacy);
  const load = async () => latest({...options,...await directoryCache(kv,'.')});
  assert.equal((await load()).source.state.protocol,2);
  assert.equal(kv.get(key),legacy);
  assert.equal((await directoryCache(kv,'.')).previous.revision,2);
  await assert.rejects(latest({...options,previous:{ref:{version:'data-7'}}}),/项目版本回退/);
  encode(undefined,3,m=>{m.version='data-7';});
  await assert.rejects(load(),/项目修订/);
  encode(undefined,3,m=>{m.revision=2;});
  await load();
  encode(undefined,4,m=>{m.version='data-7';});
  await assert.rejects(load(),/项目修订/);
});

test('v2 文件索引按原始字节校验，拒绝错组、错误前缀、重复路径和跨协议清单', async () => {
  const {options,paths,encode} = fixture();
  const index = [...paths.keys()].find(p=>p.startsWith('/api/v2/projects/data/index/'));
  paths.set(index,paths.get(index).replace('planet','Planet'));
  await assert.rejects(latest(options),/索引校验/);
  for (const [change,reason] of [
    [m=>{m.protocol=1;},/清单/],
    [m=>{m.kind='history';},/清单/],
    [m=>m.groups.pop(),/缺少/],
    [m=>{m.groups[0].indexes[0].prefix='ff';},/文件描述/],
    [m=>{m.groups[1].indexes=m.groups[0].indexes;},/重复/],
    [m=>{[m.groups[0].id,m.groups[1].id]=[m.groups[1].id,m.groups[0].id];},/分发清单/],
    [m=>{m.groups[0].indexes.push({...m.groups[0].indexes[0],prefix:'a'});},/索引描述/],
  ]) {
    encode(undefined,2,change);
    await assert.rejects(latest(options),reason);
  }
});

test('v2 仅从绑定且就绪的资源组取对象，不降级到 v1', async () => {
  const {options,paths,nodes,encode,calls} = fixture();
  nodes[1].v2_groups = {data:['online-json']};
  encode();
  const status = JSON.parse(paths.get(other+ready));
  paths.set(other+ready,JSON.stringify({...status,groups:['metadata','online-standard','online-hd','online-thumb']}));
  const entry = await latest(options);
  assert.deepEqual(entry.source.online,[]);
  assert.ok(calls.at(-1).startsWith(other+'/v2/objects/'));
  await entry.source.download('json/manifest.json',65536);
  assert.ok(calls.at(-1).startsWith(mirror+'/v2/objects/'));
  for (const override of [{protocol:1},{node:'invalid'},{path:'projects/data/data-6/r1.json'},{groups:['metadata']}]) {
    paths.set(other+ready,JSON.stringify({...status,...override}));
    await assert.rejects(latest(options),/没有就绪/);
  }
  assert.ok(calls.every(url=>url.includes('/v2/')));
});

test('不跟随重定向，按 Retry-After 暂停限流节点，拒绝越界文件', async () => {
  const root='https://limited.pid.im';
  const redirect=async (_, opts) => {
    assert.equal(opts.redirect,'manual');
    return Response.redirect('https://example.org/');
  };
  await assert.rejects(getBytes(root,'a',1,redirect),/302/);
  await assert.rejects(getBytes(root,'b',1,async()=>new Response('ab')),/过大/);
  await assert.rejects(getBytes(root,'c',1,async()=>new Response(null,{status:429,headers:{'Retry-After':'60'}})),/429/);
  await assert.rejects(getBytes(root,'c',1,redirect),/限流/);
});

test('图片只取已验签的路径，跨镜像校验大小、摘要，隔离访客参数', async t => {
  const {options,paths,calls,encode}=fixture();
  const raw='webp', hash=sha(raw), path='4/'+hash+'.webp';
  const levels=['standard','thumb','hd'];
  for (const level of levels) paths.set(dir+'images-'+level+'/'+path,raw);
  encode();
  const entry=await latest(options);
  const images=imageIndex(entry.source,{files:{id:Object.fromEntries(levels.map(k=>[k,path]))}});
  const kv=memory();
  const manifest={releaseSequence:6,planetSchema:'1.2.0',hash:'0123456789',marketHash:sha('{}'),fileHashes:{}};
  await publish(kv,entry,{manifest,market:'{}',images});
  calls.length=0;
  t.mock.method(globalThis,'fetch',options.request);
  const next = {...JSON.parse(paths.get(other+ready)),version:'data-7',revision:2,
    path:'projects/data/releases/2.json',sha256:sha('next')};
  paths.set(other+ready,JSON.stringify(next));
  paths.set(mirror+ready,JSON.stringify({...next,node:'n1'}));
  await assert.rejects(latest(options),/没有就绪/);
  calls.length=0;
  for (const level of levels) {
    const name=object(hash);
    paths.delete(other+name);
    const url='/data/images/'+level+'/'+path;
    paths.set(mirror+name,'fake');
    assert.equal(await (await route(kv,url+'?token=a')).text(),raw);
    assert.equal(calls.at(-1),other+name);
    paths.set(other+name,'short');
    assert.equal((await route(kv,url)).status,503);
    const count=calls.length;
    assert.equal((await route(kv,url.replace(hash,sha('wrong')))).status,404);
    assert.equal(calls.length,count);
  }
  assert.ok(calls.every(url => url.endsWith(ready) || url.endsWith(object(hash))));
});

test('旧 KV 图片在镜像先升级期间可复用同一文件', async t => {
  const {options,paths,calls,encode,nodes} = fixture();
  nodes[0].enabled = false;
  const raw = 'webp', hash = sha(raw), path = '4/'+hash+'.webp';
  const levels = ['standard','thumb','hd'];
  for (const level of levels) paths.set(dir+'images-'+level+'/'+path,raw);
  encode();
  const entry = await latest(options);
  const images = imageIndex(entry.source,{files:{id:Object.fromEntries(levels.map(k=>[k,path]))}});
  const kv = memory();
  const manifest = {releaseSequence:6,planetSchema:'1.2.0',hash:'0123456789',marketHash:sha('{}'),fileHashes:{}};
  const status = mirror+'/status.json';
  delete images.routes.protocol;
  images.routes.ref.path = 'projects/data/data-6/r1.json';
  await publish(kv,entry,{manifest,market:'{}',images});
  const change = (data, id=nodes[1].id) => paths.set(status,JSON.stringify({id,projects:{data}}));
  const next = {project:'data',version:'data-7',revision:2,sha256:sha('seven'),path:'projects/data/data-7/r2.json'};
  const name = 'images-standard/'+path, oldFile = dir+name, newFile = '/projects/data/data-7/'+name;
  const url = '/data/images/standard/'+path;
  let now = Date.now();
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'fetch',options.request);
  change(images.routes.ref);
  assert.equal((await route(kv,url)).status,200);
  change(next);
  paths.delete(oldFile);
  paths.set(newFile,raw);
  calls.length = 0;
  assert.equal(await (await route(kv,url+'?url=https://example.org/')).text(),raw);
  assert.deepEqual(calls,[mirror+oldFile,status,mirror+newFile]);
  calls.length = 0;
  assert.equal((await route(kv,url)).status,200);
  assert.deepEqual(calls,[mirror+newFile]);
  // 新版删除旧图，节点保留旧目录时仍可按原路径读取。
  paths.delete(newFile);
  paths.set(oldFile,raw);
  assert.equal(await (await route(kv,url)).text(),raw);
  // 新版同名文件损坏时终止本镜像，不能用原目录掩盖校验失败。
  for (const bad of ['fake','abc','oversize']) {
    paths.set(newFile,bad);
    assert.equal((await route(kv,url)).status,503);
    assert.equal(calls.at(-1),mirror+newFile);
  }
  const ref = entry.source.state.ref;
  change({...ref,revision:2,path:'projects/data/data-6/r2.json',sha256:sha('two')});
  assert.equal(await (await route(kv,url)).text(),raw);
  now += 30001;
  for (const [target,id] of [[next,'other'], [{...next,project:'other'}], [{...next,revision:0}],
    [{...next,path:'https://example.org/file'}], [{...next,sha256:'bad'}], [{...ref,sha256:sha('conflict')}],
    [{...next,version:'data-5',path:'projects/data/data-5/r2.json'}],
    [{...next,version:'data-9007199254740992',path:'projects/data/data-9007199254740992/r2.json'}]]) {
    change(target,id);
    calls.length = 0;
    assert.equal((await route(kv,url)).status,503);
    assert.deepEqual(calls,[status]);
  }
  calls.length = 0;
  assert.equal((await route(kv,url.replace(hash,sha('unknown')))).status,404);
  assert.equal(calls.length,0);
});

test('本地签名样本走完 59 张表、整版分片、手账与市场校验', {skip: !existsSync(sample)}, async () => {
  const source=JSON.parse(readFileSync(sample));
  const {options,paths}=fixture(source);
  const entry=await latest(options);
  const data=await readSnapshot(entry);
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
  // 旧版分片保持不变，新版价格只写入家具索引，随所属版本一起切换。
  assert.equal(load('furnitureIndex').some(row => 'price' in row), false);
  const next = project({ ...entry, sequence: 9 }, data);
  const furniture = JSON.parse(next.contents.get(next.manifest.files.furnitureIndex));
  const prices = new Map(data['economy/item-values.json'].map(row => [row.itemId, row.valueField14]));
  for (const row of furniture) {
    assert.equal(row.price, prices.get(row.id));
    for (const mat of row.mats ?? []) assert.equal(mat.price, prices.get(mat.id));
  }
  assert.deepEqual(next.contents.get(m.files.appearanceIndex), bundle.contents.get(m.files.appearanceIndex));
  const previous = project({ ...entry, sequence: 11 }, data);
  const updated = project({ ...entry, sequence: 12 }, data);
  const groups = (bundle,key) => JSON.parse(bundle.contents.get(m.files[key]));
  assert.ok(!groups(previous,'cultivation').some(group => group.species === '矮牵牛'));
  assert.ok(!groups(previous,'gardening').flowerRecipes.some(group => group.species === '矮牵牛'));
  assert.equal(groups(updated,'cultivation').find(group => group.species === '矮牵牛').routes[0].goal.plantId,56050);
  assert.equal(groups(updated,'gardening').flowerRecipes.find(group => group.species === '矮牵牛').recipes.length,3);
  const metrics=load('home').homepageMetrics;
  assert.equal(metrics.reduce((n,x)=>n+x.total,0),2329);
  assert.equal(metrics.flatMap(r=>Object.values(JSON.parse(r.scores))).reduce((n,v)=>n+(Array.isArray(v)?v.at(-1):v),0),49479);
  assert.equal(load('searchIndex').length,5707);
  assert.equal((await marketData(kv,'consignment')).items.length,895);
  const market=await marketData(kv,'market');
  assert.equal(market.crops.crops.length,13);
  assert.deepEqual(await (await route(kv,m.releaseBase+'/data/market/catalog.json')).json(),market);
  paths.set(dir+'json/assets/images.json','{}');
  await assert.rejects(readSnapshot(entry),/校验失败/);
});

test('1.3 签名资料中的菜谱进阶同步到整表及精简索引，不能混用旧规范', {skip: !existsSync(sample)}, async () => {
  const source = JSON.parse(readFileSync(sample));
  source['assets/images.json'].schemaVersion = '1.3.0';
  const recipes = source['cooking/recipes.json'];
  const egg = recipes.find(r => r.id === 2110091);
  egg.advanceRecipeId = 2110052;
  const { options, entry, encode } = fixture(source, '1.3.0');
  const signed = await latest(options);
  const data = await readSnapshot(signed);
  const { project } = await import('./planet/project.mjs');
  const bundle = project(signed, data);
  const kv = memory();
  await publish(kv, signed, bundle);
  const m = await (await route(kv, '/data/manifest.json')).json();
  assert.equal(m.planetSchema, '1.3.0');
  for (const file of [m.files.cooking, m.files.cookingIndex]) {
    const { recipes } = await (await route(kv, m.basePath + '/' + file)).json();
    assert.equal(recipes.find(r => r.id === egg.id).advanceRecipeId, 2110052);
    assert.ok(recipes.every(r => r.id === egg.id || r.advanceRecipeId === null));
  }
  entry.schemaSha256 = schemaHash;
  encode();
  await assert.rejects(latest(options), /规范/);
});

test('1.4 客户端专题、唤舟商品和道路解锁经签名读取，拒绝历史专题混入', {skip: !existsSync(sample)}, async () => {
  const version = '1.4.0';
  const source = JSON.parse(readFileSync(sample));
  source['assets/images.json'].schemaVersion = version;
  for (const name of ['activities/souvenirs', 'world/luca', 'world/homes', 'items/hair', 'economy/voyage']) {
    const data = source[name + '.json'];
    data.source = 'client';
    delete data.sourceRevision;
  }
  for (const level of source['world/luca.json'].levels) {
    for (const unlock of level.unlocks) unlock.description = '本次解锁说明';
  }
  for (const offer of source['economy/voyage-offers.json'].offers) {
    offer.name = '当前商品名';
    offer.memberId = null;
  }
  source['items/ground-designs.json'][0].itemId = 999991;
  const signed = await latest(fixture(source, version).options);
  const data = await readSnapshot(signed);
  const { project } = await import('./planet/project.mjs');
  const bundle = project(signed, data);
  const read = key => JSON.parse(bundle.contents.get(key + '.json'));
  assert.equal(bundle.manifest.planetSchema, version);
  assert.equal(read('field/luca').levels[0].unlocks[0].description, '本次解锁说明');
  assert.equal(read('field/voyage').pools[0].offers[0].name, '当前商品名');
  assert.equal(read('ground-designs')[0].itemId, 999991);
  assert.ok(read('cooking').recipes.every(row => row.advanceRecipeId === null));
  source['world/luca.json'].source = 'supplement';
  const bad = await latest(fixture(source, version).options);
  await assert.rejects(readSnapshot(bad));
});
