import { AvatarImage } from '@/components/ui/avatar';
import { useAvatarUrl } from '@/hooks/useAvatarUrl';

interface SignedAvatarImageProps {
  /** Stored avatar path (or legacy full URL) from `profiles.avatar_url`. */
  path: string | null | undefined;
  alt?: string;
}

/**
 * Renders an <AvatarImage> using a signed URL resolved from the private
 * `avatars` storage bucket. Use inside <Avatar> wrappers in list rows.
 */
const SignedAvatarImage = ({ path, alt }: SignedAvatarImageProps) => {
  const url = useAvatarUrl(path);
  return <AvatarImage src={url || ''} alt={alt} />;
};

export default SignedAvatarImage;
