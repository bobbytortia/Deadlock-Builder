import { act, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import type { AbilityState } from '@dbm/schema';
import { AbilityCard } from '../AbilityCard';
import { EmptyTile, ItemTile } from '../ItemTile';
import { StatCard } from '../StatCard';
import { useTransientDelta } from '../useTransientDelta';

afterEach(() => vi.useRealTimers());

describe('StatCard', () => {
  it('shows the label and formatted value as siblings in one card', () => {
    render(<StatCard label="Weapon DPS" value={412.04} />);
    const label = screen.getByText('Weapon DPS');
    expect(label.parentElement).toHaveTextContent('412.0');
    expect(screen.queryByRole('img', { name: 'approximate' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('stat-delta')).not.toBeInTheDocument();
  });

  it('shows an em dash for null and accepts ready-made text with a unit', () => {
    const { rerender } = render(<StatCard label="EHP" value={null} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    rerender(<StatCard label="Weapon damage" value="38" unit="%" />);
    expect(screen.getByText('Weapon damage').parentElement).toHaveTextContent('38%');
  });

  it('shows a signed delta with a direction mark', () => {
    const { rerender } = render(<StatCard label="Combo" value={3180} delta={38} />);
    expect(screen.getByTestId('stat-delta')).toHaveTextContent('+38.0 ▲');
    expect(screen.getByTestId('stat-delta').className).toContain('up');
    rerender(<StatCard label="Combo" value={3180} delta={-250} />);
    expect(screen.getByTestId('stat-delta')).toHaveTextContent('−250 ▼');
    expect(screen.getByTestId('stat-delta').className).toContain('down');
  });

  it('the approximate dot lists the assumption ids', () => {
    render(<StatCard label="Weapon DPS" value={1} approximate assumptions={['A3', 'A7']} size="lg" />);
    const dot = screen.getByRole('img', { name: 'approximate' });
    const tip = screen.getByRole('tooltip');
    expect(dot.parentElement).toHaveAttribute('aria-describedby', tip.id);
    expect(tip).toHaveTextContent('A3');
    expect(tip).toHaveTextContent('A7');
  });
});

describe('useTransientDelta', () => {
  it('reports a change for the given time, then clears; ignores the first value', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v }) => useTransientDelta(v, 2000), { initialProps: { v: 100 as number | null } });
    expect(result.current).toBeNull();
    rerender({ v: 138 });
    expect(result.current).toBe(38);
    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(result.current).toBe(38);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBeNull();
    rerender({ v: null });
    rerender({ v: 50 });
    expect(result.current).toBeNull();
  });

  it('restarts the clock on a new change and survives a tiny jitter', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v }) => useTransientDelta(v, 2000), { initialProps: { v: 10 } });
    rerender({ v: 20 });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    rerender({ v: 25 });
    expect(result.current).toBe(5);
    rerender({ v: 25.001 });
    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(result.current).toBe(5);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBeNull();
  });
});

describe('ItemTile', () => {
  it('is a button named with cost, framed by its category, showing the tier', () => {
    const onClick = vi.fn();
    render(<ItemTile name="Tesla Bullets" image={null} category="weapon" tier={3} cost={3200} onClick={onClick} />);
    const b = screen.getByRole('button', { name: 'Tesla Bullets, 3200 souls' });
    expect(b).toHaveAttribute('data-category', 'weapon');
    expect(b.className).toContain('weapon');
    expect(b).toHaveTextContent('III');
    expect(b).toHaveTextContent('3 200');
    // a null image falls back to a text label
    expect(within(b).getByTestId('img-fallback')).toHaveTextContent('Tesla Bullets');
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('owned and disabled tiles are disabled; affordable is marked', () => {
    const { rerender } = render(<ItemTile name="Mystic Burst" image={null} category="spirit" cost={1250} state="owned" onClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'Mystic Burst, 1250 souls (owned)' })).toBeDisabled();
    rerender(<ItemTile name="Mystic Burst" image={null} category="spirit" state="disabled" onClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'Mystic Burst' })).toBeDisabled();
    rerender(<ItemTile name="Mystic Burst" image={null} category="spirit" state="affordable" onClick={() => {}} />);
    const b = screen.getByRole('button', { name: 'Mystic Burst' });
    expect(b).toBeEnabled();
    expect(b).toHaveAttribute('data-state', 'affordable');
  });

  it('without onClick it is not a button; EmptyTile shows its label', () => {
    render(
      <>
        <ItemTile name="Extra Health" image={null} category="vitality" data-testid="slot" />
        <EmptyTile label="Slot 2" data-testid="empty" />
      </>,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByTestId('slot')).toHaveTextContent('Extra Health');
    expect(screen.getByTestId('empty')).toHaveTextContent('Slot 2');
  });
});

describe('AbilityCard', () => {
  function Harness({ start = 'locked' as AbilityState }) {
    const [st, setSt] = useState<AbilityState>(start);
    return <AbilityCard name="Sleep Dagger" image={null} state={st} onChange={setSt} ultimate badges={<span>approximate</span>} />;
  }

  it('has a named pip group with one pressed state', () => {
    render(<Harness />);
    const group = screen.getByRole('group', { name: 'Sleep Dagger state' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Locked', 'Base', 'Tier 1', 'Tier 2', 'Tier 3']);
    expect(within(group).getByRole('button', { name: 'Locked' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Ultimate')).toBeInTheDocument();
    expect(screen.getByText('approximate')).toBeInTheDocument();
  });

  it('clicking a pip sets that state and lights the pips up to it', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Tier 2' }));
    expect(screen.getByRole('button', { name: 'Tier 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Locked' })).toHaveAttribute('aria-pressed', 'false');
    const lit = screen.getAllByRole('button').filter((b) => b.className.includes('lit')).map((b) => b.getAttribute('aria-label'));
    expect(lit).toEqual(['Base', 'Tier 1', 'Tier 2']);
    fireEvent.click(screen.getByRole('button', { name: 'Base' }));
    expect(screen.getByRole('button', { name: 'Base' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('pips are read-only without onChange', () => {
    render(<AbilityCard name="Smoke Bomb" image={null} state={1} />);
    expect(screen.getByRole('button', { name: 'Tier 1' })).toBeDisabled();
  });
});
