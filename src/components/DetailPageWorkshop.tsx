import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Crosshair,
  Download,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  MousePointer2,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
  SquareDashed,
  Sun,
  Type,
  X,
  Zap,
} from 'lucide-react';
import {
  CONTENT_LANGUAGE_SPECS,
  DETAIL_FONT_PRESET_ORDER,
  DETAIL_FONT_PRESETS,
  STUDIO_LIGHTING_PRESETS,
  type ContentLanguageCode,
  type DetailCreativeConcept,
  type DetailFontPreset,
  type DetailIntakeField,
  type DetailPagePhotoSlot,
  type DetailPageProjectState,
  type DetailPageSectionBlock,
  type DetailPinpointTarget,
  type StudioLightingPreset,
} from '../types/document';
import { useStudioStore } from '../store/studioStore';
import { rewriteLocalFontUrlsForSrcDoc } from '../services/detailFonts';
import { toAbsoluteLocalMediaUrl } from '../services/localMediaUrl';

export interface DetailStreamProgress {
  active: boolean;
  stage: 'idle' | 'plan' | 'photos' | 'html' | 'done' | 'error';
  stageLabel: string;
  progress: number;
  logs: Array<{ time: string; text: string }>;
  liveHtml: string;
  liveGlobalCss: string;
  livePhotos: DetailPagePhotoSlot[];
  liveSections: DetailPageSectionBlock[];
  liveCreativeConcept?: DetailCreativeConcept | null;
  buildingSectionId?: string | null;
}

type DetailInteractMode = 'pick' | 'marquee';

interface DetailPageWorkshopProps {
  productName: string;
  brandDnaName?: string;
  hasProductBrief: boolean;
  hasReusableMainPhotos: boolean;
  lightingPreset: StudioLightingPreset;
  onChangeLightingPreset: (preset: StudioLightingPreset) => void;
  fontPreset: DetailFontPreset;
  onChangeFontPreset: (preset: DetailFontPreset) => void;
  detailPage: DetailPageProjectState | null;
  streamState: DetailStreamProgress;
  selectedTarget: DetailPinpointTarget | null;
  editingSectionId: string | null;
  reshootingSlotKey: DetailPagePhotoSlot['slotKey'] | null;
  exportingMode: 'long' | 'slices' | null;
  onSelectTargetForAgent: (
    target: DetailPinpointTarget | null,
    options?: { focusAgentInput?: boolean },
  ) => void;
  onDirectEditSectionText: (
    sectionId: string,
    elementPath: string,
    nextText: string,
  ) => void;
  onQuickSendTargetEdit: (target: DetailPinpointTarget, instruction: string) => Promise<void>;
  onTriggerAgentIntake: () => void;
  onStartGenerate: (options: {
    reuseMainPhotos: boolean;
    userInstruction?: string;
    intakeFields?: DetailIntakeField[];
  }) => Promise<void>;
  onUpdateHtmlManual: (nextHtml: string) => void;
  onReshootPhotoSlot: (slotKey: DetailPagePhotoSlot['slotKey'], instruction?: string) => Promise<void>;
  onReplacePhotoSlotLocal: (slotKey: DetailPagePhotoSlot['slotKey'], file: File) => Promise<void>;
  onExportPng: (mode: 'long' | 'slices') => Promise<void>;
  onBackToSuiteGrid?: () => void;
}

const LIGHTING_ORDER: StudioLightingPreset[] = [
  'natural_raking',
  'luxury_softbox',
  'sunlit_dappled',
  'crisp_editorial',
];

const MODULE_PREVIEW_CARDS = [
  { id: '01', title: '满幅 KV 封面海报', desc: '全出血商业大片 + 竖排衬线副标 + 价格印章' },
  { id: '02', title: '深色撞色卖点主张', desc: '电影级明暗对比节奏 + 三大必买核心理由' },
  { id: '03', title: '工艺解剖引线标注', desc: '120mm 微距 + 真实浮层圆点引线直指材质' },
  { id: '04', title: '不对称杂志穿搭屏', desc: '锁定实拍佩戴比例 + 68/32 杂志感场景拼版' },
  { id: '05', title: '工程双箭头尺寸标尺', desc: '接入商家反向实测参数 + 标尺线与极简参数墙' },
  { id: '06', title: '满幅礼盒印章背书', desc: '开箱礼赠大片 + 三重售后保障与传统方印' },
];

/**
 * Deterministic structural DOM text patcher:
 * Updates ONLY the exact node at `elementPath` inside `<section>` while keeping all
 * `{{PHOTO_HERO}}`..`{{PHOTO_GIFT}}` placeholders and layout styles 100% intact!
 */
export function applyInlineTextPatchToSectionHtml(
  sectionHtml: string,
  elementPath: string,
  nextText: string,
): string | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(sectionHtml, 'text/html');
    const sec = doc.body.querySelector('section') || doc.body.firstElementChild;
    if (!sec) return null;
    const indices = elementPath
      .split('.')
      .filter((s) => s.length > 0)
      .map((s) => Number(s));
    let node: Element | null = sec;
    for (const idx of indices) {
      if (!node || !Number.isInteger(idx) || idx < 0 || idx >= node.children.length) {
        return null;
      }
      node = node.children[idx] ?? null;
    }
    if (!node) return null;
    node.textContent = nextText;
    return sec.outerHTML;
  } catch {
    return null;
  }
}

/**
 * Builds the interactive iframe HTML for a single 750px poster section.
 * Includes:
 * - Zero-lag wheel forwarding so vertical scrolling over the poster is 100% silky-smooth!
 * - Element-level hover inspector + click-to-select pinpoint highlighting
 * - Native double-click (or toolbar button) inline contentEditable text editing
 * - Marquee box element intersection query for drag-to-select regions
 */
function hydrateInteractiveSectionHtml(
  sectionHtml: string,
  globalCss: string,
  photos: DetailPagePhotoSlot[],
  sectionId: string,
  sectionTitleZh: string,
): string {
  let body = sectionHtml;
  for (const p of photos) {
    if (p.imageUrl) {
      body = body.split(`{{${p.slotKey}}}`).join(toAbsoluteLocalMediaUrl(p.imageUrl));
    }
  }
  const resolvedCss = rewriteLocalFontUrlsForSrcDoc(globalCss);
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<style>
${resolvedCss}
html, body { width: 750px; margin: 0; padding: 0; overflow: hidden; user-select: none; }
[data-lumina-hover="1"] {
  outline: 2px dashed rgba(184, 149, 90, 0.92) !important;
  outline-offset: 2px !important;
  cursor: pointer !important;
}
[data-lumina-selected="1"] {
  outline: 3px solid #c49a5a !important;
  outline-offset: 3px !important;
  box-shadow: 0 0 0 6px rgba(196, 154, 90, 0.24) !important;
}
[data-lumina-editing="1"] {
  outline: 3px solid #f59e0b !important;
  outline-offset: 4px !important;
  background: rgba(24, 24, 27, 0.72) !important;
  color: #fff !important;
  border-radius: 6px !important;
  cursor: text !important;
  user-select: text !important;
  -webkit-user-select: text !important;
}
#__lumina_hover_tag {
  position: fixed;
  z-index: 99999;
  pointer-events: none;
  display: none;
  background: rgba(24, 24, 27, 0.92);
  color: #f4e2be;
  font-family: "PingFang SC", -apple-system, sans-serif;
  font-size: 15px;
  font-weight: 600;
  padding: 5px 12px;
  border-radius: 999px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
  white-space: nowrap;
  letter-spacing: 0.5px;
}
</style>
</head>
<body>
${body}
<div id="__lumina_hover_tag"></div>
<script>
(function(){
  var SEC_ID = ${JSON.stringify(sectionId)};
  var SEC_TITLE = ${JSON.stringify(sectionTitleZh)};
  var hoverTag = document.getElementById('__lumina_hover_tag');
  var hoveredEl = null;
  var selectedEl = null;
  var editingEl = null;
  var editingOrigText = '';

  function getRootSection(){
    return document.body.querySelector('section') || document.body.firstElementChild;
  }

  function reportHeight(){
    try {
      var sec = getRootSection();
      var h = (sec && sec.scrollHeight) || document.body.scrollHeight || 640;
      parent.postMessage({ type: 'lumina-sec-h', id: SEC_ID, height: h }, '*');
    } catch(e){}
  }
  window.addEventListener('load', reportHeight);
  setTimeout(reportHeight, 60);
  setTimeout(reportHeight, 320);
  if (typeof ResizeObserver !== 'undefined') {
    var rs = getRootSection();
    if (rs) new ResizeObserver(reportHeight).observe(rs);
  }

  /* Forward wheel/trackpad scroll cleanly to outer container so vertical gliding NEVER gets trapped! */
  window.addEventListener('wheel', function(e){
    e.preventDefault();
    parent.postMessage({
      type: 'lumina-sec-wheel',
      deltaY: e.deltaY,
      deltaX: e.deltaX
    }, '*');
  }, { passive: false });

  function getElementPath(el){
    var root = getRootSection();
    if (!root || !el || el === root) return '';
    var parts = [];
    var cur = el;
    while (cur && cur !== root && cur.parentElement) {
      var idx = Array.prototype.indexOf.call(cur.parentElement.children, cur);
      if (idx < 0) break;
      parts.unshift(String(idx));
      cur = cur.parentElement;
    }
    return parts.join('.');
  }

  function resolveByPath(path){
    var root = getRootSection();
    if (!root || !path) return null;
    var parts = String(path).split('.').filter(Boolean);
    var cur = root;
    for (var i = 0; i < parts.length; i++) {
      var idx = Number(parts[i]);
      if (!cur || !cur.children || idx < 0 || idx >= cur.children.length) return null;
      cur = cur.children[idx];
    }
    return cur;
  }

  function inferRoleZh(el){
    if (!el) return '模块元素';
    var tag = (el.tagName || '').toLowerCase();
    var cls = typeof el.className === 'string' ? el.className : '';
    if (tag === 'img') return '本屏商业底图';
    if (cls.indexOf('dp-hero-title') >= 0 || tag === 'h1') return '封面大标题';
    if (cls.indexOf('dp-hero-sub') >= 0) return '封面副标题';
    if (cls.indexOf('dp-hero-tag') >= 0) return '卖点标签';
    if (cls.indexOf('dp-hero-vert') >= 0 || cls.indexOf('dp-look-vert') >= 0 || cls.indexOf('v-rl') >= 0) return '竖排诗意文案';
    if (cls.indexOf('dp-masthead') >= 0) return '品牌眉标';
    if (cls.indexOf('dp-price-stamp') >= 0 || (el.closest && el.closest('.dp-price-stamp'))) return '价格铭牌';
    if (cls.indexOf('dp-seal') >= 0) return '品牌印章';
    if (cls.indexOf('dp-kicker') >= 0) return '栏目导语签';
    if (cls.indexOf('dp-hero-edition') >= 0) return '系列角标';
    if (cls.indexOf('dp-man-title') >= 0 || cls.indexOf('dp-h2') >= 0 || cls.indexOf('dp-gift-title') >= 0 || tag === 'h2') return '板块主标题';
    if (cls.indexOf('dp-man-quote') >= 0 || cls.indexOf('dp-lead') >= 0 || cls.indexOf('dp-gift-sub') >= 0 || cls.indexOf('dp-look-note') >= 0 || cls.indexOf('dp-look-story-top') >= 0) return '叙事正文';
    if (cls.indexOf('dp-val-row') >= 0 || cls.indexOf('dp-val-card') >= 0 || (el.closest && (el.closest('.dp-val-row') || el.closest('.dp-val-card')) && tag === 'h3')) return '核心卖点';
    if (cls.indexOf('dp-val-badge') >= 0) return '卖点角标';
    if (cls.indexOf('dp-pin') >= 0 || cls.indexOf('dp-anatomy-item') >= 0 || (el.closest && (el.closest('.dp-pin-card') || el.closest('.dp-anatomy-item')))) return '工艺拆解项';
    if (cls.indexOf('dp-look-caption-pill') >= 0) return '佩戴氛围金句';
    if (cls.indexOf('dp-ruler-pill') >= 0) return '尺寸标尺文字';
    if (cls.indexOf('dp-ruler-note') >= 0) return '误差说明文字';
    if (cls.indexOf('dp-spec-cell') >= 0 || (el.closest && el.closest('.dp-spec-cell'))) return '商品规格参数';
    if (cls.indexOf('dp-craft-cell') >= 0 || (el.closest && el.closest('.dp-craft-cell'))) return '材质工艺参数';
    if (cls.indexOf('dp-occ-item') >= 0 || (el.closest && el.closest('.dp-occ-item'))) return '穿搭场景卡片';
    if (cls.indexOf('dp-trust-cell') >= 0 || (el.closest && el.closest('.dp-trust-cell'))) return '售后保障项';
    if (cls.indexOf('dp-care-strip') >= 0) return '保养说明栏';
    if (cls.indexOf('dp-colophon') >= 0) return '底部品牌落款';
    if (tag === 'h3' || tag === 'strong') return '加粗标题';
    if (tag === 'p' || tag === 'span' || tag === 'small') return '文案文字';
    return '页面区块';
  }

  function isLeafTextEditable(el){
    if (!el) return false;
    var tag = (el.tagName || '').toLowerCase();
    if (tag === 'img' || tag === 'svg' || tag === 'hr' || tag === 'section' || tag === 'style' || tag === 'script') return false;
    if (el.querySelector && el.querySelector('img')) return false;
    // Allow leaf elements (no child elements) that hold non-empty text
    if (el.children.length === 0 && (el.textContent || '').trim().length > 0) return true;
    return false;
  }

  function pickSemanticTarget(raw){
    var root = getRootSection();
    if (!raw || !root || raw === document.body || raw === document.documentElement || raw === hoverTag) return null;
    if (raw === root) return null;
    var cur = raw;
    // Skip purely decorative hairline rules/dots/watermarks
    while (cur && cur !== root) {
      var cls = typeof cur.className === 'string' ? cur.className : '';
      if (cls.indexOf('dp-hero-rule') >= 0 || cls.indexOf('dp-pin-dot') >= 0 || cls.indexOf('dp-pin-line') >= 0 || cls.indexOf('dp-ruler-line') >= 0 || cls.indexOf('dp-watermark') >= 0) {
        cur = cur.parentElement;
        continue;
      }
      var tag = (cur.tagName || '').toLowerCase();
      if (tag === 'img' || isLeafTextEditable(cur)) return cur;
      if (
        cls.indexOf('dp-price-stamp') >= 0 ||
        cls.indexOf('dp-pin-card') >= 0 ||
        cls.indexOf('dp-val-row') >= 0 ||
        cls.indexOf('dp-spec-cell') >= 0 ||
        cls.indexOf('dp-craft-cell') >= 0 ||
        cls.indexOf('dp-occ-item') >= 0 ||
        cls.indexOf('dp-trust-cell') >= 0 ||
        cls.indexOf('dp-seal') >= 0 ||
        cls.indexOf('dp-care-strip') >= 0
      ) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function cleanOuterHtmlSnippet(el){
    try {
      var clone = el.cloneNode(true);
      if (clone.removeAttribute) {
        clone.removeAttribute('data-lumina-hover');
        clone.removeAttribute('data-lumina-selected');
        clone.removeAttribute('data-lumina-editing');
        clone.removeAttribute('contenteditable');
      }
      var imgs = clone.tagName === 'IMG' ? [clone] : Array.prototype.slice.call(clone.querySelectorAll ? clone.querySelectorAll('img') : []);
      imgs.forEach(function(img){
        var src = img.getAttribute('src') || '';
        if (src.indexOf('data:image/') === 0) {
          img.setAttribute('src', '[SECTION_PHOTO]');
        }
      });
      var html = clone.outerHTML || '';
      return html.length > 600 ? html.slice(0, 600) + '...' : html;
    } catch(e){
      return '';
    }
  }

  function buildTargetPayload(el){
    var root = getRootSection();
    var rootRect = root.getBoundingClientRect();
    var rect = el.getBoundingClientRect();
    var rw = Math.max(1, rootRect.width);
    var rh = Math.max(1, rootRect.height);
    var text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    return {
      mode: 'element',
      sectionId: SEC_ID,
      sectionTitleZh: SEC_TITLE,
      elementPath: getElementPath(el),
      elementTag: (el.tagName || '').toLowerCase(),
      elementRoleZh: inferRoleZh(el),
      elementText: text.slice(0, 80),
      elementOuterHtml: cleanOuterHtmlSnippet(el),
      isTextEditable: isLeafTextEditable(el),
      isImage: (el.tagName || '').toLowerCase() === 'img',
      boxPct: {
        x: Math.max(0, Math.min(100, Number((((rect.left - rootRect.left) / rw) * 100).toFixed(2)))),
        y: Math.max(0, Math.min(100, Number((((rect.top - rootRect.top) / rh) * 100).toFixed(2)))),
        w: Math.max(2, Math.min(100, Number(((rect.width / rw) * 100).toFixed(2)))),
        h: Math.max(2, Math.min(100, Number(((rect.height / rh) * 100).toFixed(2))))
      }
    };
  }

  function clearHover(){
    if (hoveredEl) {
      hoveredEl.removeAttribute('data-lumina-hover');
      hoveredEl = null;
    }
    if (hoverTag) hoverTag.style.display = 'none';
  }

  function setSelectedEl(el){
    if (selectedEl && selectedEl !== el) {
      selectedEl.removeAttribute('data-lumina-selected');
    }
    selectedEl = el;
    if (selectedEl) {
      selectedEl.setAttribute('data-lumina-selected', '1');
    }
  }

  function startInlineEdit(el){
    if (!el || !isLeafTextEditable(el)) return;
    clearHover();
    setSelectedEl(el);
    editingEl = el;
    editingOrigText = (el.innerText || el.textContent || '').trim();
    el.setAttribute('data-lumina-editing', '1');
    el.setAttribute('contenteditable', 'true');
    el.focus();
    try {
      var range = document.createRange();
      range.selectNodeContents(el);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    } catch(e){}
    parent.postMessage({ type: 'lumina-el-editing', sectionId: SEC_ID, active: true }, '*');
  }

  function finishInlineEdit(commit){
    if (!editingEl) return;
    var el = editingEl;
    var nextText = (el.innerText || el.textContent || '').replace(/\\r?\\n/g, ' ').trim();
    var path = getElementPath(el);
    editingEl = null;
    el.removeAttribute('contenteditable');
    el.removeAttribute('data-lumina-editing');
    if (!commit) {
      el.textContent = editingOrigText;
    } else if (nextText && nextText !== editingOrigText) {
      el.textContent = nextText;
      parent.postMessage({
        type: 'lumina-el-text-commit',
        sectionId: SEC_ID,
        elementPath: path,
        nextText: nextText
      }, '*');
      setTimeout(reportHeight, 50);
    }
    parent.postMessage({ type: 'lumina-el-editing', sectionId: SEC_ID, active: false }, '*');
  }

  document.addEventListener('mousemove', function(e){
    if (editingEl) return;
    var t = pickSemanticTarget(e.target);
    if (t !== hoveredEl) {
      if (hoveredEl) hoveredEl.removeAttribute('data-lumina-hover');
      hoveredEl = t;
      if (hoveredEl && hoveredEl !== selectedEl) {
        hoveredEl.setAttribute('data-lumina-hover', '1');
      }
    }
    if (hoveredEl && hoverTag) {
      var role = inferRoleZh(hoveredEl);
      var hint = isLeafTextEditable(hoveredEl) ? ' · 双击改字' : '';
      hoverTag.textContent = role + hint;
      var rect = hoveredEl.getBoundingClientRect();
      var top = Math.max(8, rect.top - 36);
      var left = Math.max(8, Math.min(750 - 220, rect.left));
      hoverTag.style.top = top + 'px';
      hoverTag.style.left = left + 'px';
      hoverTag.style.display = 'block';
    } else if (hoverTag) {
      hoverTag.style.display = 'none';
    }
  });

  document.addEventListener('mouseleave', clearHover);

  document.addEventListener('click', function(e){
    if (editingEl) {
      if (e.target !== editingEl && !editingEl.contains(e.target)) {
        finishInlineEdit(true);
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    var t = pickSemanticTarget(e.target);
    if (!t) {
      setSelectedEl(null);
      parent.postMessage({
        type: 'lumina-el-select',
        target: { mode: 'section', sectionId: SEC_ID, sectionTitleZh: SEC_TITLE }
      }, '*');
      return;
    }
    clearHover();
    setSelectedEl(t);
    parent.postMessage({ type: 'lumina-el-select', target: buildTargetPayload(t) }, '*');
  }, true);

  document.addEventListener('dblclick', function(e){
    var t = pickSemanticTarget(e.target);
    if (t && isLeafTextEditable(t)) {
      e.preventDefault();
      e.stopPropagation();
      startInlineEdit(t);
    }
  }, true);

  document.addEventListener('keydown', function(e){
    if (!editingEl) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      finishInlineEdit(false);
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      finishInlineEdit(true);
    }
  }, true);

  document.addEventListener('focusout', function(e){
    if (editingEl && e.target === editingEl) {
      setTimeout(function(){ finishInlineEdit(true); }, 60);
    }
  });

  /* Parent -> Iframe commands */
  window.addEventListener('message', function(ev){
    var msg = ev.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'lumina-clear-selection') {
      if (msg.exceptSectionId !== SEC_ID) {
        if (editingEl) finishInlineEdit(true);
        setSelectedEl(null);
        clearHover();
      }
    } else if (msg.type === 'lumina-start-inline-edit' && msg.sectionId === SEC_ID) {
      var targetEl = resolveByPath(msg.elementPath);
      if (targetEl && isLeafTextEditable(targetEl)) {
        startInlineEdit(targetEl);
      }
    } else if (msg.type === 'lumina-query-region' && msg.sectionId === SEC_ID && msg.boxPct) {
      var root = getRootSection();
      if (!root) return;
      var rr = root.getBoundingClientRect();
      var qL = rr.left + (msg.boxPct.x / 100) * rr.width;
      var qT = rr.top + (msg.boxPct.y / 100) * rr.height;
      var qR = qL + (msg.boxPct.w / 100) * rr.width;
      var qB = qT + (msg.boxPct.h / 100) * rr.height;

      var all = root.querySelectorAll('h1,h2,h3,p,span,strong,small,img,.dp-price-stamp,.dp-pin-card,.dp-ruler-pill,.dp-spec-cell,.dp-craft-cell,.dp-seal-box,.dp-seal-mini,.dp-care-strip');
      var hits = [];
      var overlapsPhoto = false;
      var seenPaths = {};
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        var er = el.getBoundingClientRect();
        if (er.width < 4 || er.height < 4) continue;
        var interW = Math.min(qR, er.right) - Math.max(qL, er.left);
        var interH = Math.min(qB, er.bottom) - Math.max(qT, er.top);
        if (interW <= 4 || interH <= 4) continue;
        var tag = (el.tagName || '').toLowerCase();
        if (tag === 'img') {
          overlapsPhoto = true;
          continue;
        }
        if (!isLeafTextEditable(el) && el.children.length > 0 && el.className.indexOf('dp-price-stamp') < 0 && el.className.indexOf('dp-pin-card') < 0) {
          continue;
        }
        var p = getElementPath(el);
        if (!p || seenPaths[p]) continue;
        seenPaths[p] = true;
        var txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
        if (!txt) continue;
        hits.push({
          elementPath: p,
          roleZh: inferRoleZh(el),
          text: txt.slice(0, 60),
          tag: tag,
          outerHtml: cleanOuterHtmlSnippet(el)
        });
        if (hits.length >= 6) break;
      }
      parent.postMessage({
        type: 'lumina-region-result',
        sectionId: SEC_ID,
        sectionTitleZh: SEC_TITLE,
        boxPct: msg.boxPct,
        regionElements: hits,
        overlapsPhoto: overlapsPhoto
      }, '*');
    }
  });
})();
</script>
</body>
</html>`;
}

/**
 * Renders one individual 750px full-bleed poster module scaled cleanly to 435px (0.58x)
 * with smooth wheel pass-through, click-to-pick element inspector, inline double-click
 * text editing, drag marquee region selection, and on-canvas quick action bar!
 */
const PosterSectionFrame: React.FC<{
  section: DetailPageSectionBlock;
  globalCss: string;
  photos: DetailPagePhotoSlot[];
  interactMode: DetailInteractMode;
  selectedTarget: DetailPinpointTarget | null;
  isBuildingNow: boolean;
  isUpdatingNow: boolean;
  isReshootingSlot: boolean;
  onSelectTarget: (target: DetailPinpointTarget | null, opts?: { focusAgentInput?: boolean }) => void;
  onDirectEditText: (elementPath: string, nextText: string) => void;
  onQuickSendTargetEdit: (target: DetailPinpointTarget, instruction: string) => Promise<void>;
  onForwardWheel: (deltaY: number) => void;
  onReshoot?: () => void;
  onReplaceFile?: (file: File) => void;
}> = ({
  section,
  globalCss,
  photos,
  interactMode,
  selectedTarget,
  isBuildingNow,
  isUpdatingNow,
  isReshootingSlot,
  onSelectTarget,
  onDirectEditText,
  onQuickSendTargetEdit,
  onForwardWheel,
  onReshoot,
  onReplaceFile,
}) => {
  const [rawHeight, setRawHeight] = useState(() =>
    section.slotKey === 'PHOTO_HERO' || section.order === 1
      ? 980
      : section.slotKey === 'PHOTO_MACRO'
        ? 1040
        : section.slotKey === 'PHOTO_WEARING'
          ? 1020
          : section.slotKey === 'PHOTO_SPEC'
            ? 1000
            : section.slotKey === 'PHOTO_GIFT'
              ? 920
              : 660,
  );
  const [inlineEditingActive, setInlineEditingActive] = useState(false);
  const [dragBox, setDragBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [quickPromptOpen, setQuickPromptOpen] = useState(false);
  const [quickPromptText, setQuickPromptText] = useState('');

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const quickInputRef = useRef<HTMLInputElement>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const isThisSectionSelected = selectedTarget?.sectionId === section.id;
  const activeElementTarget =
    isThisSectionSelected && selectedTarget?.mode === 'element' ? selectedTarget : null;
  const activeRegionTarget =
    isThisSectionSelected && selectedTarget?.mode === 'region' ? selectedTarget : null;

  // Clear highlight inside iframe when user switches to another section or clears selection
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    if (!isThisSectionSelected || selectedTarget?.mode !== 'element') {
      win.postMessage(
        {
          type: 'lumina-clear-selection',
          exceptSectionId: isThisSectionSelected ? section.id : '',
        },
        '*',
      );
    }
  }, [isThisSectionSelected, selectedTarget?.mode, section.id]);

  // Auto-open on-canvas quick prompt when user finishes a marquee box on THIS section; reset on element switch
  useEffect(() => {
    const shouldOpen = Boolean(
      selectedTarget &&
        selectedTarget.sectionId === section.id &&
        selectedTarget.mode === 'region',
    );
    setQuickPromptOpen(shouldOpen);
    setQuickPromptText('');
    if (shouldOpen) {
      window.requestAnimationFrame(() => quickInputRef.current?.focus());
    }
  }, [
    selectedTarget?.sectionId,
    selectedTarget?.elementPath,
    selectedTarget?.mode,
    selectedTarget?.boxPct?.x,
    selectedTarget?.boxPct?.y,
    section.id,
  ]);

  // Listen to iframe postMessage bridge
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      // Only handle messages originating from THIS iframe
      if (iframeRef.current && ev.source !== iframeRef.current.contentWindow) return;

      if (msg.type === 'lumina-sec-h' && msg.id === section.id) {
        const h = Number(msg.height);
        if (Number.isFinite(h) && h > 160 && h < 6000) {
          setRawHeight(h);
        }
      } else if (msg.type === 'lumina-sec-wheel') {
        const dy = Number(msg.deltaY);
        if (Number.isFinite(dy) && dy !== 0) {
          onForwardWheel(dy);
        }
      } else if (msg.type === 'lumina-el-editing' && msg.sectionId === section.id) {
        setInlineEditingActive(Boolean(msg.active));
      } else if (msg.type === 'lumina-el-select' && msg.target?.sectionId === section.id) {
        onSelectTarget(msg.target as DetailPinpointTarget, { focusAgentInput: false });
      } else if (msg.type === 'lumina-el-text-commit' && msg.sectionId === section.id) {
        if (typeof msg.elementPath === 'string' && typeof msg.nextText === 'string') {
          onDirectEditText(msg.elementPath, msg.nextText);
        }
      } else if (msg.type === 'lumina-region-result' && msg.sectionId === section.id) {
        const regionTarget: DetailPinpointTarget = {
          mode: 'region',
          sectionId: section.id,
          sectionTitleZh: section.titleZh,
          boxPct: msg.boxPct,
          regionElements: Array.isArray(msg.regionElements) ? msg.regionElements : [],
          overlapsPhoto: Boolean(msg.overlapsPhoto),
        };
        onSelectTarget(regionTarget, { focusAgentInput: false });
        setQuickPromptOpen(true);
        setTimeout(() => quickInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onDirectEditText, onForwardWheel, onSelectTarget, section.id, section.titleZh]);

  const scale = 0.58; // 750px -> 435px crisp mobile preview width
  const displayW = Math.round(750 * scale);
  const displayH = Math.round(rawHeight * scale);
  const ready = section.status === 'done' && Boolean(section.html.trim());
  const busy = isBuildingNow || isUpdatingNow || isReshootingSlot;

  const srcDoc = useMemo(() => {
    if (!ready) return '';
    return hydrateInteractiveSectionHtml(
      section.html,
      globalCss,
      photos,
      section.id,
      section.titleZh,
    );
  }, [ready, section.html, globalCss, photos, section.id, section.titleZh]);

  /* ---------------- Marquee Drag Handlers ("框选区域") ---------------- */
  const handleMarqueePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (interactMode !== 'marquee' || !ready || busy) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    dragStartRef.current = { x, y };
    setDragBox({ x, y, w: 0, h: 0 });
  };

  const handleMarqueePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const curX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const curY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    const sx = dragStartRef.current.x;
    const sy = dragStartRef.current.y;
    setDragBox({
      x: Math.min(sx, curX),
      y: Math.min(sy, curY),
      w: Math.abs(curX - sx),
      h: Math.abs(curY - sy),
    });
  };

  const handleMarqueePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const rect = containerRef.current?.getBoundingClientRect();
    const finalBox = dragBox;
    dragStartRef.current = null;
    setDragBox(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!rect || !finalBox || finalBox.w < 14 || finalBox.h < 14) return;
    const boxPct = {
      x: Number(((finalBox.x / rect.width) * 100).toFixed(2)),
      y: Number(((finalBox.y / rect.height) * 100).toFixed(2)),
      w: Number(((finalBox.w / rect.width) * 100).toFixed(2)),
      h: Number(((finalBox.h / rect.height) * 100).toFixed(2)),
    };
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.postMessage({ type: 'lumina-query-region', sectionId: section.id, boxPct }, '*');
    } else {
      onSelectTarget({
        mode: 'region',
        sectionId: section.id,
        sectionTitleZh: section.titleZh,
        boxPct,
        regionElements: [],
        overlapsPhoto: Boolean(section.slotKey),
      });
    }
  };

  const triggerInlineEditNow = () => {
    if (!activeElementTarget?.elementPath) return;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: 'lumina-start-inline-edit',
        sectionId: section.id,
        elementPath: activeElementTarget.elementPath,
      },
      '*',
    );
  };

  const submitQuickPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const txt = quickPromptText.trim();
    const target = activeElementTarget || activeRegionTarget;
    if (!txt || !target) return;
    setQuickPromptOpen(false);
    setQuickPromptText('');
    await onQuickSendTargetEdit(target, txt);
  };

  // Compute safe vertical position for the floating element/region toolbar
  const floatingAnchorBox = activeElementTarget?.boxPct ?? activeRegionTarget?.boxPct ?? null;
  const floatingTopPx = useMemo(() => {
    if (!floatingAnchorBox) return 44;
    const elTop = (floatingAnchorBox.y / 100) * displayH;
    const elBottom = ((floatingAnchorBox.y + floatingAnchorBox.h) / 100) * displayH;
    // Prefer placing right below the element/box unless near bottom edge
    if (elBottom + 76 <= displayH) return elBottom + 8;
    return Math.max(40, elTop - 48);
  }, [displayH, floatingAnchorBox]);

  return (
    <div
      ref={containerRef}
      id={`detail-sec-${section.id}`}
      style={{ width: displayW, height: ready ? displayH : 260 }}
      className={`group relative shrink-0 overflow-hidden transition-shadow duration-300 ${
        isThisSectionSelected
          ? 'z-20 ring-2 ring-[#2563eb] ring-inset'
          : ready
            ? 'hover:ring-1 hover:ring-[#18181b]/25 hover:ring-inset'
            : ''
      }`}
    >
      {onReplaceFile && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.heic,.heif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onReplaceFile(f);
            e.currentTarget.value = '';
          }}
        />
      )}

      {ready ? (
        <div className="atelier-photo-reveal h-full w-full">
          <iframe
            ref={iframeRef}
            title={section.titleZh}
            sandbox="allow-scripts allow-same-origin"
            srcDoc={srcDoc}
            style={{
              width: 750,
              height: rawHeight,
              transform: `scale(${scale})`,
              transformOrigin: '0 0',
              border: 'none',
              display: 'block',
              pointerEvents: interactMode === 'marquee' ? 'none' : 'auto',
            }}
          />
        </div>
      ) : (
        /* Live Visual Blueprint Assembly Skeleton (No Black Code Wall!) */
        <div
          className={`relative flex h-full w-full flex-col justify-between border-b border-[#e5e7eb] p-5 ${
            section.order % 2 === 0 ? 'bg-[#231e19] text-[#f5efe4]' : 'bg-[#f4efe6] text-[#1c1917]'
          }`}
        >
          {isBuildingNow && <div className="atelier-scan-beam" />}
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/10 px-2.5 py-0.5 text-[13.5px] font-semibold">
              {isBuildingNow ? (
                <Loader2 className="h-3 w-3 animate-spin text-[#c49a5a]" />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-current opacity-40" />
              )}
              <span>{section.titleZh}</span>
            </span>
            <span className="text-[13.5px] opacity-60">
              {isBuildingNow ? '正在精装搭建中...' : '排队等待显影'}
            </span>
          </div>

          <div className="space-y-2.5 py-4">
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-current/12" />
            <div className="h-2.5 w-4/5 animate-pulse rounded bg-current/8" />
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="h-14 animate-pulse rounded-lg bg-current/8" />
              <div className="h-14 animate-pulse rounded-lg bg-current/8" />
              <div className="h-14 animate-pulse rounded-lg bg-current/8" />
            </div>
          </div>

          <div className="text-[13.5px] opacity-55">{section.subtitleZh}</div>
        </div>
      )}

      {/* Drag-to-Select Marquee Overlay Layer (Active only when user switches to 框选区域 mode) */}
      {ready && !busy && interactMode === 'marquee' && (
        <div
          onPointerDown={handleMarqueePointerDown}
          onPointerMove={handleMarqueePointerMove}
          onPointerUp={handleMarqueePointerUp}
          onWheel={(e) => {
            onForwardWheel(e.deltaY);
          }}
          className="absolute inset-0 z-20 cursor-crosshair bg-black/[0.03]"
        >
          {dragBox && (
            <div
              style={{
                left: dragBox.x,
                top: dragBox.y,
                width: dragBox.w,
                height: dragBox.h,
              }}
              className="pointer-events-none absolute rounded-md border-2 border-dashed border-[#c49a5a] bg-[#c49a5a]/18 shadow-[0_0_0_1px_rgba(24,24,27,0.45)]"
            />
          )}
        </div>
      )}

      {/* Persisted Gold Marquee Rectangle After User Completes a Box Selection */}
      {ready && !busy && activeRegionTarget?.boxPct && (
        <div
          style={{
            left: `${activeRegionTarget.boxPct.x}%`,
            top: `${activeRegionTarget.boxPct.y}%`,
            width: `${activeRegionTarget.boxPct.w}%`,
            height: `${activeRegionTarget.boxPct.h}%`,
          }}
          className="pointer-events-none absolute z-20 rounded-md border-2 border-[#c49a5a] bg-[#c49a5a]/14 shadow-[0_0_0_2px_rgba(24,24,27,0.4)]"
        />
      )}

      {/* Live Scanning Beam During Pinpoint Agent Edit or Photo Re-shoot */}
      {ready && busy && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/45 backdrop-blur-[2px]">
          <div className="atelier-scan-beam" />
          <div className="flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-[13px] font-semibold text-[#18181b] shadow-lg">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563eb]" />
            <span>
              {isReshootingSlot
                ? '正在重拍本屏 2K 影棚底图...'
                : 'Agent 正在按你的定点要求精修中...'}
            </span>
          </div>
        </div>
      )}

      {/* Top Subtle Section Badge & Quick Whole-Screen Controls */}
      {ready && !busy && !inlineEditingActive && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`pointer-events-none absolute inset-x-2 top-2 z-25 flex items-center justify-between gap-1.5 transition-opacity ${
            isThisSectionSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={() =>
              onSelectTarget(
                { mode: 'section', sectionId: section.id, sectionTitleZh: section.titleZh },
                { focusAgentInput: true },
              )
            }
            className={`pointer-events-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13.5px] font-semibold shadow-md backdrop-blur-md transition-colors ${
              isThisSectionSelected
                ? 'bg-[#18181b] text-[#60a5fa]'
                : 'bg-white/92 text-[#18181b] hover:bg-[#18181b] hover:text-white'
            }`}
          >
            <Crosshair className="h-3 w-3" />
            <span>{section.titleZh}</span>
          </button>

          <div className="pointer-events-auto flex items-center gap-1">
            {section.slotKey && onReshoot && (
              <button
                type="button"
                onClick={onReshoot}
                title="按当前影棚光影重拍这屏底图"
                className="flex h-6.5 items-center gap-1 rounded-full bg-white/94 px-2 text-[13.5px] font-medium text-[#18181b] shadow-md backdrop-blur-md hover:bg-[#18181b] hover:text-white"
              >
                <Camera className="h-3 w-3" />
                <span>重拍</span>
              </button>
            )}

            {section.slotKey && onReplaceFile && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="替换为本地实拍图（如尺寸图/证书图/礼盒图）"
                className="flex h-6.5 w-6.5 items-center justify-center rounded-full bg-white/94 text-[#18181b] shadow-md backdrop-blur-md hover:bg-[#18181b] hover:text-white"
              >
                <ImagePlus className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Floating On-Canvas Pinpoint Action Bar Right Next to Clicked Element or Marquee Box! */}
      {ready && !busy && !inlineEditingActive && (activeElementTarget || activeRegionTarget) && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ top: floatingTopPx }}
          className="absolute inset-x-2.5 z-30 flex flex-col items-center gap-1.5"
        >
          <div className="flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border border-[#c49a5a]/50 bg-[#18181b]/95 px-2.5 py-1.5 text-white shadow-[0_12px_32px_rgba(0,0,0,0.34)] backdrop-blur-md">
            <span className="max-w-[140px] truncate text-[13.5px] font-semibold text-[#60a5fa]">
              {activeElementTarget
                ? `🎯 ${activeElementTarget.elementRoleZh || '元素'}`
                : `⬚ 已框选${
                    activeRegionTarget?.regionElements?.length
                      ? ` (${activeRegionTarget.regionElements.length}项)`
                      : '区域'
                  }`}
            </span>

            {activeElementTarget?.isTextEditable && (
              <button
                type="button"
                onClick={triggerInlineEditNow}
                className="flex h-6 items-center gap-1 rounded-full bg-white/14 px-2.5 text-[13.5px] font-semibold text-white hover:bg-[#c49a5a] hover:text-[#18181b]"
              >
                <Pencil className="h-2.5 w-2.5" />
                <span>直接改字</span>
              </button>
            )}

            {activeElementTarget?.isImage && section.slotKey && onReshoot && (
              <button
                type="button"
                onClick={onReshoot}
                className="flex h-6 items-center gap-1 rounded-full bg-white/14 px-2.5 text-[13.5px] font-medium text-white hover:bg-white/25"
              >
                <Camera className="h-2.5 w-2.5" />
                <span>重拍此图</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setQuickPromptOpen((v) => !v);
                setTimeout(() => quickInputRef.current?.focus(), 30);
              }}
              className="flex h-6 items-center gap-1 rounded-full bg-[#c49a5a] px-2.5 text-[13.5px] font-semibold text-[#18181b] hover:bg-[#d8b174]"
            >
              <Sparkles className="h-2.5 w-2.5" />
              <span>让 Agent 改这里</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTarget(null)}
              title="取消选中"
              className="flex h-5 w-5 items-center justify-center rounded-full text-white/60 hover:bg-white/15 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          {/* Instant On-Canvas Floating Prompt Box (Can ALSO type in Right Agent Chat!) */}
          {quickPromptOpen && (
            <form
              onSubmit={(e) => void submitQuickPrompt(e)}
              className="flex w-full max-w-[390px] items-center gap-1.5 rounded-2xl border border-[#c49a5a]/60 bg-white p-1.5 shadow-[0_14px_36px_rgba(24,24,27,0.28)]"
            >
              <input
                ref={quickInputRef}
                type="text"
                value={quickPromptText}
                onChange={(e) => setQuickPromptText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setQuickPromptOpen(false);
                  }
                }}
                placeholder={
                  activeElementTarget
                    ? `说怎么改「${activeElementTarget.elementRoleZh}」（如：字号改大换金色 / 写更有诗意）...`
                    : '说怎么改这个框选区域（也可直接在右侧 Agent 对话框发话）...'
                }
                className="h-7.5 min-w-0 flex-1 bg-transparent px-2 text-[13px] text-[#18181b] outline-none placeholder:text-[#9c9ca6]"
              />
              <button
                type="submit"
                disabled={!quickPromptText.trim()}
                className="flex h-7 items-center gap-1 rounded-xl bg-[#18181b] px-2.5 text-[14px] font-semibold text-white hover:bg-[#27272a] disabled:opacity-40"
              >
                <Send className="h-3 w-3 text-[#60a5fa]" />
                <span>改</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* Inline Editing Hint Pill */}
      {inlineEditingActive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-30 flex justify-center">
          <span className="rounded-full bg-[#18181b]/92 px-3 py-1 text-[13.5px] font-semibold text-[#60a5fa] shadow-lg">
            ✏️ 原地改字中 · 按 Enter 保存，Esc 取消
          </span>
        </div>
      )}
    </div>
  );
};

export const DetailPageWorkshop: React.FC<DetailPageWorkshopProps> = ({
  productName,
  brandDnaName,
  hasProductBrief,
  hasReusableMainPhotos,
  lightingPreset,
  onChangeLightingPreset,
  fontPreset,
  onChangeFontPreset,
  detailPage,
  streamState,
  selectedTarget,
  editingSectionId,
  reshootingSlotKey,
  exportingMode,
  onSelectTargetForAgent,
  onDirectEditSectionText,
  onQuickSendTargetEdit,
  onTriggerAgentIntake,
  onStartGenerate,
  onUpdateHtmlManual,
  onReshootPhotoSlot,
  onReplacePhotoSlotLocal,
  onExportPng,
  onBackToSuiteGrid,
}) => {
  const [showCodeDrawer, setShowCodeDrawer] = useState(false);
  const [interactMode, setInteractMode] = useState<DetailInteractMode>('pick');
  const productBrief = useStudioStore((s) => s.productBrief);
  const patchProductBrief = useStudioStore((s) => s.patchProductBrief);
  const [visibleSectionId, setVisibleSectionId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const isGenerating = streamState.active;
  const activePhotos = isGenerating ? streamState.livePhotos : (detailPage?.photos ?? []);
  const activeSections = isGenerating
    ? streamState.liveSections
    : (detailPage?.sections ?? []);
  const activeGlobalCss = isGenerating
    ? streamState.liveGlobalCss
    : (detailPage?.globalCss ?? '');
  const fullHtml = isGenerating ? streamState.liveHtml : (detailPage?.html ?? '');
  const hasVisualSections = activeSections.length > 0;
  const hasLegacyOnlyHtml = !hasVisualSections && Boolean(fullHtml.trim());

  // Auto-scroll smoothly to whichever section is currently building so user watches live assembly!
  useEffect(() => {
    if (!isGenerating || !streamState.buildingSectionId) return;
    const el = document.getElementById(`detail-sec-${streamState.buildingSectionId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [isGenerating, streamState.buildingSectionId]);

  // Track currently visible section while scrolling up/down
  const handleStageScroll = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container || activeSections.length === 0) return;
    const midY = container.getBoundingClientRect().top + container.clientHeight * 0.38;
    let bestId = activeSections[0]!.id;
    let bestDist = Infinity;
    for (const sec of activeSections) {
      const el = document.getElementById(`detail-sec-${sec.id}`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const center = (r.top + r.bottom) / 2;
      const dist = Math.abs(center - midY);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = sec.id;
      }
    }
    setVisibleSectionId(bestId);
  }, [activeSections]);

  const handleForwardWheel = useCallback((deltaY: number) => {
    scrollContainerRef.current?.scrollBy({ top: deltaY, behavior: 'auto' });
  }, []);

  const scrollToSection = (sectionId: string, selectWhole = false) => {
    const sec = activeSections.find((s) => s.id === sectionId);
    if (selectWhole && sec) {
      onSelectTargetForAgent({
        mode: 'section',
        sectionId: sec.id,
        sectionTitleZh: sec.titleZh,
      });
    }
    const el = document.getElementById(`detail-sec-${sectionId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollStepByScreen = (dir: -1 | 1) => {
    if (activeSections.length === 0) return;
    const curId = visibleSectionId ?? activeSections[0]!.id;
    const curIdx = Math.max(
      0,
      activeSections.findIndex((s) => s.id === curId),
    );
    const nextIdx = Math.max(0, Math.min(activeSections.length - 1, curIdx + dir));
    scrollToSection(activeSections[nextIdx]!.id, false);
  };

  /* ==================== EMPTY LAUNCHPAD (GUIDES TO AGENT REVERSE-INTAKE) ==================== */
  if (!hasVisualSections && !hasLegacyOnlyHtml && !isGenerating) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-8">
        <div className="mx-auto max-w-[920px] space-y-6">
          {onBackToSuiteGrid && (
            <button
              type="button"
              onClick={onBackToSuiteGrid}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-3.5 text-[13px] font-medium text-[#18181b] shadow-2xs transition-colors hover:border-[#18181b]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>返回本品套图</span>
            </button>
          )}
          <div className="rounded-3xl border border-[#e5e7eb] bg-white p-7 shadow-[0_12px_36px_rgba(24,24,27,0.04)]">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#eff6ff] px-3 py-1 text-[12.5px] font-semibold text-[#1d4ed8]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>品牌级满幅海报详情页 · 双击直接改字 · 点选或框选精准精修</span>
            </div>
            <h2 className="mt-3 text-[22px] font-bold tracking-tight text-[#18181b]">
              {productName || '当前商品'} · 品牌电商详情页工坊
            </h2>
            <p className="mt-2 max-w-[660px] text-[14px] leading-relaxed text-[#64748b]">
              继承当前品牌 DNA（
              <strong className="text-[#18181b]">{brandDnaName || '东方简约高定'}</strong>
              ），采用满幅无边距海报拼接、明暗撞色节奏、微距引线标注与工程尺寸标尺。搭建完成后支持上下顺滑浏览、双击文字原地直改，或点选/框选区域交给助理精修。
            </p>

            {/* Studio Lighting Mood Selector */}
            <div className="mt-5 rounded-2xl border border-[#eceae2] bg-[#f8f9fb] p-4">
              <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-semibold text-[#52525b]">
                <Sun className="h-3.5 w-3.5 text-[#2563eb]" />
                <span>商业影棚光影质感预设</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {LIGHTING_ORDER.map((id) => {
                  const spec = STUDIO_LIGHTING_PRESETS[id];
                  const active = lightingPreset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeLightingPreset(id)}
                      className={`rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                        active
                          ? 'border-[#18181b] bg-[#18181b] text-white shadow-xs'
                          : 'border-[#e5e7eb] bg-white text-[#18181b] hover:border-[#2563eb]/50'
                      }`}
                    >
                      <div className="text-[13.5px] font-semibold">{spec.labelZh}</div>
                      <div
                        className={`mt-0.5 text-[12px] ${
                          active ? 'text-[#d4d4d8]' : 'text-[#64748b]'
                        }`}
                      >
                        {spec.shortDescZh}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Luxury Editorial Font Pairing Selector */}
            <div className="mt-4 rounded-2xl border border-[#eceae2] bg-[#f8f9fb] p-4">
              <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-semibold text-[#52525b]">
                <Type className="h-3.5 w-3.5 text-[#2563eb]" />
                <span>详情页 4A 字体风格（全页 6 屏 100% 统一 · 本地离线高清字体）</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {DETAIL_FONT_PRESET_ORDER.map((id) => {
                  const spec = DETAIL_FONT_PRESETS[id];
                  const active = fontPreset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeFontPreset(id)}
                      className={`rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                        active
                          ? 'border-[#18181b] bg-[#18181b] text-white shadow-xs'
                          : 'border-[#e5e7eb] bg-white text-[#18181b] hover:border-[#2563eb]/50'
                      }`}
                    >
                      <div className="text-[13.5px] font-semibold">{spec.shortLabelZh}</div>
                      <div
                        className={`mt-0.5 text-[11.5px] ${
                          active ? 'text-[#d4d4d8]' : 'text-[#64748b]'
                        }`}
                      >
                        {spec.sampleEn}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!hasProductBrief}
                onClick={onTriggerAgentIntake}
                className="flex h-11 items-center gap-2 rounded-full bg-[#18181b] px-6 text-[14px] font-semibold text-white shadow-sm transition-all hover:bg-[#27272a] disabled:opacity-45"
              >
                <Sparkles className="h-4 w-4 text-[#60a5fa]" />
                <span>{hasProductBrief ? '先核对真实尺寸/材质，再原创策划详情页（推荐）' : '请先在主图页或助理中上传商品照片'}</span>
              </button>

              {hasReusableMainPhotos && (
                <button
                  type="button"
                  disabled={!hasProductBrief}
                  onClick={() => void onStartGenerate({ reuseMainPhotos: true, intakeFields: [] })}
                  className="flex h-11 items-center gap-1.5 rounded-full border border-[#d6d2c6] bg-[#f8f9fb] px-5 text-[13.5px] font-semibold text-[#18181b] hover:border-[#18181b] hover:bg-white disabled:opacity-45"
                >
                  <Zap className="h-3.5 w-3.5 text-[#2563eb]" />
                  <span>暂缺参数 · 纯视觉美学搭建（绝不瞎编数字）</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
            {MODULE_PREVIEW_CARDS.map((m) => (
              <div key={m.id} className="rounded-2xl border border-[#e5e7eb] bg-white/95 p-4">
                <span className="font-mono text-[12px] font-bold text-[#2563eb]">屏 {m.id}</span>
                <div className="mt-1 text-[14px] font-semibold text-[#18181b]">{m.title}</div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[#64748b]">{m.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* ==================== PURE VISUAL LIVE-ANIMATED DETAIL STAGE ==================== */
  const completedCount = activeSections.filter((s) => s.status === 'done').length;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Clean Minimal Top Studio Bar: Pick Element / Marquee Region + Lighting + Export */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] bg-white px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          {onBackToSuiteGrid && (
            <button
              type="button"
              onClick={onBackToSuiteGrid}
              className="flex h-8 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#18181b] transition-colors hover:border-[#18181b] hover:bg-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>返回套图</span>
            </button>
          )}
          {/* Interactive Mode Switch: Point & Click / Double-Click Text vs Drag Marquee Box */}
          <div className="flex items-center rounded-full border border-[#e5e7eb] bg-[#f8f9fb] p-0.5">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => setInteractMode('pick')}
              title="点选任意文字/价格/标注/图片交给 Agent，或双击文字直接修改"
              className={`flex h-7 items-center gap-1 rounded-full px-3 text-[13px] font-semibold transition-all ${
                interactMode === 'pick'
                  ? 'bg-[#18181b] text-white shadow-2xs'
                  : 'text-[#52525b] hover:text-[#18181b]'
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              <span>点选元素 / 双击改字</span>
            </button>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => setInteractMode('marquee')}
              title="按住鼠标在详情页任意位置拉框，让 Agent 识别框内元素并精准修改"
              className={`flex h-7 items-center gap-1 rounded-full px-3 text-[13px] font-semibold transition-all ${
                interactMode === 'marquee'
                  ? 'bg-[#18181b] text-[#60a5fa] shadow-2xs'
                  : 'text-[#52525b] hover:text-[#18181b]'
              }`}
            >
              <SquareDashed className="h-3.5 w-3.5" />
              <span>框选区域</span>
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 py-1">
            <Globe className="h-3.5 w-3.5 text-[#2563eb]" />
            <select
              aria-label="详情页目标出海语言"
              value={productBrief?.targetLanguage ?? 'zh'}
              disabled={isGenerating}
              onChange={(e) =>
                patchProductBrief({
                  targetLanguage: e.target.value as ContentLanguageCode,
                })
              }
              className="bg-transparent text-[13px] font-medium text-[#18181b] outline-none"
            >
              {(Object.keys(CONTENT_LANGUAGE_SPECS) as ContentLanguageCode[]).map((code) => (
                <option key={code} value={code}>
                  {CONTENT_LANGUAGE_SPECS[code].shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 py-1">
            <Type className="h-3.5 w-3.5 text-[#2563eb]" />
            <select
              aria-label="详情页字体风格"
              title="一键瞬切全页 4A 统一字体（零消耗、即时生效并同步到高清 PNG 导出）"
              value={fontPreset}
              disabled={isGenerating}
              onChange={(e) => onChangeFontPreset(e.target.value as DetailFontPreset)}
              className="bg-transparent text-[13px] font-medium text-[#18181b] outline-none"
            >
              {DETAIL_FONT_PRESET_ORDER.map((id) => (
                <option key={id} value={id}>
                  {DETAIL_FONT_PRESETS[id].shortLabelZh} · {DETAIL_FONT_PRESETS[id].sampleEn}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 py-1">
            <Sun className="h-3.5 w-3.5 text-[#2563eb]" />
            <select
              value={lightingPreset}
              disabled={isGenerating}
              onChange={(e) => onChangeLightingPreset(e.target.value as StudioLightingPreset)}
              className="bg-transparent text-[13px] font-medium text-[#18181b] outline-none"
            >
              {LIGHTING_ORDER.map((id) => (
                <option key={id} value={id}>
                  {STUDIO_LIGHTING_PRESETS[id].labelZh}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isGenerating}
            onClick={onTriggerAgentIntake}
            className="flex h-8 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#18181b] hover:border-[#18181b] disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
            <span>补充参数重搭</span>
          </button>

          <button
            type="button"
            disabled={isGenerating || !fullHtml.trim() || Boolean(exportingMode)}
            onClick={() => void onExportPng('slices')}
            className="flex h-8 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#18181b] hover:border-[#18181b] disabled:opacity-45"
          >
            {exportingMode === 'slices' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Layers className="h-3.5 w-3.5" />
            )}
            <span>导出 {activeSections.length || 6} 屏切片</span>
          </button>

          <button
            type="button"
            disabled={isGenerating || !fullHtml.trim() || Boolean(exportingMode)}
            onClick={() => void onExportPng('long')}
            className="flex h-8 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13px] font-semibold text-white hover:bg-[#27272a] disabled:opacity-45"
          >
            {exportingMode === 'long' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#60a5fa]" />
            ) : (
              <Download className="h-3.5 w-3.5 text-[#60a5fa]" />
            )}
            <span>{exportingMode === 'long' ? '渲染长图中...' : '导出无缝长图'}</span>
          </button>

          {/* Discreet Optional Source Code Drawer Toggle (Hidden by default!) */}
          <button
            type="button"
            onClick={() => setShowCodeDrawer((v) => !v)}
            title="开发者选项：查看或手改底层 HTML"
            className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
              showCodeDrawer
                ? 'border-[#18181b] bg-[#18181b] text-white'
                : 'border-[#e5e7eb] bg-white text-[#71717a] hover:border-[#18181b] hover:text-[#18181b]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Live Visual Progress Bar During Active Assembly */}
      {isGenerating && (
        <div className="border-b border-[#e5e7eb] bg-[#f8f9fb] px-5 py-2">
          <div className="flex items-center justify-between text-[13px]">
            <span className="flex items-center gap-1.5 font-semibold text-[#18181b]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563eb]" />
              <span>{streamState.stageLabel}</span>
            </span>
            <span className="font-mono text-[14px] font-semibold text-[#2563eb]">
              {streamState.progress}%
            </span>
          </div>
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#e5e7eb]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#18181b] via-[#2563eb] to-[#18181b] transition-all duration-500"
              style={{ width: `${Math.max(8, streamState.progress)}%` }}
            />
          </div>
        </div>
      )}

      {/* Main Visual Workspace: Left Section Navigator Rail + Center Smooth-Scrollable Mobile Poster Stage */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Compact 6-Screen Outline Rail */}
        {hasVisualSections && (
          <aside className="hidden w-[184px] shrink-0 flex-col border-r border-[#e5e7eb] bg-white/85 p-3 lg:flex">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[14px] font-semibold text-[#52525b]">
                详情页结构 ({completedCount}/{activeSections.length})
              </span>
            </div>
            <div className="space-y-1.5 overflow-y-auto">
              {activeSections.map((sec) => {
                const isTargeted = selectedTarget?.sectionId === sec.id;
                const isViewing = !isTargeted && visibleSectionId === sec.id;
                const building =
                  (isGenerating && streamState.buildingSectionId === sec.id) ||
                  editingSectionId === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => scrollToSection(sec.id, true)}
                    className={`flex w-full items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition-all ${
                      isTargeted
                        ? 'border-[#18181b] bg-[#18181b] text-white shadow-xs'
                        : isViewing
                          ? 'border-[#c49a5a] bg-[#faf5eb] text-[#18181b]'
                          : 'border-[#eceae2] bg-[#f8f9fb] text-[#18181b] hover:border-[#b8b4a6] hover:bg-white'
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">
                      {building ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#60a5fa]" />
                      ) : sec.status === 'done' ? (
                        <CheckCircle2
                          className={`h-3.5 w-3.5 ${isTargeted ? 'text-[#60a5fa]' : 'text-emerald-600'}`}
                        />
                      ) : (
                        <span className="mt-1 block h-2 w-2 rounded-full bg-[#d1d5db]" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold">{sec.titleZh}</div>
                      <div
                        className={`mt-0.5 truncate text-[13.5px] ${
                          isTargeted ? 'text-white/65' : 'text-[#64748b]'
                        }`}
                      >
                        {sec.subtitleZh}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedTarget && (
              <button
                type="button"
                onClick={() => onSelectTargetForAgent(null)}
                className="mt-3 flex h-7.5 items-center justify-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] text-[14px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
              >
                <X className="h-3 w-3" />
                <span>取消定点锁定</span>
              </button>
            )}
          </aside>
        )}

        {/* Center Smooth-Scrollable 750px Mobile Storefront Poster Stage (Block Flow -> Zero Clipping!) */}
        <div
          ref={scrollContainerRef}
          onScroll={handleStageScroll}
          onClick={() => onSelectTargetForAgent(null)}
          className="atelier-canvas-dotgrid min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-6 py-5"
        >
          <div className="mx-auto flex w-fit flex-col items-center pb-24">
            <div className="mb-3 flex items-center gap-2 rounded-full border border-[#e5e7eb] bg-white/95 px-3.5 py-1 text-[14px] text-[#52525b] shadow-2xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  isGenerating
                    ? 'animate-ping bg-[#2563eb]'
                    : interactMode === 'marquee'
                      ? 'bg-[#c49a5a]'
                      : 'bg-emerald-500'
                }`}
              />
              <span>
                {isGenerating
                  ? '正在实时搭建 750px 品牌满幅详情页...'
                  : interactMode === 'marquee'
                    ? '框选模式：在任意屏按住拖拽画框，Agent 自动识别框内元素并修改（滚轮可上下滑动）'
                    : '上下滑动浏览全页 · 双击任意文字直接改 · 单击元素交给 Agent 精准改'}
              </span>
            </div>

            {/* AI Art Director Bespoke Creative Direction Banner */}
            {(streamState.liveCreativeConcept || detailPage?.creativeConcept) && (() => {
              const concept = streamState.liveCreativeConcept || detailPage?.creativeConcept!;
              return (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mb-3 w-[451px] rounded-2xl border border-[#dbeafe] bg-white/95 px-4 py-3 shadow-[0_6px_20px_rgba(37,99,235,0.06)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#18181b]">
                      <Sparkles className="h-3.5 w-3.5 text-[#2563eb]" />
                      <span className="truncate">{concept.conceptTitleZh}</span>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#eff6ff] px-2 py-0.5 text-[11px] font-semibold text-[#1d4ed8]">
                      AI 原创策展 · {activeSections.length || concept.sectionCount || 6} 屏
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#475569]">
                    {concept.designRationaleZh}
                  </p>
                </div>
              );
            })()}

            {/* Mobile Bezel Frame Containing Seamless Edge-to-Edge Poster Modules */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="shrink-0 overflow-hidden rounded-[26px] border border-[#dad6cb] bg-white p-2 shadow-[0_26px_70px_rgba(24,24,27,0.14)]"
            >
              <div className="flex w-[435px] flex-col overflow-hidden rounded-[18px] bg-[#f4efe6]">
                {hasVisualSections ? (
                  activeSections.map((sec) => (
                    <PosterSectionFrame
                      key={sec.id}
                      section={sec}
                      globalCss={activeGlobalCss}
                      photos={activePhotos}
                      interactMode={interactMode}
                      selectedTarget={selectedTarget}
                      isBuildingNow={isGenerating && streamState.buildingSectionId === sec.id}
                      isUpdatingNow={editingSectionId === sec.id}
                      isReshootingSlot={Boolean(sec.slotKey && reshootingSlotKey === sec.slotKey)}
                      onSelectTarget={onSelectTargetForAgent}
                      onDirectEditText={(elementPath, nextText) =>
                        onDirectEditSectionText(sec.id, elementPath, nextText)
                      }
                      onQuickSendTargetEdit={onQuickSendTargetEdit}
                      onForwardWheel={handleForwardWheel}
                      onReshoot={
                        sec.slotKey
                          ? () => void onReshootPhotoSlot(sec.slotKey!)
                          : undefined
                      }
                      onReplaceFile={
                        sec.slotKey
                          ? (file) => void onReplacePhotoSlotLocal(sec.slotKey!, file)
                          : undefined
                      }
                    />
                  ))
                ) : (
                  <div className="flex flex-col items-center justify-center p-10 text-center">
                    <p className="text-[14px] text-[#52525b]">
                      这是旧版格式详情页，点击上方「补充参数重搭」升级为新版 6 屏满幅海报可定点编辑模式。
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Floating Quick Up/Down Screen Scroll Buttons (Bottom-Right of Detail Stage) */}
        {hasVisualSections && !showCodeDrawer && (
          <div className="absolute bottom-4 right-4 z-25 flex flex-col gap-1.5 rounded-full border border-[#e5e7eb] bg-white/95 p-1 shadow-lg backdrop-blur-md">
            <button
              type="button"
              onClick={() => scrollStepByScreen(-1)}
              title="向上滑动一屏"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#52525b] hover:bg-[#18181b] hover:text-white"
            >
              <ChevronUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollStepByScreen(1)}
              title="向下滑动一屏"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#52525b] hover:bg-[#18181b] hover:text-white"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Discreet Optional Slide-Over HTML Drawer (Only shown if user explicitly clicks </> icon) */}
      {showCodeDrawer && (
        <div className="absolute inset-y-0 right-0 z-40 flex w-[420px] max-w-[85%] flex-col border-l border-[#e5e7eb] bg-[#141417] text-[#e4e4e7] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
            <span className="font-mono text-[13px] font-semibold text-white">
              底层 HTML 源码（选配查看）
            </span>
            <button
              type="button"
              onClick={() => setShowCodeDrawer(false)}
              className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            value={fullHtml}
            onChange={(e) => onUpdateHtmlManual(e.target.value)}
            spellCheck={false}
            className="min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[14px] leading-relaxed text-[#d4d4d8] outline-none"
          />
        </div>
      )}
    </div>
  );
};
