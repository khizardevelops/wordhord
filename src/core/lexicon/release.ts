/**
 * Where published packs live. Packs are release assets, not extension resources: they are
 * large, separately versioned, and licensed CC BY-SA rather than AGPL.
 *
 * `packs-v1` is created from `packs/manifest.json` plus the pack, meta and NOTICE files.
 * A build that points at a fork should override this constant and the fixed GitHub hosts in
 * `wxt.config.ts`.
 */
export const PACK_RELEASE_BASE_URL =
  'https://github.com/khizardevelops/wordhord/releases/download/packs-v1';

const PLACEHOLDER = 'OWNER';

export function isPackReleaseConfigured(baseUrl: string = PACK_RELEASE_BASE_URL): boolean {
  if (baseUrl.includes(`/${PLACEHOLDER}/`)) {
    return false;
  }
  try {
    return new URL(baseUrl).protocol === 'https:';
  } catch {
    return false;
  }
}
