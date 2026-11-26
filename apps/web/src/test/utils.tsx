import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { makeFixture } from '@fixture';
import { DatasetProvider, indexDataset } from '../data/dataset';
import { ToastProvider } from '../components/toast';

export const fixtureIndex = () => indexDataset(makeFixture());

export function renderWithData(ui: ReactElement, idx = fixtureIndex()) {
  return render(
    <ToastProvider>
      <DatasetProvider value={idx}>{ui}</DatasetProvider>
    </ToastProvider>,
  );
}
