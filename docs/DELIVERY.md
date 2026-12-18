# AURÉLIA 3D 美术馆 · 网站开发交付文档

> 面向接收方（开发 Agent / 工程师）的交接说明。本文档描述的是**当前原型已实现的状态（as-built）**，不是愿景稿。凡涉及具体数值、字段、文案、ID、类名之处，均以仓库代码为准；若文档与代码不一致，以 `main` 分支代码为准并回写本文档。

| 项目 | 值 |
|---|---|
| 项目名 | AURÉLIA — Musée des Beaux-Arts · Galerie Dorée |
| 代码基线 | `main` 分支 `4be3c5c`（2026-12-18） |
| 仓库 | https://github.com/LuJT0818/ArtGallary_3DWeb_demo |
| 线上地址 | https://lujt0818.github.io/ArtGallary_3DWeb_demo/ |
| 管理页地址 | https://lujt0818.github.io/ArtGallary_3DWeb_demo/admin.html |
| 技术栈 | 原生 JavaScript（ES Modules）+ Three.js 0.187 + Vite 8，无后端 |
| 文档路径 | `docs/DELIVERY.md` |

---

## 0. 给接收 Agent 的硬约束（先读这 12 条）

1. **技术栈不得擅自更换**：原生 ES Modules + Three.js + Vite 多页构建；不使用 React/Vue/TypeScript/CSS 框架/状态库。引入新依赖前须有明确理由并同步更新本文档。
2. **画作可编辑字段只有 6 个**：`title`、`tagline`、`lead`、`body`、`linkName`、`linkUrl`；其余键（`slug`、`image`、`thumb`、`imageAspect`、`glow`、`position`、`frameWidth`）驱动布局与资源，不对外开放编辑。不要恢复已删除的 `artist`、`date`、`quote`、`details`、`metUrl` 等旧字段（旧记录仅做迁移兼容）。
3. **本地存储是“覆盖层”而非数据源**：默认数据在 `src/data.js`；管理页的修改存 IndexedDB 并覆盖内存中的画作对象。首页 `boot()` 必须先 `await applyStoredOverrides(artworks)`，再 `buildModules()` / `buildRail()` / `buildNav()`、创建 `GalleryScene`，否则标题、图片、画框比例都会不同步。
4. **所有静态资源路径必须是相对路径**（`./artworks/...`、`base: './'`）。站点部署在 GitHub Pages 的子路径 `/ArtGallary_3DWeb_demo/`，首页与管理页同目录，禁止改成 `/artworks/` 这类根绝对路径。
5. **路由用 hash**：`#/galerie`、`#/oeuvre/<slug>`、`#/visite`。不要改成 History API 的路径路由（Pages 子路径下会 404）。修改历史栈用 `history.pushState` 或直接改 `location.hash`，并保证 `popstate` / `hashchange` 幂等同步。
6. **自定义光标 `#cursor` 必须保持在 `body` 直接子级**（`index.html` 末尾、`#toast` 之前），`z-index: 9000`。放进 `#app` 或 `.detail` 会被层叠上下文压到详情页（z-index 1000）下面而消失。
7. **`body.has-cursor * { cursor: none !important }`**：只有在精细指针（`(hover: hover) and (pointer: fine)`）且 `is-ready` 后才给 `body` 加 `has-cursor`；触屏/粗指针不得加。
8. **3D 性能约定不可绕过**：分辨率变更统一走 `_applyRenderResolution()`；反射由 `_reflectionDue` 单一开关控制；新增静态网格要能被 `_mergeStaticMeshes()` 合并（透明、Shader、InstancedMesh、带 `renderOrder` 的对象除外）；画框 `canvasMesh`、展签、hitPlane 保持独立。改动任何画质/性能参数后必须跑回归测试台（见 §5.9）。
9. **Three.js r187 没有 `PCFSoftShadowMap`**，阴影类型固定为 `THREE.PCFShadowMap`，且 `shadowMap.autoUpdate = false`，仅在场景构建完成后 `needsUpdate = true`。
10. **可编辑文本只允许用 `textContent` 写入 DOM**；任何用户可改的字段禁止 `innerHTML`。延伸链接必须经 `safeHttpUrl()` 校验为 `http:`/`https:`，并以 `target="_blank" rel="noopener noreferrer"` 打开。
11. **管理页 `admin.html` 是本地工具页**：`meta robots = noindex, nofollow`，首页不得放置任何指向它的链接、按钮或跳转。其数据仅存当前浏览器 IndexedDB，没有登录与权限，不得把它当作线上内容后台。
12. **每次提交前跑构建与冒烟**：`npm run build` 必须通过且无警告阻断；浏览器控制台 0 报错、0 个 ≥400 的网络响应；提交信息沿用 `type(scope): 摘要` 风格（如 `fix(cursor): ...`、`feat(admin): ...`）。

---

## 1. 项目目标

### 1.1 一句话定位

一个以“卢浮宫式鎏金长廊”为视觉母题的 **3D 沉浸式美术馆网站首页 demo**：用户在桌面浏览器里用鼠标滚轮让镜头沿展墙平滑推进/后退，欣赏五幅公版名作，悬停可感知画作并点击进入各自的图文详情页；另附一个隐藏的本地馆藏管理页，可在浏览器内修改作品图文并实时同步到首页。

### 1.2 目标（按优先级）

| 优先级 | 目标 | 说明 |
|---|---|---|
| P0 | 真实感与观赏性 | 镀金画框、酒红织锦墙、拼花地板实时反射、水晶吊灯、射灯与体积光、Bloom，整体金碧辉煌但不俗艳 |
| P0 | 滚轮驱动的沉浸镜头 | 镜头斜对展墙，滚轮推进/后退平滑带惯性，底部导览与标题随之切换 |
| P0 | 展品可发现、可进入 | 悬停有明确反馈（画框微浮、射灯增亮、浮动展签、`Voir` 光标）；点击/回车进入独立详情页，可返回、翻页、深链直达 |
| P0 | 桌面端流畅 | 核显 1080p 可流畅滚动；有像素预算、自适应分辨率与反射按需刷新 |
| P1 | 内容可本地运营 | 管理页编辑 6 个字段与作品图，实时预览、画框按图片比例自适应、保存后同步打开的首页标签页 |
| P1 | 双语博物馆气质 | 法文用作装饰性眉题与栏目名，中文作为主要内容与标题 |
| P2 | 可部署、可回归 | 相对路径静态构建、GitHub Pages 自动部署、固定机位回归测试台 |

### 1.3 非目标（当前范围之外）

- 不做真实票务、支付、预约、登录、用户系统；“预约今日参观”只弹演示提示。
- 不做服务端数据库与内容审核；管理页数据仅保存在访问者本地浏览器。
- 不做移动端专门设计（页面有窄屏基础响应式，但核心体验以桌面鼠标 + 滚轮为准）。
- 不做多语言切换（中法混排是固定设计，不是 i18n 系统）。
- 不做真实博物馆/画作版权代理；馆名、地址、票价、展签中文文案均为虚构演示内容，画作图像来自 Met Open Access（CC0）。
- 不做搜索、音频导览、AR/VR、社交分享。

### 1.4 成功标准

- 新访客打开首页，在加载幕结束后 2 秒内能看懂“滚动滚轮向前走”的提示并成功进入下一幅作品；
- 五幅作品均可通过滚轮、圆点、左侧导航、标题按钮、键盘到达并打开详情页；
- 线上生产构建功能与本地一致，控制台干净；
- 性能不低于 §7.3 的基线阈值，视觉回归达到 §7.2 的 PSNR 标准。

---

## 2. 页面与功能范围

### 2.1 站点地图

| 页面 / 状态 | 入口 | 路由 | 文件 | 说明 |
|---|---|---|---|---|
| 3D 展厅首页 | 默认入口 / `#/galerie` | 无 hash 或 `#/galerie` | `index.html` + `src/main.js` + `src/scene.js` | 3D 长廊、HUD、导览轨、悬停展签、左侧模块导航 |
| 展品详情页 | 点击画作、悬停后点击、`#heroOpen`、左侧导航、键盘 `1–5`、深链 | `#/oeuvre/<slug>` | 同一份 `index.html` 中的 `<article id="detail">` | 覆盖式全屏页面，CSS 镀金画框 + 图文 + 翻页 |
| 参观信息抽屉 | 顶栏“参观信息”、左侧导航“参观信息”、深链 | `#/visite` | 同一份 `index.html` 中的 `<aside id="infoDrawer">` + `#infoBackdrop` | 右侧抽屉，展示开放时间/地址/票价/预约 |
| 馆藏信息管理页 | 直接访问 `admin.html`（无站内入口） | 无 hash | `admin.html` + `src/admin.js` + `src/admin.css` | 三栏：模块列表 / 实时预览 / 编辑表单 |

所有页面共用 `src/styles.css` 的设计变量、按钮、画框 `.art-frame`、文章 `.detail__*` 等基础样式；管理页额外加载 `src/admin.css`。

### 2.2 首页 3D 展厅功能清单

| 编号 | 功能 | 说明与关键行为 |
|---|---|---|
| G-01 | 加载幕 Preloader | `#loader`：品牌徽记、进度条 `#loaderFill`、`#loaderPct`、阶段文案 `#loaderLabel`；进度先“爬升”至最高 86%，字体加载（最多等 4.5s）后到 32%，场景构建完成后到 100%，停留 620ms 后加 `.is-done` 揭幕，1600ms 后从 DOM 移除。WebGL 初始化失败时加 `.is-error` 并显示错误提示（文案见 §7.4）。 |
| G-02 | 3D 展厅场景 | 见 §4.7：五开间展墙、镀金画框与展签、地面实时反射、吊灯、壁灯、端景拱镜、玄关桌、红绳围栏、太阳放射镜、浮尘、体积光锥。 |
| G-03 | 镜头推进 | 鼠标滚轮改变 `targetProgress`（0..1），`progress` 以临界阻尼平滑跟随；镜头沿 `camStart→camEnd` 插值并叠加正弦漂移、指针视差、开场推近 `intro`、详情拉近 `zoom`。 |
| G-04 | 当前作品识别 | 按 `activeThresholds`（各作品 `focusTimes` 的中点）确定 `activeIndex`，驱动左下角编辑标题与底部圆点高亮。 |
| G-05 | 左下角 HUD（hero copy） | `#heroCopy`：`#heroIndex`（`N° 01`）、`#heroTitle`、`#heroTagline`、`#heroOpen`（“探索这幅画作”按钮，打开当前作品详情页）。切换时加 `.is-swapping` 重播入场动画。 |
| G-06 | 滚动提示 | `#scrollCue`（“滚动滚轮 · 步入展厅 / Faites défiler pour avancer”）；进度 >3%、打开详情/抽屉/导航时加 `.is-hidden`。 |
| G-07 | 导览轨 | `#artRail`：进度百分比 `#railPercent`（两位数字）、进度线 `#railFill`、五个圆点按钮 `.rail-dot[data-index]`（`01`–`05`）；点击圆点调用 `gallery.goToArtwork(i)`（若抽屉开着先关闭）。 |
| G-08 | 悬停反馈 | 射线检测命中不可见 hitPlane → 画框前浮 0.055m、放大 1.2%、自发光 0.065→0.165、射灯 ×1.34；HTML 浮动展签 `#artTooltip` 跟随画作底部锚点投影；自定义光标变 `Voir` 大圆。 |
| G-09 | 点击进入详情 | 命中画作点击调用 `openDetail(i,{push:true})`。圆点与首页键盘只改变镜头/当前作品，不直接打开详情；详情页由点击画作、`#heroOpen`、左侧模块导航、键盘或深链打开。 |
| G-10 | 顶栏 | 左侧 `#brandLink`（回到展厅并 `jumpTo(0)`，如在详情/抽屉中先关闭）；中间玻璃药丸 `Galerie Dorée · Salle d'Honneur · I`（`aria-hidden`，装饰）；右侧 `Ouvert · 09:30 — 18:00` 营业药丸（装饰）+ `#visitBtn`（打开参观信息）。 |
| G-11 | 侧边地标 | `.side-locale`：`PARIS — MDCCXCV`，竖排装饰，≤1320px 隐藏。 |
| G-12 | 左侧模块导航 | 见 §2.5。 |
| G-13 | 自定义光标 | `#cursor` 圆形跟随指针；模式 `default` / `link`（可交互元素上）/ `art`（悬停画作，显示 `Voir` 并放大）；按下时 `.is-down`；只在精细指针启用。 |
| G-14 | 参观信息抽屉 | 见 §2.4。 |
| G-15 | Toast | `#toast` 单行胶囊提示，3.2s 自动隐藏；用于预约演示提示、管理页同步提示。 |
| G-16 | 键盘操作 | 见 §3.6。 |
| G-17 | 深链与历史 | 见 §3.5。 |
| G-18 | 画质自适应 | 见 §5.4。 |
| G-19 | 错误兜底 | WebGL 2 不可用/初始化异常：加载幕显示中文错误文案；`<noscript>` 提示启用 JS。 |
| G-20 | 管理页同步监听 | 首页订阅 `aurelia-artworks-sync` 广播与 `storage` ping；收到后 toast “馆藏信息已更新，正在同步首页…”，900ms 后 `location.reload()`。 |

> 注：鼠标悬停后需**点击**（`click` 事件绑定在 `renderer.domElement` 上）才打开详情；键盘在首页没有“打开当前作品”的快捷键，需用左侧导航或 HUD 按钮。

### 2.3 展品详情页（`#/oeuvre/<slug>`）

全屏覆盖页（`z-index: 1000`），`<article id="detail">`，内部可滚动容器 `#detailScroll`。当前字段精简后页面只包含以下内容：

| 区域 | DOM | 内容 / 行为 |
|---|---|---|
| 顶栏 `.detail__top` | `#detailBrand`、`#detailCount`（`01 / 05`）、`#detailBack`（“返回展厅”） | 品牌点击返回展厅；返回按钮 `closeDetail({push:true})` |
| 背景层 `.detail__bg` | `#detailWatermark`（大号序号）、`.detail__glow`、`.detail__pattern` | `--detail-glow` 由画作 `glow` 字段注入 |
| 左：展品舞台 `.detail__stage` | `.art-frame#artFrame`：SVG 纹章 `.art-frame__crest`、珠边、`.art-frame__channel > .art-frame__window > img#detailImage` + `.art-frame__glare`、`.art-frame__bauble`、四角纹章 `.orn--tl/tr/bl/br`；下方 `.art-reflection > img#detailReflection`；舞台注脚 | `#detailImage` 使用正图 `image`/objectURL，`#detailReflection` 使用缩略图 `thumb`/objectURL；尺寸由 `fitDetailFrame()` 按视口与 `imageAspect` 计算；指针移动产生 3D 倾斜（`--rx` ±2.25°、`--ry` ±3°）与高光位移（`--mx/--my`），`prefers-reduced-motion` 时不绑定 |
| 右：文章 `.detail__essay` | `#detailNum`（`N° 01`）、`#detailTitle`、`#detailTagline`、`#detailLead`、`#detailBody`（每段一个 `<p>`）、`#detailLink`（可选延伸链接块）、`#detailPrev` / `#detailNext` 翻页按钮 | 文章顺序即上表顺序；`tagline`/`lead` 为空则 `hidden`；`#detailLink` 仅在 `linkUrl` 为合法 http(s) 时显示，内含 `#detailLinkAnchor`（`href`、`target=_blank`、`rel="noopener noreferrer"`、`aria-label="<名称>（在新窗口打开）"`）、`#detailLinkName`、`#detailLinkHost`（`new URL(url).host` 去 `www.`）；链接不存在时同时移除 `href` 并清空文本 |
| 翻页 | `#detailPrev`、`#detailNext` 及其标题 `#detailPrevTitle`、`#detailNextTitle` | 循环翻页（`(i ± 1 + n) % n`）；每次翻页 `openDetail(next, {push:true})`，`aria-label="上一幅：<标题>"` / `"下一幅：<标题>"` |

- 打开动画：`triggerDetailAnimation()` 加 `.is-entering`，2.1s 后移除；`#detail` 通过 `.is-open` 切换透明度与可见性（0.7s）。
- 文档标题：详情页为 `<标题> — AURÉLIA`，其余为 `AURÉLIA — Musée des Beaux-Arts · Galerie Dorée`。
- 不包含：作者、年代、材质、尺寸、引语、三个细节卡、元数据表、来源声明；这些是已删除的旧设计，不要按旧稿实现。

### 2.4 参观信息抽屉（`#/visite`）

- 结构：`#infoBackdrop`（遮罩，z-index 1100）+ `#infoDrawer`（右侧抽屉，z-index 1101，`aria-hidden` 切换、`.is-open` 显隐）。
- 内容（静态 HTML，位于 `index.html`）：标题“参观信息”，导语；开放时间：周二—周日 09:30—18:00、周五夜场 09:30—21:30、周一闭馆；地址：1, quai de l’Aurore, 75007 Paris（虚构地址），Salle d’Honneur · Galerie Dorée · Niveau 1；门票：全价 €22、26 岁以下免费、夜场导览（周五 19:30）€12；按钮 `#reserveBtn`“预约今日参观”；脚注“Illustrations : The Metropolitan Museum of Art, Open Access (CC0) / Three.js · WebGL”。
- 行为：`#visitBtn`、左侧导航“参观信息”或直接深链 `#/visite` 打开；`#infoClose`、点击遮罩、`Esc` 关闭。打开时 `gallery.setBlocked(true)`（滚轮与画作点击被屏蔽、悬停清除）；`body.info-open`。点击 `#reserveBtn` 只弹 toast：“演示模式：预约功能尚未接入真实票务系统。”，3.2s 后消失。
- `aria-hidden` 初始 `true`，打开置 `false`。

### 2.5 左侧模块导航

- 触发：左上角全局按钮 `#navToggle`（固定，z-index 1300，`aria-controls="moduleNav"`、`aria-expanded`、`aria-label` 在“打开/关闭模块导航”间切换）。关闭态：`#moduleNav` 有 `inert` 与 `aria-hidden="true"`、`.is-open` 类控制滑入；`#navBackdrop` 为遮罩（z-index 1150）；抽屉 z-index 1160，宽 `min(388px, 88vw)`。
- 模块由 `buildModules()` 生成（依赖已应用覆盖后的 `artworks`）：
  - `gallery`：编号 `00`，中文“展厅总览”，法文 `Galerie Dorée`，副标题 `Salle d’Honneur · I`
  - `art-0 … art-4`：编号 `01`…`05`，中文 = `title`，法文 = `N° 0N · Chef-d’œuvre`，副标题 = `tagline`
  - `visit`：编号 `06`（`pad2(artworks.length + 1)`），中文“参观信息”，法文 `Votre visite`，副标题 `Horaires · Accès · Tarifs`
- 分组标题（装饰性 `aria-hidden`）：作品组 `Chefs-d’œuvre / 馆藏杰作`，参观组 `Votre visite / 参观服务`。
- 顶部“当前模块”区：`#navCurrentZh`、`#navCurrentFr` 随 `currentModuleId()`（`infoOpen → visit`；`currentDetail !== null → art-i`；否则 `gallery`）实时更新；当前项 `.is-current` 且 `aria-current="page"`。
- 交互：打开时给 `#app`、`#detail`、`#infoDrawer`、`#infoBackdrop` 设 `inert = true`（`setBackgroundInert(true)`），焦点移到当前项；`Esc` 优先关闭导航并还原焦点到 `#navToggle`；点击遮罩关闭。
- 选择模块 `navigateToModule(mod)`：
  - `gallery`：关闭抽屉/详情，`gallery.jumpTo(0)`，history `#/galerie`；
  - `art-i`：关闭抽屉，`gallery.goToArtwork(i)`，`openDetail(i,{push:true})`；若从另一幅详情跳转，短暂唤醒相机（`setPaused(false)`）1.5s 后再暂停；
  - `visit`：关闭详情，`openInfo({push:true})`。

### 2.6 馆藏信息管理页（`admin.html`）

无站内入口，直接输入 URL 访问；`<meta name="robots" content="noindex, nofollow">`；标题 `AURÉLIA — Atelier d’administration · 馆藏信息管理`。三栏布局：左侧模块列表 `#moduleList`、中间实时预览 `#previewCard`、右侧编辑表单 `#editForm`；顶栏 `#saveBtn`（Ctrl/Cmd+S）、“本地存储 · Sans base de données”标签 `#storageChip`、状态 `#draftState`；底部按钮 `#undoBtn`“撤销更改”、`#resetBtn`“恢复默认”、`#resetAllBtn`“恢复全部默认信息”；`#admToast`、原生 `<dialog id="admDialog">`。

- 编辑字段（`data-field`）：`title`（input，maxlength 60，必填）、`tagline`（input，80，必填）、`lead`（textarea，360，必填）、`body`（textarea，2000，必填，空行分段）、`linkName`（input，60，可选）、`linkUrl`（url，240，可选）。必填标记 `.adm-req`、提示 `.adm-hint`。
- 作品图像：`#imageDrop` 点击或拖拽（`#imageInput`，`accept="image/jpeg,image/png,image/webp,image/avif"`）；`#imgThumb` 缩略图；`#imgMeta`（“自定义图像 · W × H px · 大小 · 文件名”或“默认图像 · W × H px”）；`#imgFit`（“画框自适应 4 : 5 · 展厅尺寸约 1.70 × 2.13 m”）；`#resetImageBtn`“恢复默认图像”；`#imageDrop.is-busy` 时显示“正在处理图像…”。
- 实时预览：`#previewCard` 复用首页 `.art-frame`、`.art-reflection` 与 `.detail__essay` 结构；`#previewTitle`、`#previewTagline`、`#previewLead`、`#previewBody`、`#previewLink`（用 `<span>` 而非 `<a>`，保持管理页 0 个 `<a>` 外链）、`#previewFrame` 内的 `#previewWindow` 尺寸由 `fitPreviewFrame()` 按当前草稿比例计算。
- 预览字段映射与首页一致：标题、一句话导语、导语、正文、延伸链接（名称、地址、主机名）。顶部 `#previewBadge` 显示 `N° 01 / 05`，`#previewWatermark` 显示大号序号。
- 状态文案（`#draftState`）：`已保存` / `已保存 · 已同步` / `有未保存的修改` / `正在保存…`；`#editStatus`：`当前为默认信息` / `已保存到本地，首页已同步` / `修改尚未保存 · 保存后同步首页` / `正在写入本地存储…`；`#editDirty` 小标签“未保存”；`#editModuleName` 显示 `N° 01 · X 夫人`。
- 所有修改只作用于草稿；点“保存修改”或 Ctrl/Cmd+S 才写入 IndexedDB 并广播。返回/关闭页面时若有未保存修改，浏览器 `beforeunload` 拦截提示。
- 详细流程与校验见 §3.9。

### 2.7 全局能力汇总

- 预加载与错误态（G-01、G-19）。
- Hash 路由与浏览器前进/后退（§3.5）。
- 自定义光标（G-13）。
- Toast（G-15）。
- 管理页 ↔ 首页跨标签页同步（§6.7）。
- 无障碍基础：`aria-*`、`inert`、焦点归还、`prefers-reduced-motion` 降级。
- 性能自适应（§5.4）。

---

## 3. 交互流程

### 3.1 启动时序（`boot()`，`src/main.js`）

1. `await applyStoredOverrides(artworks)`：读取 IndexedDB 覆盖并应用到内存画作（文本、Blob→objectURL、图片真实宽高→`applyFrameAspect`）。失败只 `console.warn`，不阻断启动。
2. `buildModules()` → `buildRail()` → `buildNav()` → `initUIEvents()` → `initCursor()` → `initFrameTilt()` → `initArtworkSync()`。
3. `startLoaderCreep()` 启动进度假爬升（最多 86%，<55% 文案“Chargement des collections…”，否则“Accrochage des chefs-d’œuvre…”）；`setLoader(8, 'Chargement des collections…')`。
4. `await waitForFonts()`：`document.fonts.load` 预载关键字体组合，`Promise.race` 上限 4500ms；完成后 `setLoader(32, 'Accrochage des chefs-d’œuvre…')`。
5. `gallery = new GalleryScene(el.stageWrap, { onProgress, onActive, onHover, onHoverAnchor, onArtClick })`；`await gallery.init()`（构建场景 + 首帧预热渲染 + 启动 RAF）。若抛错：`#loader.is-error`、`#loaderLabel` 改为 WebGL 错误文案、`#loaderPct` 清空、停止后续流程。
6. 若 URL 带 `?bench`，暴露 `window.__gallery = gallery`（正常访问无此变量）。
7. 解析深链：detail → `openDetail(index,{push:false, initial:true})`；visit → `openInfo({push:false})`；gallery 不处理。
8. `setLoader(100, 'Les portes s’ouvrent…')`，`await wait(620)`；`#loader.classList.add('is-done')`；`body` 移除 `is-loading`；下一帧 `revealed = true`、`body.classList.add('is-ready')`、精细指针再加 `has-cursor`、`fitDetailFrame()`、首页 `setActive(activeIndex, true)`；1600ms 后移除 `#loader` 节点。

> `#app` 自 `is-ready` 起有 1.4s 透明度淡入与 2.2s 缩放落位过渡；自动化测试截图必须等 `#app` 的 `opacity` 到 1 之后。

### 3.2 滚轮推进（`GalleryScene._onWheel`）

- 仅当 `!isDetail && !blocked` 时响应；`e.ctrlKey` 时直接返回（保留触控板捏合缩放）。
- `preventDefault()`（监听 `passive:false`）。
- 归一化：`deltaMode === 1`（行）`× 32`；`deltaMode === 2`（页）`× innerHeight`；随后 `clamp(delta, -220, 220)`。
- `targetProgress = clamp(targetProgress + delta * 0.00052, 0, 1)`。单次滚轮最大步进 220 × 0.00052 ≈ 0.1144（约 11.4% 全程）；常见鼠标一格 deltaY≈100 → 约 5.2%。
- 每帧 `progress = damp(progress, targetProgress, 3.2, dt)`，差值 < 0.00005 时归位；`dt = clamp(rawDt, 0.001, 0.05)`。
- 镜头姿态 `_poseCamera(t, zoom, zoomIdx, introEase, px, py)`：
  - 位置 `lerp(camStart(-4.85, 2.6, 8.65), camEnd(9.5, 2.42, 5.28), t)`，附加 `y += sin(2πt)·0.055`、`z += sin(πt)·0.2`；
  - 注视点 `lerp(lookStart(3.2, 3.24, 0.02), lookEnd(14.45, 3.2, 0.02), t)`，附加 `y += sin(πt)·0.08`；
  - 指针视差：平滑指针 `px,py ∈ [-1,1]`，相机 `x += px·0.12`、`y -= py·0.075`，注视点 `x += px·0.24`、`y -= py·0.14`；指针平滑 `damp(..., 4.0, dt)`；
  - 开场推近：`introEase = easeOutCubic(intro)`，`intro` 从 1 以每秒 0.52 降到 0；相机 `x -= 0.95·e`、`y += 0.22·e`、`z += 2.25·e`，注视点 `x -= 0.6·e`、`y += 0.06·e`；
  - 详情拉近：`zoom` 以 `damp(..., 4.2, dt)` 趋近 `isDetail ? 1 : 0`；目标机位 `(a.x - 1.75, a.y + 0.14, 5.15)`，注视 `(a.x, a.y + 0.02, 0.05)`，`cam.lerp(focusCam, zoom)`、`look.lerp(focusLook, zoom)`。
- 垂直 FOV：按 67.5° 基准水平视场换算，`clamp(vfov, 31°, 64°)`。
- 焦点时刻 `_computeFocusTimes()`：对 t=0..1 以 0.01 步长采样 `_scoreArt`（画作中心投影的屏幕宽度 × 高斯权重 × 垂直可见性），取每幅最佳 t；强制 `times[0]=0`、`times[n-1]=1`；`activeThresholds[i] = (times[i-1]+times[i])/2`。

### 3.3 悬停与点击

1. `pointermove` 更新 `clientX/clientY`、NDC 与归一化指针；若 `pointerout` 无 `relatedTarget` 或窗口 `blur` 则清除悬停。
2. 每帧（未暂停时）用 `Raycaster` 对 `hitPlanes` 做检测（仅当 `!isDetail && !blocked && pointerOnCanvas` 且指针在渲染画布上），命中变化时 `_setHover(idx)` → `onHover(idx)`。
3. `main.js` 的 `setHover(i)`：`-1` 隐藏 `#artTooltip`（`aria-hidden="true"`、移除 `.is-visible`）；否则填充 `#tipNum`（`N° 0N`）、`#tipTitle`、`#tipTagline`，显示展签，并调用 `recalcCursorMode()`（命中画作时 `cursorMode='art'`，光标加 `.is-art` 显示 `Voir`）。
4. 展签定位 `positionTooltip(anchor)`：`onHoverAnchor` 每帧由场景回调，传 `{x, y, visible, index}`（画作底部锚点投影到屏幕的像素坐标）。规则：水平以锚点居中并夹在 14px 边距内；默认在锚点下方 16px；若超出底部限制（宽 >1120 时限 150px，否则 108px）则贴到导览轨上方而非翻到光标上方；再夹在 `[84, innerHeight - th - 16]`；最后与指针圆盘保持 46px 安全距离（优先右移，其次左移，必要时上下避让）；用 `translate3d` 定位。
5. 悬停画面反馈（`_tick` 内）：`e.hover = damp(e.hover, target, 10, dt)`；`root.position.z = hover·0.055`；`root.scale = 1 + hover·0.012`；`spot.intensity = spotBase·(1 + hover·0.34)`；`artMat.emissiveIntensity = 0.065 + hover·0.1`。
6. 点击：`renderer.domElement` 上的 `click` → 若 `!isDetail && !blocked && hovered >= 0` → `onArtClick(hovered)` → `openDetail(i,{push:true})`。UI 覆盖层（按钮、文字）在 canvas 之上，不会误触展品。

### 3.4 详情页生命周期

**打开 `openDetail(index, {push=true, initial=false})`**

1. 若抽屉打开先 `closeInfo({push:false})`；记录 `detailTrigger = document.activeElement`（仅非 initial 且之前没开详情时）。
2. `renderDetail(index)`：填文字、分段、可选链接、翻页标题、图片（`#detailImage.src = art.image`、`#detailReflection.src = art.thumb`）、重置倾斜高光变量。
3. `#detail.classList.add('is-open')`、`aria-hidden="false"`、`body.detail-open`、`#detailScroll.scrollTop = 0`；清除悬停与展签；隐藏滚动提示。
4. 场景：首次打开时 `gallery.setPaused(false)`；`gallery.setDetail(index, true)`（相机开始拉近该画）。
5. 下一帧 `fitDetailFrame()` + `triggerDetailAnimation()`；120ms 后再 fit 一次；图片 `load` 和窗口 `resize` 也会重新 fit。
6. 暂停计时：`setTimeout(1500ms)` 后若仍在详情页则 `gallery.setPaused(true)`（从另一幅详情直接翻页时只等 500ms），节省 GPU。
7. `push` 时 `history.pushState({view:'detail', index}, '', '#/oeuvre/<slug>')`；`document.title` 更新；`updateNavState()`、`recalcCursorMode()`。

**frame 尺寸 `fitDetailFrame()`**：`stageW = .detail__stage.clientWidth`；`isNarrow = innerWidth <= 980`；`frameSide = isNarrow ? 72 : 88`；`availW = max(150, stageW - frameSide)`；`maxH = min(innerHeight * (isNarrow ? 0.56 : 0.5), 640)`；`h = clamp(availW / aspect, 140, maxH)`；`w = h * aspect`；写入 `#detailImage` 的 `style.width/height`。

**翻页 `goPrevNext(dir)`**：`openDetail((currentDetail + dir + n) % n, {push:true})`；已开详情时不重置 `detailTrigger`，暂停时间用 500ms。

**关闭 `closeDetail({push=true})`**：清空计时器；移除 `.is-open`、`.is-entering`；`aria-hidden="true"`；移除 `body.detail-open`；`gallery.setPaused(false)`、`gallery.setDetail(null,false)`；`push` 时 `history.pushState({view:'gallery'}, '', '#/galerie')`（注意：回到展厅是**新增**一条历史，所以点“返回展厅”后按浏览器后退会回到刚才的详情页，这是现有行为）；恢复 `document.title`；按进度显示/隐藏滚动提示；60ms 后重新 fit 并把焦点还给 `detailTrigger`（若仍在文档中）；更新导航与光标状态。

### 3.5 路由与浏览器历史

| 路由 | 触发 | 进入后的状态 |
|---|---|---|
| 无 hash / `#/galerie` | 初始、返回、左侧导航“展厅总览”、品牌点击 | 展厅；关闭详情与抽屉（push:false 同步，不新增历史） |
| `#/oeuvre/<slug>` | 点击画作、HUD 按钮、详情翻页、左侧导航作品、深链、前进/后退 | 详情页打开；slug 不在数据中则回退为 `view:'gallery'` |
| `#/visite`（允许末尾 `/`） | 顶栏按钮、左侧导航“参观信息”、深链、前进/后退 | 参观信息抽屉打开；若详情开着先关 |

- `parseRoute()` 正则：`/^#\/oeuvre\/([A-Za-z0-9-]+)/`、`/^#\/visite\/?$/`，其余一律 `gallery`。
- `window.addEventListener('popstate', syncRouteFromLocation)` 与 `hashchange` 同时监听；`syncRouteFromLocation()` 幂等：根据路由打开/关闭对应视图，全部用 `{push:false}`，并 `updateNavState()`。
- 视图打开时用 `history.pushState` 写入 hash（不触发 `hashchange`），关闭时也 push（见 §3.4）。
- 初始深链在 `boot()` 内直接打开，不 push 新历史：`openDetail(index,{push:false, initial:true})` / `openInfo({push:false})`。
- 路由与状态同步职责集中在 `main.js`；`scene.js` 不读取 location。

### 3.6 键盘映射（`window.keydown`，`main.js`）

| 上下文 | 按键 | 行为 |
|---|---|---|
| 左侧导航打开 | `Esc` | 关闭导航并还原焦点到 `#navToggle`（`preventDefault`）；其他按键不处理 |
| 抽屉或详情打开（导航关闭） | `Esc` | 优先关抽屉（`closeInfo()`，push）；否则关详情（`closeDetail({push:true})`） |
| 详情页 | `ArrowLeft` / `ArrowRight` | 上一幅 / 下一幅（`preventDefault`）；其他按键不处理 |
| 抽屉打开、非详情 | 除 `Esc` 外任意键 | 不处理（`infoOpen` 直接 return） |
| 展厅首页（无详情/抽屉/导航） | `ArrowDown` / `PageDown` | `gallery.nudge(0.085)` |
| 同上 | `ArrowUp` / `PageUp` | `gallery.nudge(-0.085)` |
| 同上 | `ArrowRight` / `ArrowLeft` | `nudge(±0.05)` |
| 同上 | `Home` / `End` | `goToArtwork(0)` / `goToArtwork(artworks.length - 1)` |
| 同上 | `Space` | `nudge(Shift ? -0.085 : +0.085)`；若焦点在 `button`/`a` 上则不拦截 |
| 同上 | `1`–`5` | `goToArtwork(Number(key) - 1)`；**数量写死为 5**，新增作品时须同步修改 `/^[1-5]$/` |
| 同上 | 带 `metaKey`/`ctrlKey`/`altKey` | 全部忽略（保留浏览器快捷键） |
| 管理页 | `Ctrl/Cmd + S` | 阻止默认，若 `#admDialog` 未打开则 `saveCurrent()` |
| 管理页 | 模块列表上 `ArrowDown`/`ArrowUp` | 焦点移到相邻模块并触发选中（`requestSelect`） |
| 管理页 | `<dialog>` 原生 `Esc` | 视为取消（`cancelKey`） |

关闭按钮/遮罩/导航背景都通过鼠标点击触发对应函数；管理页对话框按钮由 `openDialog()` 动态生成。

### 3.7 左侧模块导航交互

`#navToggle` 点击切换 `openNav()` / `closeNav()`；`#navBackdrop` 点击 `closeNav()`；`Esc` 在 keydown 最前面拦截。`openNav()` 顺序：`navOpen = true` → 抽屉 `inert=false`、`.is-open`、`aria-hidden="false"`、遮罩 `.is-open`、按钮 `.is-open`、`aria-expanded="true"`、`aria-label="关闭模块导航"`、`body.nav-open`、`setBackgroundInert(true)`、`syncGalleryBlocked()`（`setBlocked(navOpen || infoOpen)`）、隐藏滚动提示、`updateNavState()`、`recalcCursorMode()`、下一帧聚焦当前项。`closeNav({restoreFocus=true})` 反向执行；当 `openDetail` 打开时顶部按钮上移/变色（`body.detail-open .nav-toggle`）。

### 3.8 参观信息抽屉交互

`#visitBtn` 与导航 `visit` 调用 `openInfo()`（push `#/visite`）；`#infoClose`、`#infoBackdrop`、`Esc` 调用 `closeInfo()`（若当前 hash 为 `#/visite` 且 push，则 push `#/galerie`）。状态标志 `infoOpen` 同步 `gallery.setBlocked`；`onGalleryProgress` 中抽屉打开也隐藏滚动提示；关闭后按 `gallery._lastPercent > 3` 恢复隐藏/显示。`#reserveBtn` 只 `showToast(...)`。

### 3.9 管理页编辑流程（`src/admin.js`）

状态对象：`current`（当前序号）、`records`（slug → 已保存记录）、`draftText`（可编辑文本草稿，`normalizeText` 规范化后的 `title/tagline/lead/body/linkName/linkUrl`）、`draftImage`（`null` 或 `{ full, thumb, width, height, fullUrl, thumbUrl, name, size, pending? }`）、`saving`、`processingImage`、`items`。

1. **初始化 `init()`**：`loadAllOverrides()` → `hydrateRecord()`（给 Blob 补 objectURL）→ 存 `state.records`；若 IndexedDB 不可用：`state.records = {}`、`#storageChip.is-error`、文案改“本地存储不可用 · Stockage indisponible”；`buildModuleList()`、`bindForm()`、`bindImage()`、`bindActions()`、`loadDraft(0)`、`renderAll()`、`body.is-ready`。
2. **选择模块 `requestSelect(index)`**：同模块或正在保存/处理图片则忽略。若 `currentDirty()` 为真，弹确认对话框：标题“切换作品前要保存吗？”，按钮 `取消`（ghost）/ `放弃并切换`（danger）/ `保存并切换`（gold，自动聚焦）；`保存并切换` 先 `await saveCurrent()`，失败则留在原作品；`放弃并切换` 释放未保存的 objectURL；然后 `loadDraft(index)`、`renderAll()`、预览滚动回到顶部。
3. **草稿基准 `currentDirty()`**：文本与“已保存记录的 `normalizeText(rec.text)`，没有记录则 `pickText(art)`”比较；图片与“已保存记录的 `image` 或 `null`”按引用比较。任何输入 `input` 事件立即更新 `draftText`（`data-field`），清该字段 `.is-invalid`，刷新预览文本与状态，**不落盘**。
4. **校验 `validateText(text)`**（仅在保存时执行）：
   - `title`、`tagline`、`lead`、`body` 去空白后必填；错误标签：`标题`、`一句话导语`、`导语`、`正文`。
   - `linkUrl` 非空：必须是可被 `new URL()` 解析且协议为 `http:`/`https:`，否则报 `链接地址（需以 http:// 或 https:// 开头）`；且 `linkName` 必填，否则报 `链接名称（填写链接地址后需同时填写链接名称）`。
   - `linkName` 非空而 `linkUrl` 为空：报 `链接地址（填写链接名称后需同时填写链接地址）`。
   - 两者都空：合法（详情页不显示链接块）。
   - 失败：给对应输入加 `.is-invalid` 与 `aria-invalid="true"`；toast 错误 `请先补全必填项：<前两个标签>…`；聚焦第一个错误字段并 `scrollIntoView({block:'center', behavior:'smooth'})`；返回 `false`。
5. **保存 `saveCurrent()`**：未 dirty → toast `没有需要保存的修改` 并返回 `true`。校验通过后构造记录：
   ```js
   { slug, updatedAt: Date.now(),
     text: 与默认值 normalizeText(pickText(art)) 不同 ? normalizedText : undefined,
     image: draftImage ? { full: Blob, thumb: Blob, width, height, size: 原始文件字节数, name } : undefined }
   ```
   - 既无 `text` 也无 `image` → `deleteOverride(slug)` 并从 `state.records` 删除；否则 `saveOverride(record)`。
   - 成功后同步 `state.records`、`draftText`、`draftImage.pending = false`、重绘表单/预览/状态，`notifyArtworkUpdate()`，toast `已保存，首页内容已同步更新`。
   - 异常（存储不可用/配额不足）：toast 错误 `保存失败：浏览器本地存储不可用或空间不足`，返回 `false`。
6. **撤销 `undoChanges()`**：仅当 dirty 且未保存中；释放未保存 objectURL，重新 `loadDraft(current)` + `renderAll()`，toast `已撤销未保存的修改`。
7. **恢复当前默认 `resetCurrent()`**：若既无已保存记录又不 dirty → toast `当前已是默认信息`；否则 dialog 确认“恢复为默认信息？”（`取消` 自动聚焦 / `恢复默认` danger）；确认后释放 pending、删除记录、`loadDraft`、`renderAll()`，有删除时 `notifyArtworkUpdate()`，toast `已恢复默认信息，首页已同步更新`（无记录则为 `已恢复默认信息`）。失败 toast `恢复失败：浏览器本地存储不可用`。
8. **恢复全部默认 `resetAll()`**：无记录且不 dirty → `所有作品当前均为默认信息`；否则 dialog“恢复全部默认信息？”；确认后 `clearOverrides()`、清空 `records`、重置当前草稿、广播、toast `已清除全部自定义信息，首页已恢复默认`。
9. **图片上传 `handleImageFile(file)`**：
   - 非 `image/*` → 错误 toast `请选择 JPG、PNG 或 WebP 图片文件`；`file.size > 30MB` → `图片超过 30 MB，请压缩后再上传`。
   - 处理中 `state.processingImage = true`、`#imageDrop.is-busy`、`aria-busy="true"`，期间禁止保存/切模块/再次上传。
   - `normalizeImageFile(file)`：优先 `createImageBitmap(file, { imageOrientation: 'from-image' })`，依次降级；取 `naturalWidth/Height` 或 `width/height`；按长边等比缩小**不裁切**：full 长边 ≤1440、thumb 长边 ≤640；画布 `alpha:false`、先铺 `#0b0504` 底色、`imageSmoothingQuality='high'`，`canvas.toBlob(..., 'image/jpeg', 0.88)`；返回 `{ full, thumb, width: full.width, height: full.height }`（宽高取 full 图）。
   - 成功：替换 `draftImage`（带 `name`、原始 `size`、两个 objectURL、`pending:true`），释放上一个 pending 草稿的 URL，刷新预览（画框立即按新比例显示），toast `图像已更新，画框按 <比例> 自适应，保存后同步到首页`。失败：toast `无法读取该图片，请更换文件后重试`。
   - 拖拽：`#imageDrop` 接受 `dragenter/dragover/dragleave/dragend/drop`，`.is-drag` 高亮；窗口级 `dragover/drop` 始终 `preventDefault`，防止文件拖到别处导致页面跳转。
   - `resetDraftImage()`：将 `draftImage` 置 `null`（草稿层恢复默认图，未保存），toast `已恢复默认图像（保存后生效）`。
10. **图像元信息 `updateImageMeta()`**：`currentAspect()` = 草稿图宽高比（有图）否则 `art.imageAspect`；`fit = fitFrameToAspect(art, aspect)`；`#imgFit` 显示 `画框自适应 <比例> · 展厅尺寸约 <w> × <h> m`，比例用 `COMMON_RATIOS` 列表（容差 0.4%）显示最接近的常见比（如 `4 : 5`、`16 : 9`），否则 `x.xx : 1` 或 `1 : x.xx`。
11. **预览框 `fitPreviewFrame()`**：`availW = max(150, stageW - 92)`；`maxH = min(430, max(228, innerHeight * 0.42))`；`h = min(maxH, availW / aspect)`；`w = h * aspect`；写入 `#previewWindow` 宽高并取整。
12. **离开保护**：`beforeunload` 在 `currentDirty()` 时 `preventDefault()` 并设 `returnValue = ''`。

### 3.10 视图互斥与状态表

| 状态 | 触发 | `body` 类 / 标记 | 滚轮 | 画作悬停/点击 | 关键清理 |
|---|---|---|---|---|---|
| 加载中 | 初始 | `body.is-loading` | 未绑定场景前无 | 无 | — |
| 展厅 | 默认 / `#/galerie` | `is-ready has-cursor`（精细指针） | 可用 | 可用 | — |
| 详情 | `#/oeuvre/<slug>` | `+ detail-open` | `isDetail` 拦截 | 拦截 | 关闭后 `setPaused(false)`、恢复焦点 |
| 抽屉 | `#/visite` | `+ info-open` | `blocked` 拦截 | 拦截 | `closeInfo` 恢复 |
| 模块导航 | 点击 `#navToggle` | `+ nav-open`；背景 4 个节点 `inert` | `blocked` 拦截 | 拦截 | `closeNav` 解除 inert、还原焦点 |
| 管理页 | `admin.html` | `admin-body` → `is-ready` | 页面内滚动 | 不适用 | — |

互斥规则：`openDetail` 会先关抽屉；`navigateToModule` 先关导航；`syncRouteFromLocation` 保证详情与抽屉不同时打开；导航可在详情/抽屉之上打开（背景 inert）并被 `Esc` 优先关闭。

---

## 4. 视觉与设计规范

### 4.1 设计定位

- 关键词：鎏金、酒红、烛光、旧油画、法式宫廷、博物馆展签、克制的高级感。
- 参考气质：卢浮宫 / 凡尔赛宫的镀金长廊 + 现代编辑式网页排版（衬线大标题 + 字距很开的无衬线小眉题 + 细金线）。
- 禁忌：纯黑背景、扁平 Material 风、霓虹高饱和色、粗描边卡通金、圆角卡片堆叠、系统默认字体、蓝紫色链接、过度震动或弹跳动效。
- 金色是“高光”不是“底色”：大面积用夜色/酒红/深棕，金只用于细线、文字、画框、光斑与按钮边框。留白与暗部占比要高。

### 4.2 色彩 Token（`src/styles.css :root`）

| 变量 | 值 | 用途 |
|---|---|---|
| `--ink` | `#f2e7d5` | 主文字（暖象牙白） |
| `--ink-soft` | `rgba(242, 231, 213, 0.76)` | 次级文字 |
| `--ink-dim` | `rgba(242, 231, 213, 0.56)` | 辅助说明 |
| `--ink-faint` | `rgba(242, 231, 213, 0.34)` | 禁用/分隔 |
| `--gold` | `#cfa35c` | 主金色（边线、强调） |
| `--gold-bright` | `#f0d18e` | 高光金 |
| `--gold-deep` | `#8c632e` | 暗金 |
| `--night` | `#0e0505` | 页面夜色底 |
| `--wine` | `#2a0b0f` | 酒红 |
| `--paper` | `#f1e6d2` | 米色纸张 |
| `--ink-dark` | `#24120d` | 浅底深字 |
| `--pad-x` | `clamp(24px, 3.2vw, 56px)` | 页面左右安全边距 |
| `--ease-out` | `cubic-bezier(0.2, 0.75, 0.2, 1)` | 主要缓动 |
| `--ease-soft` | `cubic-bezier(0.4, 0, 0.2, 1)` | 柔和缓动 |

场景额外色彩（`src/scene.js` / `src/textures.js`）：场景背景 `0x100504`；主光暖白 `0xffe7cc`；半球光 `0xffdcb4` / 地面反光 `0x1b0807`；补光 `0xffd5a6`；吊灯光 `0xffc78a`；金属金材质与程序化贴图内的渐变沿用 `#fbe7b0 → #d8a856 → #8e6025 → #f1d18d → #a57531` 这一套“亮—中—暗—亮—暗”金属反射色序。每幅画另有 `glow` 色用于详情页背景光晕（见 §6.2）。管理页沿用同一套变量（`admin.css` 仅额外使用深底渐变 `#150908/#0b0505/#120808` 与金色点阵纹理）。

### 4.3 字体与排版

- 全部自托管（`@fontsource`，通过 `main.js` / `admin.js` 顶部 `import` 对应 CSS；离线可用，不请求 Google Fonts）。
  - 展示/法文衬线：`Cormorant Garamond` 400/500/600 + 400/500/600 italic。
  - 西文无衬线/UI：`Manrope` 400/500/600/700。
  - 中文衬线（标题、正文）：`Noto Serif SC` 500/600，只引 `chinese-simplified-*` 子集 CSS。
  - 中文无衬线（说明、按钮、表单）：`Noto Sans SC` 400/500，只引 `chinese-simplified-*`。
- 字体栈：
  - `--font-display: 'Cormorant Garamond', 'Noto Serif SC', 'Songti SC', Georgia, serif`（法文大标题、数字、序号）
  - `--font-serif-zh: 'Noto Serif SC', 'Cormorant Garamond', 'Songti SC', 'SimSun', serif`（中文标题/正文/引语）
  - `--font-sans: 'Manrope', 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif`（眉题、按钮、标签、表单）
- 眉题 `.eyebrow`：`font-family: var(--font-sans); font-size: 9.5px; font-weight: 600; letter-spacing: 0.26em; text-transform: uppercase`；颜色多为 `--gold` 或降透明度的金色/ink。全站法文眉题惯例全大写或首字母大写 + 字距拉宽，如 `Galerie Dorée`、`Salle d’Honneur · I`、`Parcours`、`Votre visite`、`Chef-d’œuvre`。
- 首页大标题 `.hero-copy__title`：`font-size: clamp(40px, 3.1vw, 54px); line-height: 1.1; text-wrap: balance`；矮屏（`max-height: 760px` 且宽 ≥981px）为 `clamp(36px, 3vw, 48px)`；≤980px 为 38px；≤760px 为 32px。禁止中文标题出现单字孤行（`text-wrap: balance` + 字号 clamp 已为此调过，1280×720 下“持水壶的年轻女子”必须单行）。
- 正文（详情 `.detail__body` 等）：中文衬线（Noto Serif SC），行高约 1.9–2.0，段间距充足，段首不缩进；导语 `.lead` 字号更大、颜色更亮（`--ink`），正文段落 `--ink-soft` 左右。
- 数字与序号：统一 `N° 01` 格式（`pad2(i+1)`），法文编号风格；不要写成 `No.1` 或 `#1`。
- 字体在 `waitForFonts()` 中预载 9 个组合（Cormorant 600/500/italic、Manrope 500/600/700、Noto Serif SC 500/600、Noto Sans SC 400），上限 4.5s；新增字体族/字重时同步该方法。
- 已知成本：中文字体 woff/woff2 体积大，首屏字体资源约数 MB 至 10MB；优化方向是按实际用字子集化，但不得改变字形风格。

### 4.4 图形语言

- 品牌徽记：双圆环 + 字母“A”几何线框（SVG 内联，`viewBox 0 0 48 48`），颜色继承 `currentColor`；加载幕另有 64×64 带放射短线的版本。
- 纹章与角花（`index.html` 内联 `<defs>` sprite，`admin.html` 复用同一组 `goldGrad`、`goldLight`、`orn-corner`）：
  - `#goldGrad`（斜向多段金）、`#goldLight`（竖向高光金）；`#ornDark` 仅首页 sprite 提供，角花描边用 `#3d260c`。
  - `#orn-corner`：100×100 卷草角花 + 高光描边 + 圆珠，用于详情画框四角（`.orn--tl/tr/bl/br`）。
  - `#orn-fleur`：60×80 百合花饰，`currentColor` 填充。
- 画框纹章 `.art-frame__crest`：`viewBox 0 0 260 100`，对称卷草 + 椭圆徽章 + 顶饰，`stroke/fill` 引用 `goldGrad/goldLight`。
- 分隔线：`.hairline`、`.rule`、`.header-diamond`（菱形）；箭头统一为 1.3–1.5 描边、圆角端点的线性 SVG（`M4 12h15M13 6l6 6-6 6`）。
- 按钮：胶囊/描边金（`.btn-outline`、`.open-pill`、`.btn-gold`、`.hero-link` 下划线生长动效）——圆角全圆或极小圆角，1px 金边，透明底，hover 时金色填充或亮度提升；不要实心高饱和金大按钮（仅抽屉内 `.btn-gold` 主按钮例外）。
- 圆点导览：每个 `.rail-dot` 为两位数字圆钮，当前项 `.is-active` 金色高亮；hover 时 `data-title` 提示。
- 玻璃质感：顶栏中间药丸、弹窗背景使用 `backdrop-filter: blur` + 极低透明度底 + 细金边。
- 噪点与颗粒：`.film-grain` 覆盖全屏的轻微胶片颗粒（纯装饰，`pointer-events:none`）；`.stage-shade` 在左下压暗保证 HUD 可读。

### 4.5 布局与层叠

- 首页全屏固定（`html, body { overflow: hidden; height: 100% }`），所有滚动由 3D 进度驱动；不要给首页加原生滚动条或重设 `overflow: auto`。
- 顶栏 `.site-header`：左品牌、中玻璃药丸（≤1120px 隐藏）、右营业药丸（≤1120px 隐藏）+ 参观信息按钮；左侧预留 `#navToggle` 空间（≤760px 时 `padding-left: 78px`）。
- 左下 HUD `#heroCopy`：距左 `--pad-x`、距底 42px（≤1120px 时 34px，矮屏 28px）；宽 `min(400px, 30vw)`（1320px 以下按 `min(350px, 31vw)`，1120px 以下 310px，980px 以下 280px，760px 以下 230px 且隐藏 tagline）。
- 右下导览轨 `#artRail`：宽 286px（1320px 以下 252px，1120px 以下 228px，980px 以下 200px，760px 以下 172px）；距底 38px（≤1120px 时 32px，760px 时 24px）；内含标题行（`Parcours` + 百分比）、进度线、圆点。
- 详情页：`#detail` 固定全屏；`.detail__scroll` 纵向滚动，`padding: 104px var(--pad-x) 64px`（矮屏时 `padding-top: 92px`）；`.detail__grid` 桌面两栏（左舞台 1.04fr、右文章 0.96fr，间距 `clamp(36px, 5vw, 92px)`，`max-width: 1500px` 居中），≤980px 变单栏（舞台在上，文章在下并居中 `max-width: 720px`）；`.detail__top` 固定顶栏含品牌、计数、返回按钮。
- 管理页：`.admin` 为 `100vh` 弹性列布局，`.adm-top` 顶栏 + `.adm-shell` 三栏（左侧模块列表固定宽、中间预览自适应、右侧编辑面板固定宽且内部可滚动）；窄屏下允许换行/收窄，但本页以 ≥1280px 桌面为主。
- **z-index 层级表（必须遵守，新增浮层先在此表选层）**：

| 层 | z-index | 说明 |
|---|---|---|
| 展厅 HUD 常规内容 | 1–16 | 顶栏 12、HUD 元素 9–10、导览轨 16 等（互相之间按原 CSS） |
| 详情页 `#detail` | 1000 | 覆盖整页 |
| 抽屉遮罩 `#infoBackdrop` | 1100 | 点击关闭 |
| 抽屉 `#infoDrawer` | 1101 | 右侧 470px/92vw |
| 导航遮罩 `#navBackdrop` | 1150 | |
| 模块导航 `#moduleNav` | 1160 | 左侧 388px/88vw |
| 导航按钮 `#navToggle` | 1300 | 高于详情页、抽屉、导航遮罩与导航面板 |
| Toast `#toast` | 1500 | 单例提示 |
| 加载幕 `#loader` | 2000 | 初始覆盖一切（除光标） |
| `<noscript>` | 3000 | 无 JS 提示 |
| 自定义光标 `#cursor` | 9000 | 最高，且必须是 `body` 直接子级 |

### 4.6 动效规范

- 缓动：入场/位移统一 `var(--ease-out)`（约 0.3–0.75s）；淡入淡出用 `ease`；不要弹簧/回弹（除画作悬停的临界阻尼微位移）。
- 关键时长：`#app` 揭幕淡入 1.4s + 缩放 2.2s；详情页 `.detail` 淡入 0.7s；加载幕退场通过 `.is-done`（透明度过渡约 1.1s）；Hero 文案切换重播动画约 0.7–0.9s；展签显隐 0.3s；Toast 出现 0.35s、展示 3.2s；圆点 hover 0.35s；按钮箭头位移动画 0.4s。
- 3D 侧平滑全部用帧率无关的 `damp`（指数趋近，`1 - exp(-lambda*dt)`），不要用与帧率相关的固定 lerp 系数；现有 lambda：进度 3.2、指针 4.0、zoom 4.2、hover 10、intro 线性 0.52/s。
- `prefers-reduced-motion: reduce`：关闭颗粒/营业灯/滚动鼠标/加载幕徽记/品牌动画；Hero 与详情入场动画时长压到 0.01s；导航与按钮过渡时长压到 0.01s；详情画框不绑定指针倾斜（`initFrameTilt` 直接 return）。

### 4.7 3D 展厅美术与技术规范（`src/scene.js`、`src/textures.js`）

**场景构成（世界单位≈米）**
- 展墙：主墙 `PlaneGeometry(48, 9.7)` 位于 `(10, 4.8, 0)`，贴程序化酒红织锦（`makeDamaskTexture({repeat:[30,6.1]})`，粗糙度 0.9，同贴图作 bump `bumpScale 0.012`）；檐口上方奶油色墙面 `48×2.55` 位于 `y=8.36`。
- 五开间（`BAYS`），相邻开间以奶油大理石壁柱 + 黄铜柱头/柱础分隔；下部：深红大理石踢脚 + 金线、护墙板（dado）带金线框与菱形金饰、腰线（金-奶油-金三层）；上部：鎏金墙板线框、檐口、齿饰、饰带圆点；顶部壁柱间装饰。
- 每开间一幅画：外框/内框为 `ExtrudeGeometry` 真实环状挤出（圆角矩形外轮廓 + 内孔），暗木背板、内凹槽、亮金内衬边、串珠线（InstancedMesh）、角花玫瑰饰、顶部纹章与底部吊坠（`TubeGeometry`+球体）；画布平面在 `z=0.155`，`emissiveMap` 自发光 0.065；右下角深紫珐琅展签（程序化文字贴图，512×242 输出、720×340 逻辑坐标，显示 `N° 0N · SALLE D’HONNEUR`、标题最多两行、花饰与 tagline）；不可见 hitPlane 用于射线检测。
- 地面：`Reflector` 平面（`86×58`，位置 `(9.5,0,13.5)`，旋转 `-π/2`）使用自定义 `ParquetReflectorShader`（真实平面反射 + 横向模糊/波纹扰动 + 暖色衰减 + 距离淡出）；其上叠 `opacity: 0.62`、`clearcoat 0.65`、`clearcoatRoughness 0.18`、`envMapIntensity 0.75`、`roughness 0.3` 的凡尔赛拼花贴图平面（`makeParquetTexture({size:1024,cells:8})`，重复 `86/3.1 × 58/3.1`，`renderOrder=1`、`depthWrite:false`）。
- 家具与陈设：3 盏水晶吊灯 `_buildChandelier(x,y,z,scale)`（位置/缩放：`(-3.4, 6.15, 3.9, 1.0)`、`(11.25, 5.8, 3.2, 0.92)`、`(20.55, 5.86, 3.57, 0.88)`）；壁灯 `_sconce` 位于各壁柱；端景开间 `_buildEndBay`：拱形端镜（`archShape` + `archRingGeometry` + `ShapeGeometry` 镜面）+ 烛台玄关桌；侧廊太阳放射镜 `_buildSunburst(27.1, 3.58, 0.09)`；红丝绒围栏 `_buildBarrier()`；浮尘粒子 `_buildDust()`；每幅画一盏射灯 + 加色体积光锥（`ConeGeometry` + 自定义 ShaderMaterial，`uOpacity 0.016`）。
- 程序化贴图尺寸（`src/textures.js`）：织锦 512×512；大理石 512×512（`tone:'cream'|'red'`）；拼花 1024×1024；木纹 bump 256×256；展签 512×242；speckle 256×256（`makeSpeckleTexture` 目前未被场景引用，可复用勿删导出）；随机数用可复现 `rng(seed)`。

**灯光**
- `HemisphereLight(0xffdcb4, 0x1b0807, 0.26)`；`DirectionalLight(0xffd5a6, 0.22)` 位于 `(2,9,12)` 指向 `(9,3.3,0)`。
- 吊灯点光 `PointLight(0xffc78a, I, 16, 2)`：`(-2.6,6.9,3.5, 26)`、`(11.25,6.8,3.15, 24)`、`(20.55,6.85,3.5, 22)`。
- 每幅画 `SpotLight(0xffe7cc, spotPower, 24, 0.37, 0.9, 2)`，`spotPower = [132,148,148,172,196][i] ?? 150`，`position` 在画作上前上方、`target` 指向画心，`castShadow=true`，`shadow.mapSize 1024×1024`；`spot.userData` 记录 `spotBase` 供悬停增益。
- 环境反射：程序化环境场景经 `PMREMGenerator` 生成 `scene.environment`，`scene.environmentIntensity = 0.62`。

**材质**
- `MeshPhysicalMaterial` 金色系：`goldMain`、`goldBright`、`goldOld`、`goldDeep` 等（`metalness` 高、`roughness` 低、带清漆/环境反射），辅以 `cream`/`creamPlain` 奶油石、`bordeauxMarble`、`dado` 深木、`velvet` 红丝绒、`wood`、`mirror`、`crystal`（`emissiveIntensity 0.62`、`envMapIntensity 2.0`）、灯泡自发光色 `setRGB(3.4,2.1,1.0)` / `(2.6,1.6,0.75)`。
- 改材质前先看性能预算：新增透明/高细分材质会同时影响主场景与反射 Pass 的 GPU 开销。

**后处理与色调**
- `WebGLRenderer({ antialias:false, alpha:false, stencil:false, powerPreference:'high-performance' })`；`outputColorSpace = SRGBColorSpace`；`toneMapping = ACESFilmicToneMapping`；`toneMappingExposure = 1.0`；阴影 `PCFShadowMap` + `autoUpdate:false`。
- `EffectComposer`：场景 RT 为 `HalfFloatType`、`samples: 4`，**`composer.renderTarget1.dispose()` 必须保留**（Pass 链只读写 rt2，rt1 从未被使用）。Pass 顺序：`RenderPass → UnrealBloomPass(resolution, 0.2, 0.58, 0.91) → OutputPass`。
- `_buildArchitecture` 末尾、`_buildArtworks` 末尾调用 `_mergeStaticMeshes(root)` 按材质/阴影/索引/属性集合合并静态网格；合并后总 Mesh 节点约 140 个（原约 900）。**不得**把会独立动画或需要单独渲染的对象并入（画框 canvasMesh、展签、hitPlane、透明地面叠层、Reflector、InstancedMesh 均排除）。

**性能参数（改前先读 §5.4）**
- `dprCap = 1.5`；`maxBufferPixels = 3_800_000`；`minRenderScale = 0.65`；`renderScale` 初值 1；有效 DPR = `min(min(devicePixelRatio, 1.5), sqrt(3.8e6 / (w*h))) * renderScale`。
- 反射贴图 `960×540`，`multisample: 0`；`_reflectionDue` 为唯一刷新开关：`_isSceneMoving()` 为真时每帧标脏、下一帧渲染后消费并清零（等效隔帧刷新），静止时不再刷新；`setPaused(false)`、`_applyRenderResolution` 会强制标脏，静止前会补刷最后一帧。
- 自适应：`_adaptQuality(rawDt, now)`；`ema = ema*0.9 + rawDt*0.1`；`intro > 0.02`、页面不可见、`rawDt<=0` 或 `>0.25` 时不参与；分辨率变更后 1.6s 冷却；`ema > 1/47` 持续超过 1.0s 且 `renderScale > 0.65` → `renderScale -= 0.1`；`ema < 1/56` 持续超过 2.5s 且 `renderScale < 1` → `renderScale += 0.06`；变更走 `setRenderScale()` → `_applyRenderResolution(true)`。

### 4.8 响应式断点与降级

| 断点 | 行为摘要 |
|---|---|
| `max-width: 1320px` | 隐藏 `.side-locale`；缩小顶栏中间药丸字距；HUD 宽度 `min(350px, 31vw)`；导览轨 252px |
| `max-width: 1120px` | 隐藏顶栏中间药丸与营业药丸；HUD 310px、底距 34px；导览轨 228px；圆点 33px；详情两栏间距缩小；抽屉内边距缩小 |
| `max-width: 980px` | 隐藏滚动提示；HUD 280px、标题 38px；导览轨 200px；详情改单栏，舞台在上；隐藏详情计数；水印字号 `70vw` |
| `max-width: 760px` | 导览轨 172px、圆点 29px 且隐藏 tooltip 式 `::after`；HUD 230px 且隐藏 tagline；顶栏与详情顶栏左内边距 78px，隐藏品牌副标题；详情翻页改单列；导航按钮 44px、抽屉宽 `min(340px,90vw)` |
| `max-height: 760px` 且 `min-width: 981px` | 压缩 HUD/导览轨/顶栏底距；标题 `clamp(36px, 3vw, 48px)`；详情顶部 padding 92px；画框纹章缩小（宽 170px、top -48px）；导航按钮与列表紧凑化 |
| `(hover: none), (pointer: coarse)` | 强制隐藏 `#cursor`；`has-cursor` 不会添加 |
| `prefers-reduced-motion: reduce` | 见 §4.6 |

> 目标平台是桌面浏览器；以上窄屏规则只保证“不破版、可读”，不是移动端完整体验。最小验收视口 1280×720；主要验收视口 1440×900、1920×1080。

### 4.9 管理页视觉

- 深色博物馆后台：暗酒红径向渐变背景 + 极淡金点阵纹理（`.admin::before`）；顶栏左侧品牌锁 + “Atelier d’administration · 馆藏信息管理” + “Espace privé” 小标签；右侧本地存储状态 chip、草稿状态、金色“保存修改 Ctrl S”按钮。
- 三栏：左 `adm-side`（模块列表 `.adm-mod`，含序号、`44px` 左右缩略图、中文标题 + 法文副标题/标签，当前项高亮；底部说明与“恢复全部默认信息”链接按钮）；中 `adm-main`（“Aperçu en direct / 实时预览”，卡片 `#previewCard` 复刻首页详情页的画框 + 文章版式，金色背景光晕随当前 `glow`，水印序号）；右 `adm-edit`（六个编号小节 `01 作品图像 / 02 标题 / 03 一句话导语 / 04 导语 / 05 正文 / 06 延伸链接`，每节有法文小标 `Image/Titre/Accroche/Chapeau/Texte/Lien`；输入聚焦金边；`.is-invalid` 红边；底部“撤销更改”“恢复默认”）。
- 语义：错误提示 `role=status` 的 toast；对话框用原生 `<dialog>` 居中卡片（金色眉题、衬线标题、按钮右对齐，处于浏览器 top layer）；`admin.css` 中 `.adm-toast` 为 `z-index: 900`、`.adm-noscript` 为 `z-index: 999`。
- 管理页内**不得**出现 `<a>` 链接（预览中的延伸链接用 `<span>`，避免误触外跳）；只有顶栏/按钮/表单元素。
- 管理与首页共用配色、字体、画框类，不要另起一套设计语言。

### 4.10 文案与双语规范

- 中文为主：标题、一句话导语、导语、正文、按钮说明、drawer、管理页表单、toast 提示均为简体中文。法文用于固定装饰眉题/栏目名/按钮副标，如 `Galerie Dorée`、`Salle d’Honneur · I`、`Chef-d’œuvre`、`Votre visite`、`Parcours`、`Cliquer pour entrer`、`Voir`、`Échap`、`Précédent/Suivant`、`Pour aller plus loin`。不要随意新增中文解释性副标题破坏气质；新增法文需保持首字母大写与正确重音符号（é/è/œ/’）。
- 语气：编辑式、克制、有画面感；tagline 一句话 ≤约 25 个汉字，含一个具体意象；lead 约 2–3 句；正文 2 段左右（详情页按空行分段，建议 1–4 段）。
- 数字：`N° 01`、`09:30 — 18:00`、`€ 22`；中文年份/世纪用普通数字，如“1884 年”“十九世纪”。
- 确定性文案（改文案时保持含义一致或同步本文档）：预约 toast `演示模式：预约功能尚未接入真实票务系统。`；同步 toast `馆藏信息已更新，正在同步首页…`；WebGL 错误 `无法启动 3D 展厅。请使用支持 WebGL 2 的桌面浏览器（Chrome / Edge / Firefox），并确认已启用硬件加速。`。
- 文案可编辑性：画作的 6 个字段可在管理页改；其他固定文案（抽屉、顶栏、提示）改 HTML 或 `main.js`。虚构声明（馆名、地址、票价）不要包装成真实机构信息；画作图片与外部链接必须保留 Met Open Access（CC0）来源属性。

---

## 5. 技术要求

### 5.1 技术栈与版本

| 项 | 版本 / 约束 |
|---|---|
| 运行时 | 桌面浏览器，需支持 ES Modules、WebGL 2、IndexedDB、`BroadcastChannel`（可缺省降级）、`inert`、`<dialog>`；主测 Chrome/Edge 最新稳定版 |
| Node.js | 开发机使用 v22.23.4；CI 使用 Node 22（`actions/setup-node@v7`）；Vite 8 需现代 Node LTS，勿低于 22 |
| 构建 | Vite `^8.4.4`（Rolldown 内核），多页入口 `home: index.html`、`admin: admin.html`；`base: './'`；`server.host 127.0.0.1:5173`；`preview 127.0.0.1:4173`；`chunkSizeWarningLimit: 900` |
| 3D | `three ^0.187.0`（`three/addons/...` 引 `Reflector`、`EffectComposer`、`RenderPass`、`UnrealBloomPass`、`OutputPass`、`RoundedBoxGeometry`、`BufferGeometryUtils.mergeGeometries` 等） |
| 字体 | `@fontsource/cormorant-garamond ^5.3.1`、`@fontsource/manrope ^5.3.2`、`@fontsource/noto-serif-sc ^5.3.2`、`@fontsource/noto-sans-sc ^5.3.2` |
| 开发/测试依赖 | `playwright-core ^1.66.0`（回归脚本，需本机 Chrome，可用 `BENCH_CHROME` 覆盖路径）、`sharp ^0.35.6`（图像处理/在 bench 中比对截图；不是运行时依赖） |
| 包管理 | npm（`package-lock.json` 必须提交） |

### 5.2 工程结构与模块职责

```
.
├─ index.html            首页骨架：SVG sprite、加载幕、导航、3D 容器、HUD、详情页、抽屉、光标、toast
├─ admin.html            管理页骨架：顶栏、模块列表、实时预览、表单、对话框（noindex）
├─ vite.config.js        双入口构建、base './'、dev/preview 主机端口、chunk 警告阈值 900
├─ package.json          scripts: dev/build/preview/bench；type: module
├─ public/artworks/      10 张画作图（5 正图 + 5 缩略图），构建时原样拷贝到 dist/artworks/
├─ scripts/bench.mjs     固定机位回归测试台（Playwright + sharp + Chrome 硬件 WebGL）
├─ .github/workflows/deploy.yml   push main 自动构建并发布 GitHub Pages
├─ .gitignore            node_modules/、dist/、.workbuddy/、.bench/、.diag/、.tmp/、*.log 等
├─ .gitattributes        * text=auto；源码 LF；jpg/woff 等 binary
├─ docs/DELIVERY.md      本文档
└─ src/
   ├─ main.js    (1007 行) 首页控制器：加载幕、光标、导览轨、HUD、模块导航、详情页渲染与已开状态、抽屉、路由同步、键盘、同步监听、boot 编排
   ├─ scene.js   (2411 行) GalleryScene：渲染器/后处理/环境/材质、建筑与画框建模、实例装饰、浮尘、镜头路径与焦点计算、悬停射线、滚轮、自适应画质、公共控制 API
   ├─ textures.js (538 行) 程序化纹理：makeDamaskTexture / makeMarbleTexture / makeParquetTexture / makeGrainTexture / makePlaqueTexture / makeSpeckleTexture / rng
   ├─ data.js    (107 行) 五幅作品默认数据（artworks、ART_COUNT）
   ├─ store.js   (311 行) 本地持久化与数据契约：IndexedDB、文本规范化、画框自适应、覆盖应用、跨标签页同步
   ├─ admin.js   (953 行) 管理页控制器：草稿、校验、保存/撤销/恢复、图像压缩、实时预览、对话框、快捷键
   ├─ styles.css (2534 行) 设计变量、首页/详情/抽屉/导航/光标/加载幕/响应式/降级
   └─ admin.css  (1490 行) 管理页专属样式（复用 styles.css 的变量与画框/文章类）
```

依赖方向（禁止反向或循环）：`main.js → {data.js, store.js, scene.js, styles.css}`；`scene.js → {data.js, textures.js}`（**不直接 import store.js**；覆盖已由 main 在传入前写入 `artworks`）；`admin.js → {data.js, store.js, styles.css, admin.css}`；`store.js → 无`（纯浏览器 API，不依赖 three/DOM）；`textures.js → 无`。

### 5.3 构建与部署

- 本地命令：

```bash
npm ci                 # 首次/干净环境
npm run dev            # http://127.0.0.1:5173/ 与 /admin.html
npm run build          # 输出 dist/（index.html、admin.html、artworks/、assets/、字体）
npm run preview        # http://127.0.0.1:4173/ 预览构建产物
npm run bench -- capture <label>    # 需先启动 preview；见 §5.9
npm run bench -- compare <a> <b>
```

- `dist/` 不提交（`.gitignore`），由 CI 构建；`base: './'` 使 `dist/index.html`、`dist/admin.html` 可部署到任意静态服务器任意子路径（首页与管理页必须同目录，`artworks/` 相对路径才能同时正确解析）。
- GitHub Pages：仓库 Settings → Pages → Source = **GitHub Actions**（当前已启用）；工作流 `.github/workflows/deploy.yml`：
  - 触发：`push` 到 `main`、`workflow_dispatch`；
  - 权限：`contents: read`、`pages: write`、`id-token: write`；并发组 `pages`、`cancel-in-progress: false`；
  - `build` job：`actions/checkout@v7` → `actions/setup-node@v7`（node 22，`cache: npm`）→ `npm ci` → `npm run build` → `actions/configure-pages@v6` → `actions/upload-pages-artifact@v5`（`path: dist`）；
  - `deploy` job：`environment: github-pages`、`actions/deploy-pages@v5`（id `deployment`，输出 `page_url`）。
- 发布后验收：首页 `https://lujt0818.github.io/ArtGallary_3DWeb_demo/`、管理页 `.../admin.html` 均 200，资源（JS/CSS/artworks）相对路径全部 200，无控制台错误。部署可能需要 1–2 分钟传播。
- 本地推送如在受限网络下失败，不代表仓库问题：先检查代理/系统代理是否可用。

### 5.4 性能预算与实现约定

**渲染预算（硬约束）**

| 项 | 值 |
|---|---|
| 场景 RT | `HalfFloatType`，`samples: 4`；`renderTarget1` 已 dispose（禁止恢复使用或重新分配） |
| 最大绘制缓冲像素 | `3_800_000`（`maxBufferPixels`）：1920×1080@1× 与 2560×1440@1× 不触顶；1080p@150%、4K@150% 等按预算等比缩减有效 DPR |
| `dprCap` | 1.5 |
| 自适应 `renderScale` | 0.65–1.0；规则见 §4.7 |
| 反射 | 960×540 HalfFloat，隔帧刷新、静止冻结（`_reflectionDue`） |
| 阴影 | `PCFShadowMap`，静态烘焙一次（`autoUpdate=false`）；5 盏画作射灯各 1024²，不随帧更新 |
| 后处理 | Bloom（0.2 / 0.58 / 0.91）+ OutputPass；不新增全屏 Pass（确需新增须评估显存并重新采基线） |
| 目标帧率 | 无头 Chrome 硬件 WebGL（本机 AMD 核显）滚动测试 ≥ 约 40fps（1080p@100% 目标 >50fps；4K@150 目标 >35fps） |
| 显存估算 | 以 `bench` 输出为准：1080p@100% ≈ 217MB、1080p@150% ≈ 321MB、1440p@100% ≈ 314MB、4K@150% ≈ 321MB |

**网格与绘制约束**

- 静态物体合并进 `_mergeStaticMeshes`；新增装饰优先用 `InstancedMesh`（实例球段数已降为 6×4，花饰 8×6，Torus 6×14 `8` 径向分段；不要再调高）。
- 静态物体设 `matrixAutoUpdate = false` 由合并流程处理；不要每帧修改静态组变换。
- 目标基线：Mesh 节点 ≈ 143；静止每帧 draw calls ≈ 139（含反射刷新 ≈ 209）；主场景三角形 ≈ 355k（含反射 ≈ 677k）。新增内容后 draw calls 不应超过 300（静止）。
- 画作贴图为 1440px 长边（q88 4:4:4）与 640px 缩略图；上传统一压缩为 JPEG q0.88；展签 512×242。不要恢复 1800px 原图或更大画布。
- 场景暂停：详情页打开 1.5s 后 `setPaused(true)`（翻页 500ms）；管理页打开时首页被遮挡自然停；页面隐藏时 `_adaptQuality` 已跳过（不要求额外 RAF 停止，但可做优化）。

**改动画质/性能参数后的强制步骤**

1. `npm run build && npm run preview`；
2. `npm run bench -- capture <newLabel>`；
3. `npm run bench -- compare <baselineLabel> <newLabel>`，记录 PSNR、显存、draw calls、三角形、帧率；
4. 若是有意的视觉改动，需更新基线说明并在 PR/提交中给出对比截图与数值；性能回退超过 5% 必须解释或优化。

### 5.5 兼容性

- 主验收：Windows + Chrome/Edge 最新稳定版，硬件加速 WebGL 2，1920×1080 与 1440×900（`deviceScaleFactor` 1、1.5 均测）。
- 次验收：Firefox 最新版、Safari 17+（手动冒烟，非硬性回归项）。依赖特性：`inert`、`<dialog>`、`BroadcastChannel`（有 try/catch 降级为 `localStorage` `storage` 事件）、`canvas.toBlob`、`createImageBitmap`（有降级到 `<img>`）、`Element.replaceChildren`、`Array.prototype.at` 未用。
- 无 JavaScript：`<noscript>` 提示。
- 无 WebGL 2 / WebGL 上下文创建失败：加载幕显示错误文案（§4.10），不白屏。
- 已知 Windows 历史差异：同一场景在 Chrome 与 Edge 内核一致；若 Edge 明显卡顿，优先检查其硬件加速/效率模式/后台运行等设置，而不是先改代码。

### 5.6 无障碍（当前基础水平，改动时不得倒退）

- 交互控件使用语义化 `<button>` / `<a>` / `<nav>` / `<aside>` / `<article>`，并有 `aria-label` 或可见文本。
- 可切换区域维护 `aria-hidden`：`#detail`、`#infoDrawer`、`#moduleNav`、`#artTooltip`；导航按钮维护 `aria-expanded` 与动态 `aria-label`；当前圆点 `aria-current="true"`；导航当前项 `aria-current="page"`。
- 焦点：打开导航时聚焦当前项；关闭导航焦点回 `#navToggle`；关闭详情后焦点回触发元素（若仍在 DOM）；原生 `<dialog>` 由 `showModal()` 管理焦点；管理页切换模块/恢复默认后保持表单可用。
- 导航打开时背景 `inert`，防止 Tab 穿透；`#moduleNav` 关闭态 `inert`。
- 装饰性元素（SVG、眉题、分隔线、水印、颗粒层、背景）设 `aria-hidden="true"`，纯装饰文字不要被读屏重复朗读。
- 自定义光标仅为视觉增强，系统光标逻辑不被移除（`body.has-cursor` 时才隐藏）；所有功能可纯键盘完成（除画作悬停本身，但可用左侧导航/数字间接达到）。
- 动效尊重 `prefers-reduced-motion`；详情 3D 倾斜在该模式下关闭。
- 颜色对比：正文与说明文字均基于 `--ink` 系暖白落在深色底上；新增文字不得使用低对比灰。

### 5.7 安全与隐私

- 无后端、无第三方统计/追踪、无外链字体/脚本/CDN；字体随构建打包。
- 管理页无鉴权，仅本地工具：不要在任何页面添加指向 `admin.html` 的链接；保持 `noindex,nofollow`；不要声称它是线上 CMS。
- 可编辑文本全部通过 `textContent` / `createElement` 注入；不要为了“支持富文本”改成 `innerHTML`。需要加粗时用结构化字段而非原始 HTML。
- URL 白名单：展示与外跳链接必须经 `safeHttpUrl()`（`http:`/`https:`），`linkHost()` 仅用于展示主机名；外链 `target="_blank"` + `rel="noopener noreferrer"`。
- 图片上传：校验 `file.type` 以 `image/` 开头且 `size ≤ 30MB`；只经 Canvas 重编码为 JPEG，不读取 EXIF 展示，不保留原文件 Blob。
- 不把令牌、Cookie、密钥、个人信息写入仓库或前端；IndexedDB 中只有用户主动保存的馆藏改动。
- 若未来接入真实后端：必须增加身份认证与授权、服务端校验（同 §6.5 规则）、CSRF/上传限制；`admin.html` 需迁移到受保护的独立后台并加登录，不再依赖本地存储。

### 5.8 编码约定

- 语言：原生 ES Modules（`"type": "module"`），浏览器端无打包器语法（除 Vite 处理的 `@fontsource` CSS import 与相对 import）；无 TypeScript、无 JSX、无 ESLint 配置（保持现有风格即可：2 空格缩进、单引号、分号、尾逗号）。
- 命名：函数/变量 camelCase；常量 UPPER_SNAKE；DOM id 用小驼峰（如 `detailBody`）、class 用 BEM 风格（`.module-item__num`、`.adm-btn--gold`）；状态 class 用 `is-*` / `has-*`（`is-open`、`is-ready`、`is-invalid`、`is-busy`、`is-dragging`…）。
- DOM 查询集中在 `main.js` / `admin.js` 顶部的 `el = {...}` 映射；新增元素先在 HTML 加 id/类，再登记进映射。
- 文本与数据分离：`data.js` 只放默认数据；运行时 `artworks` 会被 `applyStoredOverrides` 与 `applyFrameAspect` 原地修改，不要假设它永远是静态常量。
- 事件监听：滚轮必须 `{passive:false}`；指针移动用 `{passive:true}`；避免滚动/移动事件中读写布局造成抖动（展签定位只写 transform）。
- 新增全局监听需考虑清理/幂等；现有代码为单页生命周期，仅在 `boot()` 执行一次。
- 注释使用英文或中法混排均可，但关键不变量（如 `renderTarget1` 释放、`#cursor` 层级、合并排除规则）必须留注释防止被“优化”掉。
- 提交：小步提交，一次提交只做一件事；合并使用 `--no-ff` 合并提交（现有历史风格 `merge: 合并 ... 到 main`）；推送前确保 `main` 通过构建与冒烟。

### 5.9 回归测试台（`scripts/bench.mjs`）

- 前置：本机安装 Chrome（默认 `C:/Program Files/Google/Chrome/Application/chrome.exe`，可用 `BENCH_CHROME` 指定）；先 `npm run build && npm run preview`（`http://127.0.0.1:4173`，可用 `BENCH_URL` 覆盖）；`preview` 页需带 `?bench=1` 才暴露 `window.__gallery`（正常访问不暴露）。
- 命令：
  - `npm run bench -- capture <label>`：在 `.bench/<label>/` 生成 5 张固定机位截图 `still-0..4.png`（1440×900，`deviceScaleFactor=1`，对应 `focusTimes[0..4]`）与 `metrics.json`（各配置 `1080p@100 / 1080p@150 / 1440p@100 / 4K@150` 的 drawingBuffer 尺寸、DPR、显存估算 `vram`、`calls`、`triangles`、FPS 均值/P95/结束时 `renderScale`）。
  - `npm run bench -- compare <a> <b>`：输出各机位 PSNR ≤、MAE、maxΔ、显存差、draw calls/三角形/帧率差。
  - `BENCH_LEGACY=1` 可把分辨率策略还原为旧实现，用于复现优化前基线（当前默认即最新策略）。
- 采集约定：等待 `#app` 淡入完成（`opacity=1`）后再截图；截图期间暂停渲染并冻结 `time`/尘埃，保证确定性；`bench` 依赖 `#app` 淡入 1.4s——修改入场过渡时同步修改 bench 的等待逻辑。
- `.bench/` 已在 `.gitignore` 中；不要提交测试截图。脚本里 `.bench/<label>/metrics.json` 是验收证据，完成验收记录数值即可清理本地目录。

---

## 6. 数据与接口约定

### 6.1 画作数据模型（`src/data.js` 中的 `artworks[]`）

| 字段 | 类型 | 默认数据必填 | 可编辑 | 说明 |
|---|---|---|---|---|
| `slug` | string | 是 | 否 | 作品唯一标识；仅 `[a-z0-9-]`，同时用作 IndexedDB 主键与 `#/oeuvre/<slug>` 路由段；全站唯一且**发布后不要改动** |
| `title` | string | 是 | 是 | 中文标题（≤60 字符）；用于 HUD、导览轨提示、3D 展签、详情页、左侧导航、管理页、文档标题、tooltip |
| `tagline` | string | 是 | 是 | 一句话导语（≤80 字符）；用于 HUD、tooltip、详情页、展签、左侧导航副标题 |
| `lead` | string | 是 | 是 | 导语（≤360 字符）；详情页首段（`.lead`） |
| `body` | string[]（运行时） / string（管理页草稿与存储） | 是 | 是 | 正文（≤2000 字符）；默认数据里为字符串数组（每项一段）；详情页每段一个 `<p>`；存储与表单用“空行分段”的字符串，`splitParagraphs()` 双向兼容 |
| `linkName` | string | 否（默认有值） | 是 | 延伸链接名称（≤60 字符）；与 `linkUrl` 必须同时有值或同时为空 |
| `linkUrl` | string | 否（默认有值） | 是 | 延伸链接地址（≤240 字符，仅 `http(s)`）；详情页显示为外链 |
| `image` | string（`data.js`） / string objectURL（运行时） | 是 | 仅通过管理页上传间接改 | 正图 URL；`./artworks/*.jpg`；长边 1440px，JPEG q88 4:4:4 |
| `thumb` | string | 是 | 同上 | 缩略图 URL（`./artworks/*-thumb.jpg`）；长边 640px；用于详情倒影与列表缩略图 |
| `imageAspect` | number | 是 | 否（由上传图宽高比重算） | 画芯宽高比 `w/h`；决定画框内孔尺寸与详情/预览布局 |
| `glow` | string（hex） | 是 | 否 | 详情页背景光晕色与调性（如 `#6c3b26`） |
| `position` | `{x, y, w}`（米） | 是 | 否（`w` 可由上传图重算，`y` 可平移） | 画芯中心世界坐标 `x/y` 与画芯宽度 `w`；`x` 决定挂在哪一开间 |
| `frameWidth` | number（米） | 是 | 否 | 画框线条宽度；外框宽 = `w + 2*frameWidth` |
| `index` | number | 是 | 否 | 0..4 的顺序号（与数组下标一致）；展签编号 `index + 41` 作为随机种子；`makePlaqueTexture` 用 `index + 1` 生成 `N° 0N` |

运行时内部字段（不要持久化、不要依赖其跨版本稳定）：`_frameBase`（`frameBase()` 首次计算时记录原始 `{aspect, outerW, y, fw}`，用于后续自适应基准）。

默认数据（基线状态，`ART_COUNT = 5`）：

| # | slug | title | tagline（摘要） | imageAspect | position `{x,y,w}` | frameWidth | glow | 正图 / 缩略图 |
|---|---|---|---|---|---|---|---|---|
| 01 | `madame-x` | X 夫人 | 一袭黑缎，让整个巴黎屏住呼吸。 | 948/1800 ≈ 0.527 | `{0.3, 3.38, 1.72}` | 0.28 | `#6c3b26` | sargent.jpg 758×1440 / thumb 337×640 |
| 02 | `young-woman-with-a-water-pitcher` | 持水壶的年轻女子 | 清晨的光，停在一只铜壶的弧面上。 | 1603/1800 ≈ 0.891 | `{3.56, 3.5, 2.12}` | 0.27 | `#2b4050` | vermeer.jpg 1282×1440 / thumb 570×640 |
| 03 | `the-death-of-socrates` | 苏格拉底之死 | 在毒芹汁递到手中的一瞬，他仍在谈论灵魂。 | 1800/1191 ≈ 1.511 | `{7.6, 3.44, 3.42}` | 0.28 | `#5a2419` | david.jpg 1440×953 / thumb 640×423 |
| 04 | `wheat-field-with-cypresses` | 麦田与柏树 | 天空在旋转，柏树像绿色火焰一样向上升腾。 | 1800/1428 ≈ 1.261 | `{11.66, 3.42, 2.58}` | 0.27 | `#6b5320` | vangogh.jpg 1440×1142 / thumb 640×508 |
| 05 | `aristotle-with-a-bust-of-homer` | 亚里士多德凝视荷马胸像 | 权力、荣耀与诗，在暗影里的一次对视。 | 1707/1800 ≈ 0.948 | `{15.3, 3.48, 2.24}` | 0.28 | `#4a2f11` | rembrandt.jpg 1366×1440 / thumb 607×640 |

默认 `linkName` 均为 `The Metropolitan Museum of Art`，`linkUrl` 分别指向 Met 藏品页（12127 / 437881 / 436105 / 436535 / 437394）。完整中文导语与正文见 `src/data.js`，不在本文档重复抄录（避免双份维护）。

### 6.2 画框自适应约定（`src/store.js`）

- 竖向可用槽位 `FRAME_SLOT = { top: 5.34, bottom: 1.42 }`（米，世界坐标；护墙板顶到檐口底，外框（含线条，不含顶部纹章）必须落在槽内，不得碰壁柱与檐口）。
- `fitFrameToAspect(art, aspect)`：
  - 取基准 `base = frameBase(art)`（原始 `aspect`、`outerW = position.w + 2*frameWidth`、原始 `y`、`fw`）；
  - `a = (有限且 >0 的 aspect) || base.aspect`；
  - `maxCanvasW = max(0.4, base.outerW - 2*fw)`（外框永不超过原始外宽 → 不会撞两侧壁柱）；
  - `maxCanvasH = max(0.4, FRAME_SLOT.top - FRAME_SLOT.bottom - 2*fw)`；
  - `w = min(maxCanvasW, maxCanvasH * a)`；`h = w / a`；
  - `half = h/2 + fw`；`y = base.y`；若 `y + half > top` 则 `y = top - half`；若 `y - half < bottom` 则 `y = bottom + half`（按高度封顶后沿竖向槽平移）；
  - 返回 `{ aspect: a, w, h, y, fw, outerW: w + 2*fw, outerH: h + 2*fw }`。
- `applyFrameAspect(art, aspect)`：写回 `art.imageAspect = fit.aspect`、`art.position.w = fit.w`、`art.position.y = fit.y`，返回 fit。
- 基准性质：当 `aspect === 原始 imageAspect` 时，结果必须与原挂法逐位一致（默认五幅作品在未上传新图时不可发生位置/尺寸变化）。
- 复用于三处：首页 `applyStoredOverrides()`（上传图真实宽高）、管理页预览 `currentAspect()/updateImageMeta()`（草稿图比例），以及管理页显示“画框自适应 比例 · 展厅尺寸约 w × h m”。修改公式时必须同时检查这三处与壁柱边界 `PILASTER_X`。

### 6.3 本地持久化（IndexedDB）

| 项 | 约定 |
|---|---|
| 数据库名 | `aurelia-atelier`（版本 `1`，升级时须写迁移并提升 `DB_VERSION`） |
| object store | `artworks`，`keyPath: 'slug'`，无额外索引 |
| 记录结构 | `{ slug: string, updatedAt: number, text?: { title, tagline, lead, body, linkName, linkUrl }, image?: { full: Blob, thumb: Blob, width: number, height: number, size: number, name: string } }` |
| 读写 API | `loadAllOverrides()` → `Promise<Record<slug, record>>`；`saveOverride(record)` → `put`；`deleteOverride(slug)`；`clearOverrides()`；失败均 reject，不吞错 |
| 默认即删除 | 保存时若文本等于默认值且无自定义图 → 删除记录（不存冗余“默认副本”） |
| `text` 规范化 | 所有文本在保存前经 `normalizeText()`：CRLF→LF、去首尾空白；`body` 段落用空行连接为规范字符串；`pickText(art)` 快照默认可编辑文本 |
| 旧记录迁移 | `normalizeText()` 内 `isLegacyText()`：若记录没有 `linkName/linkUrl` 且含 `titleZh/metUrl/artist/quote` 之一，视为旧格式：`title` 优先取 `titleZh`，`linkUrl` 取 `metUrl`，`linkName` 有 `metUrl` 时默认为 `The Metropolitan Museum of Art`；`body` 兼容数组。`loadDraft()` 必须先 normalize 再填表 |
| 图片存储 | 存两个 Blob（JPEG，`full` 长边 ≤1440、`thumb` 长边 ≤640，`image/jpeg` q0.88）；不存 objectURL；`hydrateRecord()` 在读取时补 `fullUrl/thumbUrl` |
| 覆盖应用 | `applyStoredOverrides(list)`：有 `text` → `applyText(art, text)`；有 `image.full` Blob → `art.image = createObjectURL(full)`、`art.thumb = createObjectURL(thumb or full)`、若宽高有效 → `applyFrameAspect(art, width/height)`；返回应用到多少幅；不修改 `list` 的长度或 `slug` |
| 存储不可用 | 首页 `boot` 捕获后仅 warn，继续展示默认内容；管理页捕获后在 `#storageChip` 显示不可用并阻止保存（显示错误 toast），不崩溃 |

### 6.4 跨标签页/跨页面同步协议

- 通道：`SYNC_CHANNEL = 'aurelia-artworks-sync'`（`BroadcastChannel`），消息 `{ type: 'artworks-updated' }`；同时写 `localStorage['aurelia-artworks-ping'] = String(Date.now())` 作为兜底（`storage` 事件）。
- 发送：`notifyArtworkUpdate()` 在管理页保存有变化、恢复当前（有记录时）、恢复全部（有记录时）后调用。
- 接收：首页 `subscribeArtworkUpdates(cb)` 收到任一信号 → toast `馆藏信息已更新，正在同步首页…` → 900ms 后 `location.reload()`；`syncReloading` 防重复触发。管理页自身不订阅（保存后自己更新状态）。
- 新增“会改变画作数据”的写操作必须调用 `notifyArtworkUpdate()`；新增只读页面如需同步，复用 `subscribeArtworkUpdates()`。

### 6.5 路由与 URL 约定

| 路由 / 参数 | 约定 |
|---|---|
| `/` 或 `/?...` | 首页展厅；无 hash 时 `parseRoute()` 返回 `gallery` |
| `#/galerie` | 展厅（明确路由，关闭详情后写入） |
| `#/oeuvre/<slug>` | 展品详情；`slug` 必须匹配 `/^[A-Za-z0-9-]+/` 且在 `artworks` 中存在；否则按 `gallery` 处理（不报错、不跳转） |
| `#/visite` / `#/visite/` | 参观信息抽屉 |
| 未知 hash | 视为 `gallery`，不写回地址栏 |
| `?bench=1` | 仅诊断：暴露 `window.__gallery`；不影响产品行为，可与其他 URL 并存 |
| 历史语义 | `openDetail/closeDetail/openInfo/closeInfo/goPrevNext/navigateToModule` 默认 `pushState`；`syncRouteFromLocation()` 全部 `{push:false}`；关闭详情返回展厅是 push（后退可回到该详情）；初始深链不 push |
| 标题 | 详情：`<title> — AURÉLIA`；其他：`AURÉLIA — Musée des Beaux-Arts · Galerie Dorée`（常量 `pageTitle`） |

### 6.6 `GalleryScene` 公共接口（`src/scene.js`）

```js
const gallery = new GalleryScene(container: HTMLElement, callbacks)
await gallery.init() // Promise<number[]> 返回 focusTimes（长度 = artworks.length）
```

`callbacks`（全部可选，场景只读调用）：

| 回调 | 触发时机 | 载荷 |
|---|---|---|
| `onProgress({ progress, target, percent })` | 每帧 `_lastPercent` 整数变化时（或强制） | `progress` 平滑值 0..1、`target` 目标值、`percent = Math.round(targetProgress*100)` |
| `onActive(index)` | `activeIndex` 改变时 | 当前作品下标（按 `activeThresholds` 或详情 `zoomArtIndex`） |
| `onHover(index)` | 射线命中变化时 | `-1` 表示无悬停 |
| `onHoverAnchor({ x, y, visible, index })` | 每帧悬停有效时 | 画作锚点屏幕像素坐标与可见性（用于展签定位） |
| `onArtClick(index)` | 画布点击且命中作品（非详情、未 blocked） | 作品下标 |

公共方法：

| 方法 | 作用 |
|---|---|
| `setBlocked(v)` | 屏蔽/恢复滚轮、点击、悬停（抽屉或导航打开时 `true`）；置 `true` 时清空悬停 |
| `setDetail(index, open)` | 设定详情状态与目标作品；`open=true` 时清空悬停并按新作品更新 active；不负责暂停/唤醒（由 `main.js` 用 `setPaused` 控制） |
| `setPaused(v)` | 暂停/恢复整个渲染循环；恢复时重置 `lastTime` 并强制反射刷新一帧 |
| `goToArtwork(i)` | 平滑转场到第 i 幅的焦点时刻（`focusTimes[i]`）；若距离 >0.3，先瞬移 35% 行程再缓动 |
| `nudge(delta)` | `targetProgress += delta`（钳制 0..1），用于键盘步进 |
| `jumpTo(progress)` | 设置 `targetProgress`（钳制 0..1），用于回到开头/外部定位 |
| `setRenderScale(scale)` | 手动设定内部渲染比例（0.65..1，经 `_applyRenderResolution`），一般由 `_adaptQuality` 内部调用 |
| 实例字段（只读/测试用） | `focusTimes`、`activeThresholds`、`progress`、`targetProgress`、`activeIndex`、`hovered`、`isDetail`、`zoom`、`dpr`、`renderScale`、`maxBufferPixels`、`minRenderScale`、`_lastPercent`、`composer`、`renderer`、`camera`、`scene`、`artworks` |

约束：`scene.js` 不读写 `location`、不操作 DOM UI、不 import `store.js`；它只依赖传入的 `artworks`（已被 `main.js` 应用过覆盖）。新增与场景相关的 UI 交互，优先通过上述回调/方法扩展，保持单向依赖。

### 6.7 `store.js` 导出（可被未来后端替换的边界）

| 导出 | 签名 / 约定 |
|---|---|
| `TEXT_KEYS` | `['title','tagline','lead','body','linkName','linkUrl']` |
| `SYNC_CHANNEL` | 同步广播频道名常量 |
| `splitParagraphs(value)` | `string \| string[] → string[]`；空行分段，段内单换行保留；过滤空段 |
| `pickText(art)` | 取可编辑文本快照（`body` 规范化字符串） |
| `cloneText(text)` / `textsEqual(a,b)` | 深拷贝 / 规范化后全等比较 |
| `normalizeText(text)` | 规范化 + 旧格式迁移（见 §6.3） |
| `applyText(art, text)` | 将规范化文本写回画作对象（`body` 转为数组） |
| `loadAllOverrides()` / `saveOverride(rec)` / `deleteOverride(slug)` / `clearOverrides()` | IndexedDB CRUD（异步；失败 reject） |
| `FRAME_SLOT` / `fitFrameToAspect(art, aspect)` / `applyFrameAspect(art, aspect)` | 画框自适应（见 §6.2） |
| `applyStoredOverrides(list)` | 首页启动用；返回应用数量；失败 reject 由调用方兜底 |
| `notifyArtworkUpdate()` / `subscribeArtworkUpdates(cb)` | 跨标签页通知；`subscribe` 返回取消函数 |

**替换为真实后端的建议契约**（当前未实现，属于后续迭代）：保持 `store.js` 上层函数名与返回形状不变，内部改为 `fetch('/api/...')`；服务端需提供：`GET /api/artworks/overrides`（返回同 `loadAllOverrides` 形状，图片以 URL 代替 Blob 时需在 `applyStoredOverrides` 同步支持 URL 路径）、`PUT /api/artworks/:slug`（multipart：文本 JSON + full/thumb 图片，服务端重新校验类型/大小/比例并压缩）、`DELETE /api/artworks/:slug`、`DELETE /api/artworks`；服务端校验规则必须与 §3.9/§6.1 一致（链接只允许 http/https、必填、长度上限）；多用户写权限需登录与角色控制；此时应废弃 `BroadcastChannel` 轮询或保留为本地即时通知。

### 6.8 关键 DOM 契约（自动化测试与样式依赖的 ID）

| 区域 | 必须存在的选择器 |
|---|---|
| 预加载 | `#loader`、`#loaderFill`、`#loaderPct`、`#loaderLabel`；完成 `.is-done`，失败 `.is-error` |
| 首页 | `#app`、`#stageWrap`、`#brandLink`、`#heroCopy`、`#heroIndex`、`#heroTitle`、`#heroTagline`、`#heroOpen`、`#scrollCue`、`#railFill`、`#railPercent`、`#railDots`（子项 `.rail-dot[data-index]`）、`#artTooltip`（`#tipNum/#tipTitle/#tipTagline`）、`#visitBtn`、`#cursor`（`body` 直接子级）、`#toast` |
| 模块导航 | `#navToggle`（`aria-expanded`）、`#navBackdrop`、`#moduleNav`、`#navList`、`#navCurrentZh`、`#navCurrentFr`；项为 `.module-item[data-module="gallery|art-0..4|visit"]`，含 `.module-item__num/__zh/__sub/__mark` |
| 详情页 | `#detail`、`#detailScroll`、`#detailBrand`、`#detailBack`、`#detailCount`、`#detailWatermark`、`#artFrame`、`#detailImage`、`#detailReflection`、`#detailNum`、`#detailTitle`、`#detailTagline`、`#detailLead`、`#detailBody`、`#detailLink`（`hidden`）、`#detailLinkAnchor`、`#detailLinkName`、`#detailLinkHost`、`#detailPrev`、`#detailPrevTitle`、`#detailNext`、`#detailNextTitle` |
| 抽屉 | `#infoBackdrop`、`#infoDrawer`、`#infoClose`、`#reserveBtn` |
| 管理页 | `#admin`、`#storageChip`、`#draftState`、`#saveBtn`、`#moduleList`（`.adm-mod[data-index]`, `#adm-mod-<i>`）、`#resetAllBtn`、`#previewCard`、`#previewImage`、`#previewReflection`、`#previewTitle`、`#previewTagline`、`#previewLead`、`#previewBody`、`#previewLink`、`#editForm`（`[data-field]`）、`#imageDrop`、`#imageInput`、`#imgThumb`、`#imgMeta`、`#imgFit`、`#resetImageBtn`、`#undoBtn`、`#resetBtn`、`#editDirty`、`#editStatus`、`#admToast`、`#admDialog`（`#admDialogTitle/#admDialogMsg/#admDialogActions`） |

`body` 状态类：`is-loading` → `is-ready`；`has-cursor`（精细指针）；`detail-open`、`info-open`、`nav-open`；管理页 `admin-body` → `is-ready`。

### 6.9 常量与可调参数速查

| 位置 | 常量 / 参数 | 当前值 |
|---|---|---|
| `src/scene.js` `constructor.path` | `camStart / camEnd / lookStart / lookEnd` | 见 §3.2 |
| `src/scene.js` `_setupRenderer` | `dprCap / maxBufferPixels / minRenderScale` | 1.5 / 3_800_000 / 0.65 |
| `src/scene.js` `_onWheel` | 灵敏度系数、单次上限 | `delta * 0.00052`，`delta ∈ [-220, 220]` |
| `src/scene.js` `_setupPost` | Bloom 参数 | `(0.2, 0.58, 0.91)`；RT `HalfFloatType, samples 4` |
| `src/scene.js` `_buildArchitecture` | 反射尺寸 | `960 × 540`，`multisample: 0` |
| `src/scene.js` `_buildArtworks` | 射灯功率数组 | `[132, 148, 148, 172, 196]`，兜底 `150` |
| `src/scene.js` `_buildArchitecture` | 半球/补光/吊灯光 | `0.26 / 0.22 / 26,24,22` |
| `src/main.js` 键盘区 | 步进与直达键 | `nudge(±0.085 / ±0.05)`；`/^[1-5]$/` |
| `src/main.js` `openDetail` | 暂停延迟 | 首次/普通打开 1500ms，详情间翻页 500ms |
| `src/main.js` `fitDetailFrame` | 画框留白与最大高 | `frameSide 88 / 72`，`maxH = min(innerHeight*(0.5/0.56), 640)` |
| `src/main.js` `positionTooltip` | 边距/避让 | `pad 14`、`bottomLimit 150/108`、`margin 46` |
| `src/admin.js` `normalizeImageFile` | 压缩规格 | full 1440px、thumb 640px、JPEG 0.88、底色 `#0b0504` |
| `src/admin.js` `handleImageFile` | 上传限制 | 仅 `image/*`，≤ 30MB |
| `src/store.js` `FRAME_SLOT` | 挂画竖向槽 | `{ top: 5.34, bottom: 1.42 }` |
| `src/data.js` | 作品数量 | 5（`ART_COUNT`） |

---

## 7. 验收标准

验收环境：Windows 10/11 + Chrome 或 Edge 最新稳定版（硬件加速可用），视口 1440×900 为主、1920×1080 与 1280×720 为辅；生产构建（`npm run build` + `npm run preview` 或线上 Pages 地址）。全部检查项通过且无控制台 `error`、无 `pageerror`、无 ≥400 的资源请求。

### 7.1 功能验收清单

**首页展厅**
- [ ] 首次打开：加载幕从 0% 平滑走到 100%，显示阶段文案，结束后揭幕，`#loader` 在约 1.6s 后从 DOM 移除；`#app` 完全显示（`opacity: 1`）。
- [ ] 静止摆位与 `data.js` 默认一致：镜头斜对展墙，可见五幅镀金画框、展签、酒红织锦墙、拼花地板反射、吊灯与暖光；无过曝/死黑/穿帮闪烁。
- [ ] 滚轮向下：画面平滑前推（带缓入缓出的惯性），百分比 `#railPercent` 从 `00` 递增到 `100`；滚轮向上可倒退；在两端不越界；`Ctrl + 滚轮` 不触发推进；`deltaMode` 行/页模式下步进合理。
- [ ] 镜头推进过程中，左下角 `N° 0N` / 标题 / 一句话导语随最近作品切换，圆点 `.rail-dot` 高亮与 `aria-current` 同步；切换时文案有过渡动画且无孤字换行（1280×720 下“持水壶的年轻女子”单行）。
- [ ] 滚动提示 `#scrollCue` 在初始显示，进度 >3% 或打开任意覆盖层后隐藏，回到开局/关闭覆盖层后按进度恢复。
- [ ] 点击任意圆点可平滑到达对应作品并激活其标题；播放过程中连续点击不卡死、无跳变穿模。
- [ ] 悬停任意画作：画框前浮并微放大、自发光与射灯增强；`Voir` 圆形光标出现；米色展签在画作附近出现且不遮挡指针（展签含 `N° 0N`、标题、导语与“探索画作” CTA），不在导览轨下方溢出；移出后展签消失、光标恢复。
- [ ] 悬停时点击画作：进入对应详情页，hash 为 `#/oeuvre/<slug>`。
- [ ] `#heroOpen` 点击：进入当前 `activeIndex` 作品的详情页。
- [ ] 顶栏品牌点击：回到展厅并回到 `progress = 0`（标题回到 01），hash 回到 `#/galerie`（若在详情页则关闭详情）。
- [ ] 顶栏“参观信息”打开右侧抽屉；`#reserveBtn` 点击弹出预约演示 toast，约 3.2s 后消失。

**键盘**
- [ ] 首页：`↓/PageDown/Space` 前进约 8.5%，`↑/PageUp/Shift+Space` 后退，`→/←` 前进/后退 5%，`Home/End` 到首尾作品，`1–5` 直达对应作品；焦点在按钮/链接上按 `Space` 不拦截。
- [ ] 详情页：`←/→` 循环上一幅/下一幅并更新 hash、标题、图片；`Esc` 关闭详情。
- [ ] 抽屉/导航：`Esc` 关闭；导航打开时 `Esc` 只关导航。

**详情页**
- [ ] 打开动画、CSS 镀金画框（外框/珠边/内衬/四角纹章/顶部纹章/反光/倒影）完整可见；图片按 `imageAspect` 正确显示且无拉伸变形；画框在 1440×900 与 1280×720 下均不溢出舞台、不遮挡文章。
- [ ] 指针在画框区域移动：画框产生轻微 3D 倾斜与高光跟随；移出后回正；`prefers-reduced-motion` 下不倾斜。
- [ ] 文案渲染完整：标题、tagline、lead、正文每段独立 `<p>`（与 `data.js`/当前覆盖一致）；字段为空时对应元素隐藏。
- [ ] 延伸链接块：默认五幅作品均显示（名称、主机名、外链箭头）；点击在新窗口打开正确 Met 地址；链接地址清空后保存，详情页不再显示该块且无残留 `href`；`javascript:` 等非 http(s) 值被拒绝（管理页校验拦截；即使绕过，`safeHttpUrl` 也不会输出）。
- [ ] 上一幅/下一幅按钮循环切换（05 → 01、01 → 05），按钮标题与 `aria-label` 正确。
- [ ] “返回展厅”关闭详情，背景 3D 场景恢复渲染与交互；打开详情约 1.5s 后场景渲染暂停（可用 `?bench=1` 或 Performance 面板验证帧活动停止，返回后恢复）。
- [ ] 无 `?bench=1` 时 `window.__gallery` 不存在（不泄漏调试对象）。

**左侧模块导航**
- [ ] `#navToggle` 始终可点（首页、详情页、抽屉之上）；点击打开左侧抽屉，显示“当前模块”中文/法文与 7 个模块（`00 展厅总览`、`01–05` 五幅作品、`06 参观信息`）及两组分组标题。
- [ ] 当前模块随状态高亮：展厅 → `gallery`；详情 → 对应 `art-i`；抽屉 → `visit`。
- [ ] 在详情页打开导航：背景 `#app/#detail/#infoDrawer/#infoBackdrop` 全部 `inert`，Tab 不会穿透；关闭后解除。
- [ ] 选择任意作品：详情页切到该作品、hash 更新、相机短暂转向并之后暂停；选择“展厅总览”：回到 `#/galerie` 且 `progress = 0`；选择“参观信息”：打开抽屉（详情先关闭）；`Esc` 关闭导航并焦点回到触发按钮。
- [ ] 修改某作品文字并保存后（管理页），导航中该作品的中文标题、副标题同步更新。

**路由与历史**
- [ ] 新标签直接打开 `#/oeuvre/madame-x`（或任一 slug）：加载幕结束后直接显示对应详情页，图片与文案正确，`document.title` 为 `<标题> — AURÉLIA`；直接打开 `#/visite` 时抽屉已打开。
- [ ] 未知 slug（`#/oeuvre/not-exist`）回退到展厅而非报错；未知 hash 同样视为展厅。
- [ ] 连续操作后浏览器后退/前进：详情 ↔ 展厅 ↔ 抽屉状态与 hash 幂等同步，无重复打开/残留 `body` 类、无控制台报错。

**参观信息抽屉**
- [ ] 打开时滚轮无法推动展厅、画作悬停与点击被屏蔽；遮罩、关闭按钮、`Esc` 均可关闭；关闭后滚轮与悬停恢复；hash 在 `#/visite` 与 `#/galerie` 之间正确切换。

**管理页（`admin.html`）**
- [ ] 首页任何位置均无指向 `admin.html` 的链接；直接访问管理页可正常加载（无控制台报错），显示 5 个模块、默认选中 `N° 01 · X 夫人`，预览与编辑表单初始值正确。
- [ ] 修改任一字段：实时预览立即更新、`#editDirty` 显示“未保存”、`#saveBtn` 与 `#undoBtn` 可用、`#draftState` 显示“有未保存的修改”、`beforeunload` 生效。
- [ ] 校验：清空标题/导语等必填项点保存 → 字段红框 `.is-invalid` + `aria-invalid`、错误 toast、焦点落到首个错误项，不写入存储；链接名称与地址只填一项 → 对应错误提示；`linkUrl` 填 `ftp://x` 或 `abc` → 链接地址错误；两项都空 → 允许保存。
- [ ] 保存成功：toast “已保存，首页内容已同步更新”、`#draftState` 变“已保存 · 已同步”；同一浏览器已打开的首页标签页收到同步提示并自动刷新，刷新后 HUD、tooltip、左侧导航、3D 展签与详情页均显示新内容。
- [ ] 修改标题/导语后刷新管理页：修改仍在（IndexedDB 持久化）；点“撤销更改”回到已保存值并 toast；点“恢复默认”经确认后清除该作品覆盖并恢复默认图文，首页同步；`#resetAllBtn` 清除全部。
- [ ] 有未保存修改时切换模块：弹出三按钮对话框（取消 / 放弃并切换 / 保存并切换），三种分支行为正确；侧栏 `↑/↓` 可切换模块。
- [ ] 上传图片（点击与拖拽均可）：处理后预览图与画框立即按新宽高比显示、`#imgFit` 显示比例与约略尺寸（米），`#imgMeta` 显示像素尺寸；未保存前首页不受影响；保存后首页刷新，3D 展厅对应画框宽高比与位置按自适应规则变化（不越出壁柱/檐口槽位、不裁切拉伸图片），详情页同比例显示，倒影缩略图正常。
- [ ] 上传非法文件（非图片）或 >30MB：错误 toast，不改变草稿；`#resetImageBtn` 恢复默认图并 toast“保存后生效”，保存后首页恢复默认图与挂法。
- [ ] `Ctrl/Cmd + S` 触发保存；`<dialog>` 中 `Esc` 视为取消；对话框打开时 `Ctrl+S` 不重复触发。
- [ ] 保存后刷新首页与再回到管理页，数据一致；无任何 `<a>` 元素出现在管理页（预览链接为 `<span>`）。

### 7.2 视觉回归（`npm run bench`）

- 固定机位：1440×900、`dsf=1`、五个 `focusTimes[i]` 静帧（`still-0..4.png`）。
- 对**非有意视觉改动**（性能优化、重构、修 bug）：与基线对比 `PSNR` 每个机位 ≥ **40 dB**，`MAE` ≤ 1.5/255；若差异集中在反射/粒子等有随机噪声区域，需人工放大对比确认无结构性变化（如几何缺失、颜色偏移、贴图错位）。
- 对**有意的视觉改动**：需附改动前后 `still-2.png`（或受影响机位）截图对比与说明，重新采集基线并在交付记录中更新本文档 §7.3 数值；不得以“看起来差不多”跳过。
- 所有机位不得出现：画框穿模/缺失、展签文字截断乱码、黑屏、过曝死白、控制台报错。

### 7.3 性能验收

以本机无头 Chrome（硬件 WebGL，`--ignore-gpu-blocklist --enable-webgl`）滚动测试为基准（基线采集于 2026-12-15，之后的功能均不改变 3D 场景渲染量；重采基线后更新此表）：

| 配置 | 显存估算（基线） | 帧率均值 / P95（基线） | 验收阈值 |
|---|---|---|---|
| 1920×1080 @100% | ≈ 216.6 MB | ≈ 51.1 fps / 20.9 ms | 显存 ≤ 基线 ×1.05；均值 ≥ 45 fps；内部分辨率保持 `renderScale = 1` |
| 1920×1080 @150% | ≈ 320.9 MB | ≈ 40.5 fps / 27.9 ms | 显存 ≤ 基线 ×1.05；均值 ≥ 34 fps |
| 2560×1440 @100% | ≈ 314.0 MB | ≈ 38.9 fps / 27.9 ms | 显存 ≤ 基线 ×1.05；均值 ≥ 33 fps |
| 2560×1440 @150%（“4K@150”） | ≈ 320.9 MB | ≈ 37.5 fps / 27.9 ms | 显存 ≤ 基线 ×1.05；均值 ≥ 32 fps；绘制缓冲像素不超过预算（≈ 3.8MP × renderScale²） |

- 静止时 draw calls ≤ 160、含反射刷新 ≤ 240；Mesh 节点数 ≤ 170；主场景三角形 ≤ 380k（含反射 ≤ 720k）。当前基线：Mesh 143、静止 139 calls / 35.5 万三角形，含反射 209 calls / 67.7 万三角形。
- 显存条目中不得出现 `composer.rt1`；反射目标必须为 960×540；场景 RT 必须为 4× MSAA HalfFloat 且宽度不超过预算。
- 人工体验：1440×900 下连续滚轮滚动全程无长时间卡顿（>100ms 掉帧不连续出现）；悬停延迟可感知地低；详情页打开 1.5s 后 GPU 占用明显下降。
- 若验收机器 GPU 不同（非本机 AMD 核显），须在交付记录中注明硬件与实测数值，阈值按同机基线同比判断。

### 7.4 健壮性与降级验收

- 强制 WebGL 失败（如禁用硬件加速/无 WebGL 的浏览器）：加载幕不消失，显示 `无法启动 3D 展厅。请使用支持 WebGL 2 的桌面浏览器（Chrome / Edge / Firefox），并确认已启用硬件加速。`，控制台可有一处错误日志，页面不白屏、无未捕获异常。
- 禁用 IndexedDB / 隐私模式限制：首页仍能展示默认内容；管理页顶部 chip 显示“本地存储不可用 · Stockage indisponible”，保存时错误提示而非崩溃。
- 上传损坏图片（扩展名伪装）：toast “无法读取该图片，请更换文件后重试”，草稿保持原样。
- 窗口从 1920×1080 拖动到 1280×720：场景重排（`_onResize`）、详情页/预览框重新适配、HUD 不重叠溢出；滚动条不出现。
- `prefers-reduced-motion: reduce`：无颗粒/加载动画/详情倾斜；所有内容仍可操作。
- 隐藏标签页再返回：`_adaptQuality` 不因后台暂停误降分辨率。

### 7.5 构建与部署验收

- `npm ci`（干净环境，Node 22）无错误；`npm run build` 成功，`dist/` 含 `index.html`、`admin.html`、`artworks/`（10 张图）、`assets/`（JS/CSS/字体）；`dist/index.html` 中资源引用为相对路径（`./assets/...`）。
- `npm run preview` 下 §7.1 冒烟通过；`/admin.html` 同样可访问。
- 推送 `main` 后 GitHub Actions `Deploy to GitHub Pages` 的 `build`、`deploy` 两个 job 均成功；线上首页与管理页加载无 404、无控制台错误；线上 `index.html` 与本地 `dist/index.html` 一致。
- 部署于任意子路径（如 `/ArtGallary_3DWeb_demo/`）时，进入详情深链、刷新页面、访问管理页均正常（hash 路由不受服务端路径影响）。

### 7.6 验收命令（可直接执行）

```bash
npm ci
npm run build
npm run preview &                 # 或单独终端启动；等待 4173 就绪
# 无头冒烟：可用任意 Playwright 脚本访问 http://127.0.0.1:4173/ 与 /admin.html
npm run bench -- capture after    # 与已有基线比较：npm run bench -- compare baseline after
git status --short                # 确认无未提交构建产物/临时文件（.bench/ 已忽略）
```

验收记录需包含：验收日期、浏览器与版本、GPU 型号、`bench compare` 的 PSNR/显存/帧率表、控制台报错数（必须 0）、失败请求数（必须 0）、以及已知问题（如有）。

---

## 8. 交付物清单

### 8.1 源码与配置（均已纳入 Git，分支 `main`）

| 路径 | 类别 | 说明 |
|---|---|---|
| `index.html` | 页面 | 首页 + 详情页 + 抽屉 + 模块导航 + 加载幕 + 光标 + toast 骨架；内联 SVG 纹章 |
| `admin.html` | 页面 | 管理页骨架（noindex） |
| `src/main.js` | 脚本 | 首页控制器（加载、UI、路由、键盘、状态、同步） |
| `src/scene.js` | 脚本 | 3D 场景与渲染管线、镜头与交互、画质自适应 |
| `src/textures.js` | 脚本 | 程序化贴图与展签生成 |
| `src/data.js` | 数据 | 五幅作品默认数据 |
| `src/store.js` | 数据层 | IndexedDB 覆盖存储、文本规范化、画框自适应、跨页同步 |
| `src/admin.js` | 脚本 | 管理页控制器 |
| `src/styles.css` | 样式 | 设计变量与全站视觉、响应式、降级 |
| `src/admin.css` | 样式 | 管理页视觉 |
| `package.json` / `package-lock.json` | 配置 | 依赖与脚本；锁文件必须保留 |
| `vite.config.js` | 配置 | 双入口、相对 base、dev/preview 端口 |
| `.gitignore` / `.gitattributes` | 配置 | 忽略 node_modules/dist/临时目录；换行与二进制约定 |
| `.github/workflows/deploy.yml` | CI/CD | GitHub Pages 构建与部署 |
| `scripts/bench.mjs` | 测试 | 固定机位回归测试台 |
| `docs/DELIVERY.md` | 文档 | 本文档（Agent 交接说明） |

### 8.2 静态素材

- `public/artworks/`：`sargent.jpg`（758×1440, 130KB）、`sargent-thumb.jpg`（337×640）、`vermeer.jpg`（1282×1440, 359KB）、`vermeer-thumb.jpg`（570×640）、`david.jpg`（1440×953, 194KB）、`david-thumb.jpg`（640×423）、`vangogh.jpg`（1440×1142, 779KB）、`vangogh-thumb.jpg`（640×508）、`rembrandt.jpg`（1366×1440, 240KB）、`rembrandt-thumb.jpg`（607×640）。正图与缩略图均为 JPEG（正图 q88 4:4:4），长边分别 ≤1440 / ≤640。
- 来源与授权：The Metropolitan Museum of Art Open Access（CC0），已裁去扫描白边；不得引入未授权图片替换默认素材。

### 8.3 环境与运行

- 本地：`npm install`/`npm ci` 后 `npm run dev`（`http://127.0.0.1:5173`，管理页 `http://127.0.0.1:5173/admin.html`）。
- 生产：`npm run build` 产出 `dist/`；`npm run preview` 于 `http://127.0.0.1:4173`。
- 线上：GitHub 仓库 `LuJT0818/ArtGallary_3DWeb_demo`，Pages 源 = GitHub Actions；访问地址见文档头表。
- 不纳入版本库：`node_modules/`、`dist/`、`.bench/`、`.diag/`、`.tmp/`、`.workbuddy/`、日志与系统文件。

### 8.4 交付状态声明

- 已完成功能：§2 全部条目（首页 3D 展厅、详情页、参观信息抽屉、左侧模块导航、管理页、路由、键盘、响应式基础、构建与自动部署、回归测试台）。
- 未完成/范围外：§1.3 全部；无后端、无真实预约、无登录、无多语言切换、无移动端专项。
- 本地验证结果（2026-12-18，生产预览 + 无头 Chrome 1440×900）：首页加载与模块导航打开正常、导航点击 `art-2` 进入 `#/oeuvre/the-death-of-socrates` 且延伸链接显示 `The Metropolitan Museum of Art → metmuseum.org`、`→` 翻到下一幅、`Esc` 返回 `#/galerie`、`#/visite` 抽屉打开、`admin.html` 正常加载 5 个模块与 6 个编辑字段、控制台 0 错误 0 失败请求。

---

## 9. 常见迭代 Recipe（给接收方）

### 9.1 新增第 6 幅作品

1. 在 `public/artworks/` 放入 `newpiece.jpg`（长边 1440）与 `newpiece-thumb.jpg`（长边 640）。
2. 在 `src/data.js` 的 `artworks` 末尾追加一项，填全 §6.1 的字段（`slug` 唯一；`index: 5`；`position.x` 放在现有第五开间右侧且不越过下一壁柱——当前展墙共 5 个 `BAYS`，加第 6 幅需要扩展 `BAYS`、`PILASTER_X` 与建筑长度或调整现有挂点，属于场景布局改动，需重算 `position` 并目视检查不撞壁柱；`imageAspect` = 图片宽/高；`frameWidth` 取 0.27–0.28）。
3. `src/scene.js` `_buildArtworks` 的射灯功率数组 `[132,148,148,172,196]` 增加第 6 项（或依赖兜底 `150`）。
4. `src/main.js` 键盘直达正则 `/^[1-5]$/` 改为 `/^[1-9]$/`（或 `^[1-<n>]$`）。
5. 其余自动生效：导览轨圆点、左侧导航（编号、分组位置）、焦点时刻 `focusTimes`、HUD、详情页翻页循环、管理页模块列表（`05` 小标题在 `admin.html` 写死为 `05`，需同步；`#previewBadge` 动态）。
6. 运行 `npm run build && npm run preview`，按 §7.1 冒烟并跑 `npm run bench`；若改动场景几何，更新基线并记录。

### 9.2 只改某幅作品的文案/图片

- 推荐：访问 `admin.html` 编辑并保存（浏览器本地生效），或直接改 `src/data.js`（对所有访问者生效）。两者同时存在时**本地覆盖优先**；要恢复 `data.js` 新默认值，需在管理页“恢复默认”（或清空浏览器 IndexedDB `aurelia-atelier`）。开发时注意：同一浏览器之前保存的覆盖会盖住你在 `data.js` 里改的新默认值，测试默认态请先重置本地覆盖。

### 9.3 修改视觉/性能（不改变功能）

1. 先读 §4.7 与 §5.4；改颜色/字体优先只动 `:root` 变量与 CSS；改 3D 参数只动 §6.9 表中的常量。
2. 每次只改一类；`npm run build && npm run preview`；`npm run bench -- capture <label>` 与 `compare`；目视检查 `still-0..4.png` 与 1080p@100/150、4K@150 数值。
3. 涉及画框/挂法改动时同时检查 `FRAME_SLOT`、`PILASTER_X`、五幅默认作品 `position`，并跑一遍管理页上传不同比例图片（竖图/横图/方图/超宽图）验证不撞壁柱、不越槽、不裁切。

### 9.4 新增一个模块页面（例如“展览日程”）

1. 选定 hash 路由（如 `#/agenda`）并扩展 `parseRoute()` → `syncRouteFromLocation()`；为视图建立开关状态与互斥清理（参考 `infoOpen/currentDetail`）。
2. 若需加入左侧导航：在 `buildModules()` 增加 `kind` 项并补 `navigateToModule` 分支；更新 `currentModuleId()` 优先级。
3. 若为全屏覆盖层：在 `index.html` 的 `#detail` 之后、`#infoDrawer` 之前加 `<section>`（z-index 参考 §4.5 层级表；不能超过光标 9000 与加载幕 2000；高于详情 1000 的新层自行选 1200–1490 区间并登记本文档）；`#cursor` 保持 `body` 直接子级。
4. 若需要新 3D 交互：扩展 `GalleryScene` 回调与公共方法，不要在 `scene.js` 中访问 location 或 DOM UI。

### 9.5 接入真实后端（本地存储 → 数据库）

按 §6.7“替换为真实后端的建议契约”：只改 `store.js` 内部实现与 `applyStoredOverrides` 的图片 URL 适配，保持函数签名与返回形状；`admin.js` 的草稿/校验/保存流程不需要重写；必须补充认证、服务端校验、上传安全与失败重试 UI，并更新 §2.6、§5.7、§6.7 文档描述。

### 9.6 常见坑

- 改主题色时记得同时改 `index.html` 与 `admin.html` 内联 SVG 渐变（`goldGrad/goldLight`）与 `textures.js` 中的金色序列，否则画框/纹章与 CSS 会脱节。
- 修改 `artworks` 数组顺序或数量后，`#adm-mod-<i>`、展签 `index`、`focusTimes`、`activeThresholds`、圆点与导航编号都依赖数组下标；不要单独改 `index` 字段而不改顺序。
- 修改 `#app` 淡入时长（1.4s）会影响 `bench.mjs` 的等待逻辑与所有截图验收。
- 管理页 `hydrateRecord()` 必须在 `loadDraft()` 之前/之内完成，否则预览会引用已失效的 objectURL；切换草稿/重置时必须调用 `revokePendingDraft()` 释放仅存在于草稿的内存 URL。
- 不要给 `#detail` 内部或 `#moduleNav` 添加会创建新层叠上下文的 `transform/filter/opacity` 动画到祖先元素上而不核对 z-index 表。
- 顶部 `#navToggle` 在窄屏与详情页态（`body.detail-open`）位置有单独样式，改顶栏内边距时两处同步。
- `store.js` 的 `textsEqual()` / `applyText()` 假定 `body` 可数组；写新比较逻辑前先过 `normalizeText()`。

---

## 10. 已知限制与风险

| 项 | 现状 / 影响 | 建议 |
|---|---|---|
| 无后端 | 管理页修改只在本浏览器生效，换设备/访客看不到；无法多端同步 | 按 §9.5 接入后端与登录后再对外称为内容后台 |
| 管理页无鉴权 | 虽然不在站内链接、`noindex`，但 URL 可猜；修改仅本机 IndexedDB，风险低 | 保持不加链接；未来若接入后端必须迁移到受保护路径 |
| 预约按钮 | 仅 toast 提示，无票务逻辑 | 若需真实功能需独立需求、后端与合规评估 |
| 桌面优先 | 窄屏仅基础响应式，画作滚轮体验以鼠标为准；触屏可用键盘/导航，但未做手势 | 如需移动端须单独立项重做交互与画质档位 |
| 字体体积 | 中文 4 套字号文件较大，首屏加载慢于普通站点 | 子集化（仅保留常用字）或减少字重，改动后需重新核对字形与加载幕等待（`waitForFonts`） |
| 设备差异 | 核显 4K@150% 触发自适应降档，清晰度略降 | 调高 `maxBufferPixels` 可换清晰度（显存线性增加）；改动须重测并更新基线 |
| 测试台依赖本机 Chrome | `bench.mjs` 默认路径为 Windows Chrome | 其他环境用 `BENCH_CHROME`/`BENCH_URL` 指定；离线无浏览器时以手动清单验收 |
| 键盘直达 `1–5` | 写死 5 | 新增作品时同步正则（§9.1） |
| Edge 卡顿 | 同机内核无差异，通常为浏览器设置（效率模式/硬件加速/缩放） | 先排查浏览器设置，再评估代码；不要为此未测先降画质 |
| 部署网络 | 本机访问 GitHub 可能需要本地代理 | 推送失败时检查代理端口与系统代理；CI 在 GitHub 云端执行不受本地网络影响 |
| 无 README 之外的入门说明 | 目前只有本文档 | 可增补根目录 `README.md`（精简版入口 + 指向本文档） |

---

## 11. 术语表

| 术语 | 含义 |
|---|---|
| 展品 / 作品 / Artwork | `data.js` 中的一项，对应一件挂墙作品、一个 `#/oeuvre/<slug>` 详情页、一个左侧导航模块、一个圆点 |
| 覆盖（Override） | 管理页保存在 IndexedDB 的针对某幅作品的文本/图片修改记录；读取时叠加到 `data.js` 默认值之上 |
| 草稿（Draft） | 管理页当前正在编辑、尚未保存到 IndexedDB 的文本与图片状态 |
| 焦点时刻 `focusTimes[i]` | 镜头进度 `t ∈ [0,1]` 中第 i 幅画被构图评分最高的位置；圆点与 `goToArtwork(i)` 的目标 |
| 进度 `progress` / 目标 `targetProgress` | 0..1 的镜头行程；滚轮/键盘只改目标，实际值每帧指数逼近 |
| 像素预算 `maxBufferPixels` | 限制绘制缓冲总像素（3.8MP），超出时按比例降低有效 DPR，保证高缩放/高分屏显存不膨胀 |
| 渲染比例 `renderScale` | 内部清晰度档位（0.65–1.0），由 `_adaptQuality` 按帧时 EMA 自动升降，独立于 CSS 与 DOM 文本 |
| 回归测试台 / bench | `scripts/bench.mjs`：固定五个机位截图 + 显存估算 + draw calls/三角形 + 滚动帧率，用于每次改动的 A/B 对比 |
| 管理页 / atelier / admin | `admin.html`：隐藏的本地馆藏编辑页（“Atelier d’administration · 馆藏信息管理”） |
| 模块导航 | 左上角汉堡按钮展开的左侧抽屉，列出全部站点模块并可跳转 |

---

*文档版本：v1.0（2026-12-18），对应代码基线 `main@4be3c5c`。后续任何改变外部行为、数据结构、接口、性能基线或交付范围的提交，都应同步更新本文档对应章节与“代码基线”表。*
