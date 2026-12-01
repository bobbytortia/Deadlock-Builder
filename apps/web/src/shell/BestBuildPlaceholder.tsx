import { Divider } from '../ui/Divider';
import { Panel } from '../ui/Panel';
import { SectionTitle } from '../ui/SectionTitle';
import css from './Shell.module.css';

/** Holds the Best build tab until the optimiser UI lands (task U6). */
export function BestBuildPlaceholder() {
  return (
    <Panel as="div" brackets className={css.placeholder}>
      <SectionTitle eyebrow="Coming soon">Best build</SectionTitle>
      <p className={css.placeholderLead}>
        Pick what you care about and how many souls you have, and the optimiser searches the shop for the strongest set of
        items, with a buy order to get there.
      </p>
      <Divider ornament="chevron" />
      <p className={css.placeholderNote}>Until then, the Build tab shows exactly what any item set does.</p>
    </Panel>
  );
}
