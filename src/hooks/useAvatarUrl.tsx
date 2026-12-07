import { useEffect, useState } from 'react';
import { getAvatarSignedUrl } from '@/lib/neon-admin';

/**
 * Resolves a stored avatar path (or full URL) into a usable signed URL
 * from the private `avatars` Neon Object Storage bucket. Falls back to the
 * original value if it already looks like a full URL (legacy data).
 */
export const useAvatarUrl = (avatarPath: string | null | undefined): string | undefined => {
  const [url, setUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    const resolve = async () => {
      if (!avatarPath) {
        setUrl(undefined);
        return;
      }
      // Legacy: stored as full URL
      if (/^https?:\/\//i.test(avatarPath)) {
        setUrl(avatarPath);
        return;
      }
      const signed = await getAvatarSignedUrl(avatarPath);
      if (cancelled) return;
      setUrl(signed ?? undefined);
    };

    resolve();
    return () => {
      cancelled = true;
    };
  }, [avatarPath]);

  return url;
};
