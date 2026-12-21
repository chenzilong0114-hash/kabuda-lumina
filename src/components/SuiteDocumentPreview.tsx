import React, { useEffect, useRef, useState } from 'react';
import type { LayerNode, StudioDocument } from '../types/document';
import { toLocalThumbUrl } from '../services/localMediaUrl';

interface SuiteDocumentPreviewProps {
  doc: StudioDocument;
  className?: string;
}

function normalizeDataMime(url: string): string {
  if (url.startsWith('data:application/octet-stream;base64,')) {
    const body = url.slice('data:application/octet-stream;base64,'.length);
    const mime = body.startsWith('iVBOR')
      ? 'image/png'
      : body.startsWith('UklGR')
        ? 'image/webp'
        : 'image/jpeg';
    return `data:${mime};base64,${body}`;
  }
  return url;
}

function resolveSvgUrl(layer: LayerNode): string | undefined {
  if (layer.imageDataUrl) return layer.imageDataUrl;
  if (layer.svgContent) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(layer.svgContent.trim())}`;
  }
  return undefined;
}

/**
 * Live 1:1 proportional multi-layer preview of any `StudioDocument`.
 * Uses a CSS-scaled virtual artboard (`doc.width × doc.height`) so backdrop,
 * positioned jewelry cutout, SVG stickers, and editable text/price layers
 * update instantaneously with zero WebGL context overhead.
 */
export const SuiteDocumentPreview: React.FC<SuiteDocumentPreviewProps> = ({
  doc,
  className = '',
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.2);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 4 && doc.width > 0) {
        setScale(rect.width / doc.width);
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc.width, doc.height]);

  return (
    <div
      ref={hostRef}
      className={`relative w-full select-none overflow-hidden bg-[#10121a] ${className}`}
      style={{
        aspectRatio: `${Math.max(1, doc.width)} / ${Math.max(1, doc.height)}`,
      }}
    >
      <div
        className="pointer-events-none absolute left-0 top-0 origin-top-left overflow-hidden"
        style={{
          width: doc.width,
          height: doc.height,
          transform: `scale(${scale})`,
        }}
      >
        {doc.layers.map((layer) => {
          if (!layer.visible || layer.type === 'adjustment') return null;

          const baseStyle: React.CSSProperties = {
            position: 'absolute',
            left: layer.transform.x,
            top: layer.transform.y,
            opacity: layer.opacity,
            transformOrigin: '0 0',
            transform: `rotate(${layer.transform.rotation}deg) scale(${layer.transform.scaleX}, ${layer.transform.scaleY})`,
          };

          if (layer.type === 'raster' && layer.imageDataUrl) {
            const w =
              layer.naturalWidth ??
              (layer.role === 'background' ? doc.width : 512);
            const h =
              layer.naturalHeight ??
              (layer.role === 'background' ? doc.height : 512);
            return (
              <img
                key={layer.id}
                src={
                  layer.role === 'background'
                    ? toLocalThumbUrl(normalizeDataMime(layer.imageDataUrl), 640)
                    : normalizeDataMime(layer.imageDataUrl)
                }
                alt={layer.name}
                loading="lazy"
                decoding="async"
                draggable={false}
                style={{
                  ...baseStyle,
                  width: w,
                  height: h,
                  objectFit: layer.role === 'background' ? 'cover' : 'contain',
                }}
              />
            );
          }

          if (layer.type === 'svg_overlay') {
            const url = resolveSvgUrl(layer);
            if (!url) return null;
            return (
              <img
                key={layer.id}
                src={url}
                alt={layer.name}
                draggable={false}
                style={{
                  ...baseStyle,
                  width: layer.naturalWidth ?? 320,
                  height: layer.naturalHeight ?? 128,
                  objectFit: 'contain',
                }}
              />
            );
          }

          if (layer.type === 'vector_text' && layer.textData) {
            const td = layer.textData;
            return (
              <div
                key={layer.id}
                style={{
                  ...baseStyle,
                  fontFamily: td.fontFamily,
                  fontSize: td.fontSize,
                  fontWeight: td.fontWeight as React.CSSProperties['fontWeight'],
                  color: td.color,
                  letterSpacing: `${td.letterSpacing}px`,
                  lineHeight: td.lineHeight,
                  textAlign: td.align,
                  backgroundColor: td.backgroundColor,
                  padding: td.padding ? `${td.padding}px` : undefined,
                  borderRadius: td.borderRadius ? `${td.borderRadius}px` : undefined,
                  whiteSpace: 'pre',
                }}
              >
                {td.text}
              </div>
            );
          }

          return null;
        })}
      </div>
    </div>
  );
};
