import { useSearchParams } from 'react-router-dom';
import BackButton from '../../components/BackButton';
import AddressBookPanel from '../addressbook/AddressBookPanel';

// メニューの「アドレス帳」：マイ連絡先だけを出す（自分のアカウントはホームのアカウント一覧から）。
// `?pick=1` は送金フォームから開く形（連絡先を選んで送金先に入れる）。戻るボタン付き。
export default function AccountPage() {
  const [params] = useSearchParams();
  if (params.get('pick') === '1') {
    return (
      <>
        <BackButton back="/top" />
        <AddressBookPanel />
      </>
    );
  }
  return <AddressBookPanel />;
}
