import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TabPanel, Tabs } from '../Tabs';

type K = 'a' | 'b' | 'c';
function Harness({ initial = 'a' as K }: { initial?: K }) {
  const [v, setV] = useState<K>(initial);
  return (
    <>
      <Tabs
        idBase="t"
        label="Views"
        value={v}
        onChange={setV}
        items={[
          { id: 'a', label: 'Alpha' },
          { id: 'b', label: 'Beta', tone: 'spirit' },
          { id: 'c', label: 'Gamma' },
        ]}
      />
      <TabPanel idBase="t" id="a" active={v === 'a'} mount="always">alpha body</TabPanel>
      <TabPanel idBase="t" id="b" active={v === 'b'}>beta body</TabPanel>
      <TabPanel idBase="t" id="c" active={v === 'c'}>gamma body</TabPanel>
    </>
  );
}

describe('Tabs', () => {
  it('has tablist/tab/tabpanel roles wired by id, with a roving tab index', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Views' })).toBeInTheDocument();
    const alpha = screen.getByRole('tab', { name: 'Alpha' });
    const beta = screen.getByRole('tab', { name: 'Beta' });
    expect(alpha).toHaveAttribute('aria-selected', 'true');
    expect(beta).toHaveAttribute('aria-selected', 'false');
    expect(alpha).toHaveAttribute('tabindex', '0');
    expect(beta).toHaveAttribute('tabindex', '-1');
    const panel = screen.getByRole('tabpanel', { name: 'Alpha' });
    expect(alpha).toHaveAttribute('aria-controls', panel.id);
    expect(panel).toHaveTextContent('alpha body');
  });

  it('arrow keys move focus and selection, wrapping; Home and End jump', () => {
    render(<Harness />);
    const tab = (name: string) => screen.getByRole('tab', { name });
    tab('Alpha').focus();
    fireEvent.keyDown(tab('Alpha'), { key: 'ArrowRight' });
    expect(tab('Beta')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Beta')).toHaveFocus();
    fireEvent.keyDown(tab('Beta'), { key: 'ArrowRight' });
    fireEvent.keyDown(tab('Gamma'), { key: 'ArrowRight' });
    expect(tab('Alpha')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Alpha')).toHaveFocus();
    fireEvent.keyDown(tab('Alpha'), { key: 'ArrowLeft' });
    expect(tab('Gamma')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Gamma')).toHaveFocus();
    fireEvent.keyDown(tab('Gamma'), { key: 'Home' });
    expect(tab('Alpha')).toHaveFocus();
    fireEvent.keyDown(tab('Alpha'), { key: 'End' });
    expect(tab('Gamma')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Gamma' })).toHaveTextContent('gamma body');
  });

  it('keeps an always-mounted panel in the DOM (hidden) and unmounts the others', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('tab', { name: 'Beta' }));
    expect(screen.getByText('alpha body')).not.toBeVisible();
    expect(screen.getByText('beta body')).toBeVisible();
    expect(screen.queryByText('gamma body')).not.toBeInTheDocument();
  });
});
