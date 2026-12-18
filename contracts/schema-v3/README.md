# 千机百变公开规则（schema v3）

这里是鸿蒙、Android、Apple 共用的发布源。三端读取 `release.json`，按 SHA-256 校验并缓存
`contract.json`；`resource-package.schema.json` 用于发布时验证资源包结构。公开地址为
`https://qu-bl.github.io/one-fuzhu/contracts/schema-v3/`。

`contract.json` 是资源包、UI、QVMI、JS、归档、资源读取与网络的共同规则，JSON Schema 是由它生成的资源包结构规则。
UI 的允许字段、逐类型必填字段、任选字段组和条件必填规则都由 `contract.ui.validation` 发布；Schema、AI 精简索引和示例发布检查从这里派生，不再各自维护必填表。
制作台的工程名长度、资源包 UI 文案长度、Rive 路径长度和脚本声明入口也由本契约发布。
动态原生 UI 的八种组件、布局、绑定、动作与破坏式升级边界见 [UI_PROTOCOL.md](UI_PROTOCOL.md)。
动态 UI 的所有运行时绑定统一读取所属作用域的 QVMI；宿主只负责响应式映射和原生组件状态，不创建镜像字段。
资源包值绑定使用相对路径：所有资源包 UI 值统一映射到运行时 `package.ui.<path>`；控件 `id` 不参与字段命名。
应用脚本的 `@observe` 只用于 `onValue` 实际消费的字段，UI binding 不需要重复观察。`viewModel.define`
只能使用 `script.valueAccessorTypes`，并与同路径值绑定保持同型；其他 UI 值类型由宿主管理。
每份应用脚本必须声明符合 `script.idPattern` 的唯一 `@id`；该值是字段、UI 和独立存储的身份，文件名只用于保存文件，不能替代 `@id`。更新已有脚本时必须保持 `@id` 不变，否则会被视为另一份脚本并进入新的独立存储。
`qvmi.lifecycle` 规定应用脚本创建的字段和 UI 只在所有者会话存活期间存在，脚本停止时全部释放。
所有脚本的跨冷启动和应用版本更新数据使用独立的 `qu.storage` JSON 存储；需要恢复的每个值都必须由脚本显式读写，任何 QVMI 字段都不承担数据持久化。 初次启动在 `onStart` 恢复；其他设备或外部同步改变存储内容后，宿主调用可选的 `onStorageChange(qu)`，脚本再次显式读取并更新运行时状态。本机存储写入不触发该回调。
`contract.ui.runtimeSemantics` 要求声明只携带值、状态、行为与相对或自适应布局；所有组件外观、尺寸和实际间距均由平台原生默认值决定。
修改规则时同时更新有效／无效样例，运行 `python release.py` 生成发布描述。
GitHub Actions 会重新生成 Schema、校验样例及哈希；检查通过后才应合并。

三端运行时从云端读取资源包字段与格式、UI 字段与限额、公开 QVMI 路径／类型／写权限及展示元数据、
JavaScript 宿主入口与参数、脚本长度、持久化存储限额、归档安全限额、资源读取、网络方法与超时、
资源包显示缩放规则。Rive 编辑器翻译词典仍按需单独下载，但 URL、哈希、容量、词条范围和冷启动加载策略由本契约发布；翻译字体统一使用云端发布的 Noto Sans SC Regular 静态 TTF，三端按契约校验后交给 CanvasKit 缓存与渲染。
AI 生成默认读取
由契约生成的 `ai-rules/generation-profile.json`，完整 Schema 留给宿主校验；发布检查同时验证 AI 资料的哈希与示例字段。
平台执行器仍负责实现入口、检查本地文件和处理设备权限。
静态站点只能发布已审核的规则，不能代替设备端执行文件检查、权限或硬件访问。
规则版本变更若需要新的客户端能力，必须与三端应用版本的发布协调。
AI 生成请求还必须携带宿主实际加载的契约版本和哈希；与发布身份不一致时不得生成或写入文件。

从 3.3.0 起，第三方资源包在对象中附带平台专用字段，或声明当前平台没有的公开能力时，
三端记录兼容性警告并继续加载。已经定义的必需字段、类型和约束仍须正确；某个已知 UI 字段
用在错误的组件上仍是错误。运行时若必需绑定实际无法执行，按运行错误处理；可选绑定失败
记录警告并跳过。云端 `compatibility` 明确发布各类情况的严重级别，三端读取同一份规则。

云端规则规定可接受的声明和公开能力；原生层仍执行解压、Rive 绘制、音频、传感器、网络传输与权限请求。鸿蒙网络传输器在取得云端契约前使用启动安全限额，加载后切换为契约限额。[平台差异](DIFFERENCES.md)记录不能仅靠字段清单消除的能力和取值差异。

## 12.0.13 从动态 UI 导入文件夹

有 JS 的资源包可在清单的 `capabilities` 中添加 `"folder": "read"`，然后在常驻 UI 或组合弹窗中自行放置按钮。通用设置名片不附加入口。同一个资源包的所有导入按钮共用本机目录。

```json
{
  "id": "importLibrary",
  "type": "button",
  "action": "pickFolder",
  "label": "导入文件夹",
  "bindings": { "value": { "path": "library", "type": "resource", "default": "" } }
}
```

每次通过系统选择器追加文件夹，支持多选的平台可以一次选择多个。复制完成后才将整批目录加入当前资源包。比如导入「音乐」和「照片」，根目录里就有这两个文件夹，再导入同名目录会得到「音乐 (2)」。旧版已导入的副本以原文件夹名出现在根目录，旧脚本需要从根目录列出名称再读取子路径。

导入不限制文件总数、总容量或类型，受系统可用空间和访问权限约束。旧按钮的 `maxBytes` 不再限制文件夹。取消、读取失败或空间不足保留已有副本。重启只读本机副本，移动或删除外部目录不会影响它。导入或移除后，操作按钮的 `resource` 绑定得到新的不透明标识，移除最后一份时清空。外部文件始终不受影响。

```js
if (qu.capabilities.has("folder.list")) {
  try {
    const { entries } = await qu.folder.list()
    for (const folder of entries) {
      const page = await qu.folder.list(folder.name)
      const file = page.entries.find(item => !item.isDirectory)
      if (file) {
        const bytes = await qu.folder.read(folder.name + "/" + file.name, 0, 4096)
        console.log(bytes.length)
      }
    }
  } catch (error) {
    console.log(String(error))
  }
}
```

- `qu.folder.list(path = "", offset = 0, limit = 100)` 异步返回 `{ entries: [{ name, isDirectory }], hasMore }`。每页最多 256 项。下一页的 offset 累加已读项数。
- `qu.folder.read(path, offset = 0, length = 262144)` 从指定字节位置读取，单次最多 256 KiB，文件结束后返回空数组。两种 offset 都是 0 到 9007199254740991 的整数。
- 路径从本机副本的根目录起算，以 `/` 分隔。禁止绝对路径、空路径段、`.`、`..`、反斜杠、冒号、空字符和符号链接。只有列举根目录时可传空字符串。没有写入、删除和重命名接口。
- 在 `capabilities.observe` 中加入 `session.folder.authorized`，可直接绑定 Rive 布尔属性或监听本机副本是否可读。JS 可用 `qu.capabilities.has("folder.read")` 检查。追加和部分移除时仍为真，可监听按钮绑定刷新列表。
- 副本按资源包、脚本内容及网络域名范围隔离。更换脚本或域名后需重新导入。旧版只声明了 `folder: "read"` 的包仍可加载，原授权不会自动复制外部文件，需补充按钮后由用户重新选择。

## 12.0.10 可选能力与按需加载

沿用 `schemaVersion: 3`。Rive 的非必需绑定沿用 `required: false`。客户端缺少对应模块或平台没有公开该属性的写入接口时，检查器给出警告，运行时跳过该绑定，保留原始清单。必需绑定缺失、类型错误、非法路径、方向错误和越权写入仍按错误处理。

脚本可在 `capabilities.optional` 列出已声明的具体订阅或触发器路径。此列表不授予权限，不接受通配符，不能把必需绑定改成可选。同一字段仅由非必需绑定引用时，运行时也将其视为可选。示例仅展示清单中的 capabilities 字段。

```json
{
  "capabilities": {
    "observe": ["session.audio.playing", "session.analysis.level"],
    "trigger": ["runtime.haptics.perform"],
    "optional": ["session.analysis.level", "runtime.haptics.perform"]
  }
}
```

- `qu.capabilities.has(path)` 检查当前会话是否开放字段、触发器或服务操作（如 `network.request`）。查询不会请求系统权限或开始播放。具体硬件、权限、网络请求能否成功以调用结果为准。Rive 的细分能力仍通过 `await qu.rive.capabilities()` 查询。
- 缺少可选字段时，读取返回 `undefined`，订阅返回可安全调用的取消函数。可选触发器不可用或执行失败时返回 `undefined`。正常返回的 `0`、`false` 保留原义。
- `await qu.capabilities.run(path, callback)` 可隔离一段依赖外部服务的操作。不可用时不执行回调，返回 `{ok:false,reason:"unavailable"}`。回调抛错或返回的 Promise 被拒绝时返回 `{ok:false,reason:"failed",error}`。成功时返回 `{ok:true,value}`。调用者需要返回或等待回调内的异步操作。未声明为可选的调用仍按原规则抛错。
- `session.*` 只授予普通运行字段。音频分析需显式声明 `session.analysis.*`、具体分析字段或在通配授权下绑定或列入可选清单的具体分析字段。`session.saved` 和 `session.response` 仍需按键名显式声明和绑定。
- 新客户端通过 `hostModules` 报告已接入的模块。只报告 `sessionOutputs: true` 的旧客户端按共同支持的基础字段展开，无法确认的新增字段不会填默认值。云端规则不能给旧客户端增加 JS 接口。跨版本脚本可先用 `if (qu.capabilities && qu.capabilities.has(path))` 判断。

## 12.0.9 实时数据与触觉反馈

保留 schemaVersion 3。新增能力需要 12.0.9 规则和相应客户端。沿用下文的直接绑定写法，将具体字段放入 `capabilities.observe`，通过 `bindings` 的 `toRive` 连接同类型属性。事件用 trigger，读数用 number、boolean 或 string。每个运行实例独立发布。12.0.10 起，音频分析按上文声明的具体需求启动。

- `session.rive` 增加画板音量 volume、脚本暂停 paused、活动状态 active、fit、alignment、layoutScaleFactor 和状态机停止推进事件 settled。settled 不能用来判断动画播放完毕。
- `session.window` 发布实际画布 width、height、density，所在窗口的 safeTop、safeBottom、safeLeft、safeRight，visible、focused 及 resized 事件。尺寸和边距为 pt、dp 或 vp。先检查 visibilityKnown、focusKnown 和 safeAreaKnown。可见性由系统视图提供，不表示精确遮挡比例。
- `session.audio.state` 和 `session.tracks.<音乐ID>.state` 取 idle、playing、paused 或 ended。另可直接绑定 paused。`session.playback` 提供加载中的操作数 pending、loading、播放错误 error、failed 事件及系统中断状态 interrupted 和 interruption 事件。中断依赖系统回调。
- `session.analysis` 按当前音乐的播放位置读取该文件解码后的 PCM。支持本地和已下载音乐，在音量和输出效果之前分析，不采集麦克风或设备混音。先检查 available。level 为均方根，peak 为峰值，sampleRate 为 Hz。band0 至 band7 为频段幅度，分界为 125、250、500、1000、2000、4000、8000 Hz，上限为采样率的一半。wave0 至 wave15 是有符号波形采样点。暂停或停止时清空读数。
- `session.network` 提供 inFlight、busy、operation、elapsedMs、error 和 started、completed 事件。上传下载额外提供 transferredBytes、totalBytes、lengthKnown、progress。长度未知时只看字节数。并发计数按实例汇总，进度跟随最近上报的任务。不会自动公开 URL、请求头和原始错误正文。
- 声明 `capabilities.trigger` 中的 `runtime.haptics.perform` 后，可调用 `await qu.viewModel.trigger("runtime.haptics.perform").fire({effect:"medium"})`。各端可用效果见 `qvmi.haptics.platforms`。不支持时返回 false，不用定时震动替代。`session.haptics.effect`、accepted 和 completed 分别表示请求类型、调用受理结果和请求处理完成事件，不保证设备实际震动。

## 12.0.8 通用宿主能力

沿用 schemaVersion 3。旧资源包无需修改。使用下列新增接口前，设备需要同时具备对应的客户端实现和 12.0.8 或更高版本的共享规则。

- `qu.files` 按资源包或应用脚本的身份隔离二进制文件。文件名须匹配 `^[a-z0-9][a-z0-9._-]{0,95}$`，不接受路径。选择单个文件用 `pickFile`，导入文件夹用 `pickFolder`。JSON 数据仍用 `qu.storage`。
- `write(name, bytes)` 覆盖，`append(name, bytes)` 追加，均可新建并返回文件总字节数。`read(name, offset = 0, length = 262144)` 从指定字节偏移读到请求长度或文件末尾。读写类型为 `Uint8Array`。单次最多 256 KiB，每个所有者最多 128 个文件、共 64 MiB。建议分块处理大文件，避免在逐帧回调中读写。
- `list()` 按名称返回 `[{name, size}]`，大小以字节计。`remove(name)` 返回是否删除了文件。
- 在 `capabilities.observe` 声明 `system.battery.isPowerSaving`，通过 `qu.viewModel.boolean("system.battery.isPowerSaving")` 读取或监听系统省电状态。资源包自行决定如何响应。
- 在 `capabilities.trigger` 声明所需的 `runtime.audio.state` 和 `runtime.audio.seek`，沿用现有音乐的音频标识及访问权限。这两个操作不用于短音效。状态查询返回 `{loaded, playing, positionMs, durationMs}`。跳转接受已加载音乐时长内的非负整数毫秒值，成功返回表示播放器已接受请求。

```js
const state = await qu.viewModel.trigger("runtime.audio.state").fire({ audio });
if (state.loaded && state.durationMs >= 1000) {
  await qu.viewModel.trigger("runtime.audio.seek").fire({ audio, positionMs: 1000 });
}
```

### 资源包直接绑定 Rive

在 `rive` 中指定视图模型和实例。将下面的字段合入资源包清单，保留原有的订阅和操作声明。示例使用 `RiveThreePaths` 中 Test 的 Boolean 和 Number，实际制作时替换为自己的 Rive 属性路径。播放仍由原有音频接口控制，状态会自动送入 Rive，无需 JS 轮询或转发。

```json
{
  "capabilities": {
    "observe": ["session.audio.playing", "session.audio.progress"],
    "trigger": []
  },
  "bindings": [
    {"id":"Playing","qu":"session.audio.playing","quType":"boolean","rive":["Boolean"],"riveType":"boolean","direction":"toRive","mode":"latest","required":true},
    {"id":"Progress","qu":"session.audio.progress","quType":"number","rive":["Number"],"riveType":"number","direction":"toRive","mode":"latest","required":true}
  ]
}
```

- `session.audio` 跟随本实例最近成功播放或继续播放的音乐。暂停保留位置，停止后回到上一条已加载的音乐，无剩余音轨时复位。音效不会抢占当前音乐。下载资源只标记 `downloaded`，不公开临时地址。
- `positionMs`、`durationMs` 使用毫秒。`progress` 取值 0 到 1，时长未知时为 0。`completed` 是自然结束触发器，暂停、手动停止和循环不会触发。多轨可分别订阅 `session.tracks.<音乐ID>.playing` 等同名字段。
- `session.package`、`session.rive`、`session.files`、`session.storage` 和 `session.network` 提供当前实例的元数据、运行状态、用量和事件。路径、类型和平台差异见 `contract.json` 中的 `qvmi.sessionOutputs`。上述字段只读，使用 `capabilities.observe` 和 `toRive`，不要重复写入 `values` 或 `capabilities.trigger`。
- `session.saved.level` 读取本包存档键 `level`。`session.response.label` 读取最近完成的 HTTP 请求所返回 JSON 对象的顶层键 `label`。两类都必须写出完整键名并提供同名绑定，通配符不会包含它们。键名遵循存档键规则且不能以点号结尾。支持 number、boolean、string、color 和 enum。缺值或类型不匹配时回到零、假、空串或透明色，枚举保留上一次选择。颜色可用 #RRGGBB 或 #AARRGGBB。
- 订阅不会发起网络请求，也不会写回存档。HTTP 的 `ok` 表示请求传输成功，业务结果请再看 `status`。文件内容、完整响应和请求头不会自动发布。设备和系统数据继续使用原有公开路径，按平台实际能力提供。

## 12.0.7：资源包多语言

[示例清单](fixtures/valid/localization.json) 保持 schemaVersion 3。制作台「多语言」输入 en、zh-Hant 等语言标签，生成或补齐清单中的 localization.translations。首次源语言预设 zh-Hans，其他源语言请同步修改 defaultLocale 与对应表名。生成不会更新已填译文。原始清单及所有语言一起导出，不打包当前设备解析后的临时字段。

各端按用户语言偏好依次匹配完整标签、脚本和基础语言（台湾、香港、澳门优先繁体中文），不命中时使用 defaultLocale。单条译文空白或缺失时使用默认译文，再回退原文。未声明 localization 的包不注入任何字段。资源包清单、列表、卡片展示都无需联网翻译。

- name、description、ui.<集合ID>.title 及 ui.<集合ID>.<控件ID链>.label、description、text、placeholder、options.0.label 等用于显示，子项 ID 用点分隔。选项下标从零开始，重排后须核对译文。动态绑定优先，模板只处理静态文案与显示回退值。两者同时存在时用 label.fallback 等键单独翻译回退值。
- strings.greeting 等自定义文案必须有默认语言译文。启用后每个运行实例都会得到只读字符串 package.locale 与 package.i18n.greeting，按普通 QVMI 读取，或用 toRive 绑定到 Rive 字符串属性。不要在 values 重复定义。不会自动翻译脚本字面量或 Rive 画板中的固定文本。
- 制作台和新版运行时使用 12.0.7 及以上的共享检查器。旧客户端加载新规则但未传入语言时使用包默认语言。

## 12.0.6：Mac 程序坞运行布局

新增只读能力组 `device.dock`，仅在 Mac 的程序坞运行位置提供。`x`、`y`、`width`、`height`
描述用户手动校准的程序坞矩形，`canvasWidth`、`canvasHeight` 描述实际透明绘制区，单位为逻辑屏幕点，
坐标从画布左上角开始；`density` 为显示器像素密度，`isVisible` 为动画宿主的播放可见状态。
这些字段不表示自动测量系统 Dock，也不跟踪其放大或自动隐藏动画。
资源包声明订阅权限后，可通过原有 `toRive` 绑定或 JS 读取并驱动真实 Rive 属性；字段不可回写。
自定义 Rive Layout 缩放时需显式转换坐标；其他平台不提供这一能力。

## 12.0.5：资源包体积上限提升

资源包归档的总大小与单文件上限由 128 MiB / 64 MiB 提升到 2 GiB（2147483648 字节），Rive 资源与图片读取上限由 32 MiB 提升到 2 GiB，网络传输上限由 64 MiB 提升到 2 GiB，以支持体量更大的独立游戏类资源包。文件数量与路径长度限制不变。

## 12.0.4：应用前后台状态

`system.lifecycle.isForeground` 是只读布尔状态，前台为 `true`，后台为 `false`。资源包可在 `capabilities.observe` 声明此路径后读取和订阅，也可绑定到 Rive 的布尔属性。iOS 和 iPadOS 读应用的整体前后台状态，macOS 读应用是否活跃。Android 和鸿蒙使用应用进程的生命周期。

状态由应用的生命周期事件更新。切换应用内页面时，状态继续反映整个应用。脚本暂停时沿用原有的投递机制，恢复后可读取当时的状态。

## 可选版权授权说明

资源包可声明 `license` 对象；省略表示未提供授权说明，不自动推定任何授权。
填写时 `copyright`（版权归属）和 `text`（授权说明）均须为含非空文字的字符串，支持中文。
此信息仅作为包内版权及授权告示保留，不在应用界面展示，也不参与购买权益、身份认证或运行权限判断。
无需增加固定文件，资源包格式仍为 `schemaVersion: 3`。

```json
"license": {
  "copyright": "© 2026 作者名称",
  "text": "允许个人使用。商业使用须另行获得作者授权。"
}
```

## 11.0.2：按原生 Rive 属性能力校验

`manifest.riveTypes` 与 QVMI 值类型分开，包含官方的 Font、Blob 属性。Font／Blob 使用
`quType: resource` 传递资源引用；Image、Font、Blob、Artboard 只允许 `toRive`，不把资源引用
作为可回读或可双向同步的普通值。空资源引用由当前客户端交给官方空值接口清除。

检查器读取宿主声明的 `riveWritableResourceTypes` 与平台标识。当前 Apple、鸿蒙可以设置
Font、Blob；Android 的 Compose SDK 可以设置 Font，但没有公开 Blob 写入接口，声明会被拒绝。
没有声明新资源能力的旧宿主也不会被误判为支持 Font／Blob。

List／View Model 的回读继续由宿主能力标识控制；回读只是可读属性投影，跳过只写资源、
Trigger 事件和计算索引，不代表完整实例复制。Trigger 允许分别发送或监听，禁止 `twoWay` 状态同步。
`manifest.validation.binding.runtimeOperations` 记录各平台真实公开操作；没有公开接口的操作不通过其他类型模拟。

规则版本与三端当前实现配套；未升级客户端不会因为拉取新规则而自动获得新的原生能力。

## 11.0.3：按真实实例操作列表

撤销 11.0.1／11.0.2 的整表 JSON 回读及自动双向镜像约定。官方列表是 View Model
实例集合；JSON 可读属性快照不包含身份、资源和内部状态，不能充当实例或用于猜测复用。

资源包脚本通过 `qu.rive.viewModelInstance()` 取得当前根实例，通过
`qu.rive.createViewModelInstance({viewModel, source, instance})` 创建官方来源实例。
引用只在当前脚本及当前 Rive 图有效；停止脚本、切换画板或关闭文件会释放引用和监听。
`instance.close()` 释放脚本自己的包装引用，不删除列表中的实例。

`instance.list(path)` 提供 `size()`、`at(index)`、`append(instance)`、
`insert(index, instance)`、`removeAt(index)`、`remove(instance)`、`swap(a,b)`。
`at` 返回真实列表项引用。`instance.viewModel(path).get()/set(instance)` 读取或替换嵌套实例。
数字、布尔、文本、枚举、颜色属性使用 `.get()`／`.set(value)`／`.observe(listener,onError)`；
Trigger 只有 `.fire()`／`.observe()`，不作为可读取的布尔状态。

`ListProperty` 没有数组整值 setter，也没有跨平台统一的原生结构流，应用不再模拟。
逐项值更新订阅官方属性流；结构在官方增删交换后显式读取，调试台也提供刷新按钮。
同一个实例添加两次会共享状态，创建两个实例则分别持有状态，完全沿用官方行为。

旧 `toRive` 实例描述仍作为显式整值替换输入保留，不承诺保留旧组件状态；旧
`fromRive`／`twoWay` 容器描述会被明确拒绝。普通标量属性的双向绑定继续可用。
需要从列表项同步 QVMI 时，在保留的实例上订阅对应属性，再显式写入已声明的 QVMI 字段；
反向写入同一实例的属性即可，不把整个列表做 JSON 往返。

原生订阅能力通过 `await qu.rive.capabilities()` 查询：目前鸿蒙 `listObserve` 为真，
Apple／Android 为假；`nestedObserve` 均为假。只有实际公开了结构订阅的宿主可调用
`instance.list(path).observe(listener,onError)`，其他宿主明确拒绝，绝不以定时器模拟。
图片、字体、Blob、画板通过对应 `.set(resourceReference)` 赋值，空字符串清空；
Android 的 `blobSet` 为假，沿用 SDK 限制。资源属性不提供 `.get()` 或 `.observe()`。
所有属性通知遵守官方状态机／画板推进与帧消息处理时机，不把 setter 的调用当作已收到 Rive 通知。
Trigger 事件回调不携带伪造的布尔状态；重复事件不参与 QVMI 状态去重。

## 11.0.4：JS 高级对象与共享 Worker

本版补全 script.rive 的公开方法、参数、平台能力矩阵、对象归属与释放语义。
当前播放器的元数据、播放、全局实例、资源解码、语义与输入，以及独立文件/画板/状态机、
离屏原始像素输出、共享 Worker 均按已实现的官方接口记录。详见 [RIVE_JS.md](RIVE_JS.md)。
不新增 hostOperations，不改变 schemaVersion，不修改 QVMI/UI 或现有三种连接方式。
规则仅发布说明和检查依据；旧客户端不会自动增加原生能力，脚本必须先查询能力。

## 11.1.0：字段元数据对齐

新版 Apple 的 `viewModel.define` 接入完整字段元数据，`viewModel.list` 返回实际定义，数据流检查器展示说明和格式；显示倍率、精度、后缀及值标签不改变共享原值。范围、候选值、UTF-16 长度和空值在写入时校验，访问规则参与 JS 读写与订阅，投递方式保留 state 去重、event 不回放、stream 回放最新值的语义。

完整选项表使用 `script.definitionOptions.shared`。为避免旧 Apple 接受后忽略元数据，保留 `portable: ["label"]` 作为旧读取器安全基线，并保留旧 Android／鸿蒙使用的扩展选项表；新版 Apple 显式读取 `shared`，旧云端缺少该键时退回安全基线。客户端必须实际包含本次实现，云端更新不能替代客户端升级。

## 12.0.0：仅保留组合弹窗

`presentation: dialog` 集合的每个顶层组件必须是 `group`，`openUi` 只能打开它的 id。
单个控件也放在 group 中，继续使用普通绑定和事件；没有统一草稿提交或自动确认/取消按钮。
原单控件弹窗需要同时修改声明和 JS 调用，保留内部控件 id 与绑定路径即可沿用数据。
这属于 UI 契约变更，资源包 `schemaVersion` 仍为 3。新版规则须与三端客户端配套发布。

## 12.0.1：所有 UI 说明均为可选

删除资源包 UI 的 description 必填约束，与应用脚本保持一致；组、文字、间隔、按钮、输入框、
开关、滑块和选择器都允许省略。空说明不显示辅助文案或保留空位，填写时仍显示有效内容。
生成资料和示例不再为每个组件补充占位说明；已有声明与数据无需迁移，资源包 schemaVersion 仍为 3。
