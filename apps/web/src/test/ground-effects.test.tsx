import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TargetPanel } from '../components/TargetPanel';
import { emptyBuild } from '../state/build';
import { decodeBuild, encodeBuild, encodeHash, fromBase64Url, parseHash } from '../state/share';
import type { AppState, BuildState } from '../state/build';
import { fixtureIndex } from './utils';

const idx = fixtureIndex();
const base = (gs: number): BuildState => ({ ...emptyBuild(), heroKey: 'hero_haze', combat: { distanceMeters: 0, headshotRate: 0, groundStaySeconds: gs } });

describe('time in ground effects', () => {
  it('slider shows the value and dispatches', () => {
    const dispatch = vi.fn();
    render(<TargetPanel build={base(1.5)} dispatch={dispatch} />);
    expect(screen.getByText(/Time in ground effects:/).textContent).toBe('Time in ground effects: 1.5 s');
    expect(screen.getByText("Raise it if they're stunned, rooted or slowed.")).toBeTruthy();
    const s = screen.getByLabelText(/Time in ground effects/) as HTMLInputElement;
    expect([s.min, s.max, s.step]).toEqual(['0', '10', '0.5']);
    fireEvent.change(s, { target: { value: '3' } });
    expect(dispatch).toHaveBeenCalledWith({ type: 'setCombat', patch: { groundStaySeconds: 3 } });
  });

  it('keeps it out of the collapsed summary', () => {
    const { container } = render(<TargetPanel build={base(4)} dispatch={() => {}} defaultOpen={false} />);
    const meta = container.textContent!.match(/Training dummy · [^T]*?headshots/)![0];
    expect(meta).not.toMatch(/ground|4 s/);
  });

  it('share omits gs at 1.5, writes and reads gs 3, and a link without gs loads 1.5', () => {
    expect(encodeBuild(idx, base(1.5))).not.toHaveProperty('gs');
    const enc = encodeBuild(idx, base(3))!;
    expect(enc.gs).toBe(3);
    expect(decodeBuild(idx, enc).state.combat.groundStaySeconds).toBe(3);
    const { gs: _gs, ...without } = enc;
    expect(decodeBuild(idx, without).state.combat.groundStaySeconds).toBe(1.5);
  });

  it('both sides of a compare link write gs, and the compare view reads it back (combat is shared)', () => {
    const app: AppState = { mode: 'compare', left: base(3), right: base(3) };
    const hash = encodeHash(idx, app);
    const payload = JSON.parse(fromBase64Url(hash.slice(3)));
    expect(payload.l.gs).toBe(3);
    expect(payload.r.gs).toBe(3);
    const r = parseHash(idx, hash);
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.state.left.combat.groundStaySeconds).toBe(3);
      expect(r.state.right.combat.groundStaySeconds).toBe(3);
    }
  });

  it('rejects gs out of range as a bad link', () => {
    const enc = { ...encodeBuild(idx, base(3))!, gs: 31 };
    const hash = encodeHash(idx, { mode: 'build', left: base(3), right: emptyBuild() });
    expect(hash.startsWith('#b=')).toBe(true);
    expect(parseHash(idx, '#b=' + btoa(JSON.stringify(enc)).replace(/=+$/, '')).kind).toBe('error');
  });
});
