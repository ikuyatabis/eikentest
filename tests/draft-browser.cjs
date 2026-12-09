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
  let page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(String(e)));
  const open=async()=>{await page.goto(url);await page.locator("#clearDraft").waitFor();await page.locator("#clearDraftTop").waitFor();
    const layout=await page.evaluate(()=>{
      const top=document.querySelector(".lab-draft-top-card"),button=document.getElementById("clearDraftTop");
      return {first:[...top.parentElement.children].filter(e=>e.matches(".panel"))[0]===top,label:button.textContent,weight:getComputedStyle(button).fontWeight,count:document.querySelectorAll("#clearDraftTop").length,hints:top.querySelectorAll(".lab-draft-hint").length,align:getComputedStyle(button.parentElement).justifyContent};
    });
    assert.deepEqual(layout,{first:true,label:"入力内容をクリアする",weight:"400",count:1,hints:0,align:"center"});
  };
  const reload=async()=>{await page.reload();await page.locator("#clearDraft").waitFor();};
  const check=(n,v)=>page.locator('input[name="'+n+'"][value="'+v+'"]').check();
  const checked=async(n,v)=>assert(await page.locator('input[name="'+n+'"][value="'+v+'"]').isChecked(),n);
  const fill=(id,v)=>page.locator("#"+id).fill(v);
  const val=async(id,v)=>assert.equal(await page.locator("#"+id).inputValue(),v,id);
  const clear=async(accept,top=false)=>{page.once("dialog",d=>accept?d.accept():d.dismiss());await page.locator(top?"#clearDraftTop":"#clearDraft").click();};
  const checkDraftLayout=async(compact)=>{
    const layout=await page.evaluate(()=>{
      const button=document.getElementById("clearDraft"),hint=button.closest(".lab-draft-actions").querySelector(".lab-draft-hint");
      const style=e=>{const s=getComputedStyle(e);return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight]};
      const message=document.getElementById("feedback")||document.getElementById("actionMessage");
      return {button:style(button),hint:style(hint),padding:getComputedStyle(button).paddingBottom,
        panelPadding:button.closest('.panel')?getComputedStyle(button.closest('.panel')).paddingBottom:null,
        margin:message&&message.textContent===""?[getComputedStyle(message).marginTop,getComputedStyle(message).marginBottom]:null};
    });
    assert.deepEqual(layout.button.filter((_,i)=>i!==2),layout.hint.filter((_,i)=>i!==2),"Clear button and save hint typography except weight");
    assert.equal(layout.button[2],"700","Bold clear button");
    assert.equal(layout.padding,compact?"4px":"8px","Clear button padding");
    if(compact)assert.equal(layout.panelPadding,"14px","Compact panel bottom padding");
    if(compact&&layout.margin)assert.deepEqual(layout.margin,["0px","0px"],"No blank feedback margin");
  };
  await open();await checkDraftLayout(true);
  await check("grade","g2");await check("kind","summary");
  await fill("source","Original source.");await fill("instructions","指定語数");await fill("answer","My summary.");await check("outputFormat","both");
  await reload();await checked("grade","g2");await checked("kind","summary");await checked("outputFormat","both");
  await val("source","Original source.");await val("instructions","指定語数");await val("answer","My summary.");
  await clear(false,true);await val("answer","My summary.");
  await clear(true,true);await reload();await val("source","");await val("instructions","");await val("answer","");await checked("grade","g2");await checked("kind","summary");await checked("outputFormat","both");

  await fill("answer","New draft.");await clear(true);await reload();await val("answer","");
  assert.deepEqual(errors,[]);
  console.log("Standalone draft persistence "+engine+": PASS");
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e.stack||String(e));process.exitCode=1;});
