# 02 GPU 像素引擎与 LeaferJS 交互覆盖层简报

- **智能体**：Agent 2（`gpu-canvas-engineer`，Wave 2）
- **归属边界**：严格限定在 `src/engine/gpu/*`、`src/engine/overlay/*` 与本简报文件；未改动任何 `src/types/*`、`src/store/*`、`server/*` 或 `src/components/*` 文件。
- **TypeScript 验收**：`npx tsc --noEmit` 对 `src/engine/gpu/*` 与 `src/engine/overlay/*` **零报错通过**（0 errors）。

---

## 一、已交付模块清单与导出契约

| 文件路径 | 核心职责 | 主要导出 |
| :--- | :--- | :--- |
| `src/engine/gpu/proceduralDemo.ts` | 浏览器离屏 Canvas 程序化高奢演示资产生成器（0 外部网络依赖，启动即可体验 2.5D 重打光） | `ProceduralRingAssets`, `ProceduralDemoBundle`, `createProceduralBackdropDataUrl()`, `createProceduralRingAssets()`, `generateProceduralDemoAssets()`, `createProceduralDemoDocument()` |
| `src/engine/gpu/jewelryRelightFilter.ts` | PixiJS v8.24 (`Filter` + `GlProgram` + `UniformGroup`) 2.5D 虚拟珠宝影棚重打光与实时调色着色器 | `JewelryRelightFilter`, `JewelryRelightFilterOptions`, `createJewelryRelightFilter()`, `hasActiveAdjustments()` |
| `src/engine/gpu/PixiStageEngine.ts` | 底层 WebGL2 GPU 多图层渲染引擎（与上层共享冻结视口映射方程，支持 10 种混合模式、A/B 卷帘、微距采样与原生导出） | `PixiStageEngine`, `PixiStageInitOptions`, `LoupeSampleOptions` |
| `src/engine/overlay/EditorOverlayCanvas.ts` | 上层透明 LeaferJS (`leafer-ui@2.3.5`) 矢量交互与 HUD 覆盖层，覆盖全部 7 种工作室工具与 A/B 卷帘拖拽 | `EditorOverlayCanvas`, `OverlayCallbacks`, `OverlaySyncParams`, `MaskBrushOptions` |

---

## 二、核心图形与交互架构实现细节

### 1. 程序化高奢 2.5D 演示资产（`src/engine/gpu/proceduralDemo.ts`）
- **暗调丝绒与玄武岩底座背景（`1024×1024`）**：多级顶光柔光箱衰减、透视磨砂玄武岩展台（含香槟金倒角高光棱线）、双层接触阴影、金光反射柔晕与 128×128 平铺微颗粒肌理。
- **解析 3D 光线追踪 18K 黄金四爪独钻戒指（`512×512` RGBA + 像素级对齐三图）**：
  - **戒臂与四爪**：基于有符号距离场（SDF）光线步进构建舒适圆弧 D 型截面戒臂、拱肩、托架与 4 枚收尖爪镶；叠加沿圆周分布的**高频拉丝金属纹理**与内圈下沿**正序左至右立体雕刻 `Au750` 印记**（带 V 型凹槽法线扰动，200%–400% 放大镜下字迹锐利可辨）。
  - **八角明亮式切割钻石**：采用 33 平面**精确凸多面体光线求交**（1 台面 + 8 星瓣 + 8 主风筝刻面 + 8 腰棱 + 8 亭部底面），每个刻面输出真实刚性 3D 平面法线、刻面棱线锐利高光与内部折射火彩（IOR ≈ 2.417）。
  - **100% 亚像素对齐贴图**：同步产出相机空间 **3D Normal Map**、**单目 Depth Map** 与 **Zone A Alpha Mask**，并内置结果缓存与 `createProceduralDemoDocument()` 工厂函数（含可编辑 `LUMINA ATELIER` / `AU750 · 18K GOLD SOLITAIRE` 高奢矢量标题层）。

### 2. 2.5D 虚拟珠宝影棚 GPU 着色器（`src/engine/gpu/jewelryRelightFilter.ts`）
- **PixiJS v8.24 原生管线**：继承 `Filter`，通过 `GlProgram.from` + `UniformGroup`（`mat3x3<f32>`、`mat2x2<f32>`、`vec4<f32>`）实现，并在 `apply()` 中调用 `filterManager.calculateSpriteMatrix(uFilterMatrix, targetSprite)` 与 `worldTransform` 提取 `uRotation`，保证图层在缩放、平移、旋转及 Filter 纹理 padding 情况下法线/深度/蒙版 UV 100% 像素对齐，且灯光方向始终锁定影棚世界空间。
- **360° 虚拟珠宝影棚反射穹顶**：
  - 顶部/主方向**白色柔光箱（`softbox`）**与可调微面光泽度（`sharpness`）；
  - 珠宝棚拍标志性**黑卡吸光板（`blackCard`）**负向补光，在金属高光侧面雕刻高级暗部反差；
  - 反向**轮廓轮廓光带（`rim`）** Fresnel 勾边；
  - 冷铂金 ↔ 暖香槟金**色温调节（`temperature`）**；
  - 无外部法线图时自动启用 3×3 Sobel 梯度合成临时 2.5D 法线，保证用户刚导入任意图片即可实时交互打光。
- **贵金属色度锁定（`hueLock`）**：片元着色器内置完整 **linear sRGB ↔ OKLab** 转换，在保留重打光亮度 `L_lit` 与纯白钻石高光释放的同时，将金属中间调 `(a, b)` 色度锁回原始贵金属色域，彻底杜绝暖光把 925 纯银 / PT950 铂金染黄。
- **景深散景与宝石星芒**：12 采样点 Vogel 螺旋盘景深散景（`focusDepth` + `bokeh`，含前景防溢出保护）+ 4 向光学衍射交叉星芒（`glint`，仅触发于高亮低饱和宝石尖峰）+ 完整非破坏性调色（`exposure`, `contrast`, `highlights`, `shadows`, `saturation`, `temperature`, `tint`, `clarity`），全程正确处理 Pixi 预乘 Alpha 解预乘/再预乘。

### 3. 底层 PixiJS v8 渲染引擎（`src/engine/gpu/PixiStageEngine.ts`）
- **完全遵循冻结契约**：实现 `ARCHITECTURE_CONTRACT.md` §3.1 全部方法与类型（`init`, `syncDocument`, `syncViewport`, `resize`, `exportFlattenedDataUrl`, `sampleLoupePatch`, `destroy`），并扩展提供 `exportCompositeDataUrl()`、`exportLayerCanvas(layerId)`（供 PSD 单层导出）及 `getRendererBackend()`。
- **1:1 冻结视口方程**：
  `screenX = containerW / 2 + panX + (docX - docW / 2) * zoom`
  `screenY = containerH / 2 + panY + (docY - docH / 2) * zoom`
- **全量图层与混合模式**：按 `layers[0]`（底）→ 末位（顶）顺序渲染 `raster`、`vector_text`、`svg_overlay` 与 `adjustment` 全局调色层；显式注册 PixiJS v8 高级混合模式扩展（`ColorBlend`, `OverlayBlend`, `SoftLightBlend`, `HardLightBlend`, `DarkenBlend`, `LightenBlend`, `LuminosityBlend`）并启用 `useBackBuffer: true`，使 10 种混合模式全部原生可用。
- **A/B 卷帘零额外纹理拷贝**：通过共享 `beforeContainer`（左侧裁剪：渲染 `originalImageDataUrl` 无重打光原图）与 `afterContainer`（右侧裁剪：渲染当前锁定+重打光+调色结果），卷帘拖拽 60fps 零抖动。
- **显存与生命周期安全**：对 URL / 长 DataURL 使用 FNV-1a 快速哈希建索引、合并并发解码、SVG 自动栅格化上传 WebGL、超过 48 张上限自动 LRU 淘汰未引用纹理；`init()` 幂等并防范 React 19 StrictMode 双挂载/中途 `destroy()` 泄漏。

### 4. 上层 LeaferJS 交互覆盖层（`src/engine/overlay/EditorOverlayCanvas.ts`）
- **全工具 60fps 交互**（严格使用与底层一致的 §2.1 视口方程，所有线框/手柄/徽章保持 1px 屏幕锐利度）：
  - `select`：支持旋转图层精确逆变换点选、8 方向锚点锁定缩放（角点/Shift 等比）、围绕几何中心平滑旋转（Shift 15° 吸附）、拖动时**智能中心线与画布边缘金色虚线吸附**（按住 Alt 临时关闭），并为 `vector_text` / `svg_overlay` 绘制精致矢量框线；
  - `roi`：InvokeAI 风格暗角遮罩 + 金色虚线框 + L 型角标 + 8 手柄拖拽缩放，顶部实时 HUD 严格按 §2.3 物理比例公式展示像素尺寸、换算毫米尺寸与预期珠宝像素宽度；
  - `mask_brush`：离屏 `doc.width × doc.height` 蒙版缓冲（白底黑字 Zone A）+ Leafer `Canvas` 半透明金色涂抹预览 + 随缩放联动的实时画笔圆环光标（Alt 切换橡皮擦），支持 `setBrushOptions` / `clearMask` / `getMaskDataUrl` 及 `onMaskChange` 回调；
  - `caliper`：两点激光物理卡尺（Shift 水平/垂直锁定，端点可二次微调），自动回写 `bodyRefPx` 与 `bodyRefMm` 至现有 ROI；
  - `relight`：360° 虚拟影棚穹顶刻度环 + 发光主灯光球 + 黑卡/轮廓光方位指示，画布内直接点击/拖拽 60fps 实时驱动 `(lightX, lightY)`；
  - `text`：点击画布触发 `onRequestAddText(docX, docY)`；
  - `hand` / 空格键 / 中键平移 + 以鼠标指针为锚点的滚轮缩放 + 全工具通用的 A/B 卷帘中轴拖拽手柄。

---

## 三、给 Wave 3 集成阶段的对齐说明（重要）

1. **文件路径差异提示**：
   - 本次 Wave 2 调度要求本智能体严格仅操作 `src/engine/gpu/*` 与 `src/engine/overlay/*`，**不得触碰 `src/components/*`**。
   - 经 `npx tsc --noEmit` 实测，Agent 5 生成的 `src/App.tsx`、`src/components/CanvasWorkspace.tsx` 与 `src/components/useStudioOrchestrator.ts` 目前引用了 `./components/canvas/StudioViewport`（契约 `ARCHITECTURE_CONTRACT.md` §3.3 规定的 React 包装组件，尚未创建）。
2. **Wave 3 快速接通方式**：
   - 在 `src/components/canvas/StudioViewport.tsx` 中实例化 `PixiStageEngine`（来自 `../../engine/gpu/PixiStageEngine`）与 `EditorOverlayCanvas`（来自 `../../engine/overlay/EditorOverlayCanvas`），配合 `ResizeObserver`、微距 Loupe HUD（调用 `engine.sampleLoupePatch`）以及 `forwardRef` 暴露 `StudioViewportHandle`（`exportFlattenedPng` 与 `fitToScreen`）；
   - 如需首屏无上传图片时即呈现 2.5D 高奢钻戒演示场景，可在初始化时调用 `createProceduralDemoDocument()`（来自 `../../engine/gpu/proceduralDemo`）灌入 `useStudioStore`。
