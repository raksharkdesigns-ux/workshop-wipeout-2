import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const stylePath = fileURLToPath(new URL('../src/style.css', import.meta.url));
const css = readFileSync(stylePath, 'utf8');

describe('individual avatar portrait styling', () => {
  it('contains each supplied portrait instead of cropping it to fill the circle', () => {
    expect(css).toMatch(/\.portrait img\{[^}]*object-fit:contain/);
  });

  it('places transparent portrait pixels over an opaque plain backdrop, never a background image', () => {
    expect(css).toMatch(/\.portrait\{[^}]*background-color:var\(--portrait-backdrop\)[^}]*background-image:none/);
    expect(css).toMatch(/--portrait-backdrop:#[0-9a-f]{6}/);
  });
});
