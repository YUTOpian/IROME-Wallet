import { useTranslation } from 'react-i18next';
import DesktopPage from '../../components/DesktopPage';
import { useNoKey, useSssProfile } from '../../hooks/useWatchOnly';
import { externalSigner } from '../../lib/sss';
import { useAppStore } from '../../store/appStore';
import { apostilleDriver } from '../../lib/apostilleChain';
import ApostilleTabs from './ApostilleTabs';

// 「アポスティーユ」（公証）の画面（サービス → アポスティーユ）: 作成 / 監査 / 履歴 / エクスプローラー。
// 作成には鍵が要るので、閲覧用・SSS のプロファイルは、監査・履歴・エクスプローラーだけ。
export default function ApostillePage() {
  const { t } = useTranslation();
  const noKey = useNoKey();
  const chain = useAppStore((st) => st.chain);
  const kusabit = useSssProfile() && externalSigner() === 'kusabit' && chain === 'symbol';
  return (
    <DesktopPage title={t('apostille.title')} about={t('apostille.create_intro', { chain: apostilleDriver(chain).name })}>
      <ApostilleTabs canCreate={!noKey || kusabit} />
    </DesktopPage>
  );
}
