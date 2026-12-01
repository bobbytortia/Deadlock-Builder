import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Badge } from '../Badge';
import { Button, IconButton } from '../Button';
import { Chip } from '../Chip';
import { Divider } from '../Divider';
import { Panel, PanelHeader } from '../Panel';
import { SectionTitle } from '../SectionTitle';
import { Skeleton } from '../Skeleton';
import { Tooltip } from '../Tooltip';

describe('Panel and PanelHeader', () => {
  it('is a named region with a heading, meta and actions', () => {
    render(
      <Panel label="Items" brackets>
        <PanelHeader title="Items" meta="3 / 12" actions={<button>Clear</button>} />
      </Panel>,
    );
    const region = screen.getByRole('region', { name: 'Items' });
    expect(region.className).toContain('brackets');
    expect(screen.getByRole('heading', { level: 2, name: 'Items' })).toBeInTheDocument();
    expect(region).toHaveTextContent('3 / 12');
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
  });

  it('renders a level-3 heading when asked', () => {
    render(<PanelHeader title="Target" level={3} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Target' })).toBeInTheDocument();
  });
});

describe('Button and IconButton', () => {
  it('defaults to type=button, applies the variant and handles clicks', () => {
    const onClick = vi.fn();
    render(<Button variant="primary" onClick={onClick}>Share</Button>);
    const b = screen.getByRole('button', { name: 'Share' });
    expect(b).toHaveAttribute('type', 'button');
    expect(b.className).toContain('primary');
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('does not fire when disabled', () => {
    const onClick = vi.fn();
    render(<Button disabled onClick={onClick}>Go</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('IconButton takes its accessible name from label and hides the glyph', () => {
    render(<IconButton label="Remove Tesla Bullets">&times;</IconButton>);
    const b = screen.getByRole('button', { name: 'Remove Tesla Bullets' });
    expect(b).toHaveAttribute('title', 'Remove Tesla Bullets');
    expect(b.querySelector('[aria-hidden="true"]')).toHaveTextContent('×');
  });
});

describe('Chip', () => {
  it('is static text without onClick', () => {
    render(<Chip tone="weapon">bullet</Chip>);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('bullet').className).toContain('weapon');
  });

  it('is a toggle button with aria-pressed when clickable', () => {
    const onClick = vi.fn();
    render(<Chip tone="spirit" selected onClick={onClick}>Spirit</Chip>);
    const b = screen.getByRole('button', { name: 'Spirit' });
    expect(b).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('Badge', () => {
  it('approximate lists every assumption id in its tooltip', () => {
    render(<Badge kind="approximate" assumptions={['A1', 'A2']} />);
    const pill = screen.getByText('approximate');
    expect(pill).toHaveAttribute('data-badge', 'approximate');
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('A1');
    expect(tip).toHaveTextContent('A2');
  });

  it('approximate without ids explains the source status', () => {
    render(<Badge kind="approximate" status="auto" />);
    expect(screen.getByRole('tooltip')).toHaveTextContent('This source is auto');
  });

  it('proven shows its label, with an optional tip', () => {
    render(<Badge kind="proven" tip="Checked against every combination" />);
    expect(screen.getByText('proven')).toBeInTheDocument();
    expect(screen.getByRole('tooltip')).toHaveTextContent('Checked against every combination');
  });
});

describe('Tooltip', () => {
  it('describes its trigger and keeps the text in the DOM', () => {
    render(<Tooltip content="Spirit power from boons">SP</Tooltip>);
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('Spirit power from boons');
    expect(screen.getByText('SP')).toHaveAttribute('aria-describedby', tip.id);
    expect(screen.getByText('SP')).toHaveAttribute('tabindex', '0');
  });

  it('can leave focus to an interactive child', () => {
    render(<Tooltip content="tip" focusable={false}><button>Item</button></Tooltip>);
    expect(screen.getByRole('button', { name: 'Item' }).parentElement).not.toHaveAttribute('tabindex');
  });
});

describe('SectionTitle and Divider', () => {
  it('SectionTitle renders the heading level and eyebrow', () => {
    render(<SectionTitle as="h3" eyebrow="Optimiser">Best build</SectionTitle>);
    expect(screen.getByRole('heading', { level: 3, name: 'Best build' })).toBeInTheDocument();
    expect(screen.getByText('Optimiser')).toBeInTheDocument();
  });

  it('Divider is a separator, named when labelled', () => {
    render(
      <>
        <Divider />
        <Divider label="breakdown" />
        <Divider ornament="chevron" />
      </>,
    );
    expect(screen.getAllByRole('separator')).toHaveLength(3);
    expect(screen.getByRole('separator', { name: 'breakdown' })).toHaveTextContent('breakdown');
  });
});

describe('Skeleton', () => {
  it('is hidden from assistive tech and takes a size', () => {
    const { container } = render(<Skeleton width={120} height={20} />);
    const el = container.querySelector('[data-skeleton]') as HTMLElement;
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el.style.width).toBe('120px');
    expect(el.style.height).toBe('20px');
  });

  it('renders several lines', () => {
    const { container } = render(<Skeleton lines={3} />);
    expect(container.querySelector('[data-skeleton]')!.children).toHaveLength(3);
  });
});
