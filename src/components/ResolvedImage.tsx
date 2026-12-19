import React, { useEffect, useState } from 'react';
import {
  getCachedThumbUrl,
  isThumbPackRef,
  resolveThumbPackUrl,
} from '../utils/thumbPackLoader';

export function useResolvedImageUrl(src?: string | null): {
  resolvedUrl: string | null;
  failed: boolean;
} {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() =>
    getCachedThumbUrl(src)
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedUrl(null);
      return;
    }

    const immediate = getCachedThumbUrl(src);
    if (immediate !== null || !isThumbPackRef(src)) {
      setResolvedUrl(immediate);
      return;
    }

    let cancelled = false;
    setResolvedUrl(null);
    resolveThumbPackUrl(src)
      .then((url) => {
        if (!cancelled) {
          setResolvedUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [src]);

  return { resolvedUrl, failed };
}

interface ResolvedImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  fallback?: React.ReactNode;
}

export const ResolvedImage: React.FC<ResolvedImageProps> = ({
  src,
  fallback = null,
  onError,
  ...rest
}) => {
  const { resolvedUrl, failed } = useResolvedImageUrl(src);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src, resolvedUrl]);

  if (!src || failed || imgError) {
    return <>{fallback}</>;
  }

  if (!resolvedUrl) {
    return (
      <div
        aria-hidden="true"
        className="w-full h-full bg-zinc-200/40 animate-pulse"
      />
    );
  }

  return (
    <img
      {...rest}
      src={resolvedUrl}
      onError={(e) => {
        setImgError(true);
        onError?.(e);
      }}
    />
  );
};
