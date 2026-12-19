import { useEffect, useRef, useState } from 'react';
import type { Renderer } from '../renderer';
import { Skeleton } from './ui/skeleton';

export type SampleSource = { key: string; data?: Uint8Array } | { family: string };
export interface FontSample {
  renderer: Renderer;
  text: string;
  emoji?: string;
}

export function FontPreview({ renderer, source, text, emoji }: FontSample & { source: SampleSource }) {
  const container = useRef<HTMLSpanElement>(null);
  const [svg, setSvg] = useState<string | null>();
  const key = 'key' in source ? source.key : undefined;
  const data = 'data' in source ? source.data : undefined;

  useEffect(() => {
    if (!key) return;
    setSvg(undefined);
    // Only fetch and render fonts as their rows come into view.
    let cancel: (() => void) | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (data) renderer.addFont(key, data);
      cancel = renderer.previewFont(key, text, emoji, setSvg);
    });
    observer.observe(container.current!);
    return () => { observer.disconnect(); cancel?.(); };
  }, [renderer, key, data, text, emoji]);

  return (
    <span ref={container} aria-hidden="true" className="flex h-8 w-full items-center overflow-hidden">
      {'family' in source ? (
        <span className="truncate text-xl font-normal" style={{ fontFamily: JSON.stringify(source.family) }}>{text}</span>
      ) : svg === undefined ? (
        <Skeleton className="h-5 w-24" />
      ) : svg ? (
        <img alt="" className="h-7 max-w-full object-contain object-left" src={`data:image/svg+xml,${encodeURIComponent(svg)}`} />
      ) : (
        <span className="text-xs text-muted-foreground">Preview unavailable</span>
      )}
    </span>
  );
}
