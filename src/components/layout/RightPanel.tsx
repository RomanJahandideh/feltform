import { useStore, type RightTab } from '../../lib/state/store';
import EvidenceTab from '../metrics/EvidenceTab';
import AiTab from '../critic/AiTab';
import PeopleTab from '../stakeholders/PeopleTab';
import HistoryTab from '../provenance/HistoryTab';
import SystemTab from '../system/SystemTab';

const TABS: Array<{ id: RightTab; label: string }> = [
  { id: 'evidence', label: 'Evidence' },
  { id: 'ai', label: 'AI Role' },
  { id: 'people', label: 'People' },
  { id: 'history', label: 'History' },
  { id: 'system', label: 'System' },
];

export default function RightPanel() {
  const tab = useStore((s) => s.rightTab);
  const setTab = useStore((s) => s.setRightTab);
  const aiVisible = useStore((s) => s.features.allowedLevels.some((l) => l !== 'off'));
  const tabs = TABS.filter((t) => t.id !== 'ai' || aiVisible);
  const active = tabs.some((t) => t.id === tab) ? tab : 'evidence';
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Panels">
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            className="tab"
            aria-selected={active === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              const i = tabs.findIndex((x) => x.id === t.id);
              if (e.key === 'ArrowRight') setTab(tabs[(i + 1) % tabs.length]!.id);
              if (e.key === 'ArrowLeft') setTab(tabs[(i - 1 + tabs.length) % tabs.length]!.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="tabpanel" role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}>
        {active === 'evidence' && <EvidenceTab />}
        {active === 'ai' && <AiTab />}
        {active === 'people' && <PeopleTab />}
        {active === 'history' && <HistoryTab />}
        {active === 'system' && <SystemTab />}
      </div>
    </>
  );
}
