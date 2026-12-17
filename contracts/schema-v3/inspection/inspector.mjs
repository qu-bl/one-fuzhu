import {parse} from 'acorn';
import * as schemas from './.generated/schema.mjs';
const object=v=>v!==null && typeof v==='object' && !Array.isArray(v);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const list=v=>Array.isArray(v)?v:[];
const text=v=>typeof v==='string'&&v.trim().length>0;
const at=(o,p)=>p.split('.').reduce((v,k)=>v?.[k],o);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);


// Only display fields participate. Never translate data defaults, paths, IDs or option values.
function translationSlots(m) {
  const slots=new Map();
  function slot(o,field,key) {
    if(object(o)&&typeof o[field]==='string')slots.set(key,{o,field});
  }
  slot(m,'name','name');
  slot(m,'description','description');
  function walk(items,prefix) {
    for(const item of list(items))if(object(item)&&text(item.id)) {
      const path=prefix+'.'+item.id;
      for(const field of ['label','description','text','placeholder']) {
        const key=path+'.'+field;
        slot(item,field,key);
        slot(item.bindings?.[field],'fallback',slots.has(key)?key+'.fallback':key);
      }
      list(item.options).forEach((option,i)=>slot(option,'label',path+'.options.'+i+'.label'));
      list(item.bindings?.options?.fallback).forEach((option,i)=>
        slot(option,'label',path+'.options.'+(item.options?'fallback.':'')+i+'.label'));
      walk(item.children,path);
    }
  }
  for(const set of list(m.ui))if(object(set)){
    const path='ui.'+set.id;
    slot(set,'title',path+'.title');
    walk(set.components,path);
  }
  return slots;
}

function run(input, c) {
  const errors=[], warnings=[], waiting=[];
  let document=null, uiSets=null;
  const add=(path,message)=>errors.push(`${path}: ${message}`);
  const warn=(path,message)=>warnings.push(`${path}: ${message}`);
  const unique=(items,path)=>{const seen=new Set(); for(const item of items) {if(seen.has(item)) add(path,`重复值 ${item}`);seen.add(item);}};
  const pattern=(value,name,path)=>{if(typeof value!=='string'|| !new RegExp(c.manifest.validation.patterns[name]).test(value)) add(path,`格式不符合 ${name}`);};
  const unknown=(o,fields,path)=>{if(!object(o))return;for(const key of Object.keys(o)) if(!fields.includes(key)) (c.compatibility.unknownObjectFields==='warn'?warn:add)(`${path}.${key}`,'未声明的附加字段');};
  const schema=(validator,value,path)=>{
    validator(value);
    for(const e of validator.errors||[]) {
      // Component branches are checked separately, avoiding oneOf noise.
      if(e.schemaPath.includes('/$defs/uiComponent/')||e.keyword==='oneOf'&&e.instancePath.includes('/components')) continue;
      const suffix=e.instancePath.replaceAll('/','.');
      const field=e.keyword==='required'?`.${e.params.missingProperty}`:e.params.propertyName?`.${e.params.propertyName}`:e.params.additionalProperty?`.${e.params.additionalProperty}`:'';
      add(path+suffix+field, `${e.keyword} · ${e.message}`);
    }
  };
  const safeResource=path=>typeof path==='string'&&path.startsWith(c.manifest.validation.packageFiles.assetPrefix)&&!/[\\\0]/.test(path)&&path.split('/').every(x=>x&&x!=='.'&&x!=='..');
  function normalizeUI(sets) {
    function normalize(item) {
      item.bindings ??= {};
      for(const key of ['description','text','placeholder','min','max','step','options']) {
        if(item[key]===undefined&&item.bindings[key]?.fallback!==undefined)item[key]=item.bindings[key].fallback;
      }
      item.description ??= '';
      if(typeof item.description==='string'&&!item.description.trim())item.description='';
      for(const child of list(item.children))normalize(child);
    }
    for(const set of sets){set.title ??= '';for(const item of list(set.components))normalize(item);}
    return sets;
  }
  function components(items,set,context,path,depth,ids,allValues,folderAllowed) {
    const uv=c.ui.validation, sem=uv.valueSemantics;
    for(const [i,item] of list(items).entries()) {
      const p=`${path}[${i}]`;
      if(!object(item)) {add(p,'组件必须是对象');continue;}
      if(!own(c.ui.typeFields,item.type)) {add(`${p}.type`,'未开放的组件类型');continue;}
      if(set.presentation===uv.dialogPresentation&&depth===0&&item.type!==uv.dialogRootType)
        add(`${p}.type`,'弹窗只支持顶层 group 组合组件，请更新声明并调用 openUi(groupId)');
      // Avoid recursively validating children twice.
      const shallow={...item};if(Array.isArray(shallow.children))shallow.children=[];
      schema(schemas['validate_'+item.type],shallow,p);
      if(list(item.children).length>uv.limits.childrenMax)add(`${p}.children`,'子组件超过上限');
      unknown(item,[...c.ui.commonFields,...c.ui.typeFields[item.type]],p);
      if(depth>uv.limits.depthMax)add(p,`嵌套超过 ${uv.limits.depthMax} 层`);
      if(ids.has(item.id))add(`${p}.id`, `控件 id 重复 ${item.id}`);ids.add(item.id);
      if(!text(item.label))add(`${p}.label`,'必须包含非空文字');
      if(own(item,'placement')) {
        const rule=uv.dialogPlacement;
        if(set.presentation!==uv.dialogPresentation||depth!==rule.childDepth)
          add(`${p}.placement`,'位置只允许用于弹窗顶层 group 的直接子组件');
      }
      const b=object(item.bindings)?item.bindings:{};
      for(const key of c.ui.forbiddenDeclarationFields||[])if(own(item,key))add(`${p}.${key}`,'已移除的声明字段');
      unknown(b,Object.keys(uv.bindingKinds),`${p}.bindings`);
      for(const [key,binding] of Object.entries(b)) {
        if(!uv.bindingsByType[item.type].includes(key))continue;
        const kind=uv.bindingKinds[key];
        const fields=kind==='condition'?c.ui.conditionFields:kind==='value'?['path','type','default']:['path','fallback'];
        unknown(binding,fields,`${p}.bindings.${key}`);
      }
      for(const [optionPath,options] of [[`${p}.options`,item.options],[`${p}.bindings.options.fallback`,b.options?.fallback]])
      for(const [index,option] of list(options).entries()) {
        const op=`${optionPath}[${index}]`;
        unknown(option,c.ui.optionFields,op);
        if(!text(option?.label))add(`${op}.label`,'选项文字不能为空');
        if(context==='resourcePackage'&&option?.resource!==undefined&&!safeResource(option.resource))add(`${op}.resource`,'需要 assets/ 下的相对资源路径');
      }
      if(context==='resourcePackage'&&item.type==='button'&&item.action==='emit'&&typeof item.text==='string'&&item.text.length>c.manifest.validation.limits.packageActionTextMax)add(`${p}.text`,'按钮文字超过上限');
      if(item.type==='button'&&item.action==='pickFolder'&&(context!=='resourcePackage'||!folderAllowed))
        add(`${p}.action`,'导入文件夹需要资源包脚本和 capabilities.folder="read"');
      const facts={context,type:item.type,presentation:set.presentation,slot:set.slot,action:item.action,
        valueControl:uv.inputTypes.includes(item.type)||(item.type==='button'&&sem.buttonValueActions.includes(item.action))};
      for(const rule of uv.requiredWhen) {
        if(!Object.entries(rule.when).every(([k,v])=>equal(facts[k],v)))continue;
        for(const name of rule.required||[])if(at(item,name)==null)add(`${p}.${name}`,`缺少字段（${rule.id}）`);
        for(const name of rule.forbidden||[])if(at(item,name)!=null)add(`${p}.${name}`,`不允许使用（${rule.id}）`);
        for(const name of rule.requiredBindings||[])if(b[name]==null)add(`${p}.bindings.${name}`,'缺少绑定');
        for(const name of rule.forbiddenBindings||[])if(b[name]!=null)add(`${p}.bindings.${name}`,'不允许此绑定');
        if(rule.oneOf&&!rule.oneOf.some(name=>at(item,name)!=null))add(p,`至少提供 ${rule.oneOf.join(' 或 ')}`);
        if(rule.allowedPresentations&&!rule.allowedPresentations.includes(set.presentation))add(p,`presentation 必须为 ${rule.allowedPresentations.join('/')}`);
      }
      for(const [key,binding] of Object.entries(b))if(uv.bindingsByType[item.type].includes(key)&&object(binding)) {
        if(!text(binding.path)||binding.path.length>uv.limits.labelMax)add(`${p}.bindings.${key}.path`,'绑定路径无效');
      }
      const value=b.value;
      if(object(value)) {
        const parts=typeof value.path==='string'?value.path.split('.'):[];
        if(!parts.length||parts.length>uv.limits.bindingPathSegmentsMax||parts.some(x=>!text(x)))add(`${p}.bindings.value.path`,'字段路径无效');
        if(Array.isArray(value.default)&&value.default.length>uv.limits.listItemsMax)add(`${p}.bindings.value.default`,'列表超过上限');
        let allowed=sem.typesByComponent[item.type];
        if(item.type==='input')allowed=sem.inputTypesByMode[item.inputMode];
        if(item.type==='button'&&sem.buttonValueActions.includes(item.action))allowed=sem.buttonValueTypes;
        if(item.type==='choice')allowed=Object.keys(sem.choiceModeByValueType);
        if(allowed&&!allowed.includes(value.type))add(`${p}.bindings.value.type`,`此控件要求 ${allowed.join('/')}`);
        if(context==='resourcePackage') {
          const path=`${c.manifest.validation.runtimePathPrefix}${value.path}`;
          const old=allValues.get(path);
          if(old&&(old.type!==value.type||!old.writable||(old.defaultValue!==undefined&&!equal(old.defaultValue,value.default))))add(`${p}.bindings.value`,'与 values 声明不一致');
          allValues.set(path,{type:value.type,writable:true,defaultValue:value.default});
        }
      }
      if(item.type==='slider') {
        const min=item.min??b.min?.fallback, max=item.max??b.max?.fallback, step=item.step??b.step?.fallback;
        if(typeof min!=='number'||typeof max!=='number'||typeof step!=='number'||!(min<max)||!(step>0)||step>max-min)add(p,'滑杆需要有效 min/max/step（动态值需 fallback）');
      }
      if(item.type==='choice'&&!list(item.options).length&&!text(b.options?.path))add(`${p}.options`,'需要选项或动态选项绑定');
      if(item.type==='button'&&item.action==='emit'&&context==='resourcePackage') {
        const path=`${c.manifest.validation.runtimePathPrefix}${item.id}`,old=allValues.get(path);
        if(old&&(old.type!=='trigger'||!old.writable||old.defaultValue!==undefined))add(p,'事件字段与 values 声明不一致');
        allValues.set(path,{type:'trigger',writable:true});
      }
      if(depth<=uv.limits.depthMax)components(item.children,set,context,`${p}.children`,depth+1,ids,allValues,folderAllowed);
    }
  }
  function ui(sets,context,allValues=new Map(),path='ui',folderAllowed=true) {
    const uv=c.ui.validation;
    if(!Array.isArray(sets)){add(path,'必须是数组');return;}
    if(sets.length>uv.limits.setsMax)add(path,`最多 ${uv.limits.setsMax} 组`);
    unique(sets.map(x=>`${x?.slot||''}:${x?.id}`),`${path}.id`);
    const packageIDs=new Set(),persistentPaths=new Set();
    for(const [i,set] of sets.entries()) {
      const p=`${path}[${i}]`;if(!object(set)){add(p,'必须是对象');continue;}
      const shallow={...set,components:[]};schema(schemas.validateSet,shallow,p);
      unknown(set,context==='resourcePackage'?c.manifest.nested['ui[]']:c.ui.setFields,p);
      if(context==='resourcePackage'&&own(set,'slot')&&!uv.selfDrawnHasSlot)add(`${p}.slot`,'资源包不声明挂载位置');
      if(context==='applicationScript') {
        if(!uv.enums.slot.includes(set.slot))add(`${p}.slot`,'缺少或不支持的挂载位置');
        const expected=set.slot==='dialog'?uv.dialogPresentation:uv.mountedPresentation;
        if(set.presentation!==expected)add(`${p}.presentation`,`此位置要求 ${expected}`);
      }
      if(!Array.isArray(set.components)||set.components.length>uv.limits.componentsPerSetMax)add(`${p}.components`,'组件数组无效或超过上限');
      if(context==='resourcePackage'&&(!text(set.title)||!list(set.components).length))add(p,'资源包 UI 需要标题及组件');
      if(context==='resourcePackage'&&set.presentation==='inline') {
        const visit=items=>{for(const item of list(items)){const path=item?.bindings?.value?.path;if(path){if(persistentPaths.has(path))add(p,`重复的 UI 字段 ${path}`);persistentPaths.add(path);}visit(item?.children);}};
        visit(set.components);
      }
      components(set.components,set,context,`${p}.components`,0,context==='resourcePackage'?packageIDs:new Set(),allValues,folderAllowed);
    }
  }
  function localization(m,template) {
    const tag=new RegExp(c.manifest.localization.tagPattern);
    if(template&&!own(m,'localization'))m.localization={defaultLocale:input.defaultLocale||'zh-Hans',translations:{}};
    const l=m.localization;
    if(!object(l)||!tag.test(l.defaultLocale)||!object(l.translations)) {
      add('localization','需要 defaultLocale 和 translations');return;
    }
    const tables=l.translations, slots=translationSlots(m);
    if(template) {
      if(!text(input.locale)||!tag.test(input.locale)){add('locale','请输入语言标签，例如 en 或 zh-Hant');return;}
      tables[l.defaultLocale]??={};
      tables[input.locale]??={};
    }
    const base=tables[l.defaultLocale];
    if(!object(base)){add('localization.defaultLocale','缺少默认语言表');return;}
    const keys=new Set(slots.keys()), seen=new Set();
    for(const [lang,table] of Object.entries(tables)) {
      const path='localization.translations.'+lang;
      if(!tag.test(lang)||seen.has(lang.toLowerCase())||!object(table)){add(path,'语言标签重复或语言表无效');continue;}
      seen.add(lang.toLowerCase());
      for(const [key,value] of Object.entries(table)) {
        if(typeof value!=='string'){add(path+'.'+key,'译文需要字符串');continue;}
        if(key.startsWith('strings.')) {
          if(!/^strings\.[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*$/.test(key)||!text(base[key]))add(path+'.'+key,'自定义文案需要有效路径和默认译文');
          else keys.add(key);
        } else if(!slots.has(key))warn(path+'.'+key,'未找到对应文案');
        const slot=slots.get(key);
        const limit=key==='name'?c.manifest.validation.limits.nameMax:key==='description'?c.manifest.validation.limits.descriptionMax:
          /\.(label|description)(\.fallback)?$/.test(key)&&key.startsWith('ui.')?c.ui.validation.limits.labelMax:0;
        if(slot?.field==='text'&&slot.o.type==='button'&&slot.o.action==='emit'&&value.length>c.manifest.validation.limits.packageActionTextMax)
          add(path+'.'+key,'按钮文字超过上限');
        if(limit&&Array.from(value).length>limit)add(path+'.'+key,'译文超长');
      }
    }
    if(errors.length)return;
    for(const [lang,table] of Object.entries(tables)) {
      const missing=[];
      for(const key of keys) {
        const slot=slots.get(key);
        if(template&&!own(table,key))table[key]=lang===l.defaultLocale&&slot?slot.o[slot.field]:'';
        if(!text(table[key])&&(!slot||text(slot.o[slot.field])||text(base[key])))missing.push(key);
      }
      if(missing.length)warn('localization.'+lang,'缺少 '+missing.length+' 条译文，将使用回退文案：'+missing.slice(0,5).join(', '));
    }
    if(template)return;
    const selected=own(tables,input.selectedLocale)?input.selectedLocale:l.defaultLocale;
    const table=tables[selected];
    const publish=(path,defaultValue)=>m.values.push({path,type:'string',defaultValue,writable:false});
    publish('package.locale',selected);
    for(const key of keys) {
      const translated=text(table[key])?table[key]:base[key];
      if(!text(translated))continue;
      const slot=slots.get(key);
      if(slot)slot.o[slot.field]=translated;
      else publish('package.i18n.'+key.slice(8),translated);
    }
  }
  // Resolve the host surface once. Missing providers and invalid declarations are separate cases.
  function hostPlan(m,observe,trigger) {
    const policy=c.qvmi.hostCapabilities;
    const live=input.sessionOutputs===true;
    const modules=Array.isArray(input.hostModules)?new Set(input.hostModules):null;
    const optional=new Set(list(m.capabilities?.optional));
    const covered=(patterns,path)=>patterns.some(p=>typeof p==='string'&&(p===path||p.endsWith('.*')&&path.startsWith(p.slice(0,-1))));
    const bindings=list(m.bindings).filter(object);
    const bound=new Set(bindings.map(b=>b.qu));
    const mandatory=new Set(bindings.filter(b=>b.required!==false).map(b=>b.qu));
    if (m.capabilities?.folder==='read' && covered(observe,'session.folder.authorized') &&
        !mandatory.has('session.folder.authorized')) optional.add('session.folder.authorized');
    const allowMissing=path=>!mandatory.has(path)&&(optional.has(path)||bound.has(path));
    const blocked=new Set();
    const publicFields=new Set(Object.keys(c.qvmi.fieldTypes).filter(p=>
      !input.platform||!c.qvmi.availability[p]||c.qvmi.availability[p].includes(input.platform)));
    const supports=(group,key)=>{
      if(group==='session.folder'&&m.capabilities?.folder!=='read')return false;
      if(!live&&!modules)return true;
      const base=group.startsWith('session.tracks.')?'session.audio':group;
      if(group==='session.saved'||group==='session.response')
        return !modules||modules.has(group==='session.saved'?'storage':'network');
      if(modules){
        if((base==='session.analysis'||base==='session.playback')&&!modules.has('audio'))return false;
        return modules.has(base.slice(8));
      }
      // Boolean-only clients implement the original surface. Never give them new synthetic defaults.
      return policy.legacy[base]?.includes(key)||
        (input.platform==='harmony'&&base==='session.rive'&&policy.legacyHarmonyRive.includes(key));
    };
    const unavailable=(path,reason)=>{
      if(blocked.has(path))return;
      blocked.add(path);
      if(allowMissing(path))warn(path,reason+'，已跳过可选能力');
      else add(path,reason);
    };
    unique(list(m.capabilities?.optional),'capabilities.optional');
    for(const path of optional){
      if(typeof path!=='string'||!/^[A-Za-z][\w-]*(?:\.[\w-]+)+$/.test(path)||
        !covered(path.startsWith('runtime.')?trigger:observe,path))
        add('capabilities.optional','仅允许已声明的具体订阅或触发器路径');
      if(mandatory.has(path))add('capabilities.optional','必需绑定不可同时声明为可选：'+path);
    }
    for(const binding of bindings)if(own(c.qvmi.fieldTypes,binding.qu)&&c.qvmi.fieldTypes[binding.qu]!==binding.quType)
      add(binding.qu,'公开字段类型不匹配');
    for(const path of bound) if(typeof path==='string'&&/^(system\.|device\.|app\.theme\.)/.test(path)&&
      covered(observe,path)&&!publicFields.has(path))unavailable(path,'当前平台不支持');
    for(const path of observe)if(typeof path==='string'&&/^(system\.|device\.|app\.theme\.)/.test(path)&&
      !blocked.has(path)&&
      !Array.from(publicFields).some(p=>covered([path],p)))warn('capabilities.observe','当前平台未提供 '+path);
    const triggers=c.qvmi.triggers.filter(path=>{
      if(path.startsWith('runtime.haptics.'))return supports('session.haptics','accepted');
      if(path.startsWith('runtime.audio.'))return supports('session.audio','playing');
      return true;
    });
    for(const path of trigger)if(typeof path==='string'){
      const enabled=triggers.some(p=>covered([path],p));
      if(!enabled){
        if(optional.has(path))unavailable(path,'当前客户端未提供触发器');
        else if(live&&c.qvmi.triggers.includes(path))add('capabilities.trigger','当前客户端未提供 '+path);
        else warn('capabilities.trigger','未提供 '+path);
      }
    }
    return {bound,blocked,supports,unavailable,covered,allowMissing,optional};
  }
  function sessionOutputs(m,observe,plan) {
    const rules=c.qvmi.sessionOutputs, fields=new Map();
    if(!rules||!observe.some(p=>typeof p==='string'&&p.startsWith('session.')))return fields;
    const unsupported=new Set();
    const groups=rules.groups, defaults={
      'session.audio':{state:'idle'},
      'session.package':{id:m.id,name:m.name,author:m.author,version:m.version,description:m.description,schemaVersion:m.schemaVersion,copyright:m.license?.copyright,license:m.license?.text},
      'session.files':{maxFiles:c.resources.privateFileCount,maxBytes:c.resources.privateFileTotalBytes,
        remainingBytes:c.resources.privateFileTotalBytes,chunkBytes:c.resources.privateFileChunkBytes},
      'session.storage':{maxBytes:c.script.storage.totalMaxBytes,valueMaxBytes:c.script.storage.valueMaxBytes}
    };
    const addGroup=(group,types,initial={})=>{
      for(const [name,type] of Object.entries(types)) {
        const path=group+'.'+name;
        if(!plan.supports(group,name))unsupported.add(path);
        const neutral={number:0,string:'',boolean:false,color:'#00000000',enum:''}[type];
        fields.set(path,{path,type,writable:false,...(['trigger','enum'].includes(type)?{}:{defaultValue:own(initial,name)?initial[name]??neutral:neutral})});
      }
    };
    for(const [group,types] of Object.entries(groups))addGroup(group,types,defaults[group]);
    addGroup('session.rive',rules.harmonyRive);
    if(input.platform!=='harmony')for(const name of Object.keys(rules.harmonyRive))unsupported.add('session.rive.'+name);
    for(const asset of list(m.assets?.audio))if(asset?.usage==='music'&&text(asset.id))
      addGroup('session.tracks.'+asset.id,groups['session.audio'],{id:asset.id,state:'idle'});
    const keyed=p=>p.startsWith('session.saved.')||p.startsWith('session.response.');
    for(const b of list(m.bindings))if(typeof b?.qu==='string'&&keyed(b.qu)){
      const prefix=b.qu.startsWith('session.saved.')?'session.saved':'session.response';
      const key=b.qu.slice(prefix.length+1);
      if(!observe.includes(b.qu)||key.endsWith('.')||!new RegExp(c.script.storage.keyPattern).test(key)||!rules.saved.types.includes(b.quType)){
        add(b.qu,'须按键名明确订阅，并指定可绑定的标量类型');continue;
      }
      if(!fields.has(b.qu))addGroup(prefix,{[key]:b.quType});
    }
    for(const binding of list(m.bindings))if(unsupported.has(binding?.qu)&&fields.get(binding.qu)?.type!==binding.quType)
      add(binding.qu,'运行实例字段类型不匹配');
    const requested=new Set();
    for(const p of observe)if(typeof p==='string'&&p.startsWith('session.')){
      if(keyed(p)&&!fields.has(p)) {add(p,'需要明确的键名和同名绑定');continue;}
      const matches=p.endsWith('.*')?[...fields.keys()].filter(k=>k.startsWith(p.slice(0,-1))&&!keyed(k)):fields.has(p)?[p]:[];
      if(!matches.length){
        if(!/^session(?:\.[A-Za-z0-9_-]+)+(?:\.\*)?$/.test(p))add('capabilities.observe','无效路径 '+p);
        else plan.unavailable(p,'未提供 '+p);
      }
      for(const path of matches){
        if(p==='session.*'&&path.startsWith('session.analysis.')&&!plan.bound.has(path)&&!plan.optional.has(path))continue;
        if(unsupported.has(path)){
          if(p===path||plan.bound.has(path)||plan.optional.has(path))plan.unavailable(path,'当前客户端未提供 '+path);
          continue;
        }
        requested.add(path);
      }
    }
    // A wildcard grants observation only. Resolve concrete bindings independently.
    for(const path of plan.bound)if(typeof path==='string'&&path.startsWith('session.')&&
        plan.covered(observe,path)&&!requested.has(path)&&!keyed(path)){
      if(!/^session(?:\.[A-Za-z0-9_-]+)+$/.test(path))add('bindings.qu','无效路径 '+path);
      else plan.unavailable(path,'未提供 '+path);
    }
    const selected=new Map();
    for(const path of requested)selected.set(path,fields.get(path));
    // Older clients must never expose dummy zeroes when fetching newer rules.
    if(input.sessionOutputs===true&&Array.isArray(m.values))m.values.push(...selected.values());
    return selected;
  }
  function manifest(source) {
    let m;try{m=JSON.parse(source);}catch(e){add('resource-package.json',`JSON 解析失败：${e.message}`);return null;}
    // Validate root without components, then report each concrete component branch separately.
    const shallow=object(m)?{...m}:m;
    if(object(shallow)&&Array.isArray(m.ui))shallow.ui=m.ui.map(x=>object(x)?{...x,components:[]}:x);
    schema(schemas.validatePackage,shallow,'resource-package.json');
    if(!object(m))return null;
    const mv=c.manifest.validation;
    unknown(m,[...c.manifest.required,...c.manifest.optional],'resource-package.json');
    for(const [path,fields] of Object.entries(c.manifest.nested)) {
      let nodes=[m];for(const part of path.split('.')) {const array=part.endsWith('[]'),key=array?part.slice(0,-2):part;nodes=nodes.flatMap(n=>array?list(n?.[key]):n?.[key]==null?[]:[n[key]]);}
      nodes.forEach((node,i)=>unknown(node,fields,`${path}#${i}`));
    }
    for(const key of ['name','author'])if(!text(m[key]))add(key,'必须包含非空文字');
    for(const key of ['artboard','stateMachine','viewModel','instance'])if(m.rive?.[key]!=null) {
      const n=m.rive[key];if(!text(n)||n.length>mv.limits.riveNameMax||/[\/\0]/.test(n))add(`rive.${key}`,'Rive 名称无效');
    }
    if(list(m.bindings).length&&!text(m.rive?.viewModel))add('rive.viewModel','存在绑定时必须指定 View Model');
    if(own(m,'localization')&&Array.isArray(m.values))localization(m,false);
    const values=new Map();for(const [i,item] of list(m.values).entries())if(object(item)){if(values.has(item.path))add(`values[${i}].path`,'重复字段');values.set(item.path,item);}
    const observe=list(m.capabilities?.observe),trigger=list(m.capabilities?.trigger);
    unique(observe,'capabilities.observe');unique(trigger,'capabilities.trigger');unique(list(m.javascript?.networkDomains),'javascript.networkDomains');
    if(m.capabilities?.folder==='read'){
      if(!m.javascript)add('capabilities.folder','读取文件夹需要资源包脚本');
      if(input.sessionOutputs===true&&!list(input.hostModules).includes('folder'))
        warn('capabilities.folder','当前客户端未提供文件夹读取，其余功能可继续使用');
    }
    const plan=hostPlan(m,observe,trigger);
    const session=sessionOutputs(m,observe,plan);
    for(const [path,field] of session)values.set(path,field);
    ui(m.ui,'resourcePackage',values,'ui',m.capabilities?.folder==='read'&&!!m.javascript);
    for(const path of observe)if(typeof path!=='string'||!path.startsWith('session.'))pattern(path,'qvmiPath','capabilities');
    for(const path of trigger){
      pattern(path,'qvmiPath','capabilities');
      if(typeof path==='string'&&path.startsWith('session.'))add('capabilities.trigger','运行实例字段只允许订阅');
    }
    for(const path of trigger)if(typeof path==='string'&&mv.forbiddenTriggerPrefixes.some(p=>path.startsWith(p)))add('capabilities.trigger','网络和存储必须通过独立接口调用');
    const skipped=new Set();
    unique(list(m.bindings).map(x=>x?.id),'bindings.id');
    for(const [i,b] of list(m.bindings).entries())if(object(b)) {
      const p=`bindings[${i}]`,r=mv.binding;
      if(typeof b.qu==='string'&&b.qu.startsWith('session.')){
        const field=session.get(b.qu);
        if(!plan.blocked.has(b.qu)&&(!field||field.type!==b.quType))add(p,'运行实例字段未订阅或类型不匹配');
      }
      pattern(b.id,'identifier',`${p}.id`);if(!session.has(b.qu)&&!(plan.blocked.has(b.qu)&&b.qu.startsWith('session.')))pattern(b.qu,'qvmiPath',`${p}.qu`);
      const image=b.quType==='resource'&&list(r.resourceTargetTypes??['image']).includes(b.riveType);
      if(!image&&b.quType!=='object'&&b.quType!==b.riveType)add(p,'QVMI 与 Rive 类型不匹配');
      if((['font','blob'].includes(b.riveType)&&!list(input.riveWritableResourceTypes).includes(b.riveType))||
         (b.direction!=='fromRive'&&r.runtimeOperations?.[input.platform]?.[b.riveType]?.length===0)){
        const reason='当前客户端的官方运行时没有该属性的公开写入接口';
        if(b.required===false){warn(p,reason+'，已跳过可选绑定');skipped.add(b);}
        else add(p+'.riveType',reason);
      }
      if((image||r.structuredRiveTypes.includes(b.riveType))&&b.direction!==r.resourceToImageDirection)add(`${p}.direction`,'资源属性或实例描述仅支持 toRive；List／View Model 的读取和逐项编辑请使用 qu.rive 的真实实例引用接口');
      if(!r.triggerTwoWayAllowed&&b.riveType==='trigger'&&b.direction==='twoWay')add(`${p}.direction`,'事件不允许双向状态同步');
      if(b.transform&&(b.quType!==r.transformSourceType||b.riveType!==r.transformTargetType||b.direction!==r.transformDirection))add(`${p}.transform`,'转换仅允许 number → number 的 toRive');
      if(Array.isArray(b.transform?.clamp)&&b.transform.clamp[0]>b.transform.clamp[1])add(`${p}.transform.clamp`,'区间顺序无效');
      for(const segment of list(b.rive))if(!text(segment)||segment.length>mv.limits.rivePropertySegmentMax||/[\/\0]/.test(segment))add(`${p}.rive`,'属性路径分段无效');
      const local=values.get(b.qu), declared=observe.some(x=>x===b.qu||(typeof x==='string'&&x.endsWith('.*')&&typeof b.qu==='string'&&b.qu.startsWith(x.slice(0,-1))));
      if(!local&&!declared)add(`${p}.qu`,'未在 values 或 capabilities.observe 中声明');
      if(b.direction!=='toRive'&&!local?.writable)add(`${p}.qu`,'反向写入需要可写的资源包字段');
    }
    unique(list(m.assets?.audio).map(x=>x?.id),'assets.audio.id');
    for(const [i,a] of list(m.assets?.audio).entries())if(object(a)){pattern(a.id,'identifier',`assets.audio[${i}].id`);if(a.loop&&a.usage!==mv.audio.loopUsage)add(`assets.audio[${i}].loop`,'仅音乐允许循环');}
    if(input.sessionOutputs===true&&!errors.length){
      m.bindings=list(m.bindings).filter(b=>!skipped.has(b)&&!plan.blocked.has(b.qu));
      if(m.capabilities) {
        const optional=plan.optional;
        for(const path of plan.bound)if(typeof path==='string'&&plan.allowMissing(path)&&
          /^(session|device|system|app\.theme)\./.test(path))optional.add(path);
        if(optional.size)m.capabilities.optional=[...optional];
      }
    }
    for(const [i,a] of list(m.assets?.audio).entries())if(!safeResource(a?.file))add(`assets.audio[${i}].file`,'需要 assets/ 下的相对资源路径');
    if(!errors.length)m.ui=normalizeUI(m.ui);
    return m;
  }
  function script(source,kind) {
    if(!text(source)){if(kind==='applicationScript')add('script','脚本内容为空');return null;}
    let ast,comments=[];
    try{ast=parse(source,{ecmaVersion:'latest',sourceType:'script',locations:true,onComment:comments});}
    catch(e){add(`script:${e.loc?.line||1}:${(e.loc?.column||0)+1}`,`语法错误：${e.message}`);return null;}
    const entry=kind==='applicationScript'?c.script.validation.entryFunction:c.manifest.validation.packageScriptEntryFunction;
    let found=false;
    function walk(node){if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&node.callee?.type==='Identifier'&&node.callee.name===entry)found=true;for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
    walk(ast);if(!found)add('script',`必须调用 ${entry}`);
    if(kind!=='applicationScript')return null;
    // Read annotations only from comments, never from strings or executable expressions.
    const uiTag=/(?:^|\n)[ \t]*\*?[ \t]*@ui[ \t]*(?:\r?\n|$)/;
    const annotations=comments.map(x=>x.value.split(uiTag,1)[0]).join('\n');
    const tags=new Map();
    for(const line of annotations.split(/\r?\n/)) {
      let rest=line.replace(/^[ \t]*\*?[ \t]*/, '');
      while(rest.startsWith('@')) {
        const tag=rest.match(/^@(id|description|interval|observe)[ \t]+/);
        if(!tag)break;
        rest=rest.slice(tag[0].length);
        const value=tag[1]==='description'?rest.trim():rest.match(/^[^\s*]+(?:\*)?/)?.[0];
        if(!value)break;
        if(!tags.has(tag[1]))tags.set(tag[1],[]);
        tags.get(tag[1]).push(value);
        if(tag[1]==='description')break;
        rest=rest.slice(value.length).trimStart();
      }
    }
    const capture=name=>tags.get(name)?.[0];
    const metadata={identity:capture('id')||'',description:capture('description')||'未填写说明',intervalMillis:0,observedValues:[],uiSets:[]};
    for(const name of c.script.validation.annotationsRequired)if(!capture(name))add(`@${name}`,'缺少必填注解');
    if(metadata.identity&&!new RegExp(c.script.idPattern).test(metadata.identity))add('@id','身份格式无效');
    const interval=capture('interval');
    if(interval!=null){const number=Number(interval);if(!/^\d+$/.test(interval)||!Number.isSafeInteger(number)||(number!==0&&number<c.script.minimumIntervalMs))add('@interval',`应为 0 或至少 ${c.script.minimumIntervalMs} 的整数`);else metadata.intervalMillis=number;}
    const observed=(tags.get('observe')||[]).filter(value=>/^[A-Za-z][A-Za-z0-9_.-]*(?:\*)?$/.test(value));
    metadata.observedValues=[...new Set(observed)];
    for(const comment of comments) {
      const tag=comment.value.match(uiTag);
      if(!tag)continue;
      const raw=comment.value.slice(tag.index+tag[0].length).split('\n').map(x=>x.replace(/^\s*\*\s?/, '')).join('\n').trim();
      if(raw.length>c.script.validation.uiDeclarationMaxChars){add('@ui','声明超过长度上限');break;}
      if(!raw)break;
      try{const value=JSON.parse(raw);metadata.uiSets=Array.isArray(value)?value:[value];ui(metadata.uiSets,'applicationScript',new Map(),'@ui');if(!metadata.uiSets.length)add('@ui','UI 声明至少需要一组描述');if(!errors.length)normalizeUI(metadata.uiSets);}
      catch(e){add('@ui',`JSON 解析失败：${e.message}`);}break;
    }
    return metadata;
  }
  let metadata=null;
  if(input.kind==='localization') {
    try {
      const m=JSON.parse(input.source);
      if(!object(m)||!text(m.name))add('resource-package.json','请先填写有效的资源包清单和名称');
      else localization(m,true);
      if(!errors.length)document=JSON.stringify(m,null,2);
    } catch(e){add('resource-package.json',e.message);}
  }
  else if(input.kind==='manifest')document=manifest(input.source);
  else if(input.kind==='applicationScript')metadata=script(input.source,'applicationScript');
  else if(input.kind==='packageScript')script(input.source,'packageScript');
  else if(input.kind==='package') {
    const m=text(input.source)?manifest(input.source):null;
    if(!text(input.source))waiting.push(`等待 ${c.manifest.validation.packageFiles.required[0]}`);
    script(input.script||'','packageScript');
    if(m?.javascript&&!text(input.script))waiting.push(`等待 ${c.manifest.validation.fixedFiles.javascript}`);
    if(m&&!m.javascript&&text(input.script))add('javascript','存在脚本但清单未声明 javascript');
    if(!input.hasRive)waiting.push(`等待 ${c.manifest.validation.fixedFiles.rive}`);
    if(m && m.preview !== c.manifest.validation.fixedFiles.preview)add('preview','制作台导出请使用 preview.avif；旧包仍可直接运行');
    if(!input.hasPreview)waiting.push(`等待 ${c.manifest.validation.fixedFiles.preview}`);
  } else if(input.kind==='ui') {
    uiSets=Array.isArray(input.sets)?input.sets:[input.sets];
    if(!uiSets.length)add('ui','UI 声明至少需要一组描述');
    ui(uiSets,input.context||'applicationScript');
    if(!errors.length)normalizeUI(uiSets);
  }
  else throw Error('Unsupported inspection request');
  return {errors:[...new Set(errors)],warnings:[...new Set(warnings)],waiting:[...new Set(waiting)],metadata,document,uiSets};
}
globalThis.__quInspect=(input,contract)=>JSON.stringify(run(input,contract));
