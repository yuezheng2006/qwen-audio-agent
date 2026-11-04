# 聆界 UI 设计系统

<!-- Hallmark · pre-emit critique: P4 H4 E4 S4 R4 V4 · designed-as-app -->

本规范锁定现有深色声音工作室的控件语言，覆盖对话、声音、资料、设置及弹层。侧栏与内容区共用同一块玄黑中性底，表面与抬起层用冷灰抬起，不把暮山紫铺进页面底或卡片壳。品牌藕荷只用于标识和选中；顶区不做彩色光晕底，强调色不铺成整页底，也不充当普通按钮底。状态分别使用绿/琥珀/红，保持中文可读性；启动默认进入工作台；保留既有功能页面和业务流程。

## 唯一来源

根目录 `tokens.css` 是颜色、字体、尺寸、圆角、间距与动效的唯一来源。`web/src/styles.css` 已导入该文件；`web/src/main.jsx` 最后导入 `ui-controls.css`，统一覆盖历史页面控件样式。禁止另建一套按钮 token 或用 `!important` 叠加尺寸修补。

## 控件尺度

| 用途 | 高度（min = max） | 宽度 | 类 / token |
|---|---:|---|---|
| 普通操作、单行输入、选择器 | 36px | 最小72px，最大100% | `.ui-button` / `.ui-control`、`--control-height-md`、`--control-min-width` |
| 紧凑辅助操作 | 32px | 最小72px，最大100% | `.ui-button--sm`、`--control-height-sm` |
| 生成、提交等主操作 | 44px | 最小72px，最大100%；工作台生成键拉满内容列 | `.ui-button--primary`、`--control-height-primary` |
| 图标按钮 | 32 × 32px 锁定 | 32px | `.ui-button--icon`；须有可访问名称 |
| 多行编辑器 | 自适应，最小96px | 100% | `--control-textarea-min-height` |

控件统一 border-box；圆角8px（`--control-radius`）、边框1px、横向内边距12px、文字13px/20px。主操作使用近白底色与深色文字（`--color-primary`），普通操作使用 `--color-control-default`。强调色不承担整页底色或普通按钮底色。按钮单行显示，窄屏由父级换行，不截断关键动作。高度不得出现 27/35/42px 等例外。

已有 `.voice-primary-btn`、`.studio-generate-button`、`.voice-clone-submit`、`.singing-submit` 等接入主操作别名；`.studio-quiet-button`、`.studio-icon-button` 接入紧凑别名。新页面使用 `web/src/ui/button.jsx` 的 `Button` 与 `web/src/ui/select.jsx` 的 `Select`，不继续扩充随意尺寸，也不把状态文案塞进原生 `<select>` 选项。

## 完整状态

| 状态 | 选择器 | 表现 |
|---|---|---|
| 默认 | （无） | `--color-control-default` 背景、`--color-border-strong` 边框 |
| 悬停 | `:hover` | `--color-control-hover` 背景、强调边框 |
| 按下 | `:active` | `--color-control-active` 背景、焦点色边框；主操作改用 `--color-primary-active`。禁止缩放 |
| 选中 | `[aria-pressed=true]` / `[data-state=on\|checked]` / `.active` | `--color-accent-muted` 背景、强调边框 |
| 键盘焦点 | `:focus-visible` | 2px 焦点环、2px 偏移；鼠标点击不强制保留环 |
| 禁用 | `:disabled` / `[aria-disabled=true]` | 透明度 0.45、`not-allowed`。原生 `disabled` 已拦截点击，保持可命中以便工具提示；仅 `aria-disabled` 且非原生禁用时使用 `pointer-events: none` |
| 加载 | `[aria-busy=true]` | 进度光标；尺寸保持不变，文案改为进行中 |
| 错误 | `[aria-invalid=true]` / `[data-state=error]` | 危险色边框，并关联错误说明 |
| 成功 | `[data-state=success]` | 成功色边框，同时提供文字结果 |

危险操作使用 `.ui-button--danger`。所有配色引用语义 token。

## 页面骨架

### 宽屏工作台

- 工作台首页与工具页面使用可用内容宽度，不设置 1440px 以内的固定最大宽度；1920px 以上用更大的外边距控制阅读跨度。
- 首页桌面采用「创作主入口 + 工作流侧栏」双栏。主入口约占 60%，工作流约占 40%；常用创作与处理工具按类别分组，避免将次级入口挤进页脚。
- 内容卡片以 8/12/16/24/32/48px 既有间距 token 排布，页面边距随屏幕逐级增加。不得为填空白而拉伸按钮或说明文字；增加的是网格列数和内容分组。
- 语音需求整理在宽屏展开五类决策卡；常规桌面三列、平板两列、窄屏一列。证据和完整转录作为可展开的复核区。
- 768px 以下首页转为单列并压缩装饰性留白；所有文字允许在容器内换行，不产生横向滚动。

| 区域 | token | 值 |
|---|---|---|
| 应用顶栏高度 | `--layout-app-header-height` | 64px |
| 页面水平内边距 | `--layout-page-padding-inline` | 16px（`--space-4`） |
| 页面垂直内边距 | `--layout-page-padding-block` / `--layout-page-padding-block-end` | 16px / 32px |
| 页头 | `--layout-header-min-height`、`--layout-header-padding-bottom`、`--layout-header-margin-bottom` | 40px、12px、16px |
| 内容区间距 | `--layout-content-gap` | 24px |
| 区内簇间距 | `--layout-cluster-gap` / `--layout-section-gap` / `--layout-icon-gap` | 8px / 16px / 12px |
| 侧栏图标 | `--icon-size-xl` | 24px |
| 侧栏弹层 | `--layout-sheet-inset`、`--layout-sheet-offset-top`、`--layout-sheet-width` | 12px、顶栏+12px、420px |
| 弹出层 | `--layout-popover-min-width` / `max-width` / `padding` | 180 / 280 / 12px |

`web/src/ui/layout.css` 把工作室 drawer、header、内容区接到上述 token。禁止在页面样式里写 18px、22px、30px 等偏离 4/8pt 的内边距。

工作台随视口改列：≤700px 单列，701–1100px 双列，≤1100px 生成记录为贴视口右缘的通高抽屉（从右侧滑入，不是悬浮圆角卡片），≥1101px 三列并随宽屏拉长。音色列锁定 `--studio-voices-panel-width`（12rem），加宽只给文稿列。窄屏工作室页签横向滑动，不折成多行网格。

对话输入壳用抬起底、不加描边；键盘进入时才出现焦点环，鼠标点入不套浅色外框。

## 结构例外与弹层

对话页通话台参考 Qwen Omni Chat：中间气泡最大 160px（`clamp(96px, 28vmin, 160px)` 随视口缩小，避免矮窗裁切），底部一排 44px 圆钮（挂断 / 记录 / 状态 / 数字人 / 麦克风）。圆钮同一基线、同一盒模型；麦克风在通话台内不再使用 3D 挤出。底边随声音起伏的光带参考 [Libraries.dev Voice](https://libraries.dev/voice)，颜色只用 token。暗色用底部椭圆遮罩里的饱和色瓣和象牙芯色带，GPU bloom 只铺在色池上；中间气泡是切边色团：token 色瓣在圆内游走，外沿一条细环，不用假高光珍珠。`.conversation-capture` 与其它通话钮共用 `--control-height-primary`，不再用 64px。声音克隆页对标 Omni `/voice-clone` 捕获卡，而不是对话通话台：标题下有一句 5–15 秒说明，「录音 / 上传」分段标签、三列虚线建议卡、44px「开始录音」；空闲态不放气泡、icon dock 或 VoiceGlow。录音进行中才出现气泡与光带。服务、模型与录音建议默认收进「选项」，展开后同一行：服务用 36px 胶囊分段器切通义语音 / Fish / MiniMax / ListenHub；模型版本多，用贴内容宽度的 36px 下拉，不用胶囊分段器，也不用手填模型 ID 或拉满半栏。不仿造 Omni 的试听文本 / 朗读脚本。

checkbox、radio、range、file、hidden、color 输入不按单行文本控件尺寸重写。textarea 不固定36px：普通96px起，工作台文稿在桌面按剩余视口伸缩、96px起，手机240px起，对话输入44px起、最大140px。复合搜索/密码输入的外壳尺寸由页面负责，避免双层边框。

最终层同时覆盖 `#root`、`role=dialog/alertdialog` 及 Radix popper 容器，防止 Portal 弹层落在根节点之外时样式失效。不要通过提高页面选择器权重绕过最终层。

## 验证与维护

`web/test/ui-control-tokens.test.mjs` 守护三个高度、最小/最大宽度、布局 token、8px圆角、token引用、最终导入顺序、默认/悬停/按下/禁用/焦点/加载/选中状态与结构例外；它不替代浏览器测试。逐页视觉检查由设计系统浏览器矩阵完成，需检查宽屏及320/375/414/768px窄屏，验证输入、按钮和弹层的实际计算尺寸、内容溢出和键盘焦点。

新增例外必须在这里说明用途并补浏览器证据；不因一个页面看起来拥挤就新增27px、35px或42px等动作高度。

## Exports

- `tokens.css`：唯一 token 定义。
- `web/src/ui-controls.css`：共享控件及状态最终层。
- `web/src/ui/layout.css`：工作室页面容器 / 页头 / 内容区内边距。
- `web/src/ui/button.jsx`：标准按钮组件。
- `web/src/ui/select.jsx`：标准选择器（触发器 36px，菜单项 32px）。
- `web/src/studio/synthesis-history.js`：生成记录本机持久化。
- `web/src/main.jsx`：最终层导入。
- `web/test/ui-control-tokens.test.mjs`：静态防漂移守护。

## 逐页验收

2026-09-08：Chromium 与 WebKit 分别检查 85 个状态（320/375/414/768/1280px × 11 个声音页面、对话/资料/设置及语音设置/历史会话/演示弹层）。核对真实计算尺寸、编辑区高度和横向溢出。验收使用隔离样本，云端生成与实际音质不在视觉验收范围内。

## 工作台层级与结构行

工作台采用「选择音色 → 输入文稿 → 生成音频」的顺序，文稿为主体，生成记录为辅助区。界面以图标与头像为主、文字为辅：侧栏与窄屏页签只保留图标（名称放在 `aria-label` / `title`），工作台去掉步骤编号与说明句，次要动作做成 32px 图标按钮。音色列是两列圆形头像卡（`.ui-structural-button`），头像 `--space-7`、名称在下；选中用强调描边，不用勾选或 64px 横条，禁止套用 36px 动作按钮的固定高度。声音库对齐 Omni 音色库：页头「我的音色 / 收藏的音色」，工具条搜索 + 筛选 + 创建音色；推荐音色两列短行（40px 圆头像、一句简介、右侧试听），全部音色通栏行，推荐与全部不重复同一人。验收必须使用实际数量、含长名称的音色数据，不能只测空态。普通用户页面不直接展示provider ID；音色详情弹层仍使用通义语音等可理解名称。

工作台首屏规则：桌面以剩余窗口高度分配文稿区，底部保留 `--layout-page-padding-block-end`，不贴视口或底栏；列宽随窗口连续伸缩，不锁死上限。音色列表独立滚动；生成按钮保持可见。选中音色只在列表行上表达，不在标题和合成设置里重复姓名。窄屏与中宽屏生成记录默认收起，点时钟图标从右侧抽屉查看，避免结果自动遮盖编辑和生成操作。低窗口收起重复说明，控件高度不缩小。生成记录保存在本机 IndexedDB，刷新后仍可试听、下载和收藏，最多保留 20 条。图标使用 Phosphor Fill（`web/src/ui/icons.jsx`，来源 Iconify / icons.cyber101.cc）。

## 本机资源授权

资源授权沿用中性表面与标准控件，不新增紫色操作层。对话“＋”进入资源选择；发送副本与读取原资源分开。资源列表显示完整路径（可折行）、只读范围、期限、撤销；资源选择仅加入草稿，不自动发送。授权面板使用可滚动正文与独立底部操作区，较矮窗口仍可取消或保存。第一版仅提供受控工具只读授权，期限明确为服务重启前/持续授权；不得将其包装为执行端原生Shell的沙箱，也不得展示尚未落实的任务级过期或写入选项。

## 语音链路日志

设置 → 日志使用中性工具台布局：筛选、搜索、暂停、刷新、复制和导出置于列表上方，列表独立滚动。每条记录显示阶段、时间、耗时起点与会话标识；未采集耗时不得显示为零。识别完成以停口为起点，模型首字及音频首包以回复开始为起点；客户端播放回执不等于硬件扬声器实测。

日志仅保存当前网关运行期间最近500条，按用户隔离展示，重启清空。服务端只接受白名单阶段与固定中文消息，不保存对话正文、录音、文件内容、密钥或原始错误。复制与导出仅包含当前筛选结果。断线保留已读取记录并提供重试；暂停或离开日志页停止轮询。

## 创作工作流（2026-09-09）

声音设计页头常显当前服务（通义语音与实际模型），试听文稿仍折叠。克隆页服务与模型默认收起，点「选项」后同一行：服务用 36px 胶囊分段器切供应商，模型用该服务的版本下拉；配置状态与能力检测放在设置 → 账号与密钥，选择器不再显示待检测徽标。网页可以把 API Key 保存在本机浏览器并同步到本机网关，设置里提供申请/开通入口。公网录音提示收进该设置条，不另起一张不对齐的卡片。单人合成与播客对谈的生成区同样露出服务名，不把供应商藏进折叠或弹层。合成、故事与有声读物收口到侧栏「播客」，页内用 36px 胶囊分段器切换单人 / 播客 / 有声书，不另起大标题区；标题与说明只给读屏。音色搜索框内放置新建与声音库，文稿列不再用装饰图标占一行。播客对谈工具条与段落行使用同一套 32/36/44 控件高度，生成键不拉满；段落排序必须连同角色、台词与真实音色 ID 一起移动。有声书仍先导入再检查章节；长文按句分块合成并落盘，已生成章节可逐章下载、打包 ZIP 或拼接整书 WAV。转录采用素材/结果双区，窄屏单列；素材可拖入、更换、移除，字幕排版按需展开。

工作区滚动标题使用不透明canvas背景，不允许后方按钮透过模糊层造成亮带。故事排序/删除工具列按真实内容宽度分配，不沿用单按钮28px列。移动底栏上方必须留出滚动目标安全区，验收同时检查动作按钮与段落工具未被遮挡。
