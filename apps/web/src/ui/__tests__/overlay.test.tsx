import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Drawer, Sheet } from '../Drawer';

function Harness({ kind, keepMounted = false }: { kind: 'drawer' | 'sheet'; keepMounted?: boolean }) {
  const [open, setOpen] = useState(false);
  const Comp = kind === 'drawer' ? Drawer : Sheet;
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <Comp open={open} onClose={() => setOpen(false)} title="Shop" keepMounted={keepMounted}>
        <input aria-label="Search items" />
        <button>Last</button>
      </Comp>
    </>
  );
}

describe.each(['drawer', 'sheet'] as const)('%s', (kind) => {
  it('opens as a labelled modal dialog and moves focus inside', () => {
    render(<Harness kind={kind} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    screen.getByRole('button', { name: 'Open' }).focus();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    const dialog = screen.getByRole('dialog', { name: 'Shop' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('closes on Escape and returns focus to the opener', () => {
    render(<Harness kind={kind} />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('closes on the backdrop and from the Close button', () => {
    render(<Harness kind={kind} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByTestId('overlay-backdrop'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps Tab inside the panel', () => {
    render(<Harness kind={kind} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    const last = screen.getByRole('button', { name: 'Last' });
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Close' }), { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
  });

  it('keepMounted keeps the content (and its state) while closed', () => {
    render(<Harness kind={kind} keepMounted />);
    const input = screen.getByLabelText('Search items') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'tesla' } });
    expect(input).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByLabelText('Search items')).toHaveValue('tesla');
    expect(screen.getByLabelText('Search items')).toBeVisible();
  });
});
