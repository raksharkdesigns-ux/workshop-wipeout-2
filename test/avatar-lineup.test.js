import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AVATAR_IDS } from '../src/avatar-ids.js';

const mainPath = fileURLToPath(new URL('../src/main.js', import.meta.url));
const avatarsPath = fileURLToPath(new URL('../public/avatars/', import.meta.url));
const main = readFileSync(mainPath, 'utf8');
const expectedAvatarIds = Array.from({ length: 16 }, (_, index) => index + 1);

describe('individual PNG avatar lineup', () => {
  it('uses all sixteen unique avatar IDs for runtime portraits and picker options', () => {
    expect(AVATAR_IDS).toEqual(expectedAvatarIds);
    expect(main).toContain(".png`;");
    expect(main).toContain('AVATAR_IDS.map');
    expect(main).not.toContain('.webp');
    expect(readdirSync(avatarsPath).filter((file) => file.endsWith('.png')).sort()).toEqual(
      expectedAvatarIds.map((avatar) => `${String(avatar).padStart(2, '0')}.png`),
    );
    for (const avatar of AVATAR_IDS) {
      expect(existsSync(`${avatarsPath}${String(avatar).padStart(2, '0')}.png`)).toBe(true);
    }
  });

  it('keeps actual transparent pixels in every PNG avatar', () => {
    const result = execFileSync('python3', ['-c', `
from pathlib import Path
from PIL import Image
for path in sorted(Path(r'''${avatarsPath}''').glob('*.png')):
    image = Image.open(path).convert('RGBA')
    alpha = image.getchannel('A')
    if alpha.getextrema()[0] != 0:
        raise SystemExit(f'{path.name} does not have a fully transparent background')
    if alpha.getextrema()[1] < 250:
        raise SystemExit(f'{path.name} does not retain an opaque portrait')
`], { encoding: 'utf8' });
    expect(result).toBe('');
  });

  it('uses the requested lineup instruction', () => {
    expect(main).toContain('Pick yourself from the lineup below.');
    expect(main).not.toContain('Your workshop look');
  });
});
