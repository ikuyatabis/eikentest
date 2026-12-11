"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const engine=process.argv[2]||"chromium",pw=require("playwright");
const root=path.resolve(__dirname,"..");
(async()=>{
 const server=http.createServer((req,res)=>{
   try{
     const url=new URL(req.url,"http://localhost");
     let p=path.resolve(root,"."+decodeURIComponent(url.pathname));if(p!==root&&!p.startsWith(root+path.sep)){res.writeHead(403).end();return;}
     if(fs.statSync(p).isDirectory())p=path.join(p,"index.html");
     const type=({".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json",".css":"text/css; charset=utf-8",".png":"image/png"})[path.extname(p)]||"application/octet-stream";
     res.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"});res.end(fs.readFileSync(p));
   }catch(_){res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const url="http://127.0.0.1:"+server.address().port+"/";
 const browser=await pw[engine].launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:820,height:1180}});
  await context.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/,r=>r.abort());
  const key="shibata-lab:draft:v1:eiken";
  const mainDraft=JSON.stringify({fields:{values:{answer:"Do not touch the production draft.",topic:"Production topic."},choices:{grade:"g2",kind:"summary",outputFormat:"both"}},extra:null});
  const seed=await context.newPage();
  await seed.goto(url+"?seed=1");
  await seed.evaluate(({key,mainDraft})=>localStorage.setItem(key,mainDraft),{key,mainDraft});
  await seed.close();
  await context.addInitScript(()=>{
    const calls=[];
    window.__draftStorageCalls=calls;
    for(const method of ["getItem","setItem","removeItem","clear"]){
      const original=Storage.prototype[method];
      Storage.prototype[method]=function(...args){
        if(this===window.localStorage||this===window.sessionStorage)calls.push([method,...args]);
        return original.apply(this,args);
      };
    }
  });
  const errors=[],requests=[];
  const setup=async()=>{
    const page=await context.newPage();
    page.on("pageerror",e=>errors.push(String(e)));
    page.on("request",r=>{if(/draft-storage\.js(?:\?|$)/.test(r.url()))requests.push(r.url());});
    await page.goto(url);
    await page.locator("#answer").waitFor();
    return page;
  };
  const verifyClean=async page=>{
    assert.equal(await page.locator("#answer").inputValue(),"");
    assert.equal(await page.locator("#topic").inputValue(),"");
    assert.equal(await page.locator("#source").inputValue(),"");
    assert.equal(await page.locator("#instructions").inputValue(),"");
    for(const [name,value] of [["grade","p1"],["kind","essay"],["outputFormat","screen"]]){
      assert(await page.locator('input[name="'+name+'"][value="'+value+'"]').isChecked(),name);
    }
    assert.equal(await page.locator("#clearDraft,#clearDraftTop,.lab-draft-hint,.lab-draft-top-card").count(),0);
    assert.equal(await page.evaluate(()=>typeof window.LabDraft),"undefined");
  };
  const page=await setup();
  await verifyClean(page);
  await page.locator('input[name="grade"][value="g2"]').check();
  await page.locator('input[name="kind"][value="summary"]').check();
  await page.locator("#source").fill("Original source.");
  await page.locator("#instructions").fill("指定語数");
  await page.locator("#answer").fill("My summary.");
  await page.locator('input[name="outputFormat"][value="both"]').check();
  await page.evaluate(()=>{
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
  });
  assert.deepEqual(await page.evaluate(()=>window.__draftStorageCalls),[]);
  // A fresh tab has no browser form restoration and must not restore a lab draft.
  const next=await setup();
  await verifyClean(next);
  assert.deepEqual(await next.evaluate(()=>window.__draftStorageCalls),[]);
  // Verify the original localStorage value byte-for-byte after interaction and navigation.
  await page.reload();
  assert.deepEqual(await page.evaluate(()=>window.__draftStorageCalls),[]);
  assert.equal(await next.evaluate(key=>localStorage.getItem(key),key),mainDraft);
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  console.log("Standalone no-draft isolation "+engine+": PASS");
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e.stack||String(e));process.exitCode=1;});
