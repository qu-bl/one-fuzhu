import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url);
const c=JSON.parse(fs.readFileSync(new URL('contract.json',root)));
const context=vm.createContext({});vm.runInContext(c.inspection.program,context);
const inspect=input=>JSON.parse(context.__quInspect(input,c));
const minimal=JSON.parse(fs.readFileSync(new URL('fixtures/valid/minimal.json',root)));
for(const name of fs.readdirSync(new URL('fixtures/valid/',root))) {
 const source=fs.readFileSync(new URL('fixtures/valid/'+name,root),'utf8');
 const result=inspect({kind:'manifest',source});
 assert.deepEqual(result.errors,[],name);
 console.log(name,'PASS');
}
assert.deepEqual(inspect({kind:'applicationScript',source:'/** @id Demo */\ndefineQuScript({onStart(){}});'}).errors,[]);
assert.ok(inspect({kind:'applicationScript',source:'/** @id Demo */\n// defineQuScript({})'}).errors.length);
assert.ok(inspect({kind:'applicationScript',source:'/** @id Demo */\ndefineQuScript({onStart(});'}).errors.length);
const errors=inspect({kind:'manifest',source:JSON.stringify({...minimal,id:'bad',name:'',license:{copyright:'',text:''}})}).errors;
assert.ok(errors.length>=4,JSON.stringify(errors));
assert.equal(inspect({kind:'package',source:'',script:'',hasRive:false,hasPreview:false}).waiting.length,3);
for (const preview of ['preview.avif','preview.webp']) {
 const source=JSON.stringify({...minimal,preview});
 assert.deepEqual(inspect({kind:'manifest',source}).errors,[]);
 const draft=inspect({kind:'package',source,script:'',hasRive:true,hasPreview:false});
 if(preview==='preview.avif')assert.deepEqual(draft.errors,[]);
 else assert.ok(draft.errors.some(error=>error.includes('preview.avif')));
 assert.deepEqual(draft.waiting,['等待 preview.avif']);
}
for (const preview of ['preview.png','../preview.avif','https://example.com/preview.avif']) {
 assert.ok(inspect({kind:'manifest',source:JSON.stringify({...minimal,preview})}).errors.length);
}
assert.equal(c.manifest.validation.preview.requiredForRuntime,false);
assert.equal(c.manifest.validation.preview.decodeFailureBlocksRuntime,false);
assert.ok(!c.manifest.validation.packageFiles.required.some(name=>name.startsWith('preview.')));
assert.equal(c.manifest.validation.preview.fallbackToLegacyPreview,false);
assert.equal(c.manifest.validation.preview.displayFile,'preview.avif');
console.log('PASS AVIF-only authoring/display, old WebP runtime acceptance and presentation-only policy');
console.log('PASS shared inspector entry, syntax, multiple errors, waiting state');

for(const name of fs.readdirSync(new URL('fixtures/invalid/',root))) {
 const result=inspect({kind:'manifest',source:fs.readFileSync(new URL('fixtures/invalid/'+name,root),'utf8')});
 assert.ok(result.errors.length>0,`invalid fixture accepted: ${name}`);
}
assert.ok(inspect({kind:'manifest',source:JSON.stringify({...minimal,privatePlatformField:true})}).warnings.length>0);
assert.equal(inspect({kind:'manifest',source:JSON.stringify({...minimal,privatePlatformField:true})}).errors.length,0);
console.log('PASS all invalid fixtures and nonblocking platform warnings');
const examples=JSON.parse(fs.readFileSync(new URL('../../../ai-rules/examples.json',import.meta.url)));
const app=examples.examples.applicationScript.applicationJavaScript;
assert.deepEqual(inspect({kind:'applicationScript',source:app}).errors,[], 'published application example');
assert.deepEqual(inspect({kind:'applicationScript',source:'/** @id ObserveDemo\n * @observe device.*\n */\ndefineQuScript({});'}).metadata.observedValues,['device.*']);
console.log('PASS published application example and wildcard observation');

const {testApplicationScript}=await import('./application-script.test.mjs');
testApplicationScript(inspect);

// Import/export and runtime UI now use this same checker, including normalized output.
const node={id:'value',type:'input',label:'数值',inputMode:'number',bindings:{value:{path:'app.demo.value',type:'number',default:0}}};
const mounted={id:'panel',slot:'scriptUi',presentation:'inline',components:[node]};
let result=inspect({kind:'ui',sets:mounted});
assert.deepEqual(result.errors,[]);
assert.equal(result.uiSets[0].presentation,c.ui.validation.mountedPresentation);
assert.equal(result.uiSets[0].title,'');
assert.equal(result.uiSets[0].components[0].description,'');
const missing=structuredClone(mounted);delete missing.components[0].bindings;
assert.ok(inspect({kind:'ui',sets:missing}).errors.some(x=>x.includes('.bindings')));
assert.ok(inspect({kind:'ui',sets:[]}).errors.length);
const defaults={id:'status',slot:'dialog',presentation:'dialog',components:[{id:'statusDialog',type:'group',label:'状态',layout:'column',children:[{id:'text',type:'text',label:'状态',bindings:{text:{path:'app.status',fallback:'就绪'}}}]}]};
result=inspect({kind:'ui',sets:defaults});
assert.deepEqual(result.errors,[]);
assert.equal(result.uiSets[0].presentation,c.ui.validation.dialogPresentation);
assert.equal(result.uiSets[0].components[0].children[0].text,'就绪');
const tooMany={id:'many',slot:'scriptUi',presentation:'inline',components:[{id:'group',type:'group',label:'组',layout:'column',children:Array.from({length:c.ui.validation.limits.childrenMax+1},(_,i)=>({id:'item'+i,type:'spacer',label:'占位'}))}]};
assert.ok(inspect({kind:'ui',sets:tooMany}).errors.some(x=>x.includes('.children')));
const extra=structuredClone(mounted);extra.components[0].vendorField=true;
result=inspect({kind:'ui',sets:extra});assert.deepEqual(result.errors,[]);assert.ok(result.warnings.length);
const badAudio=structuredClone(minimal);badAudio.assets.audio=[{id:'sound',file:'assets/../escape.mp3',usage:'effect',volume:1,loop:false}];
assert.ok(inspect({kind:'manifest',source:JSON.stringify(badAudio)}).errors.some(x=>x.includes('.file')));
const absent=structuredClone(minimal);absent.capabilities.observe=['device.vendorSensor.value'];
for(const platform of ['android','harmony','ios','macos']) {
 result=inspect({kind:'manifest',source:JSON.stringify(absent),platform});
 assert.deepEqual(result.errors,[]);assert.ok(result.warnings.length);
}
console.log('PASS runtime UI normalization, required bindings, limits, paths and platform warnings');

const templateScript=c.templates.applicationScript.replace('{{identity}}','TemplateSmoke');
const templateResult=inspect({kind:'applicationScript',source:templateScript});
assert.deepEqual(templateResult.errors,[]);
assert.equal(templateResult.metadata.identity,'TemplateSmoke');
assert.deepEqual(templateResult.metadata.observedValues,[]);
assert.deepEqual(inspect({kind:'manifest',source:c.templates.packageManifest}).errors,[]);
assert.deepEqual(inspect({kind:'packageScript',source:c.templates.packageScript}).errors,[]);
assert.deepEqual(inspect({kind:'package',source:c.templates.packageManifest,script:c.templates.packageScript,hasRive:true,hasPreview:true}).errors,[]);
console.log('PASS cloud creation templates and empty default subscriptions');

// Package files and application runtime resource tokens belong to different contexts.
const resourceChoice={id:'file',type:'choice',label:'文件',description:'选择文件',
  bindings:{value:{path:'ui.file',type:'resource',default:''}},
  options:[{label:'已选择的文件',resource:'qjres://script-owner/file-id'}]};
const appResourceSet={id:'files',slot:'scriptUi',presentation:'inline',components:[resourceChoice]};
assert.deepEqual(inspect({kind:'ui',sets:appResourceSet,context:'applicationScript'}).errors,[]);
const pkgResourceSet={id:'files',title:'文件',presentation: 'inline',components:[resourceChoice]};
assert.ok(inspect({kind:'ui',sets:pkgResourceSet,context:'resourcePackage'}).errors.some(x=>x.includes('.resource')));
const localResourceSet=structuredClone(pkgResourceSet);
localResourceSet.components[0].options[0].resource='assets/file.txt';
assert.deepEqual(inspect({kind:'ui',sets:localResourceSet,context:'resourcePackage'}).errors,[]);
// Entries and annotations remain specific to their own script kinds.
assert.deepEqual(inspect({kind:'packageScript',source:'defineResourcePackage({});'}).errors,[]);
assert.ok(inspect({kind:'applicationScript',source:'defineResourcePackage({});'}).errors.length);
assert.ok(inspect({kind:'packageScript',source:'/** @id Demo */\ndefineQuScript({});'}).errors.length);
// Application UI can omit the package set title, but must have a mounting slot.
assert.deepEqual(inspect({kind:'ui',sets:{id:'plain',slot:'scriptUi',presentation:'inline',components:[{id:'t',type:'text',label:'文字'}]}}).errors,[]);
assert.ok(inspect({kind:'ui',context:'resourcePackage',sets:{id:'plain',presentation: 'inline',components:[{id:'t',type:'text',label:'文字'}]}}).errors.length);
assert.ok(inspect({kind:'ui',sets:pkgResourceSet,context:'applicationScript'}).errors.some(x=>x.includes('.slot')));
console.log('PASS context boundaries: resource paths, entry points, annotations, UI requirements');

for(const type of ['string','enum','list','resource']) {
 const choice={id:'select',type:'choice',label:'选择',bindings:{value:{path:'app.select',type,default:type==='list'?[]:''}}};
 const check=item=>inspect({kind:'ui',sets:{id:'panel',slot:'scriptUi',presentation:'inline',components:[item]}});
 const field=c.ui.validation.valueSemantics.choiceOptionFieldByValueType[type];
 for(const dynamic of [false,true]) {
  const item=structuredClone(choice);
  const options=[{label:'缺少值'}];
  if(dynamic)item.bindings.options={path:'app.options',fallback:options};else item.options=options;
  assert.ok(check(item).errors.some(x=>x.includes(`.${field}`)),`${type} ${dynamic}`);
  options[0][field]=type==='resource'?'qjres://owner/file':'item';
  assert.deepEqual(check(item).errors,[],`${type} ${dynamic}`);
 }
}
console.log('PASS choice option values: static and binding fallbacks for every value type');

// Preserve the pre-migration UI boundaries: labels are short, content is not a label.
const longText='长对话正文'.repeat(2000);
const panel=item=>({kind:'ui',sets:{id:'regression',slot:'scriptUi',presentation:'inline',components:[item]}});
for(const item of [
 {id:'text',type:'text',label:'正文',text:longText},
 {id:'text',type:'text',label:'正文',bindings:{text:{path:'app.reply',fallback:longText}}},
 {id:'input',type:'input',label:'输入',inputMode:'multiline',placeholder:longText,
  bindings:{value:{path:'app.draft',type:'string',default:longText}}}
])assert.deepEqual(inspect(panel(item)).errors,[]);
assert.ok(inspect(panel({id:'text',type:'text',label:longText})).errors.length);
let nested={id:'leaf',type:'text',label:'内容',text:longText};
for(let i=0;i<c.ui.validation.limits.depthMax;i++)nested={id:'g'+i,type:'group',label:'组',layout:'column',children:[nested]};
assert.deepEqual(inspect(panel(nested)).errors,[]);
nested={id:'tooDeep',type:'group',label:'组',layout:'column',children:[nested]};
assert.ok(inspect(panel(nested)).errors.some(x=>x.includes('嵌套')));
const prose='/**\n * @id ProseTest\n * 通过 @observe 驱动 UI 更新\n * @observe 驱动\n * @observe app.actual.value\n */\ndefineQuScript({onStart(){ /* 使用 @observe 驱动 */ }});';
assert.deepEqual(inspect({kind:'applicationScript',source:prose}).metadata.observedValues,['app.actual.value']);

// Run the repository AI script's real UI factory with saved long conversation history.
const aiSource=fs.readFileSync(new URL('../../../ai-editor-assistant.js',import.meta.url),'utf8');
const aiMetadata=inspect({kind:'applicationScript',source:aiSource});
assert.deepEqual(aiMetadata.errors,[]);
assert.ok(aiMetadata.metadata.observedValues.every(x=>x.startsWith('app.aiSupport.')));
const uiRequests=[];
const aiContext=vm.createContext({defineQuScript(){},capture:sets=>uiRequests.push(JSON.parse(JSON.stringify(sets)))});
vm.runInContext(aiSource+`\nhistories.applicationScript=[{role:'user',content:${JSON.stringify(longText)}},{role:'assistant',content:${JSON.stringify(longText)}}]; histories.resourcePackage=histories.applicationScript;refreshConversationUI({ui:{declare:capture}});`,aiContext);
assert.equal(uiRequests.length,1);
assert.deepEqual(inspect({kind:'ui',sets:uiRequests[0]}).errors,[]);
console.log('PASS real AI conversation UI, long content/defaults, prose subscriptions and legacy depth boundary');
const fullUISource=fs.readFileSync(new URL('../../../all-ui-components-test.js',import.meta.url),'utf8');
assert.deepEqual(inspect({kind:'applicationScript',source:fullUISource}).errors,[]);
console.log('PASS existing four-slot full UI script');

const tagged=inspect({kind:'applicationScript',source:'/**\n * 使用 @id Wrong 和 @interval 1 作为说明\n * @id Correct\n * @interval 1000\n * @description 说明中提到 @id Other\n */\ndefineQuScript({});'});
assert.deepEqual(tagged.errors,[]);assert.equal(tagged.metadata.identity,'Correct');assert.equal(tagged.metadata.intervalMillis,1000);
const extension=inspect(panel({id:'text',type:'text',label:'正文',bindings:{vendorInfo:{anything:true}}}));
assert.deepEqual(extension.errors,[]);assert.ok(extension.warnings.some(x=>x.includes('vendorInfo')));
assert.ok(inspect(panel({id:'text',type:'text',label:'正文',bindings:{value:{path:'app.bad',type:'string',default:''}}})).errors.length);
const malformed=structuredClone(minimal);malformed.rive.viewModel='Main';malformed.rive.instance='Main';malformed.name='';malformed.capabilities.observe=['device.*'];
malformed.bindings=[{id:'test',qu:123,quType:'number',rive:['value'],riveType:'number',direction:'toRive',mode:'latest',required:true}];
const multiple=inspect({kind:'manifest',source:JSON.stringify(malformed)});
assert.ok(multiple.errors.some(x=>x.includes('.qu')));assert.ok(multiple.errors.some(x=>x.includes('name')));
assert.ok(inspect(panel({id:'bad',type:'constructor',label:'错误类型'})).errors.length);
console.log('PASS unified annotations, extension warnings, known binding errors, multi-error collection');

// Presentation is explicit and has no legacy scope/lifetime compatibility.
const currentSet={id:'newUi',slot:'scriptUi',presentation:'inline',components:[]};
assert.deepEqual(inspect({kind:'ui',sets:currentSet}).errors,[]);
const legacySet={id:'oldUi',slot:'scriptUi',scope:'persistent',components:[]};
assert.ok(inspect({kind:'ui',sets:legacySet}).errors.some(x=>x.includes('presentation')));
for (const presentation of ['persistent','runtime']) {
 assert.ok(inspect({kind:'ui',sets:{...currentSet,presentation}}).errors.length);
}
console.log('PASS explicit inline/dialog presentation; old UI scope rejected');

// No host flag may turn a JSON projection into a native List / View Model value.
for (const type of ['list','viewModel']) {
 for (const direction of ['fromRive','twoWay','toRive']) {
  const manifest=structuredClone(minimal);manifest.rive.viewModel='Test';manifest.rive.instance='default';
  manifest.values.push({path:'package.probe.value',type,writable:true});
  manifest.bindings=[{id:'probe',qu:'package.probe.value',quType:type,rive:['Property'],riveType:type,direction,mode:'latest',required:true}];
  for (const supports of [false,true]) {
   const errors=inspect({kind:'manifest',source:JSON.stringify(manifest),supportsRiveListReadback:supports,supportsRiveNestedReadback:supports}).errors;
   if(direction==='toRive')assert.deepEqual(errors,[]);else assert.ok(errors.some(x=>x.includes('direction')),`${type} must not be a JSON mirror`);
  }
 }
}
console.log('PASS List / View Model references reject automatic whole-JSON readback on every host');

// Public resource capabilities are checked per platform, separately from QVMI's resource tokens.
for (const type of ['image','font','blob','artboard']) {
 const valueType=type==='font'||type==='blob'?'resource':type;
 const manifest=structuredClone(minimal);manifest.rive.viewModel='Test';manifest.rive.instance='default';
 manifest.values.push({path:'package.probe.asset',type:valueType,writable:true});
 manifest.bindings=[{id:'asset',qu:'package.probe.asset',quType:valueType,rive:['Asset'],riveType:type,direction:'toRive',mode:'latest',required:true}];
 for (const platform of ['ios','macos','harmony','android']) {
  const options={kind:'manifest',source:JSON.stringify(manifest),platform,riveWritableResourceTypes:['image','font','blob','artboard']};
  const errors=inspect(options).errors;
  if(platform==='android'&&type==='blob') assert.ok(errors.some(x=>x.includes('公开写入接口')));
  else assert.deepEqual(errors,[],`${platform} ${type}`);
  if(type==='font'||type==='blob'){
    const opt=structuredClone(manifest);
    opt.bindings[0].required=false;
    const checked=inspect({...options,sessionOutputs:true,hostModules:c.qvmi.hostCapabilities.modules,
      source:JSON.stringify(opt),riveWritableResourceTypes:['image']});
    assert.deepEqual(checked.errors,[]);
    assert.ok(checked.warnings.some(x=>x.includes('可选绑定')));
    assert.deepEqual(checked.document.bindings,[]);
    assert.equal(opt.bindings.length,1);
  }
  for(const direction of ['fromRive','twoWay']) {
   const reverse=structuredClone(manifest);reverse.bindings[0].direction=direction;
   assert.ok(inspect({...options,source:JSON.stringify(reverse)}).errors.some(x=>x.includes('toRive')));
  }
 }
 if(type==='font'||type==='blob') assert.ok(inspect({kind:'manifest',source:JSON.stringify(manifest)}).errors.some(x=>x.includes('客户端')));
}
for(const direction of ['toRive','fromRive','twoWay']) {
 const manifest=structuredClone(minimal);manifest.rive.viewModel='Test';manifest.rive.instance='default';
 manifest.values.push({path:'package.probe.event',type:'trigger',writable:true});
 manifest.bindings=[{id:'event',qu:'package.probe.event',quType:'trigger',rive:['Event'],riveType:'trigger',direction,mode:'latest',required:true}];
 const errors=inspect({kind:'manifest',source:JSON.stringify(manifest)}).errors;
 if(direction==='twoWay') assert.ok(errors.some(x=>x.includes('事件')));else assert.deepEqual(errors,[]);
}
console.log('PASS public resource setters, Android blob boundary, trigger events');

// A native dialog region hosts existing components; it adds no button semantics.
const dialogFixture=JSON.parse(fs.readFileSync(new URL('../fixtures/valid/dialog-slots.json',import.meta.url)));
assert.deepEqual(inspect({kind:'manifest',source:JSON.stringify(dialogFixture)}).errors,[]);
for(const mutate of [
  x=>x.ui[0].components[0].placement='title',
  x=>x.ui[0].presentation='inline',
  x=>x.ui[0].components[0].children[0].placement='unknown',
  x=>x.ui[0].components[0].children.unshift({id:'nested',type:'group',label:'嵌套',description:'嵌套',layout:'column',children:[{id:'deepTitle',type:'text',label:'深层',description:'深层',text:'深层',placement:'title'}]})
]) {
  const bad=structuredClone(dialogFixture);mutate(bad);
  assert.ok(inspect({kind:'manifest',source:JSON.stringify(bad)}).errors.some(x=>x.includes('placement')));
}
assert.ok(c.script.hostOperations.includes('ui.close'));
assert.deepEqual(c.script.operationArguments['ui.close'],[]);
console.log('PASS generic dialog regions, placement boundaries and scoped close operation');

// The host shell must not normalize the declared content layout into a column.
for (const layout of ['row','column','stack']) {
  const source=JSON.parse(fs.readFileSync(new URL('fixtures/valid/dialog-slots.json',root)));
  source.ui[0].components[0].layout=layout;
  const result=inspect({kind:'manifest',source:JSON.stringify(source)});
  assert.deepEqual(result.errors,[]);
  assert.equal(result.document.ui[0].components[0].layout,layout);
}
console.log('PASS dialog content preserves the ordinary group layout');

// Dialog roots are groups in both declaration contexts; ordinary children retain their bindings.
assert.equal(c.ui.validation.dialogRootType,'group');
assert.equal(c.ui.runtimeSemantics.atomicDialogAllowed,false);
for(const context of ['applicationScript','resourcePackage']) {
  const set={id:'composed',title:'组合弹窗',presentation:'dialog',components:[]};
  if(context==='applicationScript')set.slot='dialog';
  const atoms=[
    {id:'text',type:'text',label:'文本',description:'正文',text:'内容'},
    {id:'input',type:'input',label:'输入',description:'输入',inputMode:'text',bindings:{value:{path:'probe.name',type:'string',default:''}}},
    {id:'toggle',type:'toggle',label:'开关',description:'开关',bindings:{value:{path:'probe.enabled',type:'boolean',default:false}}},
    {id:'slider',type:'slider',label:'数值',description:'数值',min:0,max:100,step:1,bindings:{value:{path:'probe.level',type:'number',default:50}}},
    {id:'choice',type:'choice',label:'选择',description:'选择',options:[{label:'一',value:'one'}],bindings:{value:{path:'probe.choice',type:'string',default:'one'}}},
    {id:'button',type:'button',label:'动作',description:'动作',action:'emit',text:'执行'},
    {id:'picker',type:'button',label:'文件',description:'文件',action:'pickFile',maxBytes:100,acceptedFileExtensions:['.txt'],bindings:{value:{path:'probe.file',type:'resource',default:''}}},
    {id:'spacer',type:'spacer',label:'间隔',description:'间隔'}
  ];
  const check=components=>inspect({kind:'ui',context,sets:{...set,components}});
  for(const atom of atoms) {
    const failure=check([atom]);
    assert.ok(failure.errors.some(x=>x.startsWith('ui[0].components[0].type:')&&x.includes('group')),`${context} ${atom.type}`);
    const group={id:'dialog',type:'group',label:'组合',description:'组合',layout:'column',children:[atom]};
    const valid=check([group]);
    assert.deepEqual(valid.errors,[],`${context} group containing ${atom.type}`);
    assert.equal(valid.uiSets[0].components[0].children[0].id,atom.id);
    if(atom.bindings?.value)assert.deepEqual(valid.uiSets[0].components[0].children[0].bindings.value,atom.bindings.value);
    assert.ok(check([group,{...atom,id:atom.id+'Outside'}]).errors.some(x=>x.includes('components[1].type')));
  }
}
console.log('PASS group-only dialog roots, atomic rejection and unchanged child value bindings');

// Descriptions are optional for every type and both hosts, including nested dialog controls.
assert.ok(!c.ui.validation.requiredWhen.some(rule=>(rule.required||[]).includes('description')));
const optionalFixture=JSON.parse(fs.readFileSync(new URL('../fixtures/valid/ui-optional-descriptions.json',import.meta.url)));
const flatten=nodes=>nodes.flatMap(node=>[node,...flatten(node.children||[])]);
for(const context of ['resourcePackage','applicationScript']) {
  const contexts=structuredClone(optionalFixture.ui);
  if(context==='applicationScript')contexts.forEach(set=>set.slot=set.presentation==='dialog'?'dialog':'scriptUi');
  for(const mode of ['omitted','empty','blank','text']) {
    const sets=structuredClone(contexts);
    const nodes=flatten(sets.flatMap(set=>set.components));
    for(const node of nodes) {
      if(mode==='omitted')delete node.description;
      else node.description=mode==='empty'?'':mode==='blank'?' \n\t ':'有效辅助说明';
    }
    const result=inspect({kind:'ui',context,sets});
    assert.deepEqual(result.errors,[],context+' '+mode);
    for(const node of flatten(result.uiSets.flatMap(set=>set.components)))
      assert.equal(node.description,mode==='text'?'有效辅助说明':mode==='omitted'?(node.bindings?.description?.fallback||''):'');
  }
  for(const invalid of [42,false,null,[],{}]) {
    const sets=structuredClone(contexts);
    sets[0].components[0].description=invalid;
    assert.ok(inspect({kind:'ui',context,sets}).errors.some(error=>error.includes('.description')));
  }
  const dialog=structuredClone(dialogFixture.ui);
  if(context==='applicationScript')dialog.forEach(set=>set.slot='dialog');
  for(const node of flatten(dialog.flatMap(set=>set.components)))delete node.description;
  assert.deepEqual(inspect({kind:'ui',context,sets:dialog}).errors,[]);
  const bound=structuredClone(dialog);
  const input=bound[0].components[0].children.find(node=>node.type==='input');
  delete input.description;
  input.bindings.description={path:'probe.help',fallback:'动态说明的默认内容'};
  const result=inspect({kind:'ui',context,sets:bound});
  assert.deepEqual(result.errors,[]);
  assert.equal(result.uiSets[0].components[0].children.find(node=>node.type==='input').description,'动态说明的默认内容');
}
console.log('PASS optional descriptions for all UI types: omitted/empty/blank/text, both contexts, nested dialogs and dynamic fallbacks');

{
 const source=fs.readFileSync(new URL('fixtures/valid/localization.json',root),'utf8');
 const run=(m,selectedLocale='en')=>inspect({kind:'manifest',source:JSON.stringify(m),selectedLocale});
 for(const platform of ['ios','macos','android','harmony']) {
   const result=inspect({kind:'manifest',source,platform,selectedLocale:'en'});
   assert.deepEqual(result.errors,[]);
   assert.deepEqual(result.warnings,[]);
   assert.equal(result.document.name,'Clock');
   assert.deepEqual(result.document.values,[
     {path:'package.locale',type:'string',defaultValue:'en',writable:false},
     {path:'package.i18n.greeting',type:'string',defaultValue:'Hello',writable:false}
   ]);
 }
 const sample=JSON.parse(source);
 assert.equal(run(sample,'fr').document.name,'时钟');
 assert.equal(run(minimal).document.values.length,0);
 assert.ok(run({...sample,values:[{path:'package.locale',type:'string',writable:true}]}).errors.length);
 assert.ok(run({...sample,bindings:[{...sample.bindings[0],direction:'fromRive'}]}).errors.length);
 assert.ok(run({...sample,localization:{defaultLocale:'de',translations:{en:{}}}}).errors.length);
 const template=(source,locale)=>inspect({kind:'localization',source,locale});
 const dialog=fs.readFileSync(new URL('fixtures/valid/dialog-slots.json',root),'utf8');
 assert.ok(template(dialog,'../x').errors.length);
 const edited=JSON.parse(template(dialog,'en').document);
 const t=edited.localization.translations;
 const heading='ui.dialogSlots.dialogExample.heading.text';
 assert.equal(t['zh-Hans'][heading],'任意标题组件');
 t.en[heading]='Title';
 t.en['ui.dialogSlots.dialogExample.customAction.text']='Continue';
 delete t['zh-Hans'].name;
 delete t.en.name;
 const preview=run(edited);
 assert.deepEqual(preview.errors,[]);
 assert.ok(preview.warnings.length);
 assert.equal(preview.document.name,edited.name);
 const children=preview.document.ui[0].components[0].children;
 assert.equal(children[0].text,'Title');
 assert.equal(children[2].text,'Continue');
 assert.deepEqual(children[1].bindings.value,edited.ui[0].components[0].children[1].bindings.value);
 const refreshed=JSON.parse(template(JSON.stringify(edited),'fr').document);
 assert.equal(refreshed.localization.translations.en[heading],'Title');
 assert.equal(refreshed.localization.translations.fr[heading],'');
 assert.deepEqual(refreshed.values,edited.values);
 assert.deepEqual(refreshed.ui,edited.ui);
 assert.deepEqual(JSON.parse(template(JSON.stringify(refreshed),'fr').document),refreshed);
 const dynamic=JSON.parse(template(fs.readFileSync(new URL('fixtures/valid/ui-bindings-all.json',root),'utf8'),'en').document);
 const en=dynamic.localization.translations.en;
 const label=Object.keys(en).find(k=>k.endsWith('.label.fallback'));
 const option=Object.keys(en).find(k=>k.endsWith('.options.0.label'));
 assert.ok(label&&option);
 en[label]='Translated fallback';
 en[option]='Translated option';
 const uiResult=run(dynamic);
 assert.deepEqual(uiResult.errors,[]);
 assert.ok(JSON.stringify(uiResult.document.ui).includes('Translated fallback'));
 assert.ok(JSON.stringify(uiResult.document.ui).includes('Translated option'));
 t.en['ui.dialogSlots.dialogExample.customAction.text']='x'.repeat(65);
 assert.ok(run(edited,'zh-Hans').errors.some(x=>x.includes('按钮文字超过上限')));
 console.log('PASS localized catalogs, read-only QVMI, binding, dialog, fallback, template and legacy manifests');
}

{
 const source=JSON.stringify({...minimal,preview:'preview.avif',
  javascript:{entry:'main.js',networkDomains:[]},
  capabilities:{observe:['system.battery.isPowerSaving'],trigger:['runtime.audio.state','runtime.audio.seek','runtime.haptics.perform']}});
 const script=`defineResourcePackage({async activate(qu){
   qu.files.write("sample", new Uint8Array([1]));
   qu.files.append("sample", new Uint8Array([2]));
   qu.files.list();
   qu.files.read("sample", 1, 1);
   qu.files.remove("sample");
   if(qu.capabilities.has("runtime.haptics.perform"))
     await qu.capabilities.run("runtime.haptics.perform",()=>qu.viewModel.trigger("runtime.haptics.perform").fire({effect:"light"}));
   const status=qu.viewModel.boolean("system.battery.isPowerSaving");
   const audio="sample";
   await qu.viewModel.trigger("runtime.haptics.perform").fire({effect:"medium"});
   const state=await qu.viewModel.trigger("runtime.audio.state").fire({audio});
   if(state.loaded) await qu.viewModel.trigger("runtime.audio.seek").fire({audio,positionMs:0});
 }});`;
 const result=inspect({kind:'package',source,script,hasRive:true,hasPreview:true});
 assert.deepEqual(result.errors,[]);
 assert.deepEqual(result.warnings,[]);
 assert.deepEqual(result.waiting,[]);
 console.log('PASS host primitives in package authoring and inspection');
}

{
 const groups=c.qvmi.sessionOutputs.groups;
 const sample={...minimal,preview:'preview.avif',rive:{...minimal.rive,viewModel:'Test',instance:'default'},
  assets:{audio:[{id:'intro-loop',file:'assets/intro.mp3',usage:'music',volume:1,loop:false},
                 {id:'click',file:'assets/click.wav',usage:'effect',volume:1,loop:false}]}};
 const binding=(qu,type,i=0)=>({id:'Field'+i,qu,quType:type,rive:['Field'+i],riveType:type,
   direction:'toRive',mode:'latest',required:true});
 const run=(observe,bindings,platform='macos',sessionOutputs=true)=>inspect({kind:'manifest',platform,hostModules:c.qvmi.hostCapabilities.modules,
  sessionOutputs,source:JSON.stringify({...sample,capabilities:{observe,trigger:[]},bindings})});
 const shared=Object.entries(groups).filter(([group])=>group!=='session.folder').flatMap(([group,fields])=>Object.entries(fields).map(([name,type])=>[group+'.'+name,type]));
 for(const platform of ['ios','macos','android','harmony']){
   const fields=[...shared,...Object.entries(groups['session.audio']).map(([k,v])=>['session.tracks.intro-loop.'+k,v]),
    ['session.saved.score','number'],['session.response.displayName','string']];
   if(platform==='harmony') fields.push(...Object.entries(c.qvmi.sessionOutputs.harmonyRive).map(([k,v])=>['session.rive.'+k,v]));
   const result=run(['session.*','session.saved.score','session.response.displayName'],fields.map(([k,v],i)=>binding(k,v,i)),platform);
   assert.deepEqual(result.errors,[],platform+' '+JSON.stringify(result.errors));
   assert.deepEqual(result.warnings,[]);
   assert.equal(result.document.values.length,fields.length);
   for(const [path,type] of fields) {
     const v=result.document.values.find(v=>v.path===path);
     assert.ok(v&&v.type===type&&!v.writable,path);
     if(type==='trigger')assert.ok(!('defaultValue' in v));
   }
   assert.equal(result.document.values.find(v=>v.path==='session.package.name').defaultValue,sample.name);
   for (const path of ['session.audio.state','session.tracks.intro-loop.state'])
     assert.equal(result.document.values.find(v=>v.path===path).defaultValue,'idle');
   for (const path of ['session.analysis.available','session.playback.loading','session.window.focusKnown','session.haptics.accepted'])
     assert.equal(result.document.values.find(v=>v.path===path).defaultValue,false);
   for(const path of ['session.window.resized','session.rive.settled','session.playback.failed','session.network.started','session.haptics.completed'])
     assert.equal(result.document.values.find(v=>v.path===path).type,'trigger');
   assert.equal(result.document.values.find(v=>v.path==='session.files.maxBytes').defaultValue,c.resources.privateFileTotalBytes);
 }
 for (const [path,type] of Object.entries(c.qvmi.fieldTypes)) {
   const result=run([path],[binding(path,type)],c.qvmi.availability[path]?.[0]);
   assert.deepEqual(result.errors,[],path+' '+JSON.stringify(result.errors));
 }
 const level='session.analysis.level';
 assert.deepEqual(run([level],[binding(level,'number')]).document.values.map(v=>v.path),[level]);
 assert.ok(run(['session.analysis.wave16'],[]).errors.length);
 assert.ok(run(['session.analysis.band8'],[]).errors.length);
 assert.ok(run([level],[{...binding(level,'number'),direction:'twoWay'}]).errors.length);
 const folder='session.folder.authorized';
 const withFolder=(mode,hostModules=c.qvmi.hostCapabilities.modules)=>inspect({kind:'manifest',platform:'android',
   sessionOutputs:true,hostModules,source:JSON.stringify({...sample,javascript:{entry:'main.js',networkDomains:[]},
    capabilities:{folder:mode,observe:[folder],trigger:[]},bindings:[{...binding(folder,'boolean'),required:false}]})});
 const declared=withFolder('read');
 assert.deepEqual(declared.errors,[]);
 assert.equal(declared.document.values.find(v=>v.path===folder).defaultValue,false);
 assert.equal(declared.document.values.find(v=>v.path===folder).writable,false);
 assert.ok(withFolder('write').errors.length);
 assert.ok(withFolder(true).errors.length);
 assert.deepEqual(withFolder(undefined).document.bindings,[]);
 const old=withFolder('read',[]);
 assert.deepEqual(old.errors,[]);
 assert.deepEqual(old.document.bindings,[]);
 assert.ok(old.warnings.length);
 for (const platform of ['ios','macos','android','harmony']) {
   const manifest={...sample,javascript:{entry:'main.js',networkDomains:[]},bindings:[],
     capabilities:{folder:'read',observe:[folder],trigger:[]}};
   const checkFolder=(m,hostModules=[])=>inspect({kind:'manifest',platform,sessionOutputs:true,hostModules,source:JSON.stringify(m)});
   const picker={id:'library',type:'button',label:'导入文件夹',action:'pickFolder',
     bindings:{value:{path:'library',type:'resource',default:''}}};
   const inline={id:'files',title:'文件',presentation:'inline',components:[picker]};
   const dialog={...inline,presentation:'dialog',components:[{id:'content',type:'group',label:'内容',layout:'column',children:[picker]}]};
   for (const set of [inline,dialog]) {
     const checked=checkFolder({...manifest,ui:[set]},['folder']);
     assert.deepEqual(checked.errors,[]);
     const root=checked.document.ui[0].components[0];
     const button=root.children?.[0]??root;
     assert.equal(button.action,'pickFolder');
     assert.deepEqual(button.bindings.value,picker.bindings.value);
     assert.deepEqual(checkFolder({...manifest,ui:[set]}).errors,[]);
     assert.ok(checkFolder({...manifest,ui:[set],capabilities:{observe:[],trigger:[]}}).errors.some(e=>e.includes('capabilities.folder')));
   }
   for (const maxBytes of [0,1024])
     assert.deepEqual(checkFolder({...manifest,ui:[{...inline,components:[{...picker,maxBytes}]}]}).errors,[]);
   assert.ok(checkFolder({...manifest,ui:[{...inline,components:[{...picker,action:'pickFile'}]}]}).errors.length);
   for (const bad of [{maxBytes:-1},{bindings:undefined},{acceptedFileExtensions:['.txt']}])
     assert.ok(checkFolder({...manifest,ui:[{...inline,components:[{...picker,...bad}]}]}).errors.length);
   assert.ok(inspect({kind:'ui',context:'applicationScript',sets:{...dialog,slot:'dialog'}}).errors.some(e=>e.includes('capabilities.folder')));
   const unsupported=checkFolder(manifest);
   assert.deepEqual(unsupported.errors,[]);
   assert.ok(unsupported.document.capabilities.optional.includes(folder));
   assert.ok(!unsupported.document.values.some(v=>v.path===folder));
   assert.ok(checkFolder({...manifest,javascript:undefined}).errors.length);
   assert.ok(checkFolder({...manifest,bindings:[{...binding(folder,'boolean'),required:true}]}).errors.length);
   const live=checkFolder(manifest,['folder']);
   assert.deepEqual(live.errors,[]);
   assert.equal(live.document.values.find(v=>v.path===folder).defaultValue,false);
 }
 console.log('PASS package read-only folder declaration, authorization output and missing module');
 const modules=c.qvmi.hostCapabilities.modules;
 const check=(platform,fields,bindings,hostModules,optional=[],trigger=[])=>inspect({kind:'manifest',platform,
   hostModules,sessionOutputs:true,source:JSON.stringify({...sample,bindings,capabilities:{observe:fields,trigger,optional}})});
 const opt={...binding('session.rive.frameRate','string',1),required:false};
 const main=binding('session.audio.playing','boolean',2);
 for(const platform of ['ios','macos','android','harmony']){
   const mixed=check(platform,[main.qu,opt.qu],[main,opt],modules);
   assert.deepEqual(mixed.errors,[]);
   assert.equal(mixed.document.bindings.length,platform==='harmony'?2:1);
   assert.equal(mixed.document.values.some(x=>x.path===opt.qu),platform==='harmony');
   const badPath={...opt,qu:'session.bad/path'};
   assert.ok(check(platform,['session.*'],[badPath],modules).errors.length);
   const duplicate={...opt,id:'Mandatory',required:true};
   assert.ok(check(platform,[opt.qu],[opt,duplicate],[]).errors.length);
   const mismatch={...opt,qu:'device.ambientLight.normalized'};
   assert.ok(check(platform,[mismatch.qu],[mismatch],modules).errors.length);
   const wildcard=check(platform,['session.*'],[],modules);
   assert.deepEqual(wildcard.errors,[]);
   assert.ok(!wildcard.document.values.some(x=>x.path.startsWith('session.analysis.')));
   const explicit=check(platform,['session.*'],[],modules,[level]);
   assert.deepEqual(explicit.errors,[]);
   assert.deepEqual(explicit.document.values.filter(x=>x.path.startsWith('session.analysis.')).map(x=>x.path),[level]);
   const none=check(platform,['session.*'],[opt],[],['runtime.audio.play'],['runtime.audio.play']);
   assert.deepEqual(none.errors,[]);
   assert.equal(none.document.values.some(x=>x.path.startsWith('session.')),false);
   assert.ok(check(platform,[],[],[],[],['runtime.audio.play']).errors.length);
   const muted=check(platform,['session.*'],[main,{...binding(level,'number',3),required:false}],modules.filter(x=>x!=='analysis'));
   assert.deepEqual(muted.errors,[]);
   assert.deepEqual(muted.document.bindings.map(b=>b.id),[main.id]);
   assert.ok(!muted.document.values.some(x=>x.path.startsWith('session.analysis.')));
   const legacy=check(platform,['session.*'],[],undefined);
   assert.deepEqual(legacy.errors,[]);
   assert.ok(!legacy.document.values.some(x=>x.path.startsWith('session.window.')));
   assert.ok(legacy.document.values.some(x=>x.path===main.qu));
   assert.ok(check(platform,[level],[{...binding(level,'string'),required:false}],undefined).errors.length);
   assert.deepEqual(check(platform,['session.saved.score'],[binding('session.saved.score','number')],undefined).errors,[]);
   assert.ok(check(platform,[level],[binding(level,'number')],undefined).errors.length);
   assert.deepEqual(check(platform,[level],[],undefined,[level]).errors,[]);
   assert.deepEqual(check(platform,[],[],undefined,['runtime.haptics.perform'],['runtime.haptics.perform']).errors,[]);
   assert.ok(check(platform,[main.qu],[main],modules,[main.qu]).errors.length);
   assert.ok(check(platform,[],[],modules,['runtime.audio.play']).errors.length);
   assert.ok(check(platform,[level],[{...binding(level,'string'),required:false}],modules).errors.length);
   for(const key of modules) {
     const missing=check(platform,['session.*'],[],modules.filter(v=>v!==key));
     assert.deepEqual(missing.errors,[]);
     assert.ok(!missing.document.values.some(x=>x.path.startsWith('session.'+key+'.')));
   }
 }
 assert.ok(check('ios',[opt.qu],[{...opt,required:true}],modules).errors.length);
 assert.ok(check('ios',[opt.qu],[{...opt,direction:'twoWay'}],modules).errors.length);
 const light={...binding('device.ambientLight.normalized','number',4),required:false};
 assert.deepEqual(check('ios',[light.qu],[light],modules).document.bindings,[]);
 console.log('PASS optional capabilities, legacy modules, mandatory bindings, wildcard analysis isolation');
 const key='session.audio.progress',b=binding(key,'number');
 assert.equal(run([key],[b]).document.values.length,1);
 assert.equal(run([key],[b],'ios',false).document.values.length,0);
 assert.equal(run([],[]).document.values.length,0);
 const inherited='session.response.constructor';
 assert.equal(run([inherited],[binding(inherited,'string')]).document.values[0].defaultValue,'');
 assert.ok(inspect({kind:'manifest',platform:'macos',sessionOutputs:true,source:JSON.stringify({
   ...sample,capabilities:{observe:[],trigger:['session.audio.completed']}})}).errors.length);
 for(const invalid of [run([],[b]),run([key],[binding(key,'string')]),run([key],[{...b,direction:'twoWay'}]),
  run(['session.tracks.click.playing'],[]),run(['session.audio.unknown'],[]),
  run(['session.saved.*'],[]),run(['session.*'],[binding('session.response.secret','string')]),
  run(['session.saved.count.'],[binding('session.saved.count.','number')]),
  run(['session.saved.count'],[binding('session.saved.count','resource')])])assert.ok(invalid.errors.length);
 console.log('PASS session outputs, declared public field types, opt-in, isolation and legacy client behavior');
}
