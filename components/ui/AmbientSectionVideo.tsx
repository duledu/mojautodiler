'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';

interface NetworkInformationLike {
  readonly saveData?: boolean;
}

export default function AmbientSectionVideo() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [shouldPlayVideo, setShouldPlayVideo] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;

    const desktopMedia = window.matchMedia('(min-width: 768px)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;

    const canLoadVideo = () =>
      desktopMedia.matches && !reducedMotion.matches && !connection?.saveData;

    if (!canLoadVideo()) return;

    if (typeof IntersectionObserver === 'undefined') {
      const timer = globalThis.setTimeout(() => {
        if (canLoadVideo()) setShouldPlayVideo(true);
      }, 0);
      return () => globalThis.clearTimeout(timer);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          if (canLoadVideo()) {
            setShouldPlayVideo(true);
          }
          observer.disconnect();
        }
      },
      { rootMargin: '250px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="pointer-events-none absolute inset-0 -z-20" aria-hidden="true">
      <Image
        src="/test_11.jpg"
        alt=""
        fill
        sizes="100vw"
        quality={65}
        loading="lazy"
        className="h-full w-full object-cover opacity-90 saturate-[1.08] contrast-[1.04]"
      />
      {shouldPlayVideo && (
        <video
          autoPlay
          muted
          loop
          playsInline
          preload="none"
          className="absolute inset-0 h-full w-full object-cover opacity-90 saturate-[1.08] contrast-[1.04]"
          aria-hidden="true"
          tabIndex={-1}
        >
          <source src="/videos/mojautodiler-premium-bg.mp4" type="video/mp4" />
        </video>
      )}
    </div>
  );
}
