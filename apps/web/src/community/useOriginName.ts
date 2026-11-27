import { useEffect, useState } from 'react';
import type { CommunityBuildsFile } from '@dbm/schema';
import type { BuildOrigin } from '../state/build';
import { buildName, knownName } from './open';

/** Name for a build opened from a link: the loaded list first, then the bundled snapshot (its own lazy chunk). */
export function useOriginName(origin: BuildOrigin | undefined): string | null {
  const id = origin?.id;
  const have = origin?.name ?? (id !== undefined ? knownName(id) : undefined) ?? null;
  const [found, setFound] = useState<{ id: number; name: string } | null>(null);
  useEffect(() => {
    if (id === undefined || have !== null) return;
    let live = true;
    import('@data/builds.json').then(
      (mod) => {
        const b = (mod.default as unknown as CommunityBuildsFile).builds.find((x) => x.id === id);
        if (live && b) setFound({ id, name: buildName(b) });
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [id, have]);
  if (have !== null) return have;
  return found && found.id === id ? found.name : null;
}
