import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { reservedRoutes, resolveLegacyPath, stage3Routes, toLegacyUrl } from "../apps/uni/src/shared/routes.ts";
import { searchWiki } from "../apps/uni/src/shared/search.ts";

test("阶段 3A 旧地址与 uni 页面双向匹配，保留查询参数和锚点", () => {
  const cases = [
    ["/", "/pages/index/index"], ["/404.html", "/pages/errors/not-found"],
    ["/creatures/", "/pages/creatures/index"], ["/creatures/41001/", "/pages/creatures/detail?id=41001"],
    ["/cooking/", "/pages/cooking/index"], ["/cooking/2110024/", "/pages/cooking/detail?id=2110024"],
    ["/neighbors/", "/pages/neighbors/index"], ["/neighbors/1009/", "/pages/neighbors/detail?id=1009"],
    ...["furniture", "appearance"].flatMap(kind => [
      [`/${kind}/`, `/pages/${kind}/index`],
      [`/${kind}/page/2/`, `/pages/${kind}/index?page=2`],
      [`/${kind}/page/all/`, `/pages/${kind}/index?page=all`],
      [`/${kind}/sets/`, `/pages/${kind}/sets`],
      [`/${kind}/sets/44/`, `/pages/${kind}/set-detail?id=44`],
    ]),
  ];
  for (const [web, uni] of cases) {
    for (const [params, hash] of [["", ""], ["q=%E7%81%AF+test&focus=1200&tag=a&tag=b", "#item-1200"]]) {
      const oldUrl = web + (params ? "?" + params : "") + hash;
      const uniUrl = uni + (params ? (uni.includes("?") ? "&" : "?") + params : "") + hash;
      assert.equal(resolveLegacyPath(oldUrl), uniUrl);
      assert.equal(toLegacyUrl(uniUrl), oldUrl);
    }
  }
  assert.equal(toLegacyUrl("/pages/furniture/index?page=nope"), "/furniture/?page=nope");
  assert.equal(resolveLegacyPath("/furniture/page/nope/"), undefined);
  assert.equal(resolveLegacyPath("/neighbors/1009x/"), undefined);
  assert.equal(resolveLegacyPath("/appearance/sets/44/nope"), undefined);
  assert.equal(toLegacyUrl("/pages/cooking/detail"), undefined);
  assert.equal(resolveLegacyPath("/furniture/?page=2&focus=1160#item-1160"), "/pages/furniture/index?page=2&focus=1160#item-1160");
});

test("阶段 3A 页面注册齐全，后续专题支持旧地址直达", () => {
  const { pages } = JSON.parse(readFileSync("apps/uni/src/pages.json", "utf8").replace(/^\uFEFF/, ""));
  assert.equal(pages[0].path, "pages/index/index");
  for (const { uni } of stage3Routes) assert.ok(pages.some(({ path }) => "/" + path === uni), uni);
  for (const { web, uni } of reservedRoutes) {
    assert.equal(resolveLegacyPath(web + "?q=1#entry"), uni + "?q=1#entry");
    assert.equal(toLegacyUrl(uni + "?q=1#entry"), web + "?q=1#entry");
  }
});

test("全站搜索可混合名称、英文、拼音、ID 和展示编号", () => {
  const koi = { id: 41001, name: "三色锦鲤", py: "ssjl sansejinli", en: "Calico Koi", displayNumber: 1 };
  const duplicate = { id: 410010, name: "其他锦鲤", py: "qtjl qitajinli", en: "Koi", displayNumber: 10 };
  for (const query of ["三色", "calico koi", "Calico 41001", "三色 001", "ss jl", "sansejinli", "id：41001", "#001"]) {
    assert.deepEqual(searchWiki([duplicate, koi], query), [koi], query);
  }
});
