import { useState } from 'react';

export function ProfileAvatar({ photoURL, nickname }: { photoURL?: string; nickname?: string }) {
  const [failedURL, setFailedURL] = useState<string | null>(null);
  if (photoURL && photoURL !== failedURL) {
    return (
      <img
        src={photoURL}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailedURL(photoURL)}
        className="size-8 rounded-full bg-neutral-100 object-cover"
      />
    );
  }
  return (
    <span className="flex size-8 items-center justify-center rounded-full bg-neutral-900 text-xs text-white">
      {nickname?.charAt(0) || 'U'}
    </span>
  );
}
