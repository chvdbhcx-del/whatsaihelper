const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
for (const dark of [false,true]) {
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,colorScheme:dark?'dark':'light'});
const p=await ctx.newPage(); p.on('pageerror',e=>console.log('ERR',e.message)); p.on('console',m=>console.log('LOG',m.text()));
await p.addInitScript(()=>localStorage.setItem('hv.repeat.v1',JSON.stringify({settings:{enabled:true,enabledAt:0,delayHours:24,mode:'same',customText:'Здравствуйте! Напомню о своём сообщении выше 🙂',nightHold:false,nightFrom:21,nightTo:9,dailyLimit:30},old:{},done:{},mine:{},daily:{date:'',count:0},journal:[]})));
await p.goto('file://'+require('path').join(__dirname,'mock.html'));
await p.evaluate(()=>window.__hvRepeat.scan({dry:true})); await p.waitForTimeout(300);
const sfx=dark?'dark':'light';
await p.screenshot({path:`${__dirname}/out/1-list-${sfx}.png`});
await p.click('.hv-fab'); await p.waitForTimeout(200); await p.screenshot({path:`${__dirname}/out/2-settings-${sfx}.png`});
await p.click('[data-tab=waiting]'); await p.waitForTimeout(200); await p.screenshot({path:`${__dirname}/out/3-waiting-${sfx}.png`});
await p.click('[data-act=close]');
await p.click('text=Марина Л.'); await p.waitForTimeout(300); await p.screenshot({path:`${__dirname}/out/4-chat-${sfx}.png`});
await p.click('.hv-back'); await p.waitForTimeout(300);
console.log('back ok:', await p.evaluate(()=>!document.getElementById('main')));
// реальная проверка отправки: Ирина просрочена? сдвигаем её сообщение на 25 ч назад
await p.evaluate(()=>{ const c=window.require('WAWebCollections').Chat.getModelsArray()[0]; c._arr[0].t-=2*3600; });
await p.evaluate(()=>window.__hvRepeat.scan()); await p.waitForTimeout(300);
console.log('forwards:', JSON.stringify(await p.evaluate(()=>window.__forwards)), 'waiting:', await p.evaluate(()=>window.__hvRepeat.waiting().length));
await p.click('.hv-fab'); await p.click('[data-tab=journal]'); await p.waitForTimeout(200); await p.screenshot({path:`${__dirname}/out/5-journal-${sfx}.png`});
await ctx.close();}
await b.close();})();
