---
name: dsh-desk-kit 随手台
description: Cupertino Craft v5.1 (Codex × Apple Fusion) — 悬浮实色画布、两层材质铁律、三层人眼物理动效与单色轻奢秩序
colors:
  bg: "var(--dsw-alias-bg-base, #F5F5F7)"
  canvas: "var(--dsw-alias-bg-layer-1, #FFFFFF)"
  surface: "var(--dsw-alias-bg-layer-1, #FFFFFF)"
  tray: "color-mix(in srgb, var(--dk-ink) 3.8%, var(--dk-canvas))"
  elevated: "color-mix(in srgb, var(--dk-ink) 6.5%, var(--dk-canvas))"
  fg: "var(--dsw-alias-label-primary, #1D1D1F)"
  muted: "color-mix(in srgb, var(--dk-ink) 66%, var(--dk-paper))"
  subtle: "color-mix(in srgb, var(--dk-ink) 54%, var(--dk-paper))"
  border: "color-mix(in srgb, var(--dk-ink) 7.5%, transparent)"
  border-strong: "color-mix(in srgb, var(--dk-ink) 14%, transparent)"
  action-bg: "var(--dk-ink)"
  action-fg: "var(--dk-paper)"
  accent: "var(--dsw-alias-brand-primary, #0066CC)"
  accent-ink: "color-mix(in srgb, var(--dk-accent) 88%, var(--dk-ink))"
  warn: "color-mix(in srgb, #B25000 78%, var(--dk-ink))"
  danger: "color-mix(in srgb, #CF222E 82%, var(--dk-ink))"
  glass-bg: "color-mix(in srgb, var(--dk-paper) 91%, transparent)"
typography:
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, PingFang SC, Hiragino Sans GB, Segoe UI, Microsoft YaHei, sans-serif"
    fontSize: "21px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  section:
    fontFamily: "same as display"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.005em"
  body:
    fontFamily: "same as display"
    fontSize: "15.5px"
    fontWeight: 400
    lineHeight: 1.72
    letterSpacing: "0.004em"
  caption:
    fontFamily: "same as display"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.55
  mono:
    fontFamily: "SF Mono, JetBrains Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "12.5px"
    fontFeature: "tnum"
motion:
  ease-spring: "cubic-bezier(0.22, 1, 0.36, 1)"
  ease-spring-bounce: "cubic-bezier(0.34, 1.28, 0.64, 1)"
  ease-out-expo: "cubic-bezier(0.16, 1, 0.3, 1)"
  ease-exit: "cubic-bezier(0.4, 0, 1, 1)"
  dur-micro: "160ms"
  dur-overlay: "240ms"
  dur-reveal: "380ms"
---

# 界面设计规范 · Cupertino Craft v5.1（Codex × Apple 融合体系）

本规范直接对齐 [Cupertino Craft v5.1](https://github.com/Tera-Dark/cupertino-craft) 的通用 Codex × Apple 融合架构，针对「随手台」这类高频效率工作台落地五项核心设计原则、两层材质铁律、三层人眼物理动效与零阻塞交互底线。

---

## 1. 五大核心设计哲学

1. **纯净内容优先**：提醒、便签、网页、保险库与跑图提示词永远是视觉主角；界面退后一步，90% 空间保持中性灰阶与单色石墨动作。
2. **悬浮实色画布（Inset Floating Canvas）**：宽屏独立工作页（左侧栏「随手台」）以柔灰外框（`#F5F5F7` / `#141416`）衬托 `16px` 圆角实色画布（`#FFFFFF` / `#1B1B1E`），靠 `1px` 发丝边线与空气微阴影自然建立纵深；320–420px 窄栏自动无缝铺满，不浪费 1px 空间。
3. **Apple 两层材质铁律（`CX08 / CX12`）**：
   - **内容层 100% 不透明**：列表项、卡片、表单、搜索结果、保险库字段、提示词预设全部使用纯净实色表面，禁止玻璃套玻璃。
   - **仅功能浮层用轻磨砂玻璃（Chrome Glass）**：吸顶导航 Chrome、桌面悬浮球、桌面面板外壳、右下角汇总提醒卡、顶部 HUD 回执条、`CraftSelect` 下拉菜单与看大图遮罩使用 `91%–94%` 高可读轻磨砂 + `saturate(180%) blur(20px)` + `1px` 顶部内高光，并强制配套 `@media (prefers-reduced-transparency: reduce)` 实色回退。
4. **单色黑曜石主动作 + 语义信号配给**：
   - 主按钮（发送、全部完成、一键复制、新建保存）统一采用单色石墨/黑曜石（`--dk-action-bg` / `--dk-action-fg`，对比度 ≥ 14:1）。
   - 焦点蓝（`#0066CC` / `#409CFF`，对比度 ≥ 4.5:1）仅留给焦点环、复选框与文本链接；暖橙（`#B25000` / `#FF9F43`）用于加密/风险提示；系统红（`#CF222E` / `#FF6B6B`）仅报失败与不可逆确认。
5. **用实算数字守住无障碍与鲁棒性**：全部色对收录于 [tokens.css](./tokens.css)，经 `contrast.mjs` 实算亮/暗/OLED 共 33 组色对 100% 达标（主文 ≥ 7.0:1，次文与信号色 ≥ 4.5:1）。

---

## 2. 标志性交互组件：双层悬浮捕获底座 + 弹性分段指示器

- **双层悬浮捕获底座（Dual-Layer Floating Composer）**：
  - 上层上下文托盘（`--dk-tray`）：输入或拖入附件时轻盈展开，显示实时意图识别（`识别为 · 提醒 / 便签 / 网页 / 保险库`）、AES-256 暖橙加密提示，以及手动模式切换胶囊。
  - 下层悬浮输入卡（`--dk-surface`）：`18px` 柔和圆角 + 空气投影，左下附图、右下单色圆形发送键 `↑`。
- **弹性滑动指示器（Spring Segmented Pill）**：
  - 「日常 / 跑图」模式切换条与顶部 6 栏导航条均使用真实滑动药丸指示器，采用 `240ms cubic-bezier(0.22, 1, 0.36, 1)` 物理阻尼曲线并监听 `ResizeObserver`，侧栏拖拽改宽时指示器实时对齐，只动 GPU 合成层 `transform`。
- **零阻塞交互与原生控件全量定制（`CX07 / CX13`）**：
  - 彻底移除全部原生 `window.confirm` / `window.prompt` / `window.alert`：不可逆删除与备份替换采用原地平滑展开的内联二次确认胶囊（4.5 秒无操作自动收起）；首页提醒绑定网址采用行内展开的网址编辑条；常规删除与一键全部完成即时生效并弹出顶部 HUD 撤销条。
  - 彻底移除裸原生 `<select>`：模型与服务商选择统一采用 `CraftSelect` 轻磨砂玻璃下拉列表（支持键盘 `↑ / ↓ / Enter / Esc`、自动向上翻转防截断、副标题与完整 `combobox / listbox` ARIA）。
  - 全面接管原生浏览器铬件（对齐 `controls.css`）：全局 `7px` 无上下箭头的细药丸滚动条、`color-scheme` 亮暗同步、品牌光标色 `caret-color`、消除 `:-webkit-autofill` 脏底色与数字框/搜索框原生按钮。

---

## 3. 人眼适配 3 层物理动效规范（`CX06 / CX11`）

严禁 `linear` 匀速机械过渡、`transition: all` 及 `>= 600ms` 拖沓动画，所有动画仅驱动 GPU 合成属性（`transform / opacity`）：

| 层级 | 时长与贝塞尔曲线 | 适用场景 |
| :--- | :--- | :--- |
| **微触感（Micro）** | `160ms` · `cubic-bezier(0.22, 1, 0.36, 1)` | 按钮轻按 `scale(0.975)`、复选框弹性勾选、开关拨块、悬停色阶 |
| **浮层涌现（Overlay）** | `240ms` · `cubic-bezier(0.16, 1, 0.3, 1)` | 桌面面板展开、右下角汇总提醒卡、HUD 回执、搜索结果浮层、内联确认条 |
| **阅读揭示（Reveal）** | `280ms–380ms` · `cubic-bezier(0.16, 1, 0.3, 1)` | 标签页切换 `8px` 轻柔上浮淡入、骨架屏淡出、卡片列表渐入 |

开启 `prefers-reduced-motion: reduce` 时全部过渡与关键帧动画立即归零。

---

## 4. 现代中英混排与鲁棒性防线

- **中英混排**：正文 `15.5px / 1.72` 行高 + `text-wrap: pretty`；标题 `text-wrap: balance`；计数/时间/热键全量 `tabular-nums`。
- **输入法与完整状态覆盖**：所有 `Enter` / `Ctrl+Enter` 提交与快搜热键全量守卫中文输入法组词态（`isImeComposing`）；首次加载显示零 CLS 骨架屏占位；空状态给高留白引导 + 单一主操作；错误态写清原因 + 重试按钮；长标题与容器全量 `min-width: 0` + 省略截断，按钮强制 `white-space: nowrap`。
- **热区规范**：桌面端主要按钮 `34px–36px`（紧凑条 `28px–30px`），触屏（`hover: none`）自动放宽至 `44px` 等效热区并常显次级操作。

---

## 5. 确定性交付门禁

每次改完 UI 后必须跑通全部门禁：

```bash
npm run build:check
npm test
npm run test:host
npm run detect
node D:/MyCode/04_核心基建/cupertino-craft/cupertino-craft/scripts/contrast.mjs docs/tokens.css
node D:/MyCode/04_核心基建/cupertino-craft/cupertino-craft/scripts/audit-ui.mjs src --strict
node D:/MyCode/04_核心基建/cupertino-craft/cupertino-craft/scripts/audit-ui.mjs desktop --strict
```
