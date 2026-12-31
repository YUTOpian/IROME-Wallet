import { useState } from 'react';
import ButtonTabs from '../../components/ButtonTabs';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ApostilleAudit from './ApostilleAudit';
import ApostilleCreate from './ApostilleCreate';
import ApostilleExplorer from './ApostilleExplorer';
import type { UpdateTarget } from './ApostilleCreate';
import ApostilleHistory from './ApostilleHistory';

type TabKey = 'create' | 'audit' | 'history' | 'explorer';

interface Props {
  /** Making an apostille needs the profile's key: view-only profiles only audit and look at the history. */
  canCreate?: boolean;
}

// 作成 / 監査 / 履歴 / エクスプローラー のタブ（サービス → アポスティーユ）。
export default function ApostilleTabs({ canCreate = true }: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabKey>(canCreate ? 'create' : 'audit');
  const [update, setUpdate] = useState<UpdateTarget | null>(null);
  const [version, setVersion] = useState(0);
  const current: TabKey = !canCreate && tab === 'create' ? 'audit' : tab;

  return (
    <Box>
      <ButtonTabs<TabKey>
        value={current}
        onChange={setTab}
        items={[
          ...(canCreate ? [{ value: 'create' as const, label: t('apostille.tab_create') }] : []),
          { value: 'audit', label: t('apostille.tab_audit') },
          { value: 'history', label: t('apostille.tab_history') },
          { value: 'explorer', label: t('apostille.tab_explorer') },
        ]}
      />
      {/* The create tab stays mounted so a half-filled form survives a look at the history. */}
      {canCreate && (
        <Box sx={{ display: current === 'create' ? 'block' : 'none' }}>
          <ApostilleCreate update={update} onCancelUpdate={() => setUpdate(null)} onCreated={() => setVersion((v) => v + 1)} />
        </Box>
      )}
      {current === 'audit' && <ApostilleAudit />}
      {current === 'history' && <ApostilleHistory version={version} canUpdate={canCreate} onUpdate={(target) => { setUpdate(target); setTab('create'); }} />}
      {current === 'explorer' && <ApostilleExplorer />}
    </Box>
  );
}
