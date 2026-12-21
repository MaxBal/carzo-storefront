import assert from 'node:assert/strict';
import { it } from 'node:test';
import { cape } from './fixtures/commerce';
import { DEFAULT_CONTENT_SOURCE } from '../lib/content/default-source';

it('refreshes stale cached logo prices only when needed and still rejects a persistent live mismatch', async () => {
  const Module=require('node:module'), previous=Module._load;
  const product=structuredClone(cape);
  Object.assign(product,{slug:'seat-back-protector-4-0',productType:'seat-back-protector',layoutKey:'seat-back-protector'});
  product.variants[0].price=849; product.variants[0].sku='SP4.0';
  const source={...DEFAULT_CONTENT_SOURCE,brands:DEFAULT_CONTENT_SOURCE.brands.filter(b=>['none','audi'].includes(b.id)).map(b=>({...b,price:b.id==='none'?0:290}))};
  let freshReads=0, productReads=0;
  Module._load=function(path:string,...args:unknown[]) {
    if(path==='@/lib/data/content')return {getContentSource:async()=>source};
    if(path==='@/lib/data/catalog')return {loadCatalogData:async(options:unknown)=>{
      assert.deepEqual(options,{cache:'no-store'});freshReads++;
      return {brands:source.brands.map(b=>({...b,price:b.id==='none'?0:299}))};
    }};
    if(path==='./supabase')return {loadCommerceProductBySlug:async()=>{productReads++;return product;}};
    return previous.call(this,path,...args);
  };
  try {
    delete require.cache[require.resolve('../lib/data/products/seat-back-protector-page')];
    const {loadSeatBackProtectorPage}=require('../lib/data/products/seat-back-protector-page');
    let page=await loadSeatBackProtectorPage(product.slug,{});
    assert.equal(freshReads,0);assert.equal(productReads,1);assert.equal(page.offer.price,849);
    product.optionGroups[0].choices[0].priceExtra=299;productReads=0;
    page=await loadSeatBackProtectorPage(product.slug,{});
    assert.equal(freshReads,1);assert.equal(productReads,2);
    assert.equal(page.content.brands.find((b:{id:string})=>b.id==='audi').price,299);
    assert.equal(source.brands.find(b=>b.id==='audi')?.price,290,'cached source is not mutated');
    product.optionGroups[0].choices[0].priceExtra=300;
    await assert.rejects(loadSeatBackProtectorPage(product.slug,{}),/commerce configuration is incomplete/);
  } finally {Module._load=previous;}
});
