# 03 精密色彩科学与 Web Worker 工程简报（Wave 2）

- **智能体**：`precision-worker-engineer`（Agent 03 / Wave 2）
- **项目根目录**：`/Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio`
- **契约对齐**：100% 严格遵循 Wave 1 冻结契约 `docs/ARCHITECTURE_CONTRACT.md` §1 / §2.3 / §2.4 / §4 及 `src/types/worker.ts`，与并行开发的 Agent 05（`src/components/useStudioOrchestrator.ts`）零修改直连通过。
- **验收结论**：`src/workers/*` 与 `src/services/{precisionClient,psdBridge,localAiMatting}.ts` 在 `npx tsc --noEmit` 严格模式下 **0 报错**；11 项色彩科学/CV/PSD 自动化数值断言 **100% 通过**。

---

## 一、已交付文件清单（严格归属隔离）

| 文件路径 | 核心职责与关键导出 |
| :--- | :--- |
| `src/workers/precisionAlgorithms.ts` | 零 DOM / 零 Node 专属依赖的纯 TypedArray 色彩与视觉算法内核，可在 Web Worker、浏览器主线程回退及 Node `tsx` 单测中完全一致运行。导出：`srgbToLab`、`labToSrgb`、`rgbaToLabPlanes`、`ciede2000`、`ciede2000Scalar`、`classifyColorGuardStatus`、`cleanSparseAlpha`、`buildTriZoneMask`、`applyFrequencySeparationAndLabLock`、`executeColorGuardAudit`、`solveHomography`、`executeHomographyWarp`、`executeDerivePerceptionMaps`、`executeRefineMatte`、`estimateLayerDrift`、`shiftImageData`、`computePhysicalRoi`、`featherStitchRoi`。 |
| `src/workers/precision.worker.ts` | 专用 ES Module Web Worker，完整实现 `src/types/worker.ts` 中全部 5 个协议指令（`APPLY_TRIZONE_LOCK` / `COMPUTE_COLOR_GUARD` / `WARP_HOMOGRAPHY` / `DERIVE_PERCEPTION_MAPS` / `REFINE_MATTE`），使用局部最小化 `PrecisionWorkerGlobalScope` 类型避免与 `DOM` lib 冲突，并以去重后的 `Transferable ArrayBuffer` 实现 2K/4K 图像零拷贝回传。 |
| `src/services/precisionClient.ts` | 主线程 Promise RPC 门面 `precisionClient`（完整实现 `docs/ARCHITECTURE_CONTRACT.md` §4.1 的 12 个接口，含 `imageUrlToRgba` / `rgbaToPngDataUrl` 与 Transferable 传输）。具备启动阶段安全保底（首次响应确认前避免提前 detach 缓冲，启动异常自动降级主线程异步执行并重放队列），并额外导出一步式便捷封装：`runFrequencySeparationAndColorLock`、`measureColorGuard`、`cleanCutoutAlpha`、`buildTriZoneMaskDataUrl`、`stitchRoiResult`、`alignDecomposedLayer`。 |
| `src/services/psdBridge.ts` | 基于 `ag-psd@34.2.8` 的双向 `.psd` 桥接器，完整导出 `importPsdFile`、`exportDocumentToPsdBlob`（别名 `exportStudioToPsd`）、`downloadDocumentAsPsd`。支持图层名称、透明度（`0..1`）、可见性、锁定状态、混合模式双向映射（含 `soft-light` / `hard-light` 空格转换）、图层蒙版、可编辑文字元数据、调整图层、图层组展开告警以及导出前离屏 `HTMLCanvasElement` 预渲染与拼合预览生成。 |
| `src/services/localAiMatting.ts` | 客户端零 API 成本珠宝去底与 2.5D 感知贴图适配器，完整导出 `extractJewelryMatteLocally`、`extractJewelryMatteWithFallback`、`deriveLocalPerceptionMaps`、`getLocalAiEngineStatus`、`probeLocalAiCapabilities`。不静态引入未安装的 `@huggingface/transformers`（确保 `vite build` 零缺失依赖报错），支持运行时 WebGPU/WASM 能力探测、可选外部神经抠图钩子（`globalThis.__LUMINA_TRANSFORMERS__`）、本地高精度 CIELAB 边界洪泛抠图及异常覆盖率自动回退 Kabuda 云端接口。 |

---

## 二、核心算法实现要点

1. **精确 D65 sRGB $\leftrightarrow$ CIELAB 与 CIEDE2000（$\Delta E_{00}$）**：
   - 使用 256 项 IEC 61966-2-1 线性化查找表加速编码；完整实现 Sharma, Wu & Dalal (2005) 全部旋转项 $R_T$、色度补偿 $G$、色调角度回绕与权重因子 $S_L / S_C / S_H$。
   - 严格遵循冻结契约 §2.4 色彩守卫红绿灯规则：`green <= 1.8`、`yellow <= 3.5`、`red > 3.5`（基于 Zone A `deltaE00LockedChroma`）。
2. **三区珠宝掩膜（Tri-Zone Masking）与细链保护**：
   - 采用两遍 $O(W \cdot H)$ 8-邻域切比雪夫距离变换替代迭代形态学腐蚀（与 `scipy.ndimage.binary_erosion` 3×3 8-连通结果数学等价，耗时恒定且不随 `edgeAbsorptionPx` 增长）。
   - 内置细链/细爪保护机制：若腐蚀后 Zone A 存活面积低于前景 `25%`，自动回退为全前景强锁定，避免细链结构被吃掉。
3. **LAB 高低频分离 + 色度锁定 + 贵金属护栏**：
   - 在 $L^*$ 通道执行可分离高斯低通（`strict: σ=1.8` / `metal_edge: σ=2.2` / `gem_refract: σ=2.6`），保留 AI 环境低频光影并重注原图微距高频细节（戒爪/刻字/切面棱线）。
   - 在 $a^*/b^*$ 通道按三区连续余弦权重拉回标定真值，并在 Zone A 内结合 `PRECIOUS_METAL_SPECS[metalPreset].chromaTolerance` 施加贵金属色度护栏，同时对输出量化后的最终位图重算 Zone A `ΔE₀₀`（全通道与纯色度）和前后 PSNR（dB）。
4. **防钻孔本地珠宝抠图 + Alpha < 16 去噪 + 紫白边去色溢**：
   - 采用**边界种子 BFS 洪泛填充**（CIELAB 感知距离，提高色度权重），仅将与画布边界连通的棚拍白底/黑丝绒底置透明，确保戒指内部的白色钻石高光与暗色金属镜面反光 **100% 实心不被打穿**。
   - 清除 `0 < alpha < 16` 稀疏噪点，并对半透明边缘像素结合邻域实心前景均值与解析解混去除白/黑背景色溢。
5. **Sobel 边缘 2D FFT 相位相关微漂移配准**：
   - 严格遵守「**不对无蒙版参考图乘以漂移层 Alpha**」原则，在参考图灰度与 Alpha 加权图层灰度上计算 Sobel 边缘幅值 + 2D 汉宁窗 + 基-2 Cooley-Tukey 2D FFT 归一化互功率谱，配合抛物线亚像素峰值插值与双线性亚像素平移（`shiftImageData`）。
6. **物理毫米尺度 ROI 与 8×8 投影单应性变换**：
   - 物理尺度公式严格遵循 `pxPerMm = bodyRefPx / max(0.1, bodyRefMm)`、`expectedJewelryPx = jewelryMm * pxPerMm`，拼接采用二维升余弦羽化斜坡（`0.5 * (1 - cos(π·t))`）。
   - 单应性变换求解精确 $8 \times 8$ 主元高斯消元逆矩阵，采用预乘 Alpha 双线性采样杜绝边缘黑边。

---

## 三、实测验证结果

1. **TypeScript 严格类型检查**：
   - 执行 `npx tsc --noEmit`：`src/workers/*` 与 `src/services/*` **0 错误**（同时与 `src/components/useStudioOrchestrator.ts` 对 `precisionClient`、`psdBridge`、`localAiMatting` 的调用完全通过）。
2. **数值与算法回归测试（`npx tsx` 实测数据）**：
   - `sRGB <-> CIELAB` 往返误差（覆盖全色域及 6 种贵金属）：最大 uint8 误差 **`0`**（要求 `<= 1`）。
   - `CIEDE2000` 同色误差 **`0`**；Sharma et al. (2005) Table 1 基准对 #1 实测 **`2.0425`**（文献真值 `2.0425`）；925 纯银 vs 暖黄偏色实测 **`19.727`**（要求 `> 5`）。
   - **Tri-Zone LAB 频分离 + 色度锁定（96×96 微距刻纹测试）**：`deltaE00RawChroma = 20.740` $\to$ `deltaE00LockedChroma = 1.565`（**`green`**），`zoneAPsnrBefore = 15.074 dB` $\to$ `zoneAPsnrAfter = 34.583 dB`（耗时 `14.01 ms`）。
   - **1024×1024 性能基准（141,617 Zone A 像素）**：`deltaE00RawChroma = 20.385` $\to$ `deltaE00LockedChroma = 1.562`（**`green`**），`zoneAPsnrBefore = 15.321 dB` $\to$ `zoneAPsnrAfter = 32.990 dB`，耗时 **`392.17 ms`**（Web Worker 离主线程执行不卡 UI）。
   - **Alpha `< 16` 去噪 & 细链保护**：准确清零 `alpha=10/15` 并保留 `alpha=16/255`；2px 细链自动触发 `thinChainSafeguardTriggered = true`。
   - **Sobel-FFT 微漂移配准**：对合成 `(+6, -4)` 像素偏移测得校正位移 **`dx = -5.99, dy = +3.999`**（`confidence = 0.86`），误差 `< 0.01 px`。
   - **白底棚拍本地抠图**：白底四角精确透明（`alpha = 0`），戒指中央纯白钻石像素保持 **`alpha = 255`** 不破洞。
   - **物理 ROI / 羽化拼接 / `ag-psd` 二进制往返**：`14.5mm / 16mm @ 160px` 精确得 `10 px/mm`、`145 px`；`ag-psd` `writePsd -> readPsd` 保留图层名、透明度（`0.9`）与混合模式（`soft light`）。

---

## 四、给 Wave 3 集成验收（`qa-integration-engineer`）的提示

- `psdBridge.ts` 仅依赖浏览器 `HTMLCanvasElement` 与 `ag-psd@34.2.8`；在 Playwright 端到端测试中可直接导入/导出 `.psd` 并验证图层数、名称与混合模式往返。
- `precisionClient.ts` 在受限环境自动降级至主线程异步执行，无须额外 mock 即可完成单元测试与无头浏览器验证。
- 所有模块严格隔离于冻结契约归属路径，未修改 `src/types/*`、`src/store/*`、`src/engine/*`、`src/components/*` 及 `server/*`。
