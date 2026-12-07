import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';

interface Viewer360MotoProps {
  frames: string[];
  alt: string;
  modelKey: number | string;
  webpSrc?: string;
  fallbackSrc?: string;
  badgeText?: string;
  rotateLeftLabel?: string;
  rotateRightLabel?: string;
  preloadFrames?: boolean;
  emptyLabel?: string;
  onImageError?: (failedSrc: string) => void;
}

const DRAG_SENSITIVITY_PX = 12;

export function Viewer360Moto({
  frames,
  alt,
  modelKey,
  webpSrc,
  fallbackSrc,
  badgeText = '360° • Arraste para girar',
  rotateLeftLabel = 'Girar moto para a esquerda',
  rotateRightLabel = 'Girar moto para a direita',
  preloadFrames = true,
  emptyLabel,
  onImageError,
}: Viewer360MotoProps) {
  const [failedSet, setFailedSet] = useState<Record<string, boolean>>({});
  const validFrames = useMemo(() => {
    const cleaned = frames.filter((src) => Boolean(src) && !failedSet[src]);
    if (cleaned.length > 0) return cleaned;
    return fallbackSrc && !failedSet[fallbackSrc] ? [fallbackSrc] : [];
  }, [frames, failedSet, fallbackSrc]);

  const framesSignature = useMemo(() => validFrames.join('|'), [validFrames]);
  const [index, setIndex] = useState(0);
  const startXRef = useRef<number | null>(null);
  const draggingRef = useRef(false);

  // Reinicia sempre no primeiro ângulo ao trocar o modelo ou sequência
  useEffect(() => {
    setIndex(0);
    startXRef.current = null;
    draggingRef.current = false;
  }, [modelKey, framesSignature]);

  // Pré-carrega frames apenas do modelo ativo/adjacente para giro fluido sem piscar
  useEffect(() => {
    if (!preloadFrames || validFrames.length <= 1) return;
    let cancelled = false;
    const preloaded: HTMLImageElement[] = [];

    for (const src of validFrames) {
      if (cancelled) break;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = src;
      preloaded.push(img);
    }

    return () => {
      cancelled = true;
      preloaded.length = 0;
    };
  }, [preloadFrames, validFrames]);

  const totalFrames = validFrames.length;
  const isInteractive360 = totalFrames > 1;
  const safeIndex = totalFrames > 0 ? ((index % totalFrames) + totalFrames) % totalFrames : 0;
  const currentSrc = totalFrames > 0 ? validFrames[safeIndex] : '';

  const step = useCallback(
    (delta: number) => {
      if (totalFrames <= 1) return;
      setIndex((prev) => (prev + delta + totalFrames) % totalFrames);
    },
    [totalFrames]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive360) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    startXRef.current = e.clientX;
    draggingRef.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive360 || !draggingRef.current || startXRef.current === null) return;
    e.stopPropagation();
    const diff = e.clientX - startXRef.current;
    if (Math.abs(diff) >= DRAG_SENSITIVITY_PX) {
      const steps = Math.trunc(Math.abs(diff) / DRAG_SENSITIVITY_PX);
      const dir = diff > 0 ? -1 : 1;
      step(dir * steps);
      startXRef.current = e.clientX;
    }
  };

  const endDrag = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current && e) {
      e.stopPropagation();
    }
    startXRef.current = null;
    draggingRef.current = false;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isInteractive360) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      step(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      step(1);
    }
  };

  if (!currentSrc) {
    return (
      <div className="flex h-[250px] w-full items-center justify-center rounded-xl bg-surface-neutral text-sm font-semibold text-ink-muted sm:h-[310px] lg:h-[416px]">
        {emptyLabel || alt}
      </div>
    );
  }

  const useWebpSource = Boolean(webpSrc && !isInteractive360 && currentSrc === fallbackSrc);

  return (
    <div
      role={isInteractive360 ? 'region' : undefined}
      aria-label={isInteractive360 ? `${alt} — ${badgeText}` : undefined}
      tabIndex={isInteractive360 ? 0 : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
      onKeyDown={handleKeyDown}
      onDragStart={(e) => e.preventDefault()}
      style={
        isInteractive360
          ? { touchAction: 'pan-y', userSelect: 'none', WebkitUserSelect: 'none' }
          : undefined
      }
      className={`relative flex h-[250px] w-full items-center justify-center overflow-hidden bg-white p-1.5 sm:h-[310px] sm:p-2 lg:h-[416px] lg:p-2.5 focus:outline-none ${
        isInteractive360 ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      {useWebpSource ? (
        <picture className="flex h-full w-full items-center justify-center">
          <source srcSet={webpSrc} type="image/webp" />
          <img
            src={currentSrc}
            alt={alt}
            width={640}
            height={480}
            loading="lazy"
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => {
              setFailedSet((prev) => ({ ...prev, [currentSrc]: true }));
              onImageError?.(currentSrc);
            }}
            className="h-full w-full select-none object-contain"
          />
        </picture>
      ) : (
        <img
          src={currentSrc}
          alt={isInteractive360 ? `${alt} (${safeIndex + 1}/${totalFrames})` : alt}
          width={640}
          height={480}
          loading={isInteractive360 ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => {
            setFailedSet((prev) => ({ ...prev, [currentSrc]: true }));
            onImageError?.(currentSrc);
          }}
          className="h-full w-full select-none object-contain"
        />
      )}

      {isInteractive360 && (
        <div
          data-html2canvas-ignore="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-10 flex items-center justify-between gap-2"
        >
          <div className="pointer-events-none inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-gray-200 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-gray-700 shadow-sm">
            <span>{badgeText}</span>
            <span className="text-[10px] font-bold text-gray-500 tabular-nums">
              {safeIndex + 1}/{totalFrames}
            </span>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                step(-1);
              }}
              title={rotateLeftLabel}
              aria-label={rotateLeftLabel}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-gray-200 bg-white/95 text-gray-700 shadow-sm transition-colors hover:border-[#C8102E] hover:text-[#C8102E]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                step(1);
              }}
              title={rotateRightLabel}
              aria-label={rotateRightLabel}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-gray-200 bg-white/95 text-gray-700 shadow-sm transition-colors hover:border-[#C8102E] hover:text-[#C8102E]"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
