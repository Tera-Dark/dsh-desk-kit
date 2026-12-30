/**
* dsh-desk-kit · 浏览器半侧(0.5)
*
* 手机式操作:底部一排分类栏,中间是圆形首页键;切页左右滑屏动画;
* 全部图标为内联黑白 SVG(不用 emoji)。数据仍走 /desk-kit-api。
*/
window.__ModuleLoader__.load({
 id: 'dsh-desk-kit',
 factory: (require) => {
   const module = { exports: {} }
   const exports = module.exports
   Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

   const React = require('react')
   let ReactDOM = null
   try { ReactDOM = require('react-dom') } catch {}
   const h = React.createElement
   const { useState, useEffect, useCallback, useRef } = React

   const API = '/desk-kit-api'

   /**
    * 面板轮询。页面藏起来(切到别的标签/窗口最小化)时,20 秒拉一次全量快照纯属浪费 ——
    * 300 条便签的快照快 90KB。可见 20 秒,不可见 60 秒,切回来立刻补一次。
    */
   function usePoll(load, activeMs = 20000, idleMs = 60000) {
     useEffect(() => {
       let timer = null
       let stopped = false
       const visible = () => !(typeof document !== 'undefined' && document && document.hidden)
       const schedule = () => {
         if (stopped) return
         if (timer) clearTimeout(timer)
         timer = setTimeout(async () => {
           if (stopped) return
           if (visible()) { try { await load() } catch { /* 由 load 自己记错误 */ } }
           schedule()
         }, visible() ? activeMs : idleMs)
       }
       if (visible()) load()
       schedule()
       const onVis = () => { if (visible()) load(); schedule() }
       try { document.addEventListener('visibilitychange', onVis) } catch { /* SSR */ }
       return () => {
         stopped = true
         if (timer) clearTimeout(timer)
         try { document.removeEventListener('visibilitychange', onVis) } catch { /* SSR */ }
       }
     }, [load, activeMs, idleMs])
   }
   // 浮标:尺寸、贴边间距、位置存档键
   const FAB_SIZE = 46
   const FAB_PAD = 18
   const LS_FAB = 'desk-kit.fab'
   const WEEK = ['日', '一', '二', '三', '四', '五', '六']
   // 构建时由 scripts/build-client.mjs 用 package.json 的版本号替换,不在源码里手写
   const VERSION = '1.38.0'
   // 和底部导航同序:提醒 便签 [首页] 网页 保险库,设置在最右(滑动可到)
   const ORDER = ['reminders', 'notes', 'home', 'links', 'vault', 'settings']
   // 侧栏页面顶部分类条用(和浮标里的底部导航是同一批页面,只是横排)
   const SIDEBAR_ORDER = ['home', 'links', 'reminders', 'notes', 'vault', 'settings']
   const PANEL_LABELS = { home: '首页', links: '网页', reminders: '提醒', notes: '便签', vault: '保险库', settings: '设置' }
   const PANEL_ICONS = { home: 'home', links: 'grid', reminders: 'bell', notes: 'note', vault: 'lock', settings: 'gear' }

   // ---------------------------------------------------------------- 图标(Lucide 风格, stroke)
   const PATHS = {
     bell: ['M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9', 'M13.7 21a2 2 0 0 1-3.4 0'],
     note: ['M6 3h9l4 4v14H6z', 'M15 3v4h4', 'M9 12h7', 'M9 16h5'],
     home: ['M4 11.2 12 4l8 7.2V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z'],
     lock: ['M6 11h12v9H6z', 'M9 11V8a3 3 0 1 1 6 0v3'],
     gear: ['M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7', 'M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'],
     link: ['M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7', 'M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'],
     copy: ['M9 9h10v10H9z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'],
     edit: ['M4 20h4L19 9a2 2 0 0 0-3-3L5 17z'],
     x: ['M6 6l12 12', 'M18 6L6 18'],
     pin: ['M12 17v5', 'M9 3h6l-1 6 3 3v2H7v-2l3-3z'],
     check: ['M4 12l5 5L20 6'],
     clipboard: ['M9 4h6v3H9z', 'M8 5H6v16h12V5h-2'],
     plus: ['M12 5v14', 'M5 12h14'],
     send: ['M12 19V5', 'M5 12l7-7 7 7'],
     chevronLeft: ['M15 5l-7 7 7 7'],
     chevronUp: ['M6 15l6-6 6 6'],
     chevronDown: ['M6 9l6 6 6-6'],
     menu: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
     undo: ['M9 14L4 9l5-5', 'M4 9h9a7 7 0 0 1 0 14H8'],
     trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3'],
     clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18', 'M12 7v5l3.5 2'],
     swap: ['M4 8h13', 'M14 5l3 3-3 3', 'M20 16H7', 'M10 19l-3-3 3-3'],
     pause: ['M9 5v14', 'M15 5v14'],
     play: ['M8 5l11 7-11 7z'],
     download: ['M12 4v11', 'M8 11l4 4 4-4', 'M5 20h14'],
     grid: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
     globe: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18', 'M3.6 9h16.8', 'M3.6 15h16.8', 'M12 3c2.5 2.4 3.8 5.4 3.8 9S14.5 18.6 12 21c-2.5-2.4-3.8-5.4-3.8-9S9.5 5.4 12 3'],
     image: ['M4 5h16v14H4z', 'M4 15l4.5-4.5 4 4 3-3L20 15', 'M8.5 9.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2'],
     search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16', 'M21 21l-4.3-4.3'],
     chevronRight: ['M9 5l7 7-7 7'],
     alertCircle: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18', 'M12 8v5', 'M12 16.2h.01'],
     sparkles: ['M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3z', 'M18.5 3.5v3', 'M17 5h3', 'M5.5 16.5v2.5', 'M4.25 17.75h2.5'],
     eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6'],
     eyeOff: ['M3 3l18 18', 'M10.6 10.6a2 2 0 0 0 2.8 2.8', 'M9.9 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a18.5 18.5 0 0 1-3.1 4.2', 'M6.6 6.6C4 8.5 2 12 2 12s3.5 7 10 7c1.6 0 3.1-.4 4.4-1.1'],
     zap: ['M13 2L4 14h7l-1 8 9-12h-7l1-8z'],
     key: ['M21 2l-2 2', 'M15.5 7.5L19 4l3 3-3.5 3.5', 'M11.4 11.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8z', 'M11.4 11.6L15.5 7.5'],
     maximize: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
     minimize: ['M4 14h6v6', 'M20 10h-6V4', 'M14 10l7-7', 'M3 21l7-7'],
     list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
     star: ['M12 3l2.85 5.78 6.38.93-4.61 4.5 1.09 6.35L12 17.56 6.29 20.56l1.09-6.35-4.61-4.5 6.38-.93L12 3z'],
     externalLink: ['M15 3h6v6', 'M10 14L21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
     terminal: ['M4 17l6-6-6-6', 'M12 19h8'],
     upload: ['M12 15V4', 'M8 8l4-4 4 4', 'M4 20h16'],
   }
   function Ico({ name, size, className }) {
     const paths = PATHS[name] || []
     return h('svg', {
       className, width: size || 20, height: size || 20, viewBox: '0 0 24 24', fill: 'none',
       stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round',
       'aria-hidden': 'true',
     }, paths.map((d, i) => h('path', { key: i, d })))
   }

   /**
    * 到点提示音。
    * 两声上行(A5 → E6)加 6ms 起音、0.55s 指数衰减,低通 6.2kHz 削掉数字味 ——
    * 走路听见会回头,戴耳机不炸耳。用 Web Audio 现场合成,不打包 mp3:
    * 体积为零、没有版权问题、音量随系统走。
    */
   const SOUND = { notes: [880, 1318.51], gap: 0.10, attack: 0.006, decay: 0.55, gain: 0.08, cutoff: 6200 }
   let audioCtx = null

   function playChime() {
     try {
       const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)
       if (!AC) return false
       if (!audioCtx) audioCtx = new AC()
       // 浏览器要一次用户手势才允许出声;点过面板之后就一直可用
       if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') audioCtx.resume()
       const t0 = audioCtx.currentTime + 0.01
       const filter = audioCtx.createBiquadFilter()
       filter.type = 'lowpass'
       filter.frequency.value = SOUND.cutoff
       filter.connect(audioCtx.destination)
       SOUND.notes.forEach((freq, i) => {
         const start = t0 + i * SOUND.gap
         const osc = audioCtx.createOscillator()
         const gain = audioCtx.createGain()
         osc.type = 'triangle'          // 三角波:比正弦有存在感,比锯齿干净
         osc.frequency.value = freq
         gain.gain.setValueAtTime(0.0001, start)
         gain.gain.exponentialRampToValueAtTime(SOUND.gain, start + SOUND.attack)
         gain.gain.exponentialRampToValueAtTime(0.0001, start + SOUND.decay)
         osc.connect(gain)
         gain.connect(filter)
         osc.start(start)
         osc.stop(start + SOUND.decay + 0.02)
       })
       return true
     } catch { return false }
   }

   /**
    * 新告警出现时响一声。
    * 只在「多出来一条」时响:打开面板时已经躺在列表里的旧提醒不吵人;
    * 一次轮询回来三条也只响一下。
    */
   function useAlertSound(settings, alerts) {
     const heard = useRef('')
     useEffect(() => {
       const key = (alerts || []).map((a) => a.id).join(',')
       if (!key) { heard.current = ''; return }
       if (heard.current === key) return
       const first = heard.current === ''
       heard.current = key
       const st0 = settings || {}
       if (first) {
         // 打开面板时旧提醒一般不吵;但「DSH 关着时错过的」要响一声,否则等于没提醒
         if ((alerts || []).some((a) => a.late) && !st0.muted && st0.sound !== false) playChime()
         return
       }
       const st = settings || {}
       if (st.muted || st.sound === false) return
       playChime()
     }, [settings, alerts])
   }

   // ------------------------------------------------ 5.1 Cupertino Craft「Codex × Apple 融合体系」
   // 唯一样式真身:以宿主 --dsw-alias-bg-base / --dsw-alias-bg-layer-1 / --dsw-alias-label-primary 为基底,
   // 对齐 Cupertino Craft v5.1:
   //   · 两层材质铁律:内容层 100% 不透明实色表面(零玻璃叠加);仅 Chrome/浮层/提醒卡/HUD 使用轻磨砂 + 1px 内高光;
   //   · 悬浮实色画布:宽屏独立页柔灰衬底 + 16px 圆角悬浮实色画布;窄栏(320-420px)无缝铺满;
   //   · 单色黑曜石主动作 + 克制语义信号(焦点蓝 / 加密暖橙 / 成功绿 / 失败红);
   //   · 人眼适配 3 层物理动效(160ms 微触感 / 240ms 浮层涌现 / 280-380ms 阅读揭示),仅动 GPU 合成层;
   //   · 现代中英混排(15.5px / 1.72 + text-wrap: pretty/balance + tabular-nums)与完整无障碍降级。
   const CSS = [
     '@keyframes __dkSlideL{from{transform:translate3d(6px,0,0);opacity:.4}to{transform:translate3d(0,0,0);opacity:1}}',
     '@keyframes __dkSlideR{from{transform:translate3d(-6px,0,0);opacity:.4}to{transform:translate3d(0,0,0);opacity:1}}',
     '@keyframes __dkTabIn{from{opacity:.72}to{opacity:1}}',
     '@keyframes __dkRise{from{opacity:0;transform:translate3d(0,8px,0) scale(.975)}to{opacity:1;transform:translate3d(0,0,0) scale(1)}}',
     '@keyframes __dkPopIn{from{opacity:0;transform:translate3d(0,5px,0) scale(.97)}to{opacity:1;transform:translate3d(0,0,0) scale(1)}}',
     '@keyframes __dkCheckPop{0%{transform:scale(.82)}55%{transform:scale(1.12)}100%{transform:scale(1)}}',
     '@keyframes __dkAlertIn{from{opacity:0;transform:translate3d(0,10px,0) scale(.97)}to{opacity:1;transform:translate3d(0,0,0) scale(1)}}',
     '@keyframes __dkAlertOut{from{opacity:1;transform:translate3d(0,0,0) scale(1)}to{opacity:0;transform:translate3d(12px,-4px,0) scale(.96)}}',
     '@keyframes __dkToastIn{from{opacity:0;transform:translate3d(0,-8px,0) scale(.97)}to{opacity:1;transform:translate3d(0,0,0) scale(1)}}',
     '@keyframes __dkToastLife{from{transform:scaleX(1)}to{transform:scaleX(0)}}',
     '@keyframes __dkSkelPulse{0%,100%{opacity:.45}50%{opacity:.85}}',

     // 语义 Token(Cupertino Craft v5.1 × DSH 0.4.0 --dsw-* 自适应令牌)
     '.__dk_sp,.__dk_mainpage,.__dk_panel,.__dk_root,.__dk_dock,.__dk_page,.__dk_card,.__dk_toast,.__dk_alert,.__dk_qf,.__dk_akm_mask{'
       + '--dk-paper:var(--dsw-alias-bg-layer-1,#ffffff);'
       + '--dk-ink:var(--dsw-alias-label-primary,#1d1d1f);'
       + '--dk-ink-2:var(--dsw-alias-label-secondary,color-mix(in srgb,var(--dk-ink) 64%,var(--dk-paper)));'
       + '--dk-ink-3:var(--dsw-alias-label-tertiary,color-mix(in srgb,var(--dk-ink) 46%,var(--dk-paper)));'
       + '--dk-canvas:var(--dsw-alias-bg-base,#f5f5f7);'
       + '--dk-surface:var(--dsw-alias-bg-layer-1,#ffffff);'
       + '--dk-tray:color-mix(in srgb,var(--dk-ink) 3.6%,var(--dk-canvas));'
       + '--dk-grouped:color-mix(in srgb,var(--dk-ink) 4.2%,var(--dk-surface));'
       + '--dk-elevated:color-mix(in srgb,var(--dk-ink) 6.5%,var(--dk-surface));'
       + '--dk-rule:var(--dsw-alias-border-l2,color-mix(in srgb,var(--dk-ink) 7.5%,transparent));'
       + '--dk-rule-2:var(--dsw-alias-border-l3,color-mix(in srgb,var(--dk-ink) 14%,transparent));'
       + '--dk-wash:color-mix(in srgb,var(--dk-ink) 4.2%,transparent);'
       + '--dk-wash-2:var(--dsw-alias-interactive-bg-active,color-mix(in srgb,var(--dk-ink) 8.2%,transparent));'
       + '--dk-fill:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--dk-ink) 5%,transparent));'
       + '--dk-action-bg:var(--dk-ink);'
       + '--dk-action-fg:var(--dk-paper);'
       + '--dk-mat-ultrathin:color-mix(in srgb,var(--dk-paper) 58%,transparent);'
       + '--dk-mat-thin:color-mix(in srgb,var(--dk-paper) 78%,transparent);'
       + '--dk-mat-regular:color-mix(in srgb,var(--dk-paper) 91%,transparent);'
       + '--dk-mat-thick:color-mix(in srgb,var(--dk-paper) 94%,transparent);'
       + '--dk-mat-border:var(--dsw-alias-border-l3,color-mix(in srgb,var(--dk-ink) 10%,transparent));'
       + '--dk-blur-thin:18px;--dk-blur-regular:20px;--dk-blur-thick:24px;'
       + '--dk-sheen:color-mix(in srgb,#fff 68%,transparent);'
       + '--dk-accent:var(--dsw-alias-brand-primary,#0066cc);'
       + '--dk-accent-soft:color-mix(in srgb,var(--dk-accent) 10%,transparent);'
       + '--dk-accent-ink:color-mix(in srgb,var(--dk-accent) 88%,var(--dk-ink));'
       + '--dk-warn:color-mix(in srgb,#b25000 84%,var(--dk-ink));'
       + '--dk-warn-soft:color-mix(in srgb,#b25000 10%,transparent);'
       + '--dk-green:var(--dsw-alias-state-success-primary,#1a7f37);'
       + '--dk-danger:var(--dsw-alias-state-error-primary,#cf222e);'
       + '--dk-font:var(--dsw-font-family-base,var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Hiragino Sans GB","Segoe UI Variable Text","Segoe UI","Microsoft YaHei",ui-sans-serif,system-ui,sans-serif));'
       + '--dk-mono:var(--dsw-font-mono,"SF Mono","JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);'
       + '--dk-r-panel:20px;--dk-r-composer:18px;--dk-r-card:14px;--dk-r-control:10px;--dk-r-segment:8px;--dk-r-micro:6px;--dk-r-pill:999px;'
       + '--dk-shadow-card:0 1px 2px rgba(0,0,0,.032),0 .5px 1px rgba(0,0,0,.02);'
       + '--dk-shadow-canvas:0 1px 2px rgba(0,0,0,.04),0 8px 24px rgba(0,0,0,.048);'
       + '--dk-shadow-composer:0 2px 6px rgba(0,0,0,.038),0 10px 26px rgba(0,0,0,.065);'
       + '--dk-shadow-control:0 1px 2px rgba(0,0,0,.07),0 .5px 1px rgba(0,0,0,.04);'
       + '--dk-shadow-accent:0 1px 3px color-mix(in srgb,var(--dk-ink) 20%,transparent),inset 0 1px 0 rgba(255,255,255,.16);'
       + '--dk-shadow-sheet:var(--dsw-shadow-lv3,0 18px 44px rgba(0,0,0,.13),0 2px 8px rgba(0,0,0,.05));'
       + '--dk-shadow-md:var(--dk-shadow-sheet);--dk-shadow-lg:var(--dk-shadow-sheet);'
       + '--dk-ease-spring:cubic-bezier(.22,1,.36,1);'
       + '--dk-ease-spring-bounce:cubic-bezier(.34,1.28,.64,1);'
       + '--dk-ease-out-expo:cubic-bezier(.16,1,.3,1);'
       + '--dk-ease-exit:cubic-bezier(.4,0,1,1);'
       + '--dk-ease-snappy:var(--dk-ease-spring);--dk-ease-smooth:var(--dk-ease-out-expo);'
       + '--dk-dur-micro:160ms;--dk-dur-overlay:240ms;--dk-dur-reveal:380ms;'
       + '--dk-dur-hover:var(--dk-dur-micro);--dk-dur-press:110ms;--dk-dur-panel:var(--dk-dur-overlay);'
       + '--dk-focus-ring:0 0 0 3px color-mix(in srgb,var(--dk-accent) 26%,transparent);'
       + '--dk-1:4px;--dk-2:8px;--dk-3:12px;--dk-4:16px;--dk-5:24px;'
       + '--dk-bg:var(--dk-canvas);--dk-surface-strong:var(--dk-wash-2);'
       + '--dk-line:var(--dk-rule);--dk-line-2:var(--dk-rule-2);'
       + '--dk-text:var(--dk-ink);--dk-muted:var(--dk-ink-2);--dk-faint:var(--dk-ink-2);'
       + '--dk-brand:var(--dk-accent)}',

     '.__dk_sp,.__dk_mainpage,.__dk_panel,.__dk_dock,.__dk_fab,.__dk_toast,.__dk_alert,.__dk_akm_mask{font-family:var(--dk-font);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility;caret-color:var(--dk-accent);-webkit-tap-highlight-color:transparent}',
     '.__dk_spacer{flex:1}',
     '.__dk_area{resize:vertical;font-family:inherit;line-height:1.72}',
     '.__dk_lockrow{display:flex;gap:8px;align-items:center}',
     '.__dk_note,.__dk_hint,.__dk_gtip,.__dk_qhint,.__dk_cardkbd{font-size:13px;color:var(--dk-ink-2);line-height:1.55;word-break:break-word;text-wrap:pretty}',
     '.__dk_qhint{margin:-4px 0 var(--dk-2);padding-left:2px;font-variant-numeric:tabular-nums}',

     // 宽屏悬浮实色画布(Inset Floating Canvas) & 侧栏整页容器
     '.__dk_mainpage{height:100%;width:100%;display:flex;flex-direction:column;min-height:0;overflow:hidden;background:var(--dk-canvas);padding:8px;box-sizing:border-box}',
     '.__dk_mainpage > .__dk_sp{background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:16px;box-shadow:var(--dk-shadow-canvas);overflow:hidden}',
     '@media (max-width:520px){.__dk_mainpage{padding:0}.__dk_mainpage > .__dk_sp{border:none;border-radius:0;box-shadow:none}}',
     '.__dk_srtabtitle{display:inline-flex;align-items:center;gap:6px}',
     '.__dk_sp{display:flex;flex-direction:column;height:100%;min-height:0;font:400 15.5px/1.72 var(--dk-font);color:var(--dk-ink);letter-spacing:.004em;background:var(--dk-canvas)}',
     '.__dk_panel .__dk_sp{background:transparent}',
     '.__dk_spchrome{position:relative;z-index:3;flex:none;background:var(--dk-surface);border-bottom:1px solid var(--dk-rule);padding-bottom:10px}',
     '.__dk_spchrome::after{content:"";position:absolute;left:0;right:0;bottom:-12px;height:12px;pointer-events:none;background:linear-gradient(to bottom,color-mix(in srgb,var(--dk-canvas) 60%,transparent),transparent)}',
     '.__dk_mainpage .__dk_spchrome::after{background:linear-gradient(to bottom,color-mix(in srgb,var(--dk-surface) 70%,transparent),transparent)}',
     '.__dk_sphead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px 4px;flex:none}',
     '.__dk_sphead_l{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}',
     '.__dk_sptitle{font-size:20px;font-weight:600;letter-spacing:-.025em;line-height:1.22;text-wrap:balance;display:flex;align-items:center;gap:8px}',

     // 弹性滑动分段控件:日常/跑图模式 + 6 栏导航
     '.__dk_modebar{position:relative;display:inline-grid;grid-template-columns:1fr 1fr;align-items:center;padding:3px;border-radius:var(--dk-r-pill);background:var(--dk-tray);border:1px solid var(--dk-rule);flex:none}',
     '.__dk_modepill{position:absolute;top:3px;bottom:3px;left:3px;width:calc(50% - 3px);border-radius:var(--dk-r-pill);background:var(--dk-surface);box-shadow:var(--dk-shadow-control);pointer-events:none;transition:transform 180ms var(--dk-ease-spring);will-change:transform}',
     '.__dk_modebar[data-mode="prompts"] .__dk_modepill,.__dk_modebar[data-mode="work"] .__dk_modepill{transform:translate3d(100%,0,0)}',
     '.__dk_modebtn{position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;min-width:52px;height:26px;padding:0 12px;border:none;border-radius:var(--dk-r-pill);background:transparent;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:12.5px;font-weight:500;cursor:pointer;white-space:nowrap;transition:color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_modebtn:hover{color:var(--dk-ink)}',
     '.__dk_modebtn:active{transform:scale(.97)}',
     '.__dk_modebtn.on{color:var(--dk-ink);font-weight:600}',

     '.__dk_spnav{position:relative;display:flex;align-items:center;gap:2px;flex:none;margin:8px 16px 0;padding:3px;border-radius:var(--dk-r-control);background:var(--dk-tray);border:1px solid var(--dk-rule);overflow-x:auto;scrollbar-width:none}',
     '.__dk_spnav::-webkit-scrollbar{display:none}',
     '.__dk_tabpill{position:absolute;top:3px;bottom:3px;left:0;border-radius:var(--dk-r-segment);background:var(--dk-surface);box-shadow:var(--dk-shadow-control);pointer-events:none;opacity:0;transition:transform 180ms var(--dk-ease-spring),width 180ms var(--dk-ease-spring),opacity 120ms var(--dk-ease-spring);will-change:transform,width}',
     '.__dk_tabpill--ready{opacity:1}',
     '.__dk_spnav .__dk_stab svg{display:none}',
     '.__dk_stab{position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 10px;border:none;border-radius:var(--dk-r-segment);background:transparent;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:13px;font-weight:500;line-height:1.4;white-space:nowrap;flex:1 0 auto;cursor:pointer;transition:color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_stab:hover{color:var(--dk-ink)}',
     '.__dk_stab:active{transform:scale(.975)}',
     '.__dk_stab.on{color:var(--dk-ink);font-weight:600}',
     '.__dk_spnav:not([data-pill="1"]) .__dk_stab.on{background:var(--dk-surface);box-shadow:var(--dk-shadow-control)}',

     '.__dk_spbody{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:16px 16px 28px;position:relative;background:var(--dk-canvas)}',
     '.__dk_mainpage .__dk_spbody{background:var(--dk-surface)}',
     '.__dk_spbody .__dk_page{max-width:740px;margin:0 auto}',
     '.__dk_page{background:var(--dk-canvas);color:var(--dk-ink);font-family:var(--dk-font);animation:__dkTabIn 120ms cubic-bezier(.2,0,0,1) both}',
     '.__dk_sp .__dk_page,.__dk_panel .__dk_page{background:transparent}',
     '.__dk_page--left{animation-name:__dkSlideL;animation-duration:150ms;animation-timing-function:var(--dk-ease-out-expo)}',
     '.__dk_page--right{animation-name:__dkSlideR;animation-duration:150ms;animation-timing-function:var(--dk-ease-out-expo)}',
     '.__dk_page .__dk_search,.__dk_page .__dk_sec,.__dk_page .__dk_form,.__dk_page .__dk_reply,.__dk_page .__dk_err,.__dk_page .__dk_toolbar,.__dk_page .__dk_foot,.__dk_page .__dk_inline{max-width:100%}',

     // 零 CLS 骨架屏占位(首次读取)
     '.__dk_skelwrap{display:flex;flex-direction:column;gap:12px;max-width:740px;margin:0 auto;padding:4px 0}',
     '.__dk_skel{border-radius:var(--dk-r-card);background:var(--dk-grouped);animation:__dkSkelPulse 1.4s var(--dk-ease-spring) infinite}',
     '.__dk_skel--bar{height:48px;border-radius:var(--dk-r-composer)}',
     '.__dk_skel--card{height:68px}',
     '.__dk_skel--sm{height:38px;border-radius:var(--dk-r-pill);width:62%}',

     // 浮标与浮层面板(保持 position:fixed 起始以兼容定位契约)
     '.__dk_root{position:fixed;z-index:2147482000;width:46px;height:46px;font:400 13px/1.5 var(--dk-font)}',
     '.__dk_fab{position:relative;width:46px;height:46px;border-radius:50%;background:var(--dk-mat-thin);backdrop-filter:saturate(180%) blur(var(--dk-blur-thin));-webkit-backdrop-filter:saturate(180%) blur(var(--dk-blur-thin));border:1px solid var(--dk-mat-border);color:var(--dk-ink);box-shadow:inset 0 1px 0 var(--dk-sheen),0 0 0 1px var(--dk-rule),var(--dk-shadow-sheet);cursor:grab;display:flex;align-items:center;justify-content:center;transition:transform 220ms var(--dk-ease-spring),opacity var(--dk-dur-micro) var(--dk-ease-spring),border-radius 220ms var(--dk-ease-spring);touch-action:none;user-select:none;-webkit-user-select:none}',
     '.__dk_fab:hover{transform:scale(1.045)}',
     '.__dk_fab:active{transform:scale(.95)}',
     '.__dk_fab.__dk_dragging{cursor:grabbing;transform:scale(.93)}',
     '.__dk_fab--tucked.__dk_fab--right{transform:translateX(26px);opacity:.92;border-radius:var(--dk-r-pill)}',
     '.__dk_fab--tucked.__dk_fab--left{transform:translateX(-26px);opacity:.92;border-radius:var(--dk-r-pill)}',
     '.__dk_fab--tucked:hover,.__dk_fab--tucked:focus-visible{transform:translateX(0);opacity:1;border-radius:50%}',
     '.__dk_fab--tucked.__dk_fab--right .__dk_badge{left:-4px;right:auto}',
     '.__dk_fab--tucked.__dk_fab--left .__dk_badge{right:-4px;left:auto}',
     '.__dk_badge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:var(--dk-r-pill);background:var(--dk-danger);color:#fff;border:2px solid var(--dk-paper);font-family:var(--dk-font);font-size:10.5px;line-height:14px;text-align:center;font-weight:600;font-variant-numeric:tabular-nums}',
     '.__dk_panel{position:fixed;box-sizing:border-box;max-width:calc(100vw - 16px);display:flex;flex-direction:column;background:var(--dk-mat-thick);backdrop-filter:saturate(180%) blur(var(--dk-blur-thick));-webkit-backdrop-filter:saturate(180%) blur(var(--dk-blur-thick));color:var(--dk-ink);border:1px solid var(--dk-mat-border);border-radius:var(--dk-r-panel);box-shadow:var(--dk-shadow-sheet),inset 0 1px 0 var(--dk-sheen);overflow:hidden;animation:__dkRise var(--dk-dur-overlay) var(--dk-ease-out-expo) both}',
     '.__dk_head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:16px 18px 12px;border-bottom:1px solid var(--dk-rule);flex:none}',
     '.__dk_titlewrap{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}',
     '.__dk_title{font-size:17px;font-weight:600;letter-spacing:-.018em;line-height:1.3;text-wrap:balance;display:flex;align-items:baseline;flex-wrap:wrap;gap:6px}',
     '.__dk_subtitle{font-family:var(--dk-font);font-size:13px;letter-spacing:0;color:var(--dk-ink-2);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
     '.__dk_lvl{margin-left:4px;padding:0;border:none;background:none;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:13px;font-weight:400;letter-spacing:.004em}',
     '.__dk_lvl i{display:none}',
     '.__dk_headact{display:flex;align-items:center;gap:4px;flex:none}',
     '.__dk_icobtn{position:relative;border:none;background:transparent;width:32px;height:32px;border-radius:var(--dk-r-pill);color:var(--dk-ink-2);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_icobtn:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_icobtn:active{transform:scale(.94)}',
     '.__dk_icobtn.on{color:var(--dk-ink);background:var(--dk-wash-2)}',
     '.__dk_body{flex:1;overflow-y:auto;overflow-x:hidden;padding:12px 16px 12px;position:relative}',
     '@supports (-moz-appearance:none){.__dk_spbody,.__dk_body,.__dk_alist,.__dk_selmenu{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--dk-ink) 20%,transparent) transparent}}',
     '.__dk_spbody::-webkit-scrollbar,.__dk_body::-webkit-scrollbar,.__dk_alist::-webkit-scrollbar,.__dk_selmenu::-webkit-scrollbar{width:7px;height:7px}',
     '.__dk_spbody::-webkit-scrollbar-track,.__dk_body::-webkit-scrollbar-track,.__dk_alist::-webkit-scrollbar-track,.__dk_selmenu::-webkit-scrollbar-track{background:transparent}',
     '.__dk_spbody::-webkit-scrollbar-thumb,.__dk_body::-webkit-scrollbar-thumb,.__dk_alist::-webkit-scrollbar-thumb,.__dk_selmenu::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--dk-ink) 20%,transparent);border:1.5px solid transparent;border-radius:var(--dk-r-pill);background-clip:content-box}',
     '.__dk_spbody::-webkit-scrollbar-thumb:hover,.__dk_body::-webkit-scrollbar-thumb:hover,.__dk_alist::-webkit-scrollbar-thumb:hover,.__dk_selmenu::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--dk-ink) 38%,transparent);border:1.5px solid transparent;background-clip:content-box}',
     '.__dk_spbody::-webkit-scrollbar-button,.__dk_body::-webkit-scrollbar-button,.__dk_alist::-webkit-scrollbar-button,.__dk_selmenu::-webkit-scrollbar-button{display:none;width:0;height:0}',
     '.__dk_spbody::-webkit-scrollbar-corner,.__dk_body::-webkit-scrollbar-corner,.__dk_alist::-webkit-scrollbar-corner,.__dk_selmenu::-webkit-scrollbar-corner{background:transparent}',

     // 双层悬浮捕获底座(Dual-Layer Floating Composer:上层柔灰上下文托盘 + 下层 18px 实色浮卡 + 单色发送键)
     '.__dk_capwrap{margin:0 0 14px}',
     '.__dk_cap_tray{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 10px -10px;padding:7px 12px 15px;border-radius:14px 14px 0 0;background:var(--dk-tray);border:1px solid var(--dk-rule);border-bottom:none;animation:__dkPopIn 200ms var(--dk-ease-out-expo) both}',
     '.__dk_cap_tray--secret{background:var(--dk-warn-soft);border-color:color-mix(in srgb,var(--dk-warn) 24%,transparent)}',
     '.__dk_cap_tray--secret .__dk_cap_intent{color:var(--dk-warn);font-weight:500}',
     '.__dk_capture{position:relative;z-index:1;display:flex;gap:8px;padding:7px 8px 7px 14px;margin:0;align-items:center;background:var(--dk-surface);border:1px solid var(--dk-rule-2);border-radius:var(--dk-r-composer);box-shadow:var(--dk-shadow-composer);transition:border-color var(--dk-dur-micro) var(--dk-ease-spring),box-shadow var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_capture:focus-within{border-color:color-mix(in srgb,var(--dk-accent) 62%,transparent);box-shadow:var(--dk-focus-ring),var(--dk-shadow-composer)}',
     '.__dk_capture .__dk_input{flex:1;border:none;background:transparent;box-shadow:none;padding:6px 0;font-size:15.5px;line-height:1.55}',
     '.__dk_capture .__dk_input:hover,.__dk_capture .__dk_input:focus{background:transparent;border:none;box-shadow:none}',
     '.__dk_grow{resize:none;overflow-y:hidden;min-height:32px;max-height:168px;line-height:1.55;font-family:inherit}',
     '.__dk_send{flex:none;width:34px;height:34px;border-radius:50%;border:none;background:var(--dk-action-bg);color:var(--dk-action-fg);box-shadow:var(--dk-shadow-accent);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:opacity var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_send:hover:not(:disabled){opacity:.86}',
     '.__dk_send:active:not(:disabled){transform:scale(.94)}',
     '.__dk_send:disabled{opacity:.24;cursor:default}',
     '.__dk_cap_attach{flex:none;width:32px;height:32px;border-radius:50%;border:none;background:transparent;color:var(--dk-ink-2);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_cap_attach:hover:not(:disabled){background:var(--dk-wash-2);color:var(--dk-ink)}',
     '.__dk_cap_attach:active:not(:disabled){transform:scale(.94)}',
     '.__dk_cap_attach:disabled{opacity:.38;cursor:default}',
     '.__dk_cap_files{padding:8px 6px 0}',
     '.__dk_cap_intent{font-size:12px;color:var(--dk-ink-2);line-height:1.4;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-flex;align-items:center;gap:5px}',
     '.__dk_cap_modes{display:flex;align-items:center;gap:3px;flex-wrap:wrap;flex:none}',
     '.__dk_cap_mode{height:22px;padding:0 8px;border:1px solid transparent;border-radius:var(--dk-r-pill);background:transparent;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:11.5px;font-weight:500;cursor:pointer;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_cap_mode:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_cap_mode:active{transform:scale(.96)}',
     '.__dk_cap_mode.on{background:var(--dk-surface);border-color:var(--dk-rule);color:var(--dk-ink);font-weight:600;box-shadow:var(--dk-shadow-control)}',
     '.__dk_drop_on{border-color:color-mix(in srgb,var(--dk-accent) 60%,transparent)!important;box-shadow:0 0 0 3px color-mix(in srgb,var(--dk-accent) 20%,transparent)!important}',
     '.__dk_cap_hint{padding:6px 14px 0;font-size:12px;color:var(--dk-ink-2);line-height:1.45;animation:__dkPopIn 180ms var(--dk-ease-out-expo) both}',

     // 输入控件(实色凹槽 -> 聚焦抬升至纯白实面 + 焦点环)
     '.__dk_input{width:100%;box-sizing:border-box;background:var(--dk-grouped);color:var(--dk-ink);border:1px solid var(--dk-rule);border-radius:var(--dk-r-control);padding:10px 12px;font-family:var(--dk-font);font-size:15px;line-height:1.55;outline:none;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),box-shadow var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_input:hover{border-color:var(--dk-rule-2);background:var(--dk-surface)}',
     '.__dk_input:focus{border-color:color-mix(in srgb,var(--dk-accent) 60%,transparent);background:var(--dk-surface);box-shadow:var(--dk-focus-ring)}',
     '.__dk_input::placeholder{color:var(--dk-ink-2)}',
     '.__dk_sp input:-webkit-autofill,.__dk_sp input:-webkit-autofill:hover,.__dk_sp input:-webkit-autofill:focus,.__dk_sp textarea:-webkit-autofill,.__dk_panel input:-webkit-autofill,.__dk_panel textarea:-webkit-autofill{-webkit-text-fill-color:var(--dk-ink);box-shadow:inset 0 0 0 1000px var(--dk-surface);transition:background-color 9999s ease-in-out 0s}',
     '.__dk_sp input[type="number"]::-webkit-inner-spin-button,.__dk_sp input[type="number"]::-webkit-outer-spin-button,.__dk_sp input[type="search"]::-webkit-search-cancel-button,.__dk_panel input[type="number"]::-webkit-inner-spin-button,.__dk_panel input[type="number"]::-webkit-outer-spin-button,.__dk_panel input[type="search"]::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none;margin:0}',
     '.__dk_sp input[type="number"],.__dk_panel input[type="number"]{-moz-appearance:textfield}',
     '.__dk_sp summary::-webkit-details-marker,.__dk_panel summary::-webkit-details-marker{display:none}',
     '.__dk_textarea{min-height:80px;resize:vertical;line-height:1.72;font-family:inherit;padding:10px 12px}',

     // 轻磨砂玻璃下拉选择器(CraftSelect — 替代裸原生 <select>,CX13) & 行内网址编辑器(替代 window.prompt)
     '.__dk_sel{position:relative;width:100%;margin-top:8px}',
     '.__dk_sel--open{z-index:40}',
     '.__dk_selbtn{width:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:38px;padding:8px 12px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-control);background:var(--dk-grouped);color:var(--dk-ink);font-family:var(--dk-font);font-size:14.5px;line-height:1.4;text-align:left;cursor:pointer;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),box-shadow var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_selbtn:hover{border-color:var(--dk-rule-2);background:var(--dk-surface)}',
     '.__dk_sel--open .__dk_selbtn{border-color:color-mix(in srgb,var(--dk-accent) 60%,transparent);background:var(--dk-surface);box-shadow:var(--dk-focus-ring)}',
     '.__dk_selval{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_selval--empty{color:var(--dk-ink-2)}',
     '.__dk_selchev{flex:none;color:var(--dk-ink-2);transition:transform 200ms var(--dk-ease-spring)}',
     '.__dk_sel--open .__dk_selchev{transform:rotate(180deg);color:var(--dk-ink)}',
     '.__dk_selmenu{position:absolute;top:calc(100% + 6px);left:0;right:0;z-index:45;max-height:240px;overflow-y:auto;padding:5px;border-radius:var(--dk-r-card);border:1px solid var(--dk-mat-border);background:var(--dk-mat-regular);backdrop-filter:saturate(180%) blur(var(--dk-blur-regular));-webkit-backdrop-filter:saturate(180%) blur(var(--dk-blur-regular));box-shadow:var(--dk-shadow-sheet),inset 0 1px 0 var(--dk-sheen);display:none;flex-direction:column;gap:2px}',
     '.__dk_selmenu.on{display:flex;animation:__dkPopIn 180ms var(--dk-ease-out-expo) both}',
     '.__dk_selmenu--up{top:auto;bottom:calc(100% + 6px)}',
     '.__dk_selopt{width:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:none;border-radius:var(--dk-r-segment);background:transparent;color:var(--dk-ink);font-family:var(--dk-font);font-size:13.5px;line-height:1.4;text-align:left;cursor:pointer;transition:background-color 140ms var(--dk-ease-spring),color 140ms var(--dk-ease-spring)}',
     '.__dk_selopt:hover,.__dk_selopt--hi{background:var(--dk-fill)}',
     '.__dk_selopt--on{background:var(--dk-wash-2);font-weight:600}',
     '.__dk_selopt_m{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}',
     '.__dk_selopt_l{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_selsub{font-size:11.5px;font-weight:400;color:var(--dk-ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_selchk{flex:none;color:var(--dk-ink)}',
     '.__dk_urledit{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 12px 10px 44px;animation:__dkPopIn 200ms var(--dk-ease-out-expo) both}',
     '.__dk_urledit .__dk_input{flex:1 1 180px;min-width:140px;height:34px;padding:6px 10px;font-size:13.5px}',

     // 快搜(药丸框 + 240ms 弹簧浮起结果卡)
     '.__dk_qf{margin:0 0 16px}',
     '.__dk_qfbar{display:flex;align-items:center;gap:8px;height:40px;padding:0 8px 0 14px;background:var(--dk-tray);border:1px solid var(--dk-rule);border-radius:var(--dk-r-pill);transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),box-shadow var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_qfbar:hover{border-color:var(--dk-rule-2)}',
     '.__dk_qfbar:focus-within{background:var(--dk-surface);border-color:color-mix(in srgb,var(--dk-accent) 55%,transparent);box-shadow:var(--dk-focus-ring)}',
     '.__dk_qfico{flex:none;color:var(--dk-ink-2)}',
     '.__dk_qfinput{flex:1;min-width:0;border:none;outline:none;background:transparent;color:var(--dk-ink);font-family:var(--dk-font);font-size:15px;line-height:1.4;padding:0}',
     '.__dk_qfinput::placeholder{color:var(--dk-ink-2)}',
     '.__dk_qfinput::-webkit-search-cancel-button{display:none}',
     '.__dk_qfclear{flex:none;width:28px;height:28px;border:none;border-radius:50%;background:transparent;color:var(--dk-ink-2);display:grid;place-items:center;cursor:pointer;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_qfclear:hover{background:var(--dk-wash-2);color:var(--dk-ink)}',
     '.__dk_qfres{margin-top:8px;background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:var(--dk-r-card);box-shadow:var(--dk-shadow-sheet);overflow:hidden;animation:__dkPopIn var(--dk-dur-overlay) var(--dk-ease-out-expo) both}',
     '.__dk_qfrow{display:flex;align-items:center;gap:10px;width:100%;padding:11px 14px;border:none;border-top:1px solid var(--dk-rule);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_qfrow:first-child{border-top:none}',
     '.__dk_qfrow:hover,.__dk_qfrow--act{background:var(--dk-fill)}',
     '.__dk_qfkind{flex:none;min-width:40px;font-family:var(--dk-font);font-size:13px;font-weight:500;color:var(--dk-ink-2)}',
     '.__dk_qfmain{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}',
     '.__dk_qft{font-size:15px;line-height:1.45;color:var(--dk-ink);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}',
     '.__dk_qfm{font-family:var(--dk-font);font-size:13px;color:var(--dk-ink-2);font-variant-numeric:tabular-nums}',
     '.__dk_qfgo{flex:none;font-family:var(--dk-font);font-size:13px;font-weight:600;color:var(--dk-accent-ink);white-space:nowrap}',
     '.__dk_qfempty{padding:12px 14px;font-size:13px;color:var(--dk-ink-2);border-top:1px solid var(--dk-rule)}',
     '.__dk_qfempty:first-child{border-top:none}',
     '.__dk_qfdeep{display:block;width:100%;padding:11px 14px;border:none;border-top:1px solid var(--dk-rule);background:transparent;color:var(--dk-accent-ink);font-family:var(--dk-font);font-size:13px;font-weight:500;text-align:left;cursor:pointer;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_qfdeep:hover:not(:disabled){background:var(--dk-fill)}',
     '.__dk_qfdeep:disabled{color:var(--dk-ink-2);opacity:.6;cursor:default}',
     '.__dk_rowbtn{width:100%;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}',

     // 分区标题(组间 24px / 组内 8px)
     '.__dk_sec{margin:24px auto 8px;display:flex;align-items:center;justify-content:flex-start;gap:8px;max-width:960px;font-family:var(--dk-font);font-size:13px;font-weight:500;letter-spacing:-.004em;color:var(--dk-ink-2)}',
     '.__dk_page > .__dk_sec:first-child,.__dk_sec:first-of-type{margin-top:4px}',
     '.__dk_sec > *:not(:first-child):last-child{margin-left:auto}',
     '.__dk_sec > span:last-child{font-weight:400;font-variant-numeric:tabular-nums;color:var(--dk-ink-2)}',
     '.__dk_sec--act{color:var(--dk-ink);font-weight:600}',
     '.__dk_sec--ref{color:var(--dk-ink-2);font-weight:500}',

     // 列表行(今天提醒 / 最近记的 / 搜索命中)
     '.__dk_row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:var(--dk-r-control);transition:background-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_row:hover{background:var(--dk-fill)}',
     '.__dk_row--act .__dk_rt{font-weight:600}',
     '.__dk_row--act .__dk_check{border-color:var(--dk-accent)}',
     '.__dk_row--act .__dk_dotsep{background:var(--dk-ink)}',
     '.__dk_row--dim .__dk_rt,.__dk_row--dim .__dk_rm{opacity:.55}',
     '.__dk_row--dim .__dk_dotsep{background:var(--dk-rule-2)}',
     '.__dk_rowmain{flex:1;min-width:0}',
     '.__dk_rt{font-size:15px;line-height:1.5;letter-spacing:-.005em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_rm{font-family:var(--dk-font);font-size:13px;color:var(--dk-ink-2);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}',
     '.__dk_done .__dk_rt{text-decoration:line-through;opacity:.5}',
     '.__dk_check{position:relative;flex:none;width:22px;height:22px;border:1.5px solid var(--dk-rule-2);border-radius:50%;background:transparent;color:var(--dk-action-fg);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_check::after{content:"";position:absolute;inset:-7px;border-radius:50%}',
     '.__dk_check:active{transform:scale(.9)}',
     '.__dk_check.on{background:var(--dk-action-bg);border-color:transparent;animation:__dkCheckPop 240ms var(--dk-ease-spring-bounce) both}',
     '.__dk_check:not(.on):hover{border-color:var(--dk-ink)}',
     '.__dk_dotsep{display:inline-block;width:4px;height:4px;margin:0 10px 0 6px;border-radius:50%;background:var(--dk-rule-2);flex:none}',
     '.__dk_go{flex:none;font-family:var(--dk-font);font-size:13px;font-weight:500;color:var(--dk-accent-ink);text-decoration:none;white-space:nowrap}',
     '.__dk_go:hover{text-decoration:underline;text-underline-offset:3px}',
     '.__dk_mini{position:relative;flex:none;border:none;background:transparent;color:var(--dk-ink-2);cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:var(--dk-r-segment);transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_mini::after,.__dk_icobtn::after,.__dk_hbtn::after,.__dk_ax::after{content:"";position:absolute;inset:-3px;border-radius:inherit}',
     '.__dk_mini:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_mini:active{transform:scale(.94)}',
     '.__dk_mini.on{color:var(--dk-accent-ink)}',
     '.__dk_mini--danger:hover{background:color-mix(in srgb,var(--dk-danger) 12%,transparent);color:var(--dk-danger)}',
     '.__dk_confirm{display:inline-flex;align-items:center;gap:4px;animation:__dkPopIn 180ms var(--dk-ease-out-expo) both}',
     '.__dk_confirm_ok{height:26px;padding:0 9px;border:1px solid color-mix(in srgb,var(--dk-danger) 30%,transparent);border-radius:var(--dk-r-pill);background:color-mix(in srgb,var(--dk-danger) 12%,transparent);color:var(--dk-danger);font-family:var(--dk-font);font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_confirm_ok:hover{background:color-mix(in srgb,var(--dk-danger) 20%,transparent)}',
     '.__dk_confirm_ok:active{transform:scale(.96)}',
     '.__dk_confirm_no{height:26px;padding:0 7px;border:none;border-radius:var(--dk-r-pill);background:transparent;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:12px;cursor:pointer;white-space:nowrap;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_confirm_no:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_iact{display:flex;align-items:center;gap:2px;flex:none;max-width:100%;flex-wrap:wrap;opacity:.45;transition:opacity var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_item:hover .__dk_iact,.__dk_item:focus-within .__dk_iact,.__dk_row:hover .__dk_iact,.__dk_row:focus-within .__dk_iact{opacity:1}',
     '.__dk_iact--bar{display:flex;align-items:center;justify-content:flex-end;gap:2px;opacity:.52;margin-top:6px;padding-top:6px;border-top:1px solid var(--dk-rule);transition:opacity var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_item:hover .__dk_iact--bar,.__dk_item:focus-within .__dk_iact--bar{opacity:1}',
     '.__dk_iact--bar .__dk_mini{width:30px;height:28px}',
     '@media (hover:none){.__dk_iact,.__dk_iact--bar,.__dk_tile--card .__dk_appact,.__dk_tile .__dk_appact{opacity:1}.__dk_mini{min-width:36px;min-height:36px}.__dk_btn,.__dk_tbtn{min-height:40px}.__dk_showbtn{min-height:34px}}',

     // 条目卡片(内容层 100% 不透明实色卡片 + 1px 发丝描边 + 极轻空气微影)
     '.__dk_item{background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:var(--dk-r-card);box-shadow:var(--dk-shadow-card);padding:13px 15px;margin:0 0 8px;max-width:100%;min-width:0;box-sizing:border-box;contain:layout style;transition:border-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_item:last-child{margin-bottom:0}',
     '.__dk_item:hover{border-color:var(--dk-rule-2)}',
     '.__dk_item--ref .__dk_itext{opacity:.85}',
     '.__dk_item--dim .__dk_itext,.__dk_item--dim .__dk_imeta{opacity:.55}',
     '.__dk_item--drag{opacity:.45;border-style:dashed}',
     '.__dk_item--over{box-shadow:inset 0 0 0 2px var(--dk-accent)}',
     '.__dk_itop{display:flex;align-items:flex-start;gap:8px}',
     '.__dk_item .__dk_itop .__dk_check{margin-top:3px}',
     '.__dk_itext{flex:1;min-width:0;white-space:pre-wrap;word-break:break-word;font-size:15.5px;line-height:1.72;text-wrap:pretty}',
     '.__dk_itext.__dk_lockrow{display:flex;align-items:flex-start;gap:7px;flex:1 1 0;min-width:0;white-space:normal;word-break:break-word;line-height:1.5}',
     '.__dk_lockrow > svg{flex:none;margin-top:3px;color:var(--dk-ink-2)}',
     '.__dk_ititle{min-width:0;overflow-wrap:anywhere;word-break:break-word}',
     '.__dk_pinico{display:inline-flex;align-items:center;margin-right:4px;color:var(--dk-ink-2);vertical-align:-2px}',
     '.__dk_clamp2{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap}',
     '.__dk_imeta{font-family:var(--dk-font);font-size:13px;color:var(--dk-ink-2);margin-top:5px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-variant-numeric:tabular-nums}',
     '.__dk_tag{font-family:var(--dk-font);font-size:13px;font-weight:400;color:var(--dk-ink-2)}',

     // 保险库字段(Grouped Inset List,零嵌套描边)
     '.__dk_fields{display:flex;flex-direction:column;margin-top:8px;background:var(--dk-grouped);border-radius:var(--dk-r-control);overflow:hidden;animation:__dkPopIn 200ms var(--dk-ease-out-expo) both}',
     '.__dk_field{position:relative;display:flex;align-items:center;gap:8px;justify-content:space-between;padding:8px 10px 8px 12px}',
     '.__dk_field + .__dk_field::before{content:"";position:absolute;top:0;left:12px;right:0;height:1px;background:var(--dk-rule)}',
     '.__dk_field .k{font-family:var(--dk-font);font-size:12px;color:var(--dk-ink-2);flex:none}',
     '.__dk_field .v{font-family:var(--dk-mono);font-size:13px;word-break:break-all;text-align:right;flex:1;min-width:0;font-variant-numeric:tabular-nums}',
     '.__dk_showbtn{flex:none;height:30px;padding:0 12px;border:none;border-radius:var(--dk-r-pill);background:var(--dk-fill);color:var(--dk-ink);font-family:var(--dk-font);font-size:13px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_showbtn:hover{background:var(--dk-wash-2)}',
     '.__dk_showbtn:active{transform:scale(.97)}',
     '.__dk_drag{flex:none;display:grid;place-items:center;width:18px;height:22px;margin-top:1px;border-radius:var(--dk-r-micro);color:var(--dk-ink-2);cursor:grab;touch-action:none}',
     '.__dk_drag:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_drag:active{cursor:grabbing}',
     '.__dk_move{opacity:.75}',
     '.__dk_move:disabled{opacity:.2;cursor:default}',
     '.__dk_vaultsort{max-width:960px;margin:0 auto 8px}',
     '.__dk_vaulthead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;max-width:960px;margin:2px auto 8px}',
     '.__dk_vaultstats{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;font-family:var(--dk-font);font-size:13px;color:var(--dk-ink-2);font-variant-numeric:tabular-nums}',
     '.__dk_vaultstats strong{font-size:15px;font-weight:600;color:var(--dk-ink);font-variant-numeric:tabular-nums}',
     '.__dk_statdot{opacity:.5}',
     '.__dk_vaultlock{font-family:var(--dk-font);font-size:12px;color:var(--dk-warn);display:inline-flex;align-items:center;gap:4px;font-weight:500}',
     '.__dk_vaultacts{display:flex;gap:8px;flex:none}',
     '.__dk_collpick{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
     '.__dk_collpicklabel{flex:none;font-size:13px;color:var(--dk-ink-2)}',
     '.__dk_collbtn{height:28px;max-width:150px;padding:0 10px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-pill);background:transparent;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_collbtn:hover{background:var(--dk-fill);border-color:var(--dk-rule-2);color:var(--dk-ink)}',
     '.__dk_collbtn.on{border-color:transparent;background:var(--dk-action-bg);color:var(--dk-action-fg);font-weight:500}',
     '.__dk_collclear{height:28px;padding:0 6px;border:none;background:transparent;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:12px;cursor:pointer}',
     '.__dk_collclear:hover{color:var(--dk-ink)}',

     // 表单分组
     '.__dk_form{margin:0 auto 16px;display:flex;flex-direction:column;gap:0;max-width:960px;animation:__dkPopIn 220ms var(--dk-ease-out-expo) both}',
     '.__dk_group{background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:var(--dk-r-card);padding:14px 16px;display:flex;flex-direction:column;gap:10px}',
     '.__dk_group + .__dk_group{margin-top:8px}',
     '.__dk_grouph{display:flex;align-items:center;justify-content:space-between;gap:8px;font-family:var(--dk-font);font-size:13px;font-weight:500;color:var(--dk-ink-2)}',
     '.__dk_group .__dk_input{background:var(--dk-fill)}',
     '.__dk_group .__dk_input:focus{background:var(--dk-surface)}',
     '.__dk_frow{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}',
     '.__dk_group > .__dk_frow{margin-top:0}',
     '.__dk_frow .__dk_input{flex:1;min-width:92px;width:auto}',
     '.__dk_num{flex:none;width:68px;font-variant-numeric:tabular-nums}',
     '.__dk_num--wide{width:104px}',
     '.__dk_days{display:flex;gap:4px;flex-wrap:wrap}',
     '.__dk_day{border:1px solid var(--dk-rule);border-radius:var(--dk-r-segment);background:transparent;color:var(--dk-ink-2);width:32px;height:32px;font-family:var(--dk-font);font-size:13px;cursor:pointer;padding:0;white-space:nowrap;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_day:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_day:active{transform:scale(.94)}',
     '.__dk_day.on{background:var(--dk-action-bg);border-color:transparent;color:var(--dk-action-fg);font-weight:600}',
     '.__dk_item .__dk_form{width:100%;max-width:100%;margin:0;box-sizing:border-box}',
     '.__dk_editform{background:transparent;border:none;border-top:1px solid var(--dk-rule);border-radius:0;padding:12px 0 0;gap:10px}',
     '.__dk_editsection{background:transparent;border:none;border-top:1px solid var(--dk-rule);border-radius:0;padding:10px 0 0}',
     '.__dk_editsectionh{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-family:var(--dk-font);font-size:13px;color:var(--dk-ink-2);margin-bottom:4px;font-variant-numeric:tabular-nums}',
     '.__dk_edittools{margin-top:0}',
     '.__dk_edittools .__dk_hint{margin-left:auto}',
     '.__dk_editacts{justify-content:flex-end;margin-top:4px}',
     '.__dk_editacts .__dk_btn{flex:none}',

     // 按钮(Cupertino Craft v5.1 单色黑曜石主动作 + 柔雾次级填充 + 160ms 微触感缩放)
     '.__dk_btn{height:34px;padding:0 14px;border:1px solid transparent;border-radius:var(--dk-r-control);background:var(--dk-fill);color:var(--dk-ink);font-family:var(--dk-font);font-size:13px;font-weight:500;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;max-width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),opacity var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_btn:hover:not(:disabled){background:var(--dk-wash-2)}',
     '.__dk_btn.p{background:var(--dk-action-bg);color:var(--dk-action-fg);font-weight:500;letter-spacing:.015em;box-shadow:var(--dk-shadow-control)}',
     '.__dk_btn.p:hover:not(:disabled){opacity:.88;background:var(--dk-action-bg);color:var(--dk-action-fg)}',
     '.__dk_btn--danger{background:color-mix(in srgb,var(--dk-danger) 10%,transparent);color:var(--dk-danger);border-color:color-mix(in srgb,var(--dk-danger) 24%,transparent)}',
     '.__dk_btn--danger:hover:not(:disabled){background:color-mix(in srgb,var(--dk-danger) 18%,transparent)}',
     '.__dk_btn:disabled{opacity:.38;cursor:default}',
     '.__dk_btn:active:not(:disabled),.__dk_tbtn:active:not(:disabled),.__dk_chip:active:not(:disabled),.__dk_replybtn:active:not(:disabled){transform:scale(.975)}',

     // 筛选胶囊(单色黑曜石选中态,160ms 微触感)
     '.__dk_groupchips{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:2px 0 6px}',
     '.__dk_movechips{align-items:center;padding:6px 0 2px}',
     '.__dk_chips{display:flex;gap:6px;flex-wrap:wrap}',
     '.__dk_chip{height:28px;padding:0 12px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-pill);background:transparent;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:13px;font-weight:500;line-height:1;cursor:pointer;white-space:nowrap;max-width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis;display:inline-flex;align-items:center;gap:4px;font-variant-numeric:tabular-nums;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_chip:hover{border-color:var(--dk-rule-2);background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_chip.on{background:var(--dk-action-bg);border-color:transparent;color:var(--dk-action-fg);font-weight:500}',
     '.__dk_chipmore{border-style:dashed;color:var(--dk-ink-2)}',

     // 工具条 / 页脚 / 空态 / 分页 / 搜索包装
     '.__dk_toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 auto 10px;max-width:960px}',
     '.__dk_foot{display:flex;align-items:center;gap:8px;margin:16px auto 0;padding-top:12px;max-width:960px;border-top:1px solid var(--dk-rule)}',
     '.__dk_foot .__dk_sp{display:none}',
     '.__dk_search{max-width:960px;margin:0 auto 10px;position:relative}',
     '.__dk_qwrap{position:relative;display:flex;align-items:center}',
     '.__dk_qwrap .__dk_input{padding-right:36px;border-radius:var(--dk-r-pill)}',
     '.__dk_qclear{position:absolute;right:5px;width:28px;height:28px;border:none;border-radius:50%;background:transparent;color:var(--dk-ink-2);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_qclear:hover{background:var(--dk-wash-2);color:var(--dk-ink)}',
     '.__dk_empty{background:var(--dk-tray);border:1px dashed var(--dk-rule-2);border-radius:var(--dk-r-card);padding:28px 18px;text-align:center;color:var(--dk-ink-2);font-size:13px;line-height:1.65;margin:10px 0}',
     '.__dk_emptytitle{color:var(--dk-ink);font-size:15px;font-weight:600;margin-bottom:6px;text-wrap:balance}',
     '.__dk_emptyact{margin-top:12px;display:flex;justify-content:center;gap:8px}',
     '.__dk_more{display:flex;justify-content:center;padding:8px 0 4px}',
     '.__dk_morebtn{background:var(--dk-fill);border:1px solid transparent;border-radius:var(--dk-r-pill);color:var(--dk-ink-2);font-family:var(--dk-font);font-size:13px;font-weight:500;padding:8px 16px;cursor:pointer;white-space:nowrap;font-variant-numeric:tabular-nums;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_morebtn:hover{background:var(--dk-wash-2);color:var(--dk-ink)}',
     '.__dk_morebtn:active{transform:scale(.975)}',
     '.__dk_linkbtn{border:none;background:transparent;color:var(--dk-accent-ink);font-family:var(--dk-font);font-size:13px;font-weight:500;cursor:pointer;padding:0;white-space:nowrap}',
     '.__dk_linkbtn:hover{text-decoration:underline;text-underline-offset:3px}',

     // 网页格子(首页紧凑方块 + 网页页大卡片)
     '.__dk_grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:16px 8px;padding:6px 2px 14px}',
     '.__dk_grid--home{grid-template-columns:repeat(auto-fill,minmax(68px,1fr));gap:12px 4px;padding:2px 0 10px}',
     '.__dk_tile{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px}',
     '.__dk_appbtn{position:relative;display:inline-flex}',
     '.__dk_app{position:relative;width:56px;height:56px;background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:var(--dk-r-card);box-shadow:var(--dk-shadow-card);color:var(--dk-ink);display:grid;place-items:center;cursor:pointer;overflow:hidden;transition:border-color var(--dk-dur-micro) var(--dk-ease-spring),background-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_grid--home .__dk_app{width:52px;height:52px;border-radius:var(--dk-r-control)}',
     '.__dk_app:hover{border-color:var(--dk-rule-2)}',
     '.__dk_app:active{transform:scale(.96)}',
     '.__dk_appchar{font-size:20px;font-weight:600;letter-spacing:-.01em}',
     '.__dk_appimg{width:28px;height:28px;border-radius:var(--dk-r-micro);object-fit:contain;background:transparent}',
     '.__dk_apppin{position:absolute;top:4px;right:4px;color:var(--dk-ink-2);display:inline-flex;align-items:center}',
     '.__dk_appname{max-width:78px;font-size:13px;font-weight:500;line-height:1.35;text-align:center;color:var(--dk-ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-all}',
     '.__dk_grid--home .__dk_appname{max-width:68px;font-size:13px}',
     '.__dk_appnote{max-width:78px;font-size:12px;line-height:1.35;color:var(--dk-ink-2);text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
     '.__dk_appact{position:absolute;top:-6px;right:-4px;display:flex;gap:2px;opacity:0;transition:opacity var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_tile:hover .__dk_appact,.__dk_tile:focus-within .__dk_appact{opacity:1}',
     '.__dk_appact .__dk_mini{width:22px;height:22px;border-radius:var(--dk-r-micro);background:var(--dk-surface);border:1px solid var(--dk-rule);box-shadow:var(--dk-shadow-control)}',
     '.__dk_grid--links{grid-template-columns:repeat(auto-fill,minmax(212px,1fr));gap:12px;padding:8px 0 20px;align-items:stretch}',
     '.__dk_tile--card{position:relative;display:flex;flex-direction:column;align-items:stretch;gap:10px;padding:14px 16px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-card);background:var(--dk-surface);box-shadow:var(--dk-shadow-card);transition:border-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_tile--card:hover{border-color:var(--dk-rule-2)}',
     '.__dk_cardtop{display:flex;align-items:center;gap:12px;min-width:0}',
     '.__dk_tile--card .__dk_app{flex:none;width:48px;height:48px;border-radius:var(--dk-r-control)}',
     '.__dk_cardtext{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}',
     '.__dk_tile--card .__dk_appname{display:block;max-width:none;text-align:left;font-size:15px;font-weight:600;line-height:1.35;color:var(--dk-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;word-break:normal;cursor:pointer}',
     '.__dk_tile--card .__dk_appname:hover{color:var(--dk-accent-ink)}',
     '.__dk_cardhost{font-size:12px;line-height:1.4;color:var(--dk-ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
     '.__dk_tile--card .__dk_appnote{max-width:none;text-align:left;font-size:13px;line-height:1.6;white-space:normal;overflow:hidden;word-break:break-word;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;min-height:calc(1.6em * 3);margin:0}',
     '.__dk_appnote--empty{opacity:.55}',
     '.__dk_tile--card .__dk_appact{position:static;display:flex;justify-content:flex-end;gap:4px;opacity:.48;margin-top:-2px;padding-top:6px;border-top:1px solid var(--dk-rule);transition:opacity var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_tile--card:hover .__dk_appact,.__dk_tile--card:focus-within .__dk_appact{opacity:1}',
     '.__dk_tile--card .__dk_appact .__dk_mini{width:28px;height:28px;border:none;box-shadow:none;background:transparent;border-radius:var(--dk-r-segment)}',
     '.__dk_tile--card .__dk_appact .__dk_mini:hover{background:var(--dk-fill)}',

     // 跑图提示词工作台(工作模式)
     '.__dk_ptoolbar{gap:6px}',
     '.__dk_pill{height:32px;padding:0 12px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-pill);background:var(--dk-surface);color:var(--dk-ink-2);font-family:var(--dk-font);font-size:12.5px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;box-shadow:var(--dk-shadow-card);transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_pill:hover{border-color:var(--dk-rule-2);color:var(--dk-ink)}',
     '.__dk_pill:active{transform:scale(.975)}',
     '.__dk_pill.on{color:var(--dk-ink)}',
     '.__dk_pill_dot{width:7px;height:7px;border-radius:50%;background:var(--dk-ink-3);flex:none;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_pill.on .__dk_pill_dot{background:var(--dk-green)}',
     '.__dk_plist{display:flex;flex-direction:column;gap:10px;padding:4px 0 8px}',
     '.__dk_pcard{background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:var(--dk-r-card);box-shadow:var(--dk-shadow-card);padding:14px 15px;display:flex;flex-direction:column;gap:8px;contain:layout style;transition:border-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_pcard:hover{border-color:var(--dk-rule-2)}',
     '.__dk_pcard--act{border-color:color-mix(in srgb,var(--dk-accent) 48%,transparent);box-shadow:0 0 0 2px color-mix(in srgb,var(--dk-accent) 12%,transparent)}',
     '.__dk_phead{display:flex;align-items:flex-start;gap:10px;min-width:0}',
     '.__dk_pcover{flex:none;width:54px;height:54px;padding:0;border:1px solid var(--dk-rule);border-radius:var(--dk-r-control);overflow:hidden;background:var(--dk-fill);cursor:pointer}',
     '.__dk_pcover img{width:100%;height:100%;object-fit:cover;display:block}',
     '.__dk_pmain{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}',
     '.__dk_ptitlerow{display:flex;align-items:center;gap:4px;min-width:0}',
     '.__dk_ptitle{font-size:15px;font-weight:600;line-height:1.35;color:var(--dk-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_psummary{font-size:13px;line-height:1.5;color:var(--dk-ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}',
     '.__dk_psummary--empty{opacity:.55}',
     '.__dk_pmeta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--dk-ink-2);font-variant-numeric:tabular-nums}',
     '.__dk_pcat,.__dk_pmodel{padding:2px 8px;border-radius:var(--dk-r-pill);background:var(--dk-fill);color:var(--dk-ink-2);font-weight:500}',
     '.__dk_pcopy{flex:none;height:32px;padding:0 13px;border:none;border-radius:var(--dk-r-control);background:var(--dk-action-bg);color:var(--dk-action-fg);box-shadow:var(--dk-shadow-control);font-family:var(--dk-font);font-size:12.5px;font-weight:500;letter-spacing:.015em;cursor:pointer;display:inline-flex;align-items:center;gap:4px;white-space:nowrap;transition:opacity var(--dk-dur-micro) var(--dk-ease-spring),background-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_pcopy:hover{opacity:.88}',
     '.__dk_pcopy:active{transform:scale(.96)}',
     '.__dk_pcopy.on{background:var(--dk-green);color:#fff}',
     '.__dk_pvars{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:6px;padding:8px 10px;background:var(--dk-grouped);border-radius:var(--dk-r-control)}',
     '.__dk_pvar{display:flex;flex-direction:column;gap:3px;min-width:0}',
     '.__dk_pvarl{font-size:11.5px;font-weight:500;color:var(--dk-ink-2)}',
     '.__dk_pvari{width:100%;box-sizing:border-box;height:30px;padding:0 8px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-segment);background:var(--dk-surface);color:var(--dk-ink);font-family:var(--dk-font);font-size:12.5px;outline:none}',
     '.__dk_pvari:focus{border-color:color-mix(in srgb,var(--dk-accent) 60%,transparent);box-shadow:var(--dk-focus-ring)}',
     '.__dk_ppreview{padding:9px 11px;border-radius:var(--dk-r-control);background:var(--dk-grouped);color:var(--dk-ink);font-family:var(--dk-font);font-size:13px;line-height:1.6;cursor:pointer;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_ppreview:hover{background:var(--dk-wash-2)}',
     '.__dk_ppreview_t{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}',
     '.__dk_ppreview--open .__dk_ppreview_t{display:block;-webkit-line-clamp:unset;white-space:pre-wrap}',
     '.__dk_pblock{display:flex;gap:8px;align-items:baseline;font-size:12.5px;line-height:1.5;padding:2px 4px;color:var(--dk-ink-2)}',
     '.__dk_pblockl{flex:none;font-weight:600;color:var(--dk-ink)}',
     '.__dk_pblockt{flex:1;min-width:0;word-break:break-word;font-family:var(--dk-mono)}',
     '.__dk_pact{display:flex;align-items:center;gap:4px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--dk-rule)}',
     '.__dk_pmini{height:26px;padding:0 10px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-pill);background:transparent;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_pmini:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_pmini.on{background:var(--dk-action-bg);border-color:transparent;color:var(--dk-action-fg);font-weight:500}',

     // 工作模式:API 密钥多平台管理(实色卡片 + 分组内嵌列表 + 小眼睛 + 测活信号)
     '.__dk_workbar{display:flex;gap:4px;padding:6px 14px 8px;border-bottom:1px solid var(--dk-rule);background:var(--dk-tray);flex:none}',
     '.__dk_workbar .__dk_chip{height:28px;flex:1;justify-content:center}',
     '.__dk_aklist{display:flex;flex-direction:column;gap:10px;padding:4px 0 8px}',
     '.__dk_akcard{background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:var(--dk-r-card);box-shadow:var(--dk-shadow-card);padding:14px 15px;display:flex;flex-direction:column;gap:10px;contain:layout style;transition:border-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_akcard:hover{border-color:var(--dk-rule-2)}',
     '.__dk_akcard--focus{border-color:color-mix(in srgb,var(--dk-accent) 55%,transparent);box-shadow:var(--dk-focus-ring),var(--dk-shadow-card)}',
     '.__dk_akhead{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;min-width:0}',
     '.__dk_akhead_l{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}',
     '.__dk_akname{font-size:15.5px;font-weight:600;line-height:1.35;color:var(--dk-ink);display:flex;align-items:center;gap:5px;min-width:0}',
     '.__dk_akname_t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_aknote{font-size:12.5px;color:var(--dk-ink-2);line-height:1.45;word-break:break-word}',
     '.__dk_akhead_r{display:flex;align-items:center;gap:2px;flex:none}',
     '.__dk_aksec{display:flex;flex-direction:column;gap:5px}',
     '.__dk_aksech{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:500;color:var(--dk-ink-2);padding:0 2px;font-variant-numeric:tabular-nums}',
     '.__dk_akinset{display:flex;flex-direction:column;background:var(--dk-grouped);border-radius:var(--dk-r-control);overflow:hidden}',
     '.__dk_akep{position:relative;display:flex;align-items:center;gap:8px;padding:7px 8px 7px 10px;min-width:0}',
     '.__dk_akep + .__dk_akep::before,.__dk_akkey + .__dk_akkey::before{content:"";position:absolute;top:0;left:10px;right:0;height:1px;background:var(--dk-rule)}',
     '.__dk_akproto{flex:none;height:21px;padding:0 7px;border-radius:var(--dk-r-micro);background:var(--dk-surface);border:1px solid var(--dk-rule);color:var(--dk-ink-2);font-size:11.5px;font-weight:500;display:inline-flex;align-items:center;white-space:nowrap}',
     '.__dk_akurl{flex:1;min-width:0;font-family:var(--dk-mono);font-size:12.5px;color:var(--dk-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_akkey{position:relative;display:flex;flex-direction:column;gap:5px;padding:9px 10px}',
     '.__dk_akkey_top{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;min-width:0}',
     '.__dk_akkey_meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;flex:1}',
     '.__dk_akkey_name{font-size:13.5px;font-weight:600;color:var(--dk-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}',
     '.__dk_akcat{height:20px;padding:0 7px;border-radius:var(--dk-r-pill);background:var(--dk-surface);border:1px solid var(--dk-rule);color:var(--dk-ink);font-size:11.5px;font-weight:500;display:inline-flex;align-items:center;white-space:nowrap}',
     '.__dk_akcat--img{border-color:color-mix(in srgb,var(--dk-accent) 28%,transparent);color:var(--dk-accent-ink);background:var(--dk-accent-soft)}',
     '.__dk_akai{font-size:11.5px;color:var(--dk-ink-2);white-space:nowrap}',
     '.__dk_akai--off{color:var(--dk-warn)}',
     '.__dk_akstat{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--dk-ink-2);white-space:nowrap;font-variant-numeric:tabular-nums}',
     '.__dk_akdot{width:7px;height:7px;border-radius:50%;background:var(--dk-ink-3);flex:none}',
     '.__dk_akstat--ok{color:var(--dk-green)}',
     '.__dk_akstat--ok .__dk_akdot{background:var(--dk-green)}',
     '.__dk_akstat--limited{color:var(--dk-warn)}',
     '.__dk_akstat--limited .__dk_akdot{background:var(--dk-warn)}',
     '.__dk_akstat--fail{color:var(--dk-danger)}',
     '.__dk_akstat--fail .__dk_akdot{background:var(--dk-danger)}',
     '.__dk_akkey_bot{display:flex;align-items:center;gap:6px;min-width:0}',
     '.__dk_akval{flex:1;min-width:0;font-family:var(--dk-mono);font-size:12.5px;line-height:1.45;color:var(--dk-ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}',
     '.__dk_akval--open{color:var(--dk-ink);white-space:normal;word-break:break-all;user-select:all;-webkit-user-select:all;background:var(--dk-surface);padding:4px 8px;border-radius:var(--dk-r-micro);border:1px solid var(--dk-rule)}',
     '.__dk_akacts{display:flex;align-items:center;gap:2px;flex:none}',
     '.__dk_akrowbox{display:flex;flex-direction:column;gap:7px;padding:10px;border-radius:var(--dk-r-control);background:var(--dk-grouped);border:1px solid var(--dk-rule)}',
     '.__dk_akrowh{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:500;color:var(--dk-ink-2)}',
     '.__dk_akpass{display:flex;align-items:center;gap:6px}',
     '.__dk_akpass .__dk_input{flex:1;min-width:0;font-family:var(--dk-mono);font-size:13px}',
     '.__dk_akgrid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
     '.__dk_akgrid2 .__dk_sel{margin-top:0}',
     '.__dk_akrowbox .__dk_sel{margin-top:0}',
     '.__dk_akbulk{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:var(--dk-r-control);background:var(--dk-tray);border:1px dashed var(--dk-rule-2);animation:__dkPopIn 180ms var(--dk-ease-out-expo) both}',
     '.__dk_akmore{border:none;background:transparent;color:var(--dk-accent-ink);font-family:var(--dk-font);font-size:12px;font-weight:500;cursor:pointer;padding:0;white-space:nowrap}',
     '.__dk_akmore:hover{text-decoration:underline;text-underline-offset:3px}',
     '.__dk_akmbtn{height:24px;padding:0 9px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-pill);background:var(--dk-surface);color:var(--dk-ink);font-family:var(--dk-font);font-size:11.5px;font-weight:500;display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap;font-variant-numeric:tabular-nums;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_akmbtn:hover{border-color:var(--dk-rule-2);background:var(--dk-fill)}',
     '.__dk_akmbtn:active{transform:scale(.96)}',
     '.__dk_aksub{font-size:12px;color:var(--dk-ink-2);line-height:1.45;word-break:break-word}',
     '.__dk_akquota{display:inline-flex;align-items:center;height:19px;padding:0 7px;border-radius:var(--dk-r-pill);background:color-mix(in srgb,var(--dk-green) 10%,transparent);color:var(--dk-green);font-size:11.5px;font-weight:500;white-space:nowrap;font-variant-numeric:tabular-nums}',
     '.__dk_akstatwrap{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}',
     '.__dk_akchips{display:flex;align-items:center;gap:5px;flex-wrap:wrap;padding-top:3px}',
     '.__dk_akmchip{height:22px;max-width:100%;padding:0 8px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-pill);background:var(--dk-surface);color:var(--dk-ink);font-family:var(--dk-mono);font-size:11.5px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:border-color var(--dk-dur-micro) var(--dk-ease-spring),background-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_akmchip:hover{border-color:var(--dk-rule-2);background:var(--dk-fill)}',
     '.__dk_akmchip:active{transform:scale(.97)}',
     '.__dk_akmchip--star{border-color:color-mix(in srgb,var(--dk-warn) 34%,transparent);background:var(--dk-warn-soft);color:var(--dk-warn)}',
     '.__dk_akmchip--hit{border-color:color-mix(in srgb,var(--dk-accent) 32%,transparent);background:var(--dk-accent-soft);color:var(--dk-accent-ink)}',
     '.__dk_aksnipbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px;padding:7px 9px;border-radius:var(--dk-r-segment);background:var(--dk-surface);border:1px solid var(--dk-rule);animation:__dkPopIn 180ms var(--dk-ease-out-expo) both}',
     '.__dk_aksnip_l{font-size:12px;color:var(--dk-ink-2);margin-right:2px;white-space:nowrap}',
     '.__dk_aksnip_btn{height:24px;padding:0 9px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-pill);background:var(--dk-grouped);color:var(--dk-ink);font-family:var(--dk-mono);font-size:11.5px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_aksnip_btn:hover{background:var(--dk-action-bg);color:var(--dk-action-fg);border-color:transparent}',
     '.__dk_aksnip_btn:active{transform:scale(.96)}',
     '.__dk_akhdrbadge{font-size:11px;color:var(--dk-ink-2);background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:var(--dk-r-micro);padding:0 5px;height:19px;display:inline-flex;align-items:center;white-space:nowrap;flex:none}',
     '.__dk_akprev{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border-radius:var(--dk-r-segment);background:var(--dk-surface);border:1px solid var(--dk-rule);font-size:12.5px;color:var(--dk-ink-2)}',
     '.__dk_akprev_row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}',
     '.__dk_akprev_n{font-weight:600;color:var(--dk-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_akprev_u{font-family:var(--dk-mono);font-size:11.5px;color:var(--dk-ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',

     // 全屏宽版双态自适应(桌面面板放大 / 左侧全屏工作页 >= 720px)
     '.__dk_sp--wide .__dk_sphead{padding:14px 28px 6px}',
     '.__dk_sp--wide .__dk_spnav{margin:8px 28px 0;max-width:480px}',
     '.__dk_sp--wide .__dk_spbody{padding:20px 28px 36px}',
     '.__dk_sp--wide .__dk_spbody .__dk_page{max-width:1240px}',
     '.__dk_sp--wide .__dk_page .__dk_search,.__dk_sp--wide .__dk_page .__dk_toolbar,.__dk_sp--wide .__dk_page .__dk_form,.__dk_sp--wide .__dk_page .__dk_sec{max-width:1240px}',
     '.__dk_sp--wide .__dk_aklist{display:grid;grid-template-columns:repeat(auto-fill,minmax(460px,1fr));gap:14px;align-items:start}',
     '.__dk_sp--wide .__dk_plist{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:12px;align-items:start}',
     '.__dk_sp--wide .__dk_grid--links{grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}',
     '.__dk_sp--wide .__dk_akurl{white-space:normal;word-break:break-all}',

     // 全屏专属「查看可选模型」轻磨砂浮层面板(Portal 到 body,脱离滚动容器裁剪)
     '.__dk_akm_mask{position:fixed;inset:0;z-index:2147483500;box-sizing:border-box;-webkit-app-region:no-drag;background:color-mix(in srgb,var(--dk-ink) 42%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:24px;animation:__dkPopIn 180ms var(--dk-ease-out-expo) both}',
     '.__dk_akm_sheet{width:min(980px,100%);max-height:min(84vh,760px);box-sizing:border-box;display:flex;flex-direction:column;background:var(--dk-surface);color:var(--dk-ink);border:1px solid var(--dk-rule-2);border-radius:var(--dk-r-panel);box-shadow:var(--dk-shadow-sheet);overflow:hidden}',
     '.__dk_akm_head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 20px 13px;border-bottom:1px solid var(--dk-rule);flex:none}',
     '.__dk_akm_head_l{flex:1;min-width:0}',
     '.__dk_akm_head_r{display:flex;align-items:center;gap:6px;flex:none}',
     '.__dk_akm_title{font-size:17px;font-weight:600;color:var(--dk-ink);line-height:1.3;text-wrap:balance}',
     '.__dk_akm_sub{font-size:12.5px;color:var(--dk-ink-2);margin-top:3px;font-variant-numeric:tabular-nums}',
     '.__dk_akm_tools{display:flex;flex-direction:column;gap:10px;padding:12px 20px;border-bottom:1px solid var(--dk-rule);background:var(--dk-tray);flex:none}',
     '.__dk_akm_tools .__dk_input{background:var(--dk-surface)}',
     '.__dk_akm_bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}',
     '.__dk_akm_bar .__dk_groupchips{padding:0;margin:0}',
     '.__dk_akm_stat{font-size:12px;color:var(--dk-ink-2);white-space:nowrap;font-variant-numeric:tabular-nums}',
     '.__dk_akm_body{flex:1;min-height:0;overflow-y:auto;padding:16px 20px 22px;background:var(--dk-surface)}',
     '@supports (-moz-appearance:none){.__dk_akm_body{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--dk-ink) 20%,transparent) transparent}}',
     '.__dk_akm_body::-webkit-scrollbar{width:7px;height:7px}',
     '.__dk_akm_body::-webkit-scrollbar-track{background:transparent}',
     '.__dk_akm_body::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--dk-ink) 20%,transparent);border:1.5px solid transparent;border-radius:var(--dk-r-pill);background-clip:content-box}',
     '.__dk_akm_body::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--dk-ink) 38%,transparent);border:1.5px solid transparent;background-clip:content-box}',
     '.__dk_akm_body::-webkit-scrollbar-button{display:none;width:0;height:0}',
     '.__dk_akm_grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(400px,1fr));gap:10px;align-items:start}',
     '.__dk_akm_row{width:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:9px 10px 9px 12px;border-radius:var(--dk-r-control);border:1px solid var(--dk-rule);background:var(--dk-grouped);color:var(--dk-ink);min-width:0;transition:border-color var(--dk-dur-micro) var(--dk-ease-spring),background-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_akm_row:hover{border-color:var(--dk-rule-2);background:var(--dk-surface)}',
     '.__dk_akm_row--star{border-color:color-mix(in srgb,var(--dk-warn) 32%,transparent);background:color-mix(in srgb,var(--dk-warn) 4%,var(--dk-surface))}',
     '.__dk_akm_row--copied{border-color:color-mix(in srgb,var(--dk-green) 42%,transparent);background:color-mix(in srgb,var(--dk-green) 7%,var(--dk-surface))}',
     '.__dk_akm_top{display:flex;align-items:center;gap:8px;min-width:0}',
     '.__dk_akm_main{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:2px 0;border:none;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}',
     '.__dk_akm_id{flex:1;min-width:0;font-family:var(--dk-mono);font-size:13px;line-height:1.45;color:var(--dk-ink);white-space:normal;word-break:break-word;overflow-wrap:anywhere}',
     '.__dk_akm_acts{display:flex;align-items:center;gap:2px;flex:none}',
     '.__dk_akm_ico{width:26px;height:26px;border:none;border-radius:var(--dk-r-segment);background:transparent;color:var(--dk-ink-2);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_akm_ico:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_akm_ico:active{transform:scale(.93)}',
     '.__dk_akm_ico--star{color:var(--dk-warn)}',
     '.__dk_akm_ico--star svg{fill:currentColor}',
     '.__dk_akm_ico--ok{color:var(--dk-green)}',
     '.__dk_akm_pingbtn{height:23px;padding:0 7px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-pill);background:var(--dk-surface);color:var(--dk-ink-2);font-family:var(--dk-font);font-size:11px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_akm_pingbtn:hover:not(:disabled){border-color:var(--dk-rule-2);color:var(--dk-ink);background:var(--dk-fill)}',
     '.__dk_akm_pingbtn:disabled{opacity:.5;cursor:default}',
     '.__dk_akm_meta{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--dk-ink-2);font-variant-numeric:tabular-nums}',
     '.__dk_akm_ping--ok{color:var(--dk-green);font-weight:500}',
     '.__dk_akm_ping--fail{color:var(--dk-danger)}',
     '.__dk_akm_addbar{display:flex;align-items:center;gap:8px;animation:__dkPopIn 180ms var(--dk-ease-out-expo) both}',
     '.__dk_akm_addbar .__dk_input{flex:1;min-width:0;height:34px;padding:6px 10px;font-family:var(--dk-mono);font-size:13px}',
     '.__dk_akm_kind{flex:none;height:20px;padding:0 7px;border-radius:var(--dk-r-pill);background:var(--dk-surface);border:1px solid var(--dk-rule);color:var(--dk-ink-2);font-size:11.5px;font-weight:500;display:inline-flex;align-items:center;white-space:nowrap}',
     '.__dk_akm_kind--img{background:var(--dk-accent-soft);border-color:color-mix(in srgb,var(--dk-accent) 26%,transparent);color:var(--dk-accent-ink)}',
     '.__dk_akm_kind--custom{background:var(--dk-warn-soft);border-color:color-mix(in srgb,var(--dk-warn) 26%,transparent);color:var(--dk-warn)}',
     '@media (max-width:640px){.__dk_akm_mask{padding:12px}.__dk_akm_grid{grid-template-columns:1fr}}',
     '@media (max-width:420px){.__dk_akgrid2{grid-template-columns:1fr}}',

     // 附件网格 & 看大图(浮层遮罩轻玻璃)
     '.__dk_fgrid{display:flex;flex-wrap:wrap;gap:8px;padding:6px 0 2px}',
     '.__dk_fchip{position:relative;width:72px;height:72px;border-radius:var(--dk-r-control);overflow:hidden;border:1px solid var(--dk-rule);background:var(--dk-fill);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;flex:none;transition:border-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_item .__dk_fchip{width:82px;height:82px;border-radius:var(--dk-r-control)}',
     '.__dk_fchip:hover{border-color:var(--dk-rule-2)}',
     '.__dk_fchip:active{transform:scale(.97)}',
     '.__dk_fchip img{width:100%;height:100%;object-fit:cover;display:block}',
     '.__dk_fext{font-family:var(--dk-font);font-size:13px;font-weight:600;letter-spacing:.02em;color:var(--dk-ink-2)}',
     '.__dk_fname{font-family:var(--dk-font);font-size:12px;line-height:1.25;padding:0 4px;color:var(--dk-ink-2);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_fchip--busy{opacity:.72;cursor:default}',
     '.__dk_fbusy{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--dk-surface) 82%,transparent);color:var(--dk-ink);font-size:11px;font-weight:600;text-align:center;padding:4px}',
     '.__dk_fdel{position:absolute;top:4px;right:4px;width:20px;height:20px;border-radius:50%;border:0;padding:0;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--dk-ink) 68%,transparent);color:var(--dk-paper);cursor:pointer}',
     '.__dk_draftfiles{padding:4px 0 8px}',
     '.__dk_light{position:fixed;inset:0;z-index:60;background:color-mix(in srgb,var(--dk-ink) 78%,transparent);backdrop-filter:saturate(180%) blur(20px);-webkit-backdrop-filter:saturate(180%) blur(20px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;animation:__dkPopIn var(--dk-dur-overlay) var(--dk-ease-out-expo) both}',
     '.__dk_lightimg{max-width:100%;max-height:calc(100vh - 120px);object-fit:contain;border-radius:var(--dk-r-card);box-shadow:var(--dk-shadow-sheet)}',
     '.__dk_lightfile{display:flex;flex-direction:column;align-items:center;gap:8px;color:var(--dk-paper)}',
     '.__dk_lightbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center}',
     '.__dk_lighthint{font-size:13px;color:rgba(255,255,255,.80);max-width:60vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}',

     // 设置:Grouped Inset List + 弹性拨块开关 + 内联导入确认卡
     '.__dk_setgroup{background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:var(--dk-r-card);box-shadow:var(--dk-shadow-card);overflow:hidden;margin:0 0 12px}',
     '.__dk_setrow{position:relative;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;font-size:15px;background:transparent}',
     '.__dk_setrow + .__dk_setrow::before{content:"";position:absolute;top:0;left:16px;right:0;height:1px;background:var(--dk-rule)}',
     '.__dk_setrow--col{flex-direction:column;align-items:flex-start;gap:6px}',
     '.__dk_setrow--col .__dk_frow{margin-top:2px}',
     '.__dk_setrow > span:first-child{flex:none;font-weight:500}',
     '.__dk_import_confirm{width:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;margin-top:6px;padding:11px 12px;border-radius:var(--dk-r-control);background:var(--dk-tray);border:1px solid var(--dk-rule);animation:__dkPopIn 200ms var(--dk-ease-out-expo) both}',
     '.__dk_copybtn{border:none;background:transparent;padding:0;margin:0;color:var(--dk-ink-2);font:inherit;font-size:13px;text-align:left;cursor:pointer;word-break:break-all;transition:color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_copybtn:hover{color:var(--dk-accent-ink)}',
     '.__dk_switch{width:44px;height:27px;border-radius:var(--dk-r-pill);border:none;background:var(--dk-wash-2);cursor:pointer;position:relative;flex:none;transition:background-color 220ms var(--dk-ease-spring)}',
     '.__dk_switch.on{background:var(--dk-green)}',
     '.__dk_switch::after{content:"";position:absolute;top:2px;left:2px;width:23px;height:23px;border-radius:50%;background:#fff;box-shadow:0 2px 4px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.04);transition:transform 240ms var(--dk-ease-spring-bounce)}',
     '.__dk_switch.on::after{transform:translate3d(17px,0,0)}',
     '.__dk_card{display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid var(--dk-rule);border-radius:var(--dk-r-card);background:var(--dk-surface);box-shadow:var(--dk-shadow-card);font-size:15px;line-height:1.6;margin-bottom:12px}',
     '.__dk_cardtop{display:flex;align-items:baseline;justify-content:space-between;gap:8px}',
     '.__dk_cardtitle{font-weight:600;font-size:15px;text-wrap:balance}',
     '.__dk_cardcounts{display:flex;gap:16px;flex-wrap:wrap}',
     '.__dk_cardcount{display:flex;align-items:baseline;gap:4px;color:var(--dk-ink-2)}',
     '.__dk_cardcount b{font-family:var(--dk-font);font-size:17px;font-weight:600;color:var(--dk-ink);font-variant-numeric:tabular-nums}',
     '.__dk_cardcount span{font-size:13px;color:var(--dk-ink-2)}',
     '.__dk_cardrows{display:flex;flex-direction:column;gap:8px}',
     '.__dk_cardrow{display:flex;align-items:center;justify-content:space-between;gap:10px}',
     '.__dk_cardrow .__dk_frow{margin-top:0}',
     '.__dk_usewrap{display:flex;flex-direction:column;gap:6px}',
     '.__dk_use{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--dk-ink-2)}',
     '.__dk_uselabel{width:64px;flex:none}',
     '.__dk_usebar{flex:1;height:6px;border-radius:var(--dk-r-pill);background:var(--dk-wash-2);overflow:hidden}',
     '.__dk_usebar i{display:block;height:100%;border-radius:var(--dk-r-pill);background:var(--dk-action-bg)}',
     '.__dk_usenum{width:60px;flex:none;text-align:right;font-family:var(--dk-font);font-size:12px;color:var(--dk-ink-2);font-variant-numeric:tabular-nums}',
     '.__dk_trashtop{display:flex;flex-direction:column;gap:4px;border-top:1px solid var(--dk-rule);padding-top:10px}',
     '.__dk_trashrow{display:flex;align-items:baseline;gap:8px;font-size:13px;line-height:1.5;font-variant-numeric:tabular-nums}',
     '.__dk_trashkind{flex:none;font-family:var(--dk-font);font-size:12px;color:var(--dk-ink-2)}',
     '.__dk_trashtitle{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dk-ink)}',
     '.__dk_okmsg,.__dk_expire{color:var(--dk-ink-2)}',

     // 顶部 HUD 回执条(Chrome Glass + 240ms 物理涌现 + 非阻塞撤销)
     '.__dk_toast{--dk-toast-accent:var(--dk-ink);position:relative;z-index:4;width:100%;max-width:960px;margin:0 auto 12px;box-sizing:border-box;display:flex;align-items:flex-start;gap:10px;padding:12px 36px 14px 12px;border-radius:var(--dk-r-card);border:1px solid var(--dk-mat-border);background:var(--dk-mat-regular);backdrop-filter:saturate(180%) blur(var(--dk-blur-regular));-webkit-backdrop-filter:saturate(180%) blur(var(--dk-blur-regular));color:var(--dk-ink);box-shadow:var(--dk-shadow-sheet),inset 0 1px 0 var(--dk-sheen);animation:__dkToastIn var(--dk-dur-overlay) var(--dk-ease-spring) both;overflow:hidden}',
     '.__dk_toast--note,.__dk_toast--reminder,.__dk_toast--link,.__dk_toast--secret{--dk-toast-accent:var(--dk-ink)}',
     '.__dk_toast--err{--dk-toast-accent:var(--dk-danger);border-color:color-mix(in srgb,var(--dk-danger) 32%,transparent)}',
     '.__dk_toast--out{opacity:0!important;transform:translate3d(0,-6px,0) scale(.98)!important;transition:opacity 180ms var(--dk-ease-exit),transform 180ms var(--dk-ease-exit);pointer-events:none}',
     '.__dk_toasticon{flex:none;width:30px;height:30px;border-radius:var(--dk-r-segment);display:grid;place-items:center;background:var(--dk-action-bg);color:var(--dk-action-fg)}',
     '.__dk_toast--err .__dk_toasticon{background:color-mix(in srgb,var(--dk-danger) 12%,transparent);color:var(--dk-danger)}',
     '.__dk_toastmain{flex:1;min-width:0}',
     '.__dk_toasthead{display:flex;align-items:center;gap:8px;min-height:18px}',
     '.__dk_toastbadge{font-family:var(--dk-font);font-size:13px;font-weight:500;color:var(--dk-ink-2)}',
     '.__dk_toast--err .__dk_toastbadge{color:var(--dk-danger)}',
     '.__dk_toaststatus{font-family:var(--dk-font);font-size:12px;color:var(--dk-ink-2);font-variant-numeric:tabular-nums}',
     '.__dk_toasttitle{font-size:15px;font-weight:600;line-height:1.4;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-wrap:balance}',
     '.__dk_toasttext{font-size:13px;line-height:1.5;color:var(--dk-ink-2);margin-top:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}',
     '.__dk_replytext{flex:1;min-width:0}',
     '.__dk_toastacts{display:flex;justify-content:flex-end;gap:6px;margin-top:8px}',
     '.__dk_toastmove{margin-top:8px}',
     '.__dk_toast .__dk_movechips{gap:6px;margin:0;padding:0}',
     '.__dk_toast .__dk_chip{height:26px;font-size:13px;padding:0 10px}',
     '.__dk_toastx{position:absolute;top:8px;right:8px;width:26px;height:26px;border:none;border-radius:50%;background:transparent;color:var(--dk-ink-2);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_toastx:hover{background:var(--dk-wash-2);color:var(--dk-ink)}',
     '.__dk_toastlife{position:absolute;left:14px;right:14px;bottom:6px;height:2px;border-radius:var(--dk-r-pill);background:var(--dk-ink);opacity:.20;transform-origin:left;animation:__dkToastLife var(--dk-toast-life,4.2s) cubic-bezier(0,0,1,1) forwards}',
     '.__dk_toast--out .__dk_toastlife{animation:none}',
     '.__dk_reply{display:flex;align-items:center;gap:8px;padding:10px 12px;margin:0 auto 10px;background:var(--dk-surface);border:1px solid var(--dk-rule);border-radius:var(--dk-r-control);color:var(--dk-ink)}',
     '.__dk_replybtn{flex:none;height:30px;padding:0 12px;border:none;border-radius:var(--dk-r-pill);background:var(--dk-fill);color:var(--dk-ink);font-family:var(--dk-font);font-size:13px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_replybtn:hover{background:var(--dk-wash-2)}',
     '.__dk_replybtn--go{background:var(--dk-action-bg);color:var(--dk-action-fg);font-weight:500;box-shadow:var(--dk-shadow-control)}',
     '.__dk_replybtn--go:hover{opacity:.88}',

     // 提醒坞(Chrome Glass 浮层单卡汇总) & 顶栏图标 & 底部导航
     '.__dk_hbtn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-md,var(--dk-r-segment));background:transparent;color:var(--dsw-alias-label-secondary,var(--dk-ink-2));cursor:pointer;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_hbtn:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dk-fill));color:var(--dsw-alias-label-primary,var(--dk-ink))}',
     '.__dk_hbtn:active{background:var(--dsw-alias-interactive-bg-active,var(--dk-wash-2));transform:scale(.95)}',
     '.__dk_hbtn:focus-visible{outline:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary,#0066cc) 32%,transparent)}',
     '.__dk_hdot{position:absolute;top:1px;right:1px;min-width:14px;height:14px;border-radius:var(--dk-r-pill);background:var(--dsw-alias-state-error-primary,#cf222e);color:#fff;border:1.5px solid var(--dsw-alias-bg-base,#fff);box-sizing:border-box;font-family:var(--dk-font);font-size:10.5px;font-weight:600;line-height:11px;text-align:center;padding:0 2.5px;font-variant-numeric:tabular-nums}',
     '.__dk_dock{position:fixed;right:20px;bottom:22px;z-index:2147483001;display:flex;flex-direction:column;gap:10px;width:328px;max-width:calc(100vw - 32px);pointer-events:none;padding-bottom:2px}',
     '.__dk_dock--paused .__dk_alert{transition:none}',
     '.__dk_alert{pointer-events:auto;position:relative;display:flex;flex-direction:column;gap:10px;padding:14px 15px;border-radius:var(--dk-r-card);border:1px solid var(--dk-mat-border);background:var(--dk-mat-regular);backdrop-filter:saturate(180%) blur(var(--dk-blur-regular));-webkit-backdrop-filter:saturate(180%) blur(var(--dk-blur-regular));box-shadow:var(--dk-shadow-sheet),inset 0 1px 0 var(--dk-sheen);color:var(--dk-ink);font:400 13px/1.55 var(--dk-font);overflow:hidden;animation:__dkAlertIn var(--dk-dur-overlay) var(--dk-ease-out-expo) both;transition:border-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_alert--digest{gap:10px}',
     '.__dk_alert--out{animation:__dkAlertOut 180ms var(--dk-ease-exit) forwards}',
     '.__dk_alert:hover{border-color:var(--dk-rule-2)}',
     '.__dk_ahead{display:flex;align-items:flex-start;gap:10px}',
     '.__dk_aicon{flex:none;width:30px;height:30px;border-radius:var(--dk-r-segment);display:flex;align-items:center;justify-content:center;background:var(--dk-action-bg);color:var(--dk-action-fg)}',
     '.__dk_alert--calm .__dk_aicon{background:var(--dk-fill);color:var(--dk-ink-2)}',
     '.__dk_amain{flex:1;min-width:0}',
     '.__dk_atitle{font-size:15px;font-weight:600;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-wrap:balance}',
     '.__dk_ameta{font-family:var(--dk-font);font-size:12.5px;color:var(--dk-ink-2);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}',
     '.__dk_ax{position:relative;flex:none;width:26px;height:26px;border:none;border-radius:50%;background:transparent;color:var(--dk-ink-2);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_ax:hover{background:var(--dk-wash-2);color:var(--dk-ink)}',
     '.__dk_alist{display:flex;flex-direction:column;border-radius:var(--dk-r-control);background:var(--dk-surface);border:1px solid var(--dk-rule);max-height:220px;overflow-y:auto}',
     '.__dk_arow{display:flex;align-items:center;gap:8px;padding:7px 10px;min-height:36px;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_arow:hover{background:var(--dk-fill)}',
     '.__dk_arow+.__dk_arow{border-top:1px solid var(--dk-rule)}',
     '.__dk_arowchk{flex:none;width:20px;height:20px;padding:0;border-radius:50%;border:1px solid var(--dk-rule-2);background:var(--dk-surface);color:transparent;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),border-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_arowchk:hover{border-color:var(--dk-ink);color:var(--dk-ink)}',
     '.__dk_arowchk:active{transform:scale(.9)}',
     '.__dk_arowt{flex:1;min-width:0;font-size:13.5px;font-weight:500;color:var(--dk-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
     '.__dk_arowm{flex:none;font-size:12px;color:var(--dk-ink-2);font-variant-numeric:tabular-nums;white-space:nowrap}',
     '.__dk_arowlink{flex:none;width:24px;height:24px;border-radius:var(--dk-r-micro);color:var(--dk-ink-2);display:inline-flex;align-items:center;justify-content:center;text-decoration:none;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_arowlink:hover{background:var(--dk-wash-2);color:var(--dk-ink)}',
     '.__dk_alinkbar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px}',
     '.__dk_trow{display:flex;gap:6px}',
     '.__dk_tbtn{flex:1;height:34px;border:1px solid transparent;border-radius:var(--dk-r-control);background:var(--dk-fill);color:var(--dk-ink);font-family:var(--dk-font);font-size:13px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap;text-decoration:none;max-width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis;transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring),opacity var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_tbtn:hover{background:var(--dk-wash-2);color:var(--dk-ink)}',
     '.__dk_tbtn:disabled{opacity:.42;cursor:default}',
     '.__dk_tbtn.p{background:var(--dk-action-bg);color:var(--dk-action-fg);font-weight:500;letter-spacing:.02em;box-shadow:var(--dk-shadow-control)}',
     '.__dk_tbtn.p:hover{opacity:.88;background:var(--dk-action-bg);color:var(--dk-action-fg)}',
     '.__dk_dockmore{pointer-events:auto;align-self:flex-end;border:none;background:transparent;cursor:pointer;font-family:var(--dk-font);font-size:12px;color:var(--dk-ink-2);padding:4px 8px;border-radius:var(--dk-r-micro);transition:background-color var(--dk-dur-micro) var(--dk-ease-spring),color var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_dockmore:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_inline{display:flex;flex-direction:column;gap:9px;padding:12px 13px;margin:0 auto 12px;max-width:960px;border-radius:var(--dk-r-card);background:var(--dk-surface);border:1px solid var(--dk-rule);box-shadow:var(--dk-shadow-card);animation:__dkPopIn var(--dk-dur-overlay) var(--dk-ease-out-expo) both}',
     '.__dk_inline_top{display:flex;align-items:center;gap:10px;min-width:0}',
     '.__dk_inline .__dk_ameta{max-width:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
     '.__dk_inline_acts{display:flex;align-items:center;gap:6px}',
     '.__dk_inline_acts .__dk_tbtn{height:32px;font-size:12.5px}',
     '.__dk_sec_r{display:inline-flex;align-items:center;gap:10px}',
     '.__dk_tabbar{flex:none;display:flex;align-items:flex-end;justify-content:space-around;border-top:1px solid var(--dk-rule);background:var(--dk-mat-regular);backdrop-filter:saturate(180%) blur(var(--dk-blur-regular));-webkit-backdrop-filter:saturate(180%) blur(var(--dk-blur-regular));padding:6px 10px max(8px,env(safe-area-inset-bottom));gap:2px}',
     '.__dk_tab{flex:1 1 0;width:auto;min-width:0;max-width:74px;display:flex;flex-direction:column;align-items:center;gap:3px;border:none;background:transparent;color:var(--dk-ink-2);font-family:var(--dk-font);font-size:12px;font-weight:500;line-height:1.3;cursor:pointer;padding:6px 0;border-radius:var(--dk-r-control);white-space:nowrap;transition:color var(--dk-dur-micro) var(--dk-ease-spring),background-color var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-press) var(--dk-ease-spring)}',
     '.__dk_tab:hover{background:var(--dk-fill);color:var(--dk-ink)}',
     '.__dk_tab:active{transform:scale(.96)}',
     '.__dk_tab.on{color:var(--dk-ink);font-weight:600}',
     '.__dk_tabhome{width:50px;height:50px;border-radius:var(--dk-r-card);border:none;background:var(--dk-action-bg);color:var(--dk-action-fg);display:flex;align-items:center;justify-content:center;cursor:pointer;position:relative;margin-top:-22px;box-shadow:var(--dk-shadow-sheet),inset 0 1px 0 rgba(255,255,255,.22);transition:opacity var(--dk-dur-micro) var(--dk-ease-spring),transform var(--dk-dur-micro) var(--dk-ease-spring)}',
     '.__dk_tabhome:hover{opacity:.88}',
     '.__dk_tabhome:active{transform:scale(.95)}',
     '.__dk_tabhome .__dk_dot{position:absolute;top:-2px;right:-2px;min-width:16px;height:16px;border-radius:var(--dk-r-pill);background:var(--dk-danger);color:#fff;border:2px solid var(--dk-paper);font-family:var(--dk-font);font-size:10.5px;font-weight:600;line-height:12px;text-align:center;padding:0 3px;font-variant-numeric:tabular-nums}',

     // 错误 / 高亮 / 浏览器基础表面(选区、焦点环、降级、减少透明度、减弱动效)
     '.__dk_err{background:color-mix(in srgb,var(--dk-danger) 8%,transparent);border:1px solid color-mix(in srgb,var(--dk-danger) 24%,transparent);border-radius:var(--dk-r-control);color:var(--dk-danger);font-size:13px;padding:10px 12px;margin:0 auto 10px;max-width:960px}',
     '.__dk_errbar{display:flex;align-items:center;justify-content:space-between;gap:10px}',
     '.__dk_errbar .__dk_errt{flex:1;min-width:0;overflow-wrap:anywhere}',
     '.__dk_errbar .__dk_btn{flex:none;height:28px;padding:0 10px;font-size:12px}',
     '.__dk_aerr{font-size:12px;line-height:1.5;color:var(--dk-danger);padding:2px 2px 0}',
     '.__dk_mark{background:var(--dk-accent-soft);color:inherit;border-radius:var(--dk-r-micro);padding:0 2px}',
     '.__dk_sp ::selection,.__dk_panel ::selection,.__dk_toast ::selection,.__dk_dock ::selection,.__dk_akm_mask ::selection{background:color-mix(in srgb,var(--dk-accent) 24%,transparent);color:var(--dk-ink)}',
     '.__dk_sp :focus-visible,.__dk_panel :focus-visible,.__dk_dock :focus-visible,.__dk_toast :focus-visible,.__dk_akm_mask :focus-visible{outline:none;box-shadow:var(--dk-focus-ring)}',
     '.__dk_capture .__dk_input:focus-visible,.__dk_qfbar .__dk_qfinput:focus-visible{outline:none;box-shadow:none}',
     '@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.__dk_spchrome,.__dk_panel,.__dk_toast,.__dk_alert,.__dk_fab,.__dk_tabbar,.__dk_light,.__dk_selmenu{background:var(--dk-surface)}}',
     '@media (prefers-reduced-transparency: reduce){.__dk_spchrome,.__dk_panel,.__dk_toast,.__dk_alert,.__dk_fab,.__dk_tabbar,.__dk_light,.__dk_selmenu,.__dk_akm_mask{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}.__dk_spchrome,.__dk_panel,.__dk_toast,.__dk_alert,.__dk_fab,.__dk_tabbar,.__dk_light,.__dk_selmenu{background:var(--dk-surface)!important}.__dk_spchrome::after{display:none}}',
     '@media (prefers-contrast: more){.__dk_sp,.__dk_panel{--dk-rule:color-mix(in srgb,var(--dk-ink) 22%,transparent);--dk-rule-2:color-mix(in srgb,var(--dk-ink) 34%,transparent)}}',
     '@media (prefers-reduced-motion: reduce){.__dk_sp *,.__dk_panel *,.__dk_dock *,.__dk_toast *,.__dk_page,.__dk_alert,.__dk_panel,.__dk_fab,.__dk_tabhome,.__dk_toast,.__dk_modepill,.__dk_tabpill,.__dk_skel,.__dk_selmenu,.__dk_urledit,.__dk_akm_mask{animation-duration:0.01ms!important;transition-duration:0.01ms!important}}',
     '@media (max-width:420px){.__dk_tabbar{padding-left:6px;padding-right:6px;gap:0}.__dk_sphead{padding:14px 14px 4px}.__dk_spnav{margin:8px 14px 0}.__dk_stab{padding:0 8px;font-size:12px}.__dk_spbody{padding:14px 14px 24px}.__dk_body{padding:10px 14px 10px}.__dk_field{align-items:flex-start;flex-direction:column;gap:4px}.__dk_field .v{text-align:left}.__dk_vaulthead{align-items:flex-start}.__dk_vaultacts{margin-left:auto}.__dk_edittools .__dk_hint{display:none}.__dk_editacts{justify-content:stretch}.__dk_editacts .__dk_btn{flex:1 1 0}}',
   ].join('\n')

   /**
    * 注入样式,返回「摘掉它」的函数。
    * 以前只在 apply 里注入一次、从不回收:插件重建后旧 <style> 还在,
    * 而 querySelector 命中又让新样式永远不更新。现在交给 ctx.effect 持有,
    * 重建时先移除再按最新 CSS 重新挂。
    */
   function injectCss() {
     if (typeof document === 'undefined') return () => { }
     const id = 'dsh-desk-kit/main.css'
     const selector = 'style[data-plugin-css="' + id + '"]'
     let tag = document.querySelector(selector)
     if (tag) {
       // 热重载/重建:复用同一个节点,内容换成当前源码里的 CSS
       tag.textContent = CSS
     } else {
       tag = document.createElement('style')
       tag.dataset.plugin = 'dsh-desk-kit'
       tag.dataset.pluginCss = id
       tag.textContent = CSS
       document.head.appendChild(tag)
     }
     return () => { if (tag && tag.parentNode) tag.parentNode.removeChild(tag) }
   }

   // 服务端要求这个头:跨源页面想带就得先发预检,而我们从不应答 CORS,于是拿不到。
   const HEAD = { 'x-desk-kit': '1' }

   // 上一次快照的 ETag:内容没变时服务端回 304(不传那 1MB 的 JSON)
   let lastEtag = ''

   /**
    * 上次的快照留在 localStorage 里。
    * 为什么:打开标签页时要等「请求 → 解析 → React 首帧」才有内容,
    * 本地服务再快也是一次往返;先把上次的样子画出来,再在后台对一次,
    * 观感上就是「立刻打开」。只存快照(便签标题/提醒/网页),不存保险库明文。
    */
   const SNAP_KEY = 'dsh-desk-kit/snapshot-v1'
   const SNAP_TTL = 7 * 24 * 3600 * 1000
   const SNAP_MAX = 1500000
   function readSnapCache() {
     try {
       if (typeof localStorage === 'undefined') return null
       const raw = localStorage.getItem(SNAP_KEY)
       if (!raw) return null
       const box = JSON.parse(raw)
       if (!box || !box.at || !box.state) return null
       if (Date.now() - box.at > SNAP_TTL) { localStorage.removeItem(SNAP_KEY); return null }
       return box.state
     } catch { return null }
   }
   function writeSnapCache(state) {
     try {
       if (typeof localStorage === 'undefined' || !state) return
       const raw = JSON.stringify({ at: Date.now(), state })
       if (raw.length > SNAP_MAX) { localStorage.removeItem(SNAP_KEY); return }
       localStorage.setItem(SNAP_KEY, raw)
     } catch { /* 隐私模式/配额满:没有缓存也能用 */ }
   }

   // 有缓存就先当上一份:304 时各处直接用它,不会出现「空一下再回来」
   let lastState = readSnapCache()
   // 同一时刻只发一个 GET:打开页面时侧栏和提醒坞会各要一次,以前就是两份全量快照
   let pendingGet = null

   // fetch 在原生的 "Failed to fetch" 里不会说人话;统一换成能照着做的提示。
   function netError(e) {
     const msg = String((e && e.message) || e || '')
     if (/failed to fetch|networkerror|load failed|fetch failed/i.test(msg)) {
       return new Error('连不上本地服务,请确认 DeepAI Code 还在运行')
     }
     return e instanceof Error ? e : new Error(msg || '请求失败')
   }

   /**
    * 读快照。命中 304 返回 null —— 调用方必须「保持原样」,不能当成空数据。
    * 顺手记住上一份 state:同一面板里多处并发调用(浮标角标 + 当前页)时,
    * 拿到 304 的那一处能直接用上一份,不必再发一次请求。
    */
   function apiGet() {
     if (pendingGet) return pendingGet
     pendingGet = apiGetOnce().finally(() => { pendingGet = null })
     return pendingGet
   }

   async function apiGetOnce() {
     const headers = lastEtag ? { ...HEAD, 'if-none-match': lastEtag } : HEAD
     let res
     try { res = await fetch(API, { cache: 'no-store', headers }) } catch (e) { throw netError(e) }
     if (res.status === 304) return null
     const body = await res.json().catch(() => ({ ok: false, error: '宿主返回不是 JSON' }))
     if (!res.ok || body.ok === false) throw new Error(body.error || ('HTTP ' + res.status))
     const tag = res.headers && res.headers.get ? res.headers.get('etag') : ''
     if (tag) lastEtag = tag
     lastState = body.state
     writeSnapCache(body.state)
     return body.state
   }

   /** 给「必须有数据」的地方用:304 就回上一份。 */
   async function apiGetOrLast() {
     const st = await apiGet()
     return st || lastState
   }
   async function apiPost(action, payload) {
     let res
     try {
       res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', ...HEAD }, body: JSON.stringify({ action, payload: payload || {} }) })
     } catch (e) { throw netError(e) }
     const body = await res.json().catch(() => ({ ok: false, error: '宿主返回不是 JSON' }))
     if (!res.ok || body.ok === false) throw new Error(body.error || ('HTTP ' + res.status))
     // 写操作也带 ETag / 新快照:记下来,下一次轮询就能 304,不用再拉一遍刚拿到的数据。
     const tag = res.headers && res.headers.get ? res.headers.get('etag') : ''
     if (tag) lastEtag = tag
     if (body.state) { lastState = body.state; writeSnapCache(body.state) }
     return body
   }

   /**
    * 写操作的统一口径。
    * run() 出错时返回 null(原因由面板顶部的 ErrorBar 报),所以「有没有存上」
    * 必须先问这里 —— 否则连失败也会弹「已保存」、把草稿清掉。
    */
   function writeOk(body) { return !!(body && body.ok !== false) }

   /**
    * 把命中的关键词包成 <mark>:列表里一眼看出「这条为什么被搜出来」。
    * 用 React 元素拼,不用 innerHTML —— 搜索词来自输入框,拼 HTML 等于开了个 XSS 的口子。
    */
   function highlight(text, query) {
     const raw = String(text == null ? '' : text)
     const q = String(query || '').trim()
     if (!q || !raw) return raw
     const hay = raw.toLowerCase()
     const needle = q.toLowerCase()
     const out = []
     let at = 0
     let i = hay.indexOf(needle)
     let guard = 0
     while (i >= 0 && guard++ < 50) {
       if (i > at) out.push(raw.slice(at, i))
       out.push(h('mark', { key: 'm' + i, className: '__dk_mark' }, raw.slice(i, i + needle.length)))
       at = i + needle.length
       i = hay.indexOf(needle, at)
     }
     if (!out.length) return raw
     if (at < raw.length) out.push(raw.slice(at))
     return out
   }
   /**
    * 复制敏感内容:30 秒后如果剪贴板里还是它,就清掉。
    * Windows 的剪贴板历史会一直留着复制的密码,这一步至少不让它躺在最上面。
    */
   function copySecret(text, ms = 30000) {
     try { navigator.clipboard.writeText(String(text)) } catch { return false }
     setTimeout(async () => {
       try {
         const now = await navigator.clipboard.readText()
         if (now === String(text)) await navigator.clipboard.writeText('')
       } catch { /* 没给读剪贴板权限:读不到就只留提示,不硬清 */ }
     }, ms)
     return true
   }

   /**
    * 在新标签页打开一个网址,返回「到底开没开」。
    * 不传 noopener:按规范带了 noopener,window.open 一定返回 null,
    * 就分不清「开了」和「被拦了」(老代码把每次都当成被拦,回执说的是假话)。
    * 开出来之后再把 opener 摘掉,效果与 noopener 一致。
    */
   function openInNewTab(url) {
     let w = null
     try { w = window.open(String(url), '_blank') } catch { w = null }
     if (!w) return false
     try { w.opener = null } catch { /* 已经跨源:opener 本来也用不上 */ }
     return true
   }

   /**
    * 一口气打开一串网址。分开报「开出去的」和「被拦下的」,
    * 回执才能说实话;被拦的那几个还要捞回来(复制),不然就是白点。
    */
   function openMany(urls) {
     const opened = []
     const blocked = []
     for (const url of urls) (openInNewTab(url) ? opened : blocked).push(url)
     return { opened, blocked }
   }

   /** 附件:**原件走字节流**,元信息在快照里。传完拿到 id,再挂到便签/条目上。 */
   const MAX_CLIENT_FILE_BYTES = 24 * 1024 * 1024
   function pickFileName(file) {
     const raw = String((file && file.name) || '').trim()
     if (raw && !/^image\.(png|jpe?g|webp|gif|bmp)$/i.test(raw)) return raw
     return shotName(file)
   }
   async function uploadFile(file, name, opts) {
     if (file && Number(file.size) > MAX_CLIENT_FILE_BYTES) {
       throw new Error('单个附件不能超过 24MB(当前 ' + fmtSize(file.size) + ')')
     }
     const headers = {
       ...HEAD,
       'content-type': (file && file.type) || 'application/octet-stream',
       'x-file-name': encodeURIComponent(name || pickFileName(file)),
     }
     if (opts && opts.secret) headers['x-file-secret'] = '1'
     let res
     try {
       res = await fetch(API + '/files', { method: 'POST', headers, body: file })
     } catch (e) { throw netError(e) }
     const body = await res.json().catch(() => ({ ok: false, error: 'HTTP ' + res.status }))
     if (!res.ok || !body.ok) throw new Error(body.error || ('HTTP ' + res.status))
     return body.file
   }

   const fileUrl = (id) => API + '/files/' + encodeURIComponent(id)
   const isImage = (f) => /^image\/(png|jpeg|gif|webp|bmp|avif)$/i.test(String((f && f.mime) || ''))
   const fmtSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : n >= 1024 ? Math.round(n / 1024) + 'KB' : (n || 0) + 'B')
   const extOf = (name) => {
     const parts = String(name || '').split('.')
     return parts.length > 1 ? parts.pop().slice(0, 4).toUpperCase() : 'FILE'
   }

   /** 从剪贴板/拖拽事件里把「文件」挑出来(文本走原来的路子)。 */
   function filesFromDataTransfer(dt) {
     if (!dt) return []
     const out = []
     try {
       for (const item of Array.from(dt.items || [])) {
         if (item.kind !== 'file') continue
         const f = item.getAsFile && item.getAsFile()
         if (f) out.push(f)
       }
     } catch { /* 老浏览器没有 items */ }
     if (!out.length && dt.files) for (const f of Array.from(dt.files)) out.push(f)
     return out.slice(0, 8)
   }

   /** 截图默认名:带时间,省得一堆「image.png」。 */
   function shotName(file) {
     const d = new Date()
     const pad = (n) => String(n).padStart(2, '0')
     const stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds())
     const ext = (String((file && file.type) || '').split('/')[1] || 'png').replace('jpeg', 'jpg')
     return '截图 ' + stamp + '.' + ext
   }

   /**
    * 从剪贴板里判断「这次粘贴的到底是不是图片」。
    * 浏览器不保证复制图片时带文件:从网页/聊天软件复制,常常只给一段
    * text/html 的 <img src>,或直接给一个本地路径。只认文件的话,
    * 文本路径就会被当成普通文字粘进输入框 —— 这正是用户看到「路径」的原因。
    */
   function clipboardImage(dt) {
     const files = filesFromDataTransfer(dt)
     if (files.length) return { files }
     if (!dt) return null
     let html = ''
     let plain = ''
     try { html = String(dt.getData('text/html') || '') } catch { /* 有些环境不给 html */ }
     try { plain = String(dt.getData('text/plain') || '').trim() } catch { /* 同上 */ }
     const m = html.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i)
     let src = m ? m[1] : ''
     const fromHtml = !!src
     if (!src) src = plain
     if (!src) return null
     src = src.replace(/&amp;/g, '&').trim().replace(/^["']|[\"']$/g, '').trim()
     const imageExt = /\.(png|jpe?g|gif|webp|bmp|avif)([?#]|$)/i.test(src)
     if (/^data:image\//i.test(src)) return { dataUrl: src }
     // 网页图片的地址经常没有扩展名(签名 URL),来自 <img> 就信它;纯文本则要求像图片
     if (/^https?:\/\//i.test(src) && (fromHtml || imageExt)) return { url: src }
     const localPath = /^file:\/\//i.test(src) || /^[a-zA-Z]:/.test(src) || src.charCodeAt(0) === 92 || (src[0] === '/' && imageExt)
     if (localPath && (imageExt || /^file:\/\//i.test(src))) return { localPath: src }
     return null
   }

   /** data:image/... 转成可上传的 File。 */
   async function fileFromDataUrl(url) {
     const res = await fetch(url)
     if (!res.ok) throw new Error('读不出剪贴板里的图片')
     const blob = await res.blob()
     return new File([blob], shotName({ type: blob.type }), { type: blob.type || 'image/png' })
   }

   /** 网页上的图片:交给宿主下载后落盘,避开浏览器跨域限制。 */
   async function uploadFromUrl(url, opts) {
     let res
     try {
       res = await fetch(API + '/files/from-url', {
         method: 'POST',
         headers: { ...HEAD, 'content-type': 'application/json' },
         body: JSON.stringify({ url: String(url || ''), secret: !!(opts && opts.secret) }),
       })
     } catch (e) { throw netError(e) }
     const body = await res.json().catch(() => ({ ok: false, error: 'HTTP ' + res.status }))
     if (!res.ok || !body.ok) throw new Error(body.error || ('HTTP ' + res.status))
     return body.file
   }

   /** 把已保存的图片附件复制到系统剪贴板(自动转 PNG 以兼容 Chromium ClipboardItem)。 */
   async function copyImageToClipboard(file) {
     if (!file || !isImage(file)) throw new Error('只有图片支持直接复制')
     if (typeof ClipboardItem === 'undefined' || !navigator.clipboard || !navigator.clipboard.write) {
       throw new Error('当前环境不支持复制图片到剪贴板')
     }
     let res
     try { res = await fetch(fileUrl(file.id)) } catch (e) { throw netError(e) }
     if (!res.ok) throw new Error('读取图片失败 HTTP ' + res.status)
     let blob = await res.blob()
     if (blob.type !== 'image/png') {
       const bmpUrl = URL.createObjectURL(blob)
       try {
         const img = await new Promise((resolve, reject) => {
           const el = new Image()
           el.onload = () => resolve(el)
           el.onerror = () => reject(new Error('图片解码失败'))
           el.src = bmpUrl
         })
         const canvas = document.createElement('canvas')
         canvas.width = img.naturalWidth || img.width || 1
         canvas.height = img.naturalHeight || img.height || 1
         canvas.getContext('2d').drawImage(img, 0, 0)
         blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('转换 PNG 失败'))), 'image/png'))
       } finally { URL.revokeObjectURL(bmpUrl) }
     }
     await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
     return true
   }

   /** 剪贴板里只有本地路径时,浏览器读不到文件;给一句能照着做的提示。 */
   const LOCAL_PASTE_TIP = '剪贴板里是本地图片路径,浏览器读不到这个文件。请点「附件」选一下,或直接把图片拖进来。'

   const fmtClock = (ts) => { if (!ts) return ''; const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }
   const fmtWhen = (ts) => { const d = new Date(ts); const n = new Date(); return d.toDateString() === n.toDateString() ? '今天 ' + fmtClock(ts) : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + fmtClock(ts) }

   /**
    * 统一错误条:一句人话 + 可选「重试」。
    * 网络/宿主抖动时,人第一反应是再点一下,而不是等 20 秒后的下一次轮询。
    */
   function ErrorBar({ text, onRetry }) {
     return h('div', { className: '__dk_err __dk_errbar', role: 'alert' }, [
       h('span', { key: 't', className: '__dk_errt' }, String(text || '出错了')),
       onRetry ? h('button', { key: 'r', type: 'button', className: '__dk_btn', onClick: onRetry }, '重试') : null,
     ])
   }

   /**
    * 非阻塞内联二次确认(Cupertino Craft v5.1 CX07):
    * 彻底替代原生 window.confirm,点击首次展开确认胶囊,4.5 秒无操作自动收起。
    */
   function InlineConfirmBtn({ icon = 'x', size = 15, title = '彻底删除', confirmText = '确认删除', onConfirm }) {
     const [armed, setArmed] = useState(false)
     const [busy, setBusy] = useState(false)
     useEffect(() => {
       if (!armed) return undefined
       const t = setTimeout(() => setArmed(false), 4500)
       return () => clearTimeout(t)
     }, [armed])
     if (!armed) {
       return h('button', {
         type: 'button', className: '__dk_mini __dk_mini--danger', title, 'aria-label': title,
         onClick: (e) => { e.stopPropagation(); setArmed(true) },
       }, h(Ico, { name: icon, size }))
     }
     return h('span', { className: '__dk_confirm', onClick: (e) => e.stopPropagation() }, [
       h('button', {
         key: 'ok', type: 'button', className: '__dk_confirm_ok', disabled: busy,
         onClick: async () => {
           if (busy) return
           setBusy(true)
           try { await onConfirm() } finally { setBusy(false); setArmed(false) }
         },
       }, busy ? '处理中…' : confirmText),
       h('button', {
         key: 'no', type: 'button', className: '__dk_confirm_no',
         onClick: () => setArmed(false),
       }, '取消'),
     ])
   }

   /** 中文/日文输入法正在组合选词时返回 true,防止按 Enter 误触发提交或跳转。 */
   function isImeComposing(e) {
     return !!(e && ((e.nativeEvent && e.nativeEvent.isComposing) || e.isComposing || e.keyCode === 229))
   }

   /**
    * Cupertino Craft v5.1 轻磨砂玻璃下拉选择器(CX13 替代裸原生 <select>):
    * - 支持键盘 ArrowUp / ArrowDown / Enter / Escape 导航;
    * - 距视口底部不足时自动向上翻转(__dk_selmenu--up);
    * - 选项支持副标题与选中对勾,兼顾 SSR 完整输出与无障碍 role="combobox" / role="listbox"。
    */
   function CraftSelect({ value, options, placeholder, onChange, ariaLabel }) {
     const list = Array.isArray(options) ? options : []
     const [open, setOpen] = useState(false)
     const [flipUp, setFlipUp] = useState(false)
     const [hi, setHi] = useState(0)
     const wrapRef = useRef(null)
     const curIdx = list.findIndex((o) => String(o.value) === String(value || ''))
     const current = curIdx >= 0 ? list[curIdx] : null

     useEffect(() => {
       if (!open) return undefined
       setHi(curIdx >= 0 ? curIdx : 0)
       try {
         const el = wrapRef.current
         if (el && typeof el.getBoundingClientRect === 'function' && typeof window !== 'undefined') {
           const r = el.getBoundingClientRect()
           const spaceBelow = (window.innerHeight || 800) - r.bottom
           setFlipUp(spaceBelow < 220 && r.top > spaceBelow)
         }
       } catch {}
       const onDown = (e) => {
         if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
       }
       document.addEventListener('pointerdown', onDown, true)
       return () => document.removeEventListener('pointerdown', onDown, true)
     }, [open, curIdx])

     const pick = (opt) => {
       setOpen(false)
       if (onChange) onChange(opt ? opt.value : '')
     }

     const onKeyDown = (e) => {
       if (isImeComposing(e)) return
       if (!open) {
         if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
           e.preventDefault(); setOpen(true)
         }
         return
       }
       if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); return }
       if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); setHi((i) => (i + 1) % list.length); return }
       if (e.key === 'ArrowUp' && list.length) { e.preventDefault(); setHi((i) => (i - 1 + list.length) % list.length); return }
       if (e.key === 'Enter' && list[hi]) { e.preventDefault(); pick(list[hi]) }
     }

     return h('div', { className: '__dk_sel' + (open ? ' __dk_sel--open' : ''), ref: wrapRef }, [
       h('button', {
         key: 'btn', type: 'button', className: '__dk_selbtn',
         role: 'combobox', 'aria-expanded': open, 'aria-haspopup': 'listbox',
         'aria-label': ariaLabel || placeholder || '选择',
         onClick: () => setOpen((v) => !v),
         onKeyDown,
       }, [
         h('span', { key: 't', className: '__dk_selval' + (current ? '' : ' __dk_selval--empty') },
           current ? current.label : (placeholder || '请选择')),
         h(Ico, { key: 'i', name: 'chevronDown', size: 14, className: '__dk_selchev' }),
       ]),
       h('div', {
         key: 'menu', role: 'listbox', 'aria-hidden': !open,
         className: '__dk_selmenu' + (open ? ' on' : '') + (flipUp ? ' __dk_selmenu--up' : ''),
       }, list.map((opt, idx) => {
         const selected = String(opt.value) === String(value || '')
         return h('button', {
           key: String(opt.value || '__empty_' + idx), type: 'button', role: 'option', 'aria-selected': selected,
           className: '__dk_selopt' + (selected ? ' __dk_selopt--on' : '') + (idx === hi && open ? ' __dk_selopt--hi' : ''),
           onMouseEnter: () => setHi(idx),
           onClick: () => pick(opt),
         }, [
           h('span', { key: 'm', className: '__dk_selopt_m' }, [
             h('span', { key: 'l', className: '__dk_selopt_l' }, opt.label),
             opt.sub ? h('span', { key: 's', className: '__dk_selsub' }, opt.sub) : null,
           ]),
           selected ? h(Ico, { key: 'c', name: 'check', size: 13, className: '__dk_selchk' }) : null,
         ])
       })),
     ])
   }

   /**
    * 首次加载骨架屏(零 CLS,替代冷冰冰的「正在读取…」)。 */
   function LoadingSkeleton() {
     return h('div', { className: '__dk_skelwrap', 'aria-busy': 'true', 'aria-label': '正在读取' }, [
       h('div', { key: '1', className: '__dk_skel __dk_skel--bar' }),
       h('div', { key: '2', className: '__dk_skel __dk_skel--sm' }),
       h('div', { key: '3', className: '__dk_skel __dk_skel--card' }),
       h('div', { key: '4', className: '__dk_skel __dk_skel--card' }),
     ])
   }
   /** 附件格子:图片显示缩略图,其它显示扩展名。支持上传中占位与点击看大图/移掉。 */
   function FileChip({ file, onOpen, onRemove }) {
     const img = isImage(file)
     const pending = !!file.uploading
     const imgSrc = pending ? (file.previewUrl || '') : fileUrl(file.id)
     return h('div', {
       className: '__dk_fchip' + (img ? ' __dk_fchip--img' : '') + (pending ? ' __dk_fchip--busy' : ''),
       title: (pending ? '上传中 · ' : '') + file.name + (file.size ? ' · ' + fmtSize(file.size) : '') + (file.w ? ' · ' + file.w + '×' + file.h : ''),
       onClick: () => { if (!pending && onOpen) onOpen(file) },
     }, [
       img && imgSrc
         ? h('img', { key: 'i', src: imgSrc, alt: file.name, loading: 'lazy', draggable: false })
         : h('div', { key: 'e', className: '__dk_fext' }, pending ? '…' : extOf(file.name)),
       img && imgSrc ? null : h('div', { key: 'n', className: '__dk_fname' }, pending ? '上传中…' : file.name),
       pending ? h('div', { key: 'ov', className: '__dk_fbusy' }, '上传中') : null,
       !pending && onRemove
         ? h('button', {
           key: 'x', className: '__dk_fdel', title: '移掉', 'aria-label': '移掉这个附件',
           onClick: (e) => { e.stopPropagation(); onRemove(file) },
         }, h(Ico, { name: 'x', size: 11 }))
         : null,
     ])
   }

   function FileGrid({ files, onOpen, onRemove }) {
     if (!files || !files.length) return null
     return h('div', { className: '__dk_fgrid' }, files.map((f) =>
       h(FileChip, { key: f.id, file: f, onOpen, onRemove })))
   }

   /** 看大图:点背景或 Esc 关掉。图片支持一键复制到剪贴板、下载原图。 */
   function Lightbox({ file, onClose }) {
     const [copied, setCopied] = useState('')
     useEffect(() => { setCopied('') }, [file && file.id])
     useEffect(() => {
       if (!file) return undefined
       const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
       window.addEventListener('keydown', onKey, true)
       return () => window.removeEventListener('keydown', onKey, true)
     }, [file, onClose])
     if (!file) return null
     const doCopy = async () => {
       try {
         await copyImageToClipboard(file)
         setCopied('已复制图片')
         setTimeout(() => setCopied(''), 2200)
       } catch (e) {
         setCopied(String((e && e.message) || '复制失败'))
         setTimeout(() => setCopied(''), 2800)
       }
     }
     return h('div', { className: '__dk_light', onClick: onClose }, [
       isImage(file)
         ? h('img', { key: 'i', className: '__dk_lightimg', src: fileUrl(file.id), alt: file.name, loading: 'lazy', decoding: 'async', onClick: (e) => e.stopPropagation() })
         : h('div', { key: 't', className: '__dk_lightfile', onClick: (e) => e.stopPropagation() }, [
           h('div', { key: 'e', className: '__dk_fext' }, extOf(file.name)),
           h('div', { key: 'n', className: '__dk_note' }, file.name + ' · ' + fmtSize(file.size)),
         ]),
       h('div', { key: 'b', className: '__dk_lightbar', onClick: (e) => e.stopPropagation() }, [
         h('span', { key: 'h', className: '__dk_lighthint' }, file.name + ' · ' + fmtSize(file.size) + (file.w ? ' · ' + file.w + '×' + file.h : '')),
         isImage(file)
           ? h('button', { key: 'cp', type: 'button', className: '__dk_btn', onClick: doCopy }, copied || '复制图片')
           : null,
         h('a', { key: 'd', className: '__dk_btn', href: fileUrl(file.id), download: file.name }, '下载'),
         h('button', { key: 'c', className: '__dk_btn', onClick: onClose }, '关闭'),
       ]),
     ])
   }

   // 同一个服务常有两个名字:中文习惯叫「脸书」,条目里却写着 Facebook。
   // 只做字面匹配会出现「明明存过却搜不到」,所以给常见服务补一组别名。
   // 只用于搜索,不改任何落库内容;别名太短(如 x)不参与包含匹配,避免满屏误中。
   const SEARCH_ALIASES = [
     ['facebook', '脸书', 'fb', 'meta'],
     ['instagram', 'ins', 'ig', '图享'],
     ['wechat', '微信', 'weixin'],
     ['qq', '腾讯qq'],
     ['taobao', '淘宝'],
     ['alipay', '支付宝'],
     ['google', '谷歌', 'gmail', '谷歌邮箱'],
     ['apple', '苹果', 'icloud'],
     ['github'],
     ['twitter', '推特'],
     ['youtube', '油管', '谷歌视频'],
     ['netflix', '奈飞'],
     ['telegram', '电报', 'tg'],
     ['whatsapp', '瓦次艾普'],
     ['steam', '蒸汽平台'],
     ['microsoft', '微软', 'outlook'],
     ['amazon', '亚马逊'],
     ['pixel', '像素', '像素化', '16bit', '8bit'],
     ['poster', '海报', '排版', '平面'],
     ['portrait', '立绘', '人像', '角色'],
     ['midjourney', 'mj'],
     ['novelai', 'nai'],
     ['upscale', '高清', '重绘', '修图'],
   ]

   /** 关键词 → 匹配词集合(原词 + 去掉空格/符号 + 同组别名)。 */
   function searchVariants(query) {
     const raw = String(query || '').trim().toLowerCase()
     if (!raw) return []
     const flat = raw.replace(/[\s\-_./]+/g, '')
     const out = new Set([raw, flat].filter(Boolean))
     for (const group of SEARCH_ALIASES) {
       const hit = group.some((a) => (a.length >= 2 ? raw.includes(a) || flat.includes(a) : raw === a))
       if (!hit) continue
       for (const a of group) if (a.length >= 2) out.add(a)
     }
     return [...out]
   }

   /** 一段文字是否命中任一匹配词;连空格/符号一起忽略。 */
   function searchMatch(text, variants) {
     const hay = String(text || '').toLowerCase()
     if (!hay) return false
     const flat = hay.replace(/[\s\-_./]+/g, '')
     return variants.some((v) => hay.includes(v) || flat.includes(v))
   }

   /** 命中词附近的一小段,给快搜结果做确认用。 */
   function searchSnippet(text, variants) {
     const src = String(text || '')
     const low = src.toLowerCase()
     let at = -1
     for (const v of variants) {
       const i = low.indexOf(v)
       if (i >= 0 && (at < 0 || i < at)) at = i
     }
     if (at < 0) return src.slice(0, 80)
     return (at > 24 ? '…' : '') + src.slice(Math.max(0, at - 24), at + 56) + '…'
   }

   /**
    * 在内存快照里一次搜五类。只回定位与短摘要,不拼第二份正文;
    * 保险库仍只搜标题(内容加密,快搜不碰)。
    */
   function searchSnapshot(state, query) {
     const variants = searchVariants(query)
     const empty = { query: String(query || '').trim(), variants, hits: [], total: 0 }
     if (!variants.length || !state) return empty
     const hits = []
     const add = (kind, id, title, where, extra) => hits.push({
       kind, id, title: String(title || '').slice(0, 200), where,
       updatedAt: (extra && extra.updatedAt) || 0, ...(extra || {}),
     })
     for (const n of state.notes || []) {
       if ((n.deletedAt || 0) > 0) continue
       const where = []
       if (searchMatch(n.text, variants)) where.push('正文')
       if ((n.tags || []).some((t) => searchMatch(t, variants))) where.push('标签')
       if (where.length) add('note', n.id, n.text || '（图片）', where.join('/'), { updatedAt: n.updatedAt, snippet: searchSnippet(n.text, variants) })
     }
     for (const r of state.reminders || []) {
       if ((r.deletedAt || 0) > 0) continue
       const where = []
       if (searchMatch(r.title, variants)) where.push('标题')
       if (searchMatch(r.note, variants)) where.push('备注')
       if (where.length) add('reminder', r.id, r.title || '提醒', where.join('/'), { updatedAt: r.updatedAt })
     }
     for (const l of state.links || []) {
       if ((l.deletedAt || 0) > 0) continue
       const where = []
       if (searchMatch(l.title, variants)) where.push('标题')
       if (searchMatch(l.url, variants)) where.push('网址')
       if (searchMatch(l.note, variants)) where.push('备注')
       if (searchMatch(l.group, variants)) where.push('分类')
       if (where.length) add('link', l.id, l.title || l.url, where.join('/'), { updatedAt: l.updatedAt })
     }
     for (const f of state.files || []) {
       if (f.secret || !searchMatch(f.name, variants)) continue
       add('file', f.id, f.name, '文件名', { updatedAt: f.createdAt, ownerKind: f.kind, ownerId: f.ownerId })
     }
     for (const s of state.secrets || []) {
       const where = []
       if (searchMatch(s.title, variants)) where.push('标题')
       if (searchMatch(s.collection, variants)) where.push('合集')
       if (where.length) add('secret', s.id, s.title, where.join('/'), { updatedAt: s.updatedAt || s.createdAt })
     }
     for (const p of state.prompts || []) {
       if ((p.deletedAt || 0) > 0) continue
       const where = []
       if (searchMatch(p.title, variants)) where.push('标题')
       if (searchMatch(p.summary, variants)) where.push('用途')
       if (searchMatch(p.category, variants)) where.push('分类')
       if (searchMatch(p.model, variants)) where.push('模型')
       if (searchMatch(p.prompt, variants)) where.push('提示词')
       if ((p.tags || []).some((t) => searchMatch(t, variants))) where.push('标签')
       if (where.length) add('prompt', p.id, p.title, where.join('/'), { updatedAt: p.updatedAt || p.createdAt, snippet: p.summary || p.prompt.slice(0, 72) })
     }
     for (const ap of state.apiProviders || []) {
       const where = []
       if (searchMatch(ap.name, variants)) where.push('平台')
       if (searchMatch(ap.note, variants)) where.push('备注')
       if ((ap.endpoints || []).some((e) => searchMatch(e.baseUrl, variants) || searchMatch(e.label, variants) || searchMatch(e.protocol, variants))) where.push('Base URL')
       if ((ap.keys || []).some((k) => searchMatch(k.name, variants) || searchMatch(k.category, variants) || searchMatch(k.note, variants))) where.push('密钥')
       const hitModels = []
       for (const k of ap.keys || []) {
         const allM = [...(k.favoriteModels || []), ...(k.customModels || []), ...((k.probe && Array.isArray(k.probe.models)) ? k.probe.models : [])]
         for (const m of allM) {
           if (searchMatch(m, variants) && !hitModels.includes(m)) hitModels.push(m)
           if (hitModels.length >= 4) break
         }
       }
       if (hitModels.length) where.push('模型')
       if (where.length) {
         const baseSnip = ap.endpoints && ap.endpoints[0] ? ap.endpoints[0].baseUrl : ''
         add('apikey', ap.id, ap.name, where.join('/'), {
           updatedAt: ap.updatedAt || ap.createdAt,
           snippet: hitModels.length ? ('模型: ' + hitModels.join(', ')) : baseSnip,
         })
       }
     }
     const order = { apikey: 0, prompt: 1, note: 2, secret: 3, reminder: 4, link: 5, file: 6 }
     hits.sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || (b.updatedAt || 0) - (a.updatedAt || 0))
     return { query: String(query || '').trim(), variants, hits, total: hits.length }
   }

   const weekText = (days) => (Array.isArray(days) && days.length ? '周' + days.map((d) => WEEK[d]).join('、周') : '每天')
   /** 2026-11-16 → 11月16日 周日(侧栏头部用)。拿不到就返回空串。 */
   const fmtDay = (ymd) => {
     if (typeof ymd !== 'string') return ''
     const parts = ymd.split('-').map(Number)
     if (parts.length !== 3 || !parts[0]) return ''
     const d = new Date(parts[0], parts[1] - 1, parts[2])
     if (isNaN(d.getTime())) return ''
     return (parts[1]) + '月' + parts[2] + '日 周' + WEEK[d.getDay()]
   }

   const copy = (t) => { try { navigator.clipboard.writeText(String(t)); return true } catch { return false } }

   // ---------------------------------------------------------------- 浮标位置
   /** 视口尺寸;非浏览器环境(SSR 测试)给保守默认值。 */
   function viewport() {
     // visualViewport 才是「用户真正看得见的那块」(手机软键盘、浏览器缩放都会改它)
     const vv = typeof window !== 'undefined' ? window.visualViewport : null
     const w = (vv && vv.width) || (typeof window !== 'undefined' && window.innerWidth) || 1280
     const h = (vv && vv.height) || (typeof window !== 'undefined' && window.innerHeight) || 800
     return { w, h }
   }
   /** 约束在视口内,别拖出屏幕外找不回来。 */
   function clampFab(x, y, vw, vh) {
     const mx = Math.max(4, vw - FAB_SIZE - 4)
     const my = Math.max(4, vh - FAB_SIZE - 4)
     return { x: Math.min(Math.max(4, x), mx), y: Math.min(Math.max(4, y), my) }
   }
   /** 松手贴边:以半屏为界吸左或吸右,垂直位置不动。 */
   function snapFab(pos, vw, vh) {
     const c = clampFab(pos.x, pos.y, vw, vh)
     const left = c.x + FAB_SIZE / 2 < vw / 2
     return {
       x: left ? FAB_PAD : Math.max(FAB_PAD, vw - FAB_SIZE - FAB_PAD),
       y: c.y,
       side: left ? 'left' : 'right',
     }
   }
   /** 没存过位置时的默认点:右下角。 */
   function defaultFab() {
     const v = viewport()
     return {
       x: Math.max(FAB_PAD, v.w - FAB_SIZE - FAB_PAD),
       y: Math.max(FAB_PAD, v.h - FAB_SIZE - FAB_PAD),
       side: 'right',
     }
   }
   function loadFab(vw, vh) {
     try {
       const raw = JSON.parse(window.localStorage.getItem(LS_FAB) || 'null')
       if (raw && Number.isFinite(raw.x) && Number.isFinite(raw.y)) return clampFab(raw.x, raw.y, vw, vh)
     } catch { /* 存档坏了就当没存过 */ }
     return null
   }
   // ---------------------------------------------------------------- 面板定位
   /**
    * 面板摆哪:一律按**实测**的浮标矩形和视口算,算完再夹进屏幕。
    *
    * 之前踩过的坑:面板是浮标那个 46px 小盒子的绝对定位子元素,一旦宿主把浮层
    * 容器加了 transform / 缩放 / 滚动,「相对谁定位」就跟视口对不上了,表现就是
    * 点开直接甩到屏幕外。现在改成:
    *   1) 优先朝空间大的那一侧开(上下比大小);
    *   2) 横向贴着浮标那一侧展开;
    *   3) 最后不管算出什么,都夹进 [pad, 视口-pad-尺寸] —— 永远不会出屏。
    * @returns {{left:number, top:number, width:number, height:number}}
    */
   function layoutPanel(rect, vw, vh) {
     const pad = 8
     const gap = 10
     const W = Math.max(200, Math.min(344, vw - pad * 2))
     const below = vh - rect.bottom - gap - pad
     const above = rect.top - gap - pad
     const openBelow = below >= above
     const space = Math.max(openBelow ? below : above, 0)
     // 空间够就按内容开,不够就矮一点;连 200 都不到就让它尽量占满,靠夹取兜底
     const H = Math.min(660, vh - pad * 2, Math.max(200, space))
     let y = openBelow ? rect.bottom + gap : rect.top - gap - H
     y = Math.max(pad, Math.min(y, vh - pad - H))
     const fabMid = (rect.left + rect.right) / 2
     let x = fabMid < vw / 2 ? rect.left : rect.right - W
     x = Math.max(pad, Math.min(x, vw - pad - W))
     return { left: Math.round(x), top: Math.round(y), width: Math.round(W), height: Math.round(H) }
   }

   /**
    * 把「屏幕坐标」换算成「宿主给的坐标系里的坐标」。
    *
    * 宿主的浮层容器一旦有 transform / zoom / 缩放,position:fixed 就不再对着视口,
    * 而是对着那个祖先 —— 这正是面板被甩出屏幕的原因。偏移量不用猜:
    * 浮标是我们自己按 (fab.x, fab.y) 摆的,量回来的真实矩形减掉它,差值就是那个祖先的偏移。
    */
   function originOf(rect, pos) {
     const none = { ox: 0, oy: 0, s: 1 }
     if (!rect || !pos) return none
     // 缩放也要算:祖先有 scale 时,fixed 子元素的 left/top 会被按比例缩放
     const w = rect.right - rect.left
     const s = w > 0 ? w / FAB_SIZE : 1
     const scale = Number.isFinite(s) && s > 0.2 && s < 5 ? s : 1
     // 先扣掉缩放再比位移量,得到祖先的原点
     const ox = rect.left - pos.x * scale
     const oy = rect.top - pos.y * scale
     if (!Number.isFinite(ox) || !Number.isFinite(oy)) return none
     if (Math.abs(ox) > 2000 || Math.abs(oy) > 2000) return none
     return { ox, oy, s: scale }
   }
   /**
    * 第三层防线:拿面板**自己**的真实矩形跟视口对一次,算出要挪多少才不出屏。
    * 纯函数,好测;主流程拿到 dx/dy 直接 translate。
    * @returns {{dx:number, dy:number}} 0,0 表示已经在屏幕内
    */
   function nudgeIntoView(rect, vw, vh, pad) {
     const p = pad == null ? 8 : pad
     let dx = 0
     let dy = 0
     if (rect.right > vw - p) dx = vw - p - rect.right
     if (rect.left + dx < p) dx = p - rect.left
     if (rect.bottom > vh - p) dy = vh - p - rect.bottom
     if (rect.top + dy < p) dy = p - rect.top
     return { dx, dy }
   }

   /** 视口坐标 → 祖先坐标系坐标(originOf 的逆运算)。 */
   function toLocal(box, origin) {
     const s = origin && origin.s ? origin.s : 1
     const ox = origin ? origin.ox : 0
     const oy = origin ? origin.oy : 0
     return {
       left: (box.left - ox) / s,
       top: (box.top - oy) / s,
       width: box.width / s,
       height: box.height / s,
     }
   }
   /** 浮标状态位 → 近似矩形(还没量到真实 DOM 时用,比如首帧/SSR)。 */
   function fabRectOf(pos) {
     return { left: pos.x, top: pos.y, right: pos.x + FAB_SIZE, bottom: pos.y + FAB_SIZE }
   }
   function saveFab(pos) {
     try {
       window.localStorage.setItem(LS_FAB, JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) }))
     } catch { /* 隐私模式写不进去也不影响本次使用 */ }
   }

   function reminderMeta(r) {
     let base
     if (r.lunar) base = '农历每年 ' + r.lunar.month + '月' + r.lunar.day + '日 ' + r.time
     else if (r.annual) base = '公历每年 ' + r.annual + ' ' + r.time
     else if (Number.isFinite(r.monthly)) base = '每月 ' + r.monthly + ' 号 ' + r.time
     else if (r.date) base = r.date + ' ' + r.time
     else base = weekText(r.weekdays) + ' ' + r.time
     if (r.status === 'paused') return base + ' · 已暂停'
     // 一次性提醒过了那天就不该再装成「进行中」:列表里明说已过期
     if (r.status === 'expired') return base + ' · 已过期'
     // 点过「知道了」:今天这条已经处理过,别一直挂着「到点了」
     if (r.status === 'silenced') {
       // 刚登记就发现今天的点已过(下午登记「每天 7:50 吃药」):说清楚从明天开始,别让人以为今天还得补
       return base + (r.startTomorrow ? ' · 今天的点已过,明天开始' : ' · 今天不再提醒')
     }
     if (r.done) return base + ' · 今天已完成'
     if (r.status === 'pending') return base + ' · 到点了'
     if (r.status === 'upcoming') return base + (r.occurrenceAt ? ' · ' + fmtClock(r.occurrenceAt - (r.leadMin || 0) * 60000) + ' 提醒' : '')
     // 「今天不用」放在「接下来」里会读着别扭:直接说下次哪天
     if (r.status === 'not-today') {
       // occurrenceAt 是时间戳,fmtDay 吃 YYYY-MM-DD
       const d = r.occurrenceAt ? new Date(r.occurrenceAt) : null
       const ymd = d && !isNaN(d.getTime())
         ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
         : ''
       return base + (ymd ? ' · 下次 ' + fmtDay(ymd) : ' · 今天不用')
     }
     return base
   }

   // ---------------------------------------------------------------- 一句话
   const CAPTURE_MAX_H = 168   // 约 7 行,再多就自己滚

   // 存完那条提示要让人一眼看清「进了哪个栏位」,而不只是「已保存」。
   const CAPTURE_LABEL = { note: '便签', reminder: '提醒', link: '网页', secret: '保险库', multi: '提醒' }
   const CAPTURE_MODES = [
     ['', '自动'],
     ['note', '便签'],
     ['reminder', '提醒'],
     ['link', '网页'],
     ['secret', '保险库'],
   ]
   // 回执里的「去看看」:存完不再自己跳页(连记三件事就不用跑三次首页),要去再点。
   const CAPTURE_PAGE = { note: 'notes', reminder: 'reminders', link: 'links', secret: 'vault', multi: 'reminders' }

   /** 输入框实时意图预判(轻量镜像后端 capture.js,只用于给用户看「即将归入哪一类」)。 */
   function previewCaptureKind(raw) {
     const text = String(raw || '').trim()
     if (!text) return null
     const hasUrl = /https?:\/\/[^\s"'<>]+/i.test(text)
       || /^(?:收藏|存(?:一下|个|网页)?|书签|网址|链接)[:：\s]+[^\s]+\.[a-z]{2,}/i.test(text)
       || /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?$/i.test(text)
     const hasSecretWord = /(?:密码|口令|密钥|秘钥|api[\s_-]?key|token|验证码|恢复码|备用码|辅助邮箱|2fa|totp|otp|pin码|卡密|\bsk-[a-z0-9]{10,}|\bghp_[a-z0-9]{10,})/i.test(text)
     const hasDelimSecret = text.split(/\r?\n/).some((line) => {
       const l = line.trim()
       if (!l || /以实际|自动发货|格式如下|卡密为准/.test(l)) return false
       const parts = l.split(/\s*(?:----+|---|\||\t)\s*/).filter(Boolean)
       return parts.length >= 2 && (parts.length >= 3 || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(parts[0]))
     })
     const hasCredPair = /(?:账号|账户|用户名|邮箱|login|user(?:name)?|email)\s*[:：=]?\s*\S+/i.test(text)
       && /(?:密码|口令|pass(?:word)?|pwd)\s*[:：=]?\s*\S+/i.test(text)
     if (hasSecretWord || hasDelimSecret || hasCredPair) {
       return { kind: 'secret', hint: hasDelimSecret ? '识别到分栏账号/卡密,自动拆字段加密' : '本地加密存入保险库' }
     }
     if (hasUrl && !/(?:每天|每周|每月|每年|提醒|点|分钟后|小时后|明天|后天|下周)/.test(text.split(/https?:\/\//i)[0])) {
       return { kind: 'link', hint: '自动按用途归类到网页收藏' }
     }
     if (/(?:提醒我|别忘了|记得|每天|每周|每月|每年|周[一二三四五六日天]|星期[一二三四五六日天]|农历|阴历|生日|\d+\s*(?:分钟|小时|天)后|(?:\d{1,2})[:：点](?:\d{1,2}|半)?|(?:明天|后天|大后天|今晚|今早|下周|下个月))/.test(text)) {
       return { kind: 'reminder', hint: '按时间生成定时提醒' }
     }
     return { kind: 'note', hint: '记进随手便签' }
   }

   function captureToast(r) {
     const parsed = (r && r.parsed) || {}
     const kind = parsed.kind || 'note'
     const item = r && r.item
     const label = CAPTURE_LABEL[kind] || '随手台'
     let title = ''
     if (Array.isArray(item)) title = item.length + ' 条提醒'
     else if (item) {
       title = kind === 'note'
         ? String(item.text || '').split('\n')[0].trim().slice(0, 44)
         : String(item.title || '').trim()
     }
     if (!title) title = kind === 'note' ? '图片便签' : label
     let detail = String((r && r.reply) || '已保存')
     // 标题已经在上面大字显示了,详情里别原样再抄一遍
     if (title && detail.includes(title)) {
       detail = detail.replace(title, '').replace(/^[^:：]*[:：]\s*/, '').replace(/^[·,，;；\s]+/, '').trim()
     }
     if (!detail) detail = kind === 'note' ? '已收进便签' : '已保存'
     return {
       label, title, detail,
       tone: kind === 'multi' ? 'reminder' : kind,
       goPage: CAPTURE_PAGE[kind] || '',
     }
   }

   /** 一句话输入:多行自适应 + 实时意图预览 + 一键切换分类 + 直接附图。 */
   function CaptureBar({ run, onDone, onFail, notify, seed, onSeedUsed }) {
     const [text, setText] = useState(seed || '')
     const [busy, setBusy] = useState(false)
     const [busyFile, setBusyFile] = useState(false)
     const [focused, setFocused] = useState(false)
     const [lastText, setLastText] = useState('')
     const [forceKind, setForceKind] = useState('')
     const [draftFiles, setDraftFiles] = useState([])
     const [dropOver, setDropOver] = useState(false)
     const [viewing, setViewing] = useState(null)
     const ref = useRef(null)
     const filePicker = useRef(null)
     // 中文/日文输入法正在选词时按 Enter 只是「确认候选词」,不是「发送」。
     // 不看这两个标记的话,打「明天」会被直接提交成半句话 —— 中文环境下最疼的一个坑。
     const composing = useRef(false)
     const say = (msg) => { if (notify) notify(msg) }

     const preview = text.trim() ? previewCaptureKind(text) : (draftFiles.length ? { kind: 'note', hint: '带附件存入随手便签' } : null)
     const effectiveKind = forceKind || (preview ? preview.kind : '')

     // textarea 不会自己长高,每次内容变化按 scrollHeight 重算
     const resize = useCallback(() => {
       const el = ref.current
       if (!el) return
       el.style.height = 'auto'
       const h2 = Math.min(el.scrollHeight, CAPTURE_MAX_H)
       el.style.height = h2 + 'px'
       el.style.overflowY = el.scrollHeight > CAPTURE_MAX_H ? 'auto' : 'hidden'
     }, [])
     useEffect(() => { resize() }, [text, resize])
     // 撤销「存错类别」时把原话塞回输入框,接着改说法重说一遍
     useEffect(() => {
       if (!seed) return
       setText(seed)
       if (onSeedUsed) onSeedUsed()
       if (ref.current) { try { ref.current.focus() } catch { /* 老浏览器 */ } }
     }, [seed, onSeedUsed])

     const addFiles = async (list) => {
       const picked = Array.from(list || []).slice(0, 8)
       if (!picked.length) return
       const asSecret = effectiveKind === 'secret'
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, pickFileName(f), { secret: asSecret })))
         setDraftFiles((cur) => [...cur, ...metas].slice(0, 12))
       } catch (e) {
         say('附件没传上去:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }
     const addPaste = async (src) => {
       if (!src) return
       if (src.files) return addFiles(src.files)
       if (src.localPath) { say(LOCAL_PASTE_TIP); return }
       const asSecret = effectiveKind === 'secret'
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file), { secret: asSecret })
         } else if (src.url) {
           meta = await uploadFromUrl(src.url, { secret: asSecret })
         }
         if (meta) setDraftFiles((cur) => [...cur, meta].slice(0, 12))
       } catch (e) {
         say('图片没贴进来:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }
     const dropDraftFile = (f) => {
       setDraftFiles((cur) => cur.filter((x) => x.id !== f.id))
       if (f && f.id) run('file.delete', { id: f.id })
     }

     const submit = async () => {
       const v = text.trim()
       if ((!v && !draftFiles.length) || busy || busyFile) return
       setBusy(true)
       try {
         const payload = { text: v }
         if (forceKind) payload.forceKind = forceKind
         if (draftFiles.length) payload.files = draftFiles.map((f) => f.id)
         const body = await run('capture', payload)
         if (body && body.result) {
           if (v) setLastText(v)
           setText('')
           setDraftFiles([])
           setForceKind('')
           if (onDone) onDone(body.result)
         } else if (onFail) onFail()
       } finally { setBusy(false); if (ref.current) ref.current.focus() }
     }

     const canSubmit = !busy && !busyFile && (!!text.trim() || draftFiles.length > 0)
     const shownFiles = busyFile
       ? draftFiles.concat([{ id: '__dk_busy_file', name: '上传中…', uploading: true }])
       : draftFiles

     return h('div', {
       className: '__dk_capwrap',
       onPaste: (e) => {
         const src = clipboardImage(e.clipboardData)
         if (!src) return
         e.preventDefault(); e.stopPropagation()
         addPaste(src)
       },
       onDragOver: (e) => {
         if (!filesFromDataTransfer(e.dataTransfer).length) return
         e.preventDefault(); e.stopPropagation()
         if (!dropOver) setDropOver(true)
       },
       onDragLeave: (e) => {
         if (dropOver && !e.currentTarget.contains(e.relatedTarget)) setDropOver(false)
       },
       onDrop: (e) => {
         const files = filesFromDataTransfer(e.dataTransfer)
         setDropOver(false)
         if (!files.length) return
         e.preventDefault(); e.stopPropagation()
         addFiles(files)
       },
     }, [
       h(Lightbox, { key: 'light', file: viewing, onClose: () => setViewing(null), notify }),
       h('input', {
         key: 'fi', ref: filePicker, type: 'file', multiple: true, style: { display: 'none' },
         onChange: (e) => { addFiles(e.target.files); e.target.value = '' },
       }),
       (text.trim() || draftFiles.length || forceKind)
         ? h('div', { key: 'tray', className: '__dk_cap_tray' + (effectiveKind === 'secret' ? ' __dk_cap_tray--secret' : '') }, [
           h('span', { key: 'l', className: '__dk_cap_intent' }, [
             effectiveKind === 'secret' ? h(Ico, { key: 'lk', name: 'lock', size: 12 }) : null,
             (forceKind ? '指定存入 · ' : '识别为 · ')
             + (CAPTURE_LABEL[effectiveKind] || '便签')
             + (!forceKind && preview && preview.hint ? ' · ' + preview.hint : ''),
           ]),
           h('div', { key: 'm', className: '__dk_cap_modes' }, CAPTURE_MODES.map(([k, label]) =>
             h('button', {
               key: k || 'auto', type: 'button',
               className: '__dk_cap_mode' + (forceKind === k ? ' on' : ''),
               onMouseDown: (e) => e.preventDefault(),
               onClick: () => setForceKind(k),
             }, label))),
         ])
         : null,
       h('div', { key: 'bar', className: '__dk_capture' + (dropOver ? ' __dk_drop_on' : '') }, [
         h('textarea', {
           key: 'i', ref: ref, rows: 1, className: '__dk_input __dk_grow', autoFocus: true,
           // 一行放得下才读得完:示例保持简洁,快捷键说明在聚焦时浮现
           placeholder: '记件事、设提醒或存网址…',
           title: '说人话就行,比如「明天10点交电费」「每天7:50吃药」「把这段存起来」;Shift+Enter 换行;可直接粘贴截图',
           value: text,
           onFocus: () => setFocused(true),
           onBlur: () => setFocused(false),
           onChange: (e) => setText(e.target.value),
           onCompositionStart: () => { composing.current = true },
           onCompositionEnd: () => { composing.current = false },
           onKeyDown: (e) => {
             if (e.key === 'ArrowUp' && !text && lastText) {
               e.preventDefault()
               setText(lastText)
               return
             }
             if (e.key !== 'Enter') return
             // 输入法选词中:交给输入法,别抢
             if (composing.current || (e.nativeEvent && e.nativeEvent.isComposing) || e.keyCode === 229) return
             // Shift/Ctrl + Enter 换行
             if (e.shiftKey || e.ctrlKey || e.metaKey) return
             e.preventDefault()
             submit()
           },
         }),
         h('button', {
           key: 'af', type: 'button', className: '__dk_cap_attach',
           title: '添加图片或文件(也支持直接粘贴截图 / 拖入)', 'aria-label': '添加附件',
           disabled: busyFile,
           onMouseDown: (e) => e.preventDefault(),
           onClick: () => filePicker.current && filePicker.current.click(),
         }, h(Ico, { name: 'image', size: 15 })),
         h('button', { key: 'b', className: '__dk_send', title: '存 (Enter)', 'aria-label': '发送保存', disabled: !canSubmit, onClick: submit }, h(Ico, { name: 'send', size: 16 })),
       ]),
       shownFiles.length
         ? h('div', { key: 'df', className: '__dk_cap_files' }, [
           h(FileGrid, {
             key: 'g', files: shownFiles,
             onRemove: (f) => { if (!f.uploading) dropDraftFile(f) },
             onOpen: (f) => { if (!f.uploading) setViewing(f) },
           }),
         ])
         : null,
       !(text.trim() || draftFiles.length || forceKind) && focused
         ? h('div', { key: 'hint', className: '__dk_cap_hint' }, 'Enter 存 · Shift+Enter 换行 · Ctrl+V 贴图配文' + (!text && lastText ? ' · ↑ 召回上一条' : ''))
         : null,
     ])
   }

   // ---------------------------------------------------------------- 反馈条
   /**
    * 统一反馈条:一句结果 + 一个「撤销」(可选)。
    * 人改错东西的第一反应是「刚才那下能撤吗」,而不是去垃圾箱里翻。
    */
   // 自动分类分错了,一条记录换到别的分类
   const MOVE_TARGETS = {
     note: [['link', '网页'], ['secret', '保险库'], ['reminder', '提醒']],
     link: [['note', '便签'], ['secret', '保险库'], ['reminder', '提醒']],
     secret: [['link', '网页'], ['note', '便签']],
     reminder: [['note', '便签'], ['link', '网页']],
   }

   /**
    * 「分错了?转存到:网页 / 便签 / 保险库」。
    * 便签/网页/提醒转走后原条目进垃圾箱;保险库带密码时会被拦下(明文存不得)。
    */
   function MoveChips({ kind, id, run, notify, label }) {
     const targets = MOVE_TARGETS[kind] || []
     // 连点两下只发一次请求:第二下在飞的时候直接忽略(服务端也会按重复转存去重)。
     const busy = useRef(false)
     if (!targets.length) return null
     return h('div', { className: '__dk_groupchips __dk_movechips' }, [
       h('span', { key: 'l', className: '__dk_hint' }, label || '转存到'),
       ...targets.map(([to, name]) => h('button', {
         key: to, className: '__dk_chip',
         onClick: async () => {
           if (busy.current) return
           busy.current = true
           try {
             const body = await run('item.convert', { kind, id, to })
             if (!body || body.ok === false) return
             const text = (body.result && body.result.reply) || ('已转到' + name)
             // 成功必须给回执,并把「分错了?」这排按钮换掉:转都转完了,再点只会重复录入
             if (notify) notify(text, null, null, { label: '转存成功', goPage: CAPTURE_PAGE[to] || '', tone: 'ok' })
           } finally { busy.current = false }
         },
       }, name)),
     ])
   }

   function ReplyBar({ reply, run, onClear, onSay, onGo }) {
     if (!reply) return null
     const text = typeof reply === 'string' ? reply : reply.text
     const undo = reply && typeof reply === 'object' ? reply.undo : null
     const move = reply && typeof reply === 'object' ? reply.move : null
     const goPage = reply && typeof reply === 'object' ? reply.goPage : ''
     const label = reply && typeof reply === 'object' ? reply.label : ''
     const title = reply && typeof reply === 'object' ? reply.title : ''
     const tone = (reply && typeof reply === 'object' && reply.tone) || 'ok'
     const life = reply && reply.life ? (reply.life / 1000) + 's' : '4.2s'
     return h('div', {
       className: '__dk_toast __dk_toast--' + tone + (reply && reply.leaving ? ' __dk_toast--out' : ''),
       role: 'status', 'aria-live': 'polite',
     }, [
       h('div', { key: 'ic', className: '__dk_toasticon' }, h(Ico, { name: tone === 'err' ? 'alertCircle' : 'check', size: 15 })),
       h('div', { key: 'm', className: '__dk_toastmain' }, [
         h('div', { key: 'h', className: '__dk_toasthead' }, [
           label ? h('span', { key: 'b', className: '__dk_toastbadge' }, label) : null,
           h('span', { key: 's', className: '__dk_toaststatus' }, tone === 'err' ? '保存失败' : '已保存'),
         ]),
         title ? h('div', { key: 't', className: '__dk_toasttitle' }, title) : null,
         text ? h('div', { key: 'd', className: '__dk_toasttext __dk_replytext' }, text) : null,
         move ? h('div', { key: 'mv', className: '__dk_toastmove' },
           h(MoveChips, { kind: move.kind, id: move.id, run, notify: onSay, label: '分错了?转存到' })) : null,
         undo ? h('div', { key: 'a', className: '__dk_toastacts' }, [
           // 存完默认留在原地:要去对应分类看,点这里。
           goPage && onGo ? h('button', {
             key: 'g', className: '__dk_replybtn __dk_replybtn--go',
             onClick: () => { onGo(goPage); if (onClear) onClear() },
           }, '去看看') : null,
           h('button', {
             key: 'u', className: '__dk_replybtn', title: '撤销刚才那一步',
             onClick: async () => {
               const body = await run(undo.action, undo.payload)
               // 撤销失败就别关回执:关掉之后人以为撤了,东西其实还在
               if (!writeOk(body)) { if (onSay) onSay('撤销没成功,内容还在'); return }
               if (typeof undo.after === 'function') undo.after()
               if (onClear) onClear()
             },
           }, '撤销'),
         ]) : (goPage && onGo ? h('div', { key: 'a', className: '__dk_toastacts' }, [
           h('button', {
             key: 'g', className: '__dk_replybtn __dk_replybtn--go',
             onClick: () => { onGo(goPage); if (onClear) onClear() },
           }, '去看看'),
         ]) : null),
       ]),
       h('button', {
         key: 'x', className: '__dk_toastx', title: '关闭', 'aria-label': '关闭提示',
         onClick: () => { if (onClear) onClear() },
       }, h(Ico, { name: 'x', size: 14 })),
       h('i', { key: 'life', className: '__dk_toastlife', style: { '--dk-toast-life': life } }),
     ])
   }

   /** 回执下的第二行:存错分类了,直接挪。 */
   function ReplyMove({ reply, run, onSay }) {
     const move = reply && typeof reply === 'object' ? reply.move : null
     if (!move || !move.id) return null
     return h(MoveChips, { kind: move.kind, id: move.id, run, notify: onSay, label: '分错了?转存到' })
   }

   // ---------------------------------------------------------------- 快搜
   /**
    * 首页的一句话查找入口。
    *
    * 真实场景:只记得「脸书」,忘了账号存在保险库还是便签。
    * 这里一次搜五类(便签正文/提醒/网页/附件名/保险库标题),
    * 中英别名互通;点结果直接跳到对应页面,保险库那条会自动展开。
    */
   function QuickFind({ state, run, onGo }) {
     const [q, setQ] = useState('')
     const [deep, setDeep] = useState({ q: '', hits: [], done: false })
     const [busy, setBusy] = useState(false)
     // 「显示全部 N 条」:搜索结果默认只给 5 条,以前只剩一句「再输入一个字缩小范围」
     const [allFor, setAllFor] = useState('')
     const [activeIdx, setActiveIdx] = useState(0)
     const found = q.trim() ? searchSnapshot(state, q) : null
     const showAll = !!q.trim() && allFor === q.trim()
     const hits = found ? found.hits.slice(0, showAll ? 100 : 5) : []
     const deepHits = found && deep.q === q.trim() ? deep.hits : []
     const deepDone = found && deep.q === q.trim() && deep.done
     const known = new Set((found ? found.hits : []).map((h) => h.kind + ':' + h.id))
     const extra = deepHits.filter((h) => !known.has(h.kind + ':' + h.id)).slice(0, showAll ? 100 : 3)
     const rows = hits.concat(extra)
     const clampedIdx = rows.length ? Math.min(Math.max(0, activeIdx), rows.length - 1) : 0
     const hasSecretHit = found ? found.hits.some((h) => h.kind === 'secret') : false
     const KIND = { apikey: 'API 密钥', prompt: '跑图', note: '便签', secret: '保险库', reminder: '提醒', link: '网页', file: '附件' }
     const deepFind = async () => {
       const query = q.trim()
       if (!query || busy) return
       setBusy(true)
       try {
         const body = await run('search.all', { query, deepVault: true })
         if (!body) return
         const list = body && body.result && Array.isArray(body.result.hits) ? body.result.hits : []
         setDeep({ q: query, hits: list.filter((h) => h.kind === 'secret'), done: true })
       } finally { setBusy(false) }
     }
     const openHit = (hit) => {
       if (!onGo) return
       if (hit.kind === 'apikey') onGo('apikeys', { providerId: hit.id, query: q.trim() })
       else if (hit.kind === 'prompt') onGo('prompts', { promptId: hit.id, query: q.trim() })
       else if (hit.kind === 'secret') onGo('vault', { secretId: hit.id })
       else if (hit.kind === 'note' || hit.kind === 'file') onGo('notes', { query: q.trim() })
       else if (hit.kind === 'reminder') onGo('reminders', { query: q.trim() })
       else onGo('links', { query: q.trim() })
     }
     return h('div', { className: '__dk_qf' }, [
       h('div', { key: 'bar', className: '__dk_qfbar' }, [
         h(Ico, { key: 'i', name: 'search', size: 15, className: '__dk_qfico' }),
         h('input', {
           key: 'q', className: '__dk_qfinput', type: 'search', value: q,
           placeholder: '找账号、便签、网页…',
           'aria-label': '全库快速查找',
           onChange: (e) => { setQ(e.target.value); setAllFor(''); setActiveIdx(0) },
           onKeyDown: (e) => {
             if (e.key === 'Escape') { e.stopPropagation(); setQ(''); setActiveIdx(0); return }
             if (isImeComposing(e)) return
             if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); setActiveIdx((i) => (i + 1) % rows.length); return }
             if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); setActiveIdx((i) => (i - 1 + rows.length) % rows.length); return }
             if (e.key === 'Enter' && rows.length) { e.preventDefault(); openHit(rows[clampedIdx]) }
           },
         }),
         q ? h('button', { key: 'x', type: 'button', className: '__dk_qfclear', title: '清空', 'aria-label': '清空查找', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 13 })) : null,
       ]),
       found ? h('div', { key: 'res', className: '__dk_qfres' }, [
         rows.length ? rows.map((hit, idx) => h('button', {
           key: hit.kind + ':' + hit.id, type: 'button',
           className: '__dk_qfrow' + (idx === clampedIdx ? ' __dk_qfrow--act' : ''),
           title: hit.title, onMouseEnter: () => setActiveIdx(idx), onClick: () => openHit(hit),
         }, [
           h('span', { key: 'k', className: '__dk_qfkind' }, KIND[hit.kind] || hit.kind),
           h('span', { key: 'm', className: '__dk_qfmain' }, [
             h('span', { key: 't', className: '__dk_qft' }, highlight(hit.kind === 'note' && hit.snippet ? hit.snippet : hit.title, q)),
             h('span', { key: 'w', className: '__dk_qfm' }, KIND[hit.kind] + ' · ' + hit.where),
           ]),
           h('span', { key: 'go', className: '__dk_qfgo' }, hit.kind === 'secret' ? '确认' : '打开'),
         ])) : h('div', { key: 'e', className: '__dk_qfempty' }, '没找到「' + q.trim() + '」。换个叫法试试,比如「脸书 / Facebook」。'),
         !hasSecretHit && !deepHits.length && !deepDone
           ? h('button', { key: 'deep', type: 'button', className: '__dk_qfdeep', disabled: busy, onClick: deepFind },
             busy ? '正在解密比对…' : '保险库标题没命中?在内容里再找一次')
           : null,
         deepDone && !extra.length
           ? h('div', { key: 'dh', className: '__dk_qfempty' }, '保险库内容里也没有匹配的条目')
           : null,
         found.total > rows.length
           ? h('button', {
             key: 'more', type: 'button', className: '__dk_qfdeep',
             onClick: () => setAllFor(q.trim()),
           }, '显示全部 ' + found.total + ' 条')
           : null,
       ]) : null,
     ])
   }

   // ---------------------------------------------------------------- 首页
   function Home({ state, run, onLink, onGo, notify }) {
     const [linkEdit, setLinkEdit] = useState(null)       // { id, url } 非阻塞内联网址绑定
     const [linkBusy, setLinkBusy] = useState(false)
     const list = (state.reminders || []).filter((r) => r.active !== false && r.status !== 'paused')
     const rank = (r) => (r.done ? 3 : r.status === 'pending' ? 0 : r.status === 'upcoming' ? 1 : 2)
     const sorted = list.slice().sort((a, b) => rank(a) - rank(b) || (a.occurrenceAt || 0) - (b.occurrenceAt || 0))
     // 「今天」只放真的落在今天/已过点的;以后的事进「接下来」—— 标题得跟内容对得上。
     // 刚登记时今天这个点已经过去的重复提醒(startTomorrow)放「接下来」,别在「今天」里占一行。
     const todays = sorted.filter((r) => r.status === 'pending' || r.status === 'done'
       || (r.status === 'silenced' && !r.startTomorrow))
     const expired = sorted.filter((r) => r.status === 'expired')
     const upcoming = sorted.filter((r) => r.status === 'upcoming' || r.status === 'not-today'
       || (r.status === 'silenced' && !!r.startTomorrow))
     const doneCount = todays.filter((r) => r.done).length
     const undoneTodays = todays.filter((r) => !r.done)
     const completeTodayAll = async () => {
       if (!undoneTodays.length) return
       const items = undoneTodays.map((r) => ({ id: r.id, date: r.dueDate }))
       const res = await completeAllReminders(run, items, true)
       if (!res.ok) { if (notify) notify('没能全部标为完成,请再点一次'); return }
       if (notify) {
         notify(
           '已全部标记完成（' + res.completed.length + ' 项）',
           { action: 'reminder.uncheckinAll', payload: { items: res.completed.map((c) => ({ id: c.id, date: c.date })) } },
         )
       }
     }
     const activeNotes = (state.notes || []).filter((n) => !n.archived
       && !((n.deletedAt || 0) > 0) && !((n.completedAt || 0) > 0) && n.shelf !== 'long')
     // 「最近记的」就是最近记的:服务端按常用度排过序,这里按新建时间重新取前三条,
     // 不然标签说「最近」、列表却是「最常用」。
     const latest = activeNotes.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 3)
     // 常去:置顶优先,其余按「用过几次 × 多久没碰」—— 首页直接点,不用先进「网页」页
     const quick = (state.links || []).slice(0, 8)

     const saveLinkEdit = async (id, rawUrl) => {
       if (linkBusy) return
       const clean = String(rawUrl || '').trim()
       setLinkBusy(true)
       try {
         const body = await run('reminder.update', { id, url: clean })
         if (!writeOk(body)) { if (notify) notify('没绑上,再点一次', null, null, { tone: 'err' }); return }
         setLinkEdit(null)
         if (notify) notify(clean ? '已绑定打开链接' : '已清除链接')
       } finally { setLinkBusy(false) }
     }

     const row = (r, withCheck) => h(React.Fragment, { key: r.id }, [
       h('div', { key: 'r', className: '__dk_row' + (r.done ? ' __dk_done' : '') + (r.status === 'pending' && !r.done ? ' __dk_row--act' : '') }, [
         withCheck
           ? h('button', {
             key: 'c', className: '__dk_check' + (r.done ? ' on' : ''),
             onClick: () => run(r.done ? 'reminder.uncheckin' : 'reminder.checkin', { id: r.id }),
             title: r.done ? '取消完成' : '标记完成',
           }, r.done ? h(Ico, { name: 'check', size: 12 }) : null)
           : h('span', { key: 'c', className: '__dk_dotsep' }),
         h('div', { key: 'm', className: '__dk_rowmain' }, [
           h('div', { key: 't', className: '__dk_rt' }, r.title),
           h('div', { key: 's', className: '__dk_rm' }, reminderMeta(r)),
         ]),
         r.url ? h('a', { key: 'go', className: '__dk_go', href: r.url, target: '_blank', rel: 'noreferrer' }, '打开') : null,
         withCheck
           ? h('div', { key: 'act', className: '__dk_iact' }, [
             h('button', {
               key: 'k', type: 'button', className: '__dk_mini' + (linkEdit && linkEdit.id === r.id ? ' on' : ''),
               title: '设置网址', 'aria-label': '设置打开网址',
               onClick: () => setLinkEdit((cur) => (cur && cur.id === r.id ? null : { id: r.id, url: r.url || '' })),
             }, h(Ico, { name: 'link', size: 15 })),
           ])
           : null,
       ]),
       withCheck && linkEdit && linkEdit.id === r.id
         ? h('div', {
           key: 'le', className: '__dk_urledit',
           onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setLinkEdit(null) } },
         }, [
           h('input', {
             key: 'in', className: '__dk_input', type: 'url', autoFocus: true,
             placeholder: '粘贴要打开的网址（留空保存即清除）',
             value: linkEdit.url,
             onChange: (e) => setLinkEdit({ id: r.id, url: e.target.value }),
             onKeyDown: (e) => {
               if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); saveLinkEdit(r.id, linkEdit.url) }
             },
           }),
           h('button', { key: 'ok', type: 'button', className: '__dk_btn p', disabled: linkBusy, onClick: () => saveLinkEdit(r.id, linkEdit.url) }, linkBusy ? '保存中…' : '保存'),
           r.url ? h('button', { key: 'cl', type: 'button', className: '__dk_btn', disabled: linkBusy, onClick: () => saveLinkEdit(r.id, '') }, '清除') : null,
           h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => setLinkEdit(null) }, '取消'),
         ])
         : null,
     ])

     return h(React.Fragment, null, [
       h(QuickFind, { key: 'qf', state, run, onGo }),
       // L1:今天要动手的。标题后面直接给完成度与一键全部完成
       h('div', { key: 's1', className: '__dk_sec __dk_sec--act' }, [
         h('span', { key: 'a' }, '今天'),
         h('span', { key: 'b', className: '__dk_sec_r' }, [
           todays.length ? h('span', { key: 'cnt' }, doneCount + '/' + todays.length + ' 已完成') : null,
           undoneTodays.length >= 2
             ? h('button', { key: 'all', type: 'button', className: '__dk_linkbtn', title: '一键将今天未完成事项全部标为已完成', onClick: completeTodayAll }, '全部完成')
             : null,
         ]),
       ]),
       todays.length
         ? todays.slice(0, 6).map((r) => row(r, true))
         : h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, '今天没有要处理的'),
           h('div', { key: 'h', className: '__dk_note' }, '在上面的输入框说一句「10分钟后提醒我关火」，或手动加一条。'),
           onGo ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             h('button', { key: 'b', className: '__dk_btn', onClick: () => onGo('reminders') }, '新建提醒'),
           ]) : null,
         ]),

       quick.length
         ? h('div', { key: 's5', className: '__dk_sec' }, [
           h('span', { key: 'a' }, '常去'),
           onGo ? h('button', { key: 'b', className: '__dk_linkbtn', onClick: () => onGo('links') }, '全部 ' + (state.links || []).length + ' 个') : null,
         ])
         : null,
       quick.length
         ? h('div', { key: 'qg', className: '__dk_grid __dk_grid--home' }, quick.map((l) => h(LinkTile, {
           key: l.id, l, run, notify, favicons: !!(state.settings && state.settings.linkFavicons),
           onEdit: () => onGo && onGo('links'),
         })))
         : null,

       upcoming.length
         ? h('div', { key: 's2', className: '__dk_sec' }, [h('span', { key: 'a' }, '接下来'), h('span', { key: 'b' }, String(upcoming.length))])
         : null,
       upcoming.length ? upcoming.slice(0, 3).map((r) => row(r, false)) : null,

       expired.length
         ? h('div', { key: 's4', className: '__dk_sec __dk_sec--ref' }, [h('span', { key: 'a' }, '已过期'), h('span', { key: 'b' }, String(expired.length))])
         : null,
       expired.slice(0, 2).map((r) => h('div', { key: r.id, className: '__dk_row __dk_row--dim' }, [
         h('span', { key: 'c', className: '__dk_dotsep' }),
         h('div', { key: 'm', className: '__dk_rowmain' }, [
           h('div', { key: 't', className: '__dk_rt' }, r.title),
           h('div', { key: 's', className: '__dk_rm' }, reminderMeta(r)),
         ]),
       ])),
       expired.length
         ? h('div', { key: 'exp', className: '__dk_hint', style: { padding: '2px 4px 0' } },
           '一次性提醒过了那天就不再响;要清理点「查看全部」进列表删。')
         : null,

       // 超过一屏就别把首页撑长,给个明确出口
       list.length > Math.min(todays.length, 6) && onGo
         ? h('div', { key: 'more', className: '__dk_more' }, [
           h('button', { key: 'b', className: '__dk_morebtn', onClick: () => onGo('reminders') }, '查看全部 ' + list.length + ' 项'),
         ])
         : null,

       latest.length ? h('div', { key: 's3', className: '__dk_sec' }, [h('span', { key: 'a' }, '最近记的'), h('span', { key: 'b' }, String(activeNotes.length))]) : null,
       latest.map((n) => h('div', { key: n.id, className: '__dk_row' }, [
         h('div', { key: 'm', className: '__dk_rowmain' }, [
           h('div', { key: 't', className: '__dk_rt' }, n.text.replace(/\s+/g, ' ').slice(0, 60)),
           h('div', { key: 's', className: '__dk_rm' }, fmtWhen(n.updatedAt) + (n.tags && n.tags.length ? ' · ' + n.tags.join(' ') : '')),
         ]),
         h('div', { key: 'act', className: '__dk_iact' }, [
           h('button', {
             key: 'c', className: '__dk_mini', title: '复制', 'aria-label': '复制这条',
             onClick: () => { if (copy(n.text) && notify) notify('已复制到剪贴板') },
           }, h(Ico, { name: 'copy', size: 15 })),
         ]),
       ])),
     ])
   }

   // ---------------------------------------------------------------- 提醒页
   const CYCLE = [
     ['daily', '每天'],
     ['weekly', '每周'],
     ['monthly', '每月'],
     ['once', '一次性'],
     ['solar', '公历每年'],
     ['lunar', '农历每年'],
   ]

   /** 本地「今天」的 YYYY-MM-DD(不能用 toISOString:那是 UTC,晚上会差一天)。 */
   function todayISO(now = new Date()) {
     const p = (n) => String(n).padStart(2, '0')
     return now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate())
   }

   /**
    * 今天还没打开过的签到页:按时间排,同一个网址只算一次。
    * 只认今天真有一个点的状态(pending / upcoming / silenced):
    * paused(暂停)、expired(过期)、明天的提前提醒都不算。
    * 点过「知道了」只是今天不再提醒,不等于签过了,所以 silenced 还留在里面。
    */
   function checkinLinks(state) {
     const today = (state && state.today) || todayISO()
     const list = ((state && state.reminders) || [])
       .filter((r) => r && r.url && r.active !== false && !r.done
         && (r.status === 'pending' || r.status === 'upcoming' || r.status === 'silenced')
         && (!r.dueDate || r.dueDate <= today))
       .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
     const seen = Object.create(null)
     const out = []
     for (const r of list) {
       const url = String(r.url)
       if (seen[url]) continue
       seen[url] = true
       out.push({ id: r.id, title: r.title, time: r.time, url })
     }
     return out
   }

   /** 常用时间点:省得在原生 time 选择器里逐位敲数字。 */
   const TIME_PRESETS = ['09:00', '12:00', '18:00', '21:00']
   /** 常用提前量:让人点一下,而不是算「4320 分钟是几天」。 */
   const LEAD_PRESETS = [
     [0, '准时'],
     [10, '10 分钟'],
     [30, '30 分钟'],
     [60, '1 小时'],
     [1440, '1 天'],
     [4320, '3 天'],
   ]

   function ReminderForm({ initial, onSave, onCancel, title }) {
     const mode = initial.lunar ? 'lunar'
       : initial.annual ? 'solar'
         : Number.isFinite(initial.monthly) ? 'monthly'
           : initial.date ? 'once'
             : (initial.weekdays && initial.weekdays.length) ? 'weekly' : 'daily'
     const [t, setT] = useState(initial.title || '')
     const [time, setTime] = useState(initial.time || '21:00')
     const [cycle, setCycle] = useState(mode)
     const [days, setDays] = useState(initial.weekdays || [])
     const [mday, setMday] = useState(Number.isFinite(initial.monthly) ? initial.monthly : 1)
     const [date, setDate] = useState(initial.date || todayISO())
     const [url, setUrl] = useState(initial.url || '')
     const [lead, setLead] = useState(initial.leadMin == null ? 0 : initial.leadMin)
     const [mm, setMm] = useState(initial.lunar ? initial.lunar.month : Number((initial.annual || '01-01').split('-')[0]) || 1)

     const [dd, setDd] = useState(initial.lunar ? initial.lunar.day : Number((initial.annual || '01-01').split('-')[1]) || 1)
     const [busy, setBusy] = useState(false)   // 保存中:按钮换字并挡住连点,不然会加出两条一样的提醒

     const save = async () => {
       if (busy) return
       const payload = { title: t.trim(), time, leadMin: Number(lead) || 0, url: url.trim() }
       if (cycle === 'weekly') payload.weekdays = days
       else if (cycle === 'monthly') { payload.monthly = Math.max(1, Math.min(31, Number(mday) || 1)); payload.weekdays = [] }
       else if (cycle === 'once') { payload.date = date || todayISO(); payload.weekdays = [] }
       else if (cycle === 'solar') { payload.annual = String(mm).padStart(2, '0') + '-' + String(dd).padStart(2, '0'); payload.weekdays = []; payload.yearly = true }
       else if (cycle === 'lunar') { payload.lunar = { month: Number(mm), day: Number(dd) }; payload.weekdays = []; payload.yearly = true }
       else payload.weekdays = []
       if (initial.id) payload.id = initial.id
       setBusy(true)
       try { await onSave(payload) } finally { setBusy(false) }
     }

     const annual = cycle === 'solar' || cycle === 'lunar'
     const leadNum = Number(lead) || 0

     // 表单分三块:什么时候 → 什么时候提醒我 → 链接。一块一问,不用在一堆输入框里找。
     return h('div', { className: '__dk_form', onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }, }, [
       h('div', { key: 'g1', className: '__dk_group' }, [
         h('div', { key: 'h', className: '__dk_grouph' }, [
           h('span', { key: 'a' }, title || '新提醒'),
           h('span', { key: 'b' }, annual ? '每年一次'
             : cycle === 'weekly' ? '按周'
               : cycle === 'monthly' ? '每月' + (Number(mday) || 1) + ' 号'
                 : cycle === 'once' ? '只提醒一次' : '每天'),
         ]),
         h('input', {
           key: 'a', className: '__dk_input', autoFocus: true,
           placeholder: '提醒什么,如「交电费」/「吃药」/「朋友生日」',
           value: t, onChange: (e) => setT(e.target.value),
           // 标题是主输入框:按 Enter 直接保存(类名/时间用当前默认值),不逼人去够按钮
           onKeyDown: (e) => {
             if (e.key !== 'Enter') return
             if (e.nativeEvent && e.nativeEvent.isComposing) return
             if (!t.trim() || (cycle === 'once' && !date)) return
             e.preventDefault()
             save()
           },
         }),
         h('div', { key: 'cyc', className: '__dk_chips' }, CYCLE.map(([k, label]) =>
           h('button', { key: k, className: '__dk_chip' + (cycle === k ? ' on' : ''), onClick: () => setCycle(k) }, label))),
         cycle === 'weekly'
           ? h('div', { key: 'c', className: '__dk_days' }, WEEK.map((w, i) => h('button', {
             key: i, className: '__dk_day' + (days.includes(i) ? ' on' : ''),
             onClick: () => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : cur.concat(i))),
             title: '周' + w,
           }, w)))
           : null,
         cycle === 'weekly' && !days.length ? h('div', { key: 'd', className: '__dk_gtip' }, '都不选 = 每天') : null,
         cycle === 'monthly'
           ? h('div', { key: 'mo', className: '__dk_frow' }, [
             h('span', { key: 'l', className: '__dk_gtip' }, '每月'),
             h('input', {
               key: 'd', type: 'number', min: 1, max: 31, className: '__dk_input __dk_num',
               value: mday, onChange: (e) => setMday(e.target.value),
             }),
             h('span', { key: 'u', className: '__dk_gtip' }, '号'),
           ])
           : null,
         cycle === 'monthly'
           ? h('div', { key: 'mt', className: '__dk_gtip' }, '小月没有 31 号时,按当月最后一天提醒')
           : null,
         cycle === 'once'
           ? h('div', { key: 'once', className: '__dk_frow' }, [
             h('span', { key: 'l', className: '__dk_gtip' }, '在哪天'),
             h('input', {
               key: 'd', type: 'date', className: '__dk_input', value: date,
               onChange: (e) => setDate(e.target.value),
             }),
           ])
           : null,
         cycle === 'once'
           ? h('div', { key: 'ot', className: '__dk_gtip' }, '过了这天就不再提醒,也不会自动排下一次')
           : null,
         annual
           ? h('div', { key: 'md', className: '__dk_frow' }, [
             h('span', { key: 'l', className: '__dk_gtip' }, cycle === 'lunar' ? '农历' : '公历'),
             h('input', { key: 'mm', type: 'number', min: 1, max: 12, className: '__dk_input __dk_num', value: mm, onChange: (e) => setMm(e.target.value) }),
             h('span', { key: 'u', className: '__dk_gtip' }, '月'),
             h('input', { key: 'dd', type: 'number', min: 1, max: 31, className: '__dk_input __dk_num', value: dd, onChange: (e) => setDd(e.target.value) }),
             h('span', { key: 'v', className: '__dk_gtip' }, '日'),
           ])
           : null,
         h('div', { key: 'b', className: '__dk_frow' }, [
           h('span', { key: 'l', className: '__dk_gtip' }, '几点'),
           h('input', { key: 'tm', type: 'time', className: '__dk_input __dk_num __dk_num--wide', value: time, onChange: (e) => setTime(e.target.value) }),
         ]),
         h('div', { key: 'tp', className: '__dk_chips' }, TIME_PRESETS.map((preset) =>
           h('button', {
             key: preset, type: 'button',
             className: '__dk_chip' + (time === preset ? ' on' : ''),
             onClick: () => setTime(preset),
           }, preset))),
       ]),

       h('div', { key: 'g2', className: '__dk_group' }, [
         h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '提前多久提醒')]),
         h('div', { key: 'p', className: '__dk_chips' }, LEAD_PRESETS.map(([v, label]) =>
           h('button', {
             key: v, className: '__dk_chip' + (leadNum === v ? ' on' : ''),
             onClick: () => setLead(v),
           }, label))),
         h('div', { key: 'b', className: '__dk_frow' }, [
           h('input', { key: 'ld', type: 'number', min: 0, max: 10080, className: '__dk_input __dk_num', value: lead, onChange: (e) => setLead(e.target.value) }),
           h('span', { key: 'm', className: '__dk_gtip' }, '分钟' + (leadNum >= 1440 ? '(≈ ' + (leadNum / 1440).toFixed(1).replace(/\.0$/, '') + ' 天前)' : '')),
         ]),
         annual ? h('div', { key: 'tip', className: '__dk_gtip' }, '生日/纪念日:选好月日后每年自动提醒;常用提前 3 天(4320 分钟),可自己改') : null,
       ]),

       h('div', { key: 'g3', className: '__dk_group' }, [
         h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '打开链接'), h('span', { key: 'b' }, '可选')]),
         h('input', { key: 'e', className: '__dk_input', placeholder: 'https://…', value: url, onChange: (e) => setUrl(e.target.value) }),
         h('div', { key: 't', className: '__dk_gtip' }, '填了会在提醒行右侧给一个「打开」按钮'),
       ]),

       h('div', { key: 'f', className: '__dk_frow' }, [
         h('button', { key: 's', className: '__dk_btn p', disabled: busy || !t.trim() || (cycle === 'once' && !date), onClick: save }, busy ? '保存中…' : '保存'),
         h('button', { key: 'c', className: '__dk_btn', onClick: onCancel }, '取消'),
       ]),
     ])
   }

   function RemindersPage({ state, run, notify, focus }) {
     const [editing, setEditing] = useState('')
     const [adding, setAdding] = useState(false)
     const [view, setView] = useState('active')          // active | trash
     const [moveId, setMoveId] = useState('')            // 哪一条正在挑分类
     const [filter, setFilter] = useState('all')         // all | today | paused
     const [q, setQ] = useState(focus && focus.query ? focus.query : '')
     useEffect(() => {
       if (focus && focus.query) setQ(focus.query)
     }, [focus && focus.query])
     const all = state.reminders || []
     const trashed = state.trashedReminders || []
     const rc = state.reminderCounts || { active: all.length, trash: trashed.length }
     const say = (text, undo) => { if (notify) notify(text, undo) }

     // 暂停的沉到最下面:列表顺序也应该跟着「现在要不要管它」走
     const sorted = all.slice().sort((a, b) => (a.status === 'paused' ? 1 : 0) - (b.status === 'paused' ? 1 : 0))
     const ql = q.trim().toLowerCase()
     const variants = ql ? searchVariants(ql) : []
     const isToday = (r) => r.status === 'pending' || r.status === 'done' || r.status === 'upcoming' || (r.status === 'silenced' && !r.startTomorrow)
     const pausedCount = sorted.filter((r) => r.status === 'paused').length
     const todayCount = sorted.filter(isToday).length
     const filtered = sorted.filter((r) => {
       if (filter === 'today' && !isToday(r)) return false
       if (filter === 'paused' && r.status !== 'paused') return false
       if (ql && !searchMatch(r.title, variants) && !searchMatch(r.note, variants)) return false
       return true
     })

     // 今天还没打卡的签到页与未完成事项:支持一键全部完成 / 全部打开
     const links = checkinLinks(state)
     const undoneToday = sorted.filter((r) => isToday(r) && !r.done)
     const completeTodayAll = async () => {
       if (!undoneToday.length) return
       const items = undoneToday.map((r) => ({ id: r.id, date: r.dueDate }))
       const res = await completeAllReminders(run, items, true)
       if (!res.ok) { say('没能全部标为完成,请再点一次'); return }
       say(
         '已全部标记完成（' + res.completed.length + ' 项）',
         { action: 'reminder.uncheckinAll', payload: { items: res.completed.map((c) => ({ id: c.id, date: c.date })) } },
       )
     }
     const openAll = async () => {
       const { opened, blocked } = openMany(links.map((l) => l.url))
       if (!blocked.length) { say('已打开 ' + opened.length + ' 个签到页'); return }
       // 被拦下的别假装打开了:捞进剪贴板,回执里把数量说清楚
       let copied = false
       try { await navigator.clipboard.writeText(blocked.join('\n')); copied = true } catch { copied = false }
       const tail = copied ? ',链接已复制,粘到地址栏就行' : ',手动打开:' + blocked.join(' ')
       say(opened.length
         ? '打开了 ' + opened.length + ' 个,' + blocked.length + ' 个被浏览器拦下' + tail
         : '一个也没打开,浏览器拦了 ' + blocked.length + ' 个' + tail)
     }

     // ---- 垃圾箱视图 ----
     if (view === 'trash') {
       return h(React.Fragment, null, [
         h('div', { key: 'bar', className: '__dk_toolbar' }, [
           h('button', { key: 'b', className: '__dk_btn', onClick: () => setView('active') }, [
             h(Ico, { key: 'i', name: 'chevronLeft', size: 14 }), ' 返回',
           ]),
           h('span', { key: 'h', className: '__dk_hint' }, '删掉的提醒都在这里,可恢复'),
         ]),
         trashed.length
           ? trashed.map((r) => h('div', { key: r.id, className: '__dk_item' }, [
             h('div', { key: 't', className: '__dk_itop' }, [
               h('div', { key: 'x', className: '__dk_itext' }, r.title),
               h('div', { key: 'act', className: '__dk_iact' }, [
                 h('button', { key: 'rs', className: '__dk_mini', title: '恢复', 'aria-label': '恢复', onClick: () => run('reminder.restore', { id: r.id }) }, h(Ico, { name: 'undo', size: 15 })),
                 h(InlineConfirmBtn, { key: 'pg', title: '彻底删除', confirmText: '彻底删除', onConfirm: () => run('reminder.purge', { id: r.id }) }),
               ]),
             ]),
             h('div', { key: 'm', className: '__dk_imeta' }, [
               h('span', { key: 'd' }, '删除于 ' + fmtWhen(r.deletedAt)),
               r.annual ? h('span', { key: 'a' }, '每年 ' + r.annual) : null,
               r.lunar ? h('span', { key: 'l' }, '农历' + r.lunar.month + '/' + r.lunar.day) : null,
             ]),
           ]))
           : h('div', { key: 'e', className: '__dk_empty' }, [
             h('div', { key: 't', className: '__dk_emptytitle' }, '垃圾箱是空的'),
             h('div', { key: 'h', className: '__dk_note' }, '删掉的提醒会先在这里放一阵子,想恢复随时来拿。'),
           ]),
       ])
     }
     const save = async (r, patch) => {
       const body = r
         ? await run('reminder.update', { id: r.id, ...patch })
         : await run('reminder.add', patch)
       // 没存上就留着表单:关掉它,用户填的时间和周期全没了
       if (!writeOk(body)) { say('没存上,表单还在,再点一次保存'); return }
       setEditing(''); setAdding(false)
       say(r ? '已保存修改' : '已加一条提醒')
     }
     return h(React.Fragment, null, [
       all.length >= 6 || ql
         ? h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
           h('input', {
             key: 'i', className: '__dk_input', type: 'search',
             placeholder: '搜提醒标题或备注…', value: q,
             onChange: (e) => setQ(e.target.value),
             onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setQ('') } },
           }),
           q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空', 'aria-label': '清空搜索', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
         ]))
         : null,
       h('div', { key: 'bar', className: '__dk_toolbar' }, [
         h('button', { key: 'a', className: '__dk_btn p', onClick: () => { setAdding(true); setEditing('') } }, [h(Ico, { key: 'i', name: 'plus', size: 14 }), ' 新提醒']),
         h('span', { key: 'h', className: '__dk_hint' }, '全部 ' + all.length + ' 条'),
       ]),
       all.length >= 3
         ? h('div', { key: 'flt', className: '__dk_groupchips' }, [
           h('button', { key: 'all', className: '__dk_chip' + (filter === 'all' ? ' on' : ''), onClick: () => setFilter('all') }, '全部 ' + all.length),
           h('button', { key: 'td', className: '__dk_chip' + (filter === 'today' ? ' on' : ''), onClick: () => setFilter('today') }, '今天 ' + todayCount),
           pausedCount ? h('button', { key: 'ps', className: '__dk_chip' + (filter === 'paused' ? ' on' : ''), onClick: () => setFilter('paused') }, '已暂停 ' + pausedCount) : null,
         ])
         : null,
       undoneToday.length >= 2 || links.length >= 2
         ? h('div', { key: 'allin', className: '__dk_toolbar' }, [
           undoneToday.length >= 2
             ? h('button', {
               key: 'doneall', type: 'button', className: '__dk_btn p',
               title: '一键将今天未完成的 ' + undoneToday.length + ' 项提醒全部标记为已完成',
               onClick: completeTodayAll,
             }, '全部完成')
             : null,
           links.length >= 2
             ? h('button', {
               key: 'b', type: 'button', className: '__dk_btn',
               title: '按时间顺序打开今天还没打卡的 ' + links.length + ' 个签到页',
               onClick: openAll,
             }, '全部打开')
             : null,
           h('span', { key: 'h', className: '__dk_hint' },
             links.length >= 2
               ? ('今天还有 ' + links.length + ' 个签到没打开')
               : ('今日还有 ' + undoneToday.length + ' 项未完成')),
         ])
         : null,
       adding ? h(ReminderForm, { key: 'new', title: '新提醒', initial: {}, onSave: (v) => save(null, v), onCancel: () => setAdding(false) }) : null,
       filtered.length
         ? filtered.map((r) => h('div', { key: r.id, className: '__dk_item' + (r.status === 'expired' || r.status === 'paused' ? ' __dk_item--dim' : '') }, [
           editing === r.id
             ? h(ReminderForm, { key: 'f', title: '编辑', initial: r, onSave: (v) => save(r, v), onCancel: () => setEditing('') })
             : h(React.Fragment, { key: 'v' }, [
               h('div', { key: 't', className: '__dk_itop' }, [
                 h('button', { key: 'c', className: '__dk_check' + (r.done ? ' on' : ''), title: r.done ? '取消完成' : '标记完成', onClick: () => run(r.done ? 'reminder.uncheckin' : 'reminder.checkin', { id: r.id }) }, r.done ? h(Ico, { name: 'check', size: 12 }) : null),
                 h('div', { key: 'm', className: '__dk_itext' }, [
                   h('div', { key: 'a' }, ql ? highlight(r.title, q.trim()) : r.title),
                   h('div', { key: 'b', className: '__dk_imeta' }, reminderMeta(r)),
                 ]),
                 r.url ? h('a', { key: 'go', className: '__dk_go', href: r.url, target: '_blank', rel: 'noreferrer' }, '打开') : null,
                 h('div', { key: 'act', className: '__dk_iact' }, [
                   // 暂停 = 暂时不想收到提醒,但记录留着。以前只有改时间或者删掉这两条路。
                   h('button', {
                     key: 'p', className: '__dk_mini',
                     title: r.active === false ? '继续提醒' : '暂停提醒',
                     'aria-label': r.active === false ? '继续提醒' : '暂停提醒',
                     onClick: async () => {
                       const body = await run('reminder.update', { id: r.id, active: r.active === false })
                       // 状态没变就别报「已暂停」:一句空话比没有回执更让人迷惑
                       if (!writeOk(body)) { say('没成功,再点一次'); return }
                       say(r.active === false ? '已继续提醒' : '已暂停,不再弹提醒')
                     },
                   }, h(Ico, { name: r.active === false ? 'play' : 'pause', size: 15 })),
                   h('button', { key: 'mv', className: '__dk_mini', title: '转存到别的分类', 'aria-label': '转存到别的分类', onClick: () => setMoveId(moveId === r.id ? '' : r.id) }, h(Ico, { name: 'swap', size: 15 })),
                   h('button', { key: 'e', className: '__dk_mini', title: '编辑', 'aria-label': '编辑', onClick: () => { setEditing(r.id); setAdding(false) } }, h(Ico, { name: 'edit', size: 15 })),
                   h('button', {
                     key: 'x', className: '__dk_mini', title: '移入垃圾箱', 'aria-label': '移入垃圾箱',
                     onClick: async () => {
                       // 软删,所以不用弹确认框 —— 直接给「撤销」更好用
                       const body = await run('reminder.delete', { id: r.id })
                       if (!writeOk(body)) { say('没删掉,这条还在,再试一次'); return }
                       say('已移入垃圾箱', { action: 'reminder.restore', payload: { id: r.id } })
                     },
                   }, h(Ico, { name: 'trash', size: 15 })),
                 ]),
               ]),
               moveId === r.id ? h(MoveChips, { key: 'mv', kind: 'reminder', id: r.id, run, notify: (t) => { setMoveId(''); say(t) } }) : null,
             ]),
         ]))
         : h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, ql || filter !== 'all' ? '没有匹配的提醒' : '还没有提醒'),
           h('div', { key: 'h', className: '__dk_note' }, ql || filter !== 'all' ? '换个关键词或切回「全部」试试。' : '点上面「新提醒」手动加;或者在首页说一句「每天 9 点提醒我吃药」。'),
           !adding ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             ql || filter !== 'all'
               ? h('button', { key: 'rs', className: '__dk_btn', onClick: () => { setQ(''); setFilter('all') } }, '看全部提醒')
               : h('button', { key: 'nw', className: '__dk_btn', onClick: () => { setAdding(true); setEditing('') } }, '加一条提醒'),
           ]) : null,
         ]),
       h('div', { key: 'foot', className: '__dk_foot' }, [
         h('span', { key: 'sp', className: '__dk_spacer' }),
         h('button', { key: 't', className: '__dk_chip', onClick: () => setView('trash') },
           '垃圾箱 (' + (rc.trash || 0) + ')'),
       ]),
     ])
   }

   // ---------------------------------------------------------------- 便签页
   function NotesPage({ state, run, notify, onGo, focus }) {
     const [q, setQ] = useState(focus && focus.query ? focus.query : '')
     useEffect(() => {
       if (focus && focus.query) setQ(focus.query)
     }, [focus && focus.query])
     const [kw, setKw] = useState('')                 // 防抖后的关键词(真正用来过滤的)
     const [draft, setDraft] = useState('')
     const [tags, setTags] = useState('')
     const [openAdd, setOpenAdd] = useState(false)
     const [editing, setEditing] = useState('')
     const [editText, setEditText] = useState('')
     const [editFiles, setEditFiles] = useState([])
     const [editRemoved, setEditRemoved] = useState([])
     const [editNew, setEditNew] = useState([])
     const [expanded, setExpanded] = useState('')
     const [showDone, setShowDone] = useState(false)
     const [showArchived, setShowArchived] = useState(false)
     const [limit, setLimit] = useState(8)
     const [view, setView] = useState('main')      // main | trash
     const [moveId, setMoveId] = useState('')      // 哪一条正在挑分类
     const [draftFiles, setDraftFiles] = useState([])   // 还没保存的附件(已上传,拿到 id)
     const [busyFile, setBusyFile] = useState(false)
     const [busySave, setBusySave] = useState(false)   // 保存中:按钮换成「保存中…」,顺带挡住连点
     const [viewing, setViewing] = useState(null)  // 正在看的大图
     const [deep, setDeep] = useState({ kw: '', hits: [], done: false })
     const [deepBusy, setDeepBusy] = useState(false)
     const filePicker = useRef(null)
     const editPicker = useRef(null)
     const PAGE = 8
     const say = (text, undo) => { if (notify) notify(text, undo) }

     // 打字时每敲一下就重算整个列表没必要;停手 150ms 再过滤,输入才不卡。
     useEffect(() => {
       const t = setTimeout(() => setKw(q.trim().toLowerCase()), 150)
       return () => clearTimeout(t)
     }, [q])

     const counts = state.noteCounts || { active: 0, long: 0, done: 0, trash: 0, archived: 0 }
     const buckets = { active: [], long: [], done: [], trash: [], archived: [] }
     for (const n of (state.notes || [])) {
       const b = (n.deletedAt || 0) > 0 ? 'trash'
         : (n.completedAt || 0) > 0 ? 'done'
           : n.archived ? 'archived'
             : n.shelf === 'long' ? 'long'
               : 'active'
       buckets[b].push(n)
     }
     const fileMap = new Map((state.files || []).map((f) => [f.id, f]))
     const filesOf = (n) => (n.files || []).map((id) => fileMap.get(id)).filter(Boolean)
     const variants = kw ? searchVariants(kw) : []
     const hit = (n) => !kw || searchMatch(n.text, variants) || (n.tags || []).some((t) => searchMatch(t, variants))
     // 一次搜五类:便签、提醒、网页、附件名、保险库标题。
     // 「脸书 / Facebook」这种中英别名由 searchVariants 统一处理。
     const found = kw ? searchSnapshot(state, kw) : null
     const idsOf = (kind) => new Set((found ? found.hits : []).filter((h) => h.kind === kind).map((h) => h.id))
     const noteIds = idsOf('note')
     const remIds = idsOf('reminder')
     const secIds = idsOf('secret')
     const linkIds = idsOf('link')
     const fileIds = idsOf('file')
     // 搜索时跨「进行中 + 长期」一起搜,平铺显示;不搜索时分成两段
     const searched = kw ? buckets.active.concat(buckets.long, buckets.archived).filter((n) => noteIds.has(n.id)) : []
     const remHits = kw ? (state.reminders || []).filter((r) => remIds.has(r.id)) : []
     const secHits = kw ? (state.secrets || []).filter((x) => secIds.has(x.id)) : []
     const linkHits = kw ? (state.links || []).filter((l) => linkIds.has(l.id)) : []
     // 附件也能按文件名搜到(「那张截图叫什么来着」)
     const fileHits = kw ? (state.files || []).filter((f) => fileIds.has(f.id)) : []
     const deepHits = kw && deep.kw === kw ? deep.hits : []
     const deepDone = kw && deep.kw === kw && deep.done
     const deepFind = async () => {
       if (!kw || deepBusy) return
       setDeepBusy(true)
       try {
         const body = await run('search.all', { query: kw, deepVault: true })
         if (!body) return
         const list = body && body.result && Array.isArray(body.result.hits) ? body.result.hits : []
         setDeep({ kw, hits: list.filter((h) => h.kind === 'secret'), done: true })
       } finally { setDeepBusy(false) }
     }

     /** 收文件:上传后先挂在草稿上,保存时随便签一起落库。 */
     const attachMetas = (metas, target = 'draft') => {
       if (!metas || !metas.length) return
       if (target === 'edit') {
         setEditFiles((cur) => [...cur, ...metas].slice(0, 12))
         setEditNew((cur) => [...cur, ...metas.map((m) => m.id)])
         return
       }
       setDraftFiles((cur) => [...cur, ...metas].slice(0, 12))
       setOpenAdd(true)
       say('附件已就位,写点什么一起存')
     }
     const addFiles = async (list, nameOf, target = 'draft') => {
       const picked = Array.from(list || []).slice(0, 8)
       if (!picked.length) return
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, nameOf ? nameOf(f) : pickFileName(f))))
         attachMetas(metas, target)
       } catch (e) {
         say('没存上:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }
     /** 粘贴进来的可能是文件、data URL、网页图片地址,也可能只有一个本地路径。 */
     const addPaste = async (src, target = 'draft') => {
       if (!src) return
       if (src.files) return addFiles(src.files, shotName, target)
       if (src.localPath) { if (target === 'draft') setOpenAdd(true); say(LOCAL_PASTE_TIP); return }
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file))
         } else if (src.url) {
           meta = await uploadFromUrl(src.url)
         }
         attachMetas(meta ? [meta] : [], target)
       } catch (e) {
         say('图片没贴进来:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }
     const startEdit = (n) => {
       setEditing(n.id)
       setEditText(n.text || '')
       setEditFiles(filesOf(n))
       setEditRemoved([])
       setEditNew([])
     }
     const removeEditFile = async (n, file) => {
       setEditFiles((cur) => cur.filter((x) => x.id !== file.id))
       if ((n.files || []).includes(file.id)) {
         setEditRemoved((cur) => [...new Set([...cur, file.id])])
         return
       }
       // 编辑时刚上传、还没保存的附件:取消即删,别在库里留孤儿
       setEditNew((cur) => cur.filter((id) => id !== file.id))
       try { await run('file.delete', { id: file.id }) } catch { /* 清不掉也不影响保存 */ }
     }
     const cancelEdit = async () => {
       const loose = editNew.slice()
       const seenId = editing
       setEditing(''); setEditText(''); setEditFiles([]); setEditRemoved([]); setEditNew([])
       for (const id of loose) { try { await run('file.delete', { id }) } catch { /* 同上 */ } }
       // 打开看过就算「用过一次」,下次它排前面。保存走 update(本身有 updatedAt),
       // 取消才需要单独记一笔。
       if (seenId) { try { await run('note.touch', { id: seenId }) } catch { /* 记不上不影响 */ } }
     }
     const saveEdit = async (n) => {
       const ids = editFiles.map((f) => f.id)
       if (!editText.trim() && !ids.length) { say('便签不能为空:写一句,或至少留一张图'); return }
       setBusySave(true)
       try {
         const body = await run('note.update', { id: n.id, text: editText, files: ids, removeFiles: editRemoved })
         // 没存上就留在编辑器里:关掉编辑器等于把人写的东西弄丢了
         if (!writeOk(body)) { say('没存上,内容还在,再点一次保存'); return }
         setEditing(''); setEditText(''); setEditFiles([]); setEditRemoved([]); setEditNew([])
         say(editRemoved.length ? '已保存,删掉的图片也清掉了' : '已保存')
       } finally { setBusySave(false) }
     }
     /** 只留图片的文件草稿:保存时如果被删掉,顺手把原件也从库里清掉。 */
     const dropDraftFile = async (file) => {
       setDraftFiles((cur) => cur.filter((x) => x.id !== file.id))
       try { await run('file.delete', { id: file.id }) } catch { /* 清不掉也不影响 */ }
     }

     const cancelAdd = () => { setOpenAdd(false); for (const f of draftFiles) dropDraftFile(f) }
     const add = async () => {
       const text = draft.trim()
       if (!text && !draftFiles.length) return
       const count = draftFiles.length
       setBusySave(true)
       try {
         const body = await run('note.add', { text, tags: tags.split(/[\s,，]+/).filter(Boolean), files: draftFiles.map((f) => f.id) })
         // 存失败时草稿一个字都不能清:清掉等于把人写的东西弄丢了
         if (!writeOk(body)) { say('没存上,草稿还留着,再点一次保存'); return }
         setDraft(''); setTags(''); setDraftFiles([]); setOpenAdd(false)
         say(count ? '已存进便签(带 ' + count + ' 个附件)' : '已存进便签')
       } finally { setBusySave(false) }
     }

     /** 读系统剪贴板:有图就贴成附件,只有文字就填进草稿。 */
     const readClipboard = async (target = 'draft') => {
       try {
         if (!navigator.clipboard || !navigator.clipboard.read) throw new Error('这个环境读不了剪贴板')
         const items = await navigator.clipboard.read()
         const imgs = []
         let text = ''
         for (const it of items) {
           const imgType = (it.types || []).find((t) => String(t).startsWith('image/'))
           if (imgType) {
             const blob = await it.getType(imgType)
             imgs.push(new File([blob], shotName({ type: imgType }), { type: imgType }))
             continue
           }
           if ((it.types || []).includes('text/plain')) {
             const t = await (await it.getType('text/plain')).text()
             if (t.trim()) text = t
           }
         }
         if (imgs.length) await addFiles(imgs)
         else if (text) { setDraft((cur) => (cur ? cur + '\n' + text : text)); setOpenAdd(true); say('已从剪贴板取到文字') } else say('剪贴板里没有图片或文字')
       } catch (e) {
         say('读不到剪贴板:' + String((e && e.message) || e) + '(也可以直接 Ctrl+V)')
       }
     }

     /** 一条便签。mode: daily | long | done | trash */
     const row = (n, mode, mark) => {
       const isLong = mode === 'long'
       const open = expanded === n.id
       const firstLine = String(n.text || '').split('\n')[0]
       // 纯图片便签不再用「（图片）」占位:缩略图本身就是内容,别再多一行假正文
       const previewText = isLong && !open
         ? firstLine.trim()
         : (n.text || (filesOf(n).length ? '' : '（空）'))
       const actions = []
       if (mode === 'trash') {
         actions.push(h('button', { key: 'rs', className: '__dk_mini', title: '恢复', 'aria-label': '恢复', onClick: () => run('note.restore', { id: n.id }) }, h(Ico, { name: 'undo', size: 14 })))
         actions.push(h(InlineConfirmBtn, { key: 'pg', size: 14, title: '彻底删除', confirmText: '彻底删除', onConfirm: () => run('note.purge', { id: n.id }) }))
       } else {
         actions.push(h('button', { key: 'e', className: '__dk_mini', title: '编辑', 'aria-label': '编辑', onClick: () => startEdit(n) }, h(Ico, { name: 'edit', size: 14 })))
         actions.push(h('button', {
           key: 'ck', className: '__dk_mini', title: n.completedAt ? '取消完成' : '标记完成', 'aria-label': n.completedAt ? '取消完成' : '标记完成',
           onClick: async () => {
             const body = await run('note.complete', { id: n.id, done: !n.completedAt })
             if (!writeOk(body)) { say('没成功,再点一次'); return }
             // 手滑点错也要能一键回去
             if (!n.completedAt) say('已标记完成', { action: 'note.complete', payload: { id: n.id, done: false } })
           },
         }, h(Ico, { name: 'check', size: 14 })))
         actions.push(h('button', { key: 'mv', className: '__dk_mini', title: '转存到别的分类', 'aria-label': '转存到别的分类', onClick: () => setMoveId(moveId === n.id ? '' : n.id) }, h(Ico, { name: 'swap', size: 14 })))
         if (isLong) actions.push(h('button', { key: 'sh', className: '__dk_mini', title: '移回进行中', 'aria-label': '移回进行中', onClick: () => run('note.update', { id: n.id, shelf: 'daily' }) }, h(Ico, { name: 'undo', size: 14 })))
         actions.push(h('button', { key: 'p', className: '__dk_mini', title: n.pinned ? '取消置顶' : '置顶', 'aria-label': n.pinned ? '取消置顶' : '置顶', onClick: () => run('note.update', { id: n.id, pinned: !n.pinned }) }, h(Ico, { name: 'pin', size: 14 })))
         actions.push(h('button', {
           key: 'x', className: '__dk_mini', title: '移入垃圾箱', 'aria-label': '移入垃圾箱',
           onClick: async () => {
             const body = await run('note.delete', { id: n.id })
             if (!writeOk(body)) { say('没删掉,这条还在,再试一次'); return }
             say('已移入垃圾箱', { action: 'note.restore', payload: { id: n.id } })
           },
         }, h(Ico, { name: 'trash', size: 14 })))
       }
       return h('div', { key: n.id, className: '__dk_item' + (isLong ? ' __dk_item--ref' : '') }, [
         editing === n.id
           ? h('div', {
             key: 'edit', className: '__dk_form __dk_editform', onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelEdit() } }, 
             onPaste: (e) => {
               const src = clipboardImage(e.clipboardData)
               if (!src) return
               e.preventDefault(); e.stopPropagation()
               addPaste(src, 'edit')
             },
             onDragOver: (e) => { if (filesFromDataTransfer(e.dataTransfer).length) e.preventDefault() },
             onDrop: (e) => {
               const files = filesFromDataTransfer(e.dataTransfer)
               if (!files.length) return
               e.preventDefault(); e.stopPropagation()
               addFiles(files, null, 'edit')
             },
           }, [
             h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '编辑便签'), h('span', { key: 'b' }, '图片和文字一起改')]),
             h('textarea', {
               key: 't', className: '__dk_input __dk_area', rows: 5, value: editText,
               placeholder: '写点什么…(Ctrl/Cmd+Enter 保存)',
               onChange: (e) => setEditText(e.target.value),
               onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !isImeComposing(e)) { e.preventDefault(); saveEdit(n) } },
             }),
             editFiles.length ? h('div', { key: 'f', className: '__dk_editsection' }, [
               h('div', { key: 'h', className: '__dk_editsectionh' }, [
                 h('span', { key: 'a' }, '图片/附件'), h('span', { key: 'b' }, editFiles.length + ' 个'),
               ]),
               h(FileGrid, {
                 key: 'g', files: editFiles,
                 onOpen: (f) => setViewing(f),
                 onRemove: (f) => removeEditFile(n, f),
               }),
             ]) : null,
             h('div', { key: 'tools', className: '__dk_frow __dk_edittools' }, [
               h('button', {
                 key: 'add', className: '__dk_btn', type: 'button', disabled: busyFile,
                 onClick: () => editPicker.current && editPicker.current.click(),
               }, [h(Ico, { key: 'i', name: 'image', size: 13 }), ' 添加图片']),
               h('button', {
                 key: 'clip', className: '__dk_btn', type: 'button', disabled: busyFile,
                 onClick: () => readClipboard('edit'),
               }, [h(Ico, { key: 'i', name: 'clipboard', size: 13 }), ' 读剪贴板']),
               h('span', { key: 'tip', className: '__dk_hint' }, '删图后保存才会真清掉'),
             ]),
             h('input', {
               key: 'fi', ref: editPicker, type: 'file', multiple: true, style: { display: 'none' },
               onChange: (e) => { addFiles(e.target.files, null, 'edit'); e.target.value = '' },
             }),
             h('div', { key: 'r', className: '__dk_frow __dk_editacts' }, [
               h('button', {
                 key: 's', className: '__dk_btn p',
                 disabled: busySave || (!editText.trim() && !editFiles.length),
                 onClick: () => saveEdit(n),
               }, busySave ? '保存中…' : '保存修改'),
               h('button', { key: 'c', className: '__dk_btn', onClick: cancelEdit }, '取消'),
             ]),
           ])
           : h(React.Fragment, { key: 'v' }, [
             previewText ? h('div', {
               key: 't',
               className: '__dk_itext' + (isLong && !open ? ' __dk_clamp2' : ''),
               onClick: isLong ? () => setExpanded(open ? '' : n.id) : null,
               style: isLong ? { cursor: 'pointer' } : null,
               title: isLong && !open ? '点一下展开全文' : null,
             }, [
               n.pinned ? h('span', { key: 'pin', className: '__dk_pinico', title: '已置顶' }, h(Ico, { name: 'pin', size: 12 })) : null,
               mark ? highlight(previewText, mark) : previewText,
             ]) : null,
             filesOf(n).length
               ? h(FileGrid, { key: 'fg', files: filesOf(n), onOpen: (f) => setViewing(f) })
               : null,
             h('div', { key: 'm', className: '__dk_imeta' }, [
               h('span', { key: 'd' }, fmtWhen(n.updatedAt)),
               filesOf(n).length ? h('span', { key: 'fc' }, '· ' + filesOf(n).length + ' 个附件') : null,
               // 在垃圾箱里:说清楚什么时候会被自动清掉
               (state.trash || []).find((t) => t.kind === 'note' && t.id === n.id)
                 ? h('span', { key: 'tl', className: '__dk_expire' }, '· ' + daysText((state.trash || []).find((t) => t.kind === 'note' && t.id === n.id).daysLeft))
                 : null,
               isLong && !open ? h('span', { key: 'sz' }, '· ' + n.text.length + ' 字') : null,
               (n.tags && n.tags.length) ? h('span', { key: 'tags', className: '__dk_tag' }, '· ' + n.tags.join(' · ')) : null,
             ]),
             h('div', { key: 'act', className: '__dk_iact __dk_iact--bar' }, [
               h('button', {
                 key: 'cp', className: '__dk_mini', title: '复制', 'aria-label': '复制',
                 onClick: () => { if (copy(n.text)) { say('已复制到剪贴板'); run('note.touch', { id: n.id }) } },
               }, h(Ico, { name: 'copy', size: 14 })),
               ...actions,
             ]),
             moveId === n.id ? h(MoveChips, { key: 'mv', kind: 'note', id: n.id, run, notify: (t) => { setMoveId(''); say(t) } }) : null,
           ]),
       ])
     }

     // 分段即等级:L2 进行中(常规) / L3 长期资料(灰、可折叠) / 已完成(折叠不占位)
     const seg = (key, title, list) => {
       if (!list.length) return null
       const shown = list.slice(0, limit)
       const rest = list.length - shown.length
       return h('div', { key }, [
         h('div', { key: 'h', className: '__dk_sec' + (key === 'long' ? ' __dk_sec--ref' : '') }, [
           h('span', { key: 'a' }, title), h('span', { key: 'b' }, String(list.length)),
         ]),
         ...shown.map((n) => row(n, key)),
         // 超出就先给一截,点一下接着放 —— 比「自己去搜」符合直觉
         rest > 0
           ? h('div', { key: 'more', className: '__dk_more' }, [
             h('button', { key: 'b', className: '__dk_morebtn', onClick: () => setLimit((v) => v + PAGE) },
               '显示更多(还有 ' + rest + ' 条)'),
           ])
           : null,
       ])
     }

     // ---- 垃圾箱视图 ----
     if (view === 'trash') {
       const list = buckets.trash.filter(hit)
       return h('div', {
       onPaste: !openAdd && !editing ? (e) => {
         const src = clipboardImage(e.clipboardData)
         if (!src) return
         e.preventDefault(); e.stopPropagation()
         addPaste(src, 'draft')
       } : undefined,
       onDragOver: !openAdd && !editing ? (e) => { if (filesFromDataTransfer(e.dataTransfer).length) e.preventDefault() } : undefined,
       onDrop: !openAdd && !editing ? (e) => {
         const files = filesFromDataTransfer(e.dataTransfer)
         if (!files.length) return
         e.preventDefault(); e.stopPropagation()
         addFiles(files, null, 'draft')
       } : undefined,
     }, [
         h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
           h('input', { key: 'i', className: '__dk_input', placeholder: '搜索垃圾箱…', value: q, onChange: (e) => setQ(e.target.value) }),
           q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
         ])),
         h('div', { key: 'bar', className: '__dk_toolbar' }, [
           h('button', { key: 'b', className: '__dk_btn', onClick: () => { setView('main'); setQ('') } }, [h(Ico, { key: 'i', name: 'chevronLeft', size: 14 }), ' 返回']),
           h('span', { key: 'h', className: '__dk_hint' }, '删掉的都在这里,可恢复'),
         ]),
         list.length
           ? list.map((n) => row(n, 'trash'))
           : h('div', { key: 'e', className: '__dk_empty' }, [
             h('div', { key: 't', className: '__dk_emptytitle' }, '垃圾箱是空的'),
             h('div', { key: 'h', className: '__dk_note' }, '删掉的便签会先放这儿,想找回随时来。'),
           ]),
       ])
     }

     return h('div', {
       onPaste: !openAdd && !editing ? (e) => {
         const src = clipboardImage(e.clipboardData)
         if (!src) return
         e.preventDefault(); e.stopPropagation()
         addPaste(src, 'draft')
       } : undefined,
       onDragOver: !openAdd && !editing ? (e) => { if (filesFromDataTransfer(e.dataTransfer).length) e.preventDefault() } : undefined,
       onDrop: !openAdd && !editing ? (e) => {
         const files = filesFromDataTransfer(e.dataTransfer)
         if (!files.length) return
         e.preventDefault(); e.stopPropagation()
         addFiles(files, null, 'draft')
       } : undefined,
     }, [
       // 搜索在最上面:人找东西第一反应是搜
       h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
         h('input', {
           key: 'i', className: '__dk_input', type: 'search',
           placeholder: '搜便签、提醒、网页、保险库…', value: q,
           onChange: (e) => setQ(e.target.value),
           onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setQ('') } },
         }),
         q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空搜索', 'aria-label': '清空搜索', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
       ])),
       kw ? h('div', { key: 'qh', className: '__dk_qhint' }, '「' + q.trim() + '」· 命中 ' + (found ? found.total : 0) + ' 条') : null,
       h(Lightbox, { key: 'light', file: viewing, onClose: () => setViewing(null), notify }),
       h('div', { key: 'bar', className: '__dk_toolbar' }, [
         h('button', { key: 'a', className: '__dk_btn p', onClick: () => setOpenAdd((v) => !v) }, [h(Ico, { key: 'i', name: 'plus', size: 14 }), openAdd ? ' 收起' : ' 新便签']),
         h('button', {
           key: 'af', className: '__dk_btn', disabled: busyFile, title: '选图片或任意文件(也可以直接把文件拖到面板里)',
           onClick: () => { setOpenAdd(true); setTimeout(() => filePicker.current && filePicker.current.click(), 30) },
         }, [h(Ico, { key: 'i', name: 'image', size: 13 }), ' 附件']),
         h('button', {
           key: 'ca', className: '__dk_btn', title: '复制当前列表',
           onClick: () => {
             const allText = (kw ? searched : buckets.active.concat(buckets.long)).map((n) => (n.tags && n.tags.length ? '[' + n.tags.join(' ') + '] ' : '') + n.text).join('\n\n')
             if (copy(allText)) say('已复制 ' + (kw ? searched.length : buckets.active.length + buckets.long.length) + ' 条')
           },
         }, [h(Ico, { key: 'i', name: 'copy', size: 13 }), ' 复制']),
       ]),
       openAdd ? h('div', {
         key: 'form', className: '__dk_form', onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelAdd() } }, 
         // 表单里粘贴/拖文件:先挂在草稿上(你还想写两句),保存时一起落库
         onPaste: (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault(); e.stopPropagation()
           addPaste(src)
         },
         onDragOver: (e) => { e.preventDefault() },
         onDrop: (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           if (!files.length) return
           e.preventDefault(); e.stopPropagation()
           addFiles(files)
         },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '新便签'), h('span', { key: 'b' }, '长文自动进「长期资料」')]),
           h('textarea', {
             key: 't', className: '__dk_input __dk_area', rows: 4, autoFocus: true,
             placeholder: '写点什么…(Ctrl/Cmd+Enter 保存)', value: draft,
             onChange: (e) => setDraft(e.target.value),
             onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !isImeComposing(e)) { e.preventDefault(); add() } },
           }),
           h('input', { key: 'g2', className: '__dk_input', placeholder: '标签,空格分隔(可选)', value: tags, onChange: (e) => setTags(e.target.value) }),
         ]),
         h('div', { key: 'ft', className: '__dk_frow' }, [
           h('button', {
             key: 'p', className: '__dk_btn', disabled: busyFile,
             title: '选图片或任意文件', onClick: () => filePicker.current && filePicker.current.click(),
           }, [h(Ico, { key: 'i', name: 'image', size: 13 }), busyFile ? ' 传…' : ' 图片/文件']),
           h('button', { key: 'c2', className: '__dk_btn', disabled: busyFile, title: '读系统剪贴板(截图后不用切窗口)', onClick: readClipboard }, [h(Ico, { key: 'i', name: 'clipboard', size: 13 }), ' 读剪贴板']),
           h('span', { key: 'h', className: '__dk_hint' }, '也可以直接 Ctrl+V 或把文件拖进来'),
         ]),
         h('input', {
           key: 'fi', ref: filePicker, type: 'file', multiple: true, style: { display: 'none' },
           onChange: (e) => { addFiles(e.target.files); e.target.value = '' },
         }),
         draftFiles.length
           ? h('div', { key: 'df', className: '__dk_draftfiles' }, [
             h(FileGrid, { key: 'g', files: draftFiles, onRemove: dropDraftFile, onOpen: (f) => setViewing(f) }),
             h('div', { key: 'h', className: '__dk_hint' }, draftFiles.length + ' 个附件,和便签一起保存'),
           ])
           : null,
         h('div', { key: 'r', className: '__dk_frow' }, [
           h('button', { key: 's', className: '__dk_btn p', disabled: busySave || (!draft.trim() && !draftFiles.length), onClick: add }, busySave ? '保存中…' : '保存'),
           h('button', { key: 'c', className: '__dk_btn', onClick: cancelAdd }, '取消'),
         ]),
       ]) : null,

       // 搜索:平铺结果(便签 + 提醒标题 + 保险库标题)
       kw
         ? (searched.length
           ? searched.map((n) => row(n, n.shelf === 'long' && !n.archived ? 'long' : 'daily', kw))
           : (found && found.total
             ? null
             : h('div', { key: 'e', className: '__dk_empty' }, [
               h('div', { key: 't', className: '__dk_emptytitle' }, '没搜到「' + q.trim() + '」'),
               h('div', { key: 'h', className: '__dk_note' }, '换个词试试,或者把搜索清空看全部。'),
             ])))
         : null,
       kw && remHits.length
         ? h('div', { key: 'sr' }, [
           h('div', { key: 'h', className: '__dk_sec' }, [h('span', { key: 'a' }, '提醒里命中'), h('span', { key: 'b' }, String(remHits.length))]),
           ...remHits.slice(0, 5).map((r) => h('div', { key: r.id, className: '__dk_row' }, [
             h('div', { key: 'm', className: '__dk_rowmain' }, [
               h('div', { key: 't', className: '__dk_rt' }, r.title),
               h('div', { key: 's', className: '__dk_rm' }, reminderMeta(r)),
             ]),
           ])),
         ])
         : null,
       kw && linkHits.length
         ? h('div', { key: 'sl' }, [
           h('div', { key: 'h', className: '__dk_sec' }, [h('span', { key: 'a' }, '网页里命中'), h('span', { key: 'b' }, String(linkHits.length))]),
           ...linkHits.slice(0, 5).map((l) => h('div', { key: l.id, className: '__dk_row' }, [
             h('div', { key: 'm', className: '__dk_rowmain' }, [
               h('div', { key: 't', className: '__dk_rt' }, l.title),
               h('div', { key: 's', className: '__dk_rm' }, linkHost(l.url) + (l.group ? ' · ' + l.group : '')),
             ]),
           ])),
         ])
         : null,
       kw && fileHits.length
         ? h('div', { key: 'sf' }, [
           h('div', { key: 'h', className: '__dk_sec' }, [h('span', { key: 'a' }, '附件里命中'), h('span', { key: 'b' }, String(fileHits.length))]),
           h(FileGrid, { key: 'g', files: fileHits.slice(0, 12), onOpen: (f) => setViewing(f) }),
         ])
         : null,
       kw && secHits.length
         ? h('div', { key: 'ss' }, [
           h('div', { key: 'h', className: '__dk_sec __dk_sec--ref' }, [h('span', { key: 'a' }, '保险库里命中'), h('span', { key: 'b' }, String(secHits.length))]),
           ...secHits.slice(0, 5).map((x) => h('button', {
             key: x.id, type: 'button', className: '__dk_row __dk_rowbtn',
             title: '去保险库确认这条(会自动展开,30 秒后收起)',
             onClick: () => onGo && onGo('vault', { secretId: x.id }),
           }, [
             h('div', { key: 'm', className: '__dk_rowmain' }, [
               h('div', { key: 't', className: '__dk_rt' }, x.title),
               h('div', { key: 's', className: '__dk_rm' }, '保险库 · 点一下查看明文'),
             ]),
             h('span', { key: 'go', className: '__dk_qfgo' }, '确认'),
           ])),
         ])
         : null,
       kw && !secHits.length && !deepHits.length && !deepDone
         ? h('button', { key: 'deep', type: 'button', className: '__dk_qfdeep', disabled: deepBusy, onClick: deepFind },
           deepBusy ? '正在解密比对…' : '保险库标题没命中?在内容里再找一次')
         : null,
       kw && deepHits.length
         ? h('div', { key: 'sd' }, [
           h('div', { key: 'h', className: '__dk_sec __dk_sec--ref' }, [h('span', { key: 'a' }, '保险库内容里命中'), h('span', { key: 'b' }, String(deepHits.length))]),
           ...deepHits.slice(0, 5).map((x) => h('button', {
             key: x.id, type: 'button', className: '__dk_row __dk_rowbtn',
             title: '去保险库确认这条(会自动展开,30 秒后收起)',
             onClick: () => onGo && onGo('vault', { secretId: x.id }),
           }, [
             h('div', { key: 'm', className: '__dk_rowmain' }, [
               h('div', { key: 't', className: '__dk_rt' }, x.title),
               h('div', { key: 's', className: '__dk_rm' }, '保险库 · 内容命中'),
             ]),
             h('span', { key: 'go', className: '__dk_qfgo' }, '确认'),
           ])),
         ])
         : null,
       kw && deepDone && !deepHits.length
         ? h('div', { key: 'de', className: '__dk_qfempty' }, '保险库内容里也没有匹配的条目')
         : null,
       // 不搜索:两段
       kw ? null : seg('active', '进行中', buckets.active),
       kw ? null : seg('long', '长期资料', buckets.long),
       kw ? null : (buckets.active.length === 0 && buckets.long.length === 0
         ? h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, '还没有便签'),
           h('div', { key: 'h', className: '__dk_note' }, '点「新便签」写一条,或直接在页面上 Ctrl+V 贴一张截图。'),
           !openAdd ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             h('button', { key: 'nw', className: '__dk_btn', onClick: () => setOpenAdd(true) }, '写一条便签'),
           ]) : null,
         ])
         : null),

       // 已完成折叠 + 垃圾箱入口
       h('div', { key: 'foot', className: '__dk_foot' }, [
         buckets.done.length
           ? h('button', { key: 'd', className: '__dk_chip', onClick: () => setShowDone((v) => !v) },
             (showDone ? '收起已完成' : '显示已完成') + ' (' + (counts.done || 0) + ')')
           : null,
         buckets.archived.length
           ? h('button', { key: 'ar', className: '__dk_chip', onClick: () => setShowArchived((v) => !v) },
             (showArchived ? '收起归档' : '已归档') + ' (' + buckets.archived.length + ')')
           : null,
         h('span', { key: 'sp', className: '__dk_spacer' }),
         h('button', { key: 't', className: '__dk_chip', onClick: () => { setView('trash'); setQ('') } },
           '垃圾箱 (' + (counts.trash || 0) + ')'),
       ]),
       showDone && !kw ? buckets.done.map((n) => row(n, 'done')) : null,
       showArchived && !kw ? buckets.archived.map((n) => row(n, 'daily')) : null,
     ])
   }

   // ---------------------------------------------------------------- 网页页
   /**
    * 网页收藏 = 手机桌面那种格子:一个图标 + 名字,点一下在新标签页打开。
    * 图标优先用用户填的(emoji 或图片地址),否则用「首字 + 按域名算出来的底色」,
    * 这样同一个站点永远是同一个颜色,不联网也能一眼认出来。
    */
   function linkHost(url) {
     return String(url || '').replace(/^https?:\/\//i, '').split('/')[0].replace(/^www\./i, '')
   }

   function linkHue(url) {
     const host = linkHost(url)
     let h = 0
     for (let i = 0; i < host.length; i++) h = (h * 31 + host.charCodeAt(i)) % 360
     return h
   }

   function linkInitial(l) {
     const t = String((l && l.title) || '').trim() || linkHost(l && l.url)
     if (!t) return '?'
     // 中文取第一个字,英文取首字母(「GitHub」→ G,别搞成 GI)
     return t.slice(0, 1).toUpperCase()
   }

   function isImageIcon(icon) {
     return /^(https?:\/\/|data:image\/)/i.test(String(icon || ''))
   }

   /** 打开一次:记一笔(用于「最近用的排前面」),然后交给系统浏览器。 */
   function openLink(run, l, notify) {
     run('link.touch', { id: l.id })
     // 弹窗被拦时绝不能 location.href:那会把 DSH 整个页面换成目标网站。
     if (!openInNewTab(l.url)) {
       try { navigator.clipboard.writeText(l.url) } catch {}
       if (notify) notify('浏览器拦了新窗口,链接已复制')
     }
   }

   /**
    * 复制链接:一键到手,自己去别处粘。
    * 非 https / 文档没焦点时 navigator.clipboard 会拒绝,所以留一条选中复制的退路。
    */
   async function copyLinkUrl(l, notify) {
     const text = String(l.url || '')
     const said = (ok) => {
       if (notify) notify(ok ? '链接已复制:' + linkHost(text) : '复制被拦了,手动选一下:' + text)
     }
     try {
       await navigator.clipboard.writeText(text)
       said(true)
       return
     } catch { /* 落到下面的兜底 */ }
     try {
       const ta = document.createElement('textarea')
       ta.value = text
       ta.setAttribute('readonly', '')
       ta.style.position = 'fixed'
       ta.style.top = '-1000px'
       ta.style.opacity = '0'
       document.body.appendChild(ta)
       ta.select()
       const ok = document.execCommand('copy')
       document.body.removeChild(ta)
       said(!!ok)
     } catch {
       said(false)
     }
   }

   /** 卡片右上角的小按钮组:复制 / 编辑 / 删除。 */
   function linkActions(l, run, onEdit, notify, size) {
     return h('div', { key: 'act', className: '__dk_appact' }, [
       h('button', {
         key: 'c', className: '__dk_mini', title: '复制链接', 'aria-label': '复制链接',
         onClick: () => copyLinkUrl(l, notify),
       }, h(Ico, { name: 'copy', size })),
       h('button', {
         key: 'e', className: '__dk_mini', title: '编辑', 'aria-label': '编辑',
         onClick: () => onEdit(l),
       }, h(Ico, { name: 'edit', size })),
       h('button', {
         key: 'x', className: '__dk_mini', title: '移入垃圾箱', 'aria-label': '移入垃圾箱',
         onClick: async () => {
           const body = await run('link.delete', { id: l.id })
           if (!writeOk(body)) { if (notify) notify('没删掉,这个网页还在'); return }
           if (notify) notify('已移入垃圾箱', { action: 'link.restore', payload: { id: l.id } })
         },
       }, h(Ico, { name: 'x', size })),
     ])
   }

   /**
    * 一个网页。
    * compact(首页「常去」):一个图标 + 名字,占地方小。
    * card(网页页):图标 / 标题 / 域名一行,底下固定留三行简介的版面 ——
    *   收藏网页是为了记住「它是干嘛的」,简介不够看就等于没存。
    */
   function LinkTile({ l, run, onEdit, notify, favicons, card, query }) {
     const custom = String(l.icon || '').trim()
     const img = isImageIcon(custom) ? custom : ''
     const emoji = custom && !img ? custom : ''
     const showFav = !custom && favicons
     // 图标要么是图,要么是首字 —— 之前两者同时渲染,字母就压在 favicon 下面。
     const [iconFailed, setIconFailed] = useState(false)
     const src = iconFailed ? '' : (img || (showFav ? 'https://icons.duckduckgo.com/ip3/' + linkHost(l.url) + '.ico' : ''))
     const icon = h('button', {
       key: 'b', className: '__dk_app',
       // 单色:不再按域名取色,格子一律纸底墨字,靠描边和名字区分
       style: null,
       onClick: () => openLink(run, l, notify),
       title: '打开 ' + l.url,
       'aria-label': '打开 ' + l.title,
     }, [
       src
         ? h('img', {
           key: 'f', className: '__dk_appimg', src, alt: '',
           loading: 'lazy', decoding: 'async',
           onError: () => setIconFailed(true),
         })
         : h('span', { key: 'c', className: '__dk_appchar', style: (custom || emoji) ? { fontSize: '22px' } : null }, emoji || linkInitial(l)),
       l.pinned ? h('span', { key: 'p', className: '__dk_apppin', title: '已置顶' }, h(Ico, { name: 'pin', size: 11 })) : null,
     ])

     if (!card) {
       return h('div', { className: '__dk_tile', title: l.url },
         h('div', { key: 'w', className: '__dk_appbtn' }, [icon, linkActions(l, run, onEdit, notify, 11)]),
         h('div', { key: 'n', className: '__dk_appname' }, l.title),
         l.note ? h('div', { key: 'nt', className: '__dk_appnote', title: l.note }, l.note) : null,
       )
     }

     const note = String(l.note || '').trim()
     return h('div', { key: l.id, className: '__dk_tile __dk_tile--card', title: l.url },
       h('div', { key: 'top', className: '__dk_cardtop' }, [
         icon,
         h('div', { key: 'tx', className: '__dk_cardtext' }, [
           h('div', { key: 'n', className: '__dk_appname', title: '打开 ' + l.url, onClick: () => openLink(run, l, notify) }, query ? highlight(l.title, query) : l.title),
           h('div', { key: 'u', className: '__dk_cardhost', title: l.url }, linkHost(l.url)),
         ]),
       ]),
       h('div', {
         key: 'nt',
         className: '__dk_appnote' + (note ? '' : ' __dk_appnote--empty'),
         title: note || '',
       }, note || '还没写简介 —— 点编辑补一句,以后一眼就知道这站干嘛用'),
       linkActions(l, run, onEdit, notify, 12),
     )
   }

   const LINK_PRESET_GROUPS = ['AI 工具', '开发代码', '设计素材', '网络工具', '效率工具', '影音娱乐', '学习资讯']

   function LinksPage({ state, run, notify, focus }) {
     const links = state.links || []
     const trashed = state.trashedLinks || []
     const groups = (state.linkGroups && state.linkGroups.groups) || []
     const ungrouped = (state.linkGroups && state.linkGroups.ungrouped) || 0
     const [group, setGroup] = useState('')          // '' = 全部
     const [q, setQ] = useState(focus && focus.query ? focus.query : '')
     useEffect(() => {
       if (focus && focus.query) setQ(focus.query)
     }, [focus && focus.query])
     const [view, setView] = useState('all')         // all | trash
     const [busySave, setBusySave] = useState(false)  // 保存中:按钮换字,挡住连点两个「新网页」
     const [busyGroup, setBusyGroup] = useState(false)
     const [form, setForm] = useState(null)          // { id?, title, url, group, icon }
     const say = (text, undo) => { if (notify) notify(text, undo) }
     const favicons = !!(state.settings && state.settings.linkFavicons)
     const groupChoices = Array.from(new Set([...groups.map((g) => g.name), ...LINK_PRESET_GROUPS])).slice(0, 8)
     const canAutoGroup = links.length > 0 && (
       ungrouped > 0 || links.some((l) => /^(?:github|gitlab)(?:\.com)?$/i.test(String(l.title || '').trim()))
     )
     const autoGroup = async () => {
       if (busyGroup) return
       setBusyGroup(true)
       try {
         const body = await run('link.autoGroup', {})
         if (!writeOk(body)) { say('自动分类没跑通,再试一次'); return }
         const r = body.result || {}
         if (r.changed > 0) {
           const parts = []
           if (r.grouped) parts.push('归类 ' + r.grouped + ' 个')
           if (r.retitled) parts.push('补全标题 ' + r.retitled + ' 个')
           say('已智能整理:' + (parts.join(' · ') || ('更新 ' + r.changed + ' 个网页')))
         } else {
           say('所有网页都已经按功能归类好了')
         }
       } finally { setBusyGroup(false) }
     }

     const ql = q.trim().toLowerCase()
     const variants = ql ? searchVariants(ql) : []
     const shown = links.filter((l) => {
       if (group && (group === '\u0000' ? !!l.group : l.group !== group)) return false
       if (ql && !searchMatch(l.title, variants) && !searchMatch(l.url, variants) && !searchMatch(l.note, variants) && !searchMatch(l.group, variants)) return false
       return true
     })

     const startAdd = () => setForm({ title: '', url: '', group: group && group !== '\u0000' ? group : '', icon: '', note: '', pinned: false })
     const startEdit = (l) => setForm({ id: l.id, title: l.title, url: l.url, group: l.group, icon: l.icon || '', note: l.note || '', pinned: !!l.pinned })
     const save = async () => {
       const f = form || {}
       const title = String(f.title || '').trim()
       const url = String(f.url || '').trim()
       if (!url) { say('先填个网址'); return }
       const payload = { title, url, group: f.group || '', icon: f.icon || '', note: f.note || '', pinned: !!f.pinned }
       setBusySave(true)
       let body = null
       try {
         body = f.id
           ? await run('link.update', { id: f.id, ...payload })
           : await run('link.add', payload)
       } finally { setBusySave(false) }
       // 没存上就把表单留着:关掉等于让用户重填一遍网址和简介
       if (!writeOk(body)) { say('没存上,表单还留着,再点一次保存'); return }
       const deduped = body.result && body.result.deduped
       setForm(null)
       if (f.id) say('已保存')
       else say(deduped ? '这个网址已经收过了,已顶到前面' : '已收藏网页')
     }

     // ---- 垃圾箱 ----
     if (view === 'trash') {
       return h(React.Fragment, null, [
         h('div', { key: 'bar', className: '__dk_toolbar' }, [
           h('button', { key: 'b', className: '__dk_btn', onClick: () => setView('all') }, [h(Ico, { key: 'i', name: 'chevronLeft', size: 14 }), ' 返回']),
           h('span', { key: 'h', className: '__dk_hint' }, '删掉的网页都在这里,可恢复'),
         ]),
         trashed.length
           ? trashed.map((l) => h('div', { key: l.id, className: '__dk_item' }, [
             h('div', { key: 't', className: '__dk_itop' }, [
               h('div', { key: 'x', className: '__dk_itext' }, l.title),
               h('div', { key: 'act', className: '__dk_iact' }, [
                 h('button', { key: 'rs', className: '__dk_mini', title: '恢复', onClick: () => run('link.restore', { id: l.id }) }, h(Ico, { name: 'undo', size: 15 })),
                 h(InlineConfirmBtn, { key: 'pg', title: '彻底删除', confirmText: '彻底删除', onConfirm: () => run('link.purge', { id: l.id }) }),
               ]),
             ]),
             h('div', { key: 'm', className: '__dk_imeta' }, [h('span', { key: 'u' }, linkHost(l.url)), h('span', { key: 'd' }, '删除于 ' + fmtWhen(l.deletedAt))]),
           ]))
           : h('div', { key: 'e', className: '__dk_empty' }, [
             h('div', { key: 't', className: '__dk_emptytitle' }, '垃圾箱是空的'),
             h('div', { key: 'h', className: '__dk_note' }, '删掉的网页会先放这儿,想找回随时来。'),
           ]),
       ])
     }

     return h(React.Fragment, null, [
       links.length >= 4 || ql
         ? h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
           h('input', {
             key: 'i', className: '__dk_input', type: 'search',
             placeholder: '搜网页标题、网址或备注…', value: q,
             onChange: (e) => setQ(e.target.value),
             onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setQ('') } },
           }),
           q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空', 'aria-label': '清空搜索', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
         ]))
         : null,
       h('div', { key: 'bar', className: '__dk_toolbar' }, [
         h('button', { key: 'a', className: '__dk_btn p', onClick: startAdd }, [h(Ico, { key: 'i', name: 'plus', size: 14 }), ' 新网页']),
         canAutoGroup
           ? h('button', {
             key: 'ag', className: '__dk_btn', disabled: busyGroup,
             title: '按功能用途自动归类未分类网页,并补全 GitHub 仓库名',
             onClick: autoGroup,
           }, [h(Ico, { key: 'i', name: 'grid', size: 13 }), busyGroup ? ' 归类中…' : ' 智能分类'])
           : null,
         h('span', { key: 'h', className: '__dk_hint' }, links.length + ' 个 · ' + groups.length + ' 个分类'),
       ]),

       form ? h('div', { key: 'form', className: '__dk_form', onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setForm(null) } }, }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, form.id ? '编辑网页' : '收藏一个网页'), h('span', { key: 'b' }, '点一下就能跳')]),
           h('input', {
             key: 'u', className: '__dk_input', autoFocus: true, placeholder: '网址(example.com 也行)',
             value: form.url, onChange: (e) => setForm((f) => ({ ...f, url: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); save() } },
           }),
           h('input', {
             key: 't', className: '__dk_input', placeholder: '叫什么(不填就用域名)',
             value: form.title, onChange: (e) => setForm((f) => ({ ...f, title: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); save() } },
           }),
           h('input', {
             key: 'g2', className: '__dk_input', placeholder: '分类(可选,如「工作」「工具」)',
             value: form.group, onChange: (e) => setForm((f) => ({ ...f, group: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); save() } },
           }),
           h('div', { key: 'gp', className: '__dk_collpick' }, [
             h('span', { key: 'l', className: '__dk_collpicklabel' }, '快速选'),
             ...groupChoices.map((name) => h('button', {
               key: 'g-' + name, type: 'button',
               className: '__dk_collbtn' + (String(form.group || '').trim() === name ? ' on' : ''),
               onClick: () => setForm((f) => ({ ...f, group: name })),
             }, name)),
             String(form.group || '').trim()
               ? h('button', { key: 'clr', type: 'button', className: '__dk_collclear', onClick: () => setForm((f) => ({ ...f, group: '' })) }, '清空')
               : null,
           ]),
           h('input', {
             key: 'i', className: '__dk_input', placeholder: '图标(可选:一个 emoji,或图片地址)',
             value: form.icon, onChange: (e) => setForm((f) => ({ ...f, icon: e.target.value })),
           }),
           h('textarea', {
             key: 'nt', className: '__dk_input __dk_textarea', rows: 3,
             placeholder: '简介(可选,Ctrl/Cmd+Enter 保存)。卡片上留三行位置',
             value: form.note || '', onChange: (e) => setForm((f) => ({ ...f, note: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !isImeComposing(e)) { e.preventDefault(); save() } },
           }),
           h('div', { key: 'pin', className: '__dk_groupchips', style: { padding: '2px 0 0' } }, [
             h('button', {
               key: 'p', className: '__dk_chip' + (form.pinned ? ' on' : ''),
               onClick: () => setForm((f) => ({ ...f, pinned: !f.pinned })),
             }, [h(Ico, { key: 'i', name: 'pin', size: 12 }), form.pinned ? ' 已置顶' : ' 置顶']),
           ]),
           form.id ? h(MoveChips, { key: 'mv', kind: 'link', id: form.id, run, notify: (t) => { setForm(null); say(t) } }) : null,
         ]),
         h('div', { key: 'r', className: '__dk_frow' }, [
           h('button', { key: 's', className: '__dk_btn p', disabled: busySave || !String(form.url || '').trim(), onClick: save }, busySave ? '保存中…' : '保存'),
           h('button', { key: 'c', className: '__dk_btn', onClick: () => setForm(null) }, '取消'),
         ]),
       ]) : null,

       // 分类 chips:全部 / 各分类 / 未分类
       h('div', { key: 'chips', className: '__dk_groupchips' }, [
         h('button', { key: 'all', className: '__dk_chip' + (group === '' ? ' on' : ''), onClick: () => setGroup('') }, '全部 ' + links.length),
         ...groups.map((g) => h('button', {
           key: g.name, className: '__dk_chip' + (group === g.name ? ' on' : ''), onClick: () => setGroup(g.name),
         }, g.name + ' ' + g.count)),
         ungrouped ? h('button', { key: 'none', className: '__dk_chip' + (group === '\u0000' ? ' on' : ''), onClick: () => setGroup('\u0000') }, '未分类 ' + ungrouped) : null,
       ]),

       shown.length
         ? h('div', { key: 'grid', className: '__dk_grid __dk_grid--links' }, shown.map((l) => h(LinkTile, {
           key: l.id, l, run, notify, favicons, onEdit: startEdit, card: true, query: q.trim(),
         })))
         : h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, ql ? '没找到匹配的网页' : (links.length ? '这个分类还是空的' : '还没有收藏网页')),
           h('div', { key: 'h', className: '__dk_note' }, ql
             ? '换个关键词试试,或清空搜索看全部。'
             : (links.length
               ? '点「新网页」加一个,或者在上面把这条的分类改掉。'
               : '点「新网页」手动加;也可以在首页说一句「收藏 https://example.com 分类:工具」。')),
           !form ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             ql
               ? h('button', { key: 'rs', className: '__dk_btn', onClick: () => setQ('') }, '清空搜索')
               : h('button', { key: 'nw', className: '__dk_btn', onClick: startAdd }, '收藏一个网页'),
           ]) : null,
         ]),

       h('div', { key: 'foot', className: '__dk_foot' }, [
         h('span', { key: 'sp', className: '__dk_spacer' }),
         h('button', { key: 't', className: '__dk_chip', onClick: () => setView('trash') }, '垃圾箱 (' + (state.linkCounts ? state.linkCounts.trash : trashed.length) + ')'),
       ]),
     ])
   }

   // ---------------------------------------------------------------- 保险库页
   /** 明文在屏幕上停留多久自动收起。人看一眼就够,不该一直亮着。 */
   const VAULT_HIDE_MS = 30000
   const VAULT_PRESET_COLLECTIONS = ['谷歌账号', '梯子订阅', 'AI 与 API', '开发与云', '网盘与资源', '邮箱与社交']

   /** 把解密后的条目摊平成一整段文本,给编辑用。 */
   function secretText(entry) {
     const fields = (entry && entry.fields) || {}
     if (fields['内容'] && Object.keys(fields).length === 1) return fields['内容']
     const lines = Object.entries(fields).map(([k, v]) => k + ': ' + v)
     if (entry && entry.note) lines.push(entry.note)
     return lines.join('\n')
   }

   /** 保险库里有哪些合集、各多少条;空合集不单独留记录。 */
   function secretCollections(secrets) {
     const counts = new Map()
     let ungrouped = 0
     for (const s of secrets || []) {
       const name = String(s.collection || '').trim()
       if (!name) { ungrouped++; continue }
       counts.set(name, (counts.get(name) || 0) + 1)
     }
     return {
       list: [...counts.entries()]
         .map(([name, count]) => ({ name, count }))
         .sort((a, b) => a.name.localeCompare(b.name, 'zh')),
       ungrouped,
     }
   }

   function VaultPage({ state, run, notify, focus }) {
     const [moving, setMoving] = useState('')
     const [openAdd, setOpenAdd] = useState(false)
     const [busySave, setBusySave] = useState(false)   // 加密写盘也是异步的:给个「保存中…」,别连点两次
     const [busyFile, setBusyFile] = useState(false)
     const [busyOrg, setBusyOrg] = useState(false)
     const [dropOver, setDropOver] = useState('')      // '' | 'add' | 'edit'
     const [title, setTitle] = useState('')
     const [body, setBody] = useState('')
     const [addCollection, setAddCollection] = useState('')
     const [q, setQ] = useState('')
     const [collection, setCollection] = useState('')   // '' = 全部, '\u0000' = 未分类
     const [chipsOpen, setChipsOpen] = useState(false)
     const [limit, setLimit] = useState(30)
     const [dragging, setDragging] = useState('')
     const [dragOver, setDragOver] = useState('')
     const [revealed, setRevealed] = useState({})
     const [editing, setEditing] = useState(null)   // { id, title, body, collection, files, removed, added }
     const [draftFiles, setDraftFiles] = useState([])
     const [viewing, setViewing] = useState(null)
     const filePicker = useRef(null)
     const editPicker = useRef(null)
     const timers = useRef({})
     const secrets = state.secrets || []
     const say = (text, undo) => { if (notify) notify(text, undo) }
     const groups = secretCollections(secrets)
     const collChoices = Array.from(new Set([...groups.list.map((g) => g.name), ...VAULT_PRESET_COLLECTIONS])).slice(0, 8)
     const collParam = collection === '\u0000' ? '' : collection
     const dragEnabled = !q.trim() && collection !== ''
     // 合集少时全铺开;多了先收一部分,把「全部/未分类」和常用入口留在第一屏。
     const CHIP_LIMIT = 3
     const selectedGroup = collection && collection !== '\u0000' ? collection : ''
     const baseGroups = chipsOpen ? groups.list : groups.list.slice(0, CHIP_LIMIT)
     const hiddenSelected = selectedGroup && !baseGroups.some((g) => g.name === selectedGroup)
       ? groups.list.find((g) => g.name === selectedGroup)
       : null
     const visibleGroups = hiddenSelected ? [...baseGroups, hiddenSelected] : baseGroups
     const canCollapse = groups.list.length > CHIP_LIMIT

     // 页面关掉/切走时把计时器全清掉,别在卸载之后还去 setState
     useEffect(() => () => {
       for (const t of Object.values(timers.current)) clearTimeout(t)
       timers.current = {}
     }, [])

     // 切换合集/搜索时回到第一页,别让人看见「显示更多」后面接着旧列表
     useEffect(() => { setLimit(30) }, [collection, q])

     // 不逼用户拆字段:支持直接贴分栏卡密 / 键值行 / 自由文本,后台自动结构化并整段加密
     const add = async () => {
       if ((!title.trim() && !draftFiles.length) || busySave || busyFile) return
       setBusySave(true)
       try {
         const res = await run('secret.add', {
           title: title.trim() || '未命名条目', body,
           collection: addCollection.trim(),
           files: draftFiles.map((f) => f.id),
         })
         // 加密写盘失败时别清空表单:内容只在输入框里,清掉就找不回来了
         if (!writeOk(res)) { say('没存上,内容还在这里,再点一次加密保存'); return }
         setTitle(''); setBody(''); setAddCollection(''); setDraftFiles([]); setOpenAdd(false)
         say('已加密保存')
       } finally { setBusySave(false) }
     }
     const attachMetas = (metas) => {
       if (!metas || !metas.length) return
       setDraftFiles((cur) => [...cur, ...metas].slice(0, 12))
       setOpenAdd(true)
       setAddCollection((cur) => cur || (collection && collection !== '\u0000' ? collection : ''))
     }
     /** 保险库的附件:落盘前直接走 AES-256-GCM 加密,不留明文临时文件。 */
     const addFiles = async (list) => {
       const picked = Array.from(list || []).slice(0, 8)
       if (!picked.length) return
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, pickFileName(f), { secret: true })))
         attachMetas(metas)
       } catch (e) { say('没存上:' + String((e && e.message) || e)) }
       finally { setBusyFile(false) }
     }
     /** 和便签一样:文件优先,其次 data URL / 网页图片;本地路径只提示,不粘文字。 */
     const addPaste = async (src) => {
       if (!src) return
       if (src.files) return addFiles(src.files)
       if (src.localPath) { setOpenAdd(true); say(LOCAL_PASTE_TIP); return }
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file), { secret: true })
         } else if (src.url) {
           meta = await uploadFromUrl(src.url, { secret: true })
         }
         attachMetas(meta ? [meta] : [])
       } catch (e) { say('图片没贴进来:' + String((e && e.message) || e)) }
       finally { setBusyFile(false) }
     }
     const dropDraftFile = (f) => {
       setDraftFiles((cur) => cur.filter((x) => x.id !== f.id))
       if (f && f.id) run('file.delete', { id: f.id })
     }
     const cancelAdd = () => {
       for (const f of draftFiles) { if (f && f.id) run('file.delete', { id: f.id }) }
       setDraftFiles([])
       setOpenAdd(false)
     }
     const addEditFiles = async (list) => {
       const picked = Array.from(list || []).slice(0, 8)
       if (!picked.length) return
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, pickFileName(f), { secret: true })))
         setEditing((cur) => cur ? {
           ...cur,
           files: [...(cur.files || []), ...metas].slice(0, 12),
           added: [...(cur.added || []), ...metas.map((m) => m.id)],
         } : cur)
       } catch (e) { say('没存上:' + String((e && e.message) || e)) }
       finally { setBusyFile(false) }
     }
     const addEditPaste = async (src) => {
       if (!src) return
       if (src.files) return addEditFiles(src.files)
       if (src.localPath) { say(LOCAL_PASTE_TIP); return }
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file), { secret: true })
         } else if (src.url) {
           meta = await uploadFromUrl(src.url, { secret: true })
         }
         if (meta) {
           setEditing((cur) => cur ? {
             ...cur,
             files: [...(cur.files || []), meta].slice(0, 12),
             added: [...(cur.added || []), meta.id],
           } : cur)
         }
       } catch (e) { say('图片没贴进来:' + String((e && e.message) || e)) }
       finally { setBusyFile(false) }
     }
     const dropEditFile = (f) => {
       if (!f || !f.id) return
       setEditing((cur) => {
         if (!cur) return cur
         const isNew = (cur.added || []).includes(f.id)
         if (isNew) run('file.delete', { id: f.id })
         return {
           ...cur,
           files: (cur.files || []).filter((x) => x.id !== f.id),
           added: (cur.added || []).filter((id) => id !== f.id),
           removed: isNew ? (cur.removed || []) : [...(cur.removed || []), f.id],
         }
       })
     }
     const cancelEdit = () => {
       if (editing && editing.added) {
         for (const id of editing.added) run('file.delete', { id })
       }
       setEditing(null)
     }
     const autoOrganize = async () => {
       if (busyOrg) return
       setBusyOrg(true)
       try {
         const res = await run('secret.autoOrganize', {})
         if (!writeOk(res)) { say('整理失败,请再试一次'); return }
         const r = res.result || {}
         if (r.changed > 0) {
           const parts = []
           if (r.grouped) parts.push('归类 ' + r.grouped + ' 条')
           if (r.retitled) parts.push('修正标题 ' + r.retitled + ' 条')
           if (r.restructured) parts.push('拆分字段 ' + r.restructured + ' 条')
           say('已智能整理:' + (parts.join(' · ') || ('整理 ' + r.changed + ' 条')))
         } else {
           say('保险库条目都已经整理得很整齐了')
         }
       } finally { setBusyOrg(false) }
     }
     const startAdd = () => {
       if (openAdd) { cancelAdd(); return }
       setOpenAdd(true)
       setAddCollection(collection && collection !== '\u0000' ? collection : '')
     }
     const hide = (id) => {
       if (timers.current[id]) { clearTimeout(timers.current[id]); delete timers.current[id] }
       setRevealed((cur) => ({ ...cur, [id]: null }))
     }
     const reveal = async (id) => {
       if (revealed[id]) { hide(id); return }
       const body = await run('secret.get', { query: id })
       if (!body || !body.result) return
       setRevealed((cur) => ({ ...cur, [id]: body.result }))
       // 30 秒没用就自动收起来(再点一下「显示」可以继续看)
       if (timers.current[id]) clearTimeout(timers.current[id])
       timers.current[id] = setTimeout(() => { delete timers.current[id]; setRevealed((cur) => ({ ...cur, [id]: null })) }, VAULT_HIDE_MS)
     }

     const ql = q.trim()
     const variants = ql ? searchVariants(ql) : []
     const filtered = secrets.filter((s) => !collection || (collection === '\u0000' ? !s.collection : s.collection === collection))
     const ordered = filtered.slice().sort((a, b) =>
       (Number(a.order) || 0) - (Number(b.order) || 0)
       || (b.updatedAt || 0) - (a.updatedAt || 0))
     const matched = ql
       ? ordered.filter((s) => searchMatch(s.title, variants) || searchMatch(s.collection, variants))
       : ordered
     const shown = matched.slice(0, limit)
     const indexOf = new Map(ordered.map((s, i) => [s.id, i]))

     const reorder = async (ids) => {
       if (!ids || ids.length < 2) return
       const r = await run('secret.reorder', { collection: collParam, ids })
       if (r) say('顺序已保存')
     }
     const moveOne = (id, dir) => {
       if (!dragEnabled) return
       const ids = ordered.map((s) => s.id)
       const i = ids.indexOf(id)
       const j = i + dir
       if (i < 0 || j < 0 || j >= ids.length) return
       const [x] = ids.splice(i, 1)
       ids.splice(j, 0, x)
       reorder(ids)
     }
     const dropOn = (targetId, fromId) => {
       const source = fromId || dragging
       if (!dragEnabled || !source || source === targetId) return
       const ids = ordered.map((s) => s.id)
       const from = ids.indexOf(source)
       const to = ids.indexOf(targetId)
       if (from < 0 || to < 0) return
       const [x] = ids.splice(from, 1)
       ids.splice(to, 0, x)
       setDragging(''); setDragOver('')
       reorder(ids)
     }

     // 从快搜点「确认」进来:滚到那条并展开,看完 30 秒自动收起。
     useEffect(() => {
       const id = focus && focus.secretId
       if (!id) return undefined
       const t = setTimeout(() => {
         const el = Array.from(document.querySelectorAll('[data-dk-secret]')).find((x) => x.getAttribute('data-dk-secret') === id)
         if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
         reveal(id)
       }, 80)
       return () => clearTimeout(t)
     }, [focus && focus.secretId])

     /** 合集输入框下面的快捷入口:合并已有合集与常用预设,点一下直接选。 */
     const collectionSuggest = (value, onChange) => h('div', { className: '__dk_collpick' }, [
       h('span', { key: 'l', className: '__dk_collpicklabel' }, '快速选'),
       ...collChoices.map((name) => h('button', {
         key: 'g-' + name, type: 'button',
         className: '__dk_collbtn' + (String(value || '').trim() === name ? ' on' : ''),
         onClick: () => onChange(name),
       }, name)),
       String(value || '').trim()
         ? h('button', { key: 'clear', type: 'button', className: '__dk_collclear', onClick: () => onChange('') }, '清空')
         : null,
     ])

     const saveEdit = async () => {
       if (!editing || busySave || busyFile || !editing.title.trim()) return
       if (!String(editing.body || '').trim() && !(editing.files && editing.files.length)) return
       setBusySave(true)
       try {
         const res = await run('secret.update', {
           query: editing.id,
           title: editing.title.trim(),
           body: editing.body,
           collection: String(editing.collection || '').trim(),
           files: (editing.files || []).map((f) => f.id),
           removeFiles: editing.removed || [],
         })
         if (!writeOk(res)) { say('没存上,内容还在编辑框里,再点一次保存'); return }
         setEditing(null)
         say('已更新并重新加密')
       } finally { setBusySave(false) }
     }

     return h(React.Fragment, null, [
       h(Lightbox, { key: 'light', file: viewing, onClose: () => setViewing(null), notify }),
       h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
         h('input', {
           key: 'i', className: '__dk_input', placeholder: '搜保险库标题或合集…', value: q,
           onChange: (e) => setQ(e.target.value),
         }),
         q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
       ])),
       h('div', { key: 'vhead', className: '__dk_vaulthead' }, [
         h('div', { key: 's', className: '__dk_vaultstats' }, [
           h('strong', { key: 'n' }, secrets.length + ' 条'),
           h('span', { key: 'd1', className: '__dk_statdot' }, '·'),
           h('span', { key: 'c' }, groups.list.length + ' 个合集'),
           h('span', { key: 'lk', className: '__dk_vaultlock' }, [h(Ico, { key: 'i', name: 'lock', size: 11 }), 'AES-256-GCM']),
         ]),
         h('div', { key: 'a', className: '__dk_vaultacts' }, [
           h('button', { key: 'a', className: '__dk_btn p', onClick: startAdd }, [h(Ico, { key: 'i', name: 'plus', size: 14 }), openAdd ? ' 收起' : ' 新条目']),
           h('button', {
             key: 'af', className: '__dk_btn', title: '给新条目加附件(截图/文件,落盘即加密)',
             onClick: () => {
               setOpenAdd(true)
               setAddCollection((cur) => cur || (collection && collection !== '\u0000' ? collection : ''))
               setTimeout(() => filePicker.current && filePicker.current.click(), 30)
             },
           }, [h(Ico, { key: 'i', name: 'image', size: 13 }), ' 附件']),
           secrets.length
             ? h('button', {
               key: 'org', className: '__dk_btn', disabled: busyOrg,
               title: '自动归类未分类条目、修正卡密模板脏标题并拆分可复制字段',
               onClick: autoOrganize,
             }, [h(Ico, { key: 'i', name: 'grid', size: 13 }), busyOrg ? ' 整理中…' : ' 智能整理'])
             : null,
         ]),
       ]),
       h('div', { key: 'chips', className: '__dk_groupchips' }, [
         h('button', { key: 'all', className: '__dk_chip' + (collection === '' ? ' on' : ''), onClick: () => setCollection('') }, '全部 ' + secrets.length),
         ...visibleGroups.map((g) => h('button', {
           key: g.name, className: '__dk_chip' + (collection === g.name ? ' on' : ''), onClick: () => setCollection(g.name),
         }, g.name + ' ' + g.count)),
         groups.ungrouped ? h('button', { key: 'none', className: '__dk_chip' + (collection === '\u0000' ? ' on' : ''), onClick: () => setCollection('\u0000') }, '未分类 ' + groups.ungrouped) : null,
         canCollapse ? h('button', {
           key: 'morechips', className: '__dk_chip __dk_chipmore',
           onClick: () => setChipsOpen((v) => !v),
           title: chipsOpen ? '收起合集' : '展开全部合集',
         }, [h(Ico, { key: 'i', name: chipsOpen ? 'chevronUp' : 'chevronDown', size: 12 }), chipsOpen ? ' 收起' : ' 更多 ' + (groups.list.length - CHIP_LIMIT)]) : null,
       ]),
       h('div', { key: 'hint', className: '__dk_hint __dk_vaultsort' }, dragEnabled
         ? '拖动手柄上下排序;手机上可用 ↑↓ 按钮'
         : collection ? '清空搜索后可拖拽排序' : '选一个合集后可拖拽排序'),
       editing ? h('div', {
         key: 'edit', className: '__dk_form' + (dropOver === 'edit' ? ' __dk_drop_on' : ''),
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelEdit() } },
         onPaste: (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault(); e.stopPropagation()
           addEditPaste(src)
         },
         onDragOver: (e) => {
           if (!filesFromDataTransfer(e.dataTransfer).length) return
           e.preventDefault(); e.stopPropagation()
           if (dropOver !== 'edit') setDropOver('edit')
         },
         onDragLeave: (e) => {
           if (dropOver === 'edit' && !e.currentTarget.contains(e.relatedTarget)) setDropOver('')
         },
         onDrop: (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           setDropOver('')
           if (!files.length) return
           e.preventDefault(); e.stopPropagation()
           addEditFiles(files)
         },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '编辑条目'), h('span', { key: 'b' }, '保留字段结构 · 保存后重新加密')]),
           h('input', {
             key: 't', className: '__dk_input', autoFocus: true,
             value: editing.title,
             onChange: (e) => setEditing((cur) => ({ ...cur, title: e.target.value })),
           }),
           h('input', {
             key: 'c', className: '__dk_input', placeholder: '合集(可选,如「谷歌账号」「梯子订阅」)',
             value: editing.collection || '',
             onChange: (e) => setEditing((cur) => ({ ...cur, collection: e.target.value })),
           }),
           collectionSuggest(editing.collection, (v) => setEditing((cur) => ({ ...cur, collection: v }))),
           h('textarea', {
             key: 'b', className: '__dk_input', rows: 7,
             style: { resize: 'vertical', fontFamily: 'inherit' },
             value: editing.body,
             onChange: (e) => setEditing((cur) => ({ ...cur, body: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !isImeComposing(e)) { e.preventDefault(); saveEdit() } },
           }),
           h('div', { key: 'tip', className: '__dk_gtip' }, '支持「字段: 值」或「邮箱----密码----辅助邮箱----2FA」格式,保存后自动拆分可一键复制;可直接贴图加附件,Ctrl/Cmd+Enter 保存。'),
         ]),
         h('input', {
           key: 'efi', ref: editPicker, type: 'file', multiple: true, style: { display: 'none' },
           onChange: (e) => { addEditFiles(e.target.files); e.target.value = '' },
         }),
         ((editing.files && editing.files.length) || busyFile)
           ? h('div', { key: 'edf', className: '__dk_draftfiles' }, [
             h(FileGrid, {
               key: 'g',
               files: busyFile ? (editing.files || []).concat([{ id: '__dk_ebusy', name: '加密上传中…', uploading: true }]) : (editing.files || []),
               onRemove: (f) => { if (!f.uploading) dropEditFile(f) },
               onOpen: (f) => { if (!f.uploading) setViewing(f) },
             }),
             h('div', { key: 'h', className: '__dk_hint' }, (editing.files || []).length + ' 个加密附件'),
           ])
           : null,
         h('div', { key: 'r', className: '__dk_frow' }, [
           h('button', {
             key: 's', className: '__dk_btn p',
             disabled: busySave || busyFile || !editing.title.trim() || (!String(editing.body || '').trim() && !(editing.files && editing.files.length)),
             onClick: saveEdit,
           }, busySave ? '保存中…' : '保存'),
           h('button', {
             key: 'af', type: 'button', className: '__dk_btn', disabled: busyFile,
             onClick: () => editPicker.current && editPicker.current.click(),
           }, [h(Ico, { key: 'i', name: 'image', size: 13 }), ' 附件']),
           h('button', { key: 'c', className: '__dk_btn', onClick: cancelEdit }, '取消'),
         ]),
       ]) : null,
       openAdd ? h('div', {
         key: 'form', className: '__dk_form' + (dropOver === 'add' ? ' __dk_drop_on' : ''),
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelAdd() } },
         // 保险库里也能直接粘贴截图:截完图 Ctrl+V 就挂在新条目上
         onPaste: (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault(); e.stopPropagation()
           addPaste(src)
         },
         onDragOver: (e) => {
           if (!filesFromDataTransfer(e.dataTransfer).length) return
           e.preventDefault(); e.stopPropagation()
           if (dropOver !== 'add') setDropOver('add')
         },
         onDragLeave: (e) => {
           if (dropOver === 'add' && !e.currentTarget.contains(e.relatedTarget)) setDropOver('')
         },
         onDrop: (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           setDropOver('')
           if (!files.length) return
           e.preventDefault(); e.stopPropagation()
           addFiles(files)
         },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [h('span', { key: 'a' }, '新条目'), h('span', { key: 'b' }, '自动拆字段 · 整段加密')]),
           h('input', {
             key: 't', className: '__dk_input', autoFocus: true,
             placeholder: '叫什么(如「Google 主号」「家里 WiFi」「备用码」)',
             value: title, onChange: (e) => setTitle(e.target.value),
           }),
           h('input', {
             key: 'c', className: '__dk_input', placeholder: '合集(留空可自动识别,如「谷歌账号」「梯子订阅」)',
             value: addCollection,
             onChange: (e) => setAddCollection(e.target.value),
           }),
           collectionSuggest(addCollection, setAddCollection),
           h('textarea', {
             key: 'b', className: '__dk_input', rows: 6,
             style: { resize: 'vertical', fontFamily: 'inherit' },
             placeholder: '想记什么就写什么:\n账号 demo@gmail.com 密码 abc123\n或直接贴卡密: 邮箱----密码----辅助邮箱----2FA密钥\n保存时自动拆分字段并本地加密 (Ctrl/Cmd+Enter 保存)',
             value: body, onChange: (e) => setBody(e.target.value),
             onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !isImeComposing(e)) { e.preventDefault(); add() } },
           }),
           h('div', { key: 'tip', className: '__dk_gtip' }, '提交后本地加密落盘,列表里只看到标题;要看内容点「显示」。支持粘贴截图或拖入文件作为加密附件。'),
         ]),
         h('input', {
           key: 'fi', ref: filePicker, type: 'file', multiple: true, style: { display: 'none' },
           onChange: (e) => { addFiles(e.target.files); e.target.value = '' },
         }),
         (draftFiles.length || busyFile)
           ? h('div', { key: 'df', className: '__dk_draftfiles' }, [
             h(FileGrid, {
               key: 'g',
               files: busyFile ? draftFiles.concat([{ id: '__dk_abusy', name: '加密上传中…', uploading: true }]) : draftFiles,
               onRemove: (f) => { if (!f.uploading) dropDraftFile(f) },
               onOpen: (f) => { if (!f.uploading) setViewing(f) },
             }),
             h('div', { key: 'h', className: '__dk_hint' }, draftFiles.length + ' 个附件,落盘前已加密'),
           ])
           : null,
         h('div', { key: 'r', className: '__dk_frow' }, [
           h('button', { key: 's', className: '__dk_btn p', disabled: busySave || busyFile || (!title.trim() && !draftFiles.length), onClick: add }, busySave ? '加密中…' : '加密保存'),
           h('button', { key: 'c', className: '__dk_btn', onClick: cancelAdd }, '取消'),
         ]),
       ]) : null,
       shown.length
         ? shown.map((s) => {
           const at = indexOf.get(s.id)
           const last = ordered.length - 1
           return h('div', {
             key: s.id,
             className: '__dk_item'
               + (dragging === s.id ? ' __dk_item--drag' : '')
               + (dragOver === s.id ? ' __dk_item--over' : ''),
             'data-dk-secret': s.id,
             draggable: dragEnabled,
             onDragStart: dragEnabled ? (e) => {
               setDragging(s.id)
               try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id) } catch { /* 老浏览器 */ }
             } : undefined,
             onDragOver: dragEnabled ? (e) => {
               e.preventDefault()
               if (dragOver !== s.id) setDragOver(s.id)
             } : undefined,
             onDragLeave: dragEnabled ? () => { if (dragOver === s.id) setDragOver('') } : undefined,
             onDrop: dragEnabled ? (e) => {
               e.preventDefault()
               dropOn(s.id, (() => { try { return e.dataTransfer.getData('text/plain') } catch { return '' } })())
             } : undefined,
             onDragEnd: dragEnabled ? () => { setDragging(''); setDragOver('') } : undefined,
           }, [
             h('div', { key: 't', className: '__dk_itop' }, [
               dragEnabled ? h('span', { key: 'g', className: '__dk_drag', title: '拖动排序', 'aria-hidden': 'true' }, h(Ico, { name: 'menu', size: 13 })) : null,
               h('div', { key: 'x', className: '__dk_itext __dk_lockrow' }, [
                 h(Ico, { key: 'i', name: 'lock', size: 13 }),
                 h('span', { key: 'tt', className: '__dk_ititle', title: s.title }, s.title),
               ]),
               h('button', {
                 key: 'v', className: '__dk_showbtn', title: revealed[s.id] ? '收起内容' : '显示内容',
                 onClick: () => reveal(s.id),
               }, revealed[s.id] ? '收起' : '显示'),
             ]),
             h('div', { key: 'm', className: '__dk_imeta' }, [
               h('span', { key: 'd' }, fmtWhen(s.updatedAt || s.createdAt)),
               s.collection && collection !== s.collection ? h('span', { key: 'c', className: '__dk_tag' }, '· ' + s.collection) : null,
               revealed[s.id] ? h('span', { key: 't' }, '· 30 秒后自动收起') : null,
               revealed[s.id] && Object.keys(revealed[s.id].fields || {}).length > 1
                 ? h('button', {
                   key: 'ca', type: 'button', className: '__dk_linkbtn',
                   onClick: () => { if (copySecret(secretText(revealed[s.id]))) say('已复制全部内容,30 秒后自动清空剪贴板') },
                 }, '· 复制全部')
                 : null,
             ]),
             h('div', { key: 'act', className: '__dk_iact __dk_iact--bar' }, [
               dragEnabled ? h('button', {
                 key: 'up', className: '__dk_mini __dk_move', title: '上移', 'aria-label': '上移',
                 disabled: at <= 0, onClick: () => moveOne(s.id, -1),
               }, h(Ico, { name: 'chevronUp', size: 13 })) : null,
               dragEnabled ? h('button', {
                 key: 'dn', className: '__dk_mini __dk_move', title: '下移', 'aria-label': '下移',
                 disabled: at >= last, onClick: () => moveOne(s.id, 1),
               }, h(Ico, { name: 'chevronDown', size: 13 })) : null,
               h('button', { key: 'mv', className: '__dk_mini', title: '转存到别的分类', 'aria-label': '转存到别的分类', onClick: () => setMoving(moving === s.id ? '' : s.id) }, h(Ico, { name: 'swap', size: 14 })),
               h('button', {
                 key: 'e', className: '__dk_mini', title: '编辑', 'aria-label': '编辑',
                 onClick: async () => {
                   const full = await run('secret.get', { query: s.id })
                   if (!full || !full.result) return
                   hide(s.id)
                   setEditing({
                     id: s.id,
                     title: s.title,
                     body: secretText(full.result),
                     collection: s.collection || '',
                     files: full.result.files || [],
                     removed: [],
                     added: [],
                   })
                 },
               }, h(Ico, { name: 'edit', size: 14 })),
               h(InlineConfirmBtn, {
                 key: 'd', size: 14, title: '删除加密条目(不可恢复)', confirmText: '确认删除',
                 onConfirm: async () => {
                   const body = await run('secret.delete', { query: s.id })
                   if (!writeOk(body)) { say('没删掉,条目还在,再试一次'); return }
                   say('已删除')
                 },
               }),
             ]),
             revealed[s.id] ? h('div', { key: 'f', className: '__dk_fields' }, Object.entries(revealed[s.id].fields || {}).map(([k, v]) =>
               h('div', { key: k, className: '__dk_field' }, [
                 h('span', { key: 'k', className: 'k' }, k),
                 h('span', { key: 'v', className: 'v' }, String(v)),
                 h('button', { key: 'c', className: '__dk_mini', title: '复制(30 秒后自动清空剪贴板)', onClick: () => { if (copySecret(v)) say('已复制,30 秒后自动清空剪贴板') } }, h(Ico, { name: 'copy', size: 13 })),
               ]))) : null,
             revealed[s.id] && revealed[s.id].note
               ? h('div', { key: 'n', className: '__dk_note', style: { whiteSpace: 'pre-wrap', padding: '2px 4px 0' } }, revealed[s.id].note)
               : null,
             revealed[s.id] && (revealed[s.id].files || []).length
               ? h(FileGrid, { key: 'fg', files: revealed[s.id].files, onOpen: (f) => setViewing(f) })
               : null,
             moving === s.id ? h(MoveChips, { key: 'mv', kind: 'secret', id: s.id, run, notify: (t) => { setMoving(''); say(t) } }) : null,
           ])
         })
         : h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, secrets.length ? '这个合集还是空的' : '保险库是空的'),
           h('div', { key: 'h', className: '__dk_note' }, secrets.length
             ? '点「新条目」加一个,或者在上面切回全部。'
             : '点「新条目」把账号密码、备用码整段贴进去,本地加密,不联网。'),
           !openAdd ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             h('button', { key: 'nw', className: '__dk_btn', onClick: startAdd }, '新增条目'),
           ]) : null,
         ]),
       shown.length < matched.length
         ? h('div', { key: 'more', className: '__dk_more' }, h('button', {
           className: '__dk_morebtn', onClick: () => setLimit((v) => v + 30),
         }, '显示更多(还有 ' + (matched.length - shown.length) + ' 条)'))
         : null,
     ])
   }

   // ---------------------------------------------------------------- 设置

   /**
    * 识图模型选择。
    * 必须对宿主返回做类型守卫:老宿主没有 /models 路由时会回 {ok:true,state:…},
    * 此时 providers 是 undefined —— 直接 .map() 会让整个 overlay 抛错卸载,
    * 表现就是「点开设置插件消失」(踩过)。
    */
   function ModelPicker({ label, hint, providerKey, modelKey, settings, onUpdate, initialProviders }) {
     const [providers, setProviders] = useState(function () {
       return Array.isArray(initialProviders) ? initialProviders : [];
     });
     const [loading, setLoading] = useState(initialProviders === undefined);
     const [failed, setFailed] = useState('');

     useEffect(function () {
       if (initialProviders !== undefined) return; // 测试注入时不再请求
       fetch('/desk-kit-api/models', { headers: HEAD })
         .then(function (r) { return r.json() })
         .then(function (data) {
           setProviders(data && Array.isArray(data.providers) ? data.providers : []);
           setLoading(false);
         })
         .catch(function (e) {
           setFailed(String((e && e.message) || e));
           setProviders([]);
           setLoading(false);
         });
     }, []);

     if (loading) return h('div', { className: '__dk_hint' }, '正在加载模型目录…');

     const list = Array.isArray(providers) ? providers : [];
     const s = settings || {};
     const p = typeof s[providerKey] === 'string' ? s[providerKey] : '';
     const m = typeof s[modelKey] === 'string' ? s[modelKey] : '';
     const current = list.find(function (x) { return x && x.id === p });
     const models = current && Array.isArray(current.models) ? current.models : [];

     const providerOptions = [{ value: '', label: '跟随默认模型', sub: '自动使用宿主当前默认' }].concat(
       list.map(function (prov) {
         const cnt = Array.isArray(prov.models) ? prov.models.length : 0
         return { value: prov.id, label: prov.name || prov.id, sub: cnt ? cnt + ' 个模型' : '' }
       })
     )
     const modelOptions = [{ value: '', label: '请选择模型' }].concat(
       models.map(function (mod) {
         const sub = mod.image === true ? '支持识图' : mod.image === false ? '纯文本' : ''
         return { value: mod.id, label: mod.name || mod.id, sub }
       })
     )

     return h('div', { className: '__dk_form' }, [
       h('div', { key: 't', className: '__dk_hint' }, label),
       hint ? h('div', { key: 'hh', className: '__dk_hint' }, hint) : null,
       h(CraftSelect, {
         key: 'selP',
         value: p,
         options: providerOptions,
         placeholder: '跟随默认模型',
         ariaLabel: label + ' 服务商',
         onChange: function (val) { var patch = {}; patch[providerKey] = val; patch[modelKey] = ''; onUpdate(patch) },
       }),
       p ? h(CraftSelect, {
         key: 'selM',
         value: m,
         options: modelOptions,
         placeholder: '请选择模型',
         ariaLabel: label + ' 模型',
         onChange: function (val) { var patch = {}; patch[providerKey] = p; patch[modelKey] = val; onUpdate(patch) },
       }) : null,
       failed ? h('div', { key: 'e', className: '__dk_hint' }, '模型目录读取失败:' + failed) : null,
       list.length === 0 && !failed
         ? h('div', { key: 'n', className: '__dk_hint' }, '宿主没返回任何模型')
         : null,
     ]);
   }

   /**
    * 真正的 React 错误边界(必须用 class:getDerivedStateFromError 只有 class 有)。
    * 单个页面崩了只显示一行错误,不能把整个浮层卸载掉 ——
    * 之前「点开设置插件消失」就是渲染抛错把 overlay 带走。
    */
   class SafePage extends React.Component {
     constructor(props) {
       super(props)
       this.state = { err: '' }
     }
     static getDerivedStateFromError(error) {
       return { err: String((error && error.message) || error) }
     }
     render() {
       if (this.state.err) {
         return h('div', { className: '__dk_err' }, '这个页面出错了:' + this.state.err + '(其它页还能用)')
       }
       return this.props.children
     }
   }

   /** 「N 天」这种人话:0 天就是到期,别显示「还有 0 天」 */
   function daysText(daysLeft) {
     if (daysLeft === null || daysLeft === undefined) return '不会自动清'
     if (daysLeft <= 0) return '下次清理就清掉'
     if (daysLeft === 1) return '还有 1 天'
     return '还有 ' + daysLeft + ' 天'
   }

   /**
    * 存储与清理。
    *
    * 两件事必须说清楚,否则用户不敢用自动清理:
    *   1. 现在占多少(按数据/保险库/附件分开);
    *   2. 垃圾箱里每条**具体**还有几天被清 —— 不是一个笼统的「30 天后清理」。
    * 清理本身是先算后删(store.sweepTrash),保险库不参与(删了不可恢复,不能替用户决定)。
    */
   function CleanupCard({ state, run }) {
     const [info, setInfo] = useState(null)
     const [busy, setBusy] = useState(false)
     const [msg, setMsg] = useState('')
     const load = useCallback(async () => {
       try {
         const body = await apiPost('storage.get', {})
         if (body && body.result) setInfo(body.result)
       } catch (e) { setMsg('读不到用量:' + String((e && e.message) || e)) }
     }, [])
     useEffect(() => { load() }, [load, state.lastSweepAt])

     const keep = info ? info.trashKeepDays : (state.trashKeepDays || 0)
     const trash = (state.trash || [])
     const setKeep = async (days) => {
       const body = await run('settings.update', { trashKeepDays: days })
       if (!writeOk(body)) { setMsg('没设上,保留天数还是原来的'); return }
       setMsg(days > 0 ? '垃圾箱保留 ' + days + ' 天' : '不再自动清垃圾箱')
       load()
     }
     const sweep = async () => {
       setBusy(true)
       try {
         const body = await apiPost('cleanup.run', {})
         const d = (body && body.result) || {}
         const parts = []
         if (d.notes) parts.push(d.notes + ' 条便签')
         if (d.links) parts.push(d.links + ' 个网页')
         if (d.reminders) parts.push(d.reminders + ' 条提醒')
         if (d.files) parts.push(d.files + ' 个附件')
         setMsg(parts.length ? '清掉了 ' + parts.join('、') + ',释放 ' + (d.human || '0B') : '没有需要清的东西')
         load()
       } catch (e) { setMsg('清理失败:' + String((e && e.message) || e)) } finally { setBusy(false) }
     }
     const bytes = (info && info.bytes) || {}
     const counts = (info && info.counts) || {}
     const bar = (label, n, total) => {
       const pct = total > 0 ? Math.max(2, Math.round((n / total) * 100)) : 0
       return h('div', { key: label, className: '__dk_use' }, [
         h('span', { key: 'l', className: '__dk_uselabel' }, label),
         h('span', { key: 'b', className: '__dk_usebar' }, h('i', { key: 'i', style: { width: pct + '%' } })),
         h('span', { key: 'n', className: '__dk_usenum' }, fmtSize(n)),
       ])
     }
     return h('div', { className: '__dk_card' }, [
       h('div', { key: 'h', className: '__dk_cardtop' }, [
         h('span', { key: 't', className: '__dk_cardtitle' }, '存储与清理'),
         h('span', { key: 'b', className: '__dk_hint' }, '共 ' + fmtSize(bytes.total || 0)),
       ]),
       info
         ? h('div', { key: 'u', className: '__dk_usewrap' }, [
           bar('附件', bytes.blobs || 0, bytes.total || 1),
           bar('便签/提醒', bytes.data || 0, bytes.total || 1),
           bar('保险库', bytes.vault || 0, bytes.total || 1),
         ])
         : h('div', { key: 'u', className: '__dk_hint' }, '算一下…'),
       h('div', { key: 'c', className: '__dk_cardrows' }, [
         h('div', { key: 'c1', className: '__dk_cardrow' }, [
           h('span', { key: 'l' }, '垃圾箱'),
           h('span', { key: 'r', className: '__dk_hint' }, trash.length + ' 条待清' + (counts.strayFiles ? ' · ' + counts.strayFiles + ' 个临时附件' : '')),
         ]),
         h('div', { key: 'c2', className: '__dk_cardrow' }, [
           h('span', { key: 'l' }, '保留'),
           h('div', { key: 'r', className: '__dk_frow' }, [7, 30, 90, 0].map((d) =>
             h('button', {
               key: d, className: '__dk_chip' + (Number(keep) === d ? ' on' : ''),
               title: d === 0 ? '不自动清(要自己删)' : '删除后 ' + d + ' 天自动清',
               onClick: () => setKeep(d),
             }, d === 0 ? '不清' : d + ' 天'))),
         ]),
         h('div', { key: 'c3', className: '__dk_cardrow' }, [
           h('span', { key: 'l' }, '上次自动清理'),
           h('span', { key: 'r', className: '__dk_hint' }, state.lastSweepAt ? fmtWhen(state.lastSweepAt) : '还没清过'),
         ]),
       ]),
       trash.length
         ? h('div', { key: 'tl', className: '__dk_trashtop' }, [
           h('div', { key: 'h', className: '__dk_hint' }, '这些会被自动清掉(想留就先恢复):'),
           ...trash.slice(0, 6).map((t) => h('div', { key: t.kind + t.id, className: '__dk_trashrow' }, [
             h('span', { key: 'k', className: '__dk_trashkind' }, { note: '便签', reminder: '提醒', link: '网页' }[t.kind] || t.kind),
             h('span', { key: 't', className: '__dk_trashtitle', title: t.title }, t.title || '（无标题）'),
             h('span', { key: 'd', className: '__dk_hint' }, daysText(t.daysLeft)),
           ])),
           trash.length > 6 ? h('div', { key: 'm', className: '__dk_hint' }, '…还有 ' + (trash.length - 6) + ' 条') : null,
         ])
         : h('div', { key: 'te', className: '__dk_hint' }, '垃圾箱是空的,没有东西等着被清。'),
       h('div', { key: 'a', className: '__dk_frow' }, [
         h('button', { key: 'go', className: '__dk_btn p', disabled: busy, onClick: sweep }, busy ? '清理中…' : '现在清理'),
         h('button', { key: 'rf', className: '__dk_btn', onClick: load }, '刷新用量'),
       ]),
       h('div', { key: 'n', className: '__dk_hint __dk_cardkbd' }, '自动清理每 6 小时最多跑一次(DSH 开着的时候);保险库不参与,删了就是删了。附件原件不在导出的 JSON 里,备份要连数据目录一起拷。'),
       msg ? h('div', { key: 'm', className: '__dk_hint __dk_okmsg' }, msg) : null,
     ])
   }

   /**
    * 从 JSON 还原。默认「合并」(按 id 去重,本地优先),
    * 「整体替换」采用非阻塞内联二次确认(Cupertino Craft v5.1 CX07) —— 服务端会先把现有 data.json 另存一份再动手。
    */
   function ImportRow({ run }) {
     const [msg, setMsg] = useState('')
     const [busy, setBusy] = useState(false)
     const [pending, setPending] = useState(null)       // { name, backup }
     const [armReplace, setArmReplace] = useState(false)
     const picker = useRef(null)
     const start = () => { if (picker.current) picker.current.click() }
     const onFile = async (e) => {
       const file = e.target.files && e.target.files[0]
       e.target.value = ''
       if (!file) return
       setBusy(true)
       setMsg('读文件…')
       setArmReplace(false)
       try {
         const text = await file.text()
         let backup = null
         try { backup = JSON.parse(text) } catch { throw new Error('这个文件不是 JSON') }
         setPending({ name: file.name || 'backup.json', backup })
         setMsg('')
       } catch (err) {
         setMsg('读取失败:' + String((err && err.message) || err))
       } finally { setBusy(false) }
     }
     const executeImport = async (mode) => {
       if (!pending || busy) return
       if (mode === 'replace' && !armReplace) { setArmReplace(true); return }
       const backup = pending.backup
       setBusy(true)
       setMsg(mode === 'replace' ? '替换中…' : '合并中…')
       try {
         const res = await fetch(API + '/import', {
           method: 'POST',
           headers: { 'content-type': 'application/json', ...HEAD },
           body: JSON.stringify({ backup, mode, confirm: true }),
         })
         const body = await res.json().catch(() => ({ ok: false, error: 'HTTP ' + res.status }))
         if (!res.ok || !body.ok) throw new Error(body.error || ('HTTP ' + res.status))
         const r = body.report || {}
         const parts = []
         const NAMES = { notes: '便签', reminders: '提醒', links: '网页', files: '附件', secrets: '保险库', alerts: '告警' }
         for (const [k, v] of Object.entries(r.added || {})) if (v) parts.push(v + ' 条' + (NAMES[k] || k))
         let line = parts.length ? '已导入 ' + parts.join('、') : '没有新数据(都已在库里)'
         if (r.skipped) line += ';跳过 ' + r.skipped + ' 条重复/无效'
         if (r.locked) line += ';' + r.locked + ' 条保险库解不开(换过 vault.key)'
         if (r.missingBlobs) line += ';' + r.missingBlobs + ' 个附件缺原件(备份不含原件)'
         if (r.backupFile) line += ';原数据已另存'
         setPending(null)
         setArmReplace(false)
         setMsg(line)
         if (run) await run('settings.update', {})   // 顺手拉一次新快照
       } catch (err) {
         setMsg('导入失败:' + String((err && err.message) || err))
       } finally { setBusy(false) }
     }
     return h('div', { className: '__dk_setrow __dk_setrow--col' }, [
       h('span', { key: 'l' }, '从 JSON 还原'),
       h('div', { key: 'r', className: '__dk_frow' }, [
         h('button', { key: 'b', className: '__dk_btn', disabled: busy, onClick: start }, [h(Ico, { key: 'i', name: 'undo', size: 14 }), busy ? ' 处理中…' : ' 选择备份文件']),
         h('span', { key: 'h', className: '__dk_hint' }, '合并:按 id 去重;替换:先自动备份'),
       ]),
       pending
         ? h('div', { key: 'cf', className: '__dk_import_confirm' }, [
           h('span', { key: 'fn', className: '__dk_hint' }, '已读取「' + pending.name + '」· ' + (armReplace ? '再次点击将先自动备份并整体替换当前数据' : '请选择导入方式')),
           h('div', { key: 'acts', className: '__dk_frow' }, [
             h('button', { key: 'm', type: 'button', className: '__dk_btn p', disabled: busy, onClick: () => executeImport('merge') }, '合并导入'),
             h('button', { key: 'rp', type: 'button', className: '__dk_btn __dk_btn--danger', disabled: busy, onClick: () => executeImport('replace') }, armReplace ? '确认整体替换' : '整体替换'),
             h('button', { key: 'c', type: 'button', className: '__dk_btn', disabled: busy, onClick: () => { setPending(null); setArmReplace(false); setMsg('已取消') } }, '取消'),
           ]),
         ])
         : null,
       h('input', {
         key: 'f', ref: picker, type: 'file', accept: '.json,application/json', style: { display: 'none' },
         onChange: onFile,
       }),
       msg ? h('span', { key: 'm', className: '__dk_hint __dk_okmsg' }, msg) : null,
     ])
   }

   function Settings({ state, run, sidebarReady }) {
     const s = state.settings || {};
     const [copiedRoot, setCopiedRoot] = useState(false);
     const [exportErr, setExportErr] = useState('');
     const update = (newS) => run('settings.update', newS);
     const copyRoot = () => {
       if (!state.root) return;
       if (copy(state.root)) {
         setCopiedRoot(true);
         setTimeout(() => setCopiedRoot(false), 1800);
       }
     };
     return h(React.Fragment, null, [
       h('div', { key: 's1', className: '__dk_sec' }, [h('span', { key: 'a' }, '入口与环境')]),
       h('div', { key: 'g1', className: '__dk_setgroup' }, [
         h('div', { key: 'v', className: '__dk_setrow' }, [h('span', { key: 'l' }, '版本'), h('span', { key: 'r', className: '__dk_hint' }, VERSION)]),
         h('div', { key: 'fab', className: '__dk_setrow' }, [
           h('span', { key: 'l' }, '浮标快捷入口'),
           h('button', {
             key: 'b', className: '__dk_switch' + (floatEnabled(state, sidebarReady) ? ' on' : ''),
             onClick: () => run('settings.update', { floatFab: !floatEnabled(state, sidebarReady) }),
           }),
         ]),
         h('div', { key: 'fabhide', className: '__dk_setrow' }, [
           h('span', { key: 'l' }, '浮标贴边自动隐藏'),
           h('button', {
             key: 'b', className: '__dk_switch' + (s.fabAutoHide !== false ? ' on' : ''),
             title: '闲置时缩入屏幕边缘,鼠标靠近滑出',
             onClick: () => update({ fabAutoHide: s.fabAutoHide === false }),
           }),
         ]),
         h('div', { key: 'dball', className: '__dk_setrow' }, [
           h('span', { key: 'l' }, '桌面悬浮球 (独立置顶)'),
           h('button', {
             key: 'b', className: '__dk_switch' + (s.desktopBall ? ' on' : ''),
             title: '在系统桌面边缘停靠一个置顶随手球,不依赖浏览器窗口 (Ctrl+Alt+K)',
             onClick: () => update({ desktopBall: !s.desktopBall }),
           }),
         ]),
         h('div', { key: 'entry', className: '__dk_setrow __dk_setrow--col' }, [
           h('span', { key: 'l' }, '入口在哪'),
           h('span', { key: 'r', className: '__dk_hint' }, '主入口是侧边栏的「随手台」标签页(要装 dsh-better-sidebar);另外有会话顶栏图标和 Ctrl/Cmd+Shift+K。浮标默认让位,没装侧栏插件时自动兜底。'),
         ]),
         h('div', { key: 'd', className: '__dk_setrow __dk_setrow--col' }, [
           h('span', { key: 'l' }, '数据目录' + (copiedRoot ? ' · 已复制' : '')),
           h('button', {
             key: 'r', type: 'button', className: '__dk_copybtn',
             title: state.root ? '点一下复制路径' : '',
             onClick: copyRoot,
           }, state.root || '—'),
         ]),
       ]),

       h('div', { key: 's1b', className: '__dk_sec' }, [h('span', { key: 'a' }, '提醒与网页')]),
       h('div', { key: 'g2', className: '__dk_setgroup' }, [
         h('div', { key: 'snd', className: '__dk_setrow' }, [
           h('span', { key: 'l' }, '提示音'),
           h('div', { key: 'r', className: '__dk_frow', style: { marginTop: 0 } }, [
             h('button', { key: 'try', className: '__dk_chip', title: '试听一下', onClick: () => playChime() }, '试听'),
             h('button', {
               key: 'b', className: '__dk_switch' + (s.sound !== false ? ' on' : ''),
               title: s.sound === false ? '打开提示音' : '关闭提示音',
               onClick: () => update({ sound: s.sound === false }),
             }),
           ]),
         ]),
         h('div', { key: 'm', className: '__dk_setrow' }, [
           h('span', { key: 'l' }, '静音提醒'),
           h('button', {
             key: 'b', className: '__dk_switch' + (state.settings && state.settings.muted ? ' on' : ''),
             onClick: () => run('settings.update', { muted: !(state.settings && state.settings.muted) }),
           }),
         ]),
         h('div', { key: 'fav', className: '__dk_setrow' }, [
           h('span', { key: 'l' }, '网页用网站图标'),
           h('button', {
             key: 'b', className: '__dk_switch' + (s.linkFavicons ? ' on' : ''),
             title: s.linkFavicons ? '改回首字色块(不联网)' : '去取网站图标(会联网)',
             onClick: () => update({ linkFavicons: !s.linkFavicons }),
           }),
         ]),
         h('div', { key: 'favh', className: '__dk_setrow __dk_setrow--col' }, [
           h('span', { key: 'r', className: '__dk_hint' },
             s.linkFavicons
               ? '现在会去 icons.duckduckgo.com 取图标 —— 等于把域名告诉它。不想联网就关掉,改用「首字 + 按域名算的底色」。'
               : '关着:用「首字 + 按域名算出来的底色」,不联网也能一眼认。打开才会去第三方取图标。'),
         ]),
         h('div', { key: 'h', className: '__dk_setrow __dk_setrow--col' }, [
           h('span', { key: 'l' }, '怎么用'),
           h('span', { key: 'r', className: '__dk_hint' }, '首页说一句话自动分类;要精确控制就点下方对应的分类页手动加。'),
         ]),
       ]),

       h('div', { key: 's2', className: '__dk_sec' }, [h('span', { key: 'a' }, '模型')]),
       h('div', { key: 'g3', className: '__dk_card' }, [
         h(ModelPicker, {
           key: 'mp-classify',
           label: '分类模型(首页说一句话时用)',
           hint: '选一个纯文字模型即可;它只负责把你的话判成 提醒/便签/保险库。不选就走本地规则。',
           providerKey: 'classifyProvider',
           modelKey: 'classifyModel',
           settings: s, onUpdate: update,
         }),
       ]),

       h('div', { key: 's3', className: '__dk_sec' }, [h('span', { key: 'a' }, '数据与备份')]),
       h('div', { key: 'g4', className: '__dk_setgroup' }, [
         h('div', { key: 'cnt', className: '__dk_setrow' }, [
           h('span', { key: 'l' }, '现在存了'),
           h('span', { key: 'r', className: '__dk_hint' },
             (state.reminderCounts ? state.reminderCounts.active : (state.reminders || []).length) + ' 条提醒 · '
             + (state.notes || []).filter((n) => !((n.deletedAt || 0) > 0)).length + ' 条便签 · '
             + (state.links || []).length + ' 个网页 · '
             + (state.secrets || []).length + ' 条保险库'),
         ]),
         h(ImportRow, { key: 'import', run }),
         h('div', { key: 'bk', className: '__dk_setrow __dk_setrow--col' }, [
           h('span', { key: 'l' }, '导出备份'),
           h('div', { key: 'r', className: '__dk_frow' }, [
             h('button', {
               key: 'b', className: '__dk_btn',
               onClick: async () => {
                 setExportErr('')
                 try {
                   const r = await fetch(API + '/export', { headers: HEAD })
                   const body = await r.json()
                   if (!body || !body.ok) throw new Error((body && body.error) || '导出失败')
                   const text = JSON.stringify(body.backup, null, 2)
                   const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
                   const a = document.createElement('a')
                   a.href = url
                   a.download = 'desk-kit-' + new Date().toISOString().slice(0, 10) + '.json'
                   document.body.appendChild(a)
                   a.click()
                   setTimeout(() => { URL.revokeObjectURL(url); a.remove() }, 0)
                 } catch (e) {
                   setExportErr('导出没成功:' + (e && e.message ? e.message : e) + ',可稍后重试')
                 }
               },
             }, [h(Ico, { key: 'i', name: 'download', size: 14 }), ' 导出为 JSON']),
           ]),
           exportErr ? h('div', { key: 'err', className: '__dk_aerr', role: 'alert' }, exportErr) : null,
           h('span', { key: 'h', className: '__dk_hint' }, '提醒和便签是明文;保险库导出的是密文,要连 vault.key 一起拷才解得开;附件原件不在 JSON 里,还得拷数据目录的 blobs/。'),
         ]),
       ]),
       h(CleanupCard, { key: 'cleanup', state, run }),
     ])
   }

   // ---------------------------------------------------------------- 跑图提示词工作台(工作模式)
   const PROMPT_PRESET_CATEGORIES = ['像素化', '海报设计', '角色立绘', '风格转绘', '修图重绘', '画师与画风', '质感与光影', '通用模板']
   const PROMPT_PRESET_MODELS = ['通用', 'Nano Banana', 'Flux', 'NAI V5', 'Midjourney', 'SDXL', '即梦 / Seedream', 'GPT-Image']
   const PROMPT_VAR_RE = /\{\{\s*([^{}:：\n]{1,32}?)(?:\s*[:：]\s*([^{}\n]{0,120}))?\s*\}\}/g
   const PROMPT_CONCEPTS_CLIENT = [
     [/16-?bit|8-?bit|pixel\s*art|像素画|像素化|像素风|像素/i, '像素化'],
     [/sprite|游戏素材|精灵图/i, '游戏精灵'],
     [/swiss\s*grid|网格排版|版式/i, '网格排版'],
     [/editorial|杂志风|画报/i, '画报风'],
     [/poster|海报/i, '海报设计'],
     [/typography|字体设计|主标题/i, '字体排版'],
     [/character\s*sheet|三视图|设定集/i, '角色三视图'],
     [/portrait|立绘|人像|肖像/i, '角色立绘'],
     [/cyberpunk|赛博朋克|赛博/i, '赛博朋克'],
     [/watercolor|水彩/i, '水彩风'],
     [/oil\s*painting|油画|厚涂/i, '油画厚涂'],
     [/ink\s*wash|国风|水墨|古风/i, '国风水墨'],
     [/anime|二次元|日系插画|动漫/i, '二次元插画'],
     [/film\s*grain|胶片|复古电影|cinematic|电影感/i, '电影质感'],
     [/clay|粘土|盲盒|chibi|q版/i, '3D 粘土风'],
     [/isometric|等距|微缩箱庭|微缩/i, '微缩等距'],
     [/minimalist|极简|留白|negative\s*space/i, '极简留白'],
     [/icon|图标|app\s*icon|logo/i, '图标设计'],
     [/product|产品摄影|静物|商业摄影/i, '产品摄影'],
     [/restoration|upscale|detail\s*enhancement|高清|重绘|修复|放大/i, '高清重绘'],
     [/remove\s*background|抠图|去背景|白底/i, '纯底抠图'],
     [/natural\s*light|window\s*light|自然光|体积光|明暗对照|光影/i, '自然光影'],
     [/artist:|画师串/i, '画师画风串'],
   ]
   const PROMPT_EN_STOP_CLIENT = new Set([
     'the', 'and', 'for', 'with', 'into', 'from', 'that', 'this', 'your', 'our', 'are', 'was', 'were', 'has', 'have',
     'convert', 'create', 'generate', 'make', 'draw', 'render', 'design', 'image', 'photo', 'picture', 'style', 'art',
     'masterpiece', 'best', 'quality', 'highres', 'ultra', 'detailed', 'highly', 'amazing', 'very', 'aesthetic',
     '8k', '4k', 'uhd', 'hdr', 'raw', 'sharp', 'focus', 'clean', 'nice', 'good', 'great', 'beautiful', 'featuring',
     'subject', 'original', 'keeping', 'preserve', 'preserving', 'strictly', 'authentic', 'crisp', 'subtle', 'fine',
   ])
   const PROMPT_ZH_LEAD_CLIENT = /^(?:请|帮我|麻烦|给我|把|将|把这张图|把图片|把画面|将图片|将画面|生成|绘制|画一张|画一个|做一张|做一个|设计一张|设计一个|转换为?|变成|转为)+/

   function inferPromptCategoryClient(prompt) {
     const all = String(prompt || '').toLowerCase()
     if (/像素|pixel\s*art|sprite|16-bit|8-bit|点阵|低分辨率像素/.test(all)) return '像素化'
     if (/海报|poster|排版|typography|字体设计|封面|banner|kv|宣传|平面设计|展板/.test(all)) return '海报设计'
     if (/立绘|角色|人设|character\s*sheet|三视图|portrait|oc|全身像|半身像|人物/.test(all)) return '角色立绘'
     if (/重绘|修图|高清|放大|upscale|inpaint|去水印|去背景|抠图|换装|局部修改|修复/.test(all)) return '修图重绘'
     if (/转绘|风格化|style\s*transfer|赛博|水彩|油画|厚涂|日系|二次元|国风|胶片|粘土|3d\s*盲盒/.test(all)) return '风格转绘'
     if (/画师|artist:|画风串|::|masterpiece|nai/.test(all)) return '画师与画风'
     if (/光影|质感|布光|lighting|cinematic|明暗|体积光|镜头|构图|景深/.test(all)) return '质感与光影'
     return '通用模板'
   }

   function inferPromptTitleClient(prompt, category, summary) {
     const raw = String(prompt || '').trim()
     const sum = String(summary || '').trim()
     if (sum) {
       const cs = sum.replace(PROMPT_ZH_LEAD_CLIENT, '').replace(/[，。；,.;:：!！?？].*$/, '').trim()
       if (cs.length >= 2 && cs.length <= 22) return cs
     }
     if (!raw) return ''
     const cleaned = raw
       .replace(/\{\{[^{}]*\}\}/g, ' ')
       .replace(/\b\d+(?:\.\d+)?::/g, ' ')
       .replace(/::/g, ' ')
       .replace(/https?:\/\/\S+/gi, ' ')
       .replace(/\s+/g, ' ')
       .trim()
     const concepts = []
     for (const [re, label] of PROMPT_CONCEPTS_CLIENT) {
       if (re.test(cleaned) && !concepts.includes(label)) {
         concepts.push(label)
         if (concepts.length >= 2) break
       }
     }
     if (concepts.length >= 2) return concepts.join(' · ')
     const zhChunks = cleaned
       .split(/[\r\n，。；、,.;|]+/)
       .map((s) => s.trim().replace(PROMPT_ZH_LEAD_CLIENT, '').replace(/^(?:的|一种|一个|一张|标准)+/, '').trim())
       .filter((s) => /[\u4e00-\u9fa5]{2,}/.test(s) && !/^(?:高质量|超高清|大师级|杰作|细节丰富|高分辨率)$/.test(s))
     if (zhChunks.length) {
       const lead = zhChunks[0].slice(0, 14).trim()
       if (concepts.length === 1 && !lead.includes(concepts[0])) return (concepts[0] + ' · ' + lead).slice(0, 24)
       return lead
     }
     const enWords = []
     for (const w of cleaned.toLowerCase().replace(/[^a-z0-9\-\s]/g, ' ').split(/\s+/)) {
       if (!w || w.length < 3 || /^\d+$/.test(w) || PROMPT_EN_STOP_CLIENT.has(w)) continue
       if (!enWords.includes(w)) {
         enWords.push(w)
         if (enWords.length >= 3) break
       }
     }
     const enPhrase = enWords.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
     if (concepts.length === 1) return enPhrase ? (concepts[0] + ' · ' + enPhrase).slice(0, 26) : concepts[0]
     if (enPhrase) {
       const cat = category || inferPromptCategoryClient(raw)
       return (cat && cat !== '通用模板' ? cat + ' · ' + enPhrase : enPhrase).slice(0, 26)
     }
     return cleaned.slice(0, 18)
   }

   function extractPromptVarsClient(text) {
     const raw = String(text || '')
     const seen = new Set()
     const out = []
     let m
     PROMPT_VAR_RE.lastIndex = 0
     while ((m = PROMPT_VAR_RE.exec(raw)) !== null) {
       const name = String(m[1] || '').trim()
       if (!name || seen.has(name)) continue
       seen.add(name)
       out.push({ name, defaultValue: String(m[2] || '').trim() })
     }
     return out
   }

   function renderPromptClient(text, values) {
     const raw = String(text || '')
     const map = values && typeof values === 'object' ? values : {}
     return raw.replace(PROMPT_VAR_RE, (full, rawName, rawDef) => {
       const name = String(rawName || '').trim()
       const v = map[name]
       if (v !== undefined && String(v).trim() !== '') return String(v).trim()
       const def = String(rawDef || '').trim()
       if (def) return def
       return full
     })
   }

   async function copyPromptText(text) {
     const val = String(text || '')
     if (!val) return false
     try {
       await navigator.clipboard.writeText(val)
       return true
     } catch { /* 降级到选中复制 */ }
     try {
       const ta = document.createElement('textarea')
       ta.value = val
       ta.setAttribute('readonly', '')
       ta.style.position = 'fixed'
       ta.style.top = '-1000px'
       ta.style.opacity = '0'
       document.body.appendChild(ta)
       ta.select()
       const ok = document.execCommand('copy')
       document.body.removeChild(ta)
       return !!ok
     } catch { return false }
   }

   /** 判断用途摘要是否和正文开头重复(避免卡片上下两块显示同一句话)。 */
   function summaryIsDistinct(summary, prompt) {
     const s = String(summary || '').trim().replace(/…$/, '').replace(/\s+/g, ' ')
     if (!s) return false
     const p = String(prompt || '').trim().replace(/\s+/g, ' ')
     if (!p) return true
     const head = s.slice(0, 14)
     return head.length >= 4 && !p.startsWith(head)
   }

   function PromptsPage({ state, run, notify, focus, onCopied }) {
     const prompts = (state && state.prompts) || []
     const trashed = (state && state.trashedPrompts) || []
     const categories = (state && state.promptCategories && state.promptCategories.categories) || []
     const ungrouped = (state && state.promptCategories && state.promptCategories.ungrouped) || 0
     const allFiles = (state && state.files) || []
     const isDesktop = typeof window !== 'undefined' && !!window.__DK_DESKTOP__
     const autoHide = !(state && state.settings && state.settings.promptAutoHide === false)

     const [q, setQ] = useState(focus && focus.query ? focus.query : '')
     const [cat, setCat] = useState('')               // '' = 全部, '__pinned' = 置顶, '\u0000' = 未分类
     const [sortBy, setSortBy] = useState('hot')      // hot | recent
     const [view, setView] = useState('all')          // all | trash
     const [activeIdx, setActiveIdx] = useState(0)
     const [kbdNav, setKbdNav] = useState(false)
     const [expanded, setExpanded] = useState('')
     const [varMap, setVarMap] = useState({})         // { [promptId]: { [varName]: value } }
     const [varOpen, setVarOpen] = useState('')       // 展开变量填空条的 promptId
     const [copiedId, setCopiedId] = useState('')
     const [viewing, setViewing] = useState(null)
     const [form, setForm] = useState(null)           // { id?, title, summary, category, model, prompt, negative, params, tags, pinned, files, removed, added }
     const [moreFields, setMoreFields] = useState(false)
     const [busySave, setBusySave] = useState(false)
     const [busyFile, setBusyFile] = useState(false)
     const [busySeed, setBusySeed] = useState(false)
     const [dropOver, setDropOver] = useState(false)

     const searchRef = useRef(null)
     const filePicker = useRef(null)
     const importPicker = useRef(null)
     const copiedTimer = useRef(null)
     const say = (text, undo) => { if (notify) notify(text, undo) }

     useEffect(() => () => {
       if (copiedTimer.current) clearTimeout(copiedTimer.current)
     }, [])

     useEffect(() => {
       if (focus && focus.query) setQ(focus.query)
       if (focus && focus.promptId) {
         setCat('')
         setView('all')
         setExpanded(focus.promptId)
       }
       if (focus && focus.focusSearch && searchRef.current) {
         try { searchRef.current.focus(); searchRef.current.select() } catch { /* ignore */ }
       }
     }, [focus])

     // 在工作台任意空白处直接 Ctrl+V 粘贴一段提示词文本 → 自动弹开新建框并预填(零摩擦录入)
     useEffect(() => {
       if (view !== 'all' || form) return undefined
       const onPasteText = (e) => {
         const t = e.target
         if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
         if (clipboardImage(e.clipboardData)) return
         const txt = String((e.clipboardData && e.clipboardData.getData('text/plain')) || '').trim()
         if (txt.length < 6) return
         e.preventDefault()
         startAdd({ prompt: txt })
         say('已从剪贴板带入正文,可直接点保存或微调标题')
       }
       window.addEventListener('paste', onPasteText)
       return () => window.removeEventListener('paste', onPasteText)
     }, [view, form])

     const filesOf = (p) => {
       const ids = Array.isArray(p && p.files) ? p.files : []
       return ids.map((id) => allFiles.find((f) => f.id === id)).filter(Boolean)
     }

     const ql = q.trim()
     const variants = ql ? searchVariants(ql) : []
     const pinnedCount = prompts.filter((p) => p.pinned).length
     const filtered = prompts.filter((p) => {
       if (cat === '__pinned' && !p.pinned) return false
       if (cat === '\u0000' && p.category) return false
       if (cat && cat !== '__pinned' && cat !== '\u0000' && p.category !== cat) return false
       if (!ql) return true
       return searchMatch(p.title, variants)
         || searchMatch(p.summary, variants)
         || searchMatch(p.category, variants)
         || searchMatch(p.model, variants)
         || searchMatch(p.prompt, variants)
         || searchMatch(p.negative, variants)
         || searchMatch(p.params, variants)
         || (p.tags || []).some((t) => searchMatch(t, variants))
     })
     const shown = sortBy === 'recent'
       ? filtered.slice().sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
       : filtered
     const clampedIdx = shown.length ? Math.min(Math.max(0, activeIdx), shown.length - 1) : 0

     const catChoices = Array.from(new Set([...categories.map((c) => c.name), ...PROMPT_PRESET_CATEGORIES])).slice(0, 10)
     const modelChoices = Array.from(new Set([...prompts.map((p) => p.model).filter(Boolean), ...PROMPT_PRESET_MODELS])).slice(0, 8)

     const doCopy = async (p, mode) => {
       const kind = mode || 'pos'
       const vals = varMap[p.id] || {}
       const posText = renderPromptClient(p.prompt, vals)
       let out = posText
       let label = '提示词'
       if (kind === 'neg') { out = String(p.negative || '').trim(); label = '负向提示词' }
       else if (kind === 'both') {
         out = posText + (p.negative ? '\n\nNegative prompt: ' + p.negative : '')
         label = '正+负向提示词'
       } else if (kind === 'params') {
         out = String(p.params || '').trim()
         label = '参数备忘'
       }
       if (!out) { say('这项内容是空的'); return }
       const ok = await copyPromptText(out)
       if (!ok) { say('剪贴板写入被拦了,请展开后手动复制'); return }
       setCopiedId(p.id + ':' + kind)
       if (copiedTimer.current) clearTimeout(copiedTimer.current)
       copiedTimer.current = setTimeout(() => setCopiedId(''), 1400)
       run('prompt.use', { id: p.id })
       say('已复制「' + p.title + '」' + label)
       if (onCopied) onCopied({ autoHide, item: p, kind })
     }

     const startAdd = (preset) => {
       const base = preset || {}
       setMoreFields(!!(base.summary || base.negative || base.params || base.model || (base.tags && base.tags.length)))
       setForm({
         id: '',
         title: base.title || '',
         summary: base.summary || '',
         category: base.category || (cat && cat !== '__pinned' && cat !== '\u0000' ? cat : ''),
         model: base.model || '',
         prompt: base.prompt || '',
         negative: base.negative || '',
         params: base.params || '',
         tags: Array.isArray(base.tags) ? base.tags.join(' ') : String(base.tags || ''),
         pinned: !!base.pinned,
         files: [],
         removed: [],
         added: [],
       })
     }

     const startEdit = (p) => {
       const files = filesOf(p)
       setMoreFields(!!(p.summary || p.negative || p.params || p.model || (p.tags && p.tags.length) || files.length))
       setForm({
         id: p.id,
         title: p.title || '',
         summary: p.summary || '',
         category: p.category || '',
         model: p.model || '',
         prompt: p.prompt || '',
         negative: p.negative || '',
         params: p.params || '',
         tags: (p.tags || []).join(' '),
         pinned: !!p.pinned,
         files,
         removed: [],
         added: [],
       })
     }

     const clonePrompt = (p) => {
       startAdd({
         title: (p.title || '') + ' (变体)',
         summary: p.summary || '',
         category: p.category || '',
         model: p.model || '',
         prompt: p.prompt || '',
         negative: p.negative || '',
         params: p.params || '',
         tags: p.tags || [],
         pinned: false,
       })
     }

     const cancelForm = () => {
       if (form && form.added && form.added.length) {
         for (const id of form.added) run('file.delete', { id })
       }
       setForm(null)
     }

     const addFormFiles = async (list, nameOf) => {
       const picked = Array.from(list || []).slice(0, 6)
       if (!picked.length) return
       setBusyFile(true)
       try {
         const metas = await Promise.all(picked.map((f) => uploadFile(f, nameOf ? nameOf(f) : pickFileName(f))))
         setForm((cur) => cur ? {
           ...cur,
           files: [...(cur.files || []), ...metas].slice(0, 6),
           added: [...(cur.added || []), ...metas.map((m) => m.id)],
         } : cur)
       } catch (e) {
         say('参考图没传上去:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }

     const addFormPaste = async (src) => {
       if (!src) return
       if (src.files) return addFormFiles(src.files, shotName)
       if (src.localPath) { say(LOCAL_PASTE_TIP); return }
       setBusyFile(true)
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file))
         } else if (src.url) {
           meta = await uploadFromUrl(src.url)
         }
         if (meta) {
           setForm((cur) => cur ? {
             ...cur,
             files: [...(cur.files || []), meta].slice(0, 6),
             added: [...(cur.added || []), meta.id],
           } : cur)
         }
       } catch (e) {
         say('图片没贴进来:' + String((e && e.message) || e))
       } finally { setBusyFile(false) }
     }

     const dropFormFile = (f) => {
       if (!f || !f.id) return
       setForm((cur) => {
         if (!cur) return cur
         const isNew = (cur.added || []).includes(f.id)
         if (isNew) run('file.delete', { id: f.id })
         return {
           ...cur,
           files: (cur.files || []).filter((x) => x.id !== f.id),
           added: (cur.added || []).filter((id) => id !== f.id),
           removed: isNew ? (cur.removed || []) : [...(cur.removed || []), f.id],
         }
       })
     }

     const saveForm = async () => {
       if (!form || busySave || busyFile) return
       const prompt = String(form.prompt || '').trim()
       if (!prompt) { say('先粘贴或输入提示词内容'); return }
       const title = String(form.title || '').trim()
       const payload = {
         title,
         summary: String(form.summary || '').trim(),
         category: String(form.category || '').trim(),
         model: String(form.model || '').trim(),
         prompt,
         negative: String(form.negative || '').trim(),
         params: String(form.params || '').trim(),
         tags: String(form.tags || '').split(/[\s,，、]+/).filter(Boolean),
         pinned: !!form.pinned,
         files: (form.files || []).map((f) => f.id),
       }
       setBusySave(true)
       let body = null
       try {
         body = form.id
           ? await run('prompt.update', { id: form.id, ...payload, removeFiles: form.removed || [] })
           : await run('prompt.add', payload)
       } finally { setBusySave(false) }
       if (!writeOk(body)) { say('没存上,表单还留着,再点一次保存'); return }
       const savedTitle = body && body.result && body.result.title
       setForm(null)
       say(form.id ? '已更新提示词' : ('已存入:' + (savedTitle || '跑图工作台')))
     }

     const seedStarters = async () => {
       if (busySeed) return
       setBusySeed(true)
       try {
         const body = await run('prompt.seed', {})
         if (!writeOk(body)) { say('示范模板安装失败,再试一次'); return }
         const r = body.result || {}
         say(r.added > 0 ? '已装入 ' + r.added + ' 条常用跑图预设' : '示范预设都已经在库里了')
       } finally { setBusySeed(false) }
     }

     const exportPack = async () => {
       const body = await run('prompt.export', {})
       if (!body || !body.result) { say('导出失败'); return }
       try {
         const blob = new Blob([JSON.stringify(body.result, null, 2)], { type: 'application/json' })
         const a = document.createElement('a')
         a.href = URL.createObjectURL(blob)
         a.download = 'desk-kit-prompts-' + new Date().toISOString().slice(0, 10) + '.json'
         a.click()
         setTimeout(() => URL.revokeObjectURL(a.href), 5000)
         say('已导出 ' + (body.result.prompts || []).length + ' 条提示词')
       } catch (e) { say('导出失败:' + String((e && e.message) || e)) }
     }

     const importPackFile = async (file) => {
       if (!file) return
       try {
         const text = await file.text()
         const pack = JSON.parse(text)
         const body = await run('prompt.import', { pack })
         if (!writeOk(body)) { say('导入失败,请确认是提示词包 JSON'); return }
         const r = body.result || {}
         say('已导入 ' + (r.added || 0) + ' 条提示词' + (r.skipped ? '(跳过重复 ' + r.skipped + ' 条)' : ''))
       } catch (e) {
         say('读文件失败:' + String((e && e.message) || e))
       }
     }

     // ---- 回收站 ----
     if (view === 'trash') {
       return h(React.Fragment, null, [
         h('div', { key: 'bar', className: '__dk_toolbar' }, [
           h('button', { key: 'b', className: '__dk_btn', onClick: () => setView('all') }, [h(Ico, { key: 'i', name: 'chevronLeft', size: 14 }), ' 返回工作台']),
           h('span', { key: 'h', className: '__dk_hint' }, '删掉的提示词都在这里,可随时恢复'),
         ]),
         trashed.length
           ? trashed.map((p) => h('div', { key: p.id, className: '__dk_item' }, [
             h('div', { key: 't', className: '__dk_itop' }, [
               h('div', { key: 'x', className: '__dk_itext' }, p.title),
               h('div', { key: 'act', className: '__dk_iact' }, [
                 h('button', { key: 'rs', className: '__dk_mini', title: '恢复', onClick: () => run('prompt.restore', { id: p.id }) }, h(Ico, { name: 'undo', size: 15 })),
                 h(InlineConfirmBtn, { key: 'pg', title: '彻底删除', confirmText: '彻底删除', onConfirm: () => run('prompt.purge', { id: p.id }) }),
               ]),
             ]),
             p.summary ? h('div', { key: 's', className: '__dk_note', style: { marginTop: '4px' } }, p.summary) : null,
             h('div', { key: 'm', className: '__dk_imeta' }, [
               p.category ? h('span', { key: 'c' }, p.category) : null,
               h('span', { key: 'd' }, '删除于 ' + fmtWhen(p.deletedAt)),
             ]),
           ]))
           : h('div', { key: 'e', className: '__dk_empty' }, [
             h('div', { key: 't', className: '__dk_emptytitle' }, '提示词回收站是空的'),
             h('div', { key: 'h', className: '__dk_note' }, '删掉的提示词会先留在这儿,随时能找回。'),
           ]),
       ])
     }

     const formVars = form ? extractPromptVarsClient(form.prompt) : []
     const autoCat = form && form.prompt && !String(form.category || '').trim() ? inferPromptCategoryClient(form.prompt) : ''
     const autoTitle = form && form.prompt ? inferPromptTitleClient(form.prompt, form.category || autoCat, form.summary) : ''

     return h(React.Fragment, null, [
       h(Lightbox, { key: 'light', file: viewing, onClose: () => setViewing(null), notify }),
       h('input', {
         key: 'imp', ref: importPicker, type: 'file', accept: '.json,application/json', style: { display: 'none' },
         onChange: (e) => { importPackFile(e.target.files && e.target.files[0]); e.target.value = '' },
       }),

       // 顶部极速热搜框:Ctrl+Alt+P 调出直落于此,↑↓选卡,Enter 一键复制
       h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
         h('input', {
           key: 'i', ref: searchRef, className: '__dk_input', type: 'search',
           'data-dk-prompt-search': '1',
           placeholder: '搜提示词、分类或风格…',
           title: '支持中英别名(如 pixel / 像素、poster / 海报);↑↓ 选卡,Enter 一键复制',
           value: q,
           onChange: (e) => { setQ(e.target.value); setActiveIdx(0); setKbdNav(!!e.target.value.trim()) },
           onBlur: () => setKbdNav(false),
           onKeyDown: (e) => {
             if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); setActiveIdx(0); setKbdNav(false); return }
             if (e.key === 'ArrowDown' && shown.length) { e.preventDefault(); setKbdNav(true); setActiveIdx((i) => (i + 1) % shown.length); return }
             if (e.key === 'ArrowUp' && shown.length) { e.preventDefault(); setKbdNav(true); setActiveIdx((i) => (i - 1 + shown.length) % shown.length); return }
             if (e.key === 'Enter' && shown.length && !form && !isImeComposing(e)) {
               e.preventDefault()
               const target = shown[clampedIdx]
               if (!target) return
               const vars = extractPromptVarsClient(target.prompt)
               const vals = varMap[target.id] || {}
               const needsFill = vars.some((v) => !v.defaultValue && !String(vals[v.name] || '').trim())
               if (needsFill && varOpen !== target.id) {
                 setVarOpen(target.id)
                 say('请先填一下变量槽,再按 Enter 复制')
                 return
               }
               doCopy(target, 'pos')
             }
           },
         }),
         q ? h('button', { key: 'x', className: '__dk_qclear', title: '清空', 'aria-label': '清空搜索', onClick: () => { setQ(''); setKbdNav(false) } }, h(Ico, { name: 'x', size: 14 })) : null,
       ])),

       // 工具条:单行紧凑布局(克制蓝色预算,只留「新提示词」为主色)
       h('div', { key: 'bar', className: '__dk_toolbar __dk_ptoolbar' }, [
         h('button', { key: 'a', className: '__dk_btn p', onClick: () => (form ? cancelForm() : startAdd()) }, [
           h(Ico, { key: 'i', name: 'plus', size: 14 }), form ? ' 收起' : ' 新提示词',
         ]),
         h('button', {
           key: 'st', type: 'button', className: '__dk_pill',
           title: sortBy === 'hot' ? '当前按置顶+常用度排序,点一下切到最新' : '当前按最新修改排序,点一下切回最常用',
           onClick: () => setSortBy((v) => (v === 'hot' ? 'recent' : 'hot')),
         }, sortBy === 'hot' ? '排序:最常用' : '排序:最新'),
         isDesktop
           ? h('button', {
             key: 'ah', type: 'button', className: '__dk_pill' + (autoHide ? ' on' : ''),
             title: '复制提示词后自动收起悬浮框,直接回原窗口 Ctrl+V',
             onClick: () => run('settings.update', { promptAutoHide: !autoHide }),
           }, [h('span', { key: 'd', className: '__dk_pill_dot' }), autoHide ? '复制即收起' : '保持展开'])
           : null,
       ]),

       // 新建 / 编辑 / 克隆表单
       form ? h('div', {
         key: 'form',
         className: '__dk_form' + (dropOver ? ' __dk_drop_on' : ''),
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelForm() } },
         onPaste: (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault(); e.stopPropagation()
           addFormPaste(src)
         },
         onDragOver: (e) => {
           if (!filesFromDataTransfer(e.dataTransfer).length) return
           e.preventDefault(); e.stopPropagation()
           if (!dropOver) setDropOver(true)
         },
         onDragLeave: (e) => {
           if (dropOver && !e.currentTarget.contains(e.relatedTarget)) setDropOver(false)
         },
         onDrop: (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           setDropOver(false)
           if (!files.length) return
           e.preventDefault(); e.stopPropagation()
           addFormFiles(files)
         },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [
             h('span', { key: 'a' }, form.id ? '编辑提示词' : '先贴提示词内容'),
             h('span', { key: 'b' }, '标题留空自动提取关键词 · Ctrl+Enter 存'),
           ]),
           h('textarea', {
             key: 'pr', className: '__dk_input __dk_textarea', rows: 5, autoFocus: true,
             placeholder: '直接粘贴你的跑图提示词正文…\n需要替换主体可写 {{主体:默认值}} · 也可以直接 Ctrl+V 贴一张成图当封面',
             value: form.prompt,
             onChange: (e) => setForm((f) => ({ ...f, prompt: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !isImeComposing(e)) { e.preventDefault(); saveForm() } },
           }),
           formVars.length
             ? h('div', { key: 'fv', className: '__dk_hint' }, '已识别动态变量:' + formVars.map((v) => v.name + (v.defaultValue ? '(默认:' + v.defaultValue + ')' : '')).join(' · '))
             : null,
           h('div', { key: 'trow', className: '__dk_frow' }, [
             h('input', {
               key: 't', className: '__dk_input',
               placeholder: autoTitle ? '标题(留空自动命名:「' + autoTitle + '」)' : '标题(可选,留空自动从内容提取关键词)',
               value: form.title,
               onChange: (e) => setForm((f) => ({ ...f, title: e.target.value })),
               onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); saveForm() } },
             }),
             !String(form.title || '').trim() && autoTitle
               ? h('button', {
                 key: 'useauto', type: 'button', className: '__dk_btn',
                 title: '把自动提炼的关键词填进标题框以便微调',
                 onClick: () => setForm((f) => ({ ...f, title: autoTitle })),
               }, '用建议名')
               : null,
           ]),
           h('div', { key: 'cp', className: '__dk_collpick' }, [
             h('span', { key: 'l', className: '__dk_collpicklabel' }, autoCat ? '分类(自动:' + autoCat + ')' : '分类'),
             ...catChoices.slice(0, 8).map((name) => h('button', {
               key: 'c-' + name, type: 'button',
               className: '__dk_collbtn' + (String(form.category || '').trim() === name ? ' on' : ''),
               onClick: () => setForm((f) => ({ ...f, category: String(f.category || '').trim() === name ? '' : name })),
             }, name)),
           ]),
           h('div', { key: 'pin', className: '__dk_frow', style: { marginTop: '2px' } }, [
             h('button', {
               key: 'more', type: 'button', className: '__dk_chip' + (moreFields ? ' on' : ''),
               onClick: () => setMoreFields((v) => !v),
             }, [h(Ico, { key: 'i', name: moreFields ? 'chevronUp' : 'chevronDown', size: 12 }), moreFields ? ' 收起更多' : ' 补充用途 / 负向 / 模型 / 参数']),
             h('button', {
               key: 'p', type: 'button', className: '__dk_chip' + (form.pinned ? ' on' : ''),
               onClick: () => setForm((f) => ({ ...f, pinned: !f.pinned })),
             }, [h(Ico, { key: 'i', name: 'pin', size: 12 }), form.pinned ? ' 已置顶' : ' 置顶']),
             h('button', {
               key: 'af', type: 'button', className: '__dk_btn', disabled: busyFile,
               title: '上传效果参考图(也可以直接 Ctrl+V 贴图或拖入)',
               onClick: () => filePicker.current && filePicker.current.click(),
             }, [h(Ico, { key: 'i', name: 'image', size: 13 }), busyFile ? ' 上传中…' : ' 参考图']),
           ]),
           moreFields ? h(React.Fragment, { key: 'ext' }, [
             h('input', {
               key: 'sm', className: '__dk_input',
               placeholder: '一句话用途说明(可选,留空自动截取首行摘要)',
               value: form.summary,
               onChange: (e) => setForm((f) => ({ ...f, summary: e.target.value })),
             }),
             h('div', { key: 'cm', className: '__dk_frow' }, [
               h('input', {
                 key: 'c', className: '__dk_input', placeholder: '自定义分类(留空自动归类)',
                 value: form.category,
                 onChange: (e) => setForm((f) => ({ ...f, category: e.target.value })),
               }),
               h('input', {
                 key: 'm', className: '__dk_input', placeholder: '适用模型(如 Flux / NAI V5 / 通用)',
                 value: form.model,
                 onChange: (e) => setForm((f) => ({ ...f, model: e.target.value })),
               }),
             ]),
             h('div', { key: 'mp', className: '__dk_collpick' }, [
               h('span', { key: 'l', className: '__dk_collpicklabel' }, '模型'),
               ...modelChoices.map((name) => h('button', {
                 key: 'm-' + name, type: 'button',
                 className: '__dk_collbtn' + (String(form.model || '').trim() === name ? ' on' : ''),
                 onClick: () => setForm((f) => ({ ...f, model: name })),
               }, name)),
             ]),
             h('textarea', {
               key: 'ng', className: '__dk_input __dk_textarea', rows: 2,
               placeholder: '负向提示词(可选)',
               value: form.negative,
               onChange: (e) => setForm((f) => ({ ...f, negative: e.target.value })),
               onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !isImeComposing(e)) { e.preventDefault(); saveForm() } },
             }),
             h('input', {
               key: 'pa', className: '__dk_input',
               placeholder: '常用参数备忘(可选,如 832×1216 · Steps 28 · CFG 5.5)',
               value: form.params,
               onChange: (e) => setForm((f) => ({ ...f, params: e.target.value })),
             }),
             h('input', {
               key: 'tg', className: '__dk_input',
               placeholder: '标签,空格分隔(可选,方便按风格/关键词搜索)',
               value: form.tags,
               onChange: (e) => setForm((f) => ({ ...f, tags: e.target.value })),
             }),
           ]) : null,
         ]),
         h('input', {
           key: 'fi', ref: filePicker, type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' },
           onChange: (e) => { addFormFiles(e.target.files); e.target.value = '' },
         }),
         ((form.files && form.files.length) || busyFile)
           ? h('div', { key: 'df', className: '__dk_draftfiles' }, [
             h(FileGrid, {
               key: 'g',
               files: busyFile ? (form.files || []).concat([{ id: '__dk_pbusy', name: '上传中…', uploading: true }]) : (form.files || []),
               onRemove: (f) => { if (!f.uploading) dropFormFile(f) },
               onOpen: (f) => { if (!f.uploading) setViewing(f) },
             }),
           ])
           : null,
         h('div', { key: 'r', className: '__dk_frow' }, [
           h('button', {
             key: 's', className: '__dk_btn p',
             disabled: busySave || busyFile || !String(form.prompt || '').trim(),
             onClick: saveForm,
           }, busySave ? '保存中…' : '保存提示词'),
           h('button', { key: 'c', className: '__dk_btn', onClick: cancelForm }, '取消'),
         ]),
       ]) : null,

       // 分类快捷胶囊
       h('div', { key: 'chips', className: '__dk_groupchips' }, [
         h('button', { key: 'all', className: '__dk_chip' + (cat === '' ? ' on' : ''), onClick: () => { setCat(''); setActiveIdx(0) } }, '全部 ' + prompts.length),
         pinnedCount
           ? h('button', { key: 'pin', className: '__dk_chip' + (cat === '__pinned' ? ' on' : ''), onClick: () => { setCat('__pinned'); setActiveIdx(0) } }, [h(Ico, { key: 'i', name: 'pin', size: 11 }), ' 置顶 ' + pinnedCount])
           : null,
         ...categories.map((c) => h('button', {
           key: c.name, className: '__dk_chip' + (cat === c.name ? ' on' : ''),
           onClick: () => { setCat(c.name); setActiveIdx(0) },
         }, c.name + ' ' + c.count)),
         ungrouped
           ? h('button', { key: 'none', className: '__dk_chip' + (cat === '\u0000' ? ' on' : ''), onClick: () => { setCat('\u0000'); setActiveIdx(0) } }, '未分类 ' + ungrouped)
           : null,
       ]),

       // 提示词卡片列表
       shown.length
         ? h('div', { key: 'list', className: '__dk_plist' }, shown.map((p, idx) => {
           const files = filesOf(p)
           const cover = files.find((f) => isImage(f)) || null
           const vars = extractPromptVarsClient(p.prompt)
           const vals = varMap[p.id] || {}
           const resolved = renderPromptClient(p.prompt, vals)
           const isOpen = expanded === p.id
           const showVars = vars.length > 0 && (varOpen === p.id || isOpen)
           const isAct = kbdNav && idx === clampedIdx
           const justCopied = copiedId === p.id + ':pos'
           const distinctSummary = summaryIsDistinct(p.summary, resolved)
           const longPrompt = resolved.length > 78 || resolved.includes('\n')
           return h('div', {
             key: p.id,
             className: '__dk_pcard' + (isAct ? ' __dk_pcard--act' : ''),
             onMouseEnter: () => { setActiveIdx(idx); if (kbdNav) setKbdNav(false) },
             onDoubleClick: (e) => {
               const tag = e.target && e.target.tagName
               if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return
               doCopy(p, 'pos')
             },
           }, [
             h('div', { key: 'head', className: '__dk_phead' }, [
               cover
                 ? h('button', {
                   key: 'cov', type: 'button', className: '__dk_pcover',
                   title: '查看效果参考图', onClick: () => setViewing(cover),
                 }, h('img', { src: fileUrl(cover.id), alt: p.title, loading: 'lazy' }))
                 : null,
               h('div', { key: 'main', className: '__dk_pmain' }, [
                 h('div', { key: 'tr', className: '__dk_ptitlerow' }, [
                   p.pinned ? h('span', { key: 'pi', className: '__dk_pinico', title: '已置顶' }, h(Ico, { name: 'pin', size: 12 })) : null,
                   h('span', { key: 'tt', className: '__dk_ptitle', title: p.title }, ql ? highlight(p.title, ql) : p.title),
                 ]),
                 distinctSummary
                   ? h('div', { key: 'sm', className: '__dk_psummary' }, ql ? highlight(p.summary, ql) : p.summary)
                   : null,
                 h('div', { key: 'mt', className: '__dk_pmeta' }, [
                   p.category ? h('span', { key: 'c', className: '__dk_pcat' }, p.category) : null,
                   p.model ? h('span', { key: 'm', className: '__dk_pmodel' }, p.model) : null,
                   vars.length ? h('span', { key: 'v' }, vars.length + ' 变量') : null,
                   p.uses ? h('span', { key: 'u' }, '用过 ' + p.uses + ' 次') : null,
                 ]),
               ]),
               h('button', {
                 key: 'cp', type: 'button',
                 className: '__dk_pcopy' + (justCopied ? ' on' : ''),
                 title: '一键复制正向提示词(双击卡片也能直接复制)',
                 onClick: () => doCopy(p, 'pos'),
               }, [h(Ico, { key: 'i', name: justCopied ? 'check' : 'copy', size: 13 }), justCopied ? ' 已复制' : ' 复制']),
             ]),

             // 变量快速填空条(不修改原模板,填完直接点复制)
             showVars
               ? h('div', { key: 'vars', className: '__dk_pvars' }, vars.map((v) =>
                 h('label', { key: v.name, className: '__dk_pvar' }, [
                   h('span', { key: 'l', className: '__dk_pvarl' }, v.name),
                   h('input', {
                     key: 'i', className: '__dk_pvari',
                     placeholder: v.defaultValue ? '默认: ' + v.defaultValue : '输入 ' + v.name + '…',
                     value: vals[v.name] || '',
                     onChange: (e) => {
                       const nextVal = e.target.value
                       setVarMap((cur) => ({ ...cur, [p.id]: { ...(cur[p.id] || {}), [v.name]: nextVal } }))
                     },
                     onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); doCopy(p, 'pos') } },
                   }),
                 ])))
               : null,

             // 正向提示词预览(内层限行、外层留白,绝不把底行汉字截成半截)
             h('div', {
               key: 'pv',
               className: '__dk_ppreview' + (isOpen ? ' __dk_ppreview--open' : ''),
               title: isOpen ? '点一下收起' : '点一下展开全文 · 双击直接复制',
               onClick: () => setExpanded(isOpen ? '' : p.id),
             }, h('div', { className: '__dk_ppreview_t' }, ql ? highlight(resolved, ql) : resolved)),

             isOpen && p.negative
               ? h('div', { key: 'neg', className: '__dk_pblock' }, [
                 h('span', { key: 'l', className: '__dk_pblockl' }, '负向'),
                 h('span', { key: 't', className: '__dk_pblockt' }, p.negative),
               ])
               : null,
             isOpen && p.params
               ? h('div', { key: 'par', className: '__dk_pblock' }, [
                 h('span', { key: 'l', className: '__dk_pblockl' }, '参数'),
                 h('span', { key: 't', className: '__dk_pblockt' }, p.params),
               ])
               : null,
             isOpen && files.length > 1
               ? h(FileGrid, { key: 'fg', files, onOpen: (f) => setViewing(f) })
               : null,

             // 底部快捷操作栏
             h('div', { key: 'act', className: '__dk_pact' }, [
               longPrompt
                 ? h('button', {
                   key: 'ex', type: 'button', className: '__dk_pmini',
                   onClick: () => setExpanded(isOpen ? '' : p.id),
                 }, isOpen ? '收起' : '展开全文')
                 : null,
               vars.length
                 ? h('button', {
                   key: 'vb', type: 'button',
                   className: '__dk_pmini' + (showVars ? ' on' : ''),
                   onClick: () => setVarOpen(varOpen === p.id ? '' : p.id),
                 }, showVars ? '收起变量' : '填变量')
                 : null,
               p.negative
                 ? h('button', {
                   key: 'nb', type: 'button', className: '__dk_pmini',
                   title: '复制负向提示词', onClick: () => doCopy(p, 'neg'),
                 }, copiedId === p.id + ':neg' ? '已复制负向' : '负向')
                 : null,
               p.negative
                 ? h('button', {
                   key: 'bb', type: 'button', className: '__dk_pmini',
                   title: '同时复制正+负向提示词', onClick: () => doCopy(p, 'both'),
                 }, copiedId === p.id + ':both' ? '已复制全套' : '正+负')
                 : null,
               p.params
                 ? h('button', {
                   key: 'pb', type: 'button', className: '__dk_pmini',
                   title: '复制参数备忘', onClick: () => doCopy(p, 'params'),
                 }, copiedId === p.id + ':params' ? '已复制参数' : '参数')
                 : null,
               h('span', { key: 'sp', className: '__dk_spacer' }),
               h('button', {
                 key: 'pin', type: 'button', className: '__dk_mini' + (p.pinned ? ' on' : ''),
                 title: p.pinned ? '取消置顶' : '置顶常用', 'aria-label': '置顶',
                 onClick: () => run('prompt.update', { id: p.id, pinned: !p.pinned }),
               }, h(Ico, { name: 'pin', size: 13 })),
               h('button', {
                 key: 'cl', type: 'button', className: '__dk_pmini',
                 title: '基于此条克隆一个新变体',
                 onClick: () => clonePrompt(p),
               }, '变体'),
               h('button', {
                 key: 'ed', type: 'button', className: '__dk_mini',
                 title: '编辑', 'aria-label': '编辑',
                 onClick: () => startEdit(p),
               }, h(Ico, { name: 'edit', size: 13 })),
               h('button', {
                 key: 'dl', type: 'button', className: '__dk_mini __dk_mini--danger',
                 title: '移入回收站', 'aria-label': '移入回收站',
                 onClick: async () => {
                   const body = await run('prompt.delete', { id: p.id })
                   if (!writeOk(body)) { say('没删掉,这条还在'); return }
                   say('已移入回收站', { action: 'prompt.restore', payload: { id: p.id } })
                 },
               }, h(Ico, { name: 'trash', size: 13 })),
             ]),
           ])
         }))
         : h('div', { key: 'e', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, ql ? '没找到匹配的提示词' : (prompts.length ? '这个分类下还没有提示词' : '跑图提示词工作台还是空的')),
           h('div', { key: 'h', className: '__dk_note' }, ql
             ? '换个关键词试试(支持中英别名,如「像素 / pixel」「海报 / poster」)。'
             : (prompts.length
               ? '点「新提示词」加一条,或者切换上面的分类查看。'
               : '把高频的像素化、海报设计、立绘、重绘提示词存进来;热键 Ctrl+Alt+P 随手调出,Enter 一键复制。')),
           !form ? h('div', { key: 'a', className: '__dk_emptyact' }, [
             ql
               ? h('button', { key: 'rs', className: '__dk_btn', onClick: () => setQ('') }, '清空搜索')
               : h('button', { key: 'nw', className: '__dk_btn p', onClick: () => startAdd() }, '新建提示词'),
             !prompts.length
               ? h('button', { key: 'sd', className: '__dk_btn', disabled: busySeed, onClick: seedStarters }, busySeed ? '装入中…' : '装 4 条示范预设')
               : null,
           ]) : null,
         ]),

       // 页脚:提示词包导出 / 导入 / 回收站
       h('div', { key: 'foot', className: '__dk_foot' }, [
         prompts.length
           ? h('button', { key: 'ex', type: 'button', className: '__dk_chip', onClick: exportPack }, [h(Ico, { key: 'i', name: 'download', size: 12 }), ' 导出词包'])
           : null,
         h('button', { key: 'im', type: 'button', className: '__dk_chip', onClick: () => importPicker.current && importPicker.current.click() }, '导入词包'),
         h('span', { key: 'sp', className: '__dk_spacer' }),
         h('button', { key: 'tr', type: 'button', className: '__dk_chip', onClick: () => setView('trash') }, '回收站 (' + (state && state.promptCounts ? state.promptCounts.trash : trashed.length) + ')'),
       ]),
     ])
   }
   // ---------------------------------------------------------------- 工作模式:多平台 API 密钥管理
   const AK_PROTOCOLS = [
     { value: 'openai', label: 'OpenAI 兼容', sub: 'GET /models · Bearer' },
     { value: 'anthropic', label: 'Anthropic', sub: 'GET /v1/models · x-api-key' },
     { value: 'gemini', label: 'Gemini', sub: 'GET /v1beta/models · x-goog-api-key' },
     { value: 'image', label: '生图专用', sub: 'Bearer · 支持自定义探测路径' },
     { value: 'custom', label: '自定义', sub: 'Bearer · 可填自定义探测路径' },
   ]
   const AK_PROTO_LABELS = Object.fromEntries(AK_PROTOCOLS.map((p) => [p.value, p.label]))
   const AK_CATEGORIES = ['大模型', '生图', '通用', '视频', '语音']

   /** 根据模型 ID 启发式归类（供全屏模型浏览器按生图/对话/推理/嵌入/视频/语音快筛）。 */
   function classifyModelKindClient(id) {
     const s = String(id || '').toLowerCase()
     if (/(image|imagen|flux|midjourney|mj-|dall-?e|sdxl|sd3|stable-diffusion|seedream|jimeng|ideogram|recraft|banana|kolors|cogview|wanx|qwen-image|hidream|kandinsky|playground)/.test(s)) return '生图'
     if (/(sora|veo|kling|runway|luma|pika|minimax-video|wan-?2|cogvideo|hailuo|video)/.test(s)) return '视频'
     if (/(whisper|tts|audio|speech|realtime|voice|transcribe|cosyvoice|sensevoice)/.test(s)) return '语音'
     if (/(embed|embedding|rerank|bge-|gte-|m3e|jina-embed)/.test(s)) return '嵌入'
     if (/(^o[134](?:-|$)|\/o[134](?:-|$)|reasoner|thinking|-r1(?:-|$)|qwq|deepseek-r)/.test(s)) return '推理'
     return '对话'
   }

   function inferProtocolClient(url, line) {
     const hay = (String(url || '') + ' ' + String(line || '')).toLowerCase()
     if (/anthropic|claude/.test(hay)) return 'anthropic'
     if (/gemini|generativelanguage|v1beta|google/.test(hay)) return 'gemini'
     if (/imagen|midjourney|flux|seedream|jimeng|stability|ideogram|bfl|生图|画图/.test(hay)) return 'image'
     return 'openai'
   }

   function inferCategoryClient(line, secret) {
     const hay = String(line || '').toLowerCase()
     if (/生图|出图|画图|跑图|image|flux|mj|midjourney|banana|seedream|dalle|imagen|sdxl/.test(hay)) return '生图'
     if (/视频|video|sora|kling|veo|runway/.test(hay)) return '视频'
     if (/语音|音频|audio|tts|whisper|asr/.test(hay)) return '语音'
     if (/通用|all|general|全能/.test(hay)) return '通用'
     if (/^aiza/i.test(String(secret || '')) && /图|banana|imagen/.test(hay)) return '生图'
     return '大模型'
   }

   const AK_BULK_KEY_RE = /(?:^|[\s:=："'`（(【\[,，;；|])((?:[a-z]{1,8}-)?sk-[A-Za-z0-9._-]{10,}|ms-[A-Za-z0-9._-]{12,}|AIza[0-9A-Za-z_-]{12,}|rk-[A-Za-z0-9._-]{10,}|gsk_[A-Za-z0-9_-]{12,}|xai-[A-Za-z0-9_-]{12,}|hf_[A-Za-z0-9_-]{12,}|csk-[A-Za-z0-9_-]{12,}|nvapi-[A-Za-z0-9_-]{12,})(?=$|[\s"'`）)】\],，;；|])/gi

   function parseHeadersTextClient(text) {
     const out = []
     const seen = new Set()
     for (const line of String(text || '').split(/\r?\n/)) {
       const idx = line.indexOf(':')
       if (idx <= 0) continue
       const key = line.slice(0, idx).trim().slice(0, 80)
       const value = line.slice(idx + 1).replace(/[\r\n]+/g, ' ').trim().slice(0, 400)
       if (!key || !value || !/^[A-Za-z0-9-]+$/.test(key)) continue
       const low = key.toLowerCase()
       if (seen.has(low)) continue
       seen.add(low)
       out.push({ key, value })
       if (out.length >= 10) break
     }
     return out
   }

   function formatHeadersTextClient(headers) {
     if (!Array.isArray(headers) || !headers.length) return ''
     return headers.filter((x) => x && x.key && x.value).map((x) => x.key + ': ' + x.value).join('\n')
   }

   function allModelsOfKeyClient(k) {
     if (!k || typeof k !== 'object') return []
     const out = []
     const seen = new Set()
     const add = (arr) => {
       for (const m of Array.isArray(arr) ? arr : []) {
         const s = String(m || '').trim()
         if (!s || seen.has(s)) continue
         seen.add(s)
         out.push(s)
       }
     }
     add(k.favoriteModels)
     add(k.customModels)
     add(k.probe && k.probe.models)
     return out
   }

   function consoleUrlOf(p) {
     if (p && p.consoleUrl) return p.consoleUrl
     const first = p && p.endpoints && p.endpoints[0] && p.endpoints[0].baseUrl
     if (!first) return ''
     try { return new URL(first).origin } catch { return '' }
   }

   /** 生成可直接粘贴进终端 / 脚本 / 客户端的 .env、curl 或 Python 配置片段。 */
   function buildConfigSnippetClient(format, { endpoint, apiKey, model } = {}) {
     const ep = endpoint || {}
     const proto = String(ep.protocol || 'openai').toLowerCase()
     const baseUrl = String(ep.baseUrl || '').replace(/\/+$/, '')
     const key = String(apiKey || 'YOUR_API_KEY')
     const mdl = String(model || (proto === 'anthropic' ? 'claude-sonnet-4-20250514' : proto === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o'))
     const hdrs = Array.isArray(ep.headers) ? ep.headers.filter((x) => x && x.key && x.value) : []

     if (format === 'env') {
       if (proto === 'anthropic') {
         return ['ANTHROPIC_BASE_URL=' + baseUrl, 'ANTHROPIC_API_KEY=' + key, 'ANTHROPIC_MODEL=' + mdl].join('\n')
       }
       if (proto === 'gemini') {
         return ['GEMINI_BASE_URL=' + baseUrl, 'GEMINI_API_KEY=' + key, 'GEMINI_MODEL=' + mdl].join('\n')
       }
       return ['OPENAI_BASE_URL=' + baseUrl, 'OPENAI_API_KEY=' + key, 'OPENAI_MODEL=' + mdl].join('\n')
     }

     if (format === 'curl') {
       const extra = hdrs.map((x) => '  -H "' + x.key + ': ' + x.value.replace(/"/g, '\\"') + '" \\').join('\n')
       if (proto === 'anthropic') {
         const url = /\/v\d+$/i.test(baseUrl) ? (baseUrl + '/messages') : (baseUrl + '/v1/messages')
         return [
           'curl -X POST "' + url + '" \\',
           '  -H "x-api-key: ' + key + '" \\',
           '  -H "anthropic-version: 2023-06-01" \\',
           extra,
           '  -H "Content-Type: application/json" \\',
           '  -d \'{"model":"' + mdl + '","max_tokens":256,"messages":[{"role":"user","content":"Hello"}]}\'',
         ].filter(Boolean).join('\n')
       }
       if (proto === 'gemini') {
         const prefix = /\/v\d+(?:alpha|beta)?$/i.test(baseUrl) ? baseUrl : (baseUrl + '/v1beta')
         return [
           'curl -X POST "' + prefix + '/models/' + mdl + ':generateContent" \\',
           '  -H "x-goog-api-key: ' + key + '" \\',
           extra,
           '  -H "Content-Type: application/json" \\',
           '  -d \'{"contents":[{"parts":[{"text":"Hello"}]}]}\'',
         ].filter(Boolean).join('\n')
       }
       const url = /\/v\d+(?:alpha|beta)?$/i.test(baseUrl) ? (baseUrl + '/chat/completions') : (baseUrl + '/v1/chat/completions')
       return [
         'curl -X POST "' + url + '" \\',
         '  -H "Authorization: Bearer ' + key + '" \\',
         extra,
         '  -H "Content-Type: application/json" \\',
         '  -d \'{"model":"' + mdl + '","messages":[{"role":"user","content":"Hello"}]}\'',
       ].filter(Boolean).join('\n')
     }

     // python
     const hdrDict = hdrs.length
       ? ', default_headers={' + hdrs.map((x) => JSON.stringify(x.key) + ': ' + JSON.stringify(x.value)).join(', ') + '}'
       : ''
     if (proto === 'anthropic') {
       return [
         'from anthropic import Anthropic',
         'client = Anthropic(base_url=' + JSON.stringify(baseUrl) + ', api_key=' + JSON.stringify(key) + hdrDict + ')',
         'resp = client.messages.create(model=' + JSON.stringify(mdl) + ', max_tokens=256, messages=[{"role": "user", "content": "Hello"}])',
         'print(resp.content[0].text)',
       ].join('\n')
     }
     if (proto === 'gemini') {
       return [
         'from google import genai',
         'client = genai.Client(api_key=' + JSON.stringify(key) + ', http_options={"base_url": ' + JSON.stringify(baseUrl) + '})',
         'resp = client.models.generate_content(model=' + JSON.stringify(mdl) + ', contents="Hello")',
         'print(resp.text)',
       ].join('\n')
     }
     return [
       'from openai import OpenAI',
       'client = OpenAI(base_url=' + JSON.stringify(baseUrl) + ', api_key=' + JSON.stringify(key) + hdrDict + ')',
       'resp = client.chat.completions.create(model=' + JSON.stringify(mdl) + ', messages=[{"role": "user", "content": "Hello"}])',
       'print(resp.choices[0].message.content)',
     ].join('\n')
   }

   /** 前端纯函数：从杂乱粘贴文本里自动拆解 Base URL 与 API Key 行（支持 sk-/ms-/gy-sk-/AIza/.env）。 */
   function parseBulkApiInputClient(text) {
     const lines = String(text || '').split(/\r?\n/)
     const endpoints = []
     const keys = []
     const seenUrls = new Set()
     const seenSecrets = new Set()
     for (const rawLine of lines) {
       const line = rawLine.trim()
       if (!line || line.startsWith('#')) continue
       const urlMatches = line.match(/https?:\/\/[^\s,，;；"'`<>)\]}）】]+/gi) || []
       for (const rawUrl of urlMatches) {
         const clean = rawUrl.replace(/\/+$/, '')
         if (!clean || seenUrls.has(clean)) continue
         seenUrls.add(clean)
         const protocol = inferProtocolClient(clean, line)
         endpoints.push({ protocol, label: AK_PROTO_LABELS[protocol] || 'OpenAI 兼容', baseUrl: clean, probePath: '', headers: [] })
       }
       const rest = line.replace(/https?:\/\/[^\s,，;；"'`<>)\]}）】]+/gi, ' ')
       AK_BULK_KEY_RE.lastIndex = 0
       let m
       let hit = false
       while ((m = AK_BULK_KEY_RE.exec(rest)) !== null) {
         const secret = m[1].trim()
         if (!secret || seenSecrets.has(secret)) continue
         seenSecrets.add(secret)
         hit = true
         const labelPart = rest.replace(secret, '')
           .replace(/^(?:export\s+)?(?:[A-Z0-9_]*API[_-]?KEY|api[_ -]?key|key|token|密钥|bearer)\s*[:：=]?\s*/i, '')
           .replace(/^["'`]+|["'`]+$/g, '')
           .replace(/[:：=\-—|]+$/, '')
           .trim()
         const category = inferCategoryClient(line, secret)
         keys.push({ name: labelPart.slice(0, 40) || (category + ' Key ' + (keys.length + 1)), category, secret, endpointId: '', allowAI: true, note: '' })
       }
       if (!hit && !urlMatches.length) {
         const kv = /^(?:export\s+)?(?:([^:=：]{1,36})[:=：]\s*)?["'`]?([A-Za-z0-9._-]{20,})["'`]?$/.exec(rest.trim())
         if (kv && !seenSecrets.has(kv[2])) {
           seenSecrets.add(kv[2])
           const category = inferCategoryClient(line, kv[2])
           const rawLabel = (kv[1] || '').replace(/^(?:[A-Z0-9_]*API[_-]?KEY|api[_ -]?key|key|token|密钥)$/i, '').trim()
           keys.push({ name: rawLabel.slice(0, 40) || (category + ' Key ' + (keys.length + 1)), category, secret: kv[2], endpointId: '', allowAI: true, note: '' })
         }
       }
     }
     return { endpoints, keys }
   }

   /** 前端纯函数：把一整段多平台粘贴（如站名+URL+Key 连续多组）预览拆解成多个平台对象。 */
   function parseMultiProviderBulkClient(text, defaultCategory) {
     const src = String(text || '').trim()
     if (!src) return []
     const fallbackCat = String(defaultCategory || '').trim()
     const lines = src.split(/\r?\n/)
     const blocks = []
     let cur = []
     const flush = () => { if (cur.length) { blocks.push(cur); cur = [] } }
     const hasUrl = (ln) => /https?:\/\//i.test(ln)
     const hasKey = (ln) => {
       AK_BULK_KEY_RE.lastIndex = 0
       if (AK_BULK_KEY_RE.test(ln)) return true
       const clean = ln.replace(/https?:\/\/[^\s,，;；"'`<>)\]}）】]+/gi, '').trim()
       return /^(?:export\s+)?(?:[^:=：]{1,36}[:=：]\s*)?["'`]?[A-Za-z0-9._-]{24,}["'`]?$/.test(clean)
     }
     for (const rawLine of lines) {
       const line = rawLine.trim()
       if (!line || /^[-=—_]{3,}$/.test(line)) { flush(); continue }
       if (cur.some(hasUrl) && cur.some(hasKey) && !hasKey(line)) flush()
       cur.push(line)
     }
     flush()
     const out = []
     for (const blk of blocks) {
       const parsed = parseBulkApiInputClient(blk.join('\n'))
       if (!parsed.endpoints.length) continue
       let title = ''
       let catHint = ''
       for (const ln of blk) {
         if (hasUrl(ln) || hasKey(ln)) continue
         const clean = ln.replace(/^[#*\-\d.\s、：:]+/, '').trim()
         if (!clean) continue
         if (!title && clean.length <= 48) title = clean
         if (!catHint) {
           const inf = inferCategoryClient(clean, '')
           if (inf !== '大模型' || /大模型|对话|代码|llm|chat/i.test(clean)) catHint = inf
         }
       }
       if (!title) {
         try { title = new URL(parsed.endpoints[0].baseUrl).hostname } catch { title = '平台 ' + (out.length + 1) }
       }
       out.push({
         name: title.slice(0, 80),
         endpoints: parsed.endpoints,
         keys: parsed.keys.map((k, i) => {
           const c = fallbackCat || (k.category !== '大模型' ? k.category : (catHint || '大模型'))
           return { ...k, category: c, name: k.name && !/^大模型 Key \d+$/.test(k.name) ? k.name : (c + ' Key ' + (i + 1)) }
         }),
       })
     }
     return out
   }

   function emptyEndpointRow() {
     const id = 'ep-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7)
     return { _k: id, id, protocol: 'openai', label: '', baseUrl: '', probePath: '', headersText: '', showHeaders: false }
   }

   function emptyKeyRow() {
     return { _k: 'ak-' + Math.random().toString(36).slice(2, 8), id: '', name: '', category: '大模型', customCat: '', endpointId: '', secret: '', mask: '', allowAI: true, note: '', showSecret: false }
   }

   function ApiKeysPage({ state, run, notify, focus, expanded, onToggleExpand }) {
     const isExpanded = !!expanded
     const providers = Array.isArray(state && state.apiProviders) ? state.apiProviders : []
     const stats = (state && state.apiKeyStats) || { providers: providers.length, keys: 0, categories: [] }
     const [q, setQ] = useState('')
     const [cat, setCat] = useState('')
     const [revealed, setRevealed] = useState({})
     const [probing, setProbing] = useState({})
     const [busyAllProbe, setBusyAllProbe] = useState(false)
     const [copiedId, setCopiedId] = useState('')
     const [form, setForm] = useState(null)
     const [saving, setSaving] = useState(false)
     const [bulkOpen, setBulkOpen] = useState(false)
     const [bulkText, setBulkText] = useState('')
     const [focusId, setFocusId] = useState('')
     const [modelViewer, setModelViewer] = useState(null) // { providerId, keyId } 仅全屏态可用
     const [modelQ, setModelQ] = useState('')
     const [modelKind, setModelKind] = useState('')
     const [multiOpen, setMultiOpen] = useState(false)
     const [multiText, setMultiText] = useState('')
     const [multiCat, setMultiCat] = useState('')
     const [multiBusy, setMultiBusy] = useState(false)
     const [snipTarget, setSnipTarget] = useState('') // keyId 或 'm:' + modelId
     const [addModelOpen, setAddModelOpen] = useState(false)
     const [addModelVal, setAddModelVal] = useState('')
     const [pingingModel, setPingingModel] = useState({})
     const hideTimer = useRef(null)

     // 退出全屏时自动关闭模型浏览器（确保仅在全屏模式下展示）
     useEffect(() => {
       if (!isExpanded && modelViewer) setModelViewer(null)
     }, [isExpanded, modelViewer])

     // 模型查看器打开时优先拦截 Esc（先清搜索词，再关弹窗），避免误还原全屏窗口
     useEffect(() => {
       if (!isExpanded || !modelViewer || typeof window === 'undefined') return
       const onKey = (e) => {
         if (e.key !== 'Escape') return
         e.preventDefault()
         e.stopPropagation()
         if (modelQ) { setModelQ(''); return }
         setModelViewer(null)
       }
       window.addEventListener('keydown', onKey, true)
       return () => window.removeEventListener('keydown', onKey, true)
     }, [isExpanded, modelViewer, modelQ])

     const say = useCallback((t, meta) => { if (notify) notify(t, null, null, meta) }, [notify])

     // 展开明文 60 秒后自动重新掩码，避免忘关泄密
     const bumpAutoHide = useCallback((hasAny) => {
       if (hideTimer.current) { clearTimeout(hideTimer.current); hideTimer.current = null }
       if (!hasAny) return
       hideTimer.current = setTimeout(() => setRevealed({}), 60000)
     }, [])

     useEffect(() => () => {
       if (hideTimer.current) clearTimeout(hideTimer.current)
     }, [])

     useEffect(() => {
       if (!focus) return
       if (focus.query) setQ(String(focus.query))
       if (focus.providerId) setFocusId(String(focus.providerId))
     }, [focus])

     const allKeyIds = []
     for (const p of providers) for (const k of p.keys || []) allKeyIds.push(k.id)
     const allRevealed = allKeyIds.length > 0 && allKeyIds.every((id) => typeof revealed[id] === 'string')

     const toggleRevealAll = async () => {
       if (allRevealed) {
         setRevealed({})
         bumpAutoHide(false)
         return
       }
       const body = await run('apikey.reveal', { scope: 'all' })
       if (!writeOk(body)) { say('解密读取失败，请核对本机密钥', { tone: 'err' }); return }
       const map = (body.result && body.result.secrets) || {}
       setRevealed(map)
       bumpAutoHide(Object.keys(map).length > 0)
       say('已显示全部明文（60 秒后自动重新隐藏）')
     }

     const toggleRevealProvider = async (p) => {
       const ids = (p.keys || []).map((k) => k.id)
       if (!ids.length) return
       const open = ids.every((id) => typeof revealed[id] === 'string')
       if (open) {
         setRevealed((cur) => {
           const next = { ...cur }
           for (const id of ids) delete next[id]
           bumpAutoHide(Object.keys(next).length > 0)
           return next
         })
         return
       }
       const body = await run('apikey.reveal', { scope: 'provider', providerId: p.id })
       if (!writeOk(body)) { say('解密读取失败', { tone: 'err' }); return }
       const map = (body.result && body.result.secrets) || {}
       setRevealed((cur) => {
         const next = { ...cur, ...map }
         bumpAutoHide(Object.keys(next).length > 0)
         return next
       })
     }

     const toggleRevealKey = async (p, k) => {
       if (typeof revealed[k.id] === 'string') {
         setRevealed((cur) => {
           const next = { ...cur }
           delete next[k.id]
           bumpAutoHide(Object.keys(next).length > 0)
           return next
         })
         return
       }
       const body = await run('apikey.reveal', { scope: 'key', providerId: p.id, keyId: k.id })
       if (!writeOk(body)) { say('解密读取失败', { tone: 'err' }); return }
       const map = (body.result && body.result.secrets) || {}
       setRevealed((cur) => {
         const next = { ...cur, ...map }
         bumpAutoHide(Object.keys(next).length > 0)
         return next
       })
     }

     const doCopyKey = async (p, k) => {
       let text = revealed[k.id]
       if (!text) {
         const body = await run('apikey.reveal', { scope: 'key', providerId: p.id, keyId: k.id })
         if (!writeOk(body)) { say('没拿到密钥，请重试', { tone: 'err' }); return }
         text = body.result && body.result.secrets && body.result.secrets[k.id]
       }
       if (!text) { say('密钥为空', { tone: 'err' }); return }
       if (!copySecret(text)) { say('剪贴板写入被拒绝，请点小眼睛手动复制', { tone: 'err' }); return }
       setCopiedId(k.id)
       setTimeout(() => setCopiedId((cur) => (cur === k.id ? '' : cur)), 1400)
       say('已复制「' + k.name + '」（30 秒后自动清空剪贴板）')
     }

     const copyUrl = (ep) => {
       copy(ep.baseUrl)
       setCopiedId(ep.id)
       setTimeout(() => setCopiedId((cur) => (cur === ep.id ? '' : cur)), 1400)
       say('已复制 Base URL')
     }

     const copyConfigSnippet = async (p, k, format, explicitModel) => {
       let secret = revealed[k.id]
       if (!secret) {
         const body = await run('apikey.reveal', { scope: 'key', providerId: p.id, keyId: k.id })
         if (!writeOk(body)) { say('解密读取密钥失败，请重试', { tone: 'err' }); return }
         secret = body.result && body.result.secrets && body.result.secrets[k.id]
       }
       if (!secret) { say('密钥为空', { tone: 'err' }); return }
       const ep = (k.endpointId && (p.endpoints || []).find((e) => e.id === k.endpointId)) || (p.endpoints && p.endpoints[0]) || {}
       const pickedModel = explicitModel || (k.favoriteModels && k.favoriteModels[0]) || (k.customModels && k.customModels[0]) || (k.probe && k.probe.models && k.probe.models[0]) || ''
       const snippet = buildConfigSnippetClient(format, { endpoint: ep, apiKey: secret, model: pickedModel })
       if (!copySecret(snippet)) { say('剪贴板写入被拒绝', { tone: 'err' }); return }
       const tag = (format === 'env' ? '.env' : format === 'curl' ? 'curl' : 'Python')
       setSnipTarget('')
       say('已复制 ' + tag + ' 配置片段（含密钥，30 秒后自动清空剪贴板）')
     }

     const doMultiImport = async () => {
       if (multiBusy) return
       const txt = multiText.trim()
       if (!txt) { say('请先粘贴包含网址和 API Key 的文本', { tone: 'err' }); return }
       setMultiBusy(true)
       try {
         const body = await run('apikey.bulkImport', { text: txt, defaultCategory: multiCat })
         if (!writeOk(body)) { say((body && body.error) || '批量导入失败', { tone: 'err' }); return }
         const r = body.result || {}
         setMultiText('')
         setMultiOpen(false)
         const dupMsg = r.duplicateKeys ? ('，跳过重复 Key ' + r.duplicateKeys + ' 条') : ''
         say('已导入 ' + (r.addedProviders || 0) + ' 个平台、' + (r.addedKeys || 0) + ' 条密钥' + dupMsg)
       } finally {
         setMultiBusy(false)
       }
     }

     const toggleFavModel = async (p, k, modelId) => {
       const body = await run('apikey.key.models', { providerId: p.id, keyId: k.id, toggleFavorite: modelId })
       if (!writeOk(body)) { say('更新常用模型失败', { tone: 'err' }); return }
       const isNowFav = body.result && body.result.key && (body.result.key.favoriteModels || []).includes(modelId)
       say(isNowFav ? ('已标星常用：' + modelId) : ('已取消标星：' + modelId))
     }

     const submitCustomModel = async (p, k) => {
       const m = addModelVal.trim()
       if (!m) return
       const body = await run('apikey.key.models', { providerId: p.id, keyId: k.id, addCustomModel: m })
       if (!writeOk(body)) { say('添加模型失败', { tone: 'err' }); return }
       setAddModelVal('')
       setAddModelOpen(false)
       say('已补录模型：' + m)
     }

     const removeCustomModel = async (p, k, modelId) => {
       const body = await run('apikey.key.models', { providerId: p.id, keyId: k.id, removeCustomModel: modelId })
       if (!writeOk(body)) { say('移除自定义模型失败', { tone: 'err' }); return }
       say('已移除自定义模型：' + modelId)
     }

     const doPingModel = async (p, k, modelId) => {
       const pk = k.id + ':' + modelId
       if (pingingModel[pk]) return
       setPingingModel((cur) => ({ ...cur, [pk]: true }))
       try {
         const body = await run('apikey.pingModel', { providerId: p.id, keyId: k.id, model: modelId })
         if (!writeOk(body)) { say((body && body.error) || '模型实测失败', { tone: 'err' }); return }
         const pg = body.result && body.result.ping
         if (pg) {
           say(modelId + '：' + pg.message, pg.ok ? undefined : { tone: 'err' })
         }
       } finally {
         setPingingModel((cur) => { const n = { ...cur }; delete n[pk]; return n })
       }
     }

     const probeOne = async (p, k) => {
       if (probing[k.id]) return
       setProbing((cur) => ({ ...cur, [k.id]: true }))
       try {
         const body = await run('apikey.probe', { scope: 'key', providerId: p.id, keyId: k.id })
         if (!writeOk(body)) { say('测活请求失败', { tone: 'err' }); return }
         const r = body.result && body.result.results && body.result.results[0]
         if (r) say(k.name + '：' + r.message + (r.latencyMs ? ' (' + r.latencyMs + 'ms)' : ''), r.status === 'fail' ? { tone: 'err' } : undefined)
       } finally {
         setProbing((cur) => { const n = { ...cur }; delete n[k.id]; return n })
       }
     }

     const probeProvider = async (p) => {
       if (probing[p.id]) return
       setProbing((cur) => ({ ...cur, [p.id]: true }))
       try {
         const body = await run('apikey.probe', { scope: 'provider', providerId: p.id, category: cat || '' })
         if (!writeOk(body)) { say('测活失败', { tone: 'err' }); return }
         const sm = (body.result && body.result.summary) || { total: 0, ok: 0, limited: 0, fail: 0 }
         say(p.name + ' 测活完成：活跃 ' + sm.ok + (sm.limited ? ' · 限流 ' + sm.limited : '') + (sm.fail ? ' · 失效 ' + sm.fail : ''))
       } finally {
         setProbing((cur) => { const n = { ...cur }; delete n[p.id]; return n })
       }
     }

     const probeAll = async () => {
       if (busyAllProbe) return
       setBusyAllProbe(true)
       try {
         const body = await run('apikey.probe', { scope: 'all', category: cat || '' })
         if (!writeOk(body)) { say('批量测活失败', { tone: 'err' }); return }
         const sm = (body.result && body.result.summary) || { total: 0, ok: 0, limited: 0, fail: 0 }
         say('全部测活完成（' + sm.total + ' 条）：活跃 ' + sm.ok + (sm.limited ? ' · 限流 ' + sm.limited : '') + (sm.fail ? ' · 失效 ' + sm.fail : ''))
       } finally {
         setBusyAllProbe(false)
       }
     }

     const openCreate = () => {
       setBulkOpen(false)
       setBulkText('')
       setMultiOpen(false)
       setForm({
         id: '',
         name: '',
         note: '',
         consoleUrl: '',
         pinned: false,
         endpoints: [emptyEndpointRow()],
         keys: [emptyKeyRow()],
       })
     }

     const openEdit = (p) => {
       setBulkOpen(false)
       setBulkText('')
       setMultiOpen(false)
       setForm({
         id: p.id,
         name: p.name || '',
         note: p.note || '',
         consoleUrl: p.consoleUrl || '',
         pinned: !!p.pinned,
         endpoints: (p.endpoints && p.endpoints.length ? p.endpoints : [emptyEndpointRow()]).map((e) => {
           const hTxt = formatHeadersTextClient(e.headers)
           return {
             _k: e.id || ('ep-' + Math.random().toString(36).slice(2, 8)),
             id: e.id || '',
             protocol: e.protocol || 'openai',
             label: e.label || '',
             baseUrl: e.baseUrl || '',
             probePath: e.probePath || '',
             headersText: hTxt,
             showHeaders: !!hTxt,
           }
         }),
         keys: (p.keys || []).map((k) => {
           const isPreset = AK_CATEGORIES.includes(k.category)
           return {
             _k: k.id || ('ak-' + Math.random().toString(36).slice(2, 8)),
             id: k.id || '',
             name: k.name || '',
             category: isPreset ? k.category : '__custom__',
             customCat: isPreset ? '' : (k.category || ''),
             endpointId: k.endpointId || '',
             secret: '',
             mask: k.mask || '',
             allowAI: k.allowAI !== false,
             note: k.note || '',
             showSecret: false,
           }
         }),
       })
     }

     const applyBulkParse = () => {
       const parsed = parseBulkApiInputClient(bulkText)
       if (!parsed.endpoints.length && !parsed.keys.length) {
         say('没识别到网址或 API Key，请检查粘贴内容', { tone: 'err' })
         return
       }
       setForm((cur) => {
         if (!cur) return cur
         const keepEps = cur.endpoints.filter((e) => String(e.baseUrl || '').trim())
         const nextEps = keepEps.concat(parsed.endpoints.map((e) => {
           const epId = 'ep-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7)
           return {
             _k: epId,
             id: epId,
             protocol: e.protocol,
             label: e.label,
             baseUrl: e.baseUrl,
             probePath: '',
             headersText: '',
             showHeaders: false,
           }
         }))
         const keepKeys = cur.keys.filter((k) => k.id || String(k.secret || '').trim() || String(k.name || '').trim())
         const nextKeys = keepKeys.concat(parsed.keys.map((k) => {
           const isPreset = AK_CATEGORIES.includes(k.category)
           return {
             _k: 'ak-' + Math.random().toString(36).slice(2, 8),
             id: '',
             name: k.name,
             category: isPreset ? k.category : '__custom__',
             customCat: isPreset ? '' : k.category,
             endpointId: '',
             secret: k.secret,
             mask: '',
             allowAI: true,
             note: '',
             showSecret: false,
           }
         }))
         return {
           ...cur,
           endpoints: nextEps.length ? nextEps : [emptyEndpointRow()],
           keys: nextKeys.length ? nextKeys : [emptyKeyRow()],
         }
       })
       setBulkText('')
       setBulkOpen(false)
       say('已识别 ' + parsed.endpoints.length + ' 条 Base URL、' + parsed.keys.length + ' 条 API Key')
     }

     const saveForm = async () => {
       if (!form || saving) return
       const name = String(form.name || '').trim()
       if (!name) { say('请填写平台名称', { tone: 'err' }); return }
       const endpoints = (form.endpoints || [])
         .filter((e) => String(e.baseUrl || '').trim())
         .map((e) => ({
           id: e.id || undefined,
           protocol: e.protocol || 'openai',
           label: String(e.label || '').trim(),
           baseUrl: String(e.baseUrl || '').trim(),
           probePath: String(e.probePath || '').trim(),
           headers: parseHeadersTextClient(e.headersText),
         }))
       if (!endpoints.length) { say('至少需要填写一条 Base URL', { tone: 'err' }); return }

       const keys = []
       for (const k of form.keys || []) {
         const hasVal = !!(k.id || String(k.secret || '').trim() || String(k.name || '').trim())
         if (!hasVal) continue
         if (!k.id && !String(k.secret || '').trim()) {
           say('新增的 API Key 请填入密钥值', { tone: 'err' })
           return
         }
         const catVal = k.category === '__custom__' ? (String(k.customCat || '').trim() || '通用') : (k.category || '大模型')
         keys.push({
           id: k.id || undefined,
           name: String(k.name || '').trim(),
           category: catVal,
           endpointId: k.endpointId || '',
           secret: String(k.secret || '').trim(),
           allowAI: k.allowAI !== false,
           note: String(k.note || '').trim(),
         })
       }

       setSaving(true)
       try {
         const action = form.id ? 'apikey.provider.update' : 'apikey.provider.add'
         const payload = form.id
           ? { id: form.id, name, note: form.note, consoleUrl: String(form.consoleUrl || '').trim(), pinned: !!form.pinned, endpoints, keys }
           : { name, note: form.note, consoleUrl: String(form.consoleUrl || '').trim(), pinned: !!form.pinned, endpoints, keys }
         const body = await run(action, payload)
         if (!writeOk(body)) { say((body && body.error) || '保存失败，请检查输入', { tone: 'err' }); return }
         setForm(null)
         setRevealed({})
         say(form.id ? '已更新平台「' + name + '」' : '已添加平台「' + name + '」')
       } finally {
         setSaving(false)
       }
     }

     const ql = q.trim().toLowerCase()
     const shownWithHits = []
     for (const p of providers) {
       if (cat) {
         const hasCat = (p.keys || []).some((k) => k.category === cat)
         if (!hasCat) continue
       }
       const matchedModels = []
       if (ql) {
         for (const k of p.keys || []) {
           if (cat && k.category !== cat) continue
           for (const m of allModelsOfKeyClient(k)) {
             if (m.toLowerCase().includes(ql) && !matchedModels.includes(m)) matchedModels.push(m)
           }
         }
         const hay = [
           p.name, p.note, p.consoleUrl,
           ...(p.endpoints || []).map((e) => e.baseUrl + ' ' + e.label + ' ' + e.protocol),
           ...(p.keys || []).map((k) => k.name + ' ' + k.category + ' ' + k.note),
         ].join(' ').toLowerCase()
         if (!hay.includes(ql) && !matchedModels.length) continue
       }
       shownWithHits.push({ provider: p, matchedModels })
     }
     const multiPreview = multiOpen && multiText.trim() ? parseMultiProviderBulkClient(multiText, multiCat) : []

     const catOptions = [
       ...AK_CATEGORIES.map((c) => ({ value: c, label: c })),
       { value: '__custom__', label: '自定义标签…' },
     ]

     const statusView = (k) => {
       if (probing[k.id]) return { cls: '__dk_akstat', text: '测活中…', title: '正在请求探测接口' }
       if (!k.probe) return { cls: '__dk_akstat', text: '未测', title: '点击右侧闪电按钮测试是否活跃' }
       const st = k.probe.status
       if (st === 'ok') {
         const t = '活跃 ' + (k.probe.latencyMs || 0) + 'ms' + (k.probe.modelCount ? ' · ' + k.probe.modelCount + '模型' : '')
         return { cls: '__dk_akstat __dk_akstat--ok', text: t, title: k.probe.message || '活跃' }
       }
       if (st === 'limited') {
         return { cls: '__dk_akstat __dk_akstat--limited', text: '限流 429', title: k.probe.message || '触发限流' }
       }
       return {
         cls: '__dk_akstat __dk_akstat--fail',
         text: '失效' + (k.probe.httpStatus ? ' ' + k.probe.httpStatus : ''),
         title: k.probe.message || '不可用',
       }
     }

     return h(React.Fragment, null, [
       // 顶部搜索框
       h('div', { key: 'sq', className: '__dk_search' }, h('div', { className: '__dk_qwrap' }, [
         h('input', {
           key: 'i', className: '__dk_input', type: 'search',
           placeholder: '搜平台名、模型名（如 claude、flux、deepseek）、Base URL 或用途…',
           value: q,
           onChange: (e) => { setQ(e.target.value); setFocusId('') },
           onKeyDown: (e) => {
             if (e.key === 'Escape' && q) { e.stopPropagation(); setQ('') }
           },
         }),
         q ? h('button', { key: 'x', type: 'button', className: '__dk_qclear', title: '清空', 'aria-label': '清空搜索', onClick: () => setQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
       ])),

       // 工具条:新建平台 + 批量导入多平台 + 全局小眼睛 + 一键全部测活
       h('div', { key: 'tb', className: '__dk_toolbar' }, [
         h('button', {
           key: 'add', type: 'button', className: '__dk_btn p',
           onClick: () => (form ? setForm(null) : openCreate()),
         }, form ? '收起表单' : [h(Ico, { key: 'i', name: 'plus', size: 14 }), ' 新平台']),
         h('button', {
           key: 'multi', type: 'button', className: '__dk_btn',
           title: '一次粘贴多个中转站 / 公益站（站名 + URL + Key），自动拆解并跳过重复 Key',
           onClick: () => { setForm(null); setMultiOpen((v) => !v) },
         }, [h(Ico, { key: 'i', name: 'upload', size: 14 }), multiOpen ? ' 收起导入' : ' 批量导入']),
         allKeyIds.length
           ? h('button', {
             key: 'eye', type: 'button', className: '__dk_btn',
             title: allRevealed ? '重新隐藏全部 API Key' : '解密并显示全部 API Key（60 秒自动隐藏）',
             onClick: toggleRevealAll,
           }, [h(Ico, { key: 'i', name: allRevealed ? 'eyeOff' : 'eye', size: 14 }), allRevealed ? ' 隐藏全部' : ' 全部显示'])
           : null,
         allKeyIds.length
           ? h('button', {
             key: 'probe', type: 'button', className: '__dk_btn', disabled: busyAllProbe,
             title: cat ? '测试当前「' + cat + '」分类下全部 Key 的活跃状态' : '一键零消耗测试全部 API Key 的活跃状态',
             onClick: probeAll,
           }, [h(Ico, { key: 'i', name: 'zap', size: 14 }), busyAllProbe ? ' 测活中…' : (cat ? ' 测活「' + cat + '」' : ' 全部测活')])
           : null,
       ]),

       // 批量导入多平台折叠卡片（支持 sk-/ms-/gy-sk-/AIza/.env 与多站空行分段，自动去重）
       multiOpen ? h('div', {
         key: 'multiForm', className: '__dk_form',
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setMultiOpen(false) } },
       }, h('div', { className: '__dk_group' }, [
         h('div', { key: 'h', className: '__dk_grouph' }, [
           h('span', { key: 'a' }, '批量导入多个平台（自动识别站名、URL 与多前缀 Key，重复 Key 自动跳过）'),
           h('button', { key: 'x', type: 'button', className: '__dk_linkbtn', onClick: () => setMultiOpen(false) }, '收起'),
         ]),
         h('textarea', {
           key: 't', className: '__dk_input __dk_textarea', rows: 6, autoFocus: true,
           placeholder: '可直接整段粘贴多个平台（空行分段，支持 sk-/ms-/gy-sk-/AIza/.env），例如：\n示例公益站\nhttps://api.example.com/v1\nsk-xxxx...\n\n开源推理平台\nhttps://api.example.org/v1\nms-xxxx...',
           value: multiText,
           onChange: (e) => setMultiText(e.target.value),
         }),
         h('div', { key: 'catrow', className: '__dk_akrowh' }, [
           h('span', { key: 'l' }, '统一默认用途分类'),
           h('div', { key: 'cs', className: '__dk_groupchips', style: { padding: 0 } }, [
             h('button', { key: 'auto', type: 'button', className: '__dk_chip' + (!multiCat ? ' on' : ''), onClick: () => setMultiCat('') }, '自动识别'),
             ...AK_CATEGORIES.map((c) => h('button', {
               key: c, type: 'button', className: '__dk_chip' + (multiCat === c ? ' on' : ''),
               onClick: () => setMultiCat(multiCat === c ? '' : c),
             }, c)),
           ]),
         ]),
         multiPreview.length
           ? h('div', { key: 'pv', className: '__dk_akprev' }, [
             h('div', { key: 's' }, '预解析结果：识别到 ' + multiPreview.length + ' 个平台 · ' + multiPreview.reduce((n, x) => n + x.keys.length, 0) + ' 条密钥'),
             ...multiPreview.slice(0, 6).map((mp, idx) => h('div', { key: idx, className: '__dk_akprev_row' }, [
               h('span', { key: 'n', className: '__dk_akprev_n' }, mp.name + '（' + mp.keys.length + ' 条 Key）'),
               h('span', { key: 'u', className: '__dk_akprev_u' }, mp.endpoints[0] ? mp.endpoints[0].baseUrl : ''),
             ])),
             multiPreview.length > 6 ? h('div', { key: 'm' }, '… 另有 ' + (multiPreview.length - 6) + ' 个平台') : null,
           ])
           : null,
         h('div', { key: 'acts', className: '__dk_frow __dk_editacts' }, [
           h('span', { key: 'sp', className: '__dk_spacer' }),
           h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => setMultiOpen(false) }, '取消'),
           h('button', {
             key: 'ok', type: 'button', className: '__dk_btn p', disabled: multiBusy || !multiText.trim(),
             onClick: doMultiImport,
           }, multiBusy ? '导入中…' : ('确认导入' + (multiPreview.length ? ' (' + multiPreview.length + ' 站)' : ''))),
         ]),
       ])) : null,

       // 用途分类筛选胶囊
       (stats.categories && stats.categories.length)
         ? h('div', { key: 'cats', className: '__dk_groupchips' }, [
           h('button', {
             key: 'all', type: 'button', className: '__dk_chip' + (!cat ? ' on' : ''),
             onClick: () => setCat(''),
           }, '全部 ' + stats.keys),
           ...stats.categories.map((c) => h('button', {
             key: c.name, type: 'button', className: '__dk_chip' + (cat === c.name ? ' on' : ''),
             onClick: () => setCat(cat === c.name ? '' : c.name),
           }, c.name + ' ' + c.count)),
         ])
         : null,

       // 新建 / 编辑平台表单
       form ? h('div', {
         key: 'form', className: '__dk_form',
         onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setForm(null) } },
       }, [
         h('div', { key: 'g', className: '__dk_group' }, [
           h('div', { key: 'h', className: '__dk_grouph' }, [
             h('span', { key: 'a' }, form.id ? '编辑平台与密钥' : '新建 AI 平台'),
             h('button', {
               key: 'bk', type: 'button', className: '__dk_linkbtn',
               onClick: () => setBulkOpen((v) => !v),
             }, bulkOpen ? '收起批量识别' : '粘贴快速识别'),
           ]),
           bulkOpen ? h('div', { key: 'bulk', className: '__dk_akbulk' }, [
             h('textarea', {
               key: 't', className: '__dk_input __dk_textarea', rows: 4,
               placeholder: '把杂乱的 Base URL 和多条 API Key（支持 sk-/ms-/gy-sk-/AIza/.env）直接贴在这里，点识别自动拆入下方…',
               value: bulkText,
               onChange: (e) => setBulkText(e.target.value),
             }),
             h('div', { key: 'a', className: '__dk_frow', style: { marginTop: 0 } }, [
               h('button', { key: 'ok', type: 'button', className: '__dk_btn p', onClick: applyBulkParse }, '识别填入'),
               h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => setBulkOpen(false) }, '取消'),
             ]),
           ]) : null,
           h('input', {
             key: 'name', className: '__dk_input', autoFocus: true,
             placeholder: '平台名称（如 OpenAI、DeepSeek、主力中转站、Nano Banana）',
             value: form.name,
             onChange: (e) => setForm((f) => ({ ...f, name: e.target.value })),
             onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); saveForm() } },
           }),
           h('input', {
             key: 'note', className: '__dk_input',
             placeholder: '备注（可选：适用模型说明、账单周期等）',
             value: form.note,
             onChange: (e) => setForm((f) => ({ ...f, note: e.target.value })),
           }),
           h('input', {
             key: 'console', className: '__dk_input', type: 'url',
             placeholder: '控制台 / 充值 / 签到网址（可选，留空自动使用 Base URL 根域名）',
             value: form.consoleUrl || '',
             onChange: (e) => setForm((f) => ({ ...f, consoleUrl: e.target.value })),
           }),

           // 多条 Base URL 编辑区
           h('div', { key: 'eph', className: '__dk_grouph', style: { marginTop: '4px' } }, [
             h('span', { key: 'a' }, 'Base URLs（支持多协议规范与自定义请求头）'),
             h('button', {
               key: 'add', type: 'button', className: '__dk_linkbtn',
               onClick: () => setForm((f) => ({ ...f, endpoints: f.endpoints.concat([emptyEndpointRow()]) })),
             }, '+ 添加 Base URL'),
           ]),
           ...(form.endpoints || []).map((ep, idx) => h('div', { key: ep._k, className: '__dk_akrowbox' }, [
             h('div', { key: 'h', className: '__dk_akrowh' }, [
               h('span', { key: 'l' }, '接口 ' + (idx + 1)),
               h('div', { key: 'r', style: { display: 'flex', gap: '10px', alignItems: 'center' } }, [
                 h('button', {
                   key: 'hd', type: 'button', className: '__dk_linkbtn',
                   onClick: () => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, showHeaders: !x.showHeaders } : x)) })),
                 }, ep.showHeaders ? '收起请求头' : '+ 自定义请求头'),
                 (form.endpoints || []).length > 1
                   ? h('button', {
                     key: 'rm', type: 'button', className: '__dk_linkbtn',
                     onClick: () => setForm((f) => ({ ...f, endpoints: f.endpoints.filter((_, i) => i !== idx) })),
                   }, '移除')
                   : null,
               ]),
             ]),
             h('div', { key: 'g2', className: '__dk_akgrid2' }, [
               h(CraftSelect, {
                 key: 'proto',
                 value: ep.protocol,
                 options: AK_PROTOCOLS,
                 ariaLabel: '接口协议规范',
                 onChange: (val) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, protocol: val } : x)) })),
               }),
               h('input', {
                 key: 'lbl', className: '__dk_input',
                 placeholder: '规范别名（可选，默认用协议名）',
                 value: ep.label,
                 onChange: (e) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)) })),
               }),
             ]),
             h('input', {
               key: 'url', className: '__dk_input', type: 'url',
               placeholder: 'Base URL（如 https://api.example.com/v1）',
               value: ep.baseUrl,
               onChange: (e) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, baseUrl: e.target.value } : x)) })),
               onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); saveForm() } },
             }),
             (ep.protocol === 'image' || ep.protocol === 'custom' || ep.probePath)
               ? h('input', {
                 key: 'pp', className: '__dk_input',
                 placeholder: '自定义测活路径（可选，如 /v1/models 或 /health）',
                 value: ep.probePath,
                 onChange: (e) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, probePath: e.target.value } : x)) })),
               })
               : null,
             ep.showHeaders
               ? h('textarea', {
                 key: 'hdrs', className: '__dk_input __dk_textarea', rows: 2,
                 placeholder: '自定义请求头（每行一条 Key: Value，如 HTTP-Referer: https://myapp.com）',
                 value: ep.headersText || '',
                 onChange: (e) => setForm((f) => ({ ...f, endpoints: f.endpoints.map((x, i) => (i === idx ? { ...x, headersText: e.target.value } : x)) })),
               })
               : null,
           ])),

           // 多条 API Key 编辑区
           h('div', { key: 'kh', className: '__dk_grouph', style: { marginTop: '4px' } }, [
             h('span', { key: 'a' }, 'API Keys（支持多条与用途分类）'),
             h('button', {
               key: 'add', type: 'button', className: '__dk_linkbtn',
               onClick: () => setForm((f) => ({ ...f, keys: f.keys.concat([emptyKeyRow()]) })),
             }, '+ 添加 API Key'),
           ]),
           ...(form.keys || []).map((k, idx) => {
             const epOptions = [{ value: '', label: '平台内全协议通用（默认）', sub: '按请求协议自动匹配 Base URL' }].concat(
               (form.endpoints || []).filter((e) => e.id).map((e, ei) => ({
                 value: e.id,
                 label: (e.label || AK_PROTO_LABELS[e.protocol] || ('接口 ' + (ei + 1))),
                 sub: e.baseUrl,
               }))
             )
             return h('div', { key: k._k, className: '__dk_akrowbox' }, [
               h('div', { key: 'h', className: '__dk_akrowh' }, [
                 h('span', { key: 'l' }, '密钥 ' + (idx + 1) + (k.mask ? ' · ' + k.mask : '')),
                 h('button', {
                   key: 'rm', type: 'button', className: '__dk_linkbtn',
                   onClick: () => setForm((f) => ({ ...f, keys: f.keys.filter((_, i) => i !== idx) })),
                 }, '移除'),
               ]),
               h('div', { key: 'g2', className: '__dk_akgrid2' }, [
                 h('input', {
                   key: 'nm', className: '__dk_input',
                   placeholder: '名称（如 Nano Banana 生图 / 主力对话）',
                   value: k.name,
                   onChange: (e) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)) })),
                 }),
                 h(CraftSelect, {
                   key: 'cat',
                   value: k.category,
                   options: catOptions,
                   ariaLabel: '密钥用途分类',
                   onChange: (val) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, category: val } : x)) })),
                 }),
               ]),
               k.category === '__custom__'
                 ? h('input', {
                   key: 'cc', className: '__dk_input',
                   placeholder: '输入自定义用途分类（如 向量化 / 翻译）',
                   value: k.customCat,
                   onChange: (e) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, customCat: e.target.value } : x)) })),
                 })
                 : null,
               h('div', { key: 'ps', className: '__dk_akpass' }, [
                 h('input', {
                   key: 'sec', className: '__dk_input',
                   type: k.showSecret ? 'text' : 'password',
                   autoComplete: 'off',
                   placeholder: k.id ? ('留空保持原密钥不变（' + (k.mask || '已加密') + '）') : '粘贴 API Key（本机 AES-256 加密保存）',
                   value: k.secret,
                   onChange: (e) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, secret: e.target.value } : x)) })),
                   onKeyDown: (e) => { if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); saveForm() } },
                 }),
                 h('button', {
                   key: 'eye', type: 'button', className: '__dk_mini',
                   title: k.showSecret ? '隐藏输入' : '查看输入',
                   'aria-label': k.showSecret ? '隐藏输入' : '查看输入',
                   onClick: () => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, showSecret: !x.showSecret } : x)) })),
                 }, h(Ico, { name: k.showSecret ? 'eyeOff' : 'eye', size: 15 })),
               ]),
               epOptions.length > 1
                 ? h(CraftSelect, {
                   key: 'ep',
                   value: k.endpointId,
                   options: epOptions,
                   ariaLabel: '绑定 Base URL',
                   onChange: (val) => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, endpointId: val } : x)) })),
                 })
                 : null,
               h('div', { key: 'ai', className: '__dk_akrowh' }, [
                 h('span', { key: 'l' }, '允许 AI 工具按需读取（用于调用生图/模型）'),
                 h('button', {
                   key: 'sw', type: 'button', role: 'switch', 'aria-checked': k.allowAI !== false,
                   className: '__dk_switch' + (k.allowAI !== false ? ' on' : ''),
                   onClick: () => setForm((f) => ({ ...f, keys: f.keys.map((x, i) => (i === idx ? { ...x, allowAI: x.allowAI === false } : x)) })),
                 }),
               ]),
             ])
           }),

           h('div', { key: 'acts', className: '__dk_frow __dk_editacts' }, [
             h('button', {
               key: 'pin', type: 'button', className: '__dk_chip' + (form.pinned ? ' on' : ''),
               onClick: () => setForm((f) => ({ ...f, pinned: !f.pinned })),
             }, [h(Ico, { key: 'i', name: 'pin', size: 12 }), form.pinned ? ' 已置顶' : ' 置顶']),
             h('span', { key: 'sp', className: '__dk_spacer' }),
             h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => setForm(null) }, '取消'),
             h('button', { key: 'ok', type: 'button', className: '__dk_btn p', disabled: saving, onClick: saveForm }, saving ? '保存中…' : '保存平台'),
           ]),
         ]),
       ]) : null,

       // 平台卡片列表
       shownWithHits.length
         ? h('div', { key: 'list', className: '__dk_aklist' }, shownWithHits.map(({ provider: p, matchedModels }) => {
           const pKeys = (p.keys || []).filter((k) => !cat || k.category === cat)
           const allEps = p.endpoints || []
           const shownEps = isExpanded ? allEps : allEps.slice(0, 1)
           const hiddenEpCount = Math.max(0, allEps.length - shownEps.length)
           const epById = Object.fromEntries(allEps.map((e) => [e.id, e]))
           const cardRevealed = (p.keys || []).length > 0 && (p.keys || []).every((k) => typeof revealed[k.id] === 'string')
           const cUrl = consoleUrlOf(p)
           return h('div', {
             key: p.id,
             className: '__dk_akcard' + (focusId === p.id ? ' __dk_akcard--focus' : ''),
           }, [
             h('div', { key: 'hd', className: '__dk_akhead' }, [
               h('div', { key: 'l', className: '__dk_akhead_l' }, [
                 h('div', { key: 'n', className: '__dk_akname' }, [
                   p.pinned ? h('span', { key: 'p', className: '__dk_pinico', title: '已置顶' }, h(Ico, { name: 'pin', size: 13 })) : null,
                   h('span', { key: 't', className: '__dk_akname_t' }, ql ? highlight(p.name, ql) : p.name),
                 ]),
                 isExpanded && p.note ? h('div', { key: 'nt', className: '__dk_aknote' }, ql ? highlight(p.note, ql) : p.note) : null,
               ]),
               h('div', { key: 'r', className: '__dk_akhead_r' }, [
                 cUrl
                   ? h('a', {
                     key: 'con', className: '__dk_mini', href: cUrl, target: '_blank', rel: 'noopener noreferrer',
                     title: '打开平台控制台 / 充值签到（' + cUrl + '）', 'aria-label': '打开平台控制台',
                   }, h(Ico, { name: 'externalLink', size: 14 }))
                   : null,
                 (p.keys || []).length
                   ? h('button', {
                     key: 'eye', type: 'button', className: '__dk_mini' + (cardRevealed ? ' on' : ''),
                     title: cardRevealed ? '隐藏本平台全部密钥' : '查看本平台全部密钥',
                     'aria-label': cardRevealed ? '隐藏本平台全部密钥' : '查看本平台全部密钥',
                     onClick: () => toggleRevealProvider(p),
                   }, h(Ico, { name: cardRevealed ? 'eyeOff' : 'eye', size: 15 }))
                   : null,
                 (p.keys || []).length
                   ? h('button', {
                     key: 'pr', type: 'button', className: '__dk_mini', disabled: !!probing[p.id],
                     title: '一键测试本平台密钥活跃度', 'aria-label': '测试本平台密钥',
                     onClick: () => probeProvider(p),
                   }, h(Ico, { name: 'zap', size: 15 }))
                   : null,
                 h('button', {
                   key: 'ed', type: 'button', className: '__dk_mini', title: '编辑平台', 'aria-label': '编辑平台',
                   onClick: () => openEdit(p),
                 }, h(Ico, { name: 'edit', size: 14 })),
                 h(InlineConfirmBtn, {
                   key: 'del', icon: 'trash', size: 14, title: '删除平台', confirmText: '确认删除',
                   onConfirm: async () => {
                     const body = await run('apikey.provider.delete', { id: p.id })
                     if (!writeOk(body)) { say('没删掉，再试一次', { tone: 'err' }); return }
                     say('已删除平台「' + p.name + '」')
                   },
                 }),
               ]),
             ]),

             // 全局搜模型反查命中条（在顶部搜模型名时直接透出该站命中的模型胶囊，点一下直接复制 ID）
             matchedModels.length
               ? h('div', { key: 'mhit', className: '__dk_akchips' }, [
                 ...matchedModels.slice(0, isExpanded ? 6 : 3).map((mid) => h('button', {
                   key: mid, type: 'button', className: '__dk_akmchip __dk_akmchip--hit',
                   title: '点击复制模型 ID：' + mid,
                   onClick: () => { copy(mid); say('已复制模型 ID：' + mid) },
                 }, highlight(mid, ql))),
                 matchedModels.length > (isExpanded ? 6 : 3) && isExpanded && pKeys[0]
                   ? h('button', {
                     key: 'more', type: 'button', className: '__dk_akmchip',
                     onClick: () => { setModelQ(q.trim()); setModelKind(''); setAddModelOpen(false); setModelViewer({ providerId: p.id, keyId: pKeys[0].id }) },
                   }, '+' + (matchedModels.length - 6) + ' 查看全部')
                   : null,
               ])
               : null,

             // Base URLs 区域（缩略小窗只露首条 + 「+N 条规范」；全屏展示全部完整地址、探测路径与自定义请求头）
             h('div', { key: 'eps', className: '__dk_aksec' }, [
               h('div', { key: 'h', className: '__dk_aksech' }, [
                 h('span', { key: 'a' }, 'Base URLs'),
                 hiddenEpCount > 0
                   ? h('button', {
                     key: 'b', type: 'button', className: '__dk_akmore',
                     title: '放大到全屏查看全部 Base URL 与可选模型',
                     onClick: () => { if (onToggleExpand) onToggleExpand() },
                   }, '+' + hiddenEpCount + ' 条规范 · 全屏查看')
                   : h('span', { key: 'b' }, allEps.length + ' 条规范'),
               ]),
               h('div', { key: 'ls', className: '__dk_akinset' }, shownEps.map((ep) => h('div', { key: ep.id, className: '__dk_akep' }, [
                 h('span', { key: 'pr', className: '__dk_akproto' }, ep.label || AK_PROTO_LABELS[ep.protocol] || ep.protocol),
                 h('span', { key: 'u', className: '__dk_akurl', title: ep.baseUrl + (ep.probePath ? ' (探测: ' + ep.probePath + ')' : '') },
                   [ql ? highlight(ep.baseUrl, ql) : ep.baseUrl, isExpanded && ep.probePath ? ('  · 探测 ' + ep.probePath) : null]),
                 isExpanded && ep.headers && ep.headers.length
                   ? h('span', {
                     key: 'hd', className: '__dk_akhdrbadge',
                     title: ep.headers.map((x) => x.key + ': ' + x.value).join('\n'),
                   }, '+' + ep.headers.length + ' Header')
                   : null,
                 h('button', {
                   key: 'cp', type: 'button', className: '__dk_mini' + (copiedId === ep.id ? ' on' : ''),
                   title: '复制 Base URL', 'aria-label': '复制 Base URL',
                   onClick: () => copyUrl(ep),
                 }, h(Ico, { name: copiedId === ep.id ? 'check' : 'copy', size: 14 })),
               ]))),
             ]),

             // API Keys 区域
             h('div', { key: 'ks', className: '__dk_aksec' }, [
               h('div', { key: 'h', className: '__dk_aksech' }, [
                 h('span', { key: 'a' }, 'API Keys'),
                 h('span', { key: 'b' }, pKeys.length + ' 条' + (cat ? ' · ' + cat : '')),
               ]),
               pKeys.length
                 ? h('div', { key: 'ls', className: '__dk_akinset' }, pKeys.map((k) => {
                   const isOpen = typeof revealed[k.id] === 'string'
                   const st = statusView(k)
                   const boundEp = k.endpointId ? epById[k.endpointId] : null
                   const allM = allModelsOfKeyClient(k)
                   const modelNum = allM.length || (k.probe && Number(k.probe.modelCount)) || 0
                   const favs = Array.isArray(k.favoriteModels) ? k.favoriteModels : []
                   const quotaLabel = k.probe && k.probe.quota && k.probe.quota.label
                   const snipOpen = snipTarget === k.id
                   return h('div', { key: k.id, className: '__dk_akkey' }, [
                     h('div', { key: 'top', className: '__dk_akkey_top' }, [
                       h('div', { key: 'm', className: '__dk_akkey_meta' }, [
                         h('span', { key: 'nm', className: '__dk_akkey_name' }, ql ? highlight(k.name, ql) : k.name),
                         h('span', { key: 'ct', className: '__dk_akcat' + (k.category === '生图' ? ' __dk_akcat--img' : '') }, k.category),
                         isExpanded && boundEp ? h('span', { key: 'ep', className: '__dk_akai' }, boundEp.label) : null,
                         isExpanded
                           ? h('span', {
                             key: 'ai',
                             className: '__dk_akai' + (k.allowAI === false ? ' __dk_akai--off' : ''),
                             title: k.allowAI === false ? '已禁止 AI 工具读取或测活' : '允许 AI 工具按需读取',
                           }, k.allowAI === false ? '仅手动' : 'AI 可读')
                           : null,
                       ]),
                       h('div', { key: 'stw', className: '__dk_akstatwrap' }, [
                         quotaLabel
                           ? h('span', { key: 'q', className: '__dk_akquota', title: '测活时探测到的剩余额度' }, quotaLabel)
                           : null,
                         h('span', { key: 'st', className: st.cls, title: st.title }, [
                           h('i', { key: 'd', className: '__dk_akdot' }),
                           st.text,
                         ]),
                       ]),
                     ]),
                     isExpanded && k.note ? h('div', { key: 'kn', className: '__dk_aksub' }, k.note) : null,
                     isExpanded && favs.length
                       ? h('div', { key: 'favs', className: '__dk_akchips' }, favs.slice(0, 4).map((fm) => h('button', {
                         key: fm, type: 'button', className: '__dk_akmchip __dk_akmchip--star',
                         title: '常用标星模型（点击复制 ID）：' + fm,
                         onClick: () => { copy(fm); say('已复制常用模型：' + fm) },
                       }, [h(Ico, { key: 'i', name: 'star', size: 11 }), fm])))
                       : null,
                     h('div', { key: 'bot', className: '__dk_akkey_bot' }, [
                       h('span', {
                         key: 'v',
                         className: '__dk_akval' + (isOpen ? ' __dk_akval--open' : ''),
                         title: isOpen ? '已显示明文（点击右侧眼睛可隐藏）' : '默认脱敏显示，点击小眼睛查看明文',
                       }, isOpen ? revealed[k.id] : (k.mask || '••••')),
                       h('div', { key: 'acts', className: '__dk_akacts' }, [
                         isExpanded
                           ? h('button', {
                             key: 'mdls', type: 'button', className: '__dk_akmbtn',
                             title: modelNum > 0 ? '全屏查看可选模型、标星常用、单模型实测或复制配置' : '全屏管理或手动补录该站模型',
                             onClick: () => { setModelQ(''); setModelKind(''); setAddModelOpen(false); setSnipTarget(''); setModelViewer({ providerId: p.id, keyId: k.id }) },
                           }, [h(Ico, { key: 'i', name: 'list', size: 12 }), modelNum > 0 ? ('查看模型 (' + modelNum + ')') : '模型管理'])
                           : null,
                         h('button', {
                           key: 'sn', type: 'button', className: '__dk_mini' + (snipOpen ? ' on' : ''),
                           title: '一键复制开箱即用配置（.env / curl / Python）', 'aria-label': '复制配置片段',
                           onClick: () => setSnipTarget(snipOpen ? '' : k.id),
                         }, h(Ico, { name: 'terminal', size: 14 })),
                         h('button', {
                           key: 'eye', type: 'button', className: '__dk_mini' + (isOpen ? ' on' : ''),
                           title: isOpen ? '隐藏明文' : '查看明文', 'aria-label': isOpen ? '隐藏明文' : '查看明文',
                           onClick: () => toggleRevealKey(p, k),
                         }, h(Ico, { name: isOpen ? 'eyeOff' : 'eye', size: 15 })),
                         h('button', {
                           key: 'cp', type: 'button', className: '__dk_mini' + (copiedId === k.id ? ' on' : ''),
                           title: '复制密钥明文', 'aria-label': '复制密钥明文',
                           onClick: () => doCopyKey(p, k),
                         }, h(Ico, { name: copiedId === k.id ? 'check' : 'copy', size: 14 })),
                         h('button', {
                           key: 'zb', type: 'button', className: '__dk_mini', disabled: !!probing[k.id],
                           title: '测试该密钥是否活跃（零消耗）', 'aria-label': '测试活跃',
                           onClick: () => probeOne(p, k),
                         }, h(Ico, { name: 'zap', size: 14 })),
                       ]),
                     ]),
                     snipOpen
                       ? h('div', { key: 'snbar', className: '__dk_aksnipbar' }, [
                         h('span', { key: 'l', className: '__dk_aksnip_l' }, '一键复制配置：'),
                         h('button', { key: 'env', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(p, k, 'env') }, '.env'),
                         h('button', { key: 'curl', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(p, k, 'curl') }, 'curl'),
                         h('button', { key: 'py', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(p, k, 'python') }, 'Python'),
                       ])
                       : null,
                   ])
                 }))
                 : h('div', { key: 'ek', className: '__dk_hint', style: { padding: '4px 2px' } }, '该平台暂无 API Key，点右上角编辑添加。'),
             ]),
           ])
         }))
         : h('div', { key: 'empty', className: '__dk_empty' }, [
           h('div', { key: 't', className: '__dk_emptytitle' }, q || cat ? '没有匹配的 API 平台' : '还没有添加 API 平台'),
           h('div', { key: 'h', className: '__dk_note' },
             q || cat
               ? '换个关键词或点「全部」查看所有平台。'
               : '把大模型和生图平台的 Base URL、多条 API Key 统一收在这里，AES-256 加密存放，一键测活，还能授权 AI 直接调用。'),
           !q && !cat
             ? h('div', { key: 'a', className: '__dk_emptyact' }, [
               h('button', { key: 'b', type: 'button', className: '__dk_btn p', onClick: openCreate }, '+ 新建第一个平台'),
             ])
             : null,
         ]),

       // 全屏专属「查看可选模型」浮层面板（Portal 到 document.body，支持标星置顶、手动补录、单模型实测与配置复制）
       isExpanded && modelViewer ? (() => {
         const vp = providers.find((x) => x.id === modelViewer.providerId)
         const vk = vp && (vp.keys || []).find((x) => x.id === modelViewer.keyId)
         if (!vp || !vk) return null
         const favSet = new Set(Array.isArray(vk.favoriteModels) ? vk.favoriteModels : [])
         const customSet = new Set(Array.isArray(vk.customModels) ? vk.customModels : [])
         const pingMap = (vk.probe && vk.probe.modelPings && typeof vk.probe.modelPings === 'object') ? vk.probe.modelPings : {}
         const models = allModelsOfKeyClient(vk)
         const kindCounts = new Map()
         const enriched = models.map((id) => {
           const kind = classifyModelKindClient(id)
           kindCounts.set(kind, (kindCounts.get(kind) || 0) + 1)
           return { id, kind, fav: favSet.has(id), custom: customSet.has(id), ping: pingMap[id] || null }
         })
         const favCount = enriched.filter((m) => m.fav).length
         const kindOrder = ['对话', '生图', '推理', '嵌入', '视频', '语音'].filter((k2) => kindCounts.has(k2))
         const mq = modelQ.trim().toLowerCase()
         const visibleModels = enriched.filter((m) => {
           if (modelKind === '__fav__' && !m.fav) return false
           if (modelKind && modelKind !== '__fav__' && m.kind !== modelKind) return false
           if (mq && !m.id.toLowerCase().includes(mq)) return false
           return true
         })
         const copyModelId = (id) => {
           copy(id)
           setCopiedId('m:' + id)
           setTimeout(() => setCopiedId((cur) => (cur === ('m:' + id) ? '' : cur)), 1400)
           say('已复制模型 ID：' + id)
         }
         const dialog = h('div', {
           key: 'mviewer', className: '__dk_akm_mask',
           role: 'dialog', 'aria-modal': 'true', 'aria-label': vp.name + ' 可选模型列表',
           onClick: (e) => { if (e.target === e.currentTarget) setModelViewer(null) },
         }, h('div', { className: '__dk_akm_sheet' }, [
           h('div', { key: 'h', className: '__dk_akm_head' }, [
             h('div', { key: 'l', className: '__dk_akm_head_l' }, [
               h('div', { key: 't', className: '__dk_akm_title' }, vp.name + ' · 可选模型'),
               h('div', { key: 's', className: '__dk_akm_sub' },
                 vk.name + ' · 共 ' + (models.length || (vk.probe && vk.probe.modelCount) || 0) + ' 个模型'
                 + (favCount ? ' · ' + favCount + ' 个常用' : '')
                 + (vk.probe && vk.probe.quota && vk.probe.quota.label ? ' · ' + vk.probe.quota.label : '')
                 + (vk.probe && vk.probe.checkedAt ? ' · 测活于 ' + fmtWhen(vk.probe.checkedAt) : '')),
             ]),
             h('div', { key: 'r', className: '__dk_akm_head_r' }, [
               h('button', {
                 key: 'addm', type: 'button', className: '__dk_btn',
                 title: '手动补录接口未返回或自定义别名模型',
                 onClick: () => setAddModelOpen((v) => !v),
               }, [h(Ico, { key: 'i', name: 'plus', size: 13 }), ' 补录模型']),
               h('button', {
                 key: 'rf', type: 'button', className: '__dk_btn', disabled: !!probing[vk.id],
                 title: '重新拉取该接口的最新模型列表与额度',
                 onClick: () => probeOne(vp, vk),
               }, [h(Ico, { key: 'i', name: 'zap', size: 13 }), probing[vk.id] ? ' 刷新中…' : ' 刷新列表']),
               h('button', {
                 key: 'x', type: 'button', className: '__dk_icobtn', title: '关闭 (Esc)', 'aria-label': '关闭模型列表',
                 onClick: () => setModelViewer(null),
               }, h(Ico, { name: 'x', size: 17 })),
             ]),
           ]),
           h('div', { key: 't', className: '__dk_akm_tools' }, [
             h('div', { key: 'sq', className: '__dk_qwrap' }, [
               h('input', {
                 key: 'i', className: '__dk_input', type: 'search', autoFocus: !addModelOpen,
                 placeholder: '搜索模型名（如 deepseek、claude、gemini、qwen、flux、image）…',
                 value: modelQ,
                 onChange: (e) => setModelQ(e.target.value),
               }),
               modelQ ? h('button', { key: 'c', type: 'button', className: '__dk_qclear', title: '清空', 'aria-label': '清空搜索', onClick: () => setModelQ('') }, h(Ico, { name: 'x', size: 14 })) : null,
             ]),
             addModelOpen
               ? h('div', { key: 'addb', className: '__dk_akm_addbar' }, [
                 h('input', {
                   key: 'ai', className: '__dk_input', autoFocus: true,
                   placeholder: '输入模型 ID（如 gemini-2.5-flash-image 或自定义模型别名）后回车…',
                   value: addModelVal,
                   onChange: (e) => setAddModelVal(e.target.value),
                   onKeyDown: (e) => {
                     if (e.key === 'Enter' && !isImeComposing(e)) { e.preventDefault(); submitCustomModel(vp, vk) }
                   },
                 }),
                 h('button', { key: 'ok', type: 'button', className: '__dk_btn p', disabled: !addModelVal.trim(), onClick: () => submitCustomModel(vp, vk) }, '添加'),
                 h('button', { key: 'no', type: 'button', className: '__dk_btn', onClick: () => { setAddModelOpen(false); setAddModelVal('') } }, '取消'),
               ])
               : null,
             h('div', { key: 'bar', className: '__dk_akm_bar' }, [
               (kindOrder.length > 1 || favCount > 0)
                 ? h('div', { key: 'ks', className: '__dk_groupchips' }, [
                   h('button', {
                     key: 'all', type: 'button', className: '__dk_chip' + (!modelKind ? ' on' : ''),
                     onClick: () => setModelKind(''),
                   }, '全部 ' + models.length),
                   favCount > 0
                     ? h('button', {
                       key: 'fav', type: 'button', className: '__dk_chip' + (modelKind === '__fav__' ? ' on' : ''),
                       onClick: () => setModelKind(modelKind === '__fav__' ? '' : '__fav__'),
                     }, [h(Ico, { key: 'i', name: 'star', size: 11 }), ' 常用 ' + favCount])
                     : null,
                   ...kindOrder.map((kd) => h('button', {
                     key: kd, type: 'button', className: '__dk_chip' + (modelKind === kd ? ' on' : ''),
                     onClick: () => setModelKind(modelKind === kd ? '' : kd),
                   }, kd + ' ' + kindCounts.get(kd))),
                 ])
                 : h('span', { key: 'ks' }),
               models.length
                 ? h('span', { key: 'st', className: '__dk_akm_stat' },
                   (visibleModels.length === models.length ? ('共 ' + models.length + ' 个') : ('命中 ' + visibleModels.length + ' / ' + models.length + ' 个'))
                   + ' · 点模型名复制 ID · 实测发 1 token 验渠')
                 : null,
             ]),
           ]),
           h('div', { key: 'b', className: '__dk_akm_body' }, models.length
             ? (visibleModels.length
               ? h('div', { className: '__dk_akm_grid' }, visibleModels.map((m) => {
                 const isCopied = copiedId === ('m:' + m.id)
                 const pingKey = vk.id + ':' + m.id
                 const isPinging = !!pingingModel[pingKey]
                 const canPing = m.kind !== '生图' && m.kind !== '视频'
                 const mSnipOpen = snipTarget === ('m:' + m.id)
                 return h('div', {
                   key: m.id,
                   className: '__dk_akm_row' + (m.fav ? ' __dk_akm_row--star' : '') + (isCopied ? ' __dk_akm_row--copied' : ''),
                 }, [
                   h('div', { key: 'tp', className: '__dk_akm_top' }, [
                     h('button', {
                       key: 'main', type: 'button', className: '__dk_akm_main',
                       title: '点击复制模型 ID：' + m.id,
                       onClick: () => copyModelId(m.id),
                     }, [
                       h('span', { key: 'k', className: '__dk_akm_kind' + (m.kind === '生图' ? ' __dk_akm_kind--img' : '') }, m.kind),
                       m.custom ? h('span', { key: 'cu', className: '__dk_akm_kind __dk_akm_kind--custom' }, '补录') : null,
                       h('span', { key: 'id', className: '__dk_akm_id' }, mq ? highlight(m.id, mq) : m.id),
                     ]),
                     h('div', { key: 'acts', className: '__dk_akm_acts' }, [
                       h('button', {
                         key: 'st', type: 'button',
                         className: '__dk_akm_ico' + (m.fav ? ' __dk_akm_ico--star' : ''),
                         title: m.fav ? '取消常用标星' : '标星为常用模型（置顶并优先推荐给 AI）',
                         'aria-label': m.fav ? '取消标星' : '标星常用模型',
                         onClick: () => toggleFavModel(vp, vk, m.id),
                       }, h(Ico, { name: 'star', size: 14 })),
                       canPing
                         ? h('button', {
                           key: 'pg', type: 'button', className: '__dk_akm_pingbtn', disabled: isPinging,
                           title: '手动发送 1 token 最小请求验证该模型渠道是否真正可用',
                           onClick: () => doPingModel(vp, vk, m.id),
                         }, isPinging ? '测中…' : '实测')
                         : null,
                       h('button', {
                         key: 'sn', type: 'button', className: '__dk_akm_ico' + (mSnipOpen ? ' __dk_akm_ico--ok' : ''),
                         title: '复制带此模型的配置片段（.env / curl / Python）', 'aria-label': '复制此模型配置',
                         onClick: () => setSnipTarget(mSnipOpen ? '' : ('m:' + m.id)),
                       }, h(Ico, { name: 'terminal', size: 13 })),
                       h('button', {
                         key: 'cp', type: 'button', className: '__dk_akm_ico' + (isCopied ? ' __dk_akm_ico--ok' : ''),
                         title: '复制模型 ID', 'aria-label': '复制模型 ID',
                         onClick: () => copyModelId(m.id),
                       }, h(Ico, { name: isCopied ? 'check' : 'copy', size: 13 })),
                       m.custom
                         ? h('button', {
                           key: 'rm', type: 'button', className: '__dk_akm_ico',
                           title: '移除手动补录的模型', 'aria-label': '移除自定义模型',
                           onClick: () => removeCustomModel(vp, vk, m.id),
                         }, h(Ico, { name: 'x', size: 13 }))
                         : null,
                     ]),
                   ]),
                   m.ping
                     ? h('div', { key: 'pm', className: '__dk_akm_meta' }, [
                       h('span', { key: 's', className: m.ping.ok ? '__dk_akm_ping--ok' : '__dk_akm_ping--fail' }, m.ping.message),
                       m.ping.checkedAt ? h('span', { key: 't' }, fmtWhen(m.ping.checkedAt)) : null,
                     ])
                     : null,
                   mSnipOpen
                     ? h('div', { key: 'msb', className: '__dk_aksnipbar' }, [
                       h('span', { key: 'l', className: '__dk_aksnip_l' }, '复制配置：'),
                       h('button', { key: 'env', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(vp, vk, 'env', m.id) }, '.env'),
                       h('button', { key: 'curl', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(vp, vk, 'curl', m.id) }, 'curl'),
                       h('button', { key: 'py', type: 'button', className: '__dk_aksnip_btn', onClick: () => copyConfigSnippet(vp, vk, 'python', m.id) }, 'Python'),
                     ])
                     : null,
                 ])
               }))
               : h('div', { className: '__dk_empty' }, '没有匹配「' + modelQ.trim() + '」的模型。'))
             : h('div', { className: '__dk_empty' }, [
               h('div', { key: 't', className: '__dk_emptytitle' }, '暂未缓存模型名称列表'),
               h('div', { key: 'h', className: '__dk_note' }, '点一下重新测活拉取接口模型，或点右上角「补录模型」手动添加。'),
               h('div', { key: 'a', className: '__dk_emptyact' }, [
                 h('button', {
                   key: 'r', type: 'button', className: '__dk_btn p', disabled: !!probing[vk.id],
                   onClick: () => probeOne(vp, vk),
                 }, probing[vk.id] ? '正在测活拉取…' : '立即测活拉取模型'),
               ]),
             ])),
         ]))
         if (ReactDOM && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body) {
           return ReactDOM.createPortal(dialog, document.body)
         }
         return dialog
       })() : null,
     ])
   }
   // ---------------------------------------------------------------- 主体
   const TITLES = { home: '随手台', links: '网页', reminders: '提醒', notes: '便签 / 合集', vault: '保险库', settings: '设置' }

   /**
    * 重要等级(界面只表达四档,不再细分):
    *   L1 待行动 —— 今天/过点要你动手的:提醒、到点提示。红点、加粗、红边圈。
    *   L2 记录   —— 正在跟进的事:首页今天列表、便签「进行中」。
    *   L3 备查   —— 存着不催的:长期资料、保险库。灰、折叠、不抢眼。
    *   L4 配置   —— 一年点两次的:设置。收在最右。
    */
   const LEVELS = {
     // 单色基调:四档只用墨的浓淡区分,不再拿颜色当语义(hover 的 tooltip 里说清楚)
     home: { code: 'L1', name: '待行动', color: 'var(--dk-ink)', hint: '今天/过点要你动手的' },
     links: { code: 'L2', name: '常用入口', color: 'var(--dk-ink-2)', hint: '常点的站,一格格摆着' },
     reminders: { code: 'L1', name: '待行动', color: 'var(--dk-ink)', hint: '到点会响的提醒' },
     notes: { code: 'L2', name: '记录', color: 'var(--dk-ink-2)', hint: '正在跟进的事,记着不催' },
     vault: { code: 'L3', name: '备查', color: 'var(--dk-ink-3)', hint: '存着不催,列表不摊明文' },
     settings: { code: 'L4', name: '配置', color: 'var(--dk-ink-3)', hint: '一年点两次的地方' },
   }

   // 浮标可能被别的浮窗盖住,所以留了两条侧门:会话顶栏的小图标 + 快捷键。
   // 两条侧门都只发一条 window 事件,面板自己监听 —— 两棵 React 树不用共享状态。
   const OPEN_EVENT = 'desk-kit:open'
   // 手机主屏快捷方式进来时,除了打开面板,还要把首页输入框准备好
   const CAPTURE_EVENT = 'desk-kit:capture'
   function requestOpen(detail) {
     try {
       const ev = typeof CustomEvent === 'function'
         ? new CustomEvent(OPEN_EVENT, { cancelable: true, detail: detail || null })
         : { type: OPEN_EVENT, cancelable: true, defaultPrevented: false, detail: detail || null, preventDefault() { this.defaultPrevented = true } }
       window.dispatchEvent(ev)
     } catch { /* 没有 window 就算了 */ }
   }
   function requestOpenPrompts() {
     requestOpen({ mode: 'prompts' })
     try {
       window.dispatchEvent(new CustomEvent('desk-kit:prompts', { detail: { mode: 'prompts' } }))
     } catch { /* 没有 window 就算了 */ }
   }

   /**
    * 深链:打开 ?dk=capture 后自动进首页、聚焦输入框;可带 ?text=... 预填。
    * 只处理一次,并把参数从地址栏抹掉 —— 刷新/再次打开主屏图标不会反复弹。
    * 事件重复发几轮是为了等 React 树挂载:面板和侧栏谁先接住都行,同 token 会去重。
    */
   function handleDeepLink() {
     if (typeof window === 'undefined' || !window.location) return false
     let url
     try { url = new URL(window.location.href) } catch { return false }
     if (url.searchParams.get('dk') !== 'capture') return false
     const text = String(url.searchParams.get('text') || '').slice(0, 2000)
     url.searchParams.delete('dk')
     url.searchParams.delete('text')
     const next = url.pathname + (url.search || '') + (url.hash || '')
     try { window.history.replaceState(null, '', next) } catch { /* 只读地址栏/沙箱:不影响打开 */ }
     const token = 'cap-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
     requestOpen()
     let left = 10
     const fire = () => {
       try { window.dispatchEvent(new CustomEvent(CAPTURE_EVENT, { detail: { text, token } })) } catch { /* 没有 window */ }
       if (--left > 0) setTimeout(fire, 120)
     }
     setTimeout(fire, 80)
     return true
   }

   /** 待办数:到点未完成的提醒 + 未归属到已有待办的未确认提示(去重,避免同一条算两遍)。 */
   function dueCount(state) {
     if (!state) return 0
     const alerts = (state.alerts || []).filter(() => !(state.settings && state.settings.muted))
     const pend = (state.reminders || []).filter((r) => r.status === 'pending' && !r.done)
     const pendIds = new Set(pend.map((r) => r.id).filter(Boolean))
     const extraAlerts = alerts.filter((a) => !a.refId || !pendIds.has(a.refId))
     return pend.length + extraAlerts.length
   }

   // ---------------------------------------------------------------- 侧门:会话顶栏
   /**
    * 会话顶栏的小图标(shell 的 utilities 槽,在宿主自己的按钮左边,随流排布,
    * 不会和任何悬浮窗打架)。自己轻量轮询一次待办数,60 秒一次,别跟主面板抢。
    */

   // ---------------------------------------------------------------- 到点提醒
   /**
    * 提醒坞:右下角**单卡汇总模式**。
    * 无论当前有 1 条还是 10 条未完成提醒,永远只弹出一张磨砂玻璃汇总卡,
    * 一次性列出全部未完成事项,支持「一键全部完成」「全部稍后」「全部知道了」,
    * 不再堆叠多张卡片、不再轮播打扰。
    */
   const DOCK_MAX = 3
   const DOCK_ROTATE_MS = 6500

   /** 保留纯函数供旧单测/分页场景兼容使用。 */
   function dockSlice(alerts, page) {
     const total = alerts.length
     if (!total) return { shown: [], rest: 0, pages: 1, page: 0 }
     const pages = Math.max(1, Math.ceil(total / DOCK_MAX))
     const p = Math.min(Math.max(0, page | 0), pages - 1)
     const start = Math.min(p * DOCK_MAX, Math.max(0, total - DOCK_MAX))
     const shown = alerts.slice(start, start + DOCK_MAX)
     return { shown: shown, rest: total - shown.length, pages: pages, page: p }
   }

   /** 按 refId 去重,确保同一事项不会在汇总卡里重复出现。 */
   function uniqueAlerts(alerts) {
     const seen = Object.create(null)
     const out = []
     for (const a of (alerts || [])) {
       if (!a) continue
       const key = a.refId ? (a.refId + '|' + (a.date || a.dueDate || '')) : a.id
       if (seen[key]) continue
       seen[key] = true
       out.push(a)
     }
     return out
   }

   /**
    * 批量打卡封装:优先调用原子接口 reminder.checkinAll;
    * 若宿主仍运行旧版内存代码(尚未重启 DSH),自动降级逐条 checkin + ack,保证立即可用。
    */
   async function completeAllReminders(run, items, ackAlerts) {
     const list = Array.isArray(items) ? items.filter((it) => it && it.id) : []
     const body = await run('reminder.checkinAll', list.length ? { items: list } : {})
     if (writeOk(body)) {
       const doneList = (body.result && Array.isArray(body.result.completed) && body.result.completed.length)
         ? body.result.completed
         : list
       return { ok: true, completed: doneList }
     }
     if (!list.length) return { ok: false, completed: [] }
     const completed = []
     for (const it of list) {
       const r = await run('reminder.checkin', { id: it.id, date: it.date })
       if (writeOk(r)) completed.push({ id: it.id, date: it.date })
     }
     if (ackAlerts && completed.length) await run('alert.ackAll')
     return { ok: completed.length > 0, completed }
   }

   /** 批量稍后封装:优先调用 reminder.snoozeAll,旧宿主自动降级。 */
   async function snoozeAllAlerts(run, alerts, minutes) {
     const body = await run('reminder.snoozeAll', { minutes })
     if (writeOk(body)) return true
     const acked = await run('alert.ackAll')
     if (!writeOk(acked)) return false
     const list = uniqueAlerts(alerts)
     for (const a of list) {
       if (a.refId) await run('reminder.snooze', { id: a.refId, minutes })
     }
     return true
   }

   function alertMeta(a) {
     return a.text || ('计划 ' + fmtClock(a.dueAt))
   }

   /** 卡片上半句:错过的 / 到点了 / 快到点了。 */
   function alertHead(a) {
     if (a.late) return '错过的提醒 · '
     return a.over ? '到点了 · ' : '快到点了 · '
   }

   const SNOOZE_CHOICES = [[10, '10 分钟'], [30, '30 分钟'], [60, '1 小时']]

   function AlertCard({ a, run, onOpen, quiet }) {
     const over = !!a.over
     const [menu, setMenu] = useState(false)
     const [err, setErr] = useState('')   // 卡片自己的错:处理失败时卡片不会消失,得就近说一句
     // 先 ack 再 snooze:ack 会把当天记成静音,snooze 要把静音解除 —— 顺序反了就永远不响
     const snooze = async (minutes) => {
       setErr('')
       const acked = await run('alert.ack', { id: a.id })
       if (!writeOk(acked)) { setErr('没设上,卡片没能关掉,再点一次'); return }
       const body = await run('reminder.snooze', { id: a.refId, minutes })
       // ack 已经把今天静音了;稍后要是没设上,这条今天就再也不会响 —— 必须说清楚
       if (!writeOk(body)) setErr('稍后没设上,今天这条已被静音,到「提醒」里改时间')
       setMenu(false)
     }
     return h('div', { className: '__dk_alert' + (over ? '' : ' __dk_alert--calm') }, [
       h('div', { key: 'hd', className: '__dk_ahead' }, [
         h('span', { key: 'i', className: '__dk_aicon' }, h(Ico, { name: over ? 'bell' : 'clock', size: 13 })),
         h('div', { key: 'm', className: '__dk_amain' }, [
           h('div', { key: 't', className: '__dk_atitle', title: a.title }, a.title),
           h('div', { key: 's', className: '__dk_ameta' }, alertHead(a) + alertMeta(a)),
         ]),
         h('button', {
           key: 'x', className: '__dk_ax', title: '知道了(不再提醒)',
           onClick: () => run('alert.ack', { id: a.id }),
         }, h(Ico, { name: 'x', size: 13 })),
       ]),
       h('div', { key: 'r', className: '__dk_trow' }, [
         h('button', {
           key: 'c', className: '__dk_tbtn p', title: '标记今天已完成',
           onClick: async () => {
             setErr('')
             const done = await run('reminder.checkin', { id: a.refId, date: a.dueDate })
             // 打卡没成功就别 ack:否则提醒没完成、卡片也没了,等于把这件事吞掉
             if (!writeOk(done)) { setErr('没打卡成功,再点一次'); return }
             const acked = await run('alert.ack', { id: a.id })
             // 卡打上了但提示没关掉:至少说清楚,别让人以为这次点击没发生
             if (!writeOk(acked)) setErr('已打卡,但提示没关掉,再点一次')
           },
         }, '完成'),
         h('button', {
           key: 's', className: '__dk_tbtn', title: '晚点再提醒', onClick: () => setMenu((v) => !v),
         }, [h('span', { key: 't' }, '稍后'), h(Ico, { key: 'i', name: menu ? 'chevronUp' : 'chevronDown', size: 12 })]),
         onOpen ? h('button', { key: 'o', className: '__dk_tbtn', title: '打开随手台', onClick: onOpen }, '打开') : null,
       ]),
       menu
         ? h('div', { key: 'menu', className: '__dk_chips' }, SNOOZE_CHOICES.map(([m, label]) =>
           h('button', { key: m, className: '__dk_chip', onClick: () => snooze(m) }, label)))
         : null,
       err ? h('div', { key: 'err', className: '__dk_aerr', role: 'alert' }, err) : null,
     ])
   }

   /**
    * 右下角提醒坞:单卡一次性汇总。
    * 无论多少条未完成提醒,永远只弹出一张轻奢磨砂玻璃卡,列出所有未完成事项,
    * 支持一键「全部完成」、一键「稍后」、一键「知道了(今天不再提醒)」。
    */
   function AlertDock({ alerts, run, onOpen, offsetBottom, onAllAck, onAllComplete }) {
     const [menu, setMenu] = useState(false)
     const [busy, setBusy] = useState(false)
     const [err, setErr] = useState('')
     const list = uniqueAlerts(alerts)
     const total = list.length

     useEffect(() => {
       if (!total) { setMenu(false); setErr(''); setBusy(false) }
     }, [total])

     if (!total) return null

     const hasOver = list.some((a) => !!a.over)
     const overCount = list.filter((a) => !!a.over).length
     const single = total === 1 ? list[0] : null
     const urls = []
     const urlSeen = Object.create(null)
     for (const a of list) {
       if (a.url && !urlSeen[a.url]) { urlSeen[a.url] = true; urls.push(a.url) }
     }

     const completeAll = async () => {
       if (busy) return
       setBusy(true); setErr('')
       try {
         const items = list.filter((a) => a.refId).map((a) => ({ id: a.refId, date: a.dueDate || a.date }))
         const res = await completeAllReminders(run, items, true)
         if (!res.ok) { setErr('没能全部标为完成,请再点一次'); return }
         if (onAllComplete) onAllComplete(res.completed)
       } finally { setBusy(false) }
     }

     const completeOne = async (a) => {
       if (busy) return
       setErr('')
       if (a.refId) {
         const done = await run('reminder.checkin', { id: a.refId, date: a.dueDate || a.date })
         if (!writeOk(done)) { setErr('「' + a.title + '」没打卡成功,再点一次'); return }
       }
       const acked = await run('alert.ack', { id: a.id })
       if (!writeOk(acked)) setErr('已打卡,但提醒没收掉,再点一次')
     }

     const snoozeAll = async (minutes) => {
       if (busy) return
       setBusy(true); setErr('')
       try {
         const ok = await snoozeAllAlerts(run, list, minutes)
         if (!ok) { setErr('稍后提醒没设上,请再点一次'); return }
         setMenu(false)
       } finally { setBusy(false) }
     }

     const ackAll = async () => {
       if (busy) return
       setErr('')
       const body = await run('alert.ackAll')
       if (!writeOk(body)) { setErr('没能关掉提醒,请再点一次'); return }
       if (onAllAck) onAllAck()
     }

     const openAllLinks = () => {
       if (!urls.length) return
       openMany(urls)
     }

     const off = Number.isFinite(offsetBottom) && offsetBottom > 0 ? offsetBottom : 0
     return h('div', {
       className: '__dk_dock',
       style: off ? { bottom: (22 + off) + 'px' } : null,
     }, [
       h('div', {
         key: 'digest',
         className: '__dk_alert __dk_alert--digest' + (hasOver ? '' : ' __dk_alert--calm'),
       }, [
         h('div', { key: 'hd', className: '__dk_ahead' }, [
           h('span', { key: 'i', className: '__dk_aicon' }, h(Ico, { name: hasOver ? 'bell' : 'clock', size: 14 })),
           h('div', { key: 'm', className: '__dk_amain' }, [
             h('div', { key: 't', className: '__dk_atitle', title: single ? single.title : ('还有 ' + total + ' 项未完成') },
               single ? single.title : ('还有 ' + total + ' 项未完成')),
             h('div', { key: 's', className: '__dk_ameta' },
               single
                 ? (alertHead(single) + alertMeta(single))
                 : ((overCount ? overCount + ' 项已到点' : '快到点了') + ' · 本次汇总提醒')),
           ]),
           h('button', {
             key: 'x', type: 'button', className: '__dk_ax', title: '知道了，今天不再提醒', 'aria-label': '知道了，今天不再提醒',
             onClick: ackAll,
           }, h(Ico, { name: 'x', size: 13 })),
         ]),
         total > 1
           ? h('div', { key: 'list', className: '__dk_alist' }, list.map((a) => h('div', { key: a.id, className: '__dk_arow' }, [
             h('button', {
               key: 'chk', type: 'button', className: '__dk_arowchk',
               title: '单独标记「' + a.title + '」已完成', 'aria-label': '标记完成 ' + a.title,
               onClick: () => completeOne(a),
             }, h(Ico, { name: 'check', size: 10 })),
             h('span', { key: 't', className: '__dk_arowt', title: a.title }, a.title),
             h('span', { key: 'tm', className: '__dk_arowm' }, (a.late ? '错过 ' : '') + fmtClock(a.dueAt)),
             a.url
               ? h('a', {
                 key: 'u', className: '__dk_arowlink', href: a.url, target: '_blank', rel: 'noreferrer',
                 title: '打开链接', 'aria-label': '打开 ' + a.title,
               }, h(Ico, { name: 'link', size: 12 }))
               : null,
           ])))
           : null,
         urls.length >= 2
           ? h('div', { key: 'links', className: '__dk_alinkbar' }, [
             h('span', { key: 'h', className: '__dk_ameta' }, urls.length + ' 项带签到链接'),
             h('button', { key: 'b', type: 'button', className: '__dk_linkbtn', onClick: openAllLinks }, '全部打开'),
           ])
           : null,
         h('div', { key: 'r', className: '__dk_trow' }, [
           h('button', {
             key: 'c', type: 'button', className: '__dk_tbtn p', disabled: busy,
             title: total > 1 ? ('一键将全部 ' + total + ' 项标记为已完成') : '标记今天已完成',
             onClick: completeAll,
           }, busy ? '处理中…' : (total > 1 ? '全部完成' : '完成')),
           h('button', {
             key: 's', type: 'button', className: '__dk_tbtn', disabled: busy,
             title: '稍后再统一提醒一次', onClick: () => setMenu((v) => !v),
           }, [h('span', { key: 't' }, '稍后'), h(Ico, { key: 'i', name: menu ? 'chevronUp' : 'chevronDown', size: 12 })]),
           single && single.url
             ? h('a', { key: 'u', className: '__dk_tbtn', href: single.url, target: '_blank', rel: 'noreferrer', title: '打开对应链接' }, '去打卡')
             : (onOpen ? h('button', { key: 'o', type: 'button', className: '__dk_tbtn', title: '打开随手台', onClick: onOpen }, '打开') : null),
         ]),
         menu
           ? h('div', { key: 'menu', className: '__dk_chips' }, SNOOZE_CHOICES.map(([m, label]) =>
             h('button', { key: m, type: 'button', className: '__dk_chip', disabled: busy, onClick: () => snoozeAll(m) }, label)))
           : null,
         err ? h('div', { key: 'err', className: '__dk_aerr', role: 'alert' }, err) : null,
       ]),
     ])
   }

   /** 侧栏页里的紧凑汇总提醒条:支持一键全部完成或知道了。 */
   function AlertInline({ alerts, run, notify }) {
     const list = uniqueAlerts(alerts)
     if (!list.length) return null
     const total = list.length
     const completeAll = async () => {
       const items = list.filter((a) => a.refId).map((a) => ({ id: a.refId, date: a.dueDate || a.date }))
       const res = await completeAllReminders(run, items, true)
       if (!res.ok) { if (notify) notify('没能全部标为完成,请再点一次'); return }
       if (notify) {
         notify(
           total > 1 ? ('已全部标记完成（' + res.completed.length + ' 项）') : '已标记完成',
           res.completed.length ? { action: 'reminder.uncheckinAll', payload: { items: res.completed.map((c) => ({ id: c.id, date: c.date })) } } : null,
         )
       }
     }
     return h('div', { className: '__dk_inline' }, [
       h('div', { key: 'top', className: '__dk_inline_top' }, [
         h('span', { key: 'i', className: '__dk_aicon' }, h(Ico, { name: 'bell', size: 13 })),
         h('div', { key: 'm', className: '__dk_amain' }, [
           h('div', { key: 't', className: '__dk_atitle' }, total === 1 ? list[0].title : ('还有 ' + total + ' 项未完成')),
           h('div', { key: 's', className: '__dk_ameta' }, total === 1 ? alertMeta(list[0]) : list.map((a) => a.title).join(' · ')),
         ]),
       ]),
       h('div', { key: 'acts', className: '__dk_inline_acts' }, [
         h('button', {
           key: 'done', type: 'button', className: '__dk_tbtn p',
           title: total > 1 ? '一键全部标记为已完成' : '标记为已完成',
           onClick: completeAll,
         }, total > 1 ? '全部完成' : '完成'),
         h('button', {
           key: 'go', type: 'button', className: '__dk_tbtn',
           title: '知道了，今天不再提醒',
           onClick: () => { run('alert.ackAll') },
         }, '知道了'),
       ]),
     ])
   }

   function HeaderButton() {
     const [due, setDue] = useState(0)
     useEffect(() => {
       let alive = true
       const tick = async () => {
         try { const s = await apiGetOrLast(); if (alive && s) setDue(dueCount(s)) } catch { /* 拉不到就保持原样 */ }
       }
       tick()
       const t = setInterval(tick, 60000)
       return () => { alive = false; clearInterval(t) }
     }, [])
     return h('button', {
       type: 'button',
       className: '__dk_hbtn' + (due ? ' __dk_hbtn--due' : ''),
       'aria-label': '随手台',
       title: '随手台' + (due ? '（' + due + ' 项待办）' : '') + ' · 点击打开，右键直达工作台',
       onClick: () => requestOpen(),
       onContextMenu: (e) => { e.preventDefault(); requestOpenPrompts() },
     }, [
       h(Ico, { key: 'i', name: 'clipboard', size: 16 }),
       due ? h('span', { key: 'd', className: '__dk_hdot' }, String(due)) : null,
     ])
   }

   /** 空白新会话页顶部兜底入口:一旦进入真实会话,交回右侧 conversation.session.header.utilities 槽。 */
   function BlankHeaderButton({ useSessions } = {}) {
     const utilitiesVisible = typeof useSessions === 'function' && useSessions((st) => {
       const byId = st && st.byId
       if (!byId || typeof byId !== 'object') return false
       return Object.values(byId).some((entry) => ((entry && entry.retainedBy && entry.retainedBy.mainView) || 0) > 0 && entry.blank !== true)
     })
     return utilitiesVisible ? null : h(HeaderButton)
   }
   const TABS = [
     ['reminders', 'bell', '提醒'],
     ['notes', 'note', '便签'],
     ['links', 'grid', '网页'],
     ['vault', 'lock', '保险库'],
   ]

   /** 底部导航:左右各两格,中间是首页圆键。 */
   function TabBar({ page, go, due }) {
     const half = (items) => items.map(([id, icon, label]) => h('button', {
       key: id, className: '__dk_tab' + (page === id ? ' on' : ''), onClick: () => go(id),
     }, [h(Ico, { key: 'i', name: icon, size: 20 }), h('span', { key: 'l' }, label)]))
     return h('div', { className: '__dk_tabbar' }, [
       ...half(TABS.slice(0, 2)),
       h('button', { key: 'home', className: '__dk_tabhome', title: '首页', onClick: () => go('home') },
         [h(Ico, { key: 'i', name: 'home', size: 21 }), due ? h('span', { key: 'd', className: '__dk_dot' }, String(due)) : null]),
       ...half(TABS.slice(2)),
     ])
   }

   function Root({ bridge }) {
     const sidebar = useSidebarBridge(bridge)
     const [open, setOpen] = useState(false)
     const [fab, setFab] = useState(defaultFab)
     const [dragging, setDragging] = useState(false)
     const [fabRect, setFabRect] = useState(null)
     const [panelShift, setPanelShift] = useState({ dx: 0, dy: 0 })
     const shiftTries = useRef(0)
     const [fabHover, setFabHover] = useState(false)
     const [fabTucked, setFabTucked] = useState(false)
     const fabHideTimer = useRef(null)
     const drag = useRef(null)
     const fabEl = useRef(null)
     const panelEl = useRef(null)
     const [page, setPage] = useState('home')
     const [mode, setMode] = useState('daily')
     const [workTab, setWorkTab] = useState('prompts')
     const [dir, setDir] = useState('left')
     const [seq, setSeq] = useState(0)
     const [state, setState] = useState(null)
     const [err, setErr] = useState('')
     const [reply, setReply] = useState(null)
     // 从快搜点进来时要定位的条目(保险库会自动展开)
     const [focus, setFocus] = useState(null)
     // 撤销后回填到输入框的原话
     const [seed, setSeed] = useState('')
     const touch = useRef({ x: 0, y: 0, t: 0 })
     const timer = useRef(null)
     const timerOut = useRef(null)
     const capToken = useRef('')

     const load = useCallback(async () => {
       try {
         const st = await apiGet()
         if (st) setState(st)     // null = 304:内容没变,保持原样
         setErr('')
       } catch (e) { setErr(String((e && e.message) || e)) }
     }, [])
     usePoll(load)
     useAlertSound(state && state.settings, state && state.alerts)

     // 位置:首屏读存档,改窗口大小时别把它挤到屏幕外
     useEffect(() => {
       const v = viewport()
       const saved = loadFab(v.w, v.h)
       if (saved) setFab((cur) => ({ ...cur, ...saved, side: saved.x + FAB_SIZE / 2 < v.w / 2 ? 'left' : 'right' }))
       const onResize = () => {
         const v2 = viewport()
         setFab((cur) => { const c = clampFab(cur.x, cur.y, v2.w, v2.h); return { ...cur, ...c } })
       }
       window.addEventListener('resize', onResize)
       return () => window.removeEventListener('resize', onResize)
     }, [])

     // 侧门(顶栏图标 / 快捷键)统一走这条事件。
     // 有侧栏标签页且已成功打开时(e.defaultPrevented)交由侧栏;否则(空白新会话或未装侧栏)由浮层面板兜底。
     const floatRef = useRef(false)
     useEffect(() => { floatRef.current = floatEnabled(state, sidebar.ready) }, [state, sidebar.ready])
     useEffect(() => {
       const onOpen = (e) => {
         if (e && e.defaultPrevented) return
         const detail = (e && e.detail) || {}
         const wantWork = detail.mode === 'prompts' || detail.mode === 'work'
         setOpen(true); load(); setMode(wantWork ? 'work' : 'daily')
         if (detail.tab === 'apikeys' || detail.tab === 'prompts') setWorkTab(detail.tab)
         setPage('home'); setFocus(null); setSeq((s) => s + 1)
       }
       window.addEventListener(OPEN_EVENT, onOpen)
       return () => window.removeEventListener(OPEN_EVENT, onOpen)
     }, [load])

     useEffect(() => {
       const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
       window.addEventListener('keydown', onKey)
       return () => window.removeEventListener('keydown', onKey)
     }, [])

     // 点面板外面关掉浮层面板 —— 这是浮层的默认习惯。
     // 点在面板里/浮标上/提醒坞里都不关:提醒坞的「打开」要自己处理。
     useEffect(() => {
       if (!open) return undefined
       const onDown = (e) => {
         const t = e.target
         const inside = (el) => {
           try { return !!(el && t && el.contains(t)) } catch { return false }
         }
         if (inside(panelEl.current) || inside(fabEl.current)) return
         if (t && typeof t.closest === 'function' && t.closest('.__dk_dock')) return
         setOpen(false)
       }
       document.addEventListener('pointerdown', onDown, true)
       return () => document.removeEventListener('pointerdown', onDown, true)
     }, [open])

     const run = useCallback(async (action, payload) => {
       try {
         const body = await apiPost(action, payload)
         if (body.state) setState(body.state)
         setErr('')
         return body
       } catch (e) { setErr(String((e && e.message) || e)); return null }
     }, [])

     // notify(text) 									只报一句
     // notify(text, {action, payload}) 		顺手给一个「撤销」,6 秒内可点
     const showReply = useCallback((text, undo, move, meta) => {
       if (timer.current) clearTimeout(timer.current)
       if (timerOut.current) clearTimeout(timerOut.current)
       if (!text) { setReply(null); return }
       const life = undo ? 6500 : 4200
       setReply({ text: text, undo: undo || null, move: move || null, ...(meta || {}), leaving: false, life })
       // 先淡出,再从 DOM 拿掉;直接消失会像页面闪了一下
       timer.current = setTimeout(() => {
         setReply((cur) => (cur ? { ...cur, leaving: true } : cur))
         timerOut.current = setTimeout(() => setReply(null), 260)
       }, life)
     }, [])

    /** 面板里收到的文件:上传完直接存成一条便签(给 6 秒撤销)。 */
    const saveMetas = useCallback(async (metas) => {
      if (!metas || !metas.length) return
      const r = await run('note.add', { text: '', files: metas.map((m) => m.id) })
      if (r && r.result) showReply('已存下 ' + metas.length + ' 个附件,在便签里', { action: 'note.purge', payload: { id: r.result.id } })
      else showReply('没存上,再试一次')
    }, [run, showReply])

    const intake = useCallback(async (files) => {
      const list = Array.from(files || []).slice(0, 8)
      if (!list.length) return
      try {
        const metas = await Promise.all(list.map((f) => uploadFile(f, pickFileName(f))))
        await saveMetas(metas)
      } catch (err) {
        showReply('没存上:' + String((err && err.message) || err))
      }
    }, [saveMetas, showReply])

    /** 粘贴不一定是文件:网页图片走宿主下载,本地路径只提示,不把路径当文字存。 */
    const intakePaste = useCallback(async (src) => {
      if (!src) return
      if (src.files) return intake(src.files)
      if (src.localPath) { showReply(LOCAL_PASTE_TIP); return }
      try {
        let meta = null
        if (src.dataUrl) {
          const file = await fileFromDataUrl(src.dataUrl)
          meta = await uploadFile(file, shotName(file))
        } else if (src.url) {
          meta = await uploadFromUrl(src.url)
        }
        if (meta) await saveMetas([meta])
      } catch (err) {
        showReply('图片没贴进来:' + String((err && err.message) || err))
      }
    }, [intake, saveMetas, showReply])
     const go = useCallback((next, opts) => {
       if (next === 'prompts') {
         setMode('work')
         setWorkTab('prompts')
         setFocus(opts || { focusSearch: true, at: Date.now() })
         setSeq((s) => s + 1)
         return
       }
       if (next === 'apikeys') {
         setMode('work')
         setWorkTab('apikeys')
         setFocus(opts || { at: Date.now() })
         setSeq((s) => s + 1)
         return
       }
       setMode('daily')
       setDir(ORDER.indexOf(next) >= ORDER.indexOf(page) ? 'left' : 'right')
       setPage(next)
       setFocus(opts || null)
       setSeq((s) => s + 1)
     }, [page])

     const move = useCallback((step) => {
       const i = ORDER.indexOf(page) + step
       if (i < 0 || i >= ORDER.length) return
       go(ORDER[i])
     }, [page, go])

     // 深链 ?dk=capture:打开面板并落到首页输入框。
     // 有侧栏时让侧栏接(它自己也有同一个监听),浮标不抢。
     useEffect(() => {
       const onCapture = (e) => {
         const d = (e && e.detail) || {}
         if (!d.token || capToken.current === d.token) return
         capToken.current = d.token
         if (sidebar.open) return
         setOpen(true)
         load()
         setSeed(String(d.text || '').slice(0, 2000))
         go('home')
       }
       window.addEventListener(CAPTURE_EVENT, onCapture)
       return () => window.removeEventListener(CAPTURE_EVENT, onCapture)
     }, [sidebar.open, load, go])

     // ------------- 浮标:拖哪停哪,松手吸边
     const toggle = useCallback(() => {
       if (open) { setOpen(false); return }
       setOpen(true); load(); go('home')
     }, [open, load, go])

     const onFabDown = (e) => {
       if (e.pointerType === 'mouse' && e.button !== 0) return
       // 记「起点指针位置 + 起点状态位」,拖动时按**增量**移动:
       // 宿主的浮层容器有缩放时,屏幕上的 1px 不等于状态位里的 1px,增量法才能两面对齐。
       drag.current = { sx: e.clientX, sy: e.clientY, fx: fab.x, fy: fab.y, moved: false }
       setDragging(true)
       try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* 老浏览器没有指针捕获 */ }
     }
     const onFabMove = (e) => {
       const d = drag.current
       if (!d) return
       const dx = e.clientX - d.sx
       const dy = e.clientY - d.sy
       if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true
       // 祖先缩放比例(没有祖先/量不到就是 1)
       const s = (originOf(fabRect, fab).s) || 1
       const v = viewport()
       const c = clampFab(d.fx + dx / s, d.fy + dy / s, v.w, v.h)
       setFab((cur) => ({ ...cur, x: c.x, y: c.y }))
       // 拖动过程中让面板实时跟着走(读真实矩形,不猜)
       try {
         const el = fabEl.current
         if (el && typeof el.getBoundingClientRect === 'function') {
           const r = el.getBoundingClientRect()
           if (r && (r.width || r.height)) setFabRect({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })
         }
       } catch { /* 量不到就等松手再量 */ }
     }
     const onFabUp = () => {
       const d = drag.current
       drag.current = null
       setDragging(false)
       if (!d) return
       if (!d.moved) { toggle(); return }        // 没拖动 = 点击
       const v = viewport()
       setFab((cur) => { const s = snapFab(cur, v.w, v.h); saveFab(s); return s })
     }

     /** 量浮标在视口里的真实位置。用 getBoundingClientRect:宿主的浮层容器有
      *  transform/缩放/滚动都不影响,算出来的是「屏幕上真正在哪」。 */
     const measureFab = useCallback(() => {
       const el = fabEl.current
       if (!el || typeof el.getBoundingClientRect !== 'function') { setFabRect(fabRectOf(fab)); return }
       const r = el.getBoundingClientRect()
       if (!r || (!r.width && !r.height)) { setFabRect(fabRectOf(fab)); return }
       setFabRect({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })
     }, [fab])

     // 打开时、拖动结束后、窗口变化时都要重新量;面板开着时浮标一挪就跟着挪
     useEffect(() => { measureFab() }, [measureFab, open, dragging])
     // 浮标一挪或面板开关一次,微调量归零重算(否则会带着旧位移量越跑越偏)
     useEffect(() => { shiftTries.current = 0; setPanelShift({ dx: 0, dy: 0 }) }, [open, fabRect])
     // 宿主容器一旦有 transform,position:fixed 的参照物会跟着它滚;滚动/缩放都要重新量,
     // 否则面板会在你把聊天区滚上去之后慢慢飘出屏幕。
     useEffect(() => {
       const remeasure = () => measureFab()
       window.addEventListener('resize', remeasure)
       window.addEventListener('scroll', remeasure, true)
       const vv = window.visualViewport
       if (vv) { vv.addEventListener('resize', remeasure); vv.addEventListener('scroll', remeasure) }
       return () => {
         window.removeEventListener('resize', remeasure)
         window.removeEventListener('scroll', remeasure, true)
         if (vv) { vv.removeEventListener('resize', remeasure); vv.removeEventListener('scroll', remeasure) }
       }
     }, [measureFab])

     /**
      * 兜底:P1 算出来之后,再拿面板自己的**真实矩形**对一次视口。
      * 任何祖先有 transform / 缩放 / 滚动,或者宿主改了浮层容器尺寸,都能被这一步拉回屏幕内
      * (translate 反复微调,最多 8 次,必然收敛)。这条是「绝不出屏」的最后保险。
      */
     useEffect(() => {
       if (!open || !state) return
       const el = panelEl.current
       if (!el || typeof el.getBoundingClientRect !== 'function') return
       const v = viewport()
       const r = el.getBoundingClientRect()
       if (!r.width || !r.height) return
       const { dx, dy } = nudgeIntoView(r, v.w, v.h, 8)
       if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
       if (shiftTries.current >= 8) return
       shiftTries.current += 1
       // translate 也在祖先坐标系里,先换算回本地单位,否则缩放后会被放大/缩小
       const s = (originOf(fabRect, fab).s) || 1
       setPanelShift((cur) => ({ dx: cur.dx + dx / s, dy: cur.dy + dy / s }))
     }, [open, state, fabRect, panelShift])

     // 触屏和鼠标拖动都走 pointer 事件
     const onPointerDown = (e) => {
       touch.current = { x: e.clientX, y: e.clientY, t: Date.now() }
     }
     const onPointerUp = (e) => {
       if (!touch.current.t) return
       const dx = e.clientX - touch.current.x
       const dy = e.clientY - touch.current.y
       touch.current = { x: 0, y: 0, t: 0 }
       if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) move(dx < 0 ? 1 : -1)
     }

     /**
      * 存完给一条回执,并且允许撤销 —— 存错类别是最常见的一次性失误:
      * 撤销会删掉刚建的那条,把原话塞回输入框,改个说法就能重来。
      */
     const onCaptureDone = useCallback((r) => {
       if (!r) return
       const c = r.created
       const raw = (r.parsed && (r.parsed.raw || r.parsed.text)) || ''
       let undo = null
       // 去重命中时没有「新建」这回事,别给出会删掉旧便签的撤销
       if (c && c.kind === 'link' && c.id && !c.deduped) undo = { action: 'link.delete', payload: { id: c.id }, after: () => setSeed(raw) }
       else if (c && c.kind === 'note' && c.id && !c.deduped) undo = { action: 'note.delete', payload: { id: c.id }, after: () => setSeed(raw) }
       else if (c && c.kind === 'reminder' && c.id && !c.deduped) undo = { action: 'reminder.delete', payload: { id: c.id }, after: () => setSeed(raw) }
       else if (c && c.kind === 'secret' && c.id) undo = { action: 'secret.delete', payload: { query: c.id }, after: () => setSeed(raw) }
       // 刚建出来的这条可以在回执里直接改分类(去重命中时挪的是旧条目,不给)
       const move = c && c.id && !c.deduped ? { kind: c.kind, id: c.id } : null
       showReply(r.reply || '已保存', undo, move, captureToast(r))
       setFocus(null)
       // 存完**不切页**:连记三件事的人不用每存一条就点一次「首页」。
       // 想去那类里看,回执上有「去看看」按钮(goPage)。
     }, [showReply])

     const onCaptureFail = useCallback(() => {
       showReply('没存上,请检查连接后再试', null, null, { label: '保存失败', title: '这次没有存进去', tone: 'err' })
     }, [showReply])

     const onLink = useCallback(async (r, rawUrl) => {
       if (rawUrl === undefined || rawUrl === null) return
       const body = await run('reminder.update', { id: r.id, url: String(rawUrl).trim() })
       // 没写进去就别报「已绑定」:回执说假话,人下次还会以为点过了
       if (!writeOk(body)) { showReply('没绑上,再点一次', null, null, { tone: 'err' }); return }
       showReply(String(rawUrl).trim() ? '已绑定打开链接' : '已清除链接')
     }, [run, showReply])

     const fabAutoHide = !(state && state.settings && state.settings.fabAutoHide === false)
     useEffect(() => {
       if (fabHideTimer.current) { clearTimeout(fabHideTimer.current); fabHideTimer.current = null }
       if (!fabAutoHide || open || dragging || fabHover) {
         setFabTucked(false)
         return undefined
       }
       fabHideTimer.current = setTimeout(() => setFabTucked(true), 1500)
       return () => { if (fabHideTimer.current) { clearTimeout(fabHideTimer.current); fabHideTimer.current = null } }
     }, [fabAutoHide, open, dragging, fabHover, fab.x, fab.y])

     const fabStyle = { left: Math.round(fab.x) + 'px', top: Math.round(fab.y) + 'px' }
     const fabSide = fab.side === 'left' ? ' __dk_fab--left' : ' __dk_fab--right'
     const fabNode = h('button', {
       key: 'fab', ref: fabEl,
       className: '__dk_fab' + fabSide + (dragging ? ' __dk_dragging' : '') + (fabTucked ? ' __dk_fab--tucked' : ''),
       title: '随手台 · 按住可拖动,松手吸边;点一下开合',
       onPointerEnter: () => setFabHover(true),
       onPointerLeave: () => setFabHover(false),
       onPointerDown: onFabDown, onPointerMove: onFabMove, onPointerUp: onFabUp, onPointerCancel: onFabUp,
     }, [h(Ico, { key: 'i', name: 'clipboard', size: 21 }), (state ? dueCount(state) : 0) ? h('span', { key: 'b', className: '__dk_badge' }, String(dueCount(state))) : null])

     if (!state) {
       // 装了侧栏标签页时连首屏这一下都不闪浮标(设置里显式开浮标的等状态加载后自然出现)
       if (sidebar.ready) return null
       return h('div', { className: '__dk_root', style: fabStyle }, [
         err ? h(ErrorBar, { key: 'e', text: err, onRetry: load }) : null,
         fabNode,
       ])
     }

     const alerts = (state.alerts || []).filter(() => !(state.settings && state.settings.muted))
     const due = dueCount(state)
     // 浮标只是兜底入口:侧栏标签页在的时候默认不画,免得挡视线。
     // 但**到点提醒不能跟着消失** —— 只留 toast,不带浮标和面板。
     const showFab = floatEnabled(state, sidebar.ready)
     const goTo = go
     const lv = LEVELS[page] || LEVELS.home
     const isWork = mode === 'work' || mode === 'prompts'
     const body = (() => {
       const notify = showReply
       if (isWork) {
         return workTab === 'apikeys'
           ? [h(ApiKeysPage, { key: 'ak', state, run, notify, focus })]
           : [h(PromptsPage, { key: 'pr', state, run, notify, focus })]
       }
       if (page === 'home') return [h(CaptureBar, { key: 'cap', run, onDone: onCaptureDone, onFail: onCaptureFail, notify, seed, onSeedUsed: () => setSeed('') }), h(Home, { key: 'home', state, run, onLink, onGo: goTo, notify })]
       if (page === 'reminders') return [h(RemindersPage, { key: 'r', state, run, notify, focus })]
       if (page === 'notes') return [h(NotesPage, { key: 'n', state, run, notify, onGo: goTo, focus })]
       if (page === 'links') return [h(LinksPage, { key: 'w', state, run, notify, focus })]
       if (page === 'vault') return [h(VaultPage, { key: 'v', state, run, notify, focus })]
       return [h(Settings, { key: 's', state, run, sidebarReady: sidebar.ready })]
     })()

     return h(React.Fragment, null, [
       // 浮标开着时把坞抬高,别跟它叠在同一个角落
       h(AlertDock, {
         key: 'dock', alerts, run,
         onOpen: () => { if (sidebar.open) { sidebar.open(); return } setOpen(true) },
         offsetBottom: showFab ? 62 : 0,
         onAllAck: () => showReply('全部标为已读', { action: 'alert.unackAll', payload: {} }),
         onAllComplete: (completed) => showReply(
           completed && completed.length > 1 ? ('已全部标记完成（' + completed.length + ' 项）') : '已标记完成',
           completed && completed.length ? { action: 'reminder.uncheckinAll', payload: { items: completed.map((c) => ({ id: c.id, date: c.date })) } } : null,
         ),
       }),

       (showFab || open) ? h('div', { key: 'root', className: '__dk_root', style: fabStyle }, [
         open ? h('div', {
           key: 'panel', ref: panelEl, className: '__dk_panel',
           style: Object.assign(
             (() => {
               const v = viewport()
               const rect = fabRect || fabRectOf(fab)
               const box = layoutPanel(rect, v.w, v.h)
               const local = toLocal(box, originOf(fabRect, fab))
               return {
                 left: Math.round(local.left) + 'px', top: Math.round(local.top) + 'px',
                 width: Math.round(local.width) + 'px', height: Math.round(local.height) + 'px',
               }
             })(),
             panelShift.dx || panelShift.dy ? { transform: 'translate(' + Math.round(panelShift.dx) + 'px,' + Math.round(panelShift.dy) + 'px)' } : null,
           ),
         }, [
           h('div', { key: 'h', className: '__dk_head' }, [
             h('div', { key: 't', className: '__dk_titlewrap' }, [
               h('div', { key: 'tt', className: '__dk_title' }, [
                 isWork ? '工作台' : (TITLES[page] || '随手台'),
                 isWork
                   ? h('span', { key: 'l', className: '__dk_lvl' }, workTab === 'apikeys' ? 'API 密钥' : '跑图')
                   : h('span', { key: 'l', className: '__dk_lvl', style: { color: lv.color }, title: lv.code + ' · ' + lv.name + ':' + (lv.hint || '') }, [
                     h('i', { key: 'i' }), lv.name,
                   ]),
               ]),
               // 标题下面一条轻量状态:日期 + 待办,不用切到首页也知道今天有没有事
               h('div', { key: 'st', className: '__dk_subtitle' },
                 isWork
                   ? (workTab === 'apikeys'
                     ? (((state.apiKeyStats && state.apiKeyStats.providers) || 0) + ' 个平台 · ' + ((state.apiKeyStats && state.apiKeyStats.keys) || 0) + ' 条密钥')
                     : ((state.prompts || []).length + ' 条跑图提示词预设'))
                   : (fmtDay(state.today) + (due ? ' · ' + due + ' 项待办' : ' · 今日无待办'))),
             ]),
             h('div', { key: 'act', className: '__dk_headact' }, [
               h('button', {
                 key: 'pr', className: '__dk_icobtn' + (isWork ? ' on' : ''),
                 title: isWork ? '切回日常模式' : '切到工作台（跑图与 API 密钥）',
                 onClick: () => setMode((m) => ((m === 'work' || m === 'prompts') ? 'daily' : 'work')),
               }, h(Ico, { name: 'sparkles', size: 16 })),
               h('button', {
                 key: 's', className: '__dk_icobtn' + (!isWork && page === 'settings' ? ' on' : ''), title: '设置',
                 onClick: () => go('settings'),
               }, h(Ico, { name: 'gear', size: 16 })),
               h('button', { key: 'x', className: '__dk_icobtn', title: '关闭 (Esc)', onClick: () => setOpen(false) }, h(Ico, { name: 'x', size: 17 })),
             ]),
           ]),
           isWork ? h('div', { key: 'wb', className: '__dk_workbar', role: 'tablist', 'aria-label': '工作台子分类' }, [
             h('button', {
               key: 'p', type: 'button', role: 'tab', 'aria-selected': workTab === 'prompts',
               className: '__dk_chip' + (workTab === 'prompts' ? ' on' : ''),
               onClick: () => setWorkTab('prompts'),
             }, '跑图'),
             h('button', {
               key: 'a', type: 'button', role: 'tab', 'aria-selected': workTab === 'apikeys',
               className: '__dk_chip' + (workTab === 'apikeys' ? ' on' : ''),
               onClick: () => setWorkTab('apikeys'),
             }, 'API 密钥'),
           ]) : null,
           h('div', {
             key: 'body', className: '__dk_body', onPointerDown, onPointerUp,
             // 截完图直接 Ctrl+V:不用先切到便签页,也不用手动点上传
             onPaste: (e) => {
               const src = clipboardImage(e.clipboardData)
               if (!src) return
               e.preventDefault()
               intakePaste(src)
             },
             onDragOver: (e) => { if (filesFromDataTransfer(e.dataTransfer).length) e.preventDefault() },
             onDrop: (e) => {
               const files = filesFromDataTransfer(e.dataTransfer)
               if (!files.length) return
               e.preventDefault()
               intake(files)
             },
           }, [
             h(ReplyBar, { key: 'reply', reply, run, onClear: () => showReply(''), onSay: showReply, onGo: goTo }),
             err ? h(ErrorBar, { key: 'err', text: err, onRetry: load }) : null,
             // key 带 seq:切页整块重建,滑屏动画才会重放
             h('div', { key: 'page-' + page + '-' + seq, className: '__dk_page __dk_page--' + dir },
               h(SafePage, null, body)),
           ]),
           h(TabBar, { key: 'tabbar', page, go, due }),
         ]) : null,
         showFab ? fabNode : null,
       ]) : null,
     ])
   }

   // ---------------------------------------------------------------- 侧边栏页面(dsh-better-sidebar)
   /**
    * 侧栏桥:better-sidebar 服务可能比本插件晚就绪,也可能先就绪后卸载。
    * 每次 apply 建一个实例,由槽位闭包与 effect 持有 —— 不再用模块级可变布尔量。
    */
   function createSidebarBridge() {
     const listeners = new Set()
     let state = { ready: false, open: null }
     return {
       read() { return state },
       write(next) {
         state = next
         for (const fn of [...listeners]) {
           try { fn(state) } catch (error) { /* 一个订阅者渲染出错不能连累其他订阅者 */ }
         }
       },
       subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
     }
   }

   /** 订阅侧栏桥:标签页就绪与否会改变浮标是否兜底,渲染必须跟着走 */
   function useSidebarBridge(bridge) {
     const [snapshot, setSnapshot] = useState(() => (bridge ? bridge.read() : { ready: false, open: null }))
     useEffect(() => {
       if (!bridge) return undefined
       setSnapshot(bridge.read())
       return bridge.subscribe(setSnapshot)
     }, [bridge])
     return snapshot
   }

   /** 浮标开不开放:settings.floatFab 显式 true 才开;没设过时只在没有侧栏服务时兜底开 */
   function floatEnabled(state, sidebarReady) {
     const v = state && state.settings ? state.settings.floatFab : undefined
     if (v === true) return true
     if (v === false) return false
     return !sidebarReady
   }

   function SidebarIcon({ size }) {
     return h(Ico, { name: 'clipboard', size: size || 16 })
   }

   const LS_MODE = 'desk-kit.mode'
   const LS_WORK_TAB = 'desk-kit.workTab'
   const PROMPT_EVENT = 'desk-kit:prompts'
   function readSavedMode() {
     try {
       const v = window.localStorage.getItem(LS_MODE)
       return (v === 'work' || v === 'prompts') ? 'work' : 'daily'
     } catch { return 'daily' }
   }
   function writeSavedMode(mode) {
     try { window.localStorage.setItem(LS_MODE, (mode === 'work' || mode === 'prompts') ? 'work' : 'daily') } catch { /* 隐私模式忽略 */ }
   }
   function readSavedWorkTab() {
     try { return window.localStorage.getItem(LS_WORK_TAB) === 'apikeys' ? 'apikeys' : 'prompts' } catch { return 'prompts' }
   }
   function writeSavedWorkTab(tab) {
     try { window.localStorage.setItem(LS_WORK_TAB, tab === 'apikeys' ? 'apikeys' : 'prompts') } catch { /* 隐私模式忽略 */ }
   }

   function SidebarPage({ visible, bridge, desktopExpanded, onToggleExpand }) {
     // 先用上次的快照画一帧,再在后台对一次;失败也不会退回空白
     const [state, setState] = useState(() => readSnapCache())
     const [err, setErr] = useState('')
     const [mode, setMode] = useState(() => readSavedMode()) // 'daily' | 'work'
     const [workTab, setWorkTab] = useState(() => readSavedWorkTab()) // 'prompts' | 'apikeys'
     const [page, setPage] = useState('home')
     const [seq, setSeq] = useState(0)
     const [focus, setFocus] = useState(null)
     const [reply, setReply] = useState(null)
     // 撤销后回填到输入框的原话
     const [seed, setSeed] = useState('')
     const timer = useRef(null)
     const timerOut = useRef(null)
     const capToken = useRef('')

     const switchMode = useCallback((nextMode, nextFocus, nextWorkTab) => {
       const m = (nextMode === 'work' || nextMode === 'prompts') ? 'work' : 'daily'
       setMode(m)
       writeSavedMode(m)
       if (nextWorkTab === 'apikeys' || nextWorkTab === 'prompts') {
         setWorkTab(nextWorkTab)
         writeSavedWorkTab(nextWorkTab)
       }
       if (nextFocus !== undefined) setFocus(nextFocus)
       setSeq((s) => s + 1)
       try {
         if (typeof window !== 'undefined' && window.__DK_DESKTOP__ && typeof window.__DK_DESKTOP__.setMode === 'function') {
           window.__DK_DESKTOP__.setMode(m)
         }
       } catch { /* 非桌面壳忽略 */ }
     }, [])

     const switchWorkTab = useCallback((nextTab, nextFocus) => {
       const t = nextTab === 'apikeys' ? 'apikeys' : 'prompts'
       setMode('work')
       writeSavedMode('work')
       setWorkTab(t)
       writeSavedWorkTab(t)
       if (nextFocus !== undefined) setFocus(nextFocus)
       setSeq((s) => s + 1)
     }, [])

     const load = useCallback(async () => {
       try {
         const st = await apiGet()
         if (st) setState(st)     // null = 304:内容没变,保持原样
         setErr('')
       } catch (e) { setErr(String((e && e.message) || e)) }
     }, [])
     useAlertSound(state && state.settings, state && state.alerts)

     // 侧栏标签页没打开时完全不轮询(以前后台也每 20 秒拉一遍全量)
     useEffect(() => {
       if (!visible) return undefined
       load()
       const t = setInterval(load, 20000)
       return () => clearInterval(t)
     }, [visible, load])

     const run = useCallback(async (action, payload) => {
       try {
         const body = await apiPost(action, payload)
         if (body.state) setState(body.state)
         setErr('')
         return body
       } catch (e) { setErr(String((e && e.message) || e)); return null }
     }, [])

     // notify(text) 									只报一句
     // notify(text, {action, payload}) 		顺手给一个「撤销」,6 秒内可点
     const showReply = useCallback((text, undo, move, meta) => {
       if (timer.current) clearTimeout(timer.current)
       if (timerOut.current) clearTimeout(timerOut.current)
       if (!text) { setReply(null); return }
       const life = undo ? 6500 : 4200
       setReply({ text: text, undo: undo || null, move: move || null, ...(meta || {}), leaving: false, life })
       // 先淡出,再从 DOM 拿掉;直接消失会像页面闪了一下
       timer.current = setTimeout(() => {
         setReply((cur) => (cur ? { ...cur, leaving: true } : cur))
         timerOut.current = setTimeout(() => setReply(null), 260)
       }, life)
     }, [])

     const go = useCallback((next, opts) => {
       if (next === 'prompts') {
         switchMode('work', opts || { focusSearch: true, at: Date.now() }, 'prompts')
         return
       }
       if (next === 'apikeys') {
         switchMode('work', opts || { at: Date.now() }, 'apikeys')
         return
       }
       setMode('daily')
       writeSavedMode('daily')
       setPage(next)
       setFocus(opts || null)
       setSeq((s) => s + 1)
       try {
         if (typeof window !== 'undefined' && window.__DK_DESKTOP__ && typeof window.__DK_DESKTOP__.setMode === 'function') {
           window.__DK_DESKTOP__.setMode('daily')
         }
       } catch { /* 非桌面壳忽略 */ }
     }, [switchMode])

     // 桌面热调出(Ctrl+Alt+P / 悬浮球中键 / 菜单):直接切进工作台并落到指定子栏
     useEffect(() => {
       const onPrompts = (e) => {
         const d = (e && e.detail) || {}
         if (d.mode === 'daily') {
           switchMode('daily', null)
           return
         }
         const targetTab = d.tab === 'apikeys' ? 'apikeys' : (d.tab === 'prompts' ? 'prompts' : (d.mode === 'prompts' ? 'prompts' : undefined))
         switchMode('work', { focusSearch: true, query: d.query || '', promptId: d.promptId || '', providerId: d.providerId || '', at: Date.now() }, targetTab)
       }
       window.addEventListener(PROMPT_EVENT, onPrompts)
       return () => window.removeEventListener(PROMPT_EVENT, onPrompts)
     }, [switchMode])

     const onPromptCopied = useCallback(({ autoHide }) => {
       if (!autoHide) return
       try {
         if (typeof window !== 'undefined' && window.__DK_DESKTOP__ && typeof window.__DK_DESKTOP__.hidePanel === 'function') {
           setTimeout(() => { try { window.__DK_DESKTOP__.hidePanel() } catch {} }, 220)
         }
       } catch { /* ignore */ }
     }, [])

     // 深链 ?dk=capture:已挂载的侧栏页直接落到首页输入框(浮标那份监听会跳过侧栏)
     useEffect(() => {
       const onCapture = (e) => {
         const d = (e && e.detail) || {}
         if (!d.token || capToken.current === d.token) return
         capToken.current = d.token
         setFocus(null)
         setSeed(String(d.text || '').slice(0, 2000))
         setPage('home')
         setSeq((s) => s + 1)
       }
       window.addEventListener(CAPTURE_EVENT, onCapture)
       return () => window.removeEventListener(CAPTURE_EVENT, onCapture)
     }, [])

     const onCaptureDone = useCallback((r) => {
       if (!r) return
       const c = r.created
       const raw = (r.parsed && (r.parsed.raw || r.parsed.text)) || ''
       let undo = null
       // 去重命中时没有「新建」这回事,别给出会删掉旧便签的撤销
       if (c && c.kind === 'link' && c.id && !c.deduped) undo = { action: 'link.delete', payload: { id: c.id }, after: () => setSeed(raw) }
       else if (c && c.kind === 'note' && c.id && !c.deduped) undo = { action: 'note.delete', payload: { id: c.id }, after: () => setSeed(raw) }
       else if (c && c.kind === 'reminder' && c.id && !c.deduped) undo = { action: 'reminder.delete', payload: { id: c.id }, after: () => setSeed(raw) }
       else if (c && c.kind === 'secret' && c.id) undo = { action: 'secret.delete', payload: { query: c.id }, after: () => setSeed(raw) }
       // 刚建出来的这条可以在回执里直接改分类(去重命中时挪的是旧条目,不给)
       const move = c && c.id && !c.deduped ? { kind: c.kind, id: c.id } : null
       showReply(r.reply || '已保存', undo, move, captureToast(r))
       setFocus(null)
       // 存完留在原地:回执上有「去看看」,不替用户跳页
     }, [showReply])

     const onCaptureFail = useCallback(() => {
       showReply('没存上,请检查连接后再试', null, null, { label: '保存失败', title: '这次没有存进去', tone: 'err' })
     }, [showReply])

     const onLink = useCallback(async (r, rawUrl) => {
       if (rawUrl === undefined || rawUrl === null) return
       const body = await run('reminder.update', { id: r.id, url: String(rawUrl).trim() })
       // 没写进去就别报「已绑定」:回执说假话,人下次还会以为点过了
       if (!writeOk(body)) { showReply('没绑上,再点一次', null, null, { tone: 'err' }); return }
       showReply(String(rawUrl).trim() ? '已绑定打开链接' : '已清除链接')
     }, [run, showReply])

     const intake = useCallback(async (files) => {
       const list = Array.from(files || []).slice(0, 8)
       if (!list.length) return
       try {
         const metas = await Promise.all(list.map((f) => uploadFile(f, pickFileName(f))))
         const r = await run('note.add', { text: '', files: metas.map((m) => m.id) })
         if (r && r.result) showReply('已存下 ' + metas.length + ' 个附件,在便签里', { action: 'note.purge', payload: { id: r.result.id } }, null, { label: '便签', title: metas.length + ' 个附件', goPage: 'notes' })
         else showReply('没存上,再试一次', null, null, { label: '保存失败', tone: 'err' })
       } catch (err) {
         showReply('没存上:' + String((err && err.message) || err), null, null, { label: '保存失败', tone: 'err' })
       }
     }, [run, showReply])

     const intakePaste = useCallback(async (src) => {
       if (!src) return
       if (src.files) return intake(src.files)
       if (src.localPath) { showReply(LOCAL_PASTE_TIP); return }
       try {
         let meta = null
         if (src.dataUrl) {
           const file = await fileFromDataUrl(src.dataUrl)
           meta = await uploadFile(file, shotName(file))
         } else if (src.url) {
           meta = await uploadFromUrl(src.url)
         }
         if (meta) {
           const r = await run('note.add', { text: '', files: [meta.id] })
           if (r && r.result) showReply('已存下 1 个附件,在便签里', { action: 'note.purge', payload: { id: r.result.id } }, null, { label: '便签', title: meta.name || '图片附件', goPage: 'notes' })
           else showReply('没存上,再试一次', null, null, { label: '保存失败', tone: 'err' })
         }
       } catch (err) {
         showReply('图片没贴进来:' + String((err && err.message) || err), null, null, { label: '保存失败', tone: 'err' })
       }
     }, [intake, run, showReply])

     return h(SidebarView, {
       state, mode, workTab, onMode: switchMode, onWorkTab: switchWorkTab, page, seq, reply, err, run, bridge, onRetry: load,
       focus, onGo: go, onCaptureDone, onCaptureFail, onLink, onPromptCopied,
       expanded: desktopExpanded, onToggleExpand,
       onIntake: intake, onIntakePaste: intakePaste,
       notify: showReply,
       onClearReply: () => showReply(''),
       seed,
       onSeedUsed: () => setSeed(''),
     })
   }

   /** 侧栏页面的纯展示部分:状态由 SidebarPage 喂进来(这样能脱离浏览器直接测)。 */
   function SidebarView({ state, mode, workTab, onMode, onWorkTab, page, seq, reply, err, run, onGo, onCaptureDone, onCaptureFail, onLink, onPromptCopied, onClearReply, notify, seed, onSeedUsed, bridge, onRetry, focus, onIntake, onIntakePaste, expanded, onToggleExpand }) {
     const sidebar = useSidebarBridge(bridge)
     const goTo = onGo
     const activeMode = (mode === 'work' || mode === 'prompts') ? 'work' : 'daily'
     const activeWorkTab = workTab === 'apikeys' ? 'apikeys' : 'prompts'
     const rootRef = useRef(null)
     const navRef = useRef(null)
     const [tabPill, setTabPill] = useState(null)
     const [wideByWidth, setWideByWidth] = useState(false)
     const isExpanded = expanded === true || (expanded === undefined && wideByWidth)

     useEffect(() => {
       const el = rootRef.current
       if (!el) return undefined
       const check = () => {
         try {
           const w = el.clientWidth || (typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect().width : 0)
           if (w > 0) setWideByWidth(w >= 720)
         } catch {}
       }
       check()
       if (typeof ResizeObserver === 'function') {
         try {
           const ro = new ResizeObserver(check)
           ro.observe(el)
           return () => ro.disconnect()
         } catch {}
       }
       if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
         window.addEventListener('resize', check)
         return () => window.removeEventListener('resize', check)
       }
       return undefined
     }, [!!state])

     useEffect(() => {
       const measure = () => {
         const nav = navRef.current
         if (!nav || typeof nav.querySelector !== 'function') return
         const active = nav.querySelector('.__dk_stab.on')
         if (!active) return
         const x = active.offsetLeft
         const w = active.offsetWidth
         if (w > 0) setTabPill((cur) => (cur && cur.x === x && cur.w === w ? cur : { x, w }))
       }
       measure()
       let rafId = 0
       if (typeof requestAnimationFrame === 'function') {
         rafId = requestAnimationFrame(measure)
       }
       const cleanups = []
       if (rafId && typeof cancelAnimationFrame === 'function') cleanups.push(() => cancelAnimationFrame(rafId))
       if (typeof ResizeObserver === 'function' && navRef.current) {
         try {
           const ro = new ResizeObserver(measure)
           ro.observe(navRef.current)
           cleanups.push(() => ro.disconnect())
         } catch {}
       }
       if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
         window.addEventListener('resize', measure)
         cleanups.push(() => window.removeEventListener('resize', measure))
       }
       return () => { for (const fn of cleanups) fn() }
     }, [page, activeMode, activeWorkTab, isExpanded, !!state])

     if (!state) {
       return h('div', { ref: rootRef, className: '__dk_sp' + (isExpanded ? ' __dk_sp--wide' : '') }, [
         h('div', { key: 'b', className: '__dk_spbody' }, err ? h(ErrorBar, { text: err, onRetry }) : h(LoadingSkeleton)),
       ])
     }

     const due = dueCount(state)
     const promptTotal = (state.prompts || []).length
     const promptCatCount = (state.promptCategories && state.promptCategories.categories ? state.promptCategories.categories.length : 0)
     const apiStats = state.apiKeyStats || { providers: (state.apiProviders || []).length, keys: 0 }
     const alerts = (state.alerts || []).filter(() => !(state.settings && state.settings.muted))
     const body = (() => {
       if (activeMode === 'work') {
         if (activeWorkTab === 'apikeys') return [h(ApiKeysPage, { key: 'ak', state, run, notify, focus, expanded: isExpanded, onToggleExpand })]
         return [h(PromptsPage, { key: 'pr', state, run, notify, focus, onCopied: onPromptCopied })]
       }
       // notify 由 SidebarPage 注入(这里没有自己的 showReply)
       if (page === 'home') return [h(CaptureBar, { key: 'cap', run, onDone: onCaptureDone, onFail: onCaptureFail, notify, seed, onSeedUsed: () => onSeedUsed() }), h(Home, { key: 'home', state, run, onLink, onGo: goTo, notify })]
       if (page === 'reminders') return [h(RemindersPage, { key: 'r', state, run, notify, focus })]
       if (page === 'notes') return [h(NotesPage, { key: 'n', state, run, notify, onGo: goTo, focus })]
       if (page === 'links') return [h(LinksPage, { key: 'w', state, run, notify, focus })]
       if (page === 'vault') return [h(VaultPage, { key: 'v', state, run, notify, focus })]
       return [h(Settings, { key: 's', state, run, sidebarReady: sidebar.ready })]
     })()
     // 顶部横排:日常 6 栏 / 工作 2 栏(跑图 | API 密钥)复用同一套弹性滑动指示器
     const tabs = activeMode === 'work'
       ? [
         h('button', {
           key: 'prompts', type: 'button',
           className: '__dk_stab' + (activeWorkTab === 'prompts' ? ' on' : ''),
           title: '跑图提示词预设工作台',
           onClick: () => (onWorkTab ? onWorkTab('prompts') : onGo && onGo('prompts')),
         }, [h(Ico, { key: 'i', name: 'sparkles', size: 15 }), h('span', { key: 'l' }, '跑图')]),
         h('button', {
           key: 'apikeys', type: 'button',
           className: '__dk_stab' + (activeWorkTab === 'apikeys' ? ' on' : ''),
           title: '多平台 Base URL 与 API Key 统一管理',
           onClick: () => (onWorkTab ? onWorkTab('apikeys') : onGo && onGo('apikeys')),
         }, [h(Ico, { key: 'i', name: 'key', size: 15 }), h('span', { key: 'l' }, 'API 密钥')]),
       ]
       : SIDEBAR_ORDER.map((id) => h('button', {
         key: id,
         className: '__dk_stab' + (page === id ? ' on' : ''),
         title: PANEL_LABELS[id],
         onClick: () => onGo(id),
       }, [h(Ico, { key: 'i', name: PANEL_ICONS[id], size: 16 }), h('span', { key: 'l' }, PANEL_LABELS[id])]))

     const subtitle = activeMode === 'work'
       ? (activeWorkTab === 'apikeys'
         ? (apiStats.providers ? apiStats.providers + ' 个平台 · ' + apiStats.keys + ' 条密钥' + (apiStats.active ? ' · ' + apiStats.active + ' 活跃' : '') : '统一管理大模型与生图 Base URL 及 API Key')
         : (promptTotal ? promptTotal + ' 条跑图预设 · ' + promptCatCount + ' 个分类' : '空白处 Ctrl+V 即可直接粘贴新建'))
       : (fmtDay(state.today) + (due ? ' · ' + due + ' 项待办' : ' · 暂无待办'))

     return h('div', { ref: rootRef, className: '__dk_sp' + (isExpanded ? ' __dk_sp--wide' : '') }, [
       h('div', { key: 'chrome', className: '__dk_spchrome' }, [
         h('div', { key: 'head', className: '__dk_sphead' }, [
           h('div', { key: 'tl', className: '__dk_sphead_l' }, [
             h('div', { key: 't', className: '__dk_sptitle' }, activeMode === 'work' ? '工作台' : '随手台'),
             h('div', { key: 'v', className: '__dk_note', title: activeMode === 'work' ? '桌面热键 Ctrl+Alt+P 直达工作台' : 'Ctrl/Cmd+Shift+K 也能直接跳到这里' }, subtitle),
           ]),
           h('div', { key: 'md', className: '__dk_modebar', 'data-mode': activeMode, role: 'tablist', 'aria-label': '工作模式切换' }, [
             h('span', { key: 'pill', className: '__dk_modepill', 'aria-hidden': 'true' }),
             h('button', {
               key: 'd', type: 'button', role: 'tab', 'aria-selected': activeMode === 'daily',
               className: '__dk_modebtn' + (activeMode === 'daily' ? ' on' : ''),
               onClick: () => (onMode ? onMode('daily', null) : onGo && onGo('home')),
             }, '日常'),
             h('button', {
               key: 'w', type: 'button', role: 'tab', 'aria-selected': activeMode === 'work',
               className: '__dk_modebtn' + (activeMode === 'work' ? ' on' : ''),
               title: '切换到工作台：跑图提示词与 API 密钥管理 (Ctrl+Alt+P)',
               onClick: () => (onMode ? onMode('work', { at: Date.now() }) : onGo && onGo('prompts')),
             }, '工作'),
           ]),
         ]),
         h('div', { key: 'nav', ref: navRef, className: '__dk_spnav', 'data-pill': tabPill ? '1' : '0' }, [
           h('span', {
             key: 'tp',
             className: '__dk_tabpill' + (tabPill ? ' __dk_tabpill--ready' : ''),
             'aria-hidden': 'true',
             style: tabPill ? { width: tabPill.w + 'px', transform: 'translate3d(' + tabPill.x + 'px,0,0)' } : undefined,
           }),
           ...tabs,
         ]),
       ]),
       h('div', {
         key: 'body', className: '__dk_spbody',
         onPaste: onIntakePaste ? (e) => {
           const src = clipboardImage(e.clipboardData)
           if (!src) return
           e.preventDefault()
           onIntakePaste(src)
         } : undefined,
         onDragOver: onIntake ? (e) => { if (filesFromDataTransfer(e.dataTransfer).length) e.preventDefault() } : undefined,
         onDrop: onIntake ? (e) => {
           const files = filesFromDataTransfer(e.dataTransfer)
           if (!files.length) return
           e.preventDefault()
           onIntake(files)
         } : undefined,
       }, [
         // 提醒主视觉在右下角提醒坞;这里只留一条紧凑状态条,不重复堆卡片
         h(AlertInline, { key: 'alerts', alerts, run, notify }),
         h(ReplyBar, { key: 'reply', reply, run, onClear: onClearReply, onSay: notify || null, onGo: goTo }),
         err ? h(ErrorBar, { key: 'err', text: err, onRetry }) : null,
         h('div', { key: 'view-' + activeMode + '-' + (activeMode === 'work' ? activeWorkTab : page), className: '__dk_page' }, h(SafePage, null, body)),
       ]),
     ])
   }

   /**
    * 设置 → 插件 里的入口卡片(plugins.bundle.config / plugins.row.config)。
    * 为什么要有:随手台的主入口是侧栏标签页,不装侧栏插件时是右下角浮标 ——
    * 两种都藏在「界面」里,而人找设置第一反应是「设置 → 插件」。这里放一张真正的
    * 控制面板:版本、当前存量、三个开关、备份,和「打开随手台」。
    */
   /** 左侧栏 / 右侧栏统一使用的极简圆角卡片图标(兼容 { size } 与纯数字参数)。 */
   function DeskKitNavIcon(props) {
     const size = typeof props === 'number' ? props : ((props && props.size) || 18)
     return h('svg', {
       width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
       stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
       'aria-hidden': 'true',
     }, [
       h('rect', { key: 'r', x: 4, y: 4, width: 16, height: 16, rx: 4.5 }),
       h('path', { key: 'l1', d: 'M8.5 9.8h7' }),
       h('path', { key: 'l2', d: 'M8.5 14.2h4.2' }),
       h('circle', { key: 'dot', cx: 15.6, cy: 14.2, r: 0.9, fill: 'currentColor', stroke: 'none' }),
     ])
   }

   function PluginCard({ view, onOpen }) {
     const [state, setState] = useState(null)
     const [err, setErr] = useState('')
     const [busy, setBusy] = useState(false)
     useEffect(() => {
       let alive = true
       apiGet().then((st) => { if (alive && st) setState(st) }).catch((e) => { if (alive) setErr(String((e && e.message) || e)) })
       return () => { alive = false }
     }, [])
     const set = async (patch) => {
       setBusy(true)
       try {
         const body = await apiPost('settings.update', patch)
         if (body && body.state) setState(body.state)
       } catch (e) { setErr(String((e && e.message) || e)) } finally { setBusy(false) }
     }
     const open = () => {
       try {
         if (typeof onOpen === 'function' && onOpen()) return
         requestOpen()
       } catch (e) { setErr('叫不醒面板:' + String((e && e.message) || e)) }
     }
     const backup = async () => {
       try {
         const r = await fetch(API + '/export', { headers: HEAD })
         const data = await r.json()
         const blob = new Blob([JSON.stringify(data.backup, null, 2)], { type: 'application/json' })
         const a = document.createElement('a')
         a.href = URL.createObjectURL(blob)
         a.download = 'desk-kit-backup-' + new Date().toISOString().slice(0, 10) + '.json'
         a.click()
         setTimeout(() => URL.revokeObjectURL(a.href), 5000)
       } catch (e) { setErr('导出失败:' + String((e && e.message) || e)) }
     }
     if (view === 'summary') {
       const c = state
       return h('span', { className: '__dk_hint' }, c
         ? [c.reminderCounts.active + ' 条提醒 · ' + c.noteCounts.active + ' 张便签 · ' + c.linkCounts.active + ' 个网页 · ' + (c.secrets || []).length + ' 条凭据'].join('')
         : '提醒 · 便签 · 网页 · 保险库')
     }
     const s2 = state || {}
     const settings = s2.settings || {}
     const counts = [
       ['提醒', (s2.reminderCounts || {}).active || 0],
       ['便签', (s2.noteCounts || {}).active || 0],
       ['网页', (s2.linkCounts || {}).active || 0],
       ['凭据', (s2.secrets || []).length],
     ]
     return h('div', { className: '__dk_card' }, [
       h('div', { key: 'h', className: '__dk_cardtop' }, [
         h('span', { key: 'v', className: '__dk_cardtitle' }, '随手台'),
         h('span', { key: 'ver', className: '__dk_hint' }, 'v' + VERSION),
       ]),
       h('div', { key: 'c', className: '__dk_cardcounts' }, counts.map(([label, n]) =>
         h('span', { key: label, className: '__dk_cardcount' }, [h('b', { key: 'n' }, String(n)), h('span', { key: 'l' }, label)]))),
       h('div', { key: 'sw', className: '__dk_cardrows' }, [
         h('div', { key: 's0', className: '__dk_cardrow' }, [
           h('span', { key: 'l' }, '桌面独立悬浮球'),
           h('button', { key: 'b', className: '__dk_switch' + (settings.desktopBall !== false ? ' on' : ''), disabled: busy, title: '常驻系统桌面,Alt+K / Alt+P 随时唤起', onClick: () => set({ desktopBall: settings.desktopBall === false }) }),
         ]),
         h('div', { key: 's1', className: '__dk_cardrow' }, [
           h('span', { key: 'l' }, '到点提示音'),
           h('button', { key: 'b', className: '__dk_switch' + (settings.sound !== false ? ' on' : ''), disabled: busy, title: '到点了响一声', onClick: () => set({ sound: settings.sound === false }) }),
         ]),
         h('div', { key: 's2', className: '__dk_cardrow' }, [
           h('span', { key: 'l' }, '网页用网站图标'),
           h('button', { key: 'b', className: '__dk_switch' + (settings.linkFavicons ? ' on' : ''), disabled: busy, title: '会联网去 icons.duckduckgo.com 取', onClick: () => set({ linkFavicons: !settings.linkFavicons }) }),
         ]),
       ]),
       h('div', { key: 'a', className: '__dk_frow' }, [
         h('button', { key: 'o', className: '__dk_btn p', onClick: open }, '打开随手台'),
         h('button', { key: 'b', className: '__dk_btn', onClick: backup }, [h(Ico, { key: 'i', name: 'download', size: 14 }), ' 备份']),
       ]),
       h('div', { key: 'k', className: '__dk_hint __dk_cardkbd' }, '入口:左侧栏「随手台」 · 右侧栏标签页 · 会话顶栏图标 · 桌面悬浮球(Ctrl+Alt+K) · Ctrl/Cmd+Shift+K · /desk-kit'),
       err ? h('div', { key: 'e', className: '__dk_err' }, err) : null,
     ])
   }

   const inject = ['slots']

   /**
    * 挂到 dsh-better-sidebar 的「侧边栏标签页」(软依赖):
    *   装了 —— 标签页是主入口,浮标默认让位;
    *   没装 —— sidebarReady=false,浮标自动兜底,不至于没有入口。
    * 服务可能比本插件晚就绪(装插件顺序 / HMR 都不定),所以监听 internal/service 再对一次。
    */
   function mountSidebarTab(ctx, bridge) {
     let current = null
     const release = () => {
       if (current) { try { current.dispose() } catch (error) { /* 已经卸载过 */ } }
       current = null
       bridge.write({ ready: false, open: null })
     }
     const reconcile = () => {
       const service = ctx.get && ctx.get('betterSidebar')
       if (current && current.service === service) return
       release()
       if (!service || typeof service.registerTab !== 'function') return
       let disposeTab = null
       try {
         disposeTab = service.registerTab({
           id: 'desk-kit:main',
           title: () => '随手台',
           description: () => '定时提醒 · 随手便签 · 加密保险库',
           icon: (size) => h(SidebarIcon, { size: size || 16 }),
           order: 40,
           single: true,
           component: (props) => h(SidebarPage, { visible: !!(props && props.visible), bridge }),
         })
       } catch (error) {
         disposeTab = null
       }
       if (typeof disposeTab !== 'function') return
       current = { service, dispose: disposeTab }
       bridge.write({
         ready: true,
         open: () => {
           try {
             // DSH 0.3.0 空白新会话没有右侧栏会话实例,此时交回浮层面板兜底,绝不吞掉点击
             if (typeof service.getSnapshot === 'function') {
               const snap = service.getSnapshot()
               if (snap && !snap.sessionId) return false
             }
             service.openTab({ type: 'desk-kit:main', title: '随手台', reveal: true })
             return true
           } catch (error) { return false }
         },
       })
     }
     reconcile()
     let off = null
     try {
       if (typeof ctx.on === 'function') off = ctx.on('internal/service', (name) => { if (name === 'betterSidebar') reconcile() })
     } catch (error) { /* 老宿主没有服务事件 */ }
     return () => {
       try { if (typeof off === 'function') off() } catch (error) { /* 取消失败不影响卸载 */ }
       release()
     }
   }

   /**
    * 挂到 DSH 0.4.0+ 原生右侧栏(sidebarRightTabs / sidebarRight):
    *   优先以原生扩展标签页形态驻留会话右侧栏,并在右侧栏起始页提供卡片入口;
    *   旧版宿主没有 sidebarRightTabs 服务时静默跳过,自动兼容 betterSidebar 与浮层兜底。
    */
   const NATIVE_RIGHT_TAB_ID = 'dsh-desk-kit-sidebar'
   const NATIVE_RIGHT_TAB_KIND = 'desk-kit'
   const LEFT_PANEL_ID = 'dsh-desk-kit'

   function mountNativeRightSidebar(ctx, bridge) {
     if (!ctx || typeof ctx.inject !== 'function' || !ctx.slots) return () => {}
     let alive = true
     let cleanup = null
     const release = () => {
       if (cleanup) {
         try { cleanup() } catch {}
         cleanup = null
       }
     }
     try {
       ctx.inject(['sidebarRightTabs'], (sctx) => {
         if (!alive) return
         const tabs = (sctx && sctx.sidebarRightTabs) || (typeof sctx.get === 'function' && sctx.get('sidebarRightTabs'))
         if (!tabs || typeof tabs.register !== 'function') return
         const reg = () => {
           const disposeType = tabs.register({
             id: NATIVE_RIGHT_TAB_ID,
             kind: NATIVE_RIGHT_TAB_KIND,
             priority: 'extension',
             title: () => '随手台',
             guide: [{
               id: 'desk-kit',
               commandId: 'desk-kit.sidebar',
               order: 25,
               title: () => '随手台',
               description: () => '定时提醒、随手便签、网页收藏、保险库与跑图工作台',
               icon: DeskKitNavIcon,
             }],
           })
           const disposeBody = ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
             { name: 'sidebar.right.pane.tab', key: NATIVE_RIGHT_TAB_ID },
             () => h(SidebarPage, { visible: true, bridge }),
           ))
           const disposeTitle = ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
             { name: 'sidebar.right.pane.tab.title', key: NATIVE_RIGHT_TAB_ID },
             () => h('span', { className: '__dk_srtabtitle' }, [
               h(DeskKitNavIcon, { key: 'i', size: 14 }),
               h('span', { key: 't' }, '随手台'),
             ]),
           ))
           bridge.write({
             ready: true,
             open: () => {
               try {
                 const right = (typeof sctx.get === 'function' && sctx.get('sidebarRight')) || sctx.sidebarRight
                 if (right && typeof right.openTab === 'function') {
                   const ok = right.openTab(NATIVE_RIGHT_TAB_KIND, { revealIfOpened: true })
                   if (ok !== false) return true
                 }
               } catch {}
               try {
                 const layout = ctx.get && ctx.get('layout')
                 if (layout && typeof layout.selectPanel === 'function') {
                   layout.selectPanel(LEFT_PANEL_ID)
                   return true
                 }
               } catch {}
               return false
             },
           })
           return () => {
             try { if (typeof disposeTitle === 'function') disposeTitle() } catch {}
             try { if (typeof disposeBody === 'function') disposeBody() } catch {}
             try { if (typeof disposeType === 'function') disposeType() } catch {}
           }
         }
         if (typeof sctx.effect === 'function') {
           sctx.effect(() => {
             cleanup = reg()
             return () => release()
           }, 'desk-kit: native right sidebar tab')
         } else {
           cleanup = reg()
         }
       })
     } catch {}
     return () => { alive = false; release() }
   }

   function apply(ctx) {
     // 样式也归插件生命周期所有:dispose 时摘掉,重建时用最新 CSS 重新挂
     if (!ctx) { injectCss(); return }
     try {
       if (typeof ctx.effect === 'function') ctx.effect(() => injectCss(), 'desk-kit: styles')
       else injectCss()
     } catch (error) { /* 没有 effect 的老宿主:样式照挂,只是不回收 */ }
     // 每次 apply 一个桥:侧栏服务是否就绪、怎么把它叫到前面,都在这里
     const bridge = createSidebarBridge()
     // 挂旧版 betterSidebar 侧栏标签页(DSH 0.2.x/0.3.x)
     try {
       if (typeof ctx.effect === 'function') ctx.effect(() => mountSidebarTab(ctx, bridge))
       else mountSidebarTab(ctx, bridge)
     } catch (error) { /* 侧栏服务异常不能拖垮插件 */ }
     // 挂 DSH 0.4.0+ 原生右侧栏标签页(sidebarRightTabs)
     try {
       if (typeof ctx.effect === 'function') ctx.effect(() => mountNativeRightSidebar(ctx, bridge))
       else mountNativeRightSidebar(ctx, bridge)
     } catch (error) { /* 老宿主没有 sidebarRightTabs */ }
     // 侧门统一走这条事件:优先把侧栏标签页叫到前面,成功时标记 defaultPrevented;无右侧栏时由浮层面板兜底。
     // 监听归插件所有 —— dispose 时必须摘掉,否则重建插件会叠出多个监听。
     try {
       const onOpen = (e) => {
         const open = bridge.read().open
         if (typeof open === 'function' && open()) {
           if (e && typeof e.preventDefault === 'function') e.preventDefault()
         }
       }
       if (typeof ctx.effect === 'function') {
         ctx.effect(() => {
           window.addEventListener(OPEN_EVENT, onOpen)
           return () => window.removeEventListener(OPEN_EVENT, onOpen)
         }, 'desk-kit: side-door listener')
       } else {
         window.addEventListener(OPEN_EVENT, onOpen)
       }
     } catch (error) { /* 没有 window(非浏览器环境)就算了 */ }
     if (!ctx.slots) { try { handleDeepLink() } catch (error) { /* 深链失败不能拖垮插件 */ } return }
     // 左侧主导航栏独立入口(DSH 0.3/0.4 通用):与插件/免费搜索/技能中心并排,点开即进入完整随手台工作页
     try {
       ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
         { name: 'sidebar.panellist', id: LEFT_PANEL_ID, order: 35, label: () => '随手台' },
         DeskKitNavIcon,
       ))
     } catch { /* 老宿主没有 sidebar.panellist */ }
     try {
       ctx.slots.inject('main', () => ctx.slots.register(
         { name: 'main', key: LEFT_PANEL_ID },
         () => h('div', { className: '__dk_mainpage' }, h(SidebarPage, { visible: true, bridge })),
       ))
     } catch { /* 老宿主没有 main 槽位 */ }
     ctx.slots.inject('shell.overlay', () => ctx.slots.register(
       { name: 'shell.overlay', id: 'desk-kit-panel', order: 90, registrant: 'dsh-desk-kit' },
       () => h(Root, { bridge }),
     ))
     // 侧门 1:会话顶栏工具区(紧邻底部工作台与刷新按钮,符合 DSH 0.3.0/0.4.0 顶栏工具条布局)。
     // 老宿主没有这个槽时会 throw —— 顶栏图标没了不影响浮标照常用。
     try {
       ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register(
         { name: 'conversation.session.header.utilities', id: 'desk-kit-header', order: 24, label: () => '随手台', registrant: 'dsh-desk-kit' },
         () => h(HeaderButton),
       ))
     } catch { /* 宿主没这个槽位:只保留浮标 */ }
     // 空白新会话页顶栏兜底入口(进入真实会话后自动隐藏,避免与右侧工具栏重复)
     try {
       ctx.slots.inject('conversation.header.leading', () => ctx.slots.register(
         { name: 'conversation.header.leading', id: 'desk-kit-header:blank', order: 24, label: () => '随手台', registrant: 'dsh-desk-kit' },
         BlankHeaderButton,
       ))
     } catch { /* 老宿主没有此槽位:忽略 */ }
     // 侧门 3:设置 → 插件 里的卡片。包页(bundle)和组件行(row)两个座位都占:
     // 宿主版本不同,能渲染出的那个不一样。
     const openFromSettings = () => {
       try {
         const layout = ctx.get && ctx.get('layout')
         if (layout && typeof layout.selectPanel === 'function') {
           layout.selectPanel(LEFT_PANEL_ID)
           return true
         }
       } catch {}
       return false
     }
     for (const [slot, key] of [['plugins.bundle.config', 'dsh-desk-kit'], ['plugins.row.config', 'dsh-desk-kit#dsh-desk-kit']]) {
       try {
         ctx.slots.inject(slot, () => ctx.slots.register(
           { name: slot, key },   // 不声明 locale:卡片里没有需要翻译的文案
           (props) => h(PluginCard, { view: props && props.view, onOpen: openFromSettings }),
         ))
       } catch (error) { /* 宿主没有这个槽位:少一个入口,不影响主流程 */ }
     }
     // 侧门 4:斜杠命令 /desk-kit。手不用离开输入框。
     try {
       const commandUi = ctx.get && ctx.get('commandUi')
       const register = (command, name) => command.register({
         name,
         description: () => '打开随手台 / Open Desk Kit',
         available: () => true,
         ui: { kind: 'action', run: () => { try { requestOpen() } catch (e) { /* 面板不在也就算了 */ } } },
       })
       if (commandUi && typeof commandUi.register === 'function') {
         const off = register(commandUi, 'desk-kit')
         if (typeof ctx.effect === 'function' && typeof off === 'function') ctx.effect(() => off, 'desk-kit: slash command')
         // 中文命令名不是所有宿主都收,单独试,失败不影响上面的
         try {
           const offZh = register(commandUi, '随手台')
           if (typeof ctx.effect === 'function' && typeof offZh === 'function') ctx.effect(() => offZh, 'desk-kit: 中文命令')
         } catch (error) { /* 只认英文命令名 */ }
       }
     } catch (error) { /* 老宿主没有 commandUi */ }
     // 侧门 2:快捷键 Ctrl/Cmd+Shift+K。没有 shortcuts 服务时静默跳过。
     try {
       const shortcuts = ctx.get && ctx.get('shortcuts')
       if (shortcuts && typeof shortcuts.register === 'function') {
         const binding = { code: 'KeyK', modifiers: ['primary', 'shift'] }
         const defaults = Object.fromEntries(['desktop:macos', 'desktop:windows', 'desktop:linux'].map((p) => [p, binding]))
         shortcuts.register({
           id: 'desk-kit.open', label: () => '打开随手台', aliases: [], defaults,
           regions: ['page'], modals: [],
           resolve: () => ({ status: 'handled', run: requestOpen }),
         })
       }
     } catch { /* 键位被占用/不在白名单:不注册 */ }
     // 手机主屏快捷方式:?dk=capture 直接进首页输入框
     try { handleDeepLink() } catch (error) { /* 深链失败不能拖垮插件 */ }
   }

   exports.apply = apply
   exports.inject = inject
   exports.__test = {
     Root, TabBar, Home, RemindersPage, NotesPage, VaultPage, PromptsPage, ApiKeysPage, parseBulkApiInputClient, parseMultiProviderBulkClient, buildConfigSnippetClient, classifyModelKindClient, Settings, ModelPicker, CraftSelect, InlineConfirmBtn, LoadingSkeleton, isImeComposing, SafePage, CaptureBar, captureToast, previewCaptureKind, HeaderButton, BlankHeaderButton,
     extractPromptVarsClient, renderPromptClient, inferPromptTitleClient, PROMPT_EVENT,
     Ico, PATHS, weekText, fmtClock, reminderMeta, CSS, ReplyBar, LEAD_PRESETS, ReminderForm, CYCLE, todayISO, alertHead,
     checkinLinks,
     SidebarPage, SidebarView, SidebarIcon, DeskKitNavIcon, floatEnabled, PANEL_LABELS, PANEL_ICONS, SIDEBAR_ORDER, ORDER,
     LinksPage, LinkTile, linkInitial, linkHue, linkHost, MoveChips, ReplyMove, MOVE_TARGETS, PluginCard,
     FileChip, FileGrid, Lightbox, isImage, fmtSize, extOf, filesFromDataTransfer, shotName, pickFileName,
     clipboardImage, fileFromDataUrl, uploadFromUrl, LOCAL_PASTE_TIP,
     CleanupCard, daysText, ImportRow,
     AlertDock, AlertCard, AlertInline, DOCK_MAX, DOCK_ROTATE_MS, dockSlice, fmtDay, alertMeta,
     clampFab, snapFab, defaultFab, viewport, FAB_SIZE, FAB_PAD, LEVELS, dueCount, requestOpen, OPEN_EVENT,
     layoutPanel, fabRectOf, originOf, toLocal, nudgeIntoView,
     playChime, SOUND, useAlertSound, injectCss, apiGet, apiPost, apiGetOrLast, ErrorBar, writeOk, highlight,
     searchVariants, searchMatch, searchSnapshot, SEARCH_ALIASES, CAPTURE_EVENT, handleDeepLink,
     openInNewTab, openMany,
   }
   return module.exports
 },
})