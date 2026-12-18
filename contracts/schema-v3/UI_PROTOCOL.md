# 三端动态原生 UI 规范 12.0.3

本规范是 Apple、Android、鸿蒙动态 UI 的共同最小集合。权威机器规则位于
[`contract.json`](contract.json) 的 `ui` 段；本文用于说明它能表达什么。

## 设计原则

- **短板原则**：任一端无法用含义相同的原生能力实现，字段就不进入公共协议。
- **原生组件**：宿主直接使用平台默认组件和默认外观，不接收颜色、字体、圆角、描边、背景、图标等样式。
- **自适应布局**：不接收像素、点、vp、固定间距、固定尺寸或绝对坐标。
- **数据与 UI 分离**：声明描述组件和绑定；动态值通过当前脚本或资源包作用域的 QVMI 传递。
- **运行与持久化分离**：QVMI 和 UI 随所有者停止而释放；跨冷启动数据由脚本显式使用 `qu.storage` 保存。
- **云端为准**：制作台、检查器和运行时读取同一份已校验云端契约。

## 一份声明，两种承载方式

- `presentation=inline`：常驻区域。应用脚本使用 `scriptUi`、`applicationScript`、`packageBuilder` 或 `riveEditor` 位置。
- `slot=riveEditor` 将界面挂到 Rive 编辑器侧栏下半区，上半区保留编辑器工具。
- `presentation=dialog`：按需弹窗，应用脚本对应 `slot=dialog`；并非另一种动态 UI 引擎。
- 常驻区域和弹窗都可以通过 QVMI 更新内容、值与状态。
- 每个运行中的所有者只有一份当前 UI 声明。`@ui` 在 `onStart` 前作为初始声明加载。
- `qu.ui.declare()` 替换该所有者全部位置的当前声明。需要保留的配置、分栏、弹窗应一起提交；不叠加或回退到 `@ui`。
- `qu.ui.clear()` 清空当前声明；脚本停止也移除界面。再次启动才重新加载初始声明。
- 组件固定值与 `bindings` 的值回退仍然有效，它们不构成第二套 UI 声明。

## 八种组件

所有组件共有 `id`、`type`、非空 `label`，并可带 `description`、`visible`、`bindings`。

所有组件类型在资源包和应用脚本中都可省略 `description`；不填写、空字符串或仅含空白时，
不显示辅助说明，也不占用说明区域。只有需要向用户提供帮助内容时才填写。
`description` 是用户可见文案，不是必填的开发注释；不得根据控件 id、label 或 action 自动补写。
支持 `bindings.description` 的组件可以继续绑定动态说明，或使用其 fallback，无需同时填写静态说明。
填写静态说明或 fallback 时仍须为合法字符串，保留现有长度限制。

| 类型 | 用途 | 可用静态字段 |
| --- | --- | --- |
| `group` | 分组、嵌套和布局 | `children`、`layout`、`align`、`valign`、`scroll`、`enabled` |
| `text` | 展示文字 | `text`、`copyable` |
| `button` | 触发事件、选择文件或导入文件夹 | `text`、`action`、`acceptedFileExtensions`、`maxBytes`、`enabled`、`hug` |
| `toggle` | 布尔开关 | `enabled`、`hug` |
| `slider` | 范围数值 | `min`、`max`、`step`、`enabled`、`hug` |
| `input` | 文本、多行文本、数字或密码输入 | `placeholder`、`inputMode`、`enabled`、`hug` |
| `choice` | 单选或多选 | `options`、`enabled`、`hug` |
| `spacer` | 使用剩余空间的弹性空白 | 无专属字段 |

`hug` 只用于交互控件，表示按内容自适应；它不是尺寸。`text` 使用原生文字的自然换行，
因此不提供 `multiline`。输入框通过 `inputMode=multiline` 表示多行输入。

## 布局

`group.layout` 必填，只允许以下三种值：

| `layout` | 含义 | 可用布局字段 |
| --- | --- | --- |
| `column` | 子组件从上到下排列 | `align`、`scroll` |
| `row` | 子组件从左到右排列；空间不足时由宿主自适应，全部可见子组件必须保持可达 | 无 |
| `stack` | 子组件叠加 | `align`、`valign` |

- `align`：`start`、`center`、`end`。
- `valign`：`top`、`center`、`bottom`。
- `scroll`：仅 `column` 可启用原生滚动。该分组取得父级纵向布局的剩余高度，并在其内部使用平台原生滚动。
- 动态 UI 页面本身固定在当前窗口或分栏的可用区域内，不创建整页滚动。窗口尺寸变化时，宿主重新测量所有原生组件并把变化后的剩余高度交给 `scroll=true` 分组。
- 普通兄弟组件保持自然高度，因此可以组成“顶部固定内容 + 中部滚动内容 + 底部固定操作区”。在非滚动的有界 `column` 中，`spacer` 和多个滚动分组共同分配剩余高度。
- `row`：可用宽度不足时，宿主使用平台原生的压缩、文字自然换行或容器换行能力保留全部可见子组件，
  不得把超出单行的后续组件静默裁掉；脚本不声明换行点。
- `spacer`：使用原生弹性布局占据剩余空间。
- `group.enabled=false`：其全部后代在宿主渲染状态中禁用，不写回 QVMI。

字段放在不适用的布局中属于协议错误。组件间距、边距和实际尺寸全部由平台自行测量。
弹窗的系统安全区和内容边距由三端宿主弹窗容器负责；脚本与资源包不得声明 `padding`、
`margin`、安全区或内容缩进，也不应通过 `spacer` 模拟弹窗边距。

## 宿主原生表现

- 原子 UI 只声明内容、值、状态、动作和相对布局；不声明外观。
- 宿主使用 SwiftUI、Material 3、ArkUI 的原生控件及系统样式，不自行补画边框、背景、圆角、颜色或阴影。
- 宿主可以选择由平台完整定义的原生样式变体，例如 SwiftUI 的 `.roundedBorder`；宿主不得自行指定该样式的边框粗细、颜色、圆角半径或动画。
- 输入、开关、滑杆和选择控件的 `label` 必须由宿主以平台标准的可见标签呈现，并同时保留无障碍名称；按钮显示 `text`，`label` 作为动作语义和无障碍名称。
- 页面、表单、列表和弹窗使用平台原生容器负责安全区、内容边距和行对齐。页面不滚动；只有声明 `scroll=true` 的纵向分组负责内容滚动。原子控件不得自行模拟页面边距。
- 平台系统样式允许不同：例如 Apple 输入框可以使用 `.roundedBorder`，Material 3 与 ArkUI 使用各自平台定义的输入样式。
- 控件组合必须符合平台结构。文件选择按钮作为独立原生按钮调用系统选择器，不嵌入输入框的图标槽位。

## 值控件与选择模式

`input`、`toggle`、`slider`、`choice` 必须声明 `bindings.value`，其中包含
`path`、`type`、`default`。选择文件和导入文件夹的按钮也必须声明该绑定。

| 组件 | 值类型规则 |
| --- | --- |
| `toggle` | 仅 `boolean` |
| `slider` | 仅 `number`；必须满足 `min < max`、`step > 0`、`step <= max - min` |
| `input` | `text/multiline/password` 对应 `string`；`number` 对应 `number` |
| `choice` | `string/enum/resource` 自动使用单选；`list` 自动使用多选 |
| 文件与文件夹按钮 | 仅 `resource`，仅 `pickFile` 必须提供正整数 `maxBytes` |

`choice` 不再声明选择数量。宿主仅根据绑定类型选择原生单选或多选组件。

## 动态绑定

静态回退值位于组件顶层；动态值位于 `bindings`。路径使用点分字符串。

| 绑定 | 结构 | 用途 |
| --- | --- | --- |
| `value` | `path/type/default` | 值控件和文件选择结果 |
| `text` | `path/fallback` | 文本与按钮文字 |
| `label`、`description`、`placeholder`、`error` | `path/fallback` | 相应文案 |
| `visible`、`enabled`、`readOnly` | `path + equals/in + fallback` | 条件状态 |
| `options` | `path/fallback` | 动态选择项 |
| `min`、`max`、`step` | `path/fallback` | 滑杆动态范围 |

每种组件可用的绑定键由 `validation.bindingsByType` 给出。动态值暂不可用时使用
`fallback` 或静态值；类型错误时警告并保留上一份有效状态。同一组件多次引用同一路径时，宿主只观察一次。
动态 `options` 可由脚本使用 `viewModel.define(path, "json", optionsArray)` 提供；三端必须把该数组建立为
原生 QVMI `list` 字段。`optionsArray` 必须是字符串数组，每个字符串同时作为原生选项的显示文案和值；
不要传入 `{ label, value }` 对象数组。`json` 对象仍建立为 `json` 字段。

## 按钮动作

| `action` | 行为 |
| --- | --- |
| `emit` | 触发 `onUiAction`，不允许 `bindings.value` |
| `pickFile` | 打开系统原生文件选择器，把结果写入 `resource` 值绑定 |
| `pickFolder` | 打开系统文件夹选择器，递归复制到当前包的本机目录，成功后给 `resource` 绑定写入新的不透明标识 |

两种按钮都支持常驻 UI 和组合弹窗。仅 `pickFile` 可用 `acceptedFileExtensions`。文件夹按钮仅供声明 `capabilities.folder="read"` 的带脚本资源包使用，忽略旧版的 `maxBytes`。文件夹按名称追加到本机合并根目录，重名自动加序号。取消或失败不改变已有副本和按钮值。导入和单独移除成功后更新发起按钮的标识，移除最后一个时写入空字符串。各入口共用 `qu.folder.list/read` 读取本包副本。见 [导入示例](README.md)。

## UI 集合

集合字段为 `id`、`title`、`presentation`、`slot`、`components`。

- `presentation=inline`：UI 在所有者本次运行期间持续挂载。
- `presentation=dialog`：UI 用于本次临时交互。
- `presentation` 只控制挂载周期，不保存数据。
- 应用脚本使用 `slot` 指定宿主位置；资源包自绘面板不声明 `slot`。

## 已删除的差异字段

8.0.0 删除下列公共能力，旧声明会直接校验失败：

- `choice.selectionMin`、`choice.selectionMax`：三端没有一致的数量限制行为。
- `input.min`、`input.max`、`input.step`：三端数字输入行为不一致；这些字段只保留给 `slider`。
- `text.multiline`：三端原生文字均可自然换行，不需要额外开关。
- `group.hug`、`text.hug`：三端容器和文字的测量语义不一致。
- `button.action=pickResource`：与 `pickFile` 没有可观察的共同差异。
- `row.align`、所有非 `stack` 的 `valign`、所有非 `column` 的 `scroll`：三端布局含义不一致。

此前已删除的样式、绝对布局和旧绑定字段继续列在 `ui.forbiddenDeclarationFields` 中。
未知的第三方扩展字段只产生兼容性警告；已知字段用错组件、缺少必填项、类型不匹配或枚举错误会阻止该 UI 运行。

### 选择项的值

静态 `options` 和 `bindings.options.fallback` 中，每项必须包含 `label`。当 `bindings.value.type` 为 `resource` 时，使用 `resource` 作为选项值；为 `string`、`enum` 或 `list` 时，使用 `value`。两字段同时存在时，按绑定类型取值。资源包中的资源路径指向包内 `assets/`，应用脚本可使用运行时资源标识。运行时动态字符串数组的形式保持不变。

## 统一的默认值与扩展字段语义

- 静态字段缺失时才采用绑定 fallback；显式空字符串、空数组、false 和 0 都是有效值，不代表缺失。
- 动态值尚未到达时保留规范化后的默认值；动态空数组表示清空选项，不恢复 fallback。
- visible 缺值时使用它声明的 fallback；未声明 fallback 才默认可见。静态 visible=false 始终隐藏。
- 动态选项字符串在普通选择中作为 value，在资源选择中作为 resource；显示文案均为该字符串。
- 完全未知的扩展键（包括 bindings 中的未知键）按兼容策略警告并忽略；已知绑定用错组件仍是错误。扩展键不参与绑定订阅或必填判定。


## 组合弹窗与通用位置

在 `presentation=dialog` 集合中，只能通过 `qu.viewModel.openUi(groupId)` 打开顶层
`group`。该 group 的直接子组件可声明 `placement=title/content/actions`，缺省为
`content`。这是宿主位置，不是组件类型或按钮角色；三个区域都使用原有通用组件、绑定和事件。
标题和操作区固定，正文由宿主提供原生滚动。正文复用常驻 UI 的同一套分组渲染，保留
root group 的 layout/align/valign；横排、纵排、叠放与内部自由拼装不因弹窗而改变。root group 的 label/description 是容器元数据，
不自动生成另一份标题、正文或按钮；需要展示的内容应声明为相应区域的普通组件。

标题区可以放 text、输入控件或组合 group。操作区可以放一个或多个普通按钮、开关或组合 group。
不自动添加确认/取消按钮，不因 placement 改变动作，不为按钮增加自动关闭含义。
值控件与常驻 UI 一样直接读写自身绑定；emit 仍发送自己的动作事件。脚本可以按业务需要调用
`qu.ui.close()`，它只关闭当前脚本/资源包在本运行位置拥有的弹窗，不清空 UI 声明或字段。
从 12.0.0 起，`presentation=dialog` 的 `components` 每一项都必须是顶层 `group`；
`openUi` 只接受该顶层 group 的 id，不能打开其内部子组件，也不能直接打开单个输入框、
开关、滑杆、选择器或按钮。即使只有一个控件，也需要在组合弹窗中声明它。
单控件弹窗的草稿、统一提交、自动确认/取消按钮及文件暂存流程已删除。
文件和文件夹按钮在导入成功后按自身绑定立即写入，与常驻 UI 保持一致。

这是弹窗声明的破坏式收紧，资源包格式仍为 `schemaVersion: 3`。
旧包需要同时更新清单和 `main.js`：把原控件放入顶层 group 的 children，保留原控件 id 和
bindings 路径，并将 `openUi` 改为该 group 的 id。若原按钮依赖自动关闭，事件处理中需显式调用
`qu.ui.close()`。已有数据和常驻 UI 无需迁移；宿主不自动包装旧声明或回退到另一套弹窗。

`placement` 只允许出现在弹窗顶层 group 的直接子组件上。需要更复杂内容时，在该位置放置
普通 group，再通过其 layout/children 组合；内部组件不重复声明 placement。
该能力需要新版客户端。云端规则本身不会安装原生 API，使用前应确认
`typeof qu.ui.close === "function"`，旧客户端不得模拟该能力。
