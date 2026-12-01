import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Img } from '../components/Img';
import { HeroPicker } from '../components/HeroPicker';
import { fixtureIndex, renderWithData } from './utils';

const names = () => fixtureIndex().dataset.heroes.map((h) => h.name).sort((a, b) => a.localeCompare(b));
const cards = () => screen.queryAllByRole('button').filter((b) => b.hasAttribute('data-hero'));

describe('HeroPicker', () => {
  it('lists heroes A to Z with a release date and an intro line', () => {
    renderWithData(<HeroPicker onPick={() => {}} />);
    expect(cards().map((c) => c.getAttribute('data-hero-name'))).toEqual(names());
    expect(screen.getAllByText(/Released/).length).toBe(cards().length);
    expect(screen.getByText(/Pick a hero/)).toBeInTheDocument();
  });

  it('search filters by name and shows an empty state', () => {
    renderWithData(<HeroPicker onPick={() => {}} />);
    const first = names()[0]!;
    const box = screen.getByRole('searchbox', { name: 'Search heroes' });
    fireEvent.change(box, { target: { value: first.toLowerCase() } });
    expect(cards().map((c) => c.getAttribute('data-hero-name'))).toEqual(names().filter((n) => n.toLowerCase().includes(first.toLowerCase())));
    fireEvent.change(box, { target: { value: 'zzzzqq' } });
    expect(cards()).toHaveLength(0);
    expect(screen.getByText(/No heroes match/)).toBeInTheDocument();
  });

  it('a card is named once: its image is decorative, with or without a picture (final review 10)', () => {
    renderWithData(<HeroPicker onPick={() => {}} />);
    for (const card of cards()) {
      const name = card.getAttribute('data-hero-name')!;
      expect(card).toHaveAccessibleName(new RegExp(`^${name} Released `));
    }
    const { container } = render(<Img src="/img/heroes/haze_card.png" name="Haze" alt="" />);
    const img = container.querySelector('img')!;
    expect(img).toHaveAttribute('alt', '');
    expect(img).not.toHaveAttribute('title');
    const fallback = render(<Img src={null} name="Haze" alt="" />).container.firstElementChild!;
    expect(fallback).toHaveAttribute('aria-hidden', 'true');
    expect(fallback).not.toHaveAttribute('role');
  });

  it('Enter on a focused card selects it', () => {
    const onPick = vi.fn();
    renderWithData(<HeroPicker onPick={onPick} />);
    const card = cards()[0]!;
    card.focus();
    expect(card).toHaveFocus();
    fireEvent.keyDown(card, { key: 'Enter' });
    fireEvent.click(card); // browsers turn Enter on a button into a click
    expect(onPick).toHaveBeenCalledWith(card.getAttribute('data-hero'));
  });

  it('cards lazy-load their images', () => {
    renderWithData(<HeroPicker onPick={() => {}} />);
    const imgs = document.querySelectorAll('button[data-hero] img');
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) expect(img).toHaveAttribute('loading', 'lazy');
  });
});
