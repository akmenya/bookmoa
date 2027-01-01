type Target = 'guest' | 'comment' | 'review' | 'memo' | 'thought' | 'recommendation';

export function alertAnchor(target: Target, ...ids: string[]) {
  return 'alert-' + target + '-' + ids.map(encodeURIComponent).join(':');
}
