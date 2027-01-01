import test from 'node:test';
import { nodes, textOf, uiHarness } from './uiHarness';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findSpine, isSpineJpeg, serveSpine } from '../server/bookSpine';
import { isbn13 } from '../src/lib/isbn';
import { bindingFor, bookcaseRows } from '../src/lib/readingShelf';

const isbn = '9791139706697';
const jpeg = readFileSync('public/assets/spines/' + isbn + '.jpg');
const meta = '<meta property="books:isbn" content="' + isbn + '" />';
const aladin = meta + '<a onclick="f.action=\'/shop/book/wbookspine_down.aspx?itemid=298726053\';">책등 받기</a>';
const image = (body: Buffer) => new Response(new Uint8Array(body),{headers:{'content-type':'image/jpeg'}});
const html = (body: string) => new Response(body,{headers:{'content-type':'text/html; charset=utf-8'}});

test('catalogue lookups accept only valid book numbers, including older ISBN-10',async t=>{
  assert.equal(isbn13('89-349-3960-5'),'9788934939603');
  assert.equal(isbn13('080442957X'),'9780804429573');
  assert.equal(isbn13('979-11-397-0669-7'),isbn);
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old});
  let count = 0;
  globalThis.fetch = async () => {count++;return html('')};
  for(const invalid of ['','9791139706698','8934939604','0000000000000','https://store.example/']) {
    assert.equal(isbn13(invalid),'');
    assert.equal(await findSpine(invalid),null);
  }
  assert.equal(count,0);
});

test('both requested alternate printings and Franklin are tall local JPEGs',()=>{
  for (const id of [isbn,'9791164453115','9788937834790']) {
    assert.ok(isSpineJpeg(readFileSync('public/assets/spines/' + id + '.jpg')));
  }
  const placeholder=Buffer.from([255,216,255,192,0,8,8,2,88,1,164,3]);
  assert.ok(!isSpineJpeg(placeholder));
  assert.ok(!isSpineJpeg(jpeg.subarray(0,15)));
});

test('matching Aladin result loads the published spine and never sends credentials to the store',async t=>{
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old});
  const requests:string[]=[];
  globalThis.fetch=async(url,options)=>{
    requests.push(String(url));
    assert.equal(options?.headers,undefined);
    return options?.method==='POST' ? image(jpeg) : html(aladin);
  };
  assert.deepEqual(await findSpine(isbn),jpeg);
  assert.deepEqual(requests,['https://www.aladin.co.kr/shop/wproduct.aspx?ISBN='+isbn,
    'https://www.aladin.co.kr/shop/book/wbookspine_down.aspx?itemid=298726053']);
});

test('rejects mismatched ISBN, tries the second store, and falls back on missing or invalid images',async t=>{
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old});
  let match=true;
  let valid=true;
  const paths:string[]=[];
  globalThis.fetch=async(url)=>{
    const path=String(url);
    paths.push(path);
    if(path.includes('aladin.co.kr'))return html(aladin.replace(isbn,'9788934939603'));
    if(path.includes('search?'))return html('<li class="" data-goods-no="111123903">');
    if(path.includes('/product/goods/'))return html(match?meta:'');
    return image(valid?jpeg:Buffer.from('no photo'));
  };
  assert.deepEqual(await findSpine(isbn),jpeg);
  assert.equal(paths.at(-1),'https://image.yes24.com/goods/111123903/SIDE/XL');
  assert.ok(!paths.some(p=>p.includes('wbookspine_down')));
  valid=false;
  assert.equal(await findSpine(isbn),null);
  match=false;
  assert.equal(await findSpine(isbn),null);
  assert.ok(paths.at(-1)?.includes('/product/goods/'));
  globalThis.fetch=async()=>{throw new Error('offline')};
  assert.equal(await findSpine(isbn),null);
});

test('lookup route rejects unauthenticated and malformed calls',async()=>{
  for(const [method,code,expected] of [['GET',isbn,401],['GET','invalid',400],['POST',isbn,405]] as const){
    let status=0;
    const res={setHeader(){},writeHead(value:number){status=value;return this;},end(){}};
    await serveSpine({method, url:'/api/spine?isbn='+code, headers:{}} as any,res as any,'local');
    assert.equal(status,expected);
  }
});

test('both shelves use the measured proportion of a newly loaded spine',()=>{
  const book={id:'new',title:'임시 제목',author:'작가',createdAt:'2027',status:'planned' as const,spaceId:'local'};
  const binding=bindingFor(book,.16);
  assert.equal(binding.thickness,binding.height*.16);
  assert.equal(bookcaseRows([{book,quotes:[]}],30,{new:.16}).rows[0].used,binding.thickness);
});

test('new books use the authenticated ISBN lookup after a broken manual image and preserve text on failure', async t=>{
  const h = await uiHarness('src/components/shelf/Spine.tsx','Spine');
  const old = globalThis.fetch;
  t.after(async()=>{globalThis.fetch=old; h.unmount(); await h.cleanup()});
  const book = {id:'novel',title:'새 책',author:'새 작가',isbn:'9780804429573',spineImage:'https://example.invalid/my-spine.jpg'};
  const measured:number[]=[];
  const render = ()=>h.render(h.Component,{book,measure:(_id:string,ratio:number)=>measured.push(ratio)});
  const picture = () => nodes(render()).find(n=>n.type==='img');
  const requests:string[]=[];
  globalThis.fetch = async (url,options)=>{
    requests.push(String(url));
    assert.deepEqual(options?.headers,{Authorization:'Bearer test-token'});
    return image(jpeg);
  };
  const tree = render();
  tree.props.ref.current={};
  h.flushEffects();
  assert.equal(picture().props.src,book.spineImage);
  assert.equal(requests.length,0);
  picture().props.onError();
  assert.equal(picture(),undefined);
  h.flushEffects();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,['/api/spine?isbn=9780804429573']);
  assert.match(picture().props.src,/^blob:/);
  picture().props.onLoad({currentTarget:{naturalWidth:73,naturalHeight:1000,style:{}}});
  assert.deepEqual(measured,[.073]);
  picture().props.onError();
  assert.equal(picture(),undefined);
  assert.match(textOf(render()),/새 책/);
});
