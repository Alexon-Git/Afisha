'use client';

import { useEffect, useRef, useState } from 'react';
import { imagePath } from '../domain/safety';
import { isBrokenImage, isFailed } from '../domain/poster';

export function Poster({ url, title }: { url: string | null; title: string }) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const ref = useRef<HTMLImageElement>(null);
  const source = imagePath(url);
  const failed = isFailed(failedSource, source);
  useEffect(() => {
    if (source && isBrokenImage(ref.current)) setFailedSource(source);
  }, [source]);
  return <div className="poster">
    {source && !failed
      ? <img ref={ref} src={source} alt={`Афиша «${title}»`} loading="lazy" onError={() => setFailedSource(source)} width={720} height={480} />
      : <div className="poster-fallback" aria-label="Изображение отсутствует"><span>Бизнес<br />Афиша</span><span className="poster-city">Новосибирск</span></div>}
  </div>;
}
