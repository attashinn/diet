import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

/**
 * Resolves a stored avatar path (or full URL) into a usable signed URL
 * from the private `avatars` storage bucket. Falls back to the original
 * value if it already looks like a full URL (legacy data).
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
      const { data, error } = await supabase.storage
        .from('avatars')
        .createSignedUrl(avatarPath, 3600);
      if (cancelled) return;
      if (error || !data) {
        setUrl(undefined);
        return;
      }
      setUrl(data.signedUrl);
    };

    resolve();
    return () => {
      cancelled = true;
    };
  }, [avatarPath]);

  return url;
};
