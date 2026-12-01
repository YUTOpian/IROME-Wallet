## 変更: アカウントの名前を、メインネットとテストネットで別々にした
- 要望: アカウントの名前は、チェーン（Symbol / NEM）ごとに別々であるだけでなく、メインネットとテストネットでも別々にしてほしい（連動させない）。
- 症状: 名前は1つのアカウントに1つだけ保存されていて、メインネットで付けた名前がテストネットでもそのまま出ていた。
- 対応: テストネット用の名前（`testnetAccountName`）を別に持つようにした。テストネットを選んでいるあいだは、その名前を表示・編集し、メインネットの名前には触れない。メインネットへ戻すと、メインネットの名前が出る。まだテストネットで名前を付けていないアカウントは、名前なし（「プロファイル名 #番号」）で出る。メインネットの名前は写さない。Symbol と NEM の間も、これまでどおり連動しない。
- 仕組み: 公式互換のテストネット鍵と同じく、読み込み時に差し替え、保存時に元の場所へ戻す（`Wallet.applyNetworkName` / `toStored`）。
- 変更: `src/lib/wallet.ts`・`src/lib/storage.ts`。
- 確認: `tsc -b`・ビルド・見た目は**未確認**（`node_modules` が無いため）。

## 変更: サービスのタイルの並びを、Symbol と NEM でそろえた（コンソール → DAO）
- 要望: Symbol の「DAO」と「コンソール」を逆にした並びを手本に、NEM も Symbol も同じ並びにしてほしい。
- 対応: 共通のタイルを「アポスティーユ → 署名付きメッセージ → NEMonster → 投票 → コンソール」の順にし、そのあとにチェーンだけのもの（Symbol: DAO / NEM: SuperNode・事前オプトイン・事後オプトイン）を置いた。NEM は先頭だった SuperNode を後ろへ移した。SSS Extension のプロファイルも同じ順（Symbol: …投票・コンソール・DAO）。
- 変更: `src/pages/service/ServiceHub.tsx`。
- 確認: `tsc -b`・ビルド・見た目は**未確認**（`node_modules` が無いため）。

## 変更: メタデータの設定フォームを、同じ幅で縦に並べた
- 要望: フォームのサイズを、スクリーンショットの大きさ（行の半分の幅）に統一する。「対象アカウントのアドレス」は横ではなく下に置く。「付ける対象」を指定したら、その入力を下に出す。「付ける相手」が自分のときも、この大きさにする。
- 対応: 「付ける相手」「対象アカウントのアドレス」「付ける対象」「対象の選択（モザイク／ネームスペース）」を、すべて同じ幅（広い画面では行の半分、狭い画面では全幅）の縦並びにした。以前は2列に並べていたので、自分のときは全幅、他のアカウントのときは半幅と、幅がばらついていた。付ける対象が「アカウント」のときは、そのアドレス（自分のとき=自分のアドレス、他のアカウントのとき=入力したアカウントのアドレス）を下に出す。
- 変更: `src/pages/metadata/MetadataPage.tsx`（共通の幅 `FIELD_COL`）。
- 確認: 構文の検査のみ。`tsc -b`・ビルド・ブラウザでの見た目は**未確認**（この環境に `node_modules` が無いため）。

## 整理: 重複していた ID 生成と並べ替えを、`lib/random.ts` にまとめた
- 要望: 重複しているコードをすっきりさせてほしい。
- 対応: 同じ中身が複数の場所に書かれていた 2 種類の処理を、共通の部品にした。動きと ID の形は変えていない。
  - 画面の中だけで使う目印（`${時刻}${乱数}`）: `aggregateUri.ts` の `newUid`、`AggregateCsvImport.tsx` と `AggregateItemForm.tsx` の `uid`、`customLinks.ts` の `newLinkId` → `newLocalId()`。
  - 保存する項目の目印（`randomUUID`、無ければ時刻 + 乱数）: `addressBook.ts` の `newId`、`customTheme.ts` の `newThemeId` → `newUuid(prefix)`（接頭辞 `c` / `t` も今までどおり）。
  - 配列の並べ替え（Fisher-Yates）: `MnemonicQuiz.tsx`、`nem/api.ts`、`nem/live.ts`（元は配列を直接入れ替えていた）→ `shuffled()`。
- 残したもの: `Wallet.createId()`（保存済みのウォレット ID の形式なので変えない）。`newLinkId` / `newId` / `newThemeId` の名前は、呼び出し側を変えないよう残した。
- 変更: `src/lib/random.ts`（新規）・上記 8 ファイル・`dev-tests/random-helpers.test.ts`（新規）。
- 確認: 新しいテストを含め、依存パッケージなしで動く 33 本は通った（失敗 0）。`tsc -b`・`vite build`・`oxlint` と、残り 93 本は**未実行**（この環境に `node_modules` が無いため）。手元で `npm run check` を実行してほしい。

## 修正: 旧形式の暗号文の移行で、テストネット鍵とハーベスト鍵が旧形式のまま残る不具合（点検）
- 要望: アプリ全体のリファクタリングと、安全性・機能の不具合の点検。
- 症状: 旧形式（CryptoJS / v2）の暗号文が残るアカウントを、鍵を開いたときの自動移行（`migrateLegacyEncryptionIfNeeded`）で v3 にするとき、秘密鍵・預かっている元の鍵・ニーモニックだけが保存され、テストネット鍵（`encryptedTestnetSecret`）とハーベスト鍵（`encryptedHarvestKeys`）は旧形式のまま残った。そのため「旧形式が残っている」判定が消えず、鍵を開くたびに移行（scrypt）が走り、旧形式の検証器（bcrypt ハッシュ）も捨てられなかった。
- 対応: 移行で作り直した値を、保存側にもすべて写すようにした。移行の最中に画面で保存し直された値を古い値で上書きしないよう、テストネット鍵とハーベスト鍵は、保存側がまだ旧形式のときだけ写す。
- あわせて: `secretCrypto.ts` の冒頭コメントが「PIN」「PBKDF2」「from now on」と古い説明のまま食い違っていたので、現在の形式（v3 / v2 / 旧形式）の説明に書き直した（コードは変えていない）。
- 変更: `src/lib/storage.ts`・`src/lib/secretCrypto.ts`（コメントのみ）・`dev-tests/legacy-migration-complete.test.ts`（新規）。
- 点検して問題が見つからなかった範囲: CSP（ビルド時にハッシュ方式へ差し替え、unsafe-eval なし、worker-src は blob: のみ）、`eval` / `new Function` / `innerHTML` / `dangerouslySetInnerHTML` の不使用、`window.open` / `target=_blank` の noopener、外部 URL の http(s) 検査、秘密のクリップボード自動消去、暗号（scrypt + AES-GCM、保存値が持つコストの上限検査）、パスワード確認（旧形式のときは bcrypt で確かめる）、コンソールの Worker（秘密鍵を渡さない・署名は都度確認・内部ネットワークへの通信を制限）、CI / リリースの権限（contents: read、ジョブごとに最小権限）。
- 確認: この環境には `node_modules` が無く通信もできないため、`tsc -b`・`vite build`・`oxlint` は**未実行**。依存パッケージなしで動く 32 本のテストは通った（失敗 0）。残りの 92 本と新しいテストは**未実行**。手元で `npm ci` のあと `npm run check` を実行してほしい。

## 変更: ホームのアカウント選択の行を、アイコン・名前・アドレスのチップ・残高・「⋮」の並びにした
- 要望: アカウント選択のレイアウトを、参考画像（左にアイコン、名前の下にアドレスのチップ、右に残高と「⋮」）のようにしてほしい。
- 対応: 各行を、左にインデックスのアイコン（`#0` など）、名前、その下にコピー付きのアドレスのチップ、右に残高と「⋮」にした。「⋮」からは「アカウントの詳細を開く」（そのアカウントに切り替えてアカウント画面へ）が選べる。
- 変更: `src/pages/top/Home.tsx`・`i18n`（`account.row_menu`・`account.row_open_detail`、4言語）。
- 確認: `tsc --noEmit` は通った。ブラウザでの見た目は**未確認**。

## 変更: ホームの「アカウントの追加」を、アカウント画面へ移動せず、一覧の下に次のインデックスを足す動きにした
- 要望: 名前の「∨」で開くマイアカウントの一覧で「アカウントの追加」を押したとき、アドレス（アカウント）画面へ移動するのではなく、次のインデックス番号のアカウントを一覧の下に追加してほしい。
- 対応: ボタンを押すと、一覧を開いたまま、次のインデックスのアカウントを下に1つ足す（追加した行が見えるよう一番下へスクロールし、「インデックス N を追加しました」と出す）。作成時に導出済みの分（非表示のもの）が残っていればいちばん若いインデックスを表示し、使い切っていればウォレットのパスワードを確認して、次のインデックスをリカバリーフレーズから導出する（アカウント画面の「アカウントの追加」と同じ処理）。リカバリーフレーズを持たないプロファイル（秘密鍵・Ledger）では、アカウント画面と同じ案内を出す。閲覧用プロファイルだけは、これまでどおりアカウント画面へ移動する。
- 変更: `src/pages/top/Home.tsx`。
- 確認: `tsc --noEmit` は通った。ブラウザでの見た目・動作は**未確認**。

## 廃止: ノード構築（サービス > ノード）を、ウォレットから外した
- 要望: ノード機能を廃止してほしい。
- 対応: サービス > 「ノード」(`/node`) の画面と、同じ PC で動かすノード構築エージェント（`npm run node-agent` / `node-agent-service`）を、まるごと削除した。サービスのタイル、ルート、「ハーベスト > キーリンク」「投票鍵」にあった「ノード画面から受け取った公開鍵を入れる」連携（`nodeKeysStore`）、翻訳（`service.node_*` ほか 5 言語）、`docs/NODE.md`、README・`.env.example`・`docs/FEATURES.md` の説明、ノード構築のテスト 20 本（`node-*.test.ts` と `term-emu.test.ts`）も合わせて削除した。`package.json` からは `node-agent`・`node-agent-service` のスクリプトを外した。
- 残したもの: 接続先ノードの選択・自動切替（設定 > ノード、`SymbolNodeDialog`・`NodeSwitchNotice`・`lib/nodePolicy.ts`）、ハーベストのノード指定、NEM のスーパーノード（`/supernode`）、コンソールの `NODE`。いずれもノード構築とは別の機能。以前の変更履歴（このファイルの下のほう）は、当時の記録としてそのまま残してある。
- 削除: `src/pages/node/`・`src/lib/node/`・`src/server/node-agent/`・`src/store/nodeKeysStore.ts`・`src/store/nodeSettingsStore.ts`。変更: `router.tsx`・`pages/service/ServiceHub.tsx`・`pages/harvest/HarvestSettings.tsx`・`KeyLinkPanel.tsx`・`VotingKeyPanel.tsx`・`i18n`（5 ファイル）・`dev-tests/legacy-env.test.ts`（例に使っていた旧名を `DAO_BOT_PORT` に変更）。
- 確認: 削除した部品への参照が残っていないことを検索で確認した。この環境には `node_modules` が無く通信もできないため、`tsc -b`・`vite build`・`npm test` は**未実行**。手元で `npm ci` のあと `npm run check` を実行してほしい。ブラウザでの見た目も**未確認**。

## 追加: Ledger のプロファイルの送金ガード（初めての宛先・複数モザイク・名前宛て・ノード・署名直前の表示）
- 要望: Ledger のプロファイルは資産としてのセキュリティを高めたいので、制限したほうがいい機能を制限する。
- 対応（Symbol・NEM とも。Ledger 以外のプロファイルは変わらない）:
  1. 初めての宛先（マイ連絡先にも自分のアカウントにも無い）: 確認画面で警告とアドレス全文を出し、チェックを入れるまで署名できない。設定「Ledgerの送金先を連絡先に限る」（既定オフ）をオンにすると、連絡先と自分のアカウント以外には送れない。
  2. 複数モザイクの同時送金: Ledger では送れない（フォームで追加できない。確認画面・署名ボタンでも止める）。
  3. ネームスペース名・公開鍵での宛先: Ledger では使えない（アドレスの直接入力だけ）。
  5. 自分で選んだノード: 確認画面で警告し、チェックを求める。ノード管理（Symbol）にも注意を出す。
  6. 署名の直前: Ledger の画面と見比べる案内と、宛先の先頭6文字・末尾6文字を、確認画面に出す。
- 手数料の速度の上限は、今回はしていない。
- 変更: `src/lib/ledgerGuard.ts`（新規）・`dev-tests/ledger-guard.test.ts`（新規）・`pages/send/SendConfirmation.tsx`・`pages/top/SendForm.tsx`・`pages/settings/SettingsTop.tsx`・`components/SymbolNodeDialog.tsx`・`store/appStore.ts`・`i18n`（`ledger.guard_*`、5言語）・`docs/FEATURES.md`。
- 確認: 型チェック・ビルド・`npm test`（144本、うち新規1本）は通った。ブラウザでの見た目・実機の Ledger での動作は**未確認**。

## 変更: サービスの「DNS」を、ネームスペース画面の2つのタブに統合
- 要望: サービスのDNS機能を、ネームスペース画面と統合する。「サブネームスペース作成」の右に「ネームスペース検索」、その右に「DNS設定」。「ネームスペース検索」はDNS画面の検索、「DNS設定」はDNS画面の設定。
- 対応: ネームスペース画面（Symbol・NEM とも）のタブを「保有ネームスペース／ネームスペース作成／サブネームスペース作成／ネームスペース検索／DNS設定」にした。DNS画面にあった検索（`SearchPanel`）と設定（`ConfigurePanel`）を、そのままタブの中身にした（動き・文言は同じ。検索タブの上には検索の説明、設定タブの上には設定の説明を、どちらも青い枠で出す。文言は既存の `search_about` / `configure_about`）。単独のDNS画面（`SymbolDns` / `NemDns` のページ）は無くし、パネルだけ残した。
- サービス: 「サービス」のタイルから「DNS」を外した。メニュー「サービス」の強調の対象からも `/dns` を外した（ネームスペースの強調になる）。
- アドレス: 新しいアドレスは `/namespace/dns`（「ネームスペース検索」タブが開く。`?name=` で検索する名前を渡せる）。古い `/dns`（`?name=` つきも）は、そこへ転送する。
- 表示の条件: 「DNS設定」は署名が要るので、閲覧用・Ledger のプロファイルには出さない（これまでの `/dns` と同じ）。「ネームスペース検索」は読むだけなので、閲覧用・Ledger でも使える（これまでは使えなかった）。mijin v2（Symbol）では、これまでどおり DNS を使えず、DNS のタブは出ない。
- 変更: `pages/namespace/NamespaceList.tsx`・`pages/nem/NemNamespaceList.tsx`・`pages/dns/SymbolDns.tsx`・`pages/nem/NemDns.tsx`・`pages/service/ServiceHub.tsx`・`components/NavigationDrawer.tsx`・`router.tsx`・`i18n`（`namespace.tab_dns_search` / `namespace.tab_dns_config`、5言語）・`docs/FEATURES.md`。`home.nav_dns` と `service.dns_desc` は使わなくなったが、残してある。
- 確認: 型チェック・ビルド・`npm test`（143本）は通った。ブラウザでの見た目・動作は**未確認**。

## 修正: アプリを開いたとき、いきなりパスワード画面が出る
- 症状: 起動時の画面がスタート画面・プロファイル選択画面でも、アプリを開くとすぐ全画面のパスワード入力が出た。
- 対応: パスワードを求めるのは、起動時の画面が「ホーム画面」のときだけにした。そのときは、開いたプロファイルのホーム画面の上にポップアップで求める。ポップアップの外を押す・戻る・「パスワードを忘れた／プロファイル選択へ」・入力ミスの上限のときは、プロファイル選択画面へ移る。起動時の画面がスタート画面・プロファイル選択画面のときは、起動時には求めず、プロファイルを選んだときに求める（前回の変更のとおり）。スタート画面とプロファイル選択画面では、ゲートは何も求めない。
- 注意: ホーム画面を選んだとき、ポップアップの後ろにホーム画面（アドレスや残高など、公開情報）が見える。
- 変更: `components/LoginPasswordGate.tsx`・`lib/loginLock.ts`・`i18n`（`settings.startup_hint`、4言語）。
- 確認: 型チェック・ビルド・ブラウザでの動作は**未確認**。

## 変更: パスワードは「プロファイルを選ぶたびに求める」に一本化し、設定「ログインのたびにパスワードを求める」を廃止
- 要望: プロファイルを選ぶたびにパスワードを求める形式に一本化する。「ログインのたびにパスワードを求める」の項目（プロファイルの設定にあったオン／オフのカード）は廃止する。
- 対応: プロファイル選択画面（`WalletSelect`）で、プロファイルを選ぶたびに、そのプロファイルのパスワードのポップアップを出す。通ると開く。ポップアップの外を押す・戻る・入力ミスの上限のときは、選ぶのをやめて一覧に残る。閲覧用・Ledger・SSS のプロファイル（守る鍵が無い）と、パスワードがまだ保存されていないプロファイル（開いたあとに `PasswordExposureGuard` が設定を求める）は、これまでどおり求めない。
- 起動時の画面の設定（設定「起動時の画面」）でプロファイル選択を飛ばして前回のプロファイルへ直接入るときは、`LoginPasswordGate` が、まだ入力していなければホームの前に求める（これまでは、廃止した設定をオンにしたプロファイルだけだった）。
- 廃止: プロファイルの設定の「ログインのたびにパスワードを求める」カード、`localStorage` の `kasane.loginPassword.<profileKey>`（読み書きをやめた。残っている値は、プロファイルを削除したときに消える）、`wallet.login_password_label` / `_desc` / `_on` / `_off`（5言語）。
- 変更: `pages/wallet/WalletSelect.tsx`・`pages/wallet/WalletSettings.tsx`・`components/LoginPasswordGate.tsx`・`lib/loginLock.ts`・`i18n/messages.json`・`zh.json`・`ko.json`・`ru.json`。
- 確認: 型チェック・ビルド・ブラウザでの動作は**未確認**。i18n の JSON は読み込めることを確認。

## 変更: アグリゲートの「トランザクションURIのインポート」を、説明の枠に入れる
- 要望: アグリゲートの画面で、タブの右端にあった「トランザクションURIのインポート」ボタンを、上の説明（青い枠）の中に入れたい。
- 対応: ボタンを、説明の枠の右端（`Alert` の `action`）に移した。タブの行には、タブだけが残る。押したときの動き（インポートのダイアログ）は同じ。狭い画面では、MUI の `Alert` の決まりで、ボタンが文の下に回る。
- 変更: `src/pages/aggregate/AggregatePage.tsx`。
- 確認: 型チェック・ビルド・ブラウザでの見た目は**未確認**。

## 変更: Symbol Walletのプロファイルの確認ポップアップに「今後は聞かない」のチェックを付ける
- 質問への答え: ブラウザに、まだ IROME に読み込んでいない Symbol Wallet のプロファイルがあると、ウェルカム画面で GET STARTED を押すたびに、確認のポップアップが出る（ウォレットが1件も無いとき、または起動直後のウェルカム画面を通るとき）。キャンセルしただけでは、次もまた出る。
- 対応: これまでは「今後は聞かない」のボタンを押すと、その場で閉じていた。チェックボックスに変えた。チェックを入れてから閉じる（キャンセルなど）と、そのプロファイルは次から聞かない。チェックを入れなければ、これまでどおり、次もまた聞く。
- 一度「聞かない」にしても、設定の読み込み画面（手動）からは、ブラウザに残っている限り、また読み込める。
- 変更: `src/components/OfficialProfileImportDialog.tsx`。文言は既存の `wallet.official_auto_never` をそのまま使う。
- 確認: 型チェック・ビルド・ブラウザでの見た目は**未確認**。

## 修正: タブの文字が、IROME模様と重なって読みにくい（全画面）
- 症状: 白いカードの外で模様の上に直接置かれるタブ（署名付きメッセージの「署名を作成」「署名を検証」など）は、選ばれていないタブの文字が薄く、模様と重なって読みにくかった。
- 対応: 画面ごとではなく、テーマ（`MuiTab`）で、選ばれていないタブの文字を濃い黒（`#111`）にした。明るいテーマのみ。暗いテーマは通常の文字色。選ばれているタブは、これまでどおりの色。最初の対応で `DesktopPage` に足した指定は、テーマに移したので外した。
- 変更: `src/theme/iromeTheme.ts`、`src/components/DesktopPage.tsx`。
- オフライントランザクション（`src/pages/offline/OfflineShell.tsx`）は、タブの色ではなく、画面全体を白いカードに入れた。カードの幅は中身に合わせて最大840px（広い画面で左右に空白ができないよう、画面いっぱいにはしない）、中央寄せ。タイトル・説明・タブ・手順・中身が、模様と重ならない。戻るボタンはカードの外。中の枠つきの区画（`SectionCard`）は、枠なしになる。
- 確認: 型チェック・ビルド・ブラウザでの見た目は**未確認**。

## 修正: 投票一覧の「投票を作る」ボタンが白いカードに近すぎる
- 症状: 投票一覧（NEM・Symbol）で、「投票を作る」ボタンの下に余白がなく、すぐ下の白いカードにくっついていた。
- 対応: ボタンの下に余白（`mb: 2.5`）を足した。`src/pages/nem/NemVotingList.tsx`、`src/pages/voting/SymbolVotingList.tsx`。
- 確認: 型チェック・ビルド・ブラウザでの見た目は**未確認**。

## 修正: NEM のマルチシグツリーを、Symbol と同じ別の項目にする
- 症状: NEM のマルチシグ画面では、マルチシグツリーが「このウォレットのアカウント」「連署しているアカウント」「署名待ち」と同じ1枚の白いカードに入っていた。Symbol では、ツリーは別の項目（別のカード）になっている。
- 対応: `src/pages/nem/NemMultisigTop.tsx` を Symbol（`MultisigTop.tsx`）と同じ構成にした。3つの区画は1枚のカード、マルチシグツリーはその下の別のカード。`CardFrame` をやめ、`SectionCard` を使う。
- 確認: 型チェック・ビルド・ブラウザでの見た目は**未確認**（この環境には依存パッケージが入っていない）。

## 変更: カスタムテーマの「モザイクの画像を使う」から、モザイクID入力を廃止
- 要望: 設定 > カスタムテーマ > 新しいテーマ > 画像 > モザイクの画像を使う で、モザイクID（16桁）の入力をやめ、「持っているモザイクの画像」から選ぶだけにしたい。
- 対応: ダイアログ（`src/components/customTheme/MosaicImageDialog.tsx`）から、ID入力欄・「探す」ボタン・検索結果の表示を削除。一覧から選ぶだけにした。プロファイルを開いていないときは一覧が出せないので、案内文（`settings.custom_theme_mosaic_need_profile`）を出す。
- 文言: 使わなくなった `custom_theme_mosaic_id_label` / `_search` / `_invalid` / `_none` / `_use` を5言語から削除し、`_need_profile` を追加。
- 確認: 型チェック・ビルド・ブラウザでの見た目は**未確認**。i18n の JSON は読み込めることを確認。

## 修正: 透過 PNG の背景・残高カードの画像が、白い四角になる
- 症状: 残高カードに透過 PNG（背景が透明な画像）を設定すると、画像のまわりが白（暗くかぶせた色でグレー）の四角になり、カードの色と合わない。
- 原因: 背景・残高カードの画像は、小さくするために JPEG に描き直して保存しており、JPEG には透明がないので、透明な部分を白で塗りつぶしていた（`src/theme/imageProcessing.ts`）。
- 対応: 画像に透明（半透明）の部分があるかを調べ、あれば PNG のまま保存して、透明を残す。透明がない画像は、これまでどおり JPEG。ロゴ・アイコンは、もともと PNG。
- すでに設定してある画像は、白く塗りつぶした状態で保存されているので、**選び直しが必要**。
- 注意: 透明のある画像は PNG なので、JPEG より大きい。保存の上限（背景 70万文字・残高カード 50万文字）に収まらないときは、縮小して描き直す。それでも収まらなければ「大きすぎます」のエラーになる。
- 確認: 型チェック・ビルド・ブラウザでの見た目は**未確認**。

## 修正: カスタムテーマの背景・残高カードの画像の大きさ
- 要望: 背景画像などを設定したとき、大きすぎたり小さすぎたりする。大きさをなるべく合わせ、合わないときは真ん中寄せにしたい。
- 原因: 背景も残高カードの画像も `cover`（枠いっぱいに拡大して、はみ出た分を切り取る）で敷いていたため、小さい画像や縦横比の違う画像は、大きく引き伸ばされて一部しか見えなかった。背景は、ページが長いとそのページ全体に合わせて伸びた。
- 対応: 背景・残高カードの画像は `contain`（切り取らず、枠に収まる最大の大きさに合わせて）で真ん中に置く。縦横比が合わない分は、背景は背景色、残高カードはグラデーションが見える。背景は画面に固定（`fixed`）し、ページが長くても画像が引き伸ばされないようにした。ロゴ・サイドメニューのアイコンは、もともと枠の中に縦横比を保って真ん中に収めている（`contain`）ので変えていない。
- 変更: `src/theme/iromeTheme.ts`（`stageBg`、`heroImageLayer`）。
- 確認: 型チェック・ビルド・ブラウザでの見た目は**未確認**（この環境には依存パッケージが入っていない）。iOS の Safari は `background-attachment: fixed` が効かないので、背景は画面ではなくページに合わせて収まる。

## 削除: NFTビューアー（サービス）
- 要望: 保有モザイクで画像を表示できるようになり、役割が重なるので、NFTビューアーを削除したい。
- 対応: 「サービス」の「NFTビューアー」のタイル・画面（`src/pages/nft/NftViewer.tsx`）・ルート `/nft-viewer`・文言（`home.nav_nftviewer`、`service.nftviewer_desc`、`nftviewer.*` のうち画面用のもの。5言語）を削除。画像の取り出し（`src/lib/symbol/nftImage.ts`）と、形式の名前（`nftviewer.kind_*`）は、保有モザイクとカスタムテーマが使うので残した。
- Ledger のプロファイルは、サービスで使えたのが NFTビューアーだけだったので、メニューの「サービス」を出さなくした（`/service` を直接開かれたらホームへ戻す）。
- 確認: ビルド・型チェックは**未確認**（この環境には依存パッケージが入っていない）。i18n の JSON は読み込めることを確認。

## 追加: 保有モザイクの「画像ありのみ」の絞り込み（Symbol）
- 保有モザイクの上にスイッチを追加。オンで、画像が紐づいているモザイクだけを出す。画像は一覧がまとめて確かめる（同時に3つまで）。確かめている間は「画像を確認中… n/m」と出す。文言 `home.mosaics_image_only` / `mosaics_image_checking` / `mosaics_image_none`（日本語・英語。ほかの言語は英語に落ちる）。
- 変更: `src/pages/top/MosaicsPanel.tsx`、`src/i18n/messages.json`。

## 追加: 保有モザイクのタイルに画像（Symbol）
- ホームの保有モザイクで、画像が紐づいているモザイクのタイルの右上（名前とIDの右）に画像を出す（64×64）。押すとポップアップで大きく見られる。画像の有る無しでタイルの大きさが変わらないよう、Symbol では名前とIDの段の高さを常に確保。
- 変更: `src/pages/top/MosaicsPanel.tsx`。

## 修正: SSS Extension のプロファイルで、ネットワークが選べてしまう
- 原因: ネットワークの固定が「SSS Extension のプロファイル かつ SSS と連携できている間」だけだったため、拡張が見つからない・許可されていない・読み込み直後は選べた。
- 対応: SSS Extension のプロファイルでは、連携の状態に関わらず固定（左メニューのロゴ・設定のネットワーク選択・ノード設定・ノード監視カード）。
- 変更: `src/components/NavigationDrawer.tsx`、`src/pages/settings/SettingsTop.tsx`、`src/components/SymbolNodeDialog.tsx`、`src/pages/node/NodeWatchCard.tsx`。

## 追加: テーマ「トマティーナ 🍅」
- 要望: テーマにトマティーナを追加したい。
- 対応: 設定 > テーマ（スタート画面・プロファイル画面のテーマ選択も同じ）に「トマティーナ」を追加。クリーム色の背景に小さなトマトとしずくの模様、トマトの赤のグラデーションのボタン、深い赤の残高カード（白文字）。さくらと同じ丸みのある形・フォント。色目と同じく Symbol / NEM / mijin で見た目は変わらない。通知音の種類の「トマティーナ」とは別の項目（テーマ = 見た目、通知音の種類 = 音）。
- 変更したファイル: `src/theme/iromeTheme.ts`・`src/theme/useThemeChoices.ts`・`src/store/appStore.ts`（`ThemeMode` と `isValidThemeChoice` に `'tomatina'`）・`src/i18n/*.json`。
- 確認: 型チェック・ビルドのあと、ブラウザでスタート画面を表示して見た目を確認。**未確認**: ダーク系の画面との組み合わせ、各ページでの文字の読みやすさ。

## 追加: トマティーナの通知音（モザイクの名前空間に tomato があるとき／通知音の種類に「トマティーナ」）
- 要望: モザイクのサブ・サブサブネームスペースに tomato があれば、ブロードキャスト時はトマトを投げる音、受け取り時は投げつけられた音にしたい（トマティーナにちなむ）。同じ音を好きな人のために、通知音の種類にも追加。
- 対応: 取引に入っているモザイクの名前空間が、2階層目または3階層目に `tomato`（例 `foo.tomato`、`foo.bar.tomato`。大文字小文字は区別しない。1階層目だけの `tomato` や `tomatoes` は対象外）を持つとき、取引の開始（ブロードキャスト／ノードに通知）は「トマトを投げる音（ヒュッという風切り音）」、承認は「トマトを投げつけられた音（トマトが当たる「ぷちゃっ」。短く、水っぽく弾ける音）」で鳴る。通知音の種類に「トマティーナ」を追加（選ぶと、モザイクに関係なく常にこの2つの音）。
- 「カスタム」を選んでいるときは、自分で選んだ音を優先し、tomato のモザイクでも切り替えない。
- 仕組み: Symbol は WebSocket の取引にあるモザイクIDからノードで名前を引く（結果はキャッシュ。引けなければ通常の音）。NEM は取引のモザイクの名前空間をそのまま使う（マルチシグの中身も見る）。
- 音: `src/assets/tomato-throw.ogg` / `tomato-splat.ogg`（このために合成した自作の効果音。風切り音と、当たって潰れる「ぷちゃっ」）。
- 変更したファイル: `src/lib/tomatina.ts`（新規）・`src/lib/liveSound.ts`・`src/lib/symbol/live.ts`・`src/lib/nem/live.ts`・`src/lib/nem/liveReporter.ts`・`src/components/LiveUpdates.tsx`・`src/i18n/*.json`・`dev-tests/tomatina.test.ts`（新規）。
- **確認できていないこと**: 実際の tomato 名前空間のモザイクでの送受信、音の聞こえ方（合成音なので好みで差し替え可）。

## 修正: 通知音を「カスタム」にすると、取引の開始・承認の音が鳴らない
- 原因（推定）: カスタムの音は Blob URL を `<audio>` 要素で鳴らしていた。端末（特に Safari / iOS）によっては、IndexedDB から取り出した Blob を `<audio>` で再生できない、または新しい要素の再生がタップ操作なしでは許可されないため、通知が来たときに無音になる。失敗は `catch(() => undefined)` で握りつぶされていた。
- 対応: カスタムの音は Web Audio（AudioContext）で鳴らす。ページ上のタップ・キー操作で AudioContext を起こしておくので、あとから自動で来る通知でも鳴る。Web Audio が使えないときは `<audio>`、それも失敗したときは標準の音で鳴らす（無音にしない）。失敗はコンソールに警告を出す。
- 変更したファイル: `src/lib/liveSound.ts`・`src/lib/customLiveSound.ts`（Blob も保持）。
- **確認できていないこと**: 実機のブラウザでの再生（型チェックと、Chromium での Blob 保存・再生の確認のみ）。

## 変更: 通知音の種類に「カスタム」を追加 — 自分の音声ファイルをアップロードして使える
- 要望: 通知音の種類で、ファイルをアップロードしてカスタムに設定できるようにしたい。
- 対応: 設定 > 通知音の種類（チェーンごと）に「カスタム（自分のファイル）」を追加。ダイアログの下の「カスタムの音」で、「取引の開始の音」と「承認の音」に、それぞれ音声ファイル（mp3・wav・ogg・m4a など、ブラウザで再生できるもの）を選ぶ。1ファイル 1MB まで・10秒まで。選ぶと、種類が自動で「カスタム」になる。試し聴きと削除のボタンあり。選んでいない音は、標準の音で鳴る。Symbol と NEM で別々に持つ。
- 保存: ファイルは端末の IndexedDB（`IromeLiveSounds` / `custom_sounds`、キー = `<chain>:<started|confirmed>`）にだけ置き、どこにも送らない。鳴らすときは Blob の URL（CSP の `media-src` は `blob:` を許可済み）。起動時に読み込むので、読み込みが終わる前の一瞬は標準の音。通知音の種類の保存値に `'custom'` を追加（古い保存データはそのまま読める）。
- 変更したファイル: `src/lib/customLiveSound.ts`（新規）・`src/lib/liveSound.ts`・`src/components/LiveUpdates.tsx`・`src/pages/settings/SettingsTop.tsx`・`src/i18n/messages.json`（日本語・英語。ほかの言語は未翻訳のため、既存の言語の扱いに従う）。
- **確認できていないこと**: ブラウザでのファイル選択・保存・再生（型チェックのみ。フルビルドと `npm test` は未実行）。iOS Safari の `audio/*` の扱い、端末を再起動したあとに保存した音が残っていること。

## 変更: 通知音と通知音の種類を、チェーン（Symbol / NEM）ごとにした
- 要望: 通知音と通知音の種類もチェーンごとにしたい。
- 対応: 設定の「通知音」（オン・オフ）と「通知音の種類」は、いま開いているチェーンのぶんを設定する（項目名とダイアログの題名に「(Symbol)」「(NEM)」を表示）。実際に鳴らすときも、そのとき開いているチェーンの設定を使う。以前の設定（チェーン共通）は、Symbol と NEM の両方にそのまま引き継ぐ。
- 保存: `liveSound` / `liveSoundTheme` をやめ、`liveSoundByChain`（`{ symbol, nem }` のオン・オフ）と `liveSoundThemeByChain`（`{ symbol, nem }` の種類）にした。読み込み時（`merge`）に、古い保存の値を両チェーンへ移す。
- 変更したファイル: `src/store/appStore.ts`・`src/components/LiveUpdates.tsx`・`src/pages/settings/SettingsTop.tsx`。
- **確認できていないこと**: ブラウザでの表示と実際に鳴ること、古い保存データからの引き継ぎ（型チェックのみ。フルビルドと `npm test` は未実行）。

## 変更: このプロファイルのテーマ — いま開いているチェーン（Symbol / NEM）ごとに設定できるようにした
- 要望: プロファイル内のテーマを、設定中のチェーンごとに設定できるようにしたい（切り替えを足すのではなく）。
- 対応: 「このプロファイルのテーマ」は、いま開いているチェーンのぶんを設定する（ダイアログの題名と説明に、Symbol / NEM のどちらかを表示）。Symbol を開いて選んだテーマは Symbol を開いているときだけ、NEM を開いて選んだテーマは NEM のときだけ使う。サイドメニューでチェーンを切り替えると、テーマも切り替わる。選んでいないチェーンは、以前の「プロファイル全体」の設定（すでに選んでいた人のもの）があればそれ、無ければ共通のテーマに合わせる（一覧の先頭の項目に、従う先の名前を添える）。プロファイルのカスタムテーマの設定も、いま開いているチェーンのぶんになる。
- 保存: `profileThemes` に `<profileKey>#symbol` / `<profileKey>#nem` のキーで保存（以前のキー = `profileKey` は、そのまま「選んでいないチェーンの従う先」として読む）。プロファイル削除時の掃除は、この2つも同じプロファイルとして扱う。
- 変更したファイル: `src/theme/useThemeChoices.ts`・`src/store/appStore.ts`・`src/components/CustomThemeDialog.tsx`・`src/pages/settings/SettingsTop.tsx`・`src/i18n/messages.json`・`docs/FEATURES.md`。
- **確認できていないこと**: ブラウザでの表示、チェーン切り替え時に実際にテーマが切り替わること（型チェックのみ。フルビルドと `npm test` は未実行）。

## 変更: ペーパーウォレット — ニーモニック版の2枚目以降に、プロファイルで表示中のアカウントの秘密鍵を付けられるようにした
- 要望: ニーモニック版のペーパーウォレットに、プロファイル内に表示されているアカウントの秘密鍵も、2枚目以降としてダウンロードできるようにしてほしい。
- 対応: 枠の中に「表示中のアカウントの秘密鍵も、2枚目以降に付ける（N件）」のチェック（初期値はオン）を追加した。オンのとき、1枚目はこれまでどおりのニーモニック、2枚目以降は、プロファイルで非表示にしていない（かつ Ledger・SSS・閲覧用ではない）アカウントについて、インデックス順に、アカウントとチェーン（Symbol → NEM）ごとに1枚ずつ。各ページの左上に日付と並べて「INDEX n」（半角英数字の名前をつけていればその名前も）を印刷する。鍵はニーモニックから導出する（Symbol はメインネットなら 4343、テストネットなら画面が渡すコイン種別、NEM は共通）ので、選んだネットワークに合った鍵とアドレスになり、パスワードの再入力は要らない。Symbol のページには秘密鍵の QR とアドレスの QR、NEM のページにはアドレスの QR と「復元のしかた」。
- 対象外: 秘密鍵から取り込んだアカウント（ニーモニックから導出できないもの）。それらは、アカウントごとの秘密鍵のバックアップ画面から取り出す。日本語のインデックス名は、用紙のフォントが対応していないため印刷しない（「INDEX n」のみ）。
- 変更したファイル: `src/lib/paperWallet.ts`（`extraSheets`・`accountLabel`）・`src/lib/paperWalletExport.ts`・`src/components/PaperWalletButton.tsx`・`src/pages/wallet/WalletBackup.tsx`・`src/i18n/messages.json`・`dev-tests/paper-wallet.test.ts`。
- **確認できていないこと**: ブラウザでの表示とダウンロード、印刷した QR を公式ウォレットで読み取れること、フルビルド（`paper-wallet.test.ts` は実行して全件通った）。

## 変更: ペーパーウォレット — ダウンロードの前に、メインネットかテストネットかを選べるようにした
- 要望: ペーパーウォレットのダウンロードで、メインネットかテストネットかを選ばせてほしい（これまではアプリで選んでいるネットワークに固定だった）。
- 対応: ペーパーウォレットの説明・「メインネット / テストネット」の切り替え・ダウンロードボタン・注意書きを1つの枠にまとめた（切り替えが、この用紙だけに効くと分かるように。下のキーストア・公式ウォレット書き出しとは別）。初期値はアプリで選んでいるネットワーク（mijin v2 のときはメインネット）。選んだネットワークで、アドレス（Symbol・NEM）、QR のネットワークとチェーンのハッシュ、用紙の右の帯の「MAINNET / TESTNET」を作る。ニーモニックの版は、メインネットなら常にコイン種別 4343、テストネットなら画面が渡す「テストネットのコイン種別」（公式互換の鍵は 1）で Symbol の鍵を導出する。ファイル名にもネットワークを入れた（`irome-paper-wallet-<chain>-<network>-...`）。
- 変更したファイル: `src/lib/paperWalletExport.ts`・`src/components/PaperWalletButton.tsx`・`src/pages/wallet/WalletCreationMnemonic.tsx`（新規プロファイルは常に公式互換のテストネット鍵を持つので、コイン種別 1 を渡す）・`src/i18n/messages.json`。
- **確認できていないこと**: ブラウザでの表示と実際のダウンロード、テストネットの用紙の QR を公式ウォレットで読み取れること（このサンドボックスは依存パッケージを入れられず、フルビルドと `npm test` は実行していない。変更したファイルの型チェックのみ確認）。

## 変更: ペーパーウォレット — 秘密鍵は Symbol 用・NEM 用の 2 枚に分け、右上のロゴを Symbol / NEM のロゴにした
- 要望: 秘密鍵の版は、Symbol の秘密鍵か NEM の秘密鍵か分からない。Symbol の方と NEM の方の 2 枚に分け、右上のロゴは IROME ではなく、Symbol の方は Symbol のロゴ、NEM の方は NEM のロゴにしてほしい。
- 対応: 秘密鍵の PDF は 2 ページ（1 ページ目が Symbol、2 ページ目が NEM）。各ページは、そのチェーンのアドレスと「Your Symbol Private Key」/「Your NEM Private Key」だけを載せ、右上は `logo_symbol.png` / `logo_nem.png`、右の帯の表示は「SYMBOL  TESTNET」/「NEM  TESTNET」。Symbol のページは、秘密鍵の QR（Symbol の標準形式）とアドレスの QR、NEM のページは「復元のしかた」とアドレスの QR（NEM には秘密鍵の標準 QR が無い）。ニーモニックの版は、これまでどおり両チェーンを載せた 1 枚（右上は IROME のロゴ）。
- 秘密鍵の QR は、元のチェーンに関わらず作る（同じ秘密鍵から Symbol のアカウントも出るため）。
- 変更したファイル: `src/lib/paperWallet.ts`・`src/lib/paperWalletExport.ts`・`dev-tests/paper-wallet.test.ts`。
- **確認できていないこと**: 同じ 16 進の秘密鍵が、実際の Symbol・NEM のウォレットで、ここに載せたアドレスのアカウントになること（アドレスは既存の導出関数で出している）。印刷、ブラウザでのダウンロード。

## 変更: ペーパーウォレット — NEM のアドレスの QR も載せた（QR は 3 枚）
- 要望: QR コードは、NEM のアドレスの分も欲しい。
- 対応: QR のカードを「秘密（ニーモニック / 秘密鍵）」「SYMBOL ADDRESS」「NEM ADDRESS」の 3 枚にした（カードは少し小さくなった）。Symbol は連絡先 QR、NEM は NEM のアドレス QR。ニーモニック版・秘密鍵版のどちらも、両チェーンの QR を作る。NEM のニーモニック版（秘密の QR が無い）は、1 枚目が「復元のしかた」になる。その文章から「上のパス」という言い方を外した（パスはシートに載せなくなったため）。
- 変更したファイル: `src/lib/paperWallet.ts`・`src/lib/paperWalletExport.ts`。
- **確認できていないこと**: 印刷したときの QR の読み取りやすさ（1 枚あたり約 98pt 角）、ブラウザでのダウンロード。

## 変更: ペーパーウォレット — Symbol と NEM の両方のアドレスを載せ、小さい文字を省き、作成日を左上へ
- 要望: Symbol と NEM の統合ウォレットなので、「Your NEM Address」も載せたい。「Your Symbol Mnemonic」は「Your Mnemonic」にしたい。ネットワーク・パス、公開鍵、「人に見せない」注意、「Generated locally ...」の行は載せない。作成日は左上に。
- 対応: 文字の欄を「Your Symbol Address」「Your NEM Address」「Your Mnemonic」（秘密鍵版は「Your Private Key」）の順にした。ニーモニックは、同じ言葉から Symbol と NEM のアカウント（インデックス 0）を出す。秘密鍵版は、同じ秘密鍵から両チェーンの公開鍵とアドレスを出す。作成日は左上の小さな枠に出す。
- 併せて: QR の名前は「SYMBOL ADDRESS」/「NEM ADDRESS」（シートのチェーンに合わせる）。右の帯の表示は「SYMBOL / NEM  TESTNET」などにした。
- 変更したファイル: `src/lib/paperWallet.ts`・`src/lib/paperWalletExport.ts`・`dev-tests/paper-wallet.test.ts`。
- **確認できていないこと**: ブラウザでのダウンロード・印刷。NEM のアドレスの導出は、既存の関数（`nemAddressFromPublicKey` など）をそのまま使っただけで、実機の NEM ウォレットとの突き合わせはしていない。

## 変更: ペーパーウォレットを、横長のカード型（公式 Symbol のペーパーウォレット風）に作り直し、IROME のロゴ・色に合わせた
- 要望: ペーパーウォレットを、Symbol 公式のもの（横長カード。左に飾り、真ん中に QR 2つと文字、右に縦の帯）のようなデザインにしてほしい。ただし IROME Wallet なので、ロゴやデザインも IROME に合わせてほしい。
- 対応: A4 縦 1 枚をやめ、公式と同じ縦横比（約 2.5 : 1）の横長カード 1 枚にした。
  - 左: 色目の六角形ロゴ（五重の塔）と、青海波（せいがいは）の薄い模様。
  - 真ん中: QR を 2 つ（秘密 = ニーモニック / 秘密鍵、アドレス）。名前は QR の右に縦書き。その下に、アドレスと、ニーモニック（または秘密鍵）を文字で。公開鍵・ネットワーク・パス、「人に見せない」旨の注意、作成日（端末内で作ったこと）は小さく。
  - 右: 濃い帯に、筆文字の「IROME」、縦書きの「PAPER WALLET」、チェーンとネットワーク（例: SYMBOL TESTNET）。コーラル → ピンク → ラベンダー → ミントの縦のグラデーションの線つき。
  - NEM のニーモニック版（秘密の QR が無い）は、QR の枠に「復元のしかた」を入れる。
- 直したこと（ついで）: PDF のロゴの文字が、改名前の「KASANE」の字形のままだった。画面と同じ筆文字の「IROME」にした（請求書 PDF のヘッダーも同じ部品なので、同時に直った）。
- 作り方: 筆文字の形は、画面のロゴと PDF で同じものを使うよう、`src/lib/iromeBrushPaths.ts` に切り出した（`BrushLogo.tsx` はこれを読み込む。見た目は変わらない）。PDF 内の部品は、ページの高さを `page.getHeight()` から取るようにし、A4 でもカードでも使える。
- 変えていないこと: 鍵や QR の中身・導出・ダウンロードの流れ（`paperWalletExport.ts`、`PaperWalletButton.tsx`）。外部フォント・テンプレートは使わず、端末内だけで作る点も同じ。
- 翻訳: `wallet.paper_wallet_hint_*` の「A4・1枚」を「横長カード型 PDF（1枚）」に変えた（ja・en。zh・ko・ru は英語表示のまま）。
- 変更したファイル: `src/lib/paperWallet.ts`・`src/lib/iromeBrushPaths.ts`（新規）・`src/components/irome/BrushLogo.tsx`・`src/i18n/messages.json`・`dev-tests/paper-wallet.test.ts`。
- 確認したこと: `npm run lint`（エラー 0）・`npm test`（142 本すべて成功）・`npm run build`。Symbol（ニーモニック・秘密鍵）と NEM の 3 パターン、請求書 PDF を画像にして目で確認した。
- **確認できていないこと**: 実際に印刷したときの大きさ・色。ブラウザからダウンロードしたときの動作（この環境にブラウザが無い）。QR の読み取り（見た目の確認には仮の QR を使った。中身を作る処理は変えていない）。

## 修正: 初めて開くときの、読み込み中の画面の色を、初期テーマ「色目」に合わせた
- 要望: 初めてアプリを開くときのテーマは、「色目」にしてほしい。
- 状況: 保存されたテーマが無いときの初期値は、すでに「色目」（`src/store/appStore.ts` の `themeMode: 'irome'`）だった。ただ、読み込みの途中（画面が出る前）は、`index.html` の初期値のまま、背景が白（NEMホワイトの値）、スマホのブラウザの上の帯が濃い紫（Symbolダークの値）になっていた。
- 対応: `index.html` の `<html>` に `data-theme="irome" data-chain="base"` を付け、`theme-color` を色目の背景（`#FFF8F1`）にした。起動後は、これまでどおり `main.tsx` が選ばれているテーマに合わせる。すでにテーマを選んだ人の選択は変わらない。
- 変更したファイル: `index.html`。
- **確認できていないこと**: `npm run build` と、実機・ブラウザでの表示（この環境に `node_modules` が無い）。
- 補足: 保存データを消した状態（初回）で、設定 > テーマ が「色目」になっていることは、コードの上で確認しただけ。

## 変更: タブのロゴ（ファビコン）を背景の透明な PNG にし、Safari・ホーム画面用のアイコン（背景は白）を作り直した
- 要望: ファビコンを透過 PNG にしたい。Safari にもアイコンを出したい。GitHub のページをスマホのブックマーク（ホーム画面）からアプリのように開くとき、アイコンの周りが黒ではなく白になるようにしたい。
- 対応: `src/assets/irome_mark.png`（背景が透明の六角形のロゴ）から作り直した。
  - タブ用: 32px と 192px の PNG。背景は透明（これまでは暗い色の四角が敷いてあった）。
  - Safari・ホーム画面用（`apple-touch-icon`、180px）: 背景を不透明の白にした。iOS は透明な部分を黒で埋めるため、白を敷いて、ロゴは iOS の角丸で欠けないよう余白を取って中央に置いた。
- 変えていないこと: アイコンはこれまでどおり `index.html` に data URI で埋め込んだ（`dist/` は `index.html` 1 ファイルのまま。CI の「ファイルが 1 つだけ」の確認もそのまま通る想定）。
- 変更したファイル: `index.html`。
- **確認できていないこと**: `npm run build`（この環境に `node_modules` が無い）、および Safari・iPhone・Android の実機での表示。ホーム画面のアイコンは、追加した時点の絵が保存されるため、いったん削除して追加し直さないと変わらない。Safari は data URI のアイコンをタブに出さないことがある（その場合は、ファイルとして置く方法が必要）。

## 追加: ノード構築 — すでに動いている symbol-bootstrap 製・Shoestring 製のノードを、画面から使えるようにした
- 要望: ノード構築機能（サービス > ノード）で、すでに稼働中のノードも、このウォレットで操れるようにしたい。symbol-bootstrap 製でも Shoestring 製でも対応してほしい。
- 対応: 画面に「既存のノードを使う」カードを足した（エージェントに繋ぐと出る）。エージェントの作業場所の中から、ノードのフォルダを**名前だけ**で探し（`GET /v1/existing-nodes`。中身は開かない）、symbol-bootstrap 製 / Shoestring 製の表示つきで並べる。押すと、作業フォルダを変える・よく使うコマンド（`docker compose ps -a`・`logs`・`restart`、`symbol-bootstrap healthCheck`、`shoestring health` など）を入力欄に入れる。
- 確認: 見つかったノードのフォルダで、設定・鍵・データを作り直す・消すおそれのあるコマンド（symbol-bootstrap の `config`・`start`・`clean`・`resetData`・`encrypt`・`decrypt`、Shoestring の `init`・`setup`・`reset-data`・`import-bootstrap`・`import-harvesters`）を実行しようとすると、バックアップと版の確認つきのポップアップが出る。
- 変えていないこと: エージェントの許可リスト・待ち受け（127.0.0.1 だけ）・トークン・作業場所の外へ出ない決まりは、そのまま。新しく通るコマンドは無い。
- 使い方・注意（作業場所を既存ノードの親に合わせる・root で作ったノードの持ち主・許可リストの外は使えない）: `docs/NODE.md` の「既存のノードを使う」。
- 翻訳: `service.node_ex_*` を ja・en に追加。zh・ko・ru は英語で表示される。
- 変更したファイル: `src/lib/node/existingNodes.ts`（新規）・`src/server/node-agent/existingNodes.ts`（新規）・`src/pages/node/ExistingNodeCard.tsx`（新規）・`src/pages/node/NodePage.tsx`・`src/server/node-agent/agent.ts`・`src/lib/node/agentClient.ts`・`src/i18n/messages.json`・`dev-tests/node-existing.test.ts`（新規）・`docs/NODE.md`。
- 確認したこと: `npm run lint`（エラー 0）・`npm test`（142 本すべて成功）・`npm run build`。
- **確認できていないこと**: 実物の symbol-bootstrap・Shoestring のノードでの動作と、画面（ブラウザ）での見た目・操作。ノードのフォルダの見分け方（特に Shoestring）は、名前に基づく想定。

## 変更: アカウント — 「アカウントの追加」を、一覧から選ぶ形から、押すたびに次のインデックスが出る形に改めた（上限なし）
- 要望: 「アカウントの追加」は、アカウントの一覧が出るものではなく、押したらインデックス番号の順に出てくる形にしたい。インデックスはいくつまででも出せるようにしたい。
- 対応: 一覧のダイアログをやめた。押すと、まだ表示していないシードアカウントのうち、いちばん若いインデックスを 1 つ表示して選択する。作成時に導出済みの 0〜9 を表示し終えたら、パスワードを確認して、次のインデックスをリカバリーフレーズからその場で導出して追加する（`WalletsHelper.addNextDerivedAccount`）。使われていない最小の番号を使い、途中が欠けていればそこから埋める。プロファイルが持つチェーン（Symbol / NEM）すべてに同じ番号で作り、テストネット用の鍵（コイン種別 1）を持つプロファイルはそれも導出する。
- 上限: アプリ側の上限は設けていない（BIP32 の規格上は 2³¹−1 まで）。
- パスワードが要る理由: 保存してあるリカバリーフレーズはパスワードで暗号化されており、鍵は公開鍵だけからは導出できないため。導出済みの 0〜9 だけが、パスワードなしで出せる。
- 作れない場合: 秘密鍵・Ledger のプロファイルはリカバリーフレーズが無いため、新しい番号は作れない（理由を表示する）。
- 翻訳: `account.add_no_mnemonic`・`account.index_added`・`account.add_failed` を ja・en に追加。zh・ko・ru は英語で表示される。
- 変更したファイル: `src/pages/account/AccountPage.tsx`・`src/lib/storage.ts`・`src/i18n/messages.json`。
- **確認できていないこと**: `npm run check`（lint・テスト・ビルド）と実機での動作。この環境に `node_modules` が無く、構文の確認だけ行った。

## 修正: README・CONTRIBUTING に残っていた旧リポジトリ名（KASANE-Wallet）を IROME-Wallet に直した
- 対応: README のバッジ 2 つのリンク先と「公開版」の URL、CONTRIBUTING の `git clone` と `cd` を、`YUTOpian/IROME-Wallet` に合わせた。
- 変更したファイル: `README.md`・`CONTRIBUTING.md`。

## 修正: 「この PC の環境」 — 「あり」・バージョン・「入れる」のボタンが枠からはみ出ないよう、左へ寄せた
- 困りごと: 名前の欄を 140px（広い画面は 260px）に固定したため、「あり」・バージョン・「tools/ に専用を入れる」が右へ押され、枠からはみ出す幅があった。
- 対応: 名前の欄を、狭い画面は 96px・広い画面は 180px に縮めて、3 つを左へ寄せた（長い名前は、欄の中で折り返す）。バージョンは、引き続き折り返さない。
- 変更したファイル: `src/pages/node/NodePage.tsx`。
- **確認できていないこと**: 実際の画面幅での表示（ビルド・表示確認はしていません）。

## 修正: 「この PC の環境」 — 狭い画面で、Node.js・Python のバージョンが途中で折り返してずれるのを直した
- 困りごと: 画面が狭いと、`v26.5.0`・`Python 3.13.9` のようなバージョンが文字の途中で折り返され、行ごとに「あり」の位置もずれていた。
- 対応: バージョンは折り返さず（`white-space: nowrap`）、1 つの塊として次の行へ回るようにした。狭い画面での名前の欄は、幅を 140px に固定して、「あり」の位置を行ごとにそろえた（広い画面は、これまでの 260px）。
- 変更したファイル: `src/pages/node/NodePage.tsx`。
- **確認できていないこと**: 実際の画面幅での表示（`node_modules` が無く、ビルド・表示確認はしていません）。

## 変更: ノード構築 — リンクの文言を「Shoestring でノードを建てる手順の詳細」に改めた
- 対応: 「ノード構築」のカードのリンク（`service.node_oc_...` の下の `service.node_ss_open`）を、ja「Shoestring でノードを建てる手順の詳細 →」、en「Details: Building a node with Shoestring →」にした。ko・zh・ru も同じ趣旨に直した（「開く」→「詳細」）。リンク先・動作は変えていない。

## 変更: ノード構築 — カードの題を「ワンクリックで構築する」から「ノード構築」に改めた
- 対応: 画面の題（`service.node_oc_title`）を、ja「ノード構築」・en「Build a node」にした。コード内のコメント・`docs/NODE.md` の呼び名も合わせた。ボタン・手順・動作は変えていない。
- 注意: 過去の変更記録の「ワンクリックで構築する」は、当時の呼び名のまま残している。

## 変更: ノード構築 — 「Shoestring でノードを建てる手順」へのリンクを、「この PC の環境」から「ノード構築」へ移した
- 要望: 手順は、具体的な構築の説明として、「ノード構築」のところから開けるようにしたい。「この PC の環境」からは、リンクを外したい。
- 対応: 「この PC の環境」の Shoestring の行にあった「Shoestring でノードを建てる手順を開く →」を削除し、同じリンクを「ノード構築」のカード（ボタンの下）に置いた。リンク先（`?view=shoestring` の手順の画面）は、これまでのまま。構築中は押せない。
- 変更したファイル: `src/pages/node/NodePage.tsx`・`src/pages/node/OneClickCard.tsx`。翻訳は、既存の `node_ss_open` をそのまま使う（追加・削除なし）。
- **確認できていないこと**: `npm run check` は、この環境に `node_modules` が無く実行していません。

## 追加: ノード構築 — Windows でも、Docker を画面の「入れる」から入れられるようにした
- 困りごと: Windows では、Docker に「入れる」ボタンが無く、「公式サイト」のリンクだけだった（Docker Desktop のインストーラーが管理者権限を要し、このエージェントは昇格しない決まりのため、案内だけの作りだった）。
- 対応:
  - **Windows に「入れる」ボタンを出した**（`irome install docker` も同じ）。流れは、Docker 公式（`desktop.docker.com`）から `Docker Desktop Installer.exe`（x64 / ARM64）を取得 → Windows の署名（Authenticode）を確かめる（署名が有効で、発行元が `Docker Inc` のときだけ先へ）→ `install --quiet` で起動 → 入ったかを確かめる。**エージェント自身は昇格しない**。管理者権限は、`Start-Process -Verb RunAs` で Windows に UAC を出してもらい、**ご自身が「はい」を押す**。「いいえ」なら、何も入らずに終わる。
  - 署名が合わない（無署名・改ざん・信頼できない・別の発行元）ときは、UAC の前に止まる。署名を確かめたあと、起動の直前に、取得したときの SHA-256 と同じかをもう一度確かめ、差し替わっていれば起動しない。動かす外部コマンドは、`System32` の PowerShell（絶対パス・`-EncodedCommand` の固定のスクリプト）だけ。ファイルの場所は、環境変数で渡す。使用許諾（`--accept-license`）は付けず、初回の起動でご自身が同意する。
  - すでに `docker` が使える・Docker Desktop が入っているときは、何もしない。WSL 2 の準備で再起動を求められたとき（終了コード 3010）は、そう伝える。インストーラーが足した `docker.exe` の場所を、すでに動いているエージェントも PATH の末尾に足して見つける（`dockerDesktopBinDirs` を Windows に対応）。
  - 押すと、Windows 用の確認ダイアログが出る（することの全部・絞っていること・入れたあとのこと）。Linux の確認ダイアログ（sudo・docker グループ）と、Mac の確認ダイアログは、そのまま。ログイン用のパスワード入力欄は、Linux だけで開く。
  - 翻訳（ja・en・zh・ko・ru）: Windows 用の確認ダイアログ 8 キー（`node_dkw_*`）を追加。`node_docker_howto`・`node_pre_install_docker`・`node_dk_limits_body`・`node_dkm_limits_body`・`node_allowed_body`・`node_ss_req_body` の、「Windows は画面から入れられない」の記述を直した。
  - ドキュメント: `docs/NODE.md`（表・Windows の手順・Windows ネイティブの注記）、`docs/FEATURES.md`。
- 確認したこと: `node-docker-install.test` 302 項目（Windows: 呼ぶ順番〔署名の確認が起動より先〕・呼ぶコマンドが PowerShell〔絶対パス〕だけ・署名が合わないとき〔無署名・改ざん・信頼できない・別の発行元・紛らわしい名前・出力の崩れ・PowerShell の失敗〕に起動せず一時フォルダを消すこと・確認のあとの差し替えを断ること・UAC で「いいえ」のとき何も入らないこと・再起動が要るとき・取得の失敗・対応外の CPU・停止）。`npm test` 全 140 本、`tsc -b` が通る。Linux・Mac の手順は変えていない（既存の試験が、そのまま通る）。
- **確認できていないこと**: **実物の Windows での実行**（PowerShell の `Get-AuthenticodeSignature`・`Start-Process -Verb RunAs`・実際のインストーラー・WSL 2 の準備・初回の起動）。**発行元の名前（`Docker Inc`）は、実物の `Docker Desktop Installer.exe` に `Get-AuthenticodeSignature` をかけて、合うか確かめてください**（合わないと、安全側に止まるだけで、入りません。画面に、見つかった名前が出ます）。画面の見え方（ダイアログの長さ・折り返し）も未確認。

## 追加: ノード構築 — Mac でも、Docker を画面の「入れる」から入れられるようにした
- 困りごと: Mac で「この PC の環境」を開くと、Docker に「入れる」ボタンが無く、「公式サイト」のリンクだけだった（Docker の導入は Linux の Ubuntu・Debian 系だけで、Mac・Windows は案内だけの作りだった）。
- 対応:
  - **Mac に「入れる」ボタンを出した**（`irome install docker` も同じ）。**`sudo`・パスワードは使わない**。Docker 公式（`desktop.docker.com`）から `Docker.dmg` を取得 → 読み取り専用で開き、Apple の署名（開発元 Docker Inc の Team ID・識別子 `com.docker.docker`・`codesign --verify --deep --strict`・`spctl` の公証）を確かめる → `/Applications`（書けなければ `~/Applications`）に `Docker.app` を置く → ディスクイメージを閉じて一時フォルダを消し、Docker Desktop を起動する。**署名が 1 つでも合わなければ、何も置かずに止まる。** すでに `Docker.app` があれば、上書きせず、起動だけする。
  - 押すと、Mac 用の確認ダイアログが出る（することの全部・絞っていること・初回の起動で Docker 自身が使用許諾と macOS のパスワードを聞くこと）。Linux の確認ダイアログ（sudo・docker グループ）は、そのまま。
  - Windows は、これまでどおり案内だけ（Docker Desktop のインストーラーが管理者権限と WSL2 の設定を要するため）。
  - エージェントの内部: 大きなファイルを、メモリに溜めずにディスクへ直接書く取得（`downloadToFile`。上限・ホスト・リダイレクトの確認は、これまでと同じ）を足した。取得の待ち時間は、全体ではなく「何も届かない時間」で数える。取得先は `desktop.docker.com` の 1 つだけで、Node.js・Python・Linux の鍵の取得先には足していない。Mac の子プロセスの `PATH` の末尾に `Docker.app/Contents/Resources/bin` を足し、Docker Desktop が `/usr/local/bin` に `docker` を作る前でも、「あり」と出る。
  - 翻訳（ja・en・zh・ko・ru）: Mac 用の確認ダイアログ 8 キー（`node_dkm_*`）を追加。`node_docker_howto`・`node_pre_install_docker`・`node_dk_limits_body`・`node_allowed_body`・`node_ss_req_body` を、Mac でも入れられる書き方に直した。
  - ドキュメント: `docs/NODE.md`（表・Mac の手順・Windows の注記）、`docs/FEATURES.md`。
- 確認したこと: `node-docker-install.test` 243 項目（Mac: 呼ぶ順番・呼ぶコマンドが絶対パスの 5 つだけ・sudo もシェルも使わない・署名が合わないとき〔署名の検証・Team ID・識別子・Gatekeeper・コピー後の検証〕に何も置かない・ディスクイメージを必ず閉じる・一時フォルダを消す・閉じられなければ触らない・別ホストへのリダイレクトを断る・停止・すでに入っているとき何もしない・Docker.app があれば起動だけ・Linux・Windows の手順が変わっていない）、`node-provision.test` 78 項目、サーバー側の 3 ファイルとテストの型検査、5 言語のキーの過不足 0・JSON の構文。
- **確認できていないこと**: **実物の Mac での実行**（`hdiutil`・`codesign`・`spctl`・`ditto`・`open`、実際の Docker.dmg の取得、Docker Desktop の初回の起動）。署名の確認に使う Team ID（`9BNSXJN65R`）は、実物の `Docker.app` に `codesign -dv` をかけて合うか確かめてください（合わないときは、安全側に止まるだけで、入りません）。`NodePage.tsx` の `tsc -b`・画面の表示（ダイアログの長さ・折り返し）も未確認（依存パッケージが無い環境）。

## 修正: ノード構築 — Docker を画面から入れられるようにしたことに合わせて、説明・コマンド・翻訳の取りこぼしを直した
- 困りごと: Docker を画面から入れられるようにしたのに、画面の説明が古いまま・実際より多くを約束する書き方で、入れるコマンドも載っていなかった。
- 対応:
  - **「この PC の環境」の Docker の説明**（`node_docker_howto`）: Linux（Ubuntu・Debian 系）は、「入れる」または `irome install docker` で、Docker Engine を入れて起動し、いまのユーザーを docker グループに入れる。daemon.json など、これ以外の設定は変えないと明記。入ったかは `docker --version`・`docker compose version`・`docker info`（この画面で打てる）で確かめる。Linux は、ログインし直してエージェントも起動し直すまで、画面から docker のデーモンに繋げない。Mac・Windows は、Docker Desktop を入れて**起動**する（Mac も）。
  - **Shoestring の「必要なもの」**（`node_ss_req_body`）: 「Docker は画面からは入れられません」を、Linux の Ubuntu・Debian 系は入れられる、Mac・Windows は Docker Desktop、に直した。手順 1 のひな型に `irome install docker` を足した。
  - **許可しているコマンドの一覧**（`node_allowed_body`）に、`irome install docker`（sudo を 1 回・確認つき・uninstall は通さない）を足した。
  - **zh・ko・ru**: Docker の導入の確認ダイアログとひな型の注記 12 キー（`node_dk_*`・`node_pre_install_docker`）が無く、英語のまま出ていたので、翻訳を追加。`node_rej_irome_usage` に `docker` が無かったのと、`irome upgrade` の対象が古かったのも、ja・en に合わせた。
  - ドキュメント: `docs/FEATURES.md` の「Docker は案内だけ」、`docs/NODE.md` の手順 1・コマンドの表を直した。
- 確認したこと: 5 言語とも、キーの過不足 0・JSON の構文。**画面の表示（長さ・折り返し）と、実物の Ubuntu・Debian での Docker 導入は未確認**。

## 追加: 翻訳（中国語・韓国語・ロシア語）の未翻訳キーを補完
- 困りごと: zh・ko・ru に、英語のまま表示されるキーが各 396 件残っていた（ノード構築画面 `service.node_*` 380 件、実行アカウント・ハーベストのマルチシグ案内 15 件、ほか）。
- 対応: 3 言語とも 396 件を翻訳して `zh.json`・`ko.json`・`ru.json` に追加。既存の用語に合わせた（zh: 共同签名者・收割・多重签名、ko: 공동 서명자·하베스팅·멀티시그、ru: соподписант・харвестинг・мультиподпись）。
- 確認したこと: 3 言語とも英語に対する不足 0・余分 0、`{{...}}` の差し替え文字が原文と一致、複数行の配列の要素数が一致、JSON の構文。**画面での表示は未確認**（見た目の長さで崩れる箇所があれば調整が要る）。

## 修正: ハーベスト（Symbol）をマルチシグアカウントでも使えるように
- 困りごと: ハーベスト画面は、ウォレット自身のアカウントから直接送る作りだけだった。マルチシグアカウントのキーリンク・投票鍵・開始・停止は `Failure_Multisig_Operation_Prohibited_By_Account` で拒否され、連署者側でも選べなかった。
- 対応:
  - 画面に「実行するアカウント」を追加。マルチシグを選ぶと、そのアカウントの状態を読み、リンク／解除は**連署者のウォレットが署名するアグリゲートの中の取引**（`key_link`）として送る。他の連署が要るときは bonded＋ハッシュロック。
  - 手数料・ロックは連署者のウォレットの残高で判定（アカウント自身には最低残高だけ求める）。承認待ちの分の連署の大きさも手数料に入れる。
  - 開始: リモート / VRF の鍵を新しく作ってリンクし、他の連署が不要なら続けて委任リクエストを送る。リモート / VRF の秘密鍵は**この端末に保存せず**、送信後に一度表示する（承認待ちのときは、承認後に「委任リクエストの再送」へ入力）。
  - 自分のアカウントがマルチシグのウォレットでは、送る操作を止めて案内する。拒否のエラーも案内にした。
- 変更: `lib/symbol/harvestMultisig.ts`（新規）・`aggregate.ts`（`key_link`）・`tx.ts`・`api.ts`（`sendHarvestDelegationRequest`、手数料見積もりの余白）・`pages/harvest/` 3ファイル・`AggregatePage.tsx`・`messages.json`（ja・en）。
- 確認したこと: 型検査（依存の型が無いため、`any` になる部分は未検証）、`messages.json` の構文。**既存テストの実行・画面の表示・実際のノードでの動作は未確認**。

## 修正: マルチシグアカウントで使えなかった機能を使えるように（ソーシャルメタデータ・投票）
- 困りごと: サービスの機能のうち、マルチシグアカウントの名前で実行できないものがあった（自分のアカウントでしか送れず、マルチシグ口座を選べない／選んでも `Failure_Multisig_Operation_Prohibited_By_Account` で拒否される）。
- 対応（どちらも、連署しているマルチシグアカウントを「実行するアカウント」から選ぶ。自分の署名だけで足りれば complete、他の連署が要れば bonded＋ハッシュロック）:
  - **ソーシャルメタデータ**: 登録先をマルチシグアカウントにできる。いま登録されている内容もそのアカウントのものを読む。手数料はアグリゲートの大きさで見積もり、bonded のときはロックの預け金も残高不足の判定に入れる。
  - **投票（Symbol）の作成**: マルチシグ名義で作れる。投票のアドレスのもとになる作成者の公開鍵は、そのアカウントの鍵（`buildPollMessages` に渡す）。
  - **投票（Symbol）の投票**: マルチシグ名義で投票できる。複数の選択肢は 1 つのアグリゲートにまとめる（ロックは 1 回）。ホワイトリスト・モザイク保有量・投票済みの判定は、選んだアカウントのアドレスで行う。連署待ちの票は、連署が揃うまで集計に入らないので「投票済み」にしない。
  - 拒否のエラーは、汎用の失敗ではなく「マルチシグアカウントからは送信できません」の案内にする。
- 変更: `hooks/useCosignAccounts.ts`・`lib/symbol/votingApi.ts`（`signer` を追加、`sendSymbolVotesAsMultisig`）・`pages/social/SocialMetadataEditor.tsx`・`pages/voting/SymbolVotingCreate.tsx`・`SymbolVotingDetail.tsx`。
- 確認したこと: 変更したファイルの構文。**型検査・画面の表示・実際のノードでの動作は未確認**（依存パッケージの無い環境）。
- ハーベスト関連は、次の項目で対応。

## 修正: ネームスペース — 連署しているマルチシグアカウントのネームスペースを、一覧から更新・エイリアス設定できるように
- 困りごと: 連署者のウォレットから、マルチシグアカウントのネームスペースを更新しようとしても、そのアカウントを選べなかった。一覧が「自分のアカウント」の分しか出さず、更新・エイリアスのポップアップは一覧の行から開く作りのため、連署者に自分のネームスペースが無いとポップアップ自体が開けなかった。マルチシグアカウントが自分で送った形になると `Failure_Multisig_Operation_Prohibited_By_Account` で拒否される。
- 対応:
  - ネームスペース一覧に「実行するアカウント」の選択を追加（連署しているマルチシグアカウントがあるときだけ表示）。選ぶとそのアカウントのネームスペースが並び、行の「更新」「エイリアス」はそのアカウントのまま開く（連署者が署名するアグリゲート。他の連署が要るときは bonded）。
  - 更新・エイリアスのポップアップは、一覧で選んでいるアカウントを最初から選んだ状態で開く（`useCosignAccounts` に初期アカウントと `ready` を追加。選択が決まるまで一覧を読まないので、自分のアカウントの行が一瞬出て選ばれることもない）。
  - エラーの分類: ノードの状態コードが `SymbolSendError` の `code` に入っていなくてもメッセージから拾うようにした（登録・更新・エイリアス）。マルチシグでの拒否が「ネームスペースを登録できませんでした」ではなく、原因の分かる案内になる。
- 変更: `hooks/useCosignAccounts.ts`・`pages/namespace/NamespaceList.tsx`・`NamespaceRenew.tsx`・`NamespaceAlias.tsx`・`NamespaceRegister.tsx`。
- 確認したこと: 変更した5ファイルの構文。**型検査・画面の表示・実際のノードでの更新（マルチシグ）は未確認**（依存パッケージの無い環境のため）。

## 追加: ノード構築 — 常駐の見張りに、通知（Webhook）と作業フォルダの自動検出
- 困りごと: 常駐の見張りが「あきらめた」ときも、画面を開くまで気づけなかった。再起動の作業フォルダは手入力だった。
- 対応:
  - **通知**: https の Webhook を設定すると、再起動した・失敗・あきらめた・正常に戻ったときに、短い文を送る。送り先は https のみ（IP・localhost・「.」の無い名前・`.local` / `.internal`・ユーザー名つきは不可）、リダイレクトは辿らない。URL は秘密として扱い、`.irome-watchdog.json`（600）にだけ保存、状態には返さない（設定済みかとホスト名だけ）。保存で省略＝残す、空＝消す。失敗しても見張りは続け、記録に 1 行残す。文にはホスト名だけを入れる。
  - **自動検出**: 画面の「探す」→ `GET /v1/compose-dirs`。名前だけを見て（中身は開かない）、`tools/`・`node_modules`・「.」で始まる・リンク・深さ 4 超は見ない。候補を押すと作業フォルダに入る。
  - 作業フォルダの入力欄を、見張りの欄の中に移した（これまで、画面側の自動再起動をオンにしないと出なかった）。
- 変更: `nodeWatchdog.ts`・`watchdog.ts`・`composeDirs.ts`（新規）・`agent.ts`・`agentClient.ts`・`WatchdogPanel.tsx`・`NodeWatchCard.tsx`・`messages.json`（ja・en）・`docs/NODE.md`・`dev-tests/node-watchdog.test.ts`。
- 確認したこと: `node-watchdog.test` 67 項目（Webhook の拒否 13 通り・状態に URL が出ない・保存・省略 / 空・失敗時の継続・検出の対象外・本物の HTTP）。ほかの node 系テストも通過。**画面（`WatchdogPanel.tsx`）の型検査・表示、実際の Slack / Discord への送信は未確認**。

## 追加: ノード構築 — エージェントの常駐の見張り（画面を閉じても、止まったら再起動）
- 困りごと: 自動再起動は画面を開いている間しか働かず、夜間・画面を閉じている間に止まっても、何も起きなかった。
- 対応:
  - エージェントに**常駐の見張り**を追加。設定した URL のノードを一定間隔（30 秒〜5 分）で見て、止まり・API / DB 停止・REST に繋がらないときに、画面の自動再起動と同じ決まり（2 回続けて・10 分空ける・3 回で止めて知らせる・別のコマンドが動いていれば回数に数えず再試行）で、`docker compose restart` を指定の作業フォルダで流す。
  - 設定は `.irome-watchdog.json`（権限 600）に保存され、エージェントの再起動後も続く。`GET` / `PUT /v1/watchdog`（トークン必須）。`PUT` は決まった 4 項目だけ受け、コマンドは固定。URL は https か同じネットワークの http のみ、作業フォルダは作業場所の中のみ。
  - 画面のウォッチに「常駐の見張り」の欄（開始・停止・反映・状態・記録）を追加。見張りがオンの間は、画面側の自動再起動を止める（二重に再起動しない）。
  - 再起動のあとも高さの追跡は消さない（消すと、止まりが一時的に消えて回数が 0 に戻り、あきらめずに再起動し続けてしまうため。試験で見つけて直した）。
- 限界: エージェント自体が落ちると止まる（`node-agent-service` での常駐が前提）。あきらめたときの外への通知は無い。記録はエージェントのメモリだけ。
- 変更: `src/lib/node/nodeWatchdog.ts`（新規）、`src/server/node-agent/watchdog.ts`（新規）、`agent.ts`、`agentClient.ts`、`src/pages/node/WatchdogPanel.tsx`（新規）、`NodeWatchCard.tsx`、`messages.json`（ja・en）、`docs/NODE.md`、`dev-tests/node-watchdog.test.ts`（新規）。
- 確認したこと: `node-watchdog.test` 36 項目（設定の検証・止まり 10 分で 1 回・間隔・上限・あきらめは 1 回だけ・busy の再試行・保存と復元・書き換えられた設定の拒否・本物の HTTP・エージェント再起動後の再開）、`node-agent` 204・`node-host` 32・`node-watch` 42・`node-commands` 248・`node-narrow-allow` 197・`node-auto-restart` 19 が通過。**`WatchdogPanel.tsx` `NodeWatchCard.tsx` は `tsc -b`・画面の表示を確認していない。実物の docker での再起動、長時間の常駐も未確認**（依存パッケージ・docker が無い環境）。

## 追加: ノード構築 — 状態ウォッチに、止まったときの自動再起動
- 困りごと: 止まったときの自動の再起動はウォレット側に無く、Nodewatch に任せる設計だった。ウォッチが「止まっている」と分かっても、手で `docker compose restart` を打つしかなかった。
- 対応:
  - ウォッチ画面に **「止まったとき、自動で再起動する」** を追加（既定はオフ）。オンで、エージェントに繋がっている間、**止まり（高さが 10 分動かない）・API / DB が落ちている・REST に繋がらない**ときに、エージェント経由で `docker compose restart` を、指定した作業フォルダで流す。許可リストは広げていない（既にある形）。
  - 暴走させない決まり: 「注意」だけ（遅れ・ピア 0・ディスクなど）では動かさない／落ちている・繋がらないは 2 回続けて見えたとき（止まりは即時）／1 回動かしたら 10 分空ける／直らないまま 3 回で止めて知らせる（正常に戻ると 0 に戻る）／別のコマンドが動いていて流せないときは、回数に数えず次の巡回で再試行。
  - 実行の記録（時刻・成功 / 失敗 / 見送り / あきらめた）を画面に出す（メモリだけ。保存しない）。
- 限界: この画面を開いてウォッチしている間だけ働く。画面を閉じても続く常時の再起動は、Nodewatch の併用が必要（`docs/NODE.md` に明記）。
- 変更: `src/lib/node/nodeAutoRestart.ts`（新規・判定だけの純粋な部品）、`src/pages/node/NodeWatchCard.tsx`、`src/i18n/messages.json`（ja・en）、`docs/NODE.md`、`dev-tests/node-auto-restart.test.ts`（新規）。
- 確認したこと: `node-auto-restart.test` 19 項目（対象の選び方・2 回続けて・間隔・上限・戻ったら数え直し・流すコマンドが許可リストを通る）。**`NodeWatchCard.tsx` は `tsc -b`・画面の表示・実際の `docker compose restart` の実行を確認していない**（依存パッケージが無い環境）。お手元で `npm ci && npm run check` を実行してください。

## 変更: ノード構築 — 秘密鍵が出るコマンドを、確認のポップアップつきで通す。`mkdir` と `cd` も
- 困りごと: 公式ドキュメントにある `--show-private` と `openssl pkey -in ca.key.pem -text` が、秘密鍵が出るため全面的に拒否だった。`mkdir` と `cd` は、画面の「作業フォルダ」で代用するしかなかった。
- 直したこと:
  - **`--show-private`（全ツール）と `openssl pkey -in <名前>.pem -text [-noout]` を、確認のポップアップで同意したときだけ**実行できるようにした。ポップアップには、実行するコマンド・画面共有や録画への注意・「秘密鍵が出ることを理解し、周りに見られていないことを確かめた」のチェックがあり、チェックしないと押せない。入力欄に打っても、ひな型から入れても必ず出る。
  - エージェントも、同意の印（`secret: true`）が無ければ `secret_confirm_required` で断る。形が許されないもの（`pkey` の `-out` / `-passin` つき、作業フォルダの外のパスなど）は、同意があっても通さない。
  - `openssl pkey` は、作業フォルダの中の `.pem` の普通のファイルだけを読む（シンボリックリンクは辿らない）。
  - 秘密鍵が出たジョブは、終わったら画面に「画面を消してください」と知らせる。エージェントのメモリの出力は、終了の 30 秒後に消す（履歴に残るのはコマンドの行だけ）。
  - **`mkdir [-p] <名前>`** と **`cd [<フォルダ>]`** を追加。`mkdir` は作業フォルダの中にフォルダを作る（シェルは使わない。親が無い・すでにあるときは、`-p` が無ければ断る。シンボリックリンクは辿らず、`tools/` などの中には作らない）。`cd` は画面の「作業フォルダ」を変えるだけで、エージェントには送らない（作業場所より上・絶対パスは通さない）。
  - ひな型（Shoestring の欄）に `mkdir symbol-node`・`cd symbol-node`・`… pemview … --show-private`・`openssl pkey -in ca.key.pem -text` を足した。説明文（ja / en）と `docs/NODE.md` を直した。
- 変えていないもの: 上の形以外の `openssl`（`x509` `enc` `s_client` など）、`pwd` `ls` `rm` などの別のシェルコマンド、シェルの記号（`| ; & > < $ \``）。
- 変更: `src/lib/node/nodeCommands.ts`（`secret` の判定・`isSecretArgv`・`resolveCd`・`mkdir` / `cd` の形）、`src/server/node-agent/agent.ts`（`pkeySteps`・`mkdirSteps`・秘密の出力の消去）、`src/lib/node/agentClient.ts`、`src/pages/node/NodePage.tsx`（確認ポップアップ・`cd`）、`src/i18n/messages.json`、`docs/NODE.md`、`dev-tests/`（`node-commands`・`node-narrow-allow`・`node-agent`・`node-shoestring-guide`）
- 確認したこと: `node-narrow-allow` 197 項目・`node-commands` 248・`node-shoestring-guide` 308・`node-agent` 204（本物の openssl で鍵を作って `pkey -text` を実行する確認を含む）・`node-windows` 141（すべて 0 失敗）。
- **確認できていないこと**: 確認ポップアップの画面での見え方と操作（この環境は `node_modules` が無く、画面の型検査とブラウザでの表示ができない）、`node-service`（この変更の前から 6 項目が失敗する。原因はこの環境の起動設定で、元のファイルでも同じ）、Windows での `mkdir` の動作。

## 変更: ノード構築 — symbol-node-watcher の更新を、画面から（`irome upgrade nodewatch`）
- 困りごと: `irome upgrade` の対象が Shoestring と symbol-bootstrap だけで、symbol-node-watcher は入れ直すしかなかった。
- 直したこと:
  - **`irome upgrade nodewatch`** を追加。`tools/` の symbol-node-watcher を、`npm install --prefix tools symbol-node-watcher@latest` で最新にする（`irome install nodewatch` と同じ取得元に `@latest` を付けただけ。`-g`・`sudo`・`git` は使わない）。
  - `tools/` に入っていないときは、何もせず、先に `irome install nodewatch` を案内して止まる。前後の版は、`package.json` から読んで出す（symbol-node-watcher は `--version` を持たないことがあるため）。版の指定・ほかのオプションは通さない。
  - ひな型と説明文（ja / en）、`docs/NODE.md` を直した。
- 変更: `src/lib/node/nodeCommands.ts`、`src/server/node-agent/agent.ts`（`nodewatchUpgradeSteps`）、`src/i18n/messages.json`、`docs/NODE.md`、`dev-tests/node-narrow-allow.test.ts`
- 確認したこと: `node-narrow-allow` 131 項目・`node-commands` 244・`node-shoestring-guide` 308・`node-agent` 163・`node-provision` 77・`node-windows` 141、すべて 0 件の失敗。
- **確認できていないこと**: 実物の npm レジストリからの更新（この環境はネットワークが使えない）、画面の見え方、Windows での動作。

## 変更: ノード構築 — symbol-bootstrap 本体の更新を、画面から（`irome upgrade bootstrap`）
- 困りごと: ツール本体の更新が、画面の外のターミナルでしかできなかった（公式の更新手順の `git clone`・`npm pack`・`npm install -g` が許可リストに無いため）。`irome` に更新の動詞はあったが、対象は Shoestring だけだった。
- 直したこと:
  - **`irome upgrade bootstrap`** を追加。公式の手順（`git clone` → `npm install` → `npm run build` → `npm pack --ignore-scripts` → `npm install`）を、**`-g` も `sudo` も使わず、作業場所の `tools/` の中だけ**で行う。npm の公開版は公式の版に追いついていないことがあるため、公式の手順どおり、ソースからビルドする。
  - 取得先は公式リポジトリ（`https://github.com/symbol/symbol-bootstrap.git`）に**固定**。画面から別の取得先・版・オプションは指定できない（`irome upgrade bootstrap@1.1.13` なども通さない）。`git` や `npm` の許可リストは広げていない（エージェントが、この固定の手順だけを組む）。
  - PC に `git` が無いとき、`tools/` に symbol-bootstrap が入っていないときは、何も取得せず、理由と次の操作（`irome install bootstrap`）を出して止まる。
  - できた `.tgz` は `tools/packages/symbol-bootstrap.tgz` に残す（`tools/package.json` が `file:packages/symbol-bootstrap.tgz` を指すため。消すと、あとの `npm install` が失敗する）。取得用の作業フォルダ `tools/.upgrade` は、終わったら消す（シンボリックリンクは辿らず、`tools/` の外は消さない）。`.tgz` が 1 つでないときは、選ばずに止まる。
  - ひな型（`irome upgrade bootstrap`）と、その説明文（ja / en）、`docs/NODE.md` の「symbol-bootstrap でノードを建てる手順」の更新の記述を直した。
- Shoestring 本体の更新は、すでにある（`irome upgrade shoestring`、`python3 -m pip install --upgrade symbol-shoestring`）。今回は変えていない。
- 変更: `src/lib/node/nodeCommands.ts`（`UPGRADE_TARGETS`・ひな型）、`src/server/node-agent/agent.ts`（`upgradeSteps`・`bootstrapUpgradeSteps`・`npmStepFor` の実行場所）、`src/i18n/messages.json`、`docs/NODE.md`、`dev-tests/node-narrow-allow.test.ts`
- 確認したこと: `node-narrow-allow` 125 項目（許可 / 拒否の形、手順の中身、`-g`・`sudo` が無いこと、`.tgz` の置き換え、後片付け、シンボリックリンク）・`node-commands` 243・`node-shoestring-guide` 308・`node-agent` 163・`node-provision` 77・`node-windows` 141・`node-policy`、すべて 0 件の失敗。ダミーのローカルリポジトリで「clone → install → build → pack → `.tgz` の置き換え → `npm install --prefix tools`」を通し、古い版が新しい版に置き換わること、`tools/package.json` が `file:packages/symbol-bootstrap.tgz` を指すことを確かめた。
- **確認できていないこと**: 公式リポジトリの実物での実行（この環境はネットワークが使えない。`npm install` と `npm run build` は、公式の手順と同じく、取得したソースの中のスクリプトを動かす）、画面の見え方、`tsc`・`npm run build`、Windows での動作（手順は Windows 用の npm の呼び方を通すが、実機では未確認）。`node-service` のテストは、`tsx` が子プロセスから見つからないため 6 項目が落ちる（今回の変更の前から同じ。無関係）。

## 変更: ノード構築 — 公式ドキュメントの `python3 -m …` を、書いてあるとおりに動かす
- 困りごと: 公式ドキュメントのコマンドは `python3 -m shoestring …` / `python3 -m pip …` だが、画面は `shoestring …` や `irome …` に書き換えていて、ドキュメントのとおりには打てなかった（`python3 -m pip install --upgrade symbol-shoestring` は断られていた）。
- 直したこと:
  - **`python3 -m shoestring <コマンド>`（`python` も同じ）を、そのまま入力しても通る**ようにした（`shoestring <コマンド>` と同じ許可の判定。`--show-private` の拒否・`wizard` は有効にしたときだけ、も同じ）。
  - **`python3 -m pip install symbol-shoestring` / `python3 -m pip install --upgrade symbol-shoestring` / `python3 -m pip show symbol-shoestring`** の 3 つの形を、そのまま通す。パッケージ名は固定で、ほかのパッケージ・版の指定・オプションは通さない（`pip_usage`）。`tools/venv` があればその Python の pip、なければ PC の `python3`（Windows は `python`）の pip で動かす。
  - `docker compose logs --tail=50`（`=` つき）・`docker compose logs -f`・`docker compose ps` も、そのまま通す。
  - 「Shoestring でノードを建てる手順」と、コマンドのひな型を、ドキュメントの書き方に戻した: `shoestring …` を `python3 -m shoestring …` に（`wizard` を除く）、`init` と `setup` はメインネットを先に、インストールに `python3 -m pip install symbol-shoestring`、確認に `docker compose ps` と `logs --tail=50` と `logs -f`、`setup --output-transaction-only`（有効期限が切れたとき）、`renew-certificates` は公式のコマンドと `--retain-node-key` つきの 2 つ。
  - **14「ノードソフトウェアをアップデートする」**（保守は 15）は、公式の順: `python3 -m pip install --upgrade symbol-shoestring` → `python3 -m pip show symbol-shoestring` → `docker compose down` → `python3 -m shoestring upgrade --config config.ini --directory . --overrides overrides.ini` → `docker compose up -d` → `docker compose ps -a`。`irome install shoestring` / `irome upgrade shoestring` は、`tools/venv` に入れる別の方法として残した。
  - 説明文（ja / en）の `shoestring …` も、`python3 -m shoestring …` の書き方に直した。ひな型の説明を 8 つ追加。
- 変更: `src/lib/node/nodeCommands.ts`（pip の許可・`--tail=` ・ひな型）、`src/lib/node/shoestringGuide.ts`、`src/server/node-agent/agent.ts`（pip の実行）、`src/i18n/messages.json`、`dev-tests/node-narrow-allow.test.ts`・`node-shoestring-guide.test.ts`、`docs/NODE.md`。
- 変えていないもの: `--show-private`（秘密鍵をコンソールに出すため、全ツールで拒否のまま）。`openssl pkey -in ca.key.pem -text`（秘密鍵が出るため、通さない）。`mkdir` / `cd`（画面の「作業フォルダ」で代わりにする）。
- **確認できていないこと**: 画面の見え方、`tsc`・`npm run build`、実物の pip・Shoestring・Docker での実行、Windows での動作。`node-voting-trees` のテストは、`symbol-sdk` が入っていないため、この環境では動かせない（今回の変更とは無関係）。

## 変更: ノード構築 — 通していなかったコマンドを、用途を絞って許可
- 困りごと: Shoestring の手順のうち、新しいメインキーを作る（`openssl genpkey`）、停電後の復旧（`docker compose -f docker-compose-recovery.yaml up …`）、Shoestring 本体の更新、対話式のウィザードが、画面で実行できず、別のターミナルが要った。
- 直したこと（どれも、**その形だけ**を通す。任意のコマンドは、これまでどおり通さない）:
  - `openssl version` と `openssl genpkey -algorithm ed25519 -out <名前>.pem`: 出力は作業フォルダの中の `.pem` だけ（パス区切り・先頭の `-`・別のアルゴリズム・ほかのオプションは通さない）。**同じ名前のファイル（シンボリックリンクも）があれば上書きせず止まる**。できたら権限を 600 にする。
  - `docker compose -f docker-compose-recovery.yaml up [--abort-on-container-exit]`: `-f` で通すのは、このファイル名 1 つだけ（`down` や別のファイル・パスは通さない）。
  - `irome upgrade shoestring`: `tools/venv` の `pip install --upgrade symbol-shoestring`。`tools/venv` が無いときは何もせず、`irome install shoestring` を案内。ほかの対象は通さない。`python3 -m pip …` そのものは、通さないまま。
  - `shoestring wizard`: Shoestring の `python -m shoestring.wizard` に置き換えて動かす。symbol-bootstrap の wizard と同じく、**画面で wizard を有効にしたときだけ**（初期値は無効）。引数は付けられない。画面の wizard のボタンにも追加。
  - 「Shoestring でノードを建てる手順」の「別のターミナルで」と説明だけしていた行を、画面から実行できるひな型に変えた（説明文も直した）。ひな型・拒否の理由の文言（ja / en）を追加。
- 変更: `src/lib/node/nodeCommands.ts`（許可の決まり・ひな型）、`src/server/node-agent/agent.ts`（openssl の解決・上書きしない・権限 600・Shoestring の更新・wizard の置き換え）、`src/lib/node/shoestringGuide.ts`、`src/pages/node/NodePage.tsx`（wizard のボタン）、`src/i18n/messages.json`、`dev-tests/`（`node-narrow-allow.test.ts` を新規、`node-commands`・`node-agent`・`node-shoestring-guide` を更新）、`docs/NODE.md`。
- 確認したこと: `node-narrow-allow` 68 項目（許可 / 拒否の形、上書きしない、権限 600、tools/venv が無いとき）・`node-commands` 234・`node-agent` 163・`node-shoestring-guide` 247・`node-shoestring-keys` 28。この環境の OpenSSL 3.0 で、許可した形の `genpkey` が動くことも確認。
- **確認できていないこと**: 画面の見え方、`tsc`・`oxlint`・`npm run build`（この環境では依存パッケージを全部は入れられない）、実物の Shoestring wizard・Docker での実行、Windows での動作。

## 追加: ノード構築 — 「Shoestring でノードを建てる手順」と、公式手順に沿ったコマンドのひな型
- 困りごと: Shoestring のひな型は `init`（2 つ）と `health` の 3 つだけで、公式の手順（インストール → 設定 → 鍵 → setup → 署名・アナウンス → 起動 → 確認 → 保守）のどこで何をするかは、画面から分からなかった。
- 直したこと:
  - サービス > ノードに、**「Shoestring でノードを建てる手順」**のカードを追加。Shoestring 公式ドキュメント（インストール / ノードの作成と実行 / ノードの保守）の順に、14 の手順（必要なもの・インストール・作業フォルダ・init・config.ini・overrides.ini・ノードの ID・setup・ハーベスティング（任意）・投票（任意）・起動・確認・復旧・保守）を、説明とひな型つきで並べた。説明は、エージェントに繋がっていなくても読める（ひな型のボタンだけ、接続すると押せる）。
  - 手順の先頭に、番号なしの「Shoestring とは（概要）」を追加（できること・symbol-bootstrap から変えた理由・基本の流れ・Docker が前提）。手順の番号は変えていない。
  - ひな型は、押すと入力欄に入るだけ（実行は Enter）。`overrides.ini` は、公式の例（host・friendlyName）を「設定ファイル」の欄に入れるボタン、`config.ini` は、作業フォルダのものを開くボタンを付けた（保存は使う人が押す）。
  - コマンドのひな型を、公式の書き方に合わせて増やした: `init --package … config.ini`（公式の引数の順）・`pemtool`・`pemview`・`import-bootstrap`・`setup`（テストネット / メインネット）・`signer`・`announce-transaction`・`health`・`upgrade`・`renew-certificates --retain-node-key`・`renew-voting-keys`・`reset-data`・`shoestring --help`・`docker compose ps -a`・`docker compose version`。
  - 許可するコマンドに `shoestring pemview`（鍵のアドレスと公開鍵を見るだけ）を足した。`--show-private` は、これまでどおり全ツールで通さない。
  - **この画面で通さないままのもの**（手順の中に「別のターミナルで」と説明だけ出す）: `openssl genpkey …`（任意のコマンドは通さない決まり）、`python3 -m shoestring.wizard`、`docker compose -f docker-compose-recovery.yaml up …`（`-f` は通さない決まり）、`python3 -m pip install …`。
- 変更: `src/lib/node/shoestringGuide.ts`（新規）、`src/pages/node/ShoestringGuide.tsx`（新規）、`src/pages/node/NodePage.tsx`、`src/lib/node/nodeCommands.ts`（`pemview`・ひな型）、`src/i18n/messages.json`（ja・en。ko・zh・ru は、これまでどおり英語に戻る）、`dev-tests/node-shoestring-guide.test.ts`（新規）、`docs/NODE.md`、`docs/FEATURES.md`。
- 確認したこと: `node-shoestring-guide.test` 206 項目（手順のひな型がすべて許可の判定を通る・別のターミナルで行うものは通らない・説明文が ja / en に揃っている・公式の手順の順番・引数の順）、`node-commands.test` 228 項目。
- **確認できていないこと**: 画面の見え方と、`tsc`・`oxlint`・`npm run build`（この環境では依存パッケージを全部は入れられなかったため）。実物の Shoestring での実行（ひな型の引数は、公式ドキュメントの記載のとおりに書いたもの）。お手元で `npm run check` をお願いします。

## 追加: ノード構築 — エージェントを常駐させられるようにした（systemd / launchd / タスク スケジューラ）
- 困りごと: エージェントは `npm run node-agent` で手で起動するだけで、ターミナルを閉じる・ログアウトする・再起動すると止まった。使い捨てトークンのため、起動のたびにウォレットへ貼り直しも要った。
- 直したこと:
  - `npm run node-agent-service -- install | status | token | restart | uninstall` を追加。Linux は systemd のユーザーサービス、macOS は LaunchAgent、Windows はタスク スケジューラ（ログオン時に起動・失敗したら起こし直す）に、いまのユーザーの権限で登録する。root・管理者では断る。待ち受けは 127.0.0.1 のまま。
  - トークンは、設定フォルダのファイル（`agent-token`。フォルダ 700・ファイル 600）に 1 回だけ作り、エージェントはそこから読む。ユニットファイル・plist・ログ・環境変数・`status` には出さない。`token` だけが標準出力に出す。`token --rotate` で作り直し（登録されていれば起こし直す）。Linux / macOS で権限が広いトークンのファイルは、使わずに起動を断る。
  - `run.ts` に `--config <agent.json>`（`port` `workspace` `origins` `tokenFile`。知らない項目・型違いは断る）と `IROME_NODE_AGENT_TOKEN_FILE` を追加。環境変数があれば、そちらが優先。引数なし・環境変数だけの、これまでの起動は変わらない。
  - 登録ファイルに、改行などの制御文字が入るパスや `PATH` は入れない（行を書き足されないように）。systemd の `%` `$` と、plist・タスクの XML の記号は、エスケープする。再度 `install` すると、指定しない項目とトークンは引き継ぐ。`uninstall` は、作業場所（ノードの設定・鍵・データ）に触らない。`--purge` で設定とトークンも消す。
- 変更: `src/server/node-agent/service.ts`・`service-run.ts`（新規）、`run.ts`、`package.json`（`node-agent-service`）、`docs/NODE.md`（「常駐させる」）、`docs/FEATURES.md`、`src/i18n/messages.json`（接続の案内に 1 行）。
- 確認したこと: `node-service.test` 98 項目（登録ファイルの中身・呼ぶコマンドと順番・権限・拒否・再登録・トークンの作り直し・解除・本物の `run.ts` を `--config` とトークンのファイルで起動して認証とログを確認）。型は、strict で、新しいファイルと `run.ts` を確認。`node-certkeys` `node-shoestring-keys` `node-policy` も通過。ここでは、ほかのテスト全体と `npm run build` は実行していない（依存パッケージが入っていないため）。
- **未確認**: 実物の systemd・launchd・タスク スケジューラでの登録と起動（偽の実行で、呼ぶ引数を確かめただけ）。Windows の登録 XML（UTF-16）を `schtasks /Create /XML` が受け付けること。macOS・Windows の `status` の「登録あり」の判定。
- 使えない・違うこと: 別のマシンのノードは、これまでどおり SSH のポート転送で繋ぐ（外には開けない）。Linux は、ログアウト後も動かすには `loginctl enable-linger` が別に要る。Windows は、起動のコンソール画面が出る（閉じると止まる）。

## 追加: ノード構築 — Windows ネイティブ（WSL2 なし）で、エージェントが動くようにした
- 困りごと: これまで、Windows は WSL2 の中で起動する前提だった。理由は、npm が入れる実行ファイルが `.cmd` で、Node.js はシェルなしでは `.cmd` を起動できないため（CVE-2024-27980 の修正以降）。
- 直したこと:
  - **`.cmd` を使わない。** symbol-bootstrap・symbol-node-watcher は、`package.json` の `bin` が指す JavaScript を `node.exe` で直接動かす（パッケージの外を指す `bin` は使わない）。npm も、`node.exe npm-cli.js` で動かす（無いときは、案内して止まる）。PATH に `npm install -g` で入っているものも、同じ方法で見つける。シェル（`cmd.exe`）は通さないので、`%` や `^` が解釈されない。
  - Node.js・Python を `tools/` に入れる手順が、Windows の配布物（`win-x64.zip`・`…windows-msvc-install_only.tar.gz`）に対応。展開は標準の `System32\tar.exe`。Python の確認から `pty`・`termios` を外した（Windows には無い）。
  - 環境変数 `Path` と `PATH` を二重に作らない。停止は `taskkill /T /F`（子プロセスごと）。管理者権限での起動は断る（`fltmc`）。`~` は `\` の前でも置き換える。
  - **ファイル名の判定を厳しくした（どの OS でも）**: `:`・`* ? " < > |`・末尾の `.` と空白・`CON` `NUL` `COM1` などの予約名・`PROGRA~1` のような短い名前を断る。`tools` `node_modules` `.git` の判定が大文字・小文字を区別していたのを、区別しないようにした（`Tools/…` が、`tools/` の保護をすり抜けられた。Windows と、macOS の標準の設定で）。作業場所の外へ出ない確認も、Windows では大文字・小文字と `\` を区別しない比べ方に。
- 使えない・違うこと: 本物の端末（pty）が無いので、**パスワードを聞くコマンドと wizard は動かない**（`--noPassword`、または別のターミナルで）。ConPTY は未対応。Shoestring は Windows ネイティブでの動作を確かめていない。Docker は Docker Desktop を自分で入れる。
- 変更: `src/server/node-agent/platform.ts`（新規）、`provision.ts`、`agent.ts`、`run.ts`、`src/lib/node/nodeCommands.ts`（`windowsSafeSegments`・大文字小文字）、`src/i18n/messages.json`（ja・en）、`dev-tests/node-windows.test.ts`（新規）・`node-provision.test.ts`、`docs/NODE.md`。
- 確認したこと: `node-windows.test` 141 項目、`node-provision.test` 77 項目。壊した実装（大文字小文字・npm.cmd への逃げ・`tools` の判定）で、テストが落ちることも確認した。
- **確認できていないこと（この環境は Linux のため）**: 本物の Windows での起動・停止（`taskkill`）・展開（`tar.exe` での zip）・symbol-bootstrap の実行・管理者権限の判定（`fltmc`）・画面での見え方。テストは、OS の種類を引数で渡して、判定と手順の組み立てまでを確かめている。Windows でのお試しをお願いします。

## 追加: ノード構築 — Node.js・Python を画面から tools/ に入れる／消す。Docker は案内だけ
- 「この PC の環境」の Node.js・Python の行に、**「tools/ に専用を入れる」**（`irome install node` / `irome install python`）と、入れたものを消す**「削除」**（`irome uninstall node` / `python`）を追加。この PC に元から入っていても足せる（元のものは触らない）。足したあとは、symbol-bootstrap・symbol-node-watcher・Shoestring の実行と、本物の端末（pty）で、`tools/` のものを先に使う。
- 取得先は、`nodejs.org` と GitHub（python-build-standalone）の **https だけ**（リダイレクト先も毎回確認）。SHA-256 を配布元の一覧と合わせてから展開する。合わない・一覧が無いときは入れず、すでに入っているものも壊さない。展開は、シェルなしの固定の引数の `tar`。
- **Docker は、画面から入れない**。管理者権限（`sudo` や Docker Desktop のインストーラー）が要り、エージェントは root・`sudo` を使わない決まりのため。Docker が「なし」のとき、公式の導入手順を画面に出す。
- 削除の安全: `tools/node`・`tools/python` だけを消す。シンボリックリンク・作業場所の外を指すものは消さない。`tools/venv`（Shoestring）があるあいだは、Python を消せない（先に Shoestring を削除）。
- 変更: `src/server/node-agent/provision.ts`（新規）、`src/server/node-agent/agent.ts`（導入の手順・`PATH`・ステップの非同期化・状態の `local`・pty の確認は失敗を覚えない）、`src/lib/node/nodeCommands.ts`（`InstallTarget` に `node` `python`・ひな型）、`src/pages/node/NodePage.tsx`、`src/i18n/messages.json`（ja・en）、`dev-tests/node-provision.test.ts`（新規）、`docs/NODE.md`・`FEATURES.md`。
- 確認したこと: `node-provision.test` 75 項目、`node-commands`・`node-agent`・`node-watch`・`term-emu`・`legacy-env` の既存テストが通過。`tsc -b`、サーバー側の strict な型チェックも通過。取得先の検査・SHA-256 の確認は、わざと外して、テストが落ちることも確認した。**本物の nodejs.org・GitHub からの取得、実機（Linux / macOS）での展開・動作、画面での見え方は未確認**（この環境から外部の配布元に繋げないため、偽の fetch で確認した）。python-build-standalone のリリースの形（アセット名・`SHA256SUMS`）は、記憶に基づく想定で、実際と違えば「見つかりません」で止まる（入れてしまうことはない）。
- 既知の限り: ko・zh・ru の翻訳は付けていない。Windows ネイティブでは入れられない（WSL2 の中で）。すでに作った `tools/venv` は、Python を入れても作り直さない。

## 修正・追加: 投票鍵のリンク — 署名で必ず失敗していたのを直し、bootstrap / Shoestring の投票鍵ファイルから公開鍵と期間を読めるようにした
- 困りごと: ①ウォレットの投票鍵リンクは、投票鍵を 96 文字（48 バイト）としていたが、symbol-sdk 3.3.3 の `VotingPublicKey` は 32 バイト（64 文字）で、署名できなかった。②さらに、署名で `models.VotingPublicKey` のオブジェクトを渡していて、SDK 3.3.3 では鍵の長さに関係なく `bytes was size undefined` で失敗した。③Shoestring の投票鍵は、画面に連携できなかった（手入力のみ）。
- 直したこと:
  - ①②投票鍵を 64 文字に統一（`votingKeys.ts`・`tx.ts`・投票鍵の入力欄・ノード画面）。署名は 16 進文字列で渡す。手数料の見積り `votingLinkSize` を、実物の大きさ（埋め込みトランザクション 89 → 96 バイト）に合わせた。
  - ③投票鍵の木のファイル（`private_key_tree*.dat`）の先頭 80 バイトのヘッダだけを読み、ルートの投票公開鍵と有効なエポックの範囲を取り出す（子の秘密鍵は読まない）。bootstrap（`target/nodes/<名前>/…`）と Shoestring（証明書のフォルダ）の両方で、同じノードに重ねる。「ウォレットに連携」で、投票鍵と期間がハーベスト > キーリンクの「投票鍵」欄に入る。
  - 端末の出力から 96 文字の候補を探す機能は、64 文字だと他の公開鍵と区別できないため、やめた（かわりにファイルを読む）。
- 変更: `src/lib/node/nodeKeys.ts`、`src/server/node-agent/votingTrees.ts`（新規）、`agent.ts`、`certKeys.ts`、`shoestringKeys.ts`、`src/store/nodeKeysStore.ts`、`src/pages/node/NodePage.tsx`、`src/pages/harvest/VotingKeyPanel.tsx`、`src/lib/symbol/votingKeys.ts`、`tx.ts`、i18n（ja/en/ko/zh/ru）。
- 確認したこと: `node-voting-trees.test` 30 項目（本物の `VotingKeysGenerator` のファイルで確認）、既存テスト 130 本すべて合格、型チェック・lint。
- **未確認**: 実物の symbol-bootstrap・Shoestring が作る木のファイルの置き場所（名前で探す）。メインネットでの、実際のリンクの送信（署名とトランザクションの形は、SDK で確認したが、ネットワークへの送信はしていない）。

## 追加: ノード構築 — Shoestring のハーベスト鍵・VRF 鍵の公開鍵を、鍵ファイルから読めるようにした／`target/addresses.yml` を設定ファイルエディタで開けなくした／連携カードの ko/zh/ru 翻訳
- 困りごと: ①Shoestring の作業場所では、証明書からノード鍵しか読めず、ハーベスト鍵（remote）・VRF 鍵の公開鍵は手入力だった。②設定ファイルエディタが `target/addresses.yml` を開け、秘密鍵がそのまま画面に出た。③「ウォレットに連携」カードの文言が ko/zh/ru に無く、英語で出た。
- 直したこと:
  - ①「鍵ファイルから読む（Shoestring）」ボタンを追加。確認のダイアログで「読む」を押したときだけ、エージェントが `remote.key.pem` `vrf.key.pem` `node.key.pem` と `config-harvesting.properties` を開いて、公開鍵だけを返す（`POST /v1/node-keys/shoestring`、`confirm: true` が必須。通常の `GET /v1/node-keys` は鍵ファイルを開かない）。証明書から読んだノードと同じフォルダなら、空いている種類だけを埋める。秘密鍵は、公開鍵を作った時点で捨てる（返事・画面・ログに出ない）。暗号化された PEM は開かず、その旨を出す。投票鍵は取り出せない（貼り付け）。
  - ②`target/addresses.yml` と `target/addresses/` の中は、読み書きも一覧も断る（大文字小文字違い・Windows の末尾の `.`・サブフォルダ・作業場所の中のシンボリックリンク経由も）。`target/` の外の同名ファイルは、これまでどおり開ける。
  - ③ `service.node_link_*`（25 項目）・`service.node_rej_key_file`・`harvest.keys_from_node*` を ko/zh/ru に追加。連携カードの説明（`node_link_hint` `node_link_none`）の ja・en を、新しい動きに合わせて直した。
- 変更: `src/server/node-agent/shoestringKeys.ts`（新規）、`agent.ts`、`src/lib/node/nodeCommands.ts`（`isKeyMaterialPath`）、`agentClient.ts`（`fetchNodeKeysFromKeyFiles`）、`src/pages/node/NodePage.tsx`、`src/i18n/messages.json` `ko.json` `zh.json` `ru.json`、`dev-tests/node-shoestring-keys.test.ts`（新規）、`dev-tests/node-agent.test.ts`、`docs/NODE.md`。
- 確認したこと: `node-shoestring-keys.test` 28 項目（確認なしでは読まない・返事の本文に秘密鍵が無い・暗号化 PEM・`tools/`／シンボリックリンク・本物の openssl の証明書への重ね・受け取り側の再検証）、`node-agent.test` 163 項目（エディタの封じ込めを含む。封じ込めを外すと失敗する）、`node-commands` 212・`node-certkeys` 10・`node-host` 32・`node-watch` 42 項目、`node-policy` が通過。`node-keys.test` 38 項目は、依存パッケージ（zustand）が無い環境のため、代わりの簡易版を置いて通過を確かめた。共通部品とエージェントは `tsc --strict`（未使用の変数・引数も含む）を通過。**`NodePage.tsx` は `tsc -b`・`npm run build`・画面の表示を確認していない**（依存パッケージが無い環境）。
- **未確認**: 実物の Shoestring が作る鍵ファイルの名前・置き場所（想定: `remote.key.pem` `vrf.key.pem` `node.key.pem` `config-harvesting.properties`。見つからなければ「鍵ファイルが見つかりませんでした」）。ko/zh/ru の翻訳は機械的な訳で、ネイティブの確認は受けていない。`config-harvesting.properties` も秘密鍵を含むが、設定ファイルとして開ける（変えていない）。

## 追加: ノード構築 — Shoestring の作業場所でも、証明書からノード鍵を読み込めるようにした
- 困りごと: 「ウォレットに連携」は `target/addresses.yml`（symbol-bootstrap）だけが対象で、Shoestring の作業場所では何も読めなかった。
- 直したこと: `addresses.yml` が無いとき（または無いノード）、作業場所の `node.crt.pem` から**ノード鍵**（証明書の Ed25519 公開鍵）、同じフォルダの CA 証明書から main の公開鍵を返す（`src/server/node-agent/certKeys.ts`）。秘密鍵のファイルは開かない。remote・VRF・投票鍵の公開鍵は証明書に入っていないので、返さない（ここは変わらない）。
- 確認したこと: `node-certkeys.test` 10 項目（openssl で作った Ed25519 の CA・ノード証明書で、秘密鍵から別の方法で出した公開鍵と一致、RSA は対象外、tools/・シンボリックリンクを見ない、エージェント経由、`addresses.yml` と重ねない）、`node-agent.test` 142 項目が通過。**実物の Shoestring が作る証明書の置き場所・形は未確認**（`node.crt.pem` が、ノード鍵の公開鍵を持つ前提）。

## 追加: ノード構築 — 状態ウォッチに、ディスク・CPU・メモリ・証明書の期限を追加
- 困りごと: 状態ウォッチは REST の health・高さ・ファイナライズ・ピア数だけで、ディスクの空き・CPU・メモリ・証明書の期限は見られなかった（REST では分からないため）。
- 直したこと: エージェントに `GET /v1/host` を追加（作業場所のドライブの空き・CPU の使用率と負荷・使えるメモリ・作業場所の `*.crt.pem` / `*.cert.pem` の期限と件名）。画面は、エージェントに繋がっているとき、これらを表示し、しきい値で注意・異常に含める（ディスク空き 15% / 5%、CPU 90% / 98%、メモリ空き 10% / 5%、証明書 30 日 / 7 日）。繋がっていないときは、REST の項目だけで、その旨を表示。
- 安全: 返すのは数字と証明書の期限・件名だけ。鍵ファイルは開かず、証明書のブロックだけを読む。`tools/`・シンボリックリンクは見ない。
- 変更: `src/lib/node/nodeHost.ts`（新規）、`src/server/node-agent/host.ts`（新規）、`agent.ts`、`agentClient.ts`、`nodeWatch.ts`、`NodeWatchCard.tsx`、`messages.json`（ja・en）、`dev-tests/node-host.test.ts`（新規）、`docs/NODE.md`。
- 確認したこと: `node-host.test` 32 項目（本物の証明書を作って期限・件名を読む、鍵が出ない、tools/ とシンボリックリンクを見ない、本物の HTTP を含む）、`node-commands` 212・`node-agent` 142・`node-watch` 42 項目が通過。**`NodeWatchCard.tsx` は `tsc -b`・画面の表示を確認していない**（依存パッケージが無い環境）。Windows での CPU 負荷・実物のノードの証明書の置き場所（`cert/` の下を想定）は未確認。

## 追加: ノード構築 — docker の起動・停止・再起動・イメージ更新を、画面から実行できるようにした
- 困りごと: docker は見る系（ps / logs / stats など）しか通らず、ノードの起動・停止はツール経由に限られていた。
- 直したこと: `docker start / stop / restart / rm / pull`（対象の指定が必須、`-t 秒` のみ）と、`docker compose up / down / start / stop / restart / pull` を許可。`run` `exec` `cp` `build`、`compose -f`、`down -v`、`--rmi`、`rm -f`、`--privileged` などは通さない。compose ファイルは「設定ファイル」から書き換えられない（`compose_file_protected`）。ひな型に「Docker」グループを追加（ja・en）。
- 変更: `src/lib/node/nodeCommands.ts`、`src/pages/node/NodePage.tsx`、`src/i18n/messages.json`、`dev-tests/node-commands.test.ts`、`docs/NODE.md`。
- 確認したこと: `node-commands.test` 212 項目・`node-agent.test` 142 項目・`node-policy.test` が通過。**実物の Docker での確認と、画面の表示確認、`tsc -b` / `npm run build` は未実施**（依存パッケージが無い環境）。
- 注意: compose は作業フォルダの compose ファイルを使うので、`target/docker` などを作業フォルダに指定する。compose の `custom-preset.yml` 経由の設定は、これまでと同じく利用者の責任。

# Vintage Wallet — Symbol 版 変更点

## 追加: ノード構築 — ノード鍵・ハーベスト鍵・投票鍵を、ウォレットのアカウントへ結びつける導線
- 困りごと: `symbol-bootstrap link` / `updateVotingKeys` はコマンドとして通るが、これはノードの main アカウントの鍵でリンクを送るもの。ウォレットのアカウントへ、ノード鍵・ハーベスト鍵・投票鍵を結びつける導線が、ノード画面には無かった。ウォレットの秘密鍵はエージェントに渡さない設計のため、エージェントにウォレットの鍵で送らせることもできない。
- 直したこと: エージェントが、作業場所の `target/addresses.yml` から**公開鍵だけ**を返す（`GET /v1/node-keys`）。ノード画面の「ウォレットに連携」で読み込み（ノード鍵＝transport・ハーベスト鍵＝remote・VRF 鍵・投票鍵）、「ウォレットのキーリンクへ進む」で、ハーベスト > キーリンクの入力欄に入れて開く。リンクの署名と送信は、これまでどおりウォレット側の確認とパスワードを通る（ノードから渡されたものも、確認なしには送られない）。
- 秘密鍵: `publicKey:` の行だけを読み、`privateKey:` の行の値は取り込まない。エージェントの返事にも画面の受け取りにも、秘密鍵の入れ場所が無い。画面は受け取ったものの形・長さを再検証する。渡し先はメモリだけで、保存しない。
- 投票鍵: `addresses.yml` に `voting` があれば自動で入る。なければ、ターミナルの出力にある 96 文字の 16 進数を候補として出し、選ぶか貼り付ける（空のままでもよい）。
- 変更: `src/lib/node/nodeKeys.ts`（新規）、`src/store/nodeKeysStore.ts`（新規）、`src/server/node-agent/agent.ts`（`/v1/node-keys`）、`src/lib/node/agentClient.ts`（`fetchNodeKeys`）、`src/pages/node/NodePage.tsx`（「ウォレットに連携」カード）、`src/pages/harvest/KeyLinkPanel.tsx` `VotingKeyPanel.tsx` `HarvestSettings.tsx`（受け取って入力欄に入れる・はじめから「キーリンク」を開く）、`src/i18n/messages.json`（`service.node_link_*`・`harvest.keys_from_node*`、ja・en）、`dev-tests/node-keys.test.ts`（新規）、`docs/NODE.md`。
- 確認したこと: `node-keys.test` 38 項目、`node-commands.test` 167 項目、`node-agent.test` 142 項目、`node-watch.test` 42 項目、`voting-keys.test` 43 項目が通過。純粋な部分（`nodeKeys.ts` `agentClient.ts` `agent.ts`）は `tsc --strict`（未使用の変数・引数のエラーも含む）の型チェックを通過。**`NodePage.tsx` `KeyLinkPanel.tsx` `VotingKeyPanel.tsx` `HarvestSettings.tsx` は、依存パッケージ（`node_modules`）が入っていない環境のため、型チェック・画面の表示・`npm run build` を動かしていない**。お手元で `npm ci && npm run check` を実行してください。
- **未確認**: 実物の symbol-bootstrap が作る `addresses.yml` の書式（`nodes:` の下の `main` `transport` `remote` `vrf` と `publicKey`）は、記憶と既存の資料に基づく（ネットワークが使えず、実物では確かめていない）。`voting` が `addresses.yml` に入るかどうかも未確認で、入らない版では、ターミナルの出力の候補か貼り付けで渡す。Shoestring の作業場所には通常 `addresses.yml` が無いため、この読み込みの対象外（公開鍵は、ハーベスト > キーリンクに直接入れる）。

## 追加: ノード構築 — wizard の簡易ターミナル（選択式の画面が重ならない）と、wizard を有効にする設定
- 困りごと: `symbol-bootstrap wizard` の選択式の画面が、再描画のたびに同じ行が重なって出ていた（エスケープ列を消して文字だけ出していたため）。選んだ結果は動くが、見た目が崩れる。
- 直したこと: 画面に**簡易ターミナル**を入れた。wizard のときだけ、エージェントから生の出力（エスケープ列つき）を受け取り、カーソル移動・行の消去を反映した「いまの画面」に描き直す。実物の動きで確かめた: 3 択の選択画面で ↓ ↓ ↑ を送ると、これまでは枠が 4 回重なって出ていたのが、いまの 1 枚だけになる。決定後は 1 行にまとまる。
- 設定: ターミナルの上に「wizard（対話式の設定）を有効にする」を追加。**初期値は無効**（このブラウザにだけ保存。`irome-node-settings`）。簡易ターミナルは、これが有効なときだけ使える。
- **挙動が変わるところ**: これまでは、`symbol-bootstrap wizard` が常に実行できたが、**無効のままだと実行できなくなる**（画面は「wizard は無効です」と出す。エージェントも `wizard_disabled` で断る）。使うときは、この設定をオンにする。`encrypt` `decrypt` など、ほかのコマンドは変わらない。
- 操作: 簡易ターミナルが動いているあいだ、入力欄が空なら、矢印キー・Space・Enter をそのままキーとして送る。↑ ↓ ← → Enter Space Tab のボタンは、簡易ターミナルのときだけ出す（これまでは、端末で動いているコマンドすべてで出していた）。
- 変更: `src/lib/node/termEmu.ts`（新規。簡易ターミナル）、`src/store/nodeSettingsStore.ts`（新規。設定）、`src/lib/node/nodeCommands.ts`（`ValidateOptions.wizard`・`isWizardArgv`）、`src/server/node-agent/agent.ts`（`rawTty`、`POST /v1/jobs` の `wizard` / `emulate`、返事の `raw`）、`src/lib/node/agentClient.ts`（`startJob` の引数）、`src/pages/node/NodePage.tsx`、`src/i18n/messages.json`（`service.node_wizard_*` ほか、ja・en）、`dev-tests/term-emu.test.ts`（新規）・`node-commands.test.ts`・`node-agent.test.ts`、`docs/NODE.md`。
- 確認したこと: `termEmu.test` 63 項目、`node-commands.test` 167 項目、`node-agent.test` 142 項目が通過（`tsc` で変換して実行）。エージェント + 本物の端末（pty）+ 簡易ターミナルを通した、選択画面の通し確認。純粋な部分（`termEmu.ts` `nodeCommands.ts` `agentClient.ts`）は `tsc --strict` の型チェックを通過。`NodePage.tsx` は構文の確認のみ。**依存パッケージ（`node_modules`）が入っていない環境のため、画面全体の型チェック・`npm run build`・他のテストは動かしていない。実物の `symbol-bootstrap wizard`（Docker などが要る）での見え方も未確認**。お手元で `npm ci && npm run check` を実行してください。
- 既知の限りがあること: 色・太字は出ない。最初の文字入力で止まる質問などは、入力欄に打って Enter（空のまま Enter は「決定」のキー）。

## 変更: コードの中に残っていた「KASANE」の名前を、IROME に統一した
- 画面・手順書に出る名前を変えた: ノード画面のコマンド `kasane install …` / `kasane uninstall …` → `irome install …` / `irome uninstall …`。環境変数 `KASANE_NODE_AGENT_*` → `IROME_NODE_AGENT_*`、`KASANE_DAO_BOT_*` → `IROME_DAO_BOT_*`。作業場所の既定 `~/kasane-node` → `~/irome-node`。書き出すファイルの名前（`kasane-qr-…`・`kasane-keystore-…`・`kasane-diagnostics-…` など）→ `irome-…`。リリースのファイル名・パッケージ名 `kasane-wallet` → `irome-wallet`。
- 改名前の環境変数（`KASANE_…`）も、当面は同じ意味で読む（`IROME_…` が優先）。`~/kasane-node` がすでにあって `~/irome-node` がないときは、そちらを使い続ける。`src/server/legacyEnv.ts`・`dev-tests/legacy-env.test.ts`。
- コードの名前を変えた: `Kasane*` のコンポーネント・関数・型 → `Irome*`（`components/kasane/` → `components/irome/`、`theme/kasaneTheme.ts` → `theme/iromeTheme.ts`、`lib/symbol/kasaneQr.ts` → `lib/symbol/iromeQr.ts` など）。MUI のテーマの `theme.kasane` → `theme.irome`。ロゴの色の表 `KASANE` → `IROME_LOGO`（すでにあった「色目」の `IROME` と名前がぶつかるため）。
- **変えていないもの（変えると、保存済みのデータや、他の人が作った署名・QR が読めなくなる／アドレスが変わるため）**: 保存データのキー（`kasane.*`・`kasane-console-settings` など。IndexedDB の `KasaneThemeImages`・`KasaneKnownMosaics`）、書き出し・読み込みの形式名（`kasane-keystore`・`kasane-keypair`・`kasane-address-book`・`kasane-official-profile`・テーマのバックアップの `kasane-wallet`）、QR・署名の封筒の `kasane` キー、カスタムテーマの CSS 変数 `--kasane-*`、アドレス・鍵の導出に使う文字列（`KASANE apostille sink`・`KASANE Symbol poll index v1`・`KASANE Wallet / NEM delegated harvesting remote account / v1`）、NEM のノードのドメイン `*.kasanetalk.net`、GitHub のリポジトリ名 `KASANE-Wallet`。
- 確認したこと: ツール類（`tsc`）の型チェックの結果が、変更前と同じ（`src/` で差が 0。名前のぶつかりは、この確認で 1 件見つけて直した）。`node-commands`（160 項目）・`legacy-env`（5 項目）は通過。**依存パッケージ（`node_modules`）が入っていない環境のため、ほかのテスト 91 本と `npm run build` は動かしていない**。お手元で `npm ci && npm run check` を実行してください。

## 追加: ノード構築 — 対話式の画面用に、キー（↑ ↓ ← → Enter Space Tab）を送るボタン
- 端末（pty）で動いているコマンドに、決まったキーを送るボタンをターミナルの下に追加（`symbol-bootstrap wizard` の選択式の画面用）。エージェントの入力（`POST /v1/jobs/:id/stdin`）に `key` を足した。送れるのは決まった 7 種類だけ（任意のバイト列は送れない）。端末で動いていないジョブには `no_pty` で断る。
- 変更: `src/server/node-agent/agent.ts`（`TTY_KEYS`）、`src/lib/node/agentClient.ts`（`sendKey`）、`src/pages/node/NodePage.tsx`、`src/i18n/messages.json`（`service.node_key*`、ja・en）、`dev-tests/node-agent.test.ts`、`docs/NODE.md`。
- 確認したこと: `tsc -b` 通過、`node-agent.test.ts` 130 項目通過（生の端末で、↑ が `ESC [ A`、Enter が `CR` として届くこと、任意のキーが断られること）。**実物の `wizard` と画面の見え方は未確認**。選択式の画面は、エスケープ列を消しているため、再描画のたびに行が重なって出ることがある。

## 変更: ノード構築 — symbol-bootstrap の `wizard` `encrypt` `decrypt` も通す
- これまで安全のために通していなかった、`symbol-bootstrap wizard`（対話式）・`encrypt`・`decrypt`（設定・鍵の暗号化と復号）を、許可リストに入れた。許可するかどうかは使う人が決めること、という方針。本物の端末（pty）が使える環境なら、パスワードの入力も画面で完結する。
- 通さないままのもの: 秘密鍵を画面に出す `--show-private`、シェルの記号、任意のコマンド、`docker` の見る系以外。`shoestring` には `wizard` `encrypt` `decrypt` が無いので、そのまま。
- 注意: 入力欄は「1 行打って Enter」だけで、矢印キーなどは送れない。`wizard` の選択式の画面は、崩れて出たり、選べなかったりすることがある。`decrypt` の結果（鍵が入る）は、作業フォルダのファイルとして残る。
- 変更: `src/lib/node/nodeCommands.ts`、`dev-tests/node-commands.test.ts`・`node-agent.test.ts`、`docs/NODE.md`。
- 確認したこと: `node-commands`・`node-agent` のテスト通過。**実物の symbol-bootstrap での確認はしていない**。

## 追加: ノード構築 — 本物の端末（pty）で動かして、パスワードを聞くコマンドを使えるようにした
- `symbol-bootstrap` `shoestring` `symbol-node-watcher` の、画面から打ったコマンドを、エージェントが端末（pty）の中で動かす。鍵を暗号化するパスワードなどの入力が、画面で完結する（入力したパスワードは、端末が画面に返さない）。`python3 -c` の小さな補助（標準の `pty`）で動かすので、ネイティブの追加パッケージは要らない。シェルは通さず、許可リストの判定はこれまでと同じ。
- 使える条件は、Linux / macOS で `python3` の `pty` が読み込めること。Windows ネイティブ・`python3` なしでは、これまでどおりのパイプ。`IROME_NODE_AGENT_PTY=0` で切れる。状態（`/v1/status`）に `pty` を足した。
- 出力はエスケープ列を消し、改行をそろえる（端末の幅 120 桁・`TERM=dumb`）。「停止」はプロセスグループへ SIGTERM（終了コード 143）。終了コードはそのまま通す。
- 変更: `src/server/node-agent/agent.ts`・`run.ts`、`src/lib/node/agentClient.ts`（`AgentStatus.pty`）、`dev-tests/node-agent.test.ts`、`docs/NODE.md`。
- 確認したこと: `tsc -b` 通過、`node-agent.test.ts` 127 項目通過（本物の pty で、パスワード入力・エコーなし・終了コード・停止・エスケープ列の除去・pty を切った動きを確認。`python3` の `getpass` を使った偽のツール）。**実際の symbol-bootstrap・Shoestring が、この端末でパスワードをどう聞くかは未確認**（対話式の選択画面は、崩れて出ることがある）。macOS・Docker での確認もしていない。

## 追加: ノード構築 — 見ているノードを、ウォレットの接続先に登録できるようにした
- サービス > ノードの「ノードの状態（ウォッチ）」で、正常に動いているノードが見えているとき、「ウォレットの接続先に登録」（「登録だけ」「登録して使う」）を出す。設定 > ノードの接続（`detectNodeNetwork` → `addSymbolNode` / `adoptNode`）と同じ決まりで、別のネットワークのノードは、「登録だけ」ならそのネットワークの一覧に入れ、「登録して使う」ならネットワークも切り替える。閲覧用・SSS のプロファイルは切り替えない。
- 変更: `src/pages/node/NodeWatchCard.tsx`、`src/i18n/messages.json`（`service.node_reg_*`、ja・en）、`docs/NODE.md`。
- 確認したこと: `tsc -b` 通過。**画面での動作・実際のノードへの登録は未確認**。ko・zh・ru の翻訳は付けていない（無いキーは、ほかの画面と同じ決まりで表示される）。

## 追加: ノード構築（サービス > ノード）— KASANE のノード構築エージェントを移した
- サービス > 「ノード」(`/node`) を追加（Symbol のみ。閲覧用・SSS のプロファイルでも開ける）。同じ PC で `npm run node-agent` を起動し、画面から接続して、symbol-bootstrap・Shoestring・Nodewatch（symbol-node-watcher）を、許可されたコマンドだけで動かす。設定ファイルの編集もできる。使い方・安全のための決まりは [NODE.md](NODE.md)。
- 追加: `src/lib/node/`・`src/pages/node/`・`src/server/node-agent/`、`dev-tests/node-commands.test.ts`・`node-agent.test.ts`、`docs/NODE.md`。変更: `router.tsx`（`/node`）、`ServiceHub.tsx`（タイル）、`package.json`（`node-agent`）、`.env.example`、`i18n/messages.json`（ja・en の 200 キー）。
- 環境変数の名前は、DAO ボットに合わせて `KASANE_NODE_AGENT_*` のまま。
- 確認したこと: `tsc -b` 通過、`npm test` 122 本すべて通過（ノード関連は 149 + 96 項目）、`npm run build` 通過。ブラウザ版にエージェントのコードが入っていないことも確認（`child_process`・HTTP サーバーなし）。**実際に Docker・symbol-bootstrap を動かしての確認はしていない**（テストは、外部ツールをテスト用スクリプトに差し替えて行う）。画面での見え方も未確認。

## 追加: 5つ目のテーマ「色目」（カラフル。Symbol も NEM も同じ見た目）
- 設定 > テーマ（スタート画面・プロファイル選択画面も同じ）の選択肢に「色目 🎨」を追加。コーラル → ピンク → ラベンダー → アクア → ミントの5色を、ボタン・タブ・上部バーの下線・開いているメニューの項目に使う。背景はあたたかいクリーム色で、四隅にその5色のやわらかい光を置き、ロゴと同じ青海波の薄い模様を重ねた。残高カードは5色のグラデーションに青海波を重ねた。
- **チェーンの色づけは付けない**: Symbol でも NEM でも mijin でも、色も形もまったく同じ（ダーク / ホワイト / ビジネス / さくら は、これまでどおりチェーンで色が変わる）。スタート画面などチェーン前の画面も同じ。
- 変更: `src/theme/kasaneTheme.ts`（`IROME`・`seigaihaPattern`・`createKasaneTheme`）、`src/store/appStore.ts`（`ThemeMode`・`isValidThemeChoice`）、`src/theme/useThemeChoices.ts`、`src/i18n/*.json`（`settings.theme_irome`、日・英・中・韓・露）、`dev-tests/custom-theme.test.ts`（ひな形の往復の確認に「色目」を追加）
- 確認したこと: `tsc -b` 通過、`custom-theme`・`design-scope` のテスト通過。**画面での見え方は未確認**（背景の光の強さ・青海波の濃さ・残高カードの文字の読みやすさは、実機で見て調整が要るかもしれない）。

## 変更: ロゴを、改名前の KASANE のロゴ（六角形に五重の塔）に戻した
- マーク（`KasaneLogo.tsx` の `KasaneMark`）、PDF などが使う画像（`src/assets/irome_mark.png`）、タブのロゴ（`index.html` のファビコン）を、KASANE のものと同じ絵にした。「IROME」の文字（`KasaneWordmark`）はそのまま。
- 確認したこと: `tsc -b` 通過。画面での表示は未確認。

## 変更: 名前を KASANE から IROME に変え、ロゴを新しくした
- 画面・PDF（ペーパーウォレット・請求書・アポスティーユ証明書）・診断レポート・タブの名前（`index.html`）・翻訳（ja・en・zh・ko・ru）・README / docs の表示名を「IROME」にした。
- ロゴを一新した。五色（コーラル → ピンク → ラベンダー → アクア → ミント）に重なった襟（襲の色目）のマークと、「IROME」の細い幾何学的な文字（`KasaneLogo.tsx`）。タブのロゴ（`index.html` のファビコン）、PDF などが使う画像（`src/assets/irome_mark.png`。以前の `kasane_mark.png` から改名）も同じ絵にした。
- **内部の名前は変えていない**（保存済みのデータ・ファイル・QR を、これまでどおり読めるようにするため）:
  - ブラウザの保存キー（`kasane.*` / `kasane-*`）、キーストア・アドレス帳・プロファイルのファイル形式（`kasane-keystore` など）、QR の封筒（`{"kasane": 1, ...}`）、カスタムテーマの変数（`--kasane-*`）とバックアップの識別子。
  - 鍵やアカウントの導出に使う文字（`POLL_INDEX_SEED`、アポスティーユの受け皿、NEM のハーベスト用リモートアカウント）。変えると、別のアカウントになってしまう。
  - 環境変数（`KASANE_DAO_BOT_*`）、コードの名前（`KasaneMark`、`kasaneTheme.ts` など）、パッケージ名・配布ファイル名（`kasane-wallet-*.html`）。必要なら別の変更で扱う。
- パスワードの禁止リストに `irome1234`・`iromewallet` を追加（`kasane1234`・`kasanewallet` はそのまま）。

## 修正: モザイクなしの送金URIに署名すると「XYM × 0」が付く（Symbol・issue #1）
- 原因: 送金は、URIを読み込んだ場合でも必ずモザイクを1件組んでいた（モザイクが未選択なら XYM。金額が空だと進めないので 0 を入れる必要があった）。そのため、モザイクなし（メッセージのみ）のURIに署名すると、`mosaicsCount` が 0 → 1、size が 0xCF → 0xDF になり、発行側が「手数料と期限以外は発行した内容のまま」を確かめる用途で不一致になっていた。
- 変更（方針B）: 読み込んだ `web+symbol://transaction` のモザイクが 0 件だったときだけ、モザイクなしで組む。ほかの挙動は変えない（手入力の送金、モザイクが1件以上あるURI、「0 XYM を付けて送る」はこれまでどおり）。
  - `lib/symbol/qr.ts`: `ScannedPayment.noMosaics`（モザイク 0 件の取引で true）。
  - `lib/applyScanned.ts` → `store/appStore.ts`: 読み込みのたびに `sendNoMosaics` を設定（Symbol のみ。別のコードを読み込む・チェーンやネットワークを切り替える・送金後の片付けで false に戻る）。
  - `pages/top/SendForm.tsx`: `sendNoMosaics` のあいだは、モザイク・金額の欄の代わりに案内を出し、金額なしで「確認画面へ」に進める。案内の「モザイクも送る」で通常の入力に戻せる。手数料の見積もりもモザイク 0 件で出す。
  - `pages/send/SendConfirmation.tsx`: モザイク 0 件・`allowNoMosaics: true` で署名（パスワード・Ledger・SSS・署名済みQRのどれも同じ）。見積もりもモザイク 0 件。
  - 翻訳 `send.no_mosaics_*`（ja・en・zh・ko・ru）、`dev-tests/transaction-uri.test.ts`（モザイク 0 件の旗、issue #1 のURIの読み取り）。
- 範囲外: 「送金フォームで金額が空のままでも進める」（案C）は、手入力の意味づけが変わるので、この修正には含めていない。

## 削除: NEM 版の DAO
- NEM の DAO（マルチシグ + ガバナンストークン + ポイント・特典 + 投票）を削除した。DAO は Symbol だけになる。
- `/dao`・`/dao/create`・`/dao/view` は Symbol 専用（NEM では「ホーム」へ戻る）。NEM の「サービス」の DAO タイルも外した。
- 削除: `lib/nem/dao.ts`・`daoCore.ts`・`daoMoves.ts`、`pages/nem/NemDao*.tsx`（8 ファイル）、`server/nem-dao-bot/`、`docs/NEM_DAO.md`、`dev-tests/nem-dao*.test.ts`（5 本）、翻訳 `nemdao`・`service.nemdao_desc`（ja・en・zh・ko・ru）、`package.json` の `nem-dao-bot`、`.env.example` の `KASANE_NEM_DAO_BOT_*`。
- 変更: `router.tsx`・`ServiceHub.tsx`・`dev-tests/dao-access.test.ts`（NEM の部分を除く）。
- 確認したこと: `tsc -b` が通る、`npm test` 120 本が通る。NEM の投票（`/voting`）はそのまま残る。
- 以下の過去の記録（NEM の DAO を追加した項目）は、当時の記録としてそのまま残してある。

## 追加: DAO のソーシャルメタデータ（Symbol）
- 「DAO設定」に「DAOのソーシャルメタデータ」を追加。管理者が、DAO アカウントに URL・名前・アイコン画像・ネームスペース（任意）を登録・更新できる（ウォレットのソーシャルメタデータと同じ仕様。署名者は DAO、手数料は操作するアカウント、SSS Extension 対応）。DAO の「ホーム」にも、登録内容のカードを出す。
- 修正: DAO のメタデータを読むとき、`social_meta_data` のキー（64bit の大きな値）を「key 99 以上 = 投票の索引」と取り違えないようにした（`splitDaoMetadata`）。取り違えると、ソーシャルメタデータを付けた DAO で、次の投票の索引のキーがずれてしまう。
- 追加・変更: `lib/dao/daoActions.ts`、`lib/dao/daoApi.ts`、`pages/dao/DaoSocialMetadata.tsx`、`DaoSettings.tsx`、`DaoHome.tsx`、翻訳 `dao.social_*`（日本語・英語。ほかの言語は英語で表示）、`dev-tests/dao-social.test.ts`。NEM 版の DAO には付かない。

## 追加: ソーシャルメタデータ（NFTDriveEX 仕様・Symbol）

- アカウントのメタデータに、その人の SNS などの URL・名前・アイコン画像・ネームスペースを登録する機能。取引の相手が、URL の先でアドレスが載っているかを見て「誰のアドレスか」を確かめる補助（本人確認ではなく自己申告）。
- 仕様: キーは文字列 `social_meta_data`（`generateMetadataKey` で 64bit のキーにする）、値は text/JSON `{ url, name, imageUrl, namespace }`。取得は誰でもできる（ノードへの REST 問い合わせ）。
- S.M.D（実際に登録されているものを見る）: 「サービス」の「ソーシャルメタデータ」タイルを押すと「S.M.D」と「登録」の2択。S.M.D はポップアップではなく画面（`/social-directory`、「戻る」で「サービス」へ）で開く。ノードにキー `social_meta_data` で問い合わせて（`/metadata?scopedMetadataKey=…&metadataType=0`、100件ずつ新しい順に、最後のページまで。1ページの読み込みに失敗したときは3回までやり直す）、自己登録のものだけをアイコン＋名前の一覧にする。検索は名前・ネームスペース・URL・アドレス。1件を押すと詳細（アドレス・URL確認）。一覧のアイコンは同時6枚まで取得する。見たくない登録は、詳細の「非表示にする」で一覧から外せる（この端末のブラウザにだけ保存。ブロックチェーンの登録は消えない）。「非表示にした項目を表示」で薄く並べて見られ、そこから解除できる。詳細の「ホワイトリストに追加」「ブラックリストに追加」で、その登録（名前・URL・ネームスペース）を入れたマイ連絡先の追加ダイアログを、その区分で開く（名前・メモ・区分はダイアログで直せる。登録済みのアドレスは「登録済み」で押せない）。
- 設定: 「サービス」の「ソーシャルメタデータ」タイル → 「登録」（Symbol・秘密鍵のプロファイルと SSS Extension）、「アカウント」画面の「メタデータ」欄のボタン（ダイアログ）、または `/social-metadata`。ImageUrl・URL・Name は必須、ネームスペースは任意。登録中の内容が初期値に入り、同じ内容なら更新できない。送信は既存のメタデータ付与と同じ（手数料のみ・パスワード確認・SSS / Ledger 対応）。
- 表示: ①履歴の行（連絡先名の無い相手に、アイコン＋名前。押すと URL を開く確認）②取引の詳細（署名者・送り先）③送金フォームの「送信先の情報」。③の「URLを開く」は確認ダイアログで、アドレスとネームスペースを並べて見せてから新しいタブで開く。
- 安全面: 使うのは「そのアドレス自身が付けた」メタデータだけ（`sourceAddress` = `targetAddress` で引く。他人が付けたものは無視）。URL は http(s) だけ（javascript: などは捨てる）。画像は CSP の `img-src` を広げず、fetch → 先頭バイトで PNG/JPEG/GIF/WebP と確かめて blob: にする（SVG は使わない・1MB まで・Cookie と Referer は付けない）。画像の自動読み込みは、マイ連絡先にいてブラックリストでない相手だけ（それ以外は頭文字の丸で、詳細では「アイコン画像を読み込む」を押したときだけ）。
- 履歴向けの取得は同時4件までに絞り、5分キャッシュする。
- 追加・変更: `src/lib/symbol/socialMetadata.ts`、`src/components/SocialMetadataView.tsx`、`src/pages/social/*`、`HistoryList` / `SymbolTransactionDetail` / `RecipientInfoCard` / `AccountPage` / `router`、翻訳 `social.*`（日本語・英語。ほかの言語は英語で表示）、`dev-tests/social-metadata.test.ts`。

## 追加: モバイル表示（iOS / Android からのアクセスは、モバイル向けの画面にする）

- iOS（iPhone / iPad / iPod、デスクトップ表示の iPadOS も）か Android からのアクセスで、モバイル向けの画面にする。**幅ではなく端末で決める**（`Environment.isMobile()`）。起動時に `<html data-ui="mobile">` を付ける
- 左の72pxのアイコンレールをやめ、ページを全幅にする。下にナビゲーション（ホーム・アカウント・サービス・設定・メニュー。モザイクは「メニュー」の中）を付け、「メニュー」で全項目を左から重ねて開く（背景を暗くし、項目選択・背景タップ・Escape で閉じる。ネットワークを選んでも閉じる）
- 安全領域に対応（`viewport-fit=cover`、下のナビゲーションと左右の余白に `env(safe-area-inset-*)`）。入力欄は 16px 以上、ボタンは押せる範囲を約44pxに広げる、ダイアログは余白12pxで広く使う（`index.css`）
- 画面ごとの調整（モバイルのとき）: タブが幅に収まらないときは横にスクロール／ダイアログのボタンは折り返す／長いアドレス・ハッシュは枠からはみ出さず折り返す／引っ張っての再読み込みを抑える／下に固定で出る「埋め込みブラウザ」のチップはナビゲーションに重ならない／コンソールのキーボードショートカットの説明は出さない
- 画面ごとの調整（幅が狭いとき）: 設定のタイルは3列→2列（1枚が約100pxになり日本語が何行にも折れるため）／投票一覧のカードの最小幅は画面幅まで縮む／モザイク・ネームスペースの「ラベル: 値」の欄は、値の列が縮んで長いIDやアドレスを折り返す
- Home（スマホ）: リボン（保有モザイク・履歴・送る・インボイス…）を押しやすい大きさにした（高さ44px・文字16px・アイコン20px・間隔も広げた）。PCは今までの大きさ
- 保有モザイク: 幅が狭い画面で、カードの右（「送る」「残高表示」のボタン）が切れていたのを直した。カード1枚の最小幅（約480px）が画面幅を超えていたため。画面幅までに収め、1列にして、ボタンは文字の下の行に回る
- 下のナビゲーションは、ホーム・アカウント・サービス・設定・メニュー（モザイクは置かない。モザイクは「メニュー」の中）
- Home の履歴（スマホ）: 種類・方向のプルダウンを横幅いっぱいに並べ、更新・CSV・エクスプローラーのアイコンはその下で右端にそろえた（以前は、プルダウンが左に寄り、アイコンだけが右の別の行に浮いていた）。NEM / Symbol の両方
- Home の履歴（スマホ）: タブ（承認済み・未承認・署名待ち・ハーベスト）の左右の余白を詰め、「ハーベスト」が2行に折れないようにした。NEM / Symbol の両方
- PC（モバイル以外）の画面は変えていない。`NavigationDrawer` は `mobile` のときだけ別の出し方をする
- 新しい文言: `home.nav_menu`（メニュー）を、日・英・中・韓・露に追加
- 変更: `lib/environment.ts`・`main.tsx`・`components/MenuShell.tsx`・`components/NavigationDrawer.tsx`・`index.css`・`index.html`・`i18n/*.json`
- 確認したこと: 構文と、使っていない名前が残っていないこと。**実機・ブラウザでの表示、`tsc -b`、`vite build` は実行していない**（`node_modules` が無いため）

## 追加: オフライントランザクション — どの送信も、オフラインならQRコードにして、あとで読み込んで発行

- このウォレットが送るトランザクションは、最後に必ず4つの入口を通る（Symbol: `announceSigned` / `announcePartial` / `announceCosignature`、NEM: `announceNemPayload`）。そこで、**端末がオフライン（`navigator.onLine === false`）のとき、または、ノードに届かなかったときは、送らずに署名済みのトランザクションをQRコードにして**、確認画面（`OfflineIssueDialog`）を出す。送金・モザイク・ネームスペース・メタデータ・アカウント制限・マルチシグ・アグリゲート・ハーベスト（Symbol / NEM）・DNS・Apostille・NEMonster・投票・DAO など、これらを通るものは全部が対象
- 複数を順に送る流れは、ひとまとめのQRにする: ハッシュロック＋連署待ち（bonded）のアグリゲート（4か所にあった同じ処理を `announceBondedWithLock` に集約）、Symbol のハーベスト開始（リンク→委任リクエスト）、NEM の投票の一括送信。読み込む側が、ロックを送り、確定を待ってから bonded を流す
- QR の形式: 1つだけ＝これまでの `signed` / `cosignature` / `nem_signed`（古い読み込み側でも読める）。複数＝新設の `bundle` / `nem_bundle`。長くてQRに入らないときは、テキストと `.json` ファイル（確認画面に出る）
- 読み込み側: プロファイル選択の「オフライントランザクション」に、3つ目のタブ「**読み込んで発行**」（`/offline/import`）を追加。プロファイル（鍵）が無い端末でも使える。QR・画像・JSON ファイル・貼り付けを読み、内容（種類・署名者・手数料・期限・ハッシュ、送金なら宛先と数量）を、バイト列から読み直して確認してから「送信」。期限切れ・別ネットワークは送れない。途中で止まった複数まとめは「続きから発行」。NEM は転送以外（モザイク・ネームスペース・マルチシグ・委任ハーベストなど）も、種類・署名者・手数料・期限と署名の確認までして送れるようにした
- 確認画面は、QR が画面にしか無いので、背景のクリックや Esc では閉じない。いまオンラインなら「この端末で今すぐ読み込む」で、そのまま読み込み画面に渡せる
- オフラインで待たされないように、`nodeRequest`（Symbol / NEM）はオフラインなら、ノードを探さずすぐ失敗にする。手数料は、ノードに聞けないときは、オフライン署名の画面と同じ代わりの値（最小100・中央200・最大300）で出す。時刻は端末の時計、ハッシュロックの量は既定の 10 XYM
- 送金の確認画面（`SendConfirmation`）は、QRにしたときエラーを出さず、下書きを残す。ほかの画面は、「オフラインのため送信せず…」を（青い通知か、これまでのエラー表示で）出す
- 変更: `lib/offline/issue.ts`・`detect.ts`・`store/offlineIssueStore.ts`・`components/OfflineIssueDialog.tsx`・`OfflineIssueHost.tsx`（新規）、`pages/offline/OfflineImportPage.tsx`（新規）、`lib/symbol/api.ts`・`multisigApi.ts`・`aggregateApi.ts`・`metadataOther.ts`・`kasaneQr.ts`、`lib/dao/daoTx.ts`、`lib/nem/api.ts`・`offline.ts`・`voting.ts`、`pages/signqr/SignQrPage.tsx`・`NemSignedView.tsx`、`pages/offline/OfflineShell.tsx`、`pages/send/SendConfirmation.tsx`、`components/MenuShell.tsx`・`ErrorSnackbar.tsx`、`router.tsx`、`i18n/messages.json`・`zh.json`・`ko.json`・`ru.json`（`offline_tx`、日本語・英語・中国語・韓国語・ロシア語。ボタン名は各言語の既存の文言に合わせた）
- テスト: `dev-tests/offline-issue.test.ts`（新規。bundle の作成と読み取り・不正な形式の拒否・「ノードに届かなかった」判定。27件）。`kasane-qr`・`nem-offline-format` も通る
- 確認したこと: 構文（TypeScript の transpile）、上のテスト、i18n の JSON の読み込みと、コードが使うキーがそろっていること。**画面での動作・`tsc -b`・`vite build` は実行していない**（`node_modules` が無いため）
- 限界: オフラインで開いた画面が、ノードから読む情報（残高・モザイクの一覧など）に頼っているところは、読み込めず止まる（送金の画面は、前にオンラインで読んだ分で動く）。DAO の作成のように、途中で確定を待つ多段の流れは、最初の1通をQRにして止まる

## 変更: 残高カードの「XYM 残高」の▼とメニューを削除

- ホームの残高カードの「XYM 残高」の右の▼と、押すと開くモザイクの切り替えメニューを削除（ラベルは押せない普通の文字になった）
- 「保有モザイク」の「残高表示」ボタンから残高カードに別のモザイクを出す動きは、そのまま
- 変更: `pages/top/Home.tsx`
- 確認したこと: 構文と、使っていない名前が残っていないこと。**画面での動作・`tsc -b`・`vite build` は実行していない**（`node_modules` が無いため）

## 追加: 通知音を3種類から選べるように（「ソフトベル」を追加、「新しい音」を「KASANE チャイム」に改名）

- 通知音の種類に「ソフトベル」を追加。取引の開始 = `assets/ding-soft.ogg`（アップロードされた `ding-broadcast.ogg`）、承認 = `assets/ding2-soft.ogg`（同 `ding2-receive.ogg`）。低めで立ち上がりのやわらかいベルの音
- 「新しい音（既定）」を「KASANE チャイム」に改名（高めで立ち上がりの速い音）。保存済みの設定との互換のため、内部のキーは `default` のまま。「クラシック」はそのまま
- 選択肢は「KASANE チャイム／ソフトベル／クラシック」の3つ（名前に「（既定）」「（これまでの音）」は付けない）。各行の ▶ で試し聴きできる
- 「KASANE チャイム」の承認の音（`assets/ding2.ogg`）は、終わりが約-30dBの途中で切れていたので、同じ音の響きを延ばして自然に消えていく余韻を足した（1.25秒 → 約2.4秒）。開始の音（`assets/ding.ogg`）も同じく、終わりが途中で切れていたので余韻を足した（0.8秒 → 約1.7秒）
- 変更: `lib/liveSound.ts`（`'soft'` を追加）・`i18n/messages.json`・`zh.json`・`ko.json`・`ru.json`（`settings.live_sound_theme_soft` を追加、`live_sound_theme_default` を改名）・`assets/`
- 確認したこと: 構文（TypeScript の transpile）と i18n の JSON の読み込み。**画面での動作・音の聞こえ方・`tsc -b`・`vite build` は実行していない**（`node_modules` が無いため）

## 追加: 通知音を新しい音に変更（従来の音は「クラシック」として切り替え可能）

- 取引の開始（`ding.ogg`）と承認（`ding2.ogg`）の通知音を、新しい音に差し替えて既定にした。これまでの音（公式 Symbol Desktop Wallet 1.2.0 の `ding.ogg`・Apache-2.0 と、承認の音）は `assets/ding-classic.ogg`・`assets/ding2-classic.ogg` として残し、「クラシック」として選べる
- 設定に「通知音の種類」を追加（新しい音（既定）／クラシック）。各行の ▶ で、選ばずに「開始 → 承認」の順で試し聴きできる。「通知音」のオン・オフは今まで通り別（種類を選んでも、オフならば鳴らない）
- 保存が無い・壊れた値のときは、新しい音になる（以前から使っている人も、種類を選ぶまでは新しい音で鳴る）
- 変更: `lib/liveSound.ts`（新規：音の組と再生）・`components/LiveUpdates.tsx`・`store/appStore.ts`（`liveSoundTheme`）・`pages/settings/SettingsTop.tsx`・`i18n/messages.json`・`zh.json`・`ko.json`・`ru.json`（`settings.live_sound_theme*`）・`assets/`
- 確認したこと: 構文（TypeScript の transpile）と i18n の JSON の読み込み。**画面での動作・音の聞こえ方・`tsc -b`・`vite build` は実行していない**（`node_modules` が無いため）

## 追加: 未翻訳だった DAO ほかの文言を、中国語・韓国語・ロシア語に翻訳

- これまで英語のままになっていた 523 件（DAO（Symbol）・DAO（NEM）の画面全体、ホームの「DAO」ナビ、サービス一覧の説明、マルチシグ連署の SSS 注意、NEM マルチシグの項目名、オフライン送信の手数料の速度のヒント）を、中国語（簡体字）・韓国語・ロシア語に訳した。既存の訳語（モザイク・ネームスペース・マルチシグ・連署者など）に合わせた
- 変更: `i18n/zh.json`・`ko.json`・`ru.json`（`nemdao`・`dao` を新設、ほか `home`・`multisig`・`nemmultisig`・`offline`・`service` に追加）
- 確認したこと: JSON の読み込み、英語に対するキーの抜けが 0 件であること、`{{…}}` の置き換え部分が英語と一致すること。**画面での表示・`tsc -b`・`vite build` は実行していない**

## 追加: ログイン時のパスワード入力から、プロファイル選択へ抜ける

- 「ログインのたびにパスワードを求める」のプロファイルで、パスワードを忘れたとき、入力画面から抜けられなかった（閉じられない仕様）。入力欄の下に「パスワードを忘れた／プロファイル選択へ」ボタンを追加。左上の戻る矢印と、入力ミスの上限に達したときも、同じくプロファイル選択（`/wallet/select`）へ移る。パスワードは通らない（`LoginPasswordGate`、`PasswordDialog` の `cancelLabel`）
- `/wallet/select` ではパスワードを求めない（プロファイルの名前が見えるだけ）。そこから同じプロファイルを選ぶとホームで改めて求められ、別のプロファイルを選べばそちらの設定に従う
- 副産物: 別のプロファイルへ切り替えるとき、直前の確認結果で次の画面が一瞬だけ開いてしまう点も、プロファイル選択を通ると確認し直しになるようにして直した
- 変更: `components/LoginPasswordGate.tsx`・`components/PasswordDialog.tsx`・`i18n/messages.json`・`zh.json`・`ko.json`・`ru.json`（`wallet.login_password_forgot`）
- 確認したこと: 構文（esbuild）と i18n の JSON の読み込み。**画面での動作・`tsc -b`・`vite build` は実行していない**

## 修正: 閲覧用プロファイルの設定画面で、一瞬だけ通常プロファイルの設定が出る

- `pages/wallet/WalletSettings.tsx`: 画面を開いた直後は、プロファイルの種類（閲覧用・Ledger・SSS）の読み込みが終わっておらず、`watchOnly` / `ledger` が既定の false のまま項目を描いていたため、閲覧用でも一瞬だけバックアップ・パスワード変更・ログイン時のパスワード・公式ウォレット用の書き出しが出ていた。読み込み（ニーモニックの有無とあわせて並行で）が終わるまで項目と「閲覧用」のバッジを出さないようにした（`loaded`）。`id` が変わったときの古い読み込み結果も捨てる
- 確認したこと: 構文（esbuild）。**画面での動作・`tsc -b`・`vite build` は実行していない**

## 追加: 設定「起動時の画面」（スタート画面を飛ばしてプロファイル選択／ホームへ直接入る）

- 設定に「起動時の画面」を追加。選べるのは ①スタート画面（既定。これまでと同じ）②プロファイル選択画面（`/wallet/select`）③ホーム画面（前回のチェーン、`/top`）。アプリ全体で1つの設定で、`localStorage` の `kasane.startup` に保存する（`lib/startupSetting.ts`）。ホームのチェーンを Symbol／NEM に固定する選択肢は設けない
- ②③は、使えるプロファイルがあるときだけ、アプリを開いた最初の1回で直接入る（②はプロファイルが1件でもあれば、③はアクティブなプロファイルがあれば）。プロファイルが1件も無いとき（はじめて開くとき）は、どの設定でも必ずスタート画面から始める。パスワード入力を求める設定のプロファイルは、ホームの前に `LoginPasswordGate` が入力を求める（従来どおり）
- 変更: `router.tsx`（`RootRedirect`）・`pages/settings/SettingsTop.tsx`・`lib/startupSetting.ts`（新規）・`i18n/messages.json`・`zh.json`・`ko.json`・`ru.json`（`settings.startup_*`）
- 確認したこと: 変更したファイルの構文（esbuild）と、i18n の JSON の読み込み。**`tsc -b`・`vite build`・画面での動作は実行していない**（依存パッケージが無い環境のため）

## 修正: コンソールの「リセット」で、古い Worker が残る

- `ConsolePage.tsx` の `reset()` が `stop()` のあと参照だけを捨てていたため、Worker 実行では古い Worker が生きたまま増えていた。`disposeEnv()` で Worker ごと片づけるようにした

## 追加: Symbol 版 DAO の投票を、投票トークンの回収で締め切る／期限後に送られた票を集計から除く

- **締め切る**: 投票を作ったアカウント（投票トークンの持ち主。DAO ではない）だけが、投票カードの「締め切る」を押せる。投票トークンを持っている人（投票箱を除く）から残りを回収し（`embRevoke`、投票トークンは回収可）、回収した分と作成者自身の手元の分を、秘密鍵を捨てた使い捨てのアドレスへ送って使えなくする（供給量を減らす操作は、持ち主が全量を持っていないとできないので、焼却ではなくこの形にした）。投票箱の票には触らない。期限の前でも締め切れる（期限なしの投票の終わらせ方にもなる）
- 署名は作成者だけ（complete。DAO の連署は要らない）。1 つのアグリゲートに回収 98 人 + 送金 1 + 印 1 が入り、98 人ずつに分けて順に送る（最大 1000 人。`planCloseVote`、`submitDaoBatches`）。途中で止まったら、もう一度「締め切る」で残りを回収できる
- **締切済みの印**: 最後のアグリゲートで、投票トークン（モザイク）に、持ち主が自分でメタデータ `voteClosed = 1` を付ける（`VOTE_CLOSED_KEY`）。一覧で「締切済み」のチップと「最終結果」の説明を出す。印が無い（途中で止まった）ものは締切済みにならない。期限だけ過ぎたものは「期限切れ」のチップ
- **期限後の送金を集計から除く**: 期限つきで期限が過ぎていて、まだ締め切られていない投票は、投票箱の残高から「期限のブロックより後に届いた分」を引く。期限のブロックは、ブロックの時刻から二分探索＋補間で探す（`searchHeightAtOrBefore`、`fetchCutoffHeight`。結果は覚える）。届いた分は、投票箱宛の確定済み取引（アグリゲートの中も単独も）を新しい順に読み、期限のブロックに届くまで足す（`sumLateTransfers`、`fetchLateIncoming`）。除いた票は「期限後に送られた N 票は集計から除いています」と表示。調べられなかったときは警告を出す
- `VoteView` に `creator`・`closedOnChain`・`lateExcluded`・`lateUnknown` を追加。「期限切れ」の文言を、実際の動き（画面からは投票できず、期限後の分は集計に入らない）に合わせて直した
- 変更: `lib/dao/daoCore.ts`・`daoActions.ts`・`daoApi.ts`・`pages/dao/DaoGovernance.tsx`・`i18n/messages.json`（`dao`、ja・en）・`dev-tests/dao.test.ts`・`docs/DAO.md`
- 確認したこと: 変更したファイルの型の確認（依存パッケージが無い環境のため、モジュールが見つからない旨以外のエラーが無いこと）。期限のブロックを探す処理と送金の合計は、単独で動かして確認した（20 万ブロックで最大 6 回の問い合わせ、境目の取りこぼしなし）。**`tsc -b`・`dev-tests`・`vite build`・画面・実ネットワークは実行していない**。特に次はネットワークで未確認: ①`/transactions/confirmed` の `embedded=true` と `recipientAddress` の組み合わせが、アグリゲート内の送金を返すこと ②作成者による回収と使い捨てアドレスへの送金が通ること ③投票トークンのメタデータ（`/metadata?targetId=…&metadataType=1`）を読めること
- 注意: 締め切るまでの間に誰かが投票すると、回収する量とその人の残高がずれて署名が失敗する。そのときは、もう一度「締め切る」を押す。期限後・締め切り前に送られた票は、集計には入らないが、投票箱には残る

## 追加: Symbol 版 DAO の投票に期限を付ける

- これまで投票は無期限だった。作成画面に「投票期限」（この端末の時刻で入力。空 = 期限なし）を足し、期限を過ぎた投票は画面から投票できなくした。一覧には「◯月◯日 ◯:◯ まで」「終了」のチップを出し、終了後は最終結果として集計を見せる
- 期限は投票の索引メッセージに `end`（UTC のミリ秒）として書く（`buildVoteDoc` の `endsAt`）。期限なしのときは書かない（古い索引・期限なしの索引は今までと同じ形で、期限なしとして読む）。いまより前の日時は `invalid_deadline` で断る
- 判定は `isVoteClosed`（期限ちょうどから終了）。端末の時刻で見る
- **注意**: 期限はこのウォレットの画面での制限で、チェーン上で強制しているわけではない。他のツールから期限後に投票トークンを投票箱へ送ると、その分も集計に入る。チェーン上で締め切るには、期限後の送金を集計から除く（投票箱の履歴の時刻で絞る）などの追加の仕組みが要る
- 変更: `lib/dao/daoCore.ts`・`daoActions.ts`・`pages/dao/DaoGovernance.tsx`・`daoUi.tsx`・`i18n/messages.json`（`dao`、ja・en）・`dev-tests/dao.test.ts`（期限の往復、期限なしの形、過去・不正な期限の拒否、締め切りの境目を追加）
- 確認したこと: 変更したファイルの型の確認（依存パッケージが無い環境のため、モジュールが見つからない旨以外のエラーが無いことだけ）。**`tsc -b`・`dev-tests`・`vite build`・画面での見た目・実ネットワークでの送信は実行していない**

## 追加: Symbol 版 DAO の投票の選択肢を最大 6 つ（A〜F）に増やす

- これまで A〜D の 4 つまでだった選択肢を、A〜F の 6 つまでにした。A・B は必須、C〜F は使わなければ空のまま（間が空いてもよい）。NEM 版の DAO の投票は元から選択肢 2〜10 なので変えていない
- 投票箱（選択肢ごとの受け取り口）を 2 つ足した。DAO のメタデータのキー 8 = 投票箱 E、9 = 投票箱 F（`DAO_KEY.VOTE_E` / `VOTE_F`）。DAO を作るときに A〜F の 6 つを用意する
- すでにある DAO（箱が A〜D だけ）: E・F を使う投票を作るときだけ、最後の「DAO への登録」のアグリゲートに、足りない箱の公開鍵を書き足す（`planVoteIndex`）。4 つまでの投票は今までと同じ。E・F の箱は、この登録が通って DAO を読み直すと使える
- 投票の索引（メッセージ）: 5・6 つ目を使うときだけ `e`・`f` を足す。4 つまでの投票は今までと全く同じ形で、古い索引はそのまま読める
- 集計（`fetchVotes`）: 箱が A〜D だけの DAO でも読めるようにした（これまでは箱が 4 つ揃っていないと集計が 0 になっていた）
- 変更: `lib/dao/daoCore.ts`・`daoActions.ts`・`daoApi.ts`・`pages/dao/DaoGovernance.tsx`・`dev-tests/dao.test.ts`（作成のメタデータ 6 → 8、6 択・飛び飛びの選択肢・7 つ目の拒否・古い DAO への箱の書き足しを追加）
- 確認したこと: 変更したファイルの型の確認（この環境では依存パッケージが無いため、モジュールが見つからない旨以外のエラーが無いことだけ）。**`tsc -b`・`dev-tests`・`vite build`・実ネットワークでの送信は、この環境では実行していない**

## 追加: DAO の会員を 1000 人まで扱えるようにする（配布・回収・投票の作成を 100 件ずつに分けて送る）

- これまで、配布・回収は 100 件、投票の作成は会員 97 人までだった（1 つのアグリゲートに入る内側の取引が 100 件まで、というネットワークの決まり）。宛先・会員を 100 件ずつに分けて、アグリゲートを何回かに分けて送るようにし、1 回の操作で最大 1000 件・1000 人まで扱えるようにした（`MAX_DAO_ITEMS`）
- 配布・回収（ガバナンストークン・ポイント・特典）: `planSendMosaicBatches` / `planRevokeBatches` と `submitDaoBatches`。1 回ずつ独立していて、順に送る
- 投票の作成: 1 回目（索引・モザイク定義・供給量・最初の 97 人）を送って確定を待ち、残りを 100 人ずつ送り、**最後に**索引を DAO のメタデータへ登録する（`submitCreateVote`）。途中で止まった投票は一覧に出ない
- 途中で止まった投票は、「ガバナンス投票」から「続きから再開」できる。まだ投票トークンを受け取っていない会員だけに配る（`planResumeVote`）。再開用の記録は、この端末のブラウザに残る
- 確認画面: 宛先は先頭 20 件＋「ほか N 件」。分けて送る回数、SSS Extension の署名の確認が出る回数、連署が要る回数を表示。送信中は「何回目まで送信したか」を出し、止まったときは「先頭から何件は送信済みか」を出す
- 変更: `lib/dao/daoActions.ts`・`pages/dao/daoUi.tsx`・`DaoMosaics.tsx`・`DaoGovernance.tsx`・`i18n/messages.json`（`dao`、ja・en）・`docs/DAO.md`。新規: `lib/dao/daoBatch.ts`・`dev-tests/dao-batch.test.ts`。`dev-tests/dao.test.ts` の「会員 100 人で拒否」を「1001 人で拒否・100 人は 2 回に分かれる」に変更
- 確認したこと: `dev-tests/dao-batch.test.ts`（126 件）と `dao.test.ts`（54 件）ほか DAO のテストが通る。1000 人の配布・回収・投票が 100 件以内のアグリゲートに分かれ、全員に 1 回ずつ届くこと、再開で受け取り済みの会員に重ねて送らないことを確認。`tsc -b`・`vite build`・`oxlint` も通る。**実ネットワークでの送信、画面での見た目、SSS Extension での複数回の署名は確認していない**
- 注意: 管理者の連署が要る DAO では、配布・回収は分けた回数だけ bonded になり、1 回ごとに連署とハッシュロックが要る。ネットワークの 1 アグリゲートの上限（100）は固定値で書いている

## 変更: NEMのダークの背景をスタート画面と同じ色にする／カードとメニュー上部の緑は元に戻す

- 背景 `#2B262D`・中央の光 `#554C58` を、スタート画面（Symbolと共通）と同じ色にした（`LOOK.nem.dark`、`index.css`）。NEMの緑は、カード（`#2F3A38`）・メニュー上部（`#2D3834`）・ボタン・バー・アクセントで出す
- 直前の変更で薄くしたカードとメニュー上部の色を、元（`#2F3A38` / `#2D3834`）に戻した。画面での見た目は未確認

## 変更: NEMのダークの背景を、Symbol・スタート画面にさらに近づける

- 背景・光・カード・メニュー上部の緑みをさらに薄くした（明るさは同じ）: 背景 `#242928`→`#262928`、光 `#465350`→`#4B5150`、カード `#323836`→`#343736`、メニュー上部 `#2F3735`→`#323635`。アクセント・ボタン・バーの緑は変えていない。画面での見た目は未確認

## 変更: スーパーノードの案内文から「公式ページ」を無くす／NEMのダークの緑をさらに落ち着かせる

- スーパーノードプログラム画面の文言のうち、「公式ページで〜」と案内していた4か所（参加登録の流れ手順1、参加登録の説明、アドレス欄のヒント、「受け付けていないアドレス」エラー）を、「CryptobelieverさんのX」を案内する文に変更（ja/en/ko/ru/zh）。リンク先は `https://x.com/cryptoBeliever_`
- NEMのダーク：明るさはSymbol・スタート画面と同じまま、緑の濃さ（彩度）だけを下げた（背景 `#232A29`→`#242928`、光 `#42544E`→`#465350`、カード `#2F3A38`→`#323836`、メニュー上部 `#2D3834`→`#2F3735`。`theme/kasaneTheme.ts` の `LOOK.nem.dark`、`index.css`）。アクセント・ボタン・バーの緑は変えていない
- NEMのダークの灰色（文字・枠・表の薄い色）が紫がかっていて緑の背景と合っていなかったため、緑がかった灰色にそろえた（`kasaneTheme.ts` の `grey`、NEMのダークのみ）
- 確認したこと: 構文の確認のみ。画面での見た目は確認していない（依存パッケージを取得できない環境のため）

## 変更: NEM のダークの色を、Symbol・スタート画面に近い明るさにそろえる／スーパーノードの案内先を Cryptobeliever さんの X にする

- NEM のダーク（ダークグリーン）は、緑系の色合いはそのままで、画面の中央に広がる「光の当たり」とサイドメニュー上部の緑の彩度を下げ、スタート画面・Symbol のダークと同じ明るさ・濃さに近づけた（`theme/kasaneTheme.ts` の `LOOK.nem.dark`）。背景・カードの色、ボタンやバーのグラデーション、アクセント色は変えていない
  - 光 `#3C5A55` → `#42544E`、メニュー上部 `#2D4340` → `#2D3834`
- スーパーノードプログラム画面の「詳しくは…」リンクを、公式ページ（nem.io/supernode）から Cryptobeliever さんの X（`https://x.com/cryptoBeliever_`）に変更（`lib/nem/supernode.ts` の `SUPERNODE_INFO_URL`、`i18n` の `supernode.read_more`。ja/en/ko/ru/zh）。参加登録・状況確認などの API は従来どおり

## 変更: KASANE ロゴの五重の塔を、どのテーマでも同じ暗い色（`#4F4752`）にする
- これまで塔は六角形から「切り抜いた」形で、背景の色が透けて見えていた（ダークでは暗い色、ほかのテーマでは明るい色や別の色になった）。六角形の上に決まった暗い色（`#4F4752`。真っ黒は違和感があったため、指定された色）で描くようにして、背景に関係なく同じ色になる（`KasaneLogo.tsx` の `KasaneMark`）。タブのロゴ（`index.html` のファビコン）も、塔を同じ色にした。
- ペーパーウォレットの PDF などが使う元の画像（`src/assets/kasane_mark.png`）も、塔の部分を透明から同じ色に塗り直した（六角形の外側は透明のまま）。
- 画像で差し替えたロゴ（カスタムテーマの「ロゴ」）は、その画像のまま。確認したこと: 画面での表示は確認していない（依存パッケージを取得できない環境のため）。

## 追加: カスタムテーマで、ブラウザのタブのロゴと表示名を変えられる
- 共通のカスタムテーマ（設定 > テーマ > カスタムテーマ）の「画像」の欄に「ブラウザのタブ」を追加。タブのロゴ（ファビコン）を画像で、表示名を文字（40文字まで）で決められる。何も設定しなければ、標準の KASANE ロゴと「KASANE Wallet」のまま。
- CSS では、`--kasane-image-tab-icon`（画像。128×128 に収まるよう描き直す）と `--kasane-tab-title`（文字。`:root` にだけ書ける）。CSS の書き出し・読み込み・バックアップにも入る。
- 表示名に使えない文字: 制御文字・向きを変える文字・幅のない文字・`"` `\` `;` `{` `}` `<` `>`・`/*` `*/`（CSS の構造を壊す・見た目を偽れるため）。読み込みでも保存データの読み戻しでも、同じ検証をする。
- タブは「共通のテーマで『カスタム』を選んでいるとき」だけ変わり、開いているプロファイルが自分のテーマを持っていても変わらない（プロファイルだけのテーマの編集画面には、この欄を出さない）。カスタム以外のテーマに切り替えると標準に戻る。
- 変更: `theme/customTheme.ts`（`tabTitle`・`tabIcon`・`normalizeTabTitle`）・`theme/themeDraft.ts`・`theme/tabIdentity.ts`（新規）・`main.tsx`・`SimpleEditor.tsx`・`ImageRows.tsx`・`CssEditor.tsx`・`i18n`（ja・en・zh・ko・ru）。テスト `dev-tests/custom-theme-tab.test.ts`（新規）。
- 確認したこと: `custom-theme-tab`・`custom-theme-backup`・`custom-theme-image`・`custom-theme-one-theme` のテストが通る。`theme/` の変更部分は単体で型チェックが通る。確認していないこと: `npm run build`・`tsc -b`・`custom-theme`・`custom-theme-store` のテスト（依存パッケージを取得できない環境のため）、画面での表示。

## 変更: NEM の DAO のポイント・特典を、DAO のネームスペースの子ネームスペースの下に作る
- ポイント・特典は、DAO のネームスペース（例 `abc`）の子ネームスペース（例 `abc.coffee`）の中に作る（特典 `abc.coffee:reward`・ポイント `abc.coffee:point`）。これまでは管理者が自分のネームスペースの下に作っていた。
- 作成者は DAO アカウントになる。NIS1 の転送不可は「作成者との間でしか動かせない」ので、ポイントの戻り先と特典の渡し元も DAO アカウントになり、配布・特典を渡すは、管理者が DAO の名前で（マルチシグ経由で）送る。連署者が複数のときは、ほかの管理者の連署で確定する。
- 作成は「DAO への入金（足りない分）→ 子ネームスペースの登録 → モザイクの作成」を、確定を待ちながら進める。途中で止まっても同じ入力で再開できる。
- 変更: `tx.ts`（`signNemMultisigWrapped` に `namespace`+`parentName`・`mosaic`・`mosaicTransfer`）、`multisigApi.ts`＋`NemMultisigTop.tsx`（署名待ちに子ネームスペース・モザイクの作成・モザイクの送金の中身を出す。モザイクの送金は「1 XEM」と誤表示されないように別の種類にした）、`daoCore.ts`・`dao.ts`・`NemDaoItems.tsx`、`messages.json`（`nemdao`・`nemmultisig`、ja・en）、`docs/NEM_DAO.md`。新規: `dev-tests/nem-dao-items.test.ts`。
- 発行量の変更: 「ポイント・特典」タブの「発行量を変える」から、DAO の名前で増やす・減らせる（減らせるのは DAO アカウントが持つ分まで）。`tx.ts` に `mosaicSupply`、`multisigApi.ts` の署名待ちに発行量の変更の表示を追加。
- 注意: 以前の形で作ったポイント・特典は、DAO のものとして出なくなる。
- 確認したこと: `tsc -b` が通る。`nem-dao`・`nem-dao-items`・`nem-dao-key`・`nem-dao-namespace`・`nem-multisig-harvest`・`nem-namespace-renew`・`nem-mosaic-edit` のテストが通る。確認していないこと: 実際の NEM のノードでの動作（子ネームスペースとモザイクをマルチシグ経由で作る・DAO の名前での送金・複数の連署者）、`npm run build`。

## 追加: NEM でも DAO（マルチシグ + ガバナンストークン + ポイント・特典 + 投票）
- サービスの「DAO」が NEM でも開く（`/dao`・`/dao/create`・`/dao/view` を、チェーンで Symbol 版と NEM 版に切り替える）。秘密鍵のプロファイルだけ（途中で DAO アカウントの鍵も使うため、SSS Extension には出さない）。
- 作成: DAO 用の新しいアカウントへ入金 → ルートネームスペース（100 XEM）→ ガバナンストークン `<ネームスペース>:gov`（1,000,000、可分性 0）→ 全量を管理者へ → DAO をマルチシグ化（管理者が連署者、承認は全員）。1 手順ごとに確定を待ち、途中で止まっても同じ名前で再開できる（DAO アカウントの鍵は、管理者の秘密鍵とネームスペース名から導く）。
- 会員（管理者が送った相手の一覧）とトークンの配布、ガバナンス投票（既存の NEM 投票に、種類とトークンを入れた状態で開く）、ポイント・特典（管理者が自分のネームスペースの下に作る転送不可のモザイク）、特典の交換（会員が管理者へポイントを送って申請 → 管理者が確認して特典を渡す 2 段階）。
- NIS1 に無いもの（メタデータ・回収可能なモザイク・アグリゲート）は使わない。強制回収と、交換の同時成立はできない。くわしくは `docs/NEM_DAO.md`。
- 変更: `router.tsx`・`ServiceHub.tsx`・`messages.json`（`nemdao`・`service.nemdao_desc`、ja・en）・`NemVotingCreate.tsx`（`?type=…&mosaic=…` を初期値にする）。新規: `lib/nem/daoCore.ts`・`lib/nem/dao.ts`・`pages/nem/NemDao*.tsx`・`dev-tests/nem-dao.test.ts`・`dev-tests/nem-dao-key.test.ts`。
- 確認したこと: 通信しない部分（`daoCore.ts`）のテスト 71 件が通る。確認していないこと: `npm run build`・`tsc -b`（依存パッケージの入っていない環境で書いたため）、`nem-dao-key.test.ts`、実際の NEM のノードでの動作（作成・配布・投票・交換のどれも）。型は、依存を使わない範囲だけ手元で確かめた。

## 削除: IDE（別アプリとして切り出すため）
- IDE（コードを書いてファイルとして置き、ウォレットのアカウントで動かす機能）を、KASANE Wallet から取り除いた。IDE は別アプリとして作り直す。
- 削除: `src/lib/ide/*`、`src/pages/ide/*`、`dev-tests/ide-project.test.ts`、`messages.json` の `ide.*`・`home.nav_ide`・`service.ide_desc`（ja・en）、`FEATURES.md` の IDE の節。
- 変更: `router.tsx`（`/ide` のルートと import）、`ServiceHub.tsx`（IDE のタイル）、`NavigationDrawer.tsx`（「サービス」の強調に使う `/ide`）、`vite.config.ts`（`--mode ide`・`dist-ide/`・`VITE_KASANE_IDE`・IDE 用の開発サーバー CSP を削除）、`vite-csp.ts`（`ide` オプション＝ゆるめた CSP と `frame-src blob:` を削除。CSP は常にハッシュ方式）、`package.json`（`build:ide` / `dev:ide`）、`.gitignore`（`dist-ide/`）。
- 変わらないもの: コンソール（`/console`）と、それが使う `lib/console/*`・`ConsoleSignDialog`。依存パッケージの追加・削除は無い（`acorn`・`sucrase` はコンソールが使う）。
- 注意: 下の変更履歴にある IDE の項目は、当時の記録としてそのまま残してある（機能はもう無い）。

## 追加: 署名待ち（bonded）への連署を SSS Extension でもできるようにする
- 「マルチシグ」の署名待ちの「署名する」が、SSS のプロファイルでも使える（これで、DAO の管理者が複数のときの連署も SSS でできる）。
- 仕組み: SSS Extension には、アグリゲートのバイト列を渡す必要がある。ノードは署名待ちを JSON でしか返さないので、JSON から組み立て直す（新規 `lib/symbol/partialPayload.ts`）。対応する種類は、送金・マルチシグの変更・アカウント/モザイク/ネームスペースのメタデータ・モザイクの定義/増減/回収。
- 安全のための検算: ① 組み立てた内側のトランザクションのハッシュが、JSON の `transactionsHash` と同じ。② 組み立てたアグリゲート全体のハッシュが、ノードが言うハッシュ（連署する対象）と同じ。どちらかが違えば、拡張に頼まずに止める（署名しない）。対応していない種類を含むときも止め、「秘密鍵で開くプロファイルで連署してください」と出す（`multisig.cosign_sss_unsupported` / `multisig.cosign_sss_unverified`、ja・en）。
- 拡張に連署を頼む `cosignWithSss`（`lib/sss.ts`、`window.SSS.requestSignCosignatureTransaction`）。返ってきた連署は、こちらのハッシュに対する本人の署名かを検算してから受け取る（署名者・対象のハッシュが違えば受け取らない）。`multisigApi.ts` の `cosignPartialWith` が、秘密鍵があれば従来どおり、なければ SSS で連署し、ノードに送る。
- テスト: `dev-tests/partial-payload.test.ts`（30件）… 8種類すべてで、JSON から組み立て直したものが元のバイト列と一致すること、金額・宛先・メッセージ・期限・手数料のどれが違っても止まること、対応外の種類・壊れた JSON を止めること。`dev-tests/multisig-sss.test.ts`（27件）… 偽の `window.SSS` とノードで、連署が秘密鍵のものと同じになること、別の鍵の署名・違うハッシュ・壊れた返答・拒否・別アカウントでは送らないこと、ノードの内容が合わないときは拡張に頼まないこと。検算を外すとテストが落ちることも確認した。
- 確認していないこと: 実際の SSS Extension での動作。特に、(1) 拡張が `requestSignCosignatureTransaction` で返す値の形（`signature` を 16 進で返す前提。違えば「bad_response」で止まるだけで、誤った署名は送らない）、(2) ノードが返す JSON の形（テストは、この版のコードが読んでいる形に合わせて手で作ったもの。違えば、ハッシュが合わず止まるだけ）、(3) 画面の表示・操作。

## 取り込み: IDE（KASANE-Wallet-sss-network-follow-ide-devfix.zip）
- IDE 入りの版（`lib/ide/`・`pages/ide/`・`dev-tests/ide-project.test.ts`、`vite.config.ts`・`vite-csp.ts`・`package.json` の `build:ide` / `dev:ide`、`router.tsx`・`ServiceHub.tsx`・`NavigationDrawer.tsx`・`messages.json`・`FEATURES.md`）を、DAO と SSS の対応の入った版に取り込んだ。IDE 側の変更は、そのまま残した（IDE の項目は下の変更履歴のとおり）。
- 両方が触ったのは `router.tsx`・`ServiceHub.tsx`・`messages.json`・`CHANGELOG.md` の4つ。`ServiceHub.tsx` は、DAO のタイルと IDE のタイルを両方出す（SSS のプロファイルにも両方）。`messages.json` は、`dao` と `ide` の両方を残した。
- 確認したこと: `tsc -b`、通常の `vite build`、IDE 入りの `vite build --mode ide` が通る。IDE のテスト（176件）、DAO（47件）、SSS（34 + 14件）、マルチシグ × SSS（27件）、署名待ちの組み立て（30件）が通る。`dev-tests` の全 110 ファイルを実行し、`links`・`mijin-network`・`mnemonic-qr`・`transaction-uri` の4つは、取り込み前の版でも同じように失敗する（取り込みとは無関係）。`official-profile` は 1分ほどかかるが通る。

## 追加: マルチシグの送金・設定変更を SSS Extension でも出せるようにする
- 「マルチシグ」の画面（`/multisig`）と、「マルチシグの設定変更」（`/multisig/convert`、DAO 設定の入口）、「マルチシグからの送金」（`/multisig/send`）を、SSS のプロファイルにも開く。署名は拡張で行う。
- `lib/symbol/multisigApi.ts` に `signMultisigWith`・`signHashLockWith` を追加し、`submitMultisig` が `keyless` を受け取る（アグリゲートとハッシュロックの署名を、秘密鍵か SSS で）。2つの画面は、SSS のとき `keyless: { kind: 'sss' }` を渡す。
- 確認画面（`ConfirmScreen`）が SSS のエラー（拒否・アカウント違い・ネットワーク違いなど）を、利用者向けの文言で出す。DAO 側の個別の処理は、これに合わせて外した。
- 署名待ちへの連署は、このあとの項目で SSS でも使えるようにした。
- テスト: `dev-tests/multisig-sss.test.ts`（15件、全件通る）。偽の `window.SSS` で、送金・設定変更の complete / bonded とハッシュロックが、秘密鍵で署名したものと**バイト単位で同じ**になること、秘密鍵があれば拡張を使わないこと、別アカウントなら署名を頼まずに止まること。署名の中身を変えるように壊すとテストが落ちることも確認した。`dao`（47）・`sss`（34）・`sss-follow`（14）も通る。`tsc -b`・`vite build` も通る。
- 確認していないこと: 実際の SSS Extension での動作（特に、設定変更や DAO のアグリゲートを拡張が表示・署名できるか）、画面の表示・操作。

## 追加: DAO を SSS Extension のプロファイルでも使えるようにする
- サービスに DAO のタイルを出し、`/dao`・`/dao/create`・`/dao/view` を SSS のプロファイルにも開く（閲覧用 / Ledger は、これまでどおり不可）。
- 署名と送信を、秘密鍵のほか SSS Extension でもできるようにした（`lib/dao/daoTx.ts` の `signDaoWith`、`submitDao` の `keyless`）。ハッシュロックの署名も同じ。確認画面（`daoUi.tsx`）と投票の作成（`DaoGovernance.tsx`）は、SSS のとき `keyless: { kind: 'sss' }` を渡す。SSS のエラーは、確認画面に利用者向けの文言で出す。
- DAO の作成の連署（作ったばかりのアカウント）は、SSS の署名が入ったあとで付ける（`addTempCosignatures`）。署名の前に付けると、1回目と2回目で中身が変わり、送らずに止まるため。
- 「DAO 設定」の管理者の追加・削除は、「マルチシグの設定変更」の画面へ移る。その画面も SSS で使えるようにした（次の項目）。
- テスト: `dev-tests/dao.test.ts` に、偽の `window.SSS` で署名する確認を追加（47件、全件通る）。DAO の作成（連署つき）・bonded・complete のどれも、秘密鍵で署名したものと**署名も連署もバイト単位で同じ**になること、署名・連署が検証できること、別のアカウントが選ばれていたら署名を頼まずに止まること、秘密鍵があるときは拡張を使わないこと。連署を署名の前に付けるように壊すとテストが落ちることも確認した。`sss.test.ts`（34件）・`sss-follow.test.ts`（14件）も通る。`tsc -b` と `vite build` も通る。
- 確認していないこと: 実際の SSS Extension での動作。拡張が、DAO のトランザクションの種類（モザイクの回収・メタデータ・マルチシグの変更など）を含むアグリゲートを表示・署名できるか、1回の操作で出る複数回の署名依頼の使い勝手。画面の表示・操作。

## 追加: DAO 機能を取り込み（KASANE-Wallet-DAO.zip を、SSS のネットワーク追従の版にマージ）
- 「サービス」→「DAO」（Symbol・秘密鍵のプロファイルのみ）を追加。中身は `docs/DAO.md` のとおり（`lib/dao/`・`pages/dao/`・`dev-tests/dao.test.ts`）。
- 既存ファイルの変更は3か所だけ: `router.tsx`（/dao・/dao/create・/dao/view）、`pages/service/ServiceHub.tsx`（DAO のタイル）、`i18n/messages.json`（日本語・英語に `dao` 一式、`home.nav_dao`、`service.dao_desc`）。ko・ru・zh には DAO の文言は無い（元のまま）。
- SSS 側の変更（ネットワーク追従・署名時のネットワーク確認・自動更新・投票の変更など）は、そのまま残した。
- 確認したこと: `tsc -b` と `vite build` が通る。`dev-tests/dao.test.ts`（38件）・`sss.test.ts`（34件）・`sss-follow.test.ts`（14件）が通る。
- 確認していないこと: 画面の表示・操作、実際のノードでの DAO 操作。DAO 側の元の zip は、これらより古い版から分かれていたため、DAO 以外の差分は取り込んでいない。
## 追加: IDE（IDE 入りの別ビルドだけ）— エディタ・ファイル・実行・ビルドしたアプリの実行
- **通常版には入れない**。`npm run build:ide`（`vite --mode ide`）が出す `dist-ide/` にだけ、「サービス > IDE」（`/ide`）が入る。通常の `npm run build` は、`VITE_KASANE_IDE` が `'false'` に固定され、IDE のコード・タイル・ルートが入らず、CSP も今までどおり。
- IDE 入りのビルドは、アプリを blob: の iframe で動かすため、CSP をゆるめる（`script-src` に `'unsafe-inline' 'unsafe-eval' blob:`、`frame-src blob:`。ハッシュなし）。開発・テスト用で、画面に警告を出す（メインネットでは強い警告）。
- できること: エディタ（色づけ・行番号・タブ）、ファイルツリー、IndexedDB への自動保存、ファイル・zip の取り込みと zip での書き出し、`.js` / `.ts` の実行（コンソールと同じインタープリタ・同じ守り。毎回まっさらな環境）。
- **ビルドしたアプリを動かす**: 単一HTMLのアプリを、sandbox 付きの iframe（`allow-same-origin` なし）で動かす。アプリは鍵に触れず、`window.kasane.getInfo()` と `kasane.signTransaction(payloadHex)` でウォレットに頼む。署名は、コンソールと同じ確認ダイアログ・パスワードを通る。
- アプリが**通信してよい宛先を、ブラウザの側で絞る**（既定は、いまのノードだけ。アプリの先頭に CSP の `connect-src` の meta を足す）。アプリを**単体のHTMLで書き出す**ボタン。通信の宛先の設定は、アプリごとに覚える（「絞らない」だけは覚えず、次は必ずノードだけに戻る）。
- 括弧・引用符の自動入力、空の対の Backspace、Ctrl / ⌘ + / でコメントの付け外し（キーボードから打つときだけ）。
- 修正: 開発サーバー（`npm run dev` / `dev:ide`）が、「Could not load …/src/shims/crypto-stub.ts」で起動に失敗していたのを直した（`vite.config.ts` のスタブの alias を、ルート相対の `/src/shims/…` から絶対パスにした。本番ビルドには影響しない）。`dev:ide` では、開発用 CSP を IDE 用に差し替える。
- 検索・置換（Ctrl / ⌘ + F。正規表現・単語だけ・大文字小文字。見つけた場所を塗る。プロジェクト全体の検索）。
- 追加: `src/lib/ide/*`、`src/pages/ide/*`、`dev-tests/ide-project.test.ts`。変更: `vite.config.ts`、`vite-csp.ts`、`package.json`（`build:ide` `dev:ide`）、`.gitignore`、`router.tsx`、`ServiceHub.tsx`、`NavigationDrawer.tsx`、`i18n/messages.json`。依存パッケージの追加は無い。

## 修正: 「SSS Extension が返した署名が…合いませんでした」のとき、再読み込みを案内する（前回の対応の取りこぼし）
- 前回の「署名時のネットワーク食い違い」の確認は、`window.SSS` が報告するネットワークだけを見ていた。ページの `window.SSS` が古いままだと、確認をすり抜け、SSS が実際のネットワークで署名してくる（ジェネレーションハッシュが違うので、署名が合わない）。そのため、画面には「署名が合いませんでした」だけが出て、再読み込みの案内が出なかった。
- 修正（`lib/sss.ts` の `signWithSss`）:
  - 返ってきた署名つきトランザクションの中のネットワークを読み、メインネット／テストネットのどちらかで、こちらの想定と違えば、ネットワークの食い違い（`network_mismatch`）として止め、再読み込みの案内を出す。
  - 署名が合わなかったとき（`signature_mismatch`）も、原因が SSS とページのずれのことがあるので、「SSS が返した署名が合わなかったため送信しませんでした。表示がずれていることがあるので、再読み込みしてください」と［再読み込み］を出す。画面のエラー表示は、これまでどおり。
- 文言: `sss.sign_signature_mismatch`（新規。ja・en・zh・ko・ru）。
- テスト: `dev-tests/sss.test.ts` に、別ネットワークで署名してきたときの停止とイベント、ネットワークが合っているときの通過、署名不一致でのイベントを追加。
- 確認していないこと: 依存パッケージが無く、テスト・`tsc -b`・`vite build`・実際の SSS Extension での動作は未実行。

## 修正: SSS でネットワークを切り替えると、プロファイルが新しく作られてしまう
- 原因: SSS でネットワークを切り替えると、`window.SSS` のアカウントが別のネットワークのもの（別の公開鍵）に変わり、「プロファイルに無い新しいアカウント」として検出されて、追加（「確認せず自動で追加」がオンなら確認なしで追加）されていた。また、公開鍵とネットワークが別々のタイミングで変わる途中の値も、新しいアカウントとして拾われうる。
- 修正（`components/SssLinkWatcher.tsx`）: SSS のネットワークが切り替わったときのアカウントは、プロファイルを作らず、聞きもしない。値が落ち着いて 1.5 秒たってから確かめるので、切り替えの途中の値は数えない。同じネットワークの中でアカウントを切り替えたときの追加・確認は、これまでどおり。
- 注意: 切り替えた先のネットワークのアカウントのプロファイルが無いときは、そのアカウントでは署名できない（アカウント違いになる）。「SSS のアカウントを追加」から足すか、再読み込みのあとに出る追加の案内を使う。

## 追加: 署名のとき SSS とネットワークが違っていたら、再読み込みを促す
- 署名の直前、SSS のネットワークとアプリのネットワークが違っていたら、署名せずに止め、画面上部に「署名を止めた：SSS Extension と KASANE のネットワークが違います。再読み込みしてください」と［再読み込み］ボタンを出す（`lib/sss.ts` の `signWithSss` が `SSS_NETWORK_MISMATCH_EVENT` を出し、`SssLinkWatcher` が受ける。署名する全画面で共通）。各画面の `error_network_mismatch` の文言も「再読み込みしてから、もう一度」に変更。
- 文言: `sss.sign_network_mismatch`（新規）、`sss.error_network_mismatch`（変更）。ja・en・zh・ko・ru。
- テスト: `dev-tests/sss.test.ts` に、ネットワーク違いのときにイベントが出ること・イベントを出せない環境でも同じエラーになることを追加。
- 確認していないこと: 依存パッケージが無く、`dev-tests/sss.test.ts`・`tsc -b`・`vite build`・画面表示・実際の SSS Extension での動作は未実行。

## 変更: SSS Extension とネットワークが食い違ったら、SSS に合わせて自動で切り替える（SSS のプロファイル以外でも）
- これまでは、使っているのが **SSS のプロファイル**のときだけ、アプリが SSS のネットワークに追従していた。ニーモニックなど**ほかのプロファイル**でも、SSS のネットワークが「分かった（ページを開いた・SSS の連携が済んだ）」「切り替わった」そのときに、食い違っていればアプリを SSS に合わせる。切り替えたら、上に「SSS のネットワークに合わせて、◯◯ に切り替えました」と知らせる（6秒）。
- **そのあとで手動で切り替えた分は戻さない**（SSS が変わらない限り）。SSS を入れているだけでネットワークを選べなくなるのを避けるため。SSS のプロファイルは、これまでどおり常に SSS に合わせる。
- **合わせないもの**: 閲覧用プロファイル（登録したアドレスのネットワークが決まっている）、NEM（Symbol 以外のチェーン）、mijin v2（SSS では表せないネットワーク）。
- 判定は `lib/sssFollow.ts`（副作用なしの関数 `sssFollow`）に切り出し。`components/SssLinkWatcher.tsx` がそれを使う。
- 文言: `sss.network_followed`（ja・en・zh・ko・ru）。
- テスト: `dev-tests/sss-follow.test.ts`（14件、全件通る）。「SSS が変わっていなくても戻す」ように壊すとテストが落ちることも確認した。
- 確認していないこと: 依存パッケージが無いため `tsc -b`・`vite build`・画面表示・実際の SSS Extension との動作は未実行。**SSS の画面でネットワークを切り替えたとき `window.SSS`（`activeNetworkType`）が再読み込みなしで更新されるかは、拡張側の実装による**（更新されない版では、SSS 側を切り替えてもページを再読み込みするまで検知できない）。

## 追加: 開いている画面が、変更を受け取って自動で読み直す（リアルタイム更新を全画面に）
- 共通フック `hooks/useLiveRefresh.ts`。①アクティブなアカウントの取引をノードから受け取ったとき（`LiveUpdates` が `liveTick` を進める）に1回、②`pollMs` を指定した画面は一定間隔でも、静かに読み直す。画面が隠れているあいだはタイマーでは読まない。2つの読み直しは重ならない。
- **静かな読み直し**: 読み込み中の表示（スピナー・「読み込み中」）に戻さず、失敗しても今の表示を残す（エラー画面にしない）。入力中のフォームや選択は触らない。
- 自分の取引で読み直す画面（Symbol）: モザイク一覧、ネームスペース一覧、ネームスペースのエイリアス、マルチシグ（管理・ツリー）、アカウント（残高・インポータンス・状態・メタデータ・制限）、メタデータ、アカウント制限、ハーベスト設定・ハーベストしたブロック、NFT（増えたモザイクの画像だけ調べ、手放したものは消す）。
- 自分の取引で読み直す画面（NEM）: モザイク一覧、ネームスペース一覧、マルチシグ、ハーベスト・ハーベストしたブロック、履歴、NEMonster。
- **ほかの人が起こす変更**は、自分のアドレスの知らせには出てこないので、一定間隔で確かめる: 投票の詳細（30 秒ごとに票を数え直す、終了後は止める）、投票の一覧（60 秒ごとに先頭ページを見て新しい投票を足す）、ハーベストしたブロック（60 秒ごと）、アポスティーユのエクスプローラー（60 秒ごとに新しい公証を足す）。ネットワーク統計は従来どおり定期的に更新。
- 追加の読み込みを増やさないため、一覧系の画面は、すでに開いている画面だけが対象。

## 追加: 投票に「モザイク保有者による投票」を追加（5つ目の集計方法、NEM・Symbol 共通）
- 指定したモザイクを**持っているアカウントだけ**が投票できる集計方法（種類の値 `POLL_TYPE_MOSAIC_HOLDER = 4`。NEM と Symbol で同じ値・同じ形）。保有量は票の重みにせず、**1アカウント1票**。「モザイク保有量で重み付け」（種類 3）とは別の種類で、そちらは変えていない。
- **作成者が、対象にできるモザイクの条件を選ぶ**（作成画面のラジオ、既定は「移転できないモザイクのみ」）:
  - 「移転できないモザイクのみ」: 第三者に移せない設定（NEM は `transferable: false`、Symbol は `flags & 2 == 0`）のモザイクだけを指定できる。移転できるモザイク（XEM・XYM を含む）を指定すると作成できない（`mosaic_transferable`）。モザイクを渡せるのは作成者だけなので、「移すだけで票を増やす」ことができない。
  - 「移転できるモザイクでもよい」: 移転できるモザイクも指定できる。その場合は、量が少なくても投票できるため、モザイクを細かく分けて別のアカウントへ送るだけで票を増やせる、という警告を作成画面に出す。
- 投票には `formData` に `mosaicId` と `nonTransferableOnly`（true/false）を書く。**書いていない・真偽値でない保有者の投票は読まない**（`poll_invalid`。書き忘れを「許す」とは読まない）。ほかの種類は `nonTransferableOnly` を書かず、書いてあっても無視する。
- 数え方: 投票が終わった時点で指定のモザイクを持っているアカウントの票だけを数える（「重み付け」と同じく、終了時点の保有量を、いまの量から終了後の送金を巻き戻して求める。`lib/votingHoldings.ts` を共通で使用）。持っていないアカウントの票は無効（`excludedVoters`）。途中は今の保有量による暫定の結果。保有量を読めなかったときは 0 とみなさず、集計を失敗にする。
- **「移転できないモザイクのみ」の投票は、数えるたびにモザイクの設定を読み直す**（NEM は作成者がモザイクを定義し直せるため）。移転できる設定だったときは条件を満たさないので、**票を1つも数えず**、詳細画面に理由を出す（`mosaicRuleBroken`）。設定を読めなかったときは、どちらとも決めずに集計を失敗にする（やり直せる）。「移転できるモザイクでもよい」の投票は、この確認をしない。
- 詳細画面: 条件のバッジ（「移転不可のモザイクのみ」「移転可のモザイクも対象」）、対象のモザイク、自分が持っていないときの警告、終了時点で持っていない票の件数、自分の票が無効なときの警告。一覧のバッジは種類の名前。
- 文言: `symbolvoting.type_holder_*` / `counting_holder` / `holder_*`（21項目）と、NEM 用の `nemvoting.holder_note`（ja・en・zh・ko・ru）。作成画面の選択は `pages/voting/HolderRulePicker.tsx`（NEM・Symbol 共通）。
- 変更したファイル: `lib/nem/voting.ts`・`lib/symbol/voting.ts`・`lib/symbol/votingApi.ts`（種類・読み取りと検証・作成メッセージ・集計・`fetchNemMosaicTransferable` / `fetchMosaicTransferable`）、`lib/votingHoldings.ts`（`emptyTally`）、`pages/nem/NemVotingCreate.tsx`・`NemVotingDetail.tsx`、`pages/voting/SymbolVotingCreate.tsx`・`SymbolVotingDetail.tsx`・`votingText.ts`・`HolderRulePicker.tsx`、`i18n/*.json`。
- 既存テストの修正: `dev-tests/nem-voting-mosaic.test.ts` が「種類 4 は未対応」の例に 4 を使っていたため、5 に変えた（意図は同じ。4 が実在する種類になったため）。
- テスト: `dev-tests/nem-voting-holder.test.ts`（50件）、`dev-tests/symbol-voting-holder.test.ts`（48件）、`dev-tests/voting-holdings.test.ts`（22件。`emptyTally` を追加）。既存の投票テスト（`nem-voting-mosaic` 68・`nem-voting-flow` 65・`nem-voting-address` 8400・`symbol-voting` 2040・`symbol-voting-mosaic-api` 28）も全件通る。
- 確認したこと: 上のテストと `tsc -b`、`vite build` が通る。実装を壊すとテストが落ちることも確認した（移転可否の確認を飛ばす／フラグのビットを取り違える／書き忘れを「許す」と読む／持っていない人を外さない／量で重み付けする／未確認のモザイクを通す、の8通り）。
- 確認していないこと: 画面の表示・操作（ブラウザでの目視）、実際の NEM／Symbol ノードでの動作（ノードの応答は既存コードの扱いに合わせた模擬）。公式の NEM Wallet はこの種類を表示・集計できない。
- 注意（仕様上の限界）: 「移転できないモザイクのみ」でも、持っている人を決めるのはモザイクの作成者。作成者が多くのアカウントに渡せば票は増える。条件が保証するのは、**持っている人が自分で増やせない**ことだけ。

## 追加: NEM の投票に「モザイク保有量で重み付け」を追加（4つ目の集計方法）
- NEM の投票の作成画面に、集計方法として「モザイク保有量で重み付け」を追加（Symbol にすでにある同じ種類を NEM にも）。重み付けに使うモザイクを `namespace:name` で入力すると、入力が止まって 0.5 秒後にチェーンで確かめ、「（可分性 n）」を出す。「XEMを指定」ボタンと、`xem` だけの入力にも対応。
- **計算式は「重要度で重み付け」と同じ**（`poiResults` をそのまま使い、重要度のかわりに保有量を渡す）。複数選択のときは、保有量を選んだ数で割って配る。
- 詳細画面に、重み付けのモザイクを表示。自分がそのモザイクを持っていないときは「重みが0で結果に影響しない」と警告する。終了した投票は現在の保有量で数えるので、その注記（Symbol と共通の `symbolvoting.approximate_mosaic_note`）を出す。
- 保有量が1アカウントでも読めなかったときは、0 とみなさずに集計を失敗にする（再試行できる）。
- 作成画面に注意書き（`nemvoting.mosaic_note`）: 公式の NEM Wallet は対応していない／保有量は集計時点の値なので、投票後にモザイクを別の投票済みアカウントへ移すと二重に数えられうる。
- 投票一覧・詳細のバッジ（`pollTypeLabelKey`）、集計の説明文、「終了時点を調べられなかった」注記は、Symbol と共通の `symbolvoting.type_mosaic_*` / `counting_mosaic` / `approximate_mosaic_note` を使う。NEM 専用の文言は `nemvoting.mosaic_*`（8項目。ja・en・zh・ko・ru）。
- 変更したファイル: `lib/nem/voting.ts`（`POLL_TYPE_MOSAIC = 3`、`isNemMosaicId`、`fetchNemMosaicHoldings`、`resolveNemMosaicInput`、読み取り・検証・作成メッセージ・集計）、`lib/nem/api.ts`（`fetchNamespaceMosaicInfos` を export しただけ）、`pages/nem/NemVotingCreate.tsx`、`pages/nem/NemVotingDetail.tsx`、`pages/voting/votingText.ts`、`i18n/*.json`。
- テスト: `dev-tests/nem-voting-mosaic.test.ts`（53件、全件通る）。
- 確認したこと: 上のテストは、依存パッケージが無いため、`voting.ts` と `api.ts` のモザイク定義の部分は実物のまま、暗号・通信だけを最小の代用品に替えて実行した（keccak-256 は既知のテストベクタと一致を確認）。計算の分岐を外す・取得失敗を 0 にする、という壊し方をするとテストが落ちることも確認した。`tsc` は、型定義が無い状態で変更前後のエラーを比べ、変更で増えた実際の型エラーが無いことを確認した（増えたのは MUI の型が無いための暗黙の any 1件のみ）。
- 確認していないこと: `vite build`、画面の表示、実際の NEM ノードでの動作（`/account/mosaic/owned` と `/namespace/mosaic/definition/page` の応答は、既存コードの扱いに合わせた模擬）。既存の `dev-tests/nem-voting-address.test.ts`・`nem-voting-flow.test.ts` は、CryptoJS・署名用の SDK が無く、実行していない（変更は既存の種類の処理を変えていない）。

## 追加: コンソールで .js / .ts のファイルを読み込む・保存する、エラーを詳しく出す
- 「ファイルを開く」（`.js` `.mjs` `.cjs` `.ts` `.mts` `.cts` `.txt`、UTF-8、512 KB まで）で、ファイルの中身を入力欄に入れる。**自動では動かさない**。内容を読んでから「実行」（新しく足したボタン）を押す。署名・暗号化・復号の確認は、これまでと同じ。Symbol / NEM どちらでも、今のチェーンの facade・SDK・アカウントで動く。拡張子から、実行する言語（JavaScript / TypeScript）も切り替える（`.txt` は今のまま）。入力欄に書きかけがあるときは、後ろに足す。
- 「コードを保存」で、入力欄のコード（空なら直前に実行したコード）を `kasane-console-日付-時刻.js` / `.ts` としてダウンロードする。
- 読み込めないファイルは、理由を出力に「>」（赤）で出す: 対応しない拡張子 / ブロックの無い Markdown / 大きすぎる（上限つき。中身は読まずに断る）/ 空 / バイナリ / `.d.ts` / JSX・TSX / 読み込み失敗。UTF-8 でなさそうなとき（読めない文字がある）は警告。
- エラー表示を詳しくした（`lib/console/scriptFile.ts` の `describeConsoleError`）: 構文エラーは「種類: メッセージ (行:桁)」に、その行の中身と桁の位置（`^`）を添える。ファイルを読み込んだときは `at ファイル名:行:桁` も出す。実行時のエラーは「種類: メッセージ (行)」（ファイルなら `at ファイル名:行`）。`require` / `module` / `process` など Node.js 用の書き方で落ちたときは、import 文か渡された変数を使うよう、ヒントを添える。
- Obsidian のノート（`.md` / `.markdown`）も開ける。ノートの中の ```js / ```javascript / ```ts / ```typescript（`mjs` `cjs` `mts` `cts` も）のコードブロックだけを取り出して、入力欄に入れる。1つならそのまま、複数あるときは「読み込むコードブロックを選ぶ」ダイアログで選ぶ（複数選ぶと、空行をはさんで順につなぐ。js と ts が混ざるときは TypeScript モード）。`~~~` の柵、`>` の中（callout）や箇条書きの中のブロック、` ```ts title="send.ts" ` のような info も扱う。json・bash・言語なし・空のブロックは対象外。実行はこれまでどおり、自分で「実行」を押したときだけ。
- ノートの全文を入力欄に貼り付けたときも、同じように取り出せる。貼り付けた内容に js / ts のコードブロックがあると、勝手に変えずに「ノートとして読み込みますか？」と確認する（「コードブロックを取り出す」→ 1つならそのまま入力欄へ、複数ならブロック選択へ / 「そのまま貼る」→ 貼ろうとした位置に、内容をそのまま入れる / 「キャンセル」）。ふつうのコードや、js / ts のブロックが無い Markdown の貼り付けは、これまでどおり確認なしで貼れる。エラーの行番号は、貼り付けたノートの行に合う（`at 貼り付けたノート #2:…`）。既知の限り: ふつうのコードの中で、行の先頭に ```js と書いた行があると（テンプレート文字列の中など）確認が出る。そのときは「そのまま貼る」を選ぶ。
- Markdown のブロックでエラーが出たときの行番号は、**ノートの行**に合わせる（`at ノート.md #2:12:5` のように、ブロック番号つき。複数つなぎのときは、つないだコードの中の行）。
- 文言: `console.file_*` / `save_*` / `hint_node` / `help_file_*`（ja・en・zh・ko・ru）。ヘルプに「ファイル」の項目を追加。
- テスト: `dev-tests/console-script-file.test.ts`（拡張子の判定・読み込みの検査・保存名・エラーの整形・`.ts` ファイルがそのまま動くこと・Markdown のコードブロックの取り出しと行番号・貼り付けの判定。86件、全件通る）。既存の `console-interpreter` `console-samples-ts` `console-sample-comments` `console-net-policy` `console-data-sign` も通る。
- 確認していないこと: 依存パッケージ（react・MUI・zustand など）が無く、`tsc -b`・`vite build`・画面の表示・実際にファイルを選んで動かす操作は未実行。`ConsolePage.tsx` は、react / MUI の型が無いため、追加した部分に型の誤りが出ないかだけを（`strict` なしの本番と同じ設定で）確認した。`console-ts.test.ts` は、元の zip のままでも `zustand` が無くて動かせなかった。

## 削除: 設定の「スタート画面のテーマ（共通）」
- 設定のカード・ダイアログ（`SettingsTop.tsx`）と、文言 `settings.theme_start_screen_title` / `_hint`（ja・en・zh・ko・ru）を削除。
- 共通のテーマ自体（`themeMode` / `customThemeId`）は残す。タイトル画面・プロファイル選択画面のテーマボタンから変えられ、「このプロファイルのテーマ」の「共通に合わせる」もこれを使う。
- 確認していないこと: 依存パッケージが無いため `tsc -b`・`vite build`・画面表示は未実行。

## 追加: AIコーディングツールの内蔵ブラウザ（EMBRACE）への対策
- 内蔵ブラウザ（Electron 製のアプリ・VS Code 系・Codex・Claude Desktop・JetBrains の JCEF）や、自動操作されているブラウザ（`navigator.webdriver`・HeadlessChrome）で開かれたら、アプリ本体を出す前に警告を出す（`lib/embeddedBrowser.ts` の `detectEmbeddedBrowser`、`components/EmbeddedBrowserGate.tsx`、`main.tsx`）。「いつものブラウザで開いてください」とそのアドレス（コピー付き）、`file://` のときはその注意も出す。「リスクを理解した上で続ける」にチェックすれば続けられる（記憶しない）。続けたあとは左下に「内蔵ブラウザ」の印を出し、押すと警告を開き直せる。
- 「安全な保管の知識」（`wallet.safe_points`）に、内蔵ブラウザで開かないこと・ニーモニック／秘密鍵／キーストアをAIのチャットやAIが開いているフォルダに置かないことを1項目足した。
- 文言: `embedded.*` と `wallet.safe_points` の追加（ja・en・zh・ko・ru）。
- 文書: `docs/SECURITY-EMBEDDED-BROWSER.md`（問題の要点・アプリで入れた対策・限界・使う人の対策）。
- テスト: `dev-tests/embedded-browser.test.ts`（検出ロジック。全件通る）。
- 確認していないこと: この環境には依存パッケージが無く、`tsc -b`・`vite build`・画面の表示は実行していない（検出ロジックだけ単体で型チェックと実行を確認）。Electron 系のアプリでの実機確認もしていない。

## 変更: プロファイル選択画面で、プロファイルの種類を見分けられるようにした
- 各プロファイルのカードに、種類ごとのアイコンと、下端の種類ラベルを出す（`pages/wallet/WalletSelect.tsx`）。通常＝人のアイコン＋「通常」、Ledger＝USB のアイコン＋「Ledger」、SSS Extension＝拡張機能のアイコン＋「SSS Extension」、閲覧用＝目のアイコン＋「閲覧用 · チェーン名」（これまでどおり）。アイコンは新規作成画面（`WalletNew`）と同じもの。
- 種類は、プロファイル内のアカウントのフラグで決める（閲覧用 → Ledger → SSS → 通常の順に判定）。
- 文言: `wallet.kind_normal` / `kind_ledger` / `kind_sss`（ja・en・zh・ko・ru）。
- 確認していないこと: `tsc -b`・`vite build`・画面の見た目（依存パッケージを入れられないため）。

## 変更: ネットワークの選択から mijin をなくし、ノードの接続で mijin に切り替わるようにした
- 設定 > ネットワークとサイドメニューのネットワーク選択から「mijin」を外した（Symbol / NEM のメインネット・テストネットだけ）。mijin のネットワークにいる間は、見出しと設定のネットワーク欄に「mijin」と出る（選択肢のチェックはどれにも付かない）。
- 設定 > ノード（Symbol）で追加したノードのネットワークを、ノードから読み取って自動で判別する（`lib/symbol/mijin.ts` の `detectNodeNetwork`: 世代ハッシュとネットワークIDが Symbol メインネット／テストネットと一致すればそれ、どちらでもなく mijin として読めれば mijin v2、どちらでもなければ「Symbol でも mijin v2 でもない」）。
  - いまと同じネットワークのノードなら、これまでどおりノード一覧に追加するだけ。
  - 違うネットワークのノード（メインネット／テストネット → mijin、mijin → メインネット／テストネット など）なら、ノードを登録して選び、ネットワークも切り替える（`appStore.adoptNode`）。mijin のノードなら、そのとき世代ハッシュ・エポック・通貨モザイクIDを読んで保存する。別の mijin のチェーン（世代ハッシュが違う）のノードを足したときも、設定を読み直して切り替える。
  - mijin を選んでいないときは、登録済みの mijin ノードが「登録済みの mijin ノード」として出る。選ぶとそのノードに接続して mijin に切り替わる（ネットワークの選択に mijin がないので、保存したノードに戻る入口）。
  - 閲覧用・SSS Extension のプロファイルは、アドレスのネットワークで固定されるため、別のネットワークのノードへの切り替えは断る（`settings.node_network_locked`）。
- mijin の間は、ノード管理の上部に mijin の設定（ネットワークID・世代ハッシュ・通貨モザイクID）とエクスプローラのURL（任意、「保存」ボタン）を出す。以前の「ノードのURL → 接続して設定を読み込む」欄は、ノード追加の欄に一本化した（`mijin_node_label` / `mijin_https_note` / `mijin_connect` / `mijin_connected` は削除）。
- mijin v2 のキーストアファイルは、ネットワークが mijin になっているときだけ読み込める（これまでと同じ）。mijin の選択肢がなくなったので、断るときは「先に mijin v2 のノードに接続して切り替えてください」と案内する（`wallet.keystore_mijin_node_first`）。
- 内部の `network: 'mijin'` の状態、テーマ・ロゴ・ハーベストの非表示などは変えていない。保存データも変えていない（既に mijin だった人はそのまま）。
- 文言: ja・en・zh・ko・ru（`settings.node_autodetect_hint` / `node_switched_*` / `node_network_locked` / `node_saved_mijin*` / `mijin_explorer_save` / `mijin_explorer_saved`、`mijin_desc`・`mijin_err_not_mijin` の言い換え）。
- テスト: `dev-tests/mijin-network.test.ts` に、メインネット／テストネット／mijin の判別を追加。判別部分（`mijin.ts`）だけを単体で動かし、全件通ることを確かめた。
- 確認していないこと: この環境では依存パッケージを入れられず、`tsc -b`・`vite build`・画面の操作確認はしていない。ビルドと、メインネット ⇄ mijin の切り替えを実機で確かめてほしい。

## 変更: サンプルの名前を直した
- 「アカウント（wallet と bob）」を「アカウント作成」に、「連署（bob）」を「連署」にした（`console.sample_account` / `console.sample_bonded_cosign`、ja・en。英語は「Create accounts」「Cosign」）。サンプルのコードは変えていない。

## 変更: コンソールの説明から「速習Symbol」の言及を外した
- 説明文を、コードを打ち込んで実行する、という書き方にした（`console.intro` / `console.intro_nem` / `console.help_clog` / `service.console_desc`、ja・en）。clog の説明の「速習Symbol 2.3」も外した。コードのコメント（`ConsolePage.tsx`・`router.tsx`・`ServiceHub.tsx`）も同じ。

## 変更: コンソールの使い方（ヘルプ）を見やすくした
- 「名前 … 説明」の項目（facade・NODE・alice・clog など）は、名前を等幅の太字にして、説明と分けた。説明は、文（。）ごとに改行する。項目の間に余白をあけ、見出し（最初から使えるもの・できないこと）に下線を引き、全体を枠で囲んだ（`pages/console/ConsolePage.tsx` の `HelpSection` / `HelpItem`）。文言は変えていない。
- 確認: 構文の解析と、文の分け方だけ。画面の見た目は、実機で確かめてほしい。

## 追加: コンソールの NEM のサンプルに、マルチシグ・監視・オフライン署名・検証を足した（14個）
- NEM にも当たる操作があるものを、Symbol のコードの写しではなく、NEM（NIS1）のしくみに合わせて書き直した（`lib/console/samplesNem7to13.ts`。「ネームスペースのレンタル」のあとに並ぶ）。Symbol と同じ操作は同じ id（名前）を使う。
  - マルチシグ: 練習用アカウントの準備（新）/ マルチシグ化 / マルチシグ情報の確認 / マルチシグからの送信 / 連署者の追加（新）/ 連署者の削除（新）
    - NEM のマルチシグは、アグリゲートではない。外側のマルチシグトランザクション（起案者が署名・手数料 0.15 XEM）の中に、内側のトランザクション（署名しない・手数料はマルチシグアカウント）を入れ、ほかの連署者が「連署」トランザクション（内側のハッシュへの署名・手数料 0.15 XEM は連署者）を別々に送る。
    - マルチシグ化は、そのアカウント自身が署名する普通のトランザクション（手数料 0.5 XEM）。連署者を加えるときは、加わる人の連署も要る。削除は1回に1人までで、追加と同時にはできない（差替えは「追加」→「削除」の2回、縮小は「削除」）。
    - 手数料を払う人が多いので、「練習用アカウントの準備」で alice から bob・carol1・carol3 へ XEM を送る（先に実行して、承認されてから次へ）。
  - 監視: リスナーの準備 / トランザクションの監視 / ブロックの監視（NIS1 の WebSocket。STOMP を自前で話す。`/w/messages/websocket`、https のノードは wss の 7779、http は ws の 7778）。署名待ち専用のチャンネルは NEM に無く、マルチシグの署名待ちは未承認の通知に届く。
  - オフライン署名: ペイロードの作成 / 復元と検証 / オフラインでの連署 / 連署を足してアナウンス。NEM のペイロードは、アナウンスの本文 `{ data, signature }`。連署は1つのペイロードに足すのではなく、別のトランザクションとして、外側のあとに送る。
  - 検証: ペイロードの検証（署名・Keccak-256 のハッシュ・ノードにあるか）。
- Symbol のままにしたもの（NEM に当たる操作が無い）: メタデータ・ハッシュロック／シークレットロック・各種の制限・全体制限・マークル証明・ステートの検証など。`SYMBOL_ONLY_SAMPLE_IDS` は、「Symbol の追加サンプルのうち NEM 版が無いもの」になった（`SYMBOL_EXTRA_SAMPLE_IDS` が Symbol の追加サンプルすべて）。
- `await import('https://cdn.skypack.dev/@noble/hashes/sha3')` が `keccak_256` も返すようにした（`lib/console/env.ts`。NEM のハッシュは Keccak-256 で、SHA3 とは違う）。
- 文言: `console.sample_multisig_fund` / `multisig_add` / `multisig_remove`（ja・en）。ほかは Symbol と共通。
- テスト:
  - `npx tsx dev-tests/console-nem-samples-listener.test.ts`（SDK 不要・21項目）。偽の STOMP WebSocket で、監視の3サンプルを動かし、送るフレームが `lib/nem/stomp.ts` の `encodeFrame` と一致すること、届いたフレームの表示、ハートビート、クローズを確認。通っている。
  - `dev-tests/console-samples-7-13.test.ts` を、Symbol の追加サンプルすべて（`SYMBOL_EXTRA_SAMPLE_IDS`）を対象にするよう直した。`console-nem.test.ts` は、そのままで新しいサンプルも構文・const なし・NEM 専用・id の重複なしを確認する。
- **確認できていないこと**: この環境には symbol-sdk・acorn が入っておらず、ネットにもつながらないため、SDK を使う部分（トランザクションの組み立て・署名・ペイロードの復元）と、コンソールのインタープリタでの実行、`tsc` / ビルドは実行していない。14個すべての構文（JavaScript として読めること）と、監視3つの動きだけ確認した。実機（テストネット）で次を確かめてほしい。
  1. `MultisigTransactionV1Descriptor`・`CosignatureV1Descriptor`・`facade.hashTransaction(innerTx)`（内側のハッシュがノードの `innerHash` と一致するか）。
  2. 連署者の追加で、加わる carol3 の連署が通ること。削除で、起案者と carol1 の2署名で成立すること（承認 2 のとき）。
  3. 「ペイロードの復元と検証」の `tx.innerTransaction.serialize()` と Keccak-256 が、署名時のハッシュと一致すること。
  4. ブロックの監視の購読先 `/blocks/new` と、届く中身（NIS1 の WebSocket の仕様から書いたもので、実ノードでは未確認）。

## 変更: 設定の「診断コンソール」を、サービスの「コンソール」に統合し、設定側は廃止した
- コンソール画面（`pages/console/ConsolePage.tsx`）に「コード実行」と「診断ログ」の2つのタブを付けた。診断ログの中身は、設定にあった画面を `pages/console/DiagnosticsPanel.tsx` に移したもの（表示レベル・絞り込み・最新を追う・接続を確認・コピー・ファイルに保存・消去は、そのまま）。タブを切り替えても、コード実行の入力・出力・変数は消えない（隠すだけで作り直さない）。`?tab=diagnostics` で診断ログのタブを開く。
- 設定の「診断コンソール」の項目と `pages/settings/DiagnosticsPage.tsx` を削除した。古いアドレス `/settings/diagnostics` は、コンソールの診断ログのタブへ移る。
- Ledger のプロファイル: これまで設定から診断ログを見られたので、コンソールの画面も Ledger で開けるようにした。コード実行（署名できない）は出さず、診断ログだけ出す。サービスのタイルとメニューの「サービス」も、Ledger のとき（NEM を含む）コンソールが出る。メニューの「サービス」は、コンソールの画面でも選択中の表示になる。
- 文言: `console.tab_run` / `console.tab_diag` / `console.ledger_diag_only` を ja・en に追加（zh・ko・ru は英語になる）。`settings.diag_caption`（設定の行の説明）は使わなくなったので全言語から削除。ログの画面の文言（`settings.diag_*`）は、そのまま使っている。
- 確認できていないこと: この環境では依存パッケージを入れられず、型チェック・ビルド・画面での動作確認はしていない（JSON の構文だけ確認）。

## 変更: コンソールの黒い画面の高さを、右下の角をドラッグして変えられるようにした
- 出力と入力欄の枠（`pages/console/ConsolePage.tsx`）に `resize: 'vertical'` を付けた。これまでの高さ（画面の約6割）は初期値で、最小は 280px のまま。マウスなど、ドラッグできる環境で使える（スマホのタッチ操作では、角のつまみは出ない）。

## 追加: コンソールのサンプルに、全体制限・マルチシグの構成変更・モザイク／ネームスペースのメタデータの検証を足した（Symbol のみ。39個 → 45個）
- 次の6個を、`lib/console/samples7to13.ts` に追加した（NEM には入れない）。
  - 制限（「制限の確認」のあとに並ぶ）: 全体制限（制限できるモザイクの作成）/ モザイクアドレス制限 / 全体制限の確認
    - 「全体制限」は、RESTRICTABLE のモザイクを新しく作り、「KYC が 1 と等しいアカウントだけ」という全体のルールを、同じアグリゲートで付ける。次の2つは、そのモザイクの変数（`restrictableMosaicId`・`restrictionKey`）を使う。
    - 「モザイクアドレス制限」は、alice に KYC = 1 を付ける（前の値は 0xFFFFFFFFFFFFFFFF = まだ値が無い）。新しいモザイクの値を付けるだけで、**アカウント制限ではない**ので、alice のアカウントそのものには制限はかからない。
    - 「全体制限の確認」は、`/restrictions/mosaic` で、全体のルール（entryType 1）と、alice の値（entryType 0）を出す。
  - マルチシグ（「マルチシグからの送信」のあとに並ぶ）: マルチシグの構成変更（差替え）/ マルチシグの構成変更（縮小）
    - 差替え: bob の連署者を、carol2 から新しい carol3 に入れ替える。起案者 alice と carol1 の2人で承認、新しく加わる carol3 は同意の連署（外される carol2 の連署は要らない）。先に「マルチシグ化」を実行する。
    - 縮小: carol3 を外して、alice・carol1 の2人にする。先に「差替え」を実行する。承認・除名の最小人数を変えるときは、差分で書く（コメントに書いた）。
  - 検証（「アカウント情報の検証」のあとに並ぶ）: メタデータの検証（モザイク・ネームスペース）
    - alice が作成者の、モザイク（metadataType 1）とネームスペース（2）のメタデータを集め、複合ハッシュ・stateHash・木の中の位置を自分で計算して、マークル情報と、最新ブロックのメタデータのルート（`stateHashSubCacheMerkleRoots[8]`）が合うか確かめる。ノードが返した複合ハッシュとの一致も出す。値が書き換えられていると、`root: false path: false` になる（枝に葉が見つからないときも落ちずに false を返す）。
- 文言: `console.sample_<id>`（ja・en）。ids: `restrict_global` / `restrict_global_address` / `restrict_global_info` / `multisig_replace` / `multisig_shrink` / `verify_metadata`。
- テスト: `dev-tests/console-samples-7-13.test.ts` に追加（作ったトランザクションの中身・署名・連署の数、全体制限のキー・値・種類、メタデータの状態のハッシュ・マークル木、書き換えの検出）。347項目が通る。ほかのコンソールのテスト・型チェックも通る。
- 確認できていないこと: 本物のノードとの通信。特に「メタデータの検証」の stateHash のバイト列（version・作成者・対象・キー・対象ID・種類・値の長さ・値）と、木の中の位置（複合ハッシュのハッシュ）は、仕様から書いたもので、実ノードでの一致は未確認。「全体制限」を同じアグリゲートで付けるのも、実ノードでは未確認。
- 入れていないもの: モザイクのステートの検証・モザイク／ネームスペースへのメタデータの登録サンプル（メタデータの画面から登録できる）。

## 追加: コンソールのサンプルを、メタデータ・ロック・マルチシグ・監視・制限・オフライン署名・検証まで増やした（Symbol のみ）
- サンプルが、アカウント〜ネームスペース（11個）だけだったところに、次の28個を追加した（`lib/console/samples7to13.ts`。「サンプル」の選択欄の、「ネームスペースのレンタル」のあとに並ぶ）。
  - メタデータ: アカウントメタデータの登録 / メタデータの一覧
  - ロック: アグリゲートボンデッドの作成 → ハッシュロック → ボンデッドのアナウンス → 連署（bob）/ シークレットとプルーフの作成 → シークレットロック → シークレットプルーフ
  - マルチシグ: マルチシグ化（alice・carol1・carol2 が連署者、承認 2・除名 2。手数料は alice）/ マルチシグ情報の確認 / マルチシグからの送信
  - 監視: リスナーの準備 / トランザクションの監視 / ブロックの監視 / 署名待ちトランザクションの監視
  - 制限: アドレス制限 / モザイク制限 / トランザクション制限 / 制限の確認（**制限は、使い捨ての carol にだけかける。alice にはかけない**）
  - オフライン署名: ペイロードの作成 → 復元と検証 → オフラインでの連署 → 連署を足してアナウンス
  - 検証: ペイロードの検証 / ブロック内のトランザクションの検証（マークル証明）/ ブロックヘッダーの検証（normal・importance、stateHash）/ アカウント情報の検証（stateHash とマークル木）
- 前のサンプルで作った変数（bob・aggregateTx・secret・listener など）を、次のサンプルで使う。必要な順番は、各サンプルの1行目のコメントに書いた。
- `await import('https://cdn.skypack.dev/@noble/hashes/sha3')` が、同梱の SHA3（`sha3_256` / `sha3_512`）を返すようにした（`lib/console/env.ts`）。外の URL は読み込まない。シークレットロックと検証のサンプルで使う。
- コードから `Buffer` は使わない（コンソールには無い）。`const` / `let` も書かない（他のサンプルと同じ）。
- NEM のサンプルには入れない（`SYMBOL_ONLY_SAMPLE_IDS`）。`dev-tests/console-nem.test.ts` の「NEM にも Symbol と同じ id がある」の確認は、これらを除くようにした。
- 文言: `console.sample_<id>`（ja・en）。
- テスト: `dev-tests/console-samples-7-13.test.ts`（偽のノードと偽の WebSocket に対して、28個を順に実行。作ったトランザクションの中身・署名・連署の数、シークレットとプルーフの関係、リスナーの購読、ブロックヘッダーのハッシュ、マークル証明、アカウント情報の stateHash を確認。264項目が通る）。ほかのコンソールのテストも通る。
- 確認できていないこと: 本物のノードとの通信（この環境からは届かない）。特に「アカウント情報の検証」は、本のコードを写したもので、投票鍵があるアカウントの stateHash が合うかは未確認（投票鍵の数のバイトは、本の式から、鍵の数を入れるように直した）。画面（確認ダイアログ）と組み合わせた動きも、実機で確かめてほしい。
- 入れていないもの: 全体制限（グローバルモザイク制限）・マルチシグの構成変更（縮小・差替え）・モザイク／ネームスペースに登録したメタデータ・モザイクのステートの検証。

## 変更: コンソールの構文（with 文、コールバックの中での署名待ちに対応）
- **`with` 文**に対応。`constructor` / `__proto__` などの禁止された名前と内部用の名前は、`with` のオブジェクトからは引かない（サンドボックスの守りは変わらない）。書き込み禁止の組み込みオブジェクトへの代入も、これまでと同じく止まる。
- **コールバックの中での署名待ち**に対応:
  - `Array` の `map` / `forEach` / `filter` / `flatMap` / `some` / `every` / `find` / `findIndex` / `findLast` / `findLastIndex` / `reduce` / `reduceRight`、`Array.from(x, fn)`、`Map` / `Set` の `forEach` は、コールバックが解釈中の関数のとき、インタープリタ側で代わりに動かす。`txs.map(tx => facade.signTransaction(wallet, tx))` のように書ける（結果は普通のJSと同じ。穴あき配列・`thisArg`・引数・例外も同じ）。
  - それ以外のネイティブから呼ばれるコールバック（`.then(…)`・タイマー・イベント）は、途中で待つ必要が出た時点から非同期で続け、Promise を返す。`.then(tx => facade.signTransaction(wallet, tx))` が、そのまま動く。
- できないまま残るもの（仕組み上）: ① `class` の `constructor` の中（`new` は値をその場で返す必要がある）、② 同期ジェネレータ `function*` の本体の中（`next()` が値をその場で返す必要がある）。どちらも `async` 関数・`async function*` を使えば待てる。③ `sort` の比較関数のように、結果をその場で使うネイティブのコールバックで待つと、値の代わりに Promise が返る（`for` 文で並べ替えてから署名するのがよい）。使い方の説明文（`console.help_limit_syntax`、ja・en）もそう書き換えた。
- 配列リテラルの穴（`[1, , 3]`）を、穴のまま作るようにした。
- テスト: `dev-tests/console-interpreter.test.ts` に項目を追加（全251項目が通る）。
- 確認できていないこと: 画面と SDK を組み合わせた動き（この環境には SDK・MUI が入っていない）。署名ダイアログと組み合わせた複数回の署名（`map` の中で署名が続けて出る）は、実機で確かめてほしい。

## 変更: コンソールの構文（ジェネレータ・export 文・class の static ブロックに対応）
- **ジェネレータ**に対応: `function*`、`async function*`、オブジェクト・クラスの `*method()`、`yield` / `yield*`、`next(v)` / `return(v)` / `throw(e)`。`for...of`・`for await`・スプレッド・分割代入で使える。`break` などで抜けたときは `finally` が動く。非同期ジェネレータの `next()` を続けて呼んでも順番に動く。非同期ジェネレータの中では、署名の確認待ちも使える。同期のジェネレータの中では、署名待ち・`await` はできない（コールバックと同じ。非同期ジェネレータを使う）。
- **`export` 文**に対応: `export const / function / class`、`export { a as b }`、`export default …`、`export { A } from 'symbol-sdk'`、`export * from …`、`export * as ns from …`。コンソールにはモジュールの「外」が無いので、宣言はそのまま動き、別名で公開したものも、その場でグローバルになる。
- **`class` の `static { }` ブロック**に対応（`this` はそのクラス。ブロック内の `var` はブロックの中だけ）。
- 対応しないのは `with` 文だけ。コールバック（`Array.map` など）の中での署名待ち・`await` は、仕組み上できない（普通のJSで、同期の関数の中に `await` が書けないのと同じ）。使い方の説明文（`console.help_limit_syntax`、ja・en）もそう書き換えた。
- 実装: `lib/console/interpreter.ts`（ジェネレータは、すでにジェネレータで動いている評価器に `yield` の合図を足して実現。`GenReturn` で `return()` を本体へ伝える）。
- テスト: `dev-tests/console-interpreter.test.ts` に項目を追加（全215項目が通る）。
- 確認できていないこと: 画面と SDK を組み合わせた動き（この環境には SDK・MUI が入っていない）。

## 変更: コンソールの構文（class と import 文に対応）
- **`class`** に対応: `extends` / `super()` / `super.method()` / `static` / getter・setter / フィールド / `#private`（そのクラスの中だけで使える。コードからは辿れない）。`Error` や `Array` を継承するクラスも動く。クラスを `new` なしで呼ぶとエラー、`super()` の前の `this` もエラー（普通のJSと同じ）。
- **import 文** に対応: `import { SymbolFacade } from 'symbol-sdk/symbol'`、`import * as sdk from 'symbol-sdk'`、default も可。同梱のSDKを返す（NEM のコンソールでは `symbol-sdk/nem`。使っていないほうのチェーンの名前空間と、SDK 以外のモジュールは断る）。import 文があるコードだけモジュールとして読み直す（ふだんは今までと同じスクリプト扱いで、宣言なしの代入でグローバルを作る書き方もそのまま動く）。import は先頭に巻き上げて読み込む。
- （ジェネレータ・`export` 文・`static` ブロックは、あとで対応した。上の項目）。コールバック（`Array.map` など）の中での署名待ち・`await` は、仕組み上できない（普通のJSと同じ）。
- 実装: `lib/console/interpreter.ts`（`makeClass` ほか）、`lib/console/env.ts`（import の振り分け）、文言 `console.help_limit_syntax` / `console.help_sdk`（ja・en）。
- テスト: `dev-tests/console-interpreter.test.ts` に class・import の項目を追加（全186項目が通る）。インタープリタは SDK なしで動くため、ここまでは実機の前に確認済み。
- 確認できていないこと: 画面と SDK を組み合わせた動き（この環境には SDK・MUI が入っていない）。class と import 文は、実機で速習Symbol のコードを貼って確かめてほしい。

## 追加: NFTビューアー（Symbol のみ・サービス）
- 「サービス」に「NFTビューアー」のタイルを追加（Symbol だけ。NEM には出ない）。モザイクに紐づけられた画像を見る。対応形式は **COMSA(NFT)・COMSA(NCFT)・NFT-Drive・ウクライナNFT・NEMber ART**。
- 持っているモザイクを順に調べて、画像が紐づいているものをカードで表示（拡大・画像の保存・エクスプローラーへのリンク）。モザイクID（16桁）を入れて、持っていないモザイクの画像を見ることもできる。読むだけで署名は要らないので、閲覧用プロファイルでも使える。
- 画像は `<img>` でだけ使い、先頭バイトで画像と確かめたものだけを出す（中身は blob: URL）。NFT-Drive のブラックリストは使っていない。NEMber ART だけは画像が IPFS にあるので、公開ゲートウェイ ipfs.io へ通信する（CSP は変えず、fetch で取って blob: にする。IPFS から消えていれば取れない）。
- 実装: `src/lib/symbol/nftImage.ts`、画面 `src/pages/nft/NftViewer.tsx`、文言 `nftviewer.*` / `home.nav_nftviewer` / `service.nftviewer_desc`（5言語）、ルート `/nft-viewer`。
- テスト: `npx tsx dev-tests/nft-image.test.ts`。

## 変更: コンソールの画面を整理
- 「使うアカウント」の選択を外した。コンソールは、ウォレットで選んでいるアカウントでそのまま動く（選び直しはウォレット側）。鍵を持つアカウントがないときだけ、画面に知らせる。
- サンプルコードのコメントから、速習Symbol の章番号・「本と同じ」といった言い回しを外し、サンプル名（「署名とアナウンス」など）で前後を指すように書き直した（`lib/console/samples.ts`）。
- **ウォレットのアカウントの名前を `alice` から `wallet` に変えた**（`wallet.address` / `wallet.signTransaction(tx)` / `wallet.messageEncoder()`、`walletKeyPair` / `walletAddress`）。`alice` `bob` などは、自分で作るアカウント用にあけた（`alice = facade.createAccount(...)` と書いても、ウォレットのアカウントは消えない）。サンプルも `wallet` に書き換えた。
- コンソールの上に、`wallet` が誰か（名前とアドレス）を表示する。ウォレットで選んでいるアカウントがコンソールで使えない（閲覧用・Ledger・SSS など）ときは、代わりに使うアカウントをそう知らせる（`useSigningAccounts` が `activeWallet` も返す）。
- サンプルの選択欄の名前を、Symbol / NEM どちらも「サンプル」だけにした（`console.samples`。使わなくなった `console.account` と `console.samples_nem` は削除）。

## 追加: SSS Extension 連携（Symbol のみ）
- 新規プロファイルに「SSS Extension」を追加（`/wallet/sss`）。**連携できていない（SSS が無い・このページが許可されていない）ときは、カードも画面も出さない**（`/wallet/sss` を直接開いても新規プロファイルの選択に戻す）。SSS で選んでいるアカウントの**公開鍵だけ**を読み、1アカウント＝1プロファイルとして登録する。秘密鍵・ニーモニック・パスワードは持たない（`Wallet.sss`、Ledger と同じ「鍵を持たない」扱い。`Wallet.keyless` で閲覧用・Ledger・SSS をまとめて判定）。
- **リアルタイム追加**: SSS と連携できている（拡張が入っていて、このページが許可されている）とき、`window.SSS` を1秒ごと＋タブに戻ったとき・フォーカスが戻ったときに読み、SSS で切り替えたアカウントがまだプロファイルに無ければ、画面下に「追加して使う / 今はしない」を出す（`SssLinkWatcher`）。追加画面（`/wallet/sss`）の表示も、SSS で切り替えるとすぐ切り替わる。「確認せず自動で追加」（この端末のブラウザの設定）をオンにすると、聞かずに追加して知らせるだけ（使うアカウントは切り替えない）。ウェルカム・作成・読み込みの流れと、プロファイルが1つも無いうちは出さない。
- **署名**: 送金（署名QRの書き出しを含む）に対応。トランザクションを作って SSS に渡し（`setTransactionByPayload` → `requestSign`）、返ってきた**署名だけ**を取り出して、こちらで作った内容に付け直す。付ける前に、その署名がこちらの内容に対するものかを検算し、合わなければ送らない（`lib/sss.ts` の `signWithSss`）。SSS で選んでいるアカウントやネットワークが、プロファイル・アプリと違うときは署名を頼まずに止める。暗号化メッセージは送れない（Ledger と同じ）。
- **チェーン・ネットワークは SSS で決まる**: SSS のプロファイルを使っていて SSS と連携できている間は、アプリを Symbol にし、メインネット／テストネットも SSS で選んでいるアカウントに合わせる（SSS で切り替えると追いかける。`SssLinkWatcher`）。メニューのネットワーク切り替えと、設定の「ネットワーク」は選べない（閲覧用と同じく表示だけ）。SSS と連携できていないときは、固定せず従来どおり選べる。
- **SSS で署名できる操作を増やした（手順1）**: モザイクの作成・供給量の変更・エイリアス、ネームスペースの取得・更新・エイリアス、自分のアカウントのメタデータ、自分のアカウントのアカウント制限。
  - 仕組み: 署名関数（`tx.ts` の `signXxx`）に秘密鍵として空文字を渡し、`withSigningOverride` の中だけ「署名する」を差し替える。`signViaSss`（`lib/symbol/sssSign.ts`）が、1回目で署名するバイト列と署名前のトランザクションを取り出し → SSS に署名を頼み、こちらの内容への署名かを検算 → 2回目で同じ関数をもう一度呼んで署名を付ける。1回目と2回目で署名以外が1バイトでも違えば、送らない。そのため `api.ts` では、署名関数に渡すパラメータ（モザイクのナンスなど）を呼ぶ前に確定させてある。
  - パスワードの確認（`PasswordDialog`）は、SSS のプロファイルでは出さずにそのまま通し、`WalletsHelper.decryptKey` は空文字を返す。各画面は今までのまま（確認 → 鍵を取る → 署名 → 送信）で動き、署名の所で SSS Extension の確認が出る。
  - 画面: `useNoKey(sssOk)`（SSS で署名できる画面は true）、`KeyRequired sssOk`、`Wallet.noSigner`（閲覧用・Ledger だけ true）。メニューは、署名できないものだけ SSS のプロファイルで隠す。
  - まだ未対応（SSS のプロファイルでは出さない／止める）: 他のアカウントのメタデータ、マルチシグの代理でのアカウント制限、マルチシグ、アグリゲート、ハーベスト、DNS、アポスティーユ、コンソール、署名QRの読み込み。
  - テスト: `dev-tests/sss-sign.test.ts`（SSS 経由の署名が、秘密鍵で直接署名した結果と完全に同じになること、別のアカウント・別の鍵の署名・内容の変化で止まること）
- 上の「手順1」以外の操作（マルチシグ・ハーベスト・DNS・アポスティーユ・コンソールなど）は、閲覧用・Ledger と同様に、SSS のプロファイルではメニューに出さず、直接開いても Home に戻す（`KeyRequired` の `sssOk` は送金確認だけ）。
- 追加・変更したもの: `lib/sss.ts`、`hooks/useSssAccount.ts`、`components/SssLinkWatcher.tsx`、`pages/wallet/WalletSssNew.tsx`、`WalletsHelper.addSssProfile` / `hasSssProfile` / `isActiveSss`、`signTransferWith`（署名前のトランザクション全体も渡す）、`SendTransferInput.sss`、`useSssProfile`、文言 `sss.*`（ja・en。zh・ko・ru は英語にフォールバック）
- テスト: `dev-tests/sss.test.ts`（状態・アカウント読み取り・署名の取り出しと検算・プロファイルの追加と重複・設定）
- **確認できていないこと**: この環境には SDK・MUI などの依存が入っておらず、`tsc` もビルドも `dev-tests/sss.test.ts` の実行もしていない。変更したファイルの構文チェックと、`lib/sss.ts` の中核ロジック（状態判定・読み取り・署名の取り出し・検算・エラー）を偽の `window.SSS` と偽の署名検証で動かした16項目だけ確認した。実機（Chrome ＋ SSS Extension）で次を確かめること: ①SSS でアカウントを切り替えたとき `window.SSS.activePublicKey` が再読み込みなしで変わるか（変わらない版では、再読み込みで反映される）②`requestSign()` が返す `payload` の署名位置（先頭から8〜72バイト）③CSP（`script-src` がハッシュのみ）の下でも `window.SSS` が注入されるか、`file://` で開いた場合は拡張側でファイルURLへのアクセス許可が要る可能性 ④テストネットで送金できること

## 追加: コンソールが NEM（NIS1）でも使える
- サービス → コンソールを、NEM でも開けるようにした（`/console`）。今のチェーンに合わせて、`facade`（NemFacade）・SDK（`sdkNem` = `symbol-sdk/nem`）・`NODE`（NIS1 のノード）・サンプルが切り替わる。チェーンを切り替えると、画面ごと作り直す（変数は持ち越さない）。
- サンプルは Symbol と同じ章立て・同じ操作（ノード情報 / アカウント / 残高とモザイク / 署名と検証 / 暗号化と復号 / 送金の作成・署名とアナウンス・確認 / モザイク生成（＋数量を増やす）/ ネームスペースの手数料とレンタル）を、NEM の書き方にしたもの（`NEM_CONSOLE_SAMPLES`）。違い: 手数料は自分で入れる（送金はサンプルの中で計算。ネームスペース・モザイクは `calculateTransactionFee`）/ アナウンスは `POST /transaction/announce`（`code: 1` が成功）/ モザイクはネームスペースの下に作り、定義と数量変更は別のトランザクション。
- 秘密鍵をコードに渡さない作りは同じ。`wallet.signTransaction(tx)`・`facade.signTransaction(walletKeyPair, tx)`・`wallet.messageEncoder()` は、そのつど確認ダイアログ（内容 + パスワード）を挟む。NEM の確認ダイアログは、署名するバイト列から読み直した内容を見せる（送金は宛先・金額・メッセージ、それ以外は SDK が読んだ全項目）。暗号化は、NanoWallet などが読める形式（`encryptNemBytes` / `decryptNemBytes`）。NEM に連署用のメソッドは無い。
- テスト: `npx tsx dev-tests/console-nem.test.ts`（通信なし。偽の NIS1 で、すべてのサンプルを実行して署名・アナウンス本文まで確かめる）。

## 追加: コンソール（サービス → コンソール、Symbolのみ）
- 速習Symbol（symbol-sdk v3）のコードを打ち込んで、ウォレットのアカウントで送金・モザイク作成などを実行する画面（`/console`）。コード欄・実行/停止/出力クリア/リセット・サンプル（ノード情報、アカウントと残高、送金、状態確認、モザイク作成、ネームスペース登録、別の鍵の作成と署名・検証）・使い方。Ctrl/⌘+Enter で実行。変数は実行をまたいで残る（リセットで消える）。最後の式の値は `=>` で表示。
- **CSP は緩めていない**（`unsafe-eval` なし）。`eval` / `new Function` を使わず、acorn で構文木にして自前のインタープリタで動かす（`lib/console/interpreter.ts`）。依存に `acorn` を追加（`npm install` が必要。`package-lock.json` も更新済みだが、integrity は未記入）。
- コードから見えるもの: `facade` / `NODE` / SDK のクラス（`PrivateKey`・`Address`・`models`・`generateMosaicId` など）/ `fetch`（http(s) のみ）/ `WebSocket`（ws(s) のみ）/ `setTimeout` / `console` / 一部の組み込み。`await import('…symbol-sdk…')` は同梱のSDKを返す（外のコードは読み込まない）。`window`・`document`・`localStorage`・`eval` は無い。
- ウォレットで使っているアカウントは `walletKeyPair` / `walletAddress`。**秘密鍵はコードに渡さない**。`facade.signTransaction` / `cosignTransaction`（と `walletKeyPair.sign`）は、署名のたびに確認ダイアログ（トランザクションを読み直した内容・危険警告・パスワード）を挟む。SDK が署名するバイト列は、鍵の代わりのダミーに受け取らせて取り出し、承認後に署名を差し込む。自分で作った鍵（`new KeyPair(PrivateKey.random())`）は確認なしで署名される。
- 守り: `constructor` / `__proto__` などへのアクセス禁止、組み込み・SDKのクラスとプロトタイプは書き込み禁止（プロトタイプ汚染で、あとから署名処理を差し替えられないように）、コードに渡す `SymbolFacade` は専用の新しいインスタンス（ウォレット本体のキャッシュ済みのものは渡さない）。長い処理は一定の歩数ごとに他へ譲り、「停止」で止まる。
- 対応しない構文: なし（`class`・`import`・ジェネレータ・`export`・`with` は対応済み。上の「変更: コンソールの構文」）。同期コールバック（`Array.map` など）の中では署名待ち・`await` はできない。Ledger のアカウント・ウォレットの鍵での暗号化メッセージ（`MessageEncoder`）は使えない。
- 追加したもの: `lib/console/{interpreter,format,env,samples}.ts`、`pages/console/{ConsolePage,ConsoleSignDialog}.tsx`、`router.tsx`（`/console`）、`ServiceHub.tsx`（Symbol のタイル）、文言 `console.*` / `home.nav_console` / `service.console_desc`（ja・en。zh・ko・ru は英語にフォールバック）
- テスト: `dev-tests/console-interpreter.test.ts`（95項目: 構文・非同期・署名待ち・サンドボックスの禁止事項・停止・整形）。インタープリタと整形は acorn だけで動くので、SDK なしで通る。
- 確認できていないこと: `lib/console/env.ts`（SDK との組み合わせ）と画面（React）は、この環境では SDK・MUI が入っておらず、ビルドも実行もしていない。サンプルのコード（特に `SymbolFacade.hashEmbeddedTransactions`・`facade.network.fromDatetime(...).addHours(...)`・`models.MosaicFlags`・`signTransaction` に差し込む偽の鍵が SDK の中でそのまま動くこと）は、実機のテストネットでの確認が必要。

## 追加: キーストアファイルの読み込み（取り込み）
- 入口は2か所。どちらにも「キーストアファイルから読み込む」ボタンを置いた。
  - 新規プロファイル → インポート（ニーモニック入力画面）: 鍵1本だけの**新しいプロファイル**を作る（ニーモニックは持たない）。プロファイル名とパスワードを決めると作成され、ファイルのチェーン・ネットワークで開く。
  - アカウント → 秘密鍵でインポート: いまのプロファイルにアカウントとして追加する（秘密鍵を入力したときと同じ流れ）。
- 暗号化したファイルはキーストアのパスワードを聞く。**暗号化していない鍵ファイルは、読む前に警告**を出し、「リスクを理解して読み込む」を押したときだけ読む。
- 読むときは秘密鍵から公開鍵とアドレスを作り直して照合する（合わなければ断る）。すでに端末にある鍵は新しいプロファイルを作らない。64 KB を超えるファイルは断る。
- 追加したもの: `peekKeystore`（中身を開けずに種類・チェーン・ネットワーク・アドレスだけ読む）、`WalletsHelper.addProfileFromKey`、`KeystoreImportButton`、`setPendingKeyImport`。
- 文言: `wallet.keystore_import_*` ほか15件（ja・en・zh・ko・ru。zh・ko・ru は機械的な訳）
- テスト: `dev-tests/keystore.test.ts` に判別・サイズ制限を追加、`dev-tests/keystore-import.test.ts` を新規追加（プロファイル作成・重複・一時状態）
- 確認できていないこと: ブラウザ・実機での表示と操作（ファイル選択、ダイアログ、画面遷移）。画面側（React）の自動テストは無い
- 注意: 鍵1本のプロファイルはニーモニックを持たないので、ニーモニックのバックアップは出せない

## 整理: 使われていないコードの削除
- 削除したファイル: `hooks/useTransactions.ts`、`lib/menuShift.ts`（どこからも読み込まれていなかった。`MenuShell.tsx` の `--menu-offset` もこれ専用だったので削除）
- 削除した画面・コンポーネント: `/metadata` 用の `MetadataPage` 本体（ルートに未登録。`MetadataEditor` は残し、専用だった `initialType` だけ削除）、`LinkList` / `KasaneLogo` の default コンポーネント
- 削除した関数・定数（約35件）: `chainAddressFromPublicKey`、`fetchChainTransfers`、`quoteNemFee`、`getConnectedNemNode`、`isNemSignedText`、`buildContactQr`、`fetchMinHarvesterBalance`、`fetchAccountBalances`、`KASANE_GRADIENT_*`、`KASANE_STAGE_BG` ほか。テスト専用だった `symbolLedgerPath` / `nemLedgerPath` / `isInsecureRemoteNode` / `aliasNameOf` / `restrictionValueSize` / `fitsTotal` / `totalImageChars`（本番の `imageCharsOf` と同じ処理の重複）も削除し、テストは書き換えた
- `appStore`: どこからも設定されない `transactionListCache`・`backPathFromWalletSelect`・`backPathFromSendConfirmation` を削除（送金確認の「戻る」は従来どおり常に `/top`）
- Ledger 接続: 購読者がいなくなった `notify()` / `listeners` を削除
- 依存パッケージ: `@noble/curves`・`decimal.js`・`vite-plugin-pwa`・`@types/bcryptjs` を削除（どこからも使われていなかった）
- 翻訳キー: どこからも参照されていない221件を ja・en・zh・ko・ru から削除
- CSS: 使われていない `.videoLogo`・`.half-width`・`.is-light`・`.teeth2` を削除
- lint 警告を18件解消（残り1件は制御文字を意図的に検出する正規表現）
- 確認したこと: `tsc -b`、`vite build`、dev-tests（78本成功、4本失敗。失敗は整理前から同じ内容で、`links`・`mijin-network`・`mnemonic-qr`・`transaction-uri`）。バンドルは約67 kB（gzip 約19 kB）小さくなった
- 確認できていないこと: 実機・ブラウザでの表示。動的に組み立てる翻訳キーは機械的に判定したため、表示漏れがないかは画面での確認が必要
- 残したもの: `keystore.ts` の `readKeystore`（画面からは呼ばれず、テストのみ。キーストア取り込みに使う予定があるなら残す）

## 修正: オフライン画面の「戻る」が、条件によって戻れなかった
- 原因: 「戻る」が履歴の1つ前（`navigate(-1)`）に頼っていた。履歴が空のとき（ページを開き直した、リンクから直接開いた）や、途中でリダイレクトが入ったとき（閲覧用・Ledger のプロファイルは `/signqr` から `/top` に飛ばされる）に、戻る先が違う、または戻れなかった
- 対応: オフライントランザクション画面（`OfflineShell.tsx`）の「戻る」は、必ずプロファイル選択（`/wallet/select`）へ。署名・連署QR（`SignQrPage.tsx`）の「戻る」は、必ずオフライントランザクション画面へ（開いたときの「転送」「連署」のタブ。分からなければ「転送」）。どちらも履歴を使わず、置き換えで移動する
- 確認できていないこと: ビルド・実機表示は未確認

## 変更: オフライン連署の取り込みボタンを3つから2つに
- 「連署するトランザクションをインポート」（`OfflineCosignPage.tsx`）の「QRコードをインポート」「QR画像から読み込む」「JSONファイルを読み込む」を、①「カメラでQRコードを読み取る」（左にスキャナのアイコン）②「ファイルから読み込む（QR画像・JSON）」に整理した。「インポート」だとファイルの読み込みと取り違えるため。②は1つのファイル選択で、画像ならQRを読み取り、それ以外は文字として読む
- 文言: `offline_ui.import_qr` を変更、`offline_ui.import_file` を追加（ja・en・zh・ko・ru。zh・ko・ru は機械的な訳）
- 同じ3つ並びは `SignQrPage.tsx`（署名・連署QR）にもあるが、今回は触っていない
- 確認できていないこと: ビルド・実機表示は未確認

## 修正: 手数料の選択欄で、名前と金額が詰まっていた
- 送金画面（`SendForm.tsx`）とハーベストの鍵リンク（`KeyLinkPanel.tsx`）の手数料の選択欄で、閉じた状態だと「最も遅い0.00176 XYM」のように詰まって見えた（メニュー側にだけ `gap` を指定していたため）。左右に振り分けると幅が広い画面で離れすぎるため、名前の下に金額を置く縦並びにした。選択欄の表示部（`.MuiSelect-select`）とメニューの項目の両方。見た目だけの変更
- 確認できていないこと: 実機表示は未確認

## Symbol のネットワーク統計に「手数料相場」を追加
- 「手数料倍率」と「接続中のノード」の間に4つのタイルを追加（`NetworkStatsPanel.tsx`、`fetchNetworkStats` の `transferFeeMedian` など）。値はすべて XYM
- ①送金（中央値）: `/network/fees/transaction` の中央値倍率（なければ平均）× 176バイト（メッセージなしの単純な送金。Symbol-tomato-wallet と同じ目安）②ネームスペースレンタル手数料（1年）: `/network/fees/rental` の `effectiveRootNamespaceRentalFeePerBlock` × 1年のブロック数（365日 ÷ 目標ブロック時間。読めなければ30秒）③子ネームスペースレンタル手数料（`effectiveChildNamespaceRentalFee`）④モザイクレンタル手数料（`effectiveMosaicRentalFee`）。読めなければ「–」
- 文言: `harvest.net_fee_market_title`・`net_fee_transfer_median`・`net_fee_namespace`・`net_fee_child_namespace`・`net_fee_mosaic`（ja・en・zh・ko・ru。zh・ko・ru は機械的な訳）
- 確認できていないこと: ビルド・実機表示は未確認

## 廃止: Symbol の「ネットワーク全体の重要度」タイル
- ネットワーク統計から「ネットワーク全体の重要度」のタイルを外した（`NetworkStatsPanel.tsx`、`harvest.net_total_importance` は各言語から削除。`fetchNetworkStats` の `totalImportance` も削除）。代わりに「総トランザクション数」を試したが、`/diagnostic/storage` を返すノードが見つからず表示できなかったため、これも載せない
- 確認できていないこと: ビルド・実機表示は未確認

## 修正: Symbol のピアノード数が「–」になる
- 原因: 統計サービスのノード数の取得先が `/nodeStats` で、404 を返していた。
- 対応（`lib/symbol/api.ts` の `fetchNetworkNodeCount`、`lib/symbol/constants.ts` に `nodeWatch` を追加）: NodeWatch（`nodewatch.symbol.tools/api/symbol/nodes/peer?limit=5000`、テストネットは `/testnet/api/...`）のノード一覧を取り、`roles` が数値のものを数える（Symbol-tomato-wallet と同じ方式。ロールの区別なく全ノード）。NodeWatch が答えない時は、統計サービスの `/nodeCount`（`{ nodeTypes }` の合計）に切り替える。どちらも読めなければ「–」。mijin v2 は今までどおり接続中のノードの `/node/peers`
- **確認できていないこと**: この環境から NodeWatch・統計サービスに繋がらず、`tsc`・実機表示は未確認。ビルドして、メインネットとテストネットで数が出るか確かめること

## NEM にもホームの「ネットワーク統計」
- Symbol のホームにある「ネットワーク統計」リボンを NEM にも追加。これまで NEM のホームには無く（`chain === 'symbol'` のときだけ出していた）、最後の位置は「アポスティーユ」だけだった。いまは NEM でも「アポスティーユ」の右に「ネットワーク統計」が並ぶ。押すと下に開き、30秒ごとに自動で更新する（「再読み込み」ボタンもある）。読むだけなので、閲覧用プロファイルでも見える
- 表示する値（接続中の NIS1 ノードから読む。読めなかった項目は「–」）: ①チェーンの高さ（`/chain/last-block`）②ピア数（`/node/peer-list/reachable`、つながれるピアの数。うちアクティブな数を `/node/peer-list/active` から添える）③平均ブロック時間（最新ブロックと30ブロック前の時刻の差。`/block/at/public`。目標60秒を添える）④最新ブロックの時刻 ⑤接続中のノード: ノード名・バージョン・実行環境（`/node/info`）・状態（`/status` が「同期済み」＝コード6なら「正常」、それ以外は「異常」）
- **Symbol と違って無い項目**: ファイナライズ（NEM には無い）、ネットワーク全体の重要度、手数料倍率（NEM の手数料は固定で、倍率が無い）
- **追補**: ネットワーク統計（Symbol・NEM 両方）のタイルを、4列ごとに並べるよう変更（狭い画面では2列。`StatGrid` に任意の `columns` を追加。ほかの画面は今までどおり幅で折り返す）。Symbol の「接続中のノード」に「RESTバージョン」を追加（Symbol のノードは NIS1 のような OS・実行環境を返さないので、「実行環境」とは呼ばない）。値は REST ゲートウェイのバージョン（`/node/server` の答え `{ serverInfo: { restVersion } }`、例: `2.5.0`）。読めなければ「–」
- **追補**: 統計タイル（`StatTile`）の文字（ラベルと値と補足）を、左寄せから中央寄せに変更。ネットワーク統計（Symbol・NEM）のほか、ハーベスト画面（Symbol の「ハーベスト統計」、NEM の「ハーベスト統計」）のタイルも同じ。タイルの見出し（「手数料倍率」など）と注記は左寄せのまま
- 追加: `pages/top/NemNetworkStatsPanel.tsx`、`lib/nem/api.ts` の `fetchNemNetworkStats`。変更: `pages/top/Home.tsx`（リボンを両チェーンに出し、チェーンに合わせてパネルを切り替え）、`i18n/messages.json`・`i18n/{zh,ko,ru}.json`（`harvest.nem_net_*` の3キー。ほかの文言は Symbol の `harvest.net_*` を共用）
- **確認できていないこと（重要）**: この環境には `node_modules` が無く、通信もできないので、`tsc -b`・`vite build`・`oxlint` は実行していない。画面も動かしておらず、**実際の NIS1 ノードに繋いで返事の形を確かめていない**。上の各 URL と返事の形（`/chain/last-block` の `height`・`timeStamp`、`/node/peer-list/*` の `data` 配列、`/node/info` の `identity.name`・`metaData.version`・`metaData.platform`、`/status` の `code`）は NIS1 の API の理解で書いたもの。`npm ci` のあとにビルドし、メインネットとテストネットでそれぞれ開いて確かめること。zh・ko・ru の追加3キーは機械的な訳で、母語話者の確認はしていない

## v230: Symbol にも署名付きメッセージ（作成と検証）
- NEM の「署名付きメッセージ」と同じ仕組みを Symbol 側に追加。文章（UTF-8 のバイト列そのもの）にアカウントの秘密鍵で署名し、署名と公開鍵から「この公開鍵の持ち主が、この文章に署名した」ことを確かめる。トランザクションではないので、ブロックチェーンには何も送らず、手数料もない。入り口は サービス → 署名付きメッセージ（Symbol のサービスは「アポスティーユ」「DNS」「署名付きメッセージ」「NEMonster」）。画面は NEM と同じ2タブ・2カラム（署名を作成／署名を検証）
- 署名は `lib/symbol/crypto.ts` の既存の `signData` / `verifySignature`（Symbol SDK v3、Ed25519 / SHA-512）をそのまま使う。出した署名は、表示する前に公開鍵で検証する（合わない署名は渡さない）
- 共有用の JSON は NEM と同じ形で、種別だけ違う: `{"kasane":1,"kind":"symbol_signed_message","data":{"message","publicKey","signature"}}`（QR・コピー・.json 保存）。`{"message","publicKey","signature"}` だけの JSON も読める。**NanoWallet 形式と絵文字の符号化の違いは Symbol 側には無い**（署名の対象は正しい UTF-8 だけ）
- **NEM と Symbol は署名方式が違う**（NEM は Keccak-512、Symbol は SHA-512）ので、同じ秘密鍵でも公開鍵・署名が違い、NEM の署名は Symbol の検証に通らない（逆も同じ）。検証欄に NEM の署名付きメッセージ（KASANE の封筒・NanoWallet 形式）を貼ったときは、「読めません」ではなく「NEM のものです。NEM に切り替えて検証してください」と出す（`detectOtherChainSignedMessage`）
- Ledger のプロファイルは選べない（Symbol の Ledger アプリはトランザクションに署名するもので、任意のバイト列には署名しない）。閲覧用プロファイルも不可。`useSigningAccounts` に `noLedger` を追加（既定は今まで通り）
- 追加: `lib/symbol/signedMessage.ts`（形式・共有 JSON・NEM との見分け。SDK なし）、`pages/signmsg/SymbolSignedMessage.tsx`、`dev-tests/symbol-signed-message.test.ts`（33項目）、`dev-tests/symbol-signed-message-sign.test.ts`（RFC 8032 の既知の答えなど）
- 変更: `router.tsx`（`/signed-message` を `ByChain` に。それまで NEM 専用で、Symbol は Home に戻していた。mijin は `/service` と同じく Home に戻す）、`pages/service/ServiceHub.tsx`（Symbol のタイルに署名付きメッセージ）、`pages/offline/signingAccounts.ts`、`i18n/messages.json`・`i18n/{zh,ko,ru}.json`（`signmsg.*` の3キー。ほかの文言は NEM と共用）、`docs/FEATURES.md`
- **確認したこと**: `dev-tests/symbol-signed-message.test.ts` の33項目は通った（`nem-signed-message.test.ts` も通る）。変更したファイルの構文（TypeScript の構文解析）、取り込んだ名前が相手のファイルに実在すること、画面が使う翻訳キーが ja・en・zh・ko・ru に揃っていることを確かめた。署名テストで使う既知の答え（RFC 8032 の TEST 2、日本語・改行を含む文章）は、標準の Ed25519 実装（Python の `cryptography`）で作った値と照合してある
- **確認できていないこと（重要）**: この環境には `node_modules` が無いので、**`tsc -b`・`vite build`・`oxlint` と `dev-tests/symbol-signed-message-sign.test.ts` は実行していない**。画面（`SymbolSignedMessage.tsx`）も実際には動かしていない。署名テストは、Symbol SDK の署名が標準の Ed25519（SHA-512）と一致するという前提で書いてあるので、`npm ci` のあとに `npx tsx dev-tests/symbol-signed-message-sign.test.ts` を走らせて確かめること。zh・ko・ru の追加3キーは機械的な訳で、母語話者の確認はしていない
- 未対応: Ledger での署名、マルチシグ名義での署名（鍵が1つに決まらないため）、他のウォレット（SSS Extension など）が出す署名付きメッセージとの互換（形式が決まっていない）

## v229: Symbol にも DNS（ネームスペースにサイトのアドレス・連絡先を紐づけ）
- NEM の DNS と同じしくみを Symbol 側に追加。ネームスペースごとに「ポインタアカウント」が決まり（秘密鍵は NEM と同じ式 = Keccak-256( SHA-256( 名前 ) )、アドレスは Symbol の鍵から作る）、**持ち主がポインタアカウントへ送った、モザイクなしの送金のメッセージ**（NEM と同じ JSON、`"dns":"yes"` が目印）が DNS レコードになる。検索は、持ち主が署名した最新のものだけを採る（持ち主以外の DNS 形式のメッセージは無視）。入り口は サービス → DNS（Symbol のサービスは「アポスティーユ」「DNS」「NEMonster」）。画面は NEM と同じ検索・設定の2タブ
- メッセージの JSON は NEM の `buildNemDnsMessage` / `parseNemDnsMessage` を共用するので、書式は NEM と同じ。Symbol では先頭に種別バイト `00` が付く
- **マルチシグが持ち主のネームスペース**にも対応。登録は、マルチシグ名義のアグリゲートの中の送金として送る（自分の署名だけで足りれば complete、足りなければ bonded＋ハッシュロック。`planApproval` / `submitMultisig`）。検索は、通常の送金の一覧と `embedded=true` の一覧の両方を見て、新しい方（ブロックの高さ、同じなら順番）を採る。Ledger のプロファイルは自分のネームスペースのみ（モザイクなしの送金なので署名できる。マルチシグ名義は不可）
- NEM との違い: ①名前はルートも64文字まで（NEM は16）②**「.nem」のような表示用の末尾は付けない**（Symbol では `foo.symbol` が「`foo` の下の子 `symbol`」のことがあり、末尾を取ると別の名前になるため）③メッセージの上限は1023バイト（NEM は1024）④手数料は XYM（送金サイズ×設定の手数料の段階）。マルチシグ名義は NEM の「外側の署名の手数料」ではなく、アグリゲートの手数料（連署の分の余白つき）＋必要ならロック
- 追加: `lib/symbol/dns.ts`（名前・メッセージの読み取り・履歴からの検索。SDK なし）、`lib/symbol/dnsApi.ts`（ポインタのアドレス・照会・手数料・登録）、`pages/dns/SymbolDns.tsx`、`dev-tests/symbol-dns.test.ts`（53項目）、`dev-tests/symbol-dns-tx.test.ts`
- 変更: `router.tsx`（`/dns` を `ByChain` に。それまで NEM 専用で、Symbol は Home に戻していた）、`pages/service/ServiceHub.tsx`（Symbol のタイルに DNS）、`i18n/messages.json`・`i18n/{zh,ko,ru}.json`（`symboldns.*` の8キー。ほかの文言は `nemdns.*` と `apostille.multisig_*` を共用）、`docs/FEATURES.md`
- **確認したこと**: `dev-tests/symbol-dns.test.ts` の53項目は通った。ただしこの環境には `node_modules` が無いので、`@noble/hashes`（keccak_256・sha256）の代わりに、仮の実装（keccak は自作、sha256 は Node の crypto）を一時的に差して走らせた。仮の実装は NanoWallet と同じ鍵の例（`nem`・`kasane`）と一致することを確かめてあり、配布物には入れていない。あわせて、変更したファイルの構文（TypeScript の構文解析）、取り込んだ名前が相手のファイルに実在すること、画面が使う翻訳キーが ja・en・zh・ko・ru に揃っていること（`{{…}}` の差し込みも一致）を確かめた
- **確認できていないこと（重要）**: **`tsc -b`・`vite build`・`oxlint` と `dev-tests/symbol-dns-tx.test.ts` は実行していない**（`symbol-sdk` などの依存が入っていない）。画面（`SymbolDns.tsx`）も実際には動かしていない。さらに、次の点は Symbol REST の仕様の理解で書いたもので、実際のノードで確かめていない — ①`GET /namespaces/{id}` の答えが `meta.active`・`namespace.ownerAddress`（16進）・`namespace.endHeight` を持つこと、子ネームスペースの期限が親に従うこと ②`GET /transactions/confirmed?recipientAddress=…&type=16724&order=desc&pageSize=100&pageNumber=…` と、それに `embedded=true` を足した一覧が、中の送金を `meta.aggregateHash`・`meta.height`・`meta.index`・`meta.timestamp` つきで返すこと（同じブロックの中での新旧は、通常の送金とアグリゲートの中の送金で `meta.index` の意味が違うので、厳密には比べられない。ふつうは高さで決まる）③モザイクなし・平文メッセージ（JSON）の送金をノードが受け付けること、bonded のアグリゲートに載せて連署者が署名できること、Ledger（Symbol アプリ）がそれに署名すること。まずテストネットで、自分のアカウント・マルチシグ（complete と bonded）を1件ずつ、登録 → 検索まで通すこと
- 未対応: ネームスペースの一覧画面からの DNS への入り口（`?name=` で開く入り口は検索タブにあるが、リンクはどこにも無い。NEM も同じ）、Symbol のネームスペースの別名（エイリアス）を使った検索、NEM と Symbol をまたいだ検索。zh・ko・ru の `symboldns.*` は機械的な訳で、母語話者の確認はしていない

## v228: Symbol アポスティーユの未対応分（Ledger・マルチシグ・多言語・mijin 表示）
- **Ledger のプロファイル**：公開のアポスティーユを作れるようにした。デバイスが送金に署名する（`sendSymbolApostille` が `ledgerIndex` を受け取り、`signTransferWith` ＋ `signWithLedger` を使う。通常の送金と同じ経路）。画面では、Ledger のときパスワードの代わりに「Ledger で署名して送る」ボタンを出し、押した直後に接続してから署名する。**署名つき（非公開）と更新は Ledger では作れない**（ファイルのハッシュへの署名と、そこから決まる専用アカウントに、鍵そのものが要る。デバイスは鍵を出さず、任意のハッシュにも署名しない）。作成画面にその旨を表示
- **マルチシグアカウントの名前で公証**：作成画面に「送信元」（Symbol のみ。連署者になっているマルチシグアカウントがあるとき）を追加。選ぶと、公開のアポスティーユを、そのアカウントの名前の送金（アグリゲートの中の1件）として送る。`planApproval` で自分の署名だけで足りるか（complete）、ほかの署名が要るか（bonded＋ハッシュロック）を決め、費用は `quoteMultisigCost`（アグリゲートの手数料＋ロックの手数料。預けるロック額は手数料に含めず別に表示）。bonded のときは、結果に「ほかの連署者の署名待ち」を出す。履歴には、所有者・送信元ともマルチシグアカウントのアドレス、取引ハッシュはアグリゲートのハッシュを保存する。署名つきと更新は作れない（専用アカウントを決める鍵がマルチシグアカウントに無い）
- エクスプローラー・監査：アグリゲートの中の送金も扱う。エクスプローラーは `embedded=true` の一覧も取り、アグリゲートのハッシュ（`meta.aggregateHash`）で並べる。監査は、アグリゲートのハッシュで引いたとき、答えに入っている中の送金（`transaction.transactions`）からアポスティーユを読み、署名者は中の送金の署名者（＝マルチシグアカウント）にする
- **mijin v2 の証明書**：「MAINNET」と出ていたのを「MIJIN」に（`lib/apostilleCertificate.ts` のネットワークを `mainnet | testnet | mijin` に）
- **zh・ko・ru**：`apostille.*` の86キー（Symbol 版で足したものと、今回の新しい9キーを含む）を中国語・韓国語・ロシア語に訳した。`{{…}}` の差し込みは全キーで英語と一致することを確認。NEM 側の画面も同じキーなので、NEM でもこの言語で出る（それまでは zh・ko・ru には `apostille` が1つも無く、すべて英語だった）。NEMonster for Symbol の `*_symbol` キーは今回も英語のまま
- 変更: `lib/symbol/tx.ts`（マルチシグの内側の送金に `rawMessage`、`multisigRawTransferAggregateSize`）、`lib/symbol/apostilleApi.ts`、`pages/apostille/ApostilleCreate.tsx`、`lib/apostilleCertificate.ts`、`i18n/messages.json`（ja・en に9キー）、`i18n/{zh,ko,ru}.json`、`dev-tests/symbol-apostille.test.ts`（マルチシグの項目を追加）、`docs/FEATURES.md`
- **確認できていないこと（重要）**：この環境にはネットワークが無く `npm ci` が終わらないため、**`tsc -b`・`vite build`・`oxlint`・テストはどれも実行していない**。確認したのは、依存なしで走らせた `tsc`（型定義が無いので参考程度）で、変更したファイルに「使っていない変数」や名前の間違いが出ないことだけ。追加したテストも未実行。さらに、次の点は Symbol REST の仕様の理解で書いたもので、実際のノードで確かめていない — ①アグリゲートを `GET /transactions/confirmed/{hash}` で引いたとき、答えに中の送金（`transactions`）が入っているか ②`embedded=true` と `recipientAddress`・`type` を組み合わせた一覧が、中の送金を返し、`meta.aggregateHash` を持つか ③bonded のアグリゲートにメッセージ入りの送金を載せて、連署者が署名できるか ④Ledger（Symbol アプリ）が、モザイクなしでバイナリのメッセージの送金に署名するか。まずテストネットで、Ledger・自分のアカウント・マルチシグ（complete と bonded）を1件ずつ通すこと
- 未対応: Ledger のプロファイルからのマルチシグ公証、マルチシグ・Ledger での署名つき公証、所有権の移転（NEM と同じ）、NEM 側の Ledger・マルチシグ公証、NEMonster for Symbol の zh・ko・ru

## v227: Symbol にもアポスティーユ（公証）
- NEM のアポスティーユと同じ仕組みを Symbol 側に追加。ファイルのハッシュ（公開）またはハッシュへの署名（署名つき＝非公開）を、**モザイクを含まない送金のメッセージ**として Symbol のブロックチェーンに残す。作成・監査・履歴・エクスプローラー（Home のリボン）・更新・証明書・ZIP は NEM と同じ画面で、チェーンに合わせて動く。入り口は サービス → アポスティーユ（Symbol のサービスは「アポスティーユ」と「NEMonster」）と、Home の「アポスティーユ」リボン
- メッセージは NEM と同じ（`FE 4E 54 59`＋ハッシュ種別＋ハッシュ／署名）。違いは4つ
  - Symbol の送金のメッセージは先頭に種別バイトが付くので、実際に載るのは `00`＋アポスティーユのメッセージ（70バイト前後）
  - 署名は Symbol の鍵（Ed25519/SHA-512）。同じ秘密鍵でも NEM の署名とは別物で、NEM の記録を Symbol の方式では検証できない（逆も）。ハッシュは NEM と同じ（SHA3 は Keccak）ので、公開のメッセージは NEM と同じバイト列
  - 専用アカウントの決め方は NEM と同じ（自分の鍵でファイル名の SHA-256 に署名 → 下位32バイトが秘密鍵）。Symbol の鍵で計算する
  - **公証用のシンクアカウントは KASANE が決めた**（NEM のような既存の決まりが Symbol には見つからなかった）。`SHA3-256("KASANE apostille sink " + ネットワークのバイト)` を「公開鍵」とみなしたアドレスで、誰も秘密鍵を持たない。ネットワークのバイトから毎回計算するので、メインネット・テストネット・mijin v2 のどれでも同じ式。**ほかのウォレットが別のシンクを使えば、お互いのエクスプローラーには出ない**
- 手数料は Symbol の手数料（XYM。設定の「手数料の既定値」の段階）。送金サイズ（160＋1＋メッセージ）×倍率。NEM は固定の XEM のまま
- 履歴の保存先はチェーンごと（NEM は従来の `APOSTILLE_NTY_<ネットワーク>` のまま、Symbol は `APOSTILLE_NTY_SYMBOL_<ネットワーク>`）。Symbol の取引履歴では、アポスティーユの送金のメッセージ（ハッシュ・署名で文字ではない）は `[Apostille]` と表示
- 画面の共通化: `lib/apostilleChain.ts`（チェーンごとの違い＝署名・送金・手数料・宛先・記録の読み方・リンク・エラーを1か所に）。画面（`pages/apostille/*`）は NEM か Symbol かを知らずに、ここを呼ぶ
- 追加: `lib/symbol/apostille.ts`（シンク・メッセージ・専用アカウント・検証）、`lib/symbol/apostilleMessage.ts`、`lib/symbol/apostilleApi.ts`（取引の照会・エクスプローラーの一覧・送信）、`lib/apostilleChain.ts`、`dev-tests/symbol-apostille.test.ts`（69項目）
- 変更: `lib/symbol/tx.ts`（`rawMessage`＝種別バイト込みのメッセージ、`transferSizeForMessageField`）、`lib/symbol/api.ts`（`SendTransferInput.rawMessage`、履歴の表示）、`lib/nem/apostille.ts`（`hashByVersion` を公開、`verifyApostille` に署名の検証方法を渡せるように）、`lib/nem/apostilleStore.ts`、`lib/apostilleCertificate.ts`（チェーン名）、`pages/apostille/*`、`pages/service/ServiceHub.tsx`、`pages/top/Home.tsx`、`router.tsx`、`i18n/messages.json`（ja / en）
- 確認したこと: `npm run build`（tsc -b と vite build）、`oxlint`、新規テスト69項目、既存のアポスティーユ・NEMonster・手数料・履歴のテスト
- **制限（Symbol のノードにもブラウザにもつなげなかったので、実機では動かしていない）**: 次の4点は、Symbol REST の仕様の理解で書いたもので、実際のノードで確かめていない — ①`GET /transactions/confirmed/{hash}`（監査）②`GET /transactions/confirmed?recipientAddress=…&type=16724&order=desc&pageSize=25&pageNumber=…`（エクスプローラー。`meta.timestamp` を時刻に使う）③モザイクなし・バイナリのメッセージの送金をノードが受け付けること（モザイクなしは NEMonster が使っているが、バイナリのメッセージは初めて）④手数料の見積もりと実際のサイズの一致（テストでは一致）。まずテストネットで1件公証して、監査・エクスプローラー・履歴まで通してから使うこと
- 未対応: マルチシグ・アグリゲート内での公証、所有権の移転（NEM と同じ）。Ledger のプロファイルでは使えない（NEM と同じ）。mijin v2 の証明書は「MAINNET」と出る（テストネットか否かだけで分けているため）。zh・ko・ru は英語のまま

## v226: Symbol 版の名前を「NEMonster for Symbol」に
- 「サービス」の画面のタイルは、「NEMonster」の下に改行して「for Symbol」（`ChoiceCard` のタイトルで `\n` を改行として表示するようにした。ほかのカードは改行を含まないので変わらない）
- NEMonster の画面の見出しは「NEMonster for Symbol」（NEM は「NEMonster」のまま）
- 変更: `components/ChoiceCard.tsx`、`pages/service/ServiceHub.tsx`、`pages/nem/NemMonster.tsx`
- 制限: ビルド・ブラウザでの確認なし

## v225: 同期が遅れているノードを使わない（エクスプローラと残高が食い違う件）
- 症状: エクスプローラ（symbol.fyi）では 3.6969 XYM なのに、KASANE は 0 XYM。診断ログでは、選ばれたノード（sym-main-01.opening-line.jp）が `GET /accounts/… no resource exists`（404）と答えていた
- 見立て: 内蔵のノード確認は「健全（apiNode/db が up）」と「同じネットワーク」しか見ておらず、チェーンに遅れているノードも通していた。遅れたノードは古い状態を返すので、あとから届いた残高が 0（404）に見える。承認の知らせ（WebSocket）も同じノードから来るので、遅れて届き、効果音や残高の反映が遅れる原因にもなる。**ただし、このノードが実際に遅れているかどうかは未確認**
- 直し方: ノードの最新ブロックが、そのノード自身のネットワーク時刻より3分以上古ければ、使わない（`lib/symbol/api.ts` の `nodeLagMs` / `probeNode`）。端末の時計は使わないので、端末の時計がずれていても全ノードが遅れて見えることはない。調べられなかったときは、そのノードを除外しない。除外したノードは診断ログに `…は同期が遅れているため使わない` と出る
- 手で選んだノード（設定 > ノード）は、これまでどおり確認なしで使う
- 変更: `lib/symbol/api.ts`
- 制限: ビルド・ブラウザでの確認なし

## v224: 応答のないノードを、数分のあいだ確認し直さない
- ブラウザのコンソールに `指定されたホスト名のサーバが見つかりませんでした (health / info)` が何度も出ていた。ノード一覧や内蔵リストにある、もう存在しないホストへの確認（`/node/health` と `/node/info`）が、ノード探索のたびにやり直されていたため。確認に失敗したノードは5分間は確認し直さない（全部が失敗したときは、記憶を捨ててやり直す）。`lib/symbol/api.ts` の `firstHealthy`
- コンソールの `404 (アドレス)` は、そのアドレスがチェーン上にまだ無いときのノードの正常な答え（ブラウザは 4xx をすべてエラーとして表示する）。残高は 0 として扱っている。消せない
- 制限: ビルド・ブラウザでの確認なし

## v223: 診断ログから見つけた2点（ノード選びの重複、切り替え直後の誤った相手への通信）
- ノード選びの重複: 診断ログで、切り替えた直後に `testnet: using ...` が同じ瞬間に何度も出ていた（同時に始まった通信が、それぞれ全ノードを確認していた。途中で別のノードに替わる原因にもなる）。同時に始まった探索は1つにまとめる（`lib/symbol/api.ts` の `resolveNode`）。失敗のあとの「選び直し」だけは別に動く
- 切り替え直後の誤った相手への通信: ログに NEM ノードへの `HTTP 400: address must be valid` があった。チェーンが NEM に替わった直後、ライブ更新（`components/LiveUpdates.tsx`）がまだ Symbol のアドレスを持ったまま NEM ノードに問い合わせていた（逆向きも同じ）。追うアカウントを、調べたときのチェーン・ネットワークと一緒に持ち、合っているときだけ接続する
- ログの読み方（コードは変えていない）: `GET /accounts/... no resource exists` は「そのアドレスはチェーン上にまだ一度も使われていない」というノードの正常な答え（残高 0）。行末の `(retrying)` は表示だけで、404 は再試行していない
- 変更: `lib/symbol/api.ts`、`components/LiveUpdates.tsx`
- 制限: ビルド・ブラウザでの確認なし

## v222: 残高がすぐ反映されない・メインネット⇔テストネットの切り替えがすぐ効かない、を修正
- 切り替え（原因はコードで確認）: Home の再読み込みが `[chain]` だけで動いていて、同じチェーンの中でのネットワーク切り替え（Symbol メイン⇔テスト）では動かなかった。画面に前のネットワークのアドレス・残高が残ったままだった。`[chain, network]` にし、切り替えた直後は前のネットワークの残高を消して読み込み中にする。読み込み中にまた切り替えたときは、前のネットワークの答えを捨てる
- 切り替えた直後のノード選び: 自動選択は「公開ノード一覧の取得（最大6秒待つ）→ そのあと各ノードの確認」の順だったので、初めて使うネットワークの最初の通信が遅かった。内蔵ノードの確認を一覧の取得と同時に始め、先に返ったほうを使う。ネットワークを切り替えた瞬間にノード選びも始める（`store/appStore.ts`）
- 残高（見立て。実機で未確認）:
  - 承認の知らせ（WebSocket）はノードの REST のデータベースより少し早く届くことがあり、1.5秒後の読み直しでは古い残高を読むことがあった。承認の知らせのあと、6秒後にもう一度読み直す（`components/LiveUpdates.tsx`）
  - 画面がバックグラウンドにあった間に知らせを取りこぼしたときのため、画面が前面に戻ったときにも読み直す
  - 読み込みが重なったとき、遅れて返った古い答えが新しい残高を上書きしないようにした（`hooks/useSymbolBalance.ts`）
- 変更: `pages/top/Home.tsx`、`hooks/useSymbolBalance.ts`、`components/LiveUpdates.tsx`、`lib/symbol/api.ts`、`store/appStore.ts`
- 制限: **ビルドもブラウザでの確認もしていない**。残高が遅れる原因が上の見立てと違えば、まだ遅れる

## v221: 効果音（ブロードキャスト時の ding・承認時の ding2）が鳴らなくなっていたのを修正
- 原因: セキュリティ強化で入れた Content-Security-Policy に `media-src` が無く、`default-src 'self'` にフォールバックしていた。ビルドは単一HTML（`assetsInlineLimit` が大きい）で音声ファイルも `data:` URI になるため、`data:` を許可していない CSP に音をブロックされていた（画像は `img-src` に `data:` があるので表示できていた）
- 直し方: `media-src 'self' data: blob:` を追加（`vite-csp.ts` の `buildCsp`、開発用の `index.html` も同じに）。再生のコード（`components/LiveUpdates.tsx`）は変えていない
- 確認: JSON の読み込みのみ。**ビルドして鳴るかは未確認**（この環境にはブラウザも依存パッケージも無い）
- 確認のしかた: `npm run build` → ビルド後の `index.html` の CSP に `media-src` があること。送金で、送信時に ding、承認時に ding2 が鳴ること（設定の「効果音」がオンで、ページを一度タップしたあと）

## v220: NEMonster を Symbol でも遊べるように
- 「サービス」(`/service`) を Symbol にも出し、Symbol のタイルは「NEMonster」だけ（mijin・閲覧用・Ledger のプロファイルでは出さない）
- 仕組みは NEM 版と同じ作り。ただし Symbol には公式の NEMonster がないので、KASANE 独自の版（NEM のコレクションとは別）
  - 専用の宛先（シンク）: 秘密鍵 ＝ SHA3-256(`"NEMonster-Symbol-" + アドレス`) から鍵ペアを作り、そのアドレス（`lib/symbol/nemonster.ts` の `symbolNemonsterSinkAddress`）。ネットワーク（メイン/テスト）ごとに別のアドレス
  - 「捕まえる」＝その宛先へ **モザイクなし（0 XYM）の転送** を送る（メッセージなし。手数料は 160 バイト分、ノードの手数料倍率で決まるので画面を開いたときに見積もる）
  - コレクション ＝ REST の `/transactions/confirmed?recipientAddress=宛先&signerPublicKey=自分` の取引ハッシュ（アグリゲートに入ったものは `embedded=true`）＋ 最初の仲間。未承認分は `/transactions/unconfirmed` で「捕獲中」に数える
  - モンスターの姿は NEM 版と同じ `monsterFromHash`（Symbol のハッシュも 64 桁の大文字 16 進）
- モザイクなしの転送を通すため、`TransferParams` / `SendTransferInput` に `allowNoMosaics` を追加（既定は今までどおり、モザイク 0 個は `no_mosaics` で拒否）
- 画面 `NemMonster.tsx` はチェーンに合わせて切り替わる（手数料・説明文・エラー文・エクスプローラのリンク）。文言は `nemonster.*_symbol`（i18next の context）を 5 言語に追加
- 変更: `lib/symbol/nemonster.ts`（新規）、`lib/symbol/tx.ts`、`lib/symbol/api.ts`、`pages/nem/NemMonster.tsx`、`pages/service/ServiceHub.tsx`、`router.tsx`、`components/NavigationDrawer.tsx`、`i18n/*.json`、`dev-tests/nemonster-symbol.test.ts`（新規）
- 未対応: 閲覧用プロファイルでの図鑑の表示、Ledger での捕獲、マルチシグアカウントからの捕獲、2,000 匹を超えるコレクション
- 制限: **ブラウザでも `tsc` でも動かしていない**（この環境に依存パッケージが無く、ネットワークも使えなかった）。手元で `npm run build` と `npx tsx dev-tests/nemonster-symbol.test.ts` を実行してから使うこと

## v219: 閲覧用プロファイルでは、ネットワーク選択をできないように
- サイドメニュー上部のロゴ（「Symbol Mainnet」など）を押しても、切り替えメニューが開かない。切り替えを示す上下の小さなマークも出さず、マウスを載せても色は変わらない。いまのネットワークの表示だけ残る
- 「設定 > ネットワーク選択」のカードは、いまのネットワークを表示するだけで、押しても開かない
- 対象は閲覧用だけ。通常のプロファイルと Ledger のプロファイルは、これまでどおり選べる
- 変更: `src/components/NavigationDrawer.tsx`、`src/pages/settings/SettingsTop.tsx`
- 注意: ロゴのメニューは Symbol / NEM の切り替えも兼ねているので、閲覧用では、チェーンの切り替えもできなくなる
- 確認: `tsc -p tsconfig.app.json --noEmit` 通過
- 制限: **ブラウザで動かしていない**

## v218: 「新しいプロファイルを追加」から、「すでにプロファイルをお持ちですか？ 保存済みのプロファイルを開く」を削除
- 画面上部の1行（と、そのリンク）をなくした。保存済みのプロファイル一覧には、左上の戻る矢印から戻れる
- 翻訳キー `wallet.new_have_profile` / `wallet.new_login_link` も5言語とも削除
- 変更: `src/pages/wallet/WalletNew.tsx`、`src/i18n/*.json`
- 確認: `tsc -p tsconfig.app.json --noEmit` 通過
- 制限: **ブラウザで動かしていない**

## v217: プロファイル選択で、閲覧用のカードだけ大きくなるのを修正
- 原因: 閲覧用のカードだけ、いちばん下に「閲覧用 · Symbol」の補足の行があり、その分だけ縦に伸びて、ほかのカードとそろっていなかった
- 直し方: 補足の行をカードの下端に浮かせて置くようにし（`ChoiceCard` に `hintFloating` を追加）、高さが増えないようにした。閲覧用でも、ふつうのプロファイルと同じ高さになる
- 変更: `src/components/ChoiceCard.tsx`、`src/pages/wallet/WalletSelect.tsx`。「新規プロファイル」の選択画面など、ほかの画面のカードは変えていない
- 確認: `tsc -p tsconfig.app.json --noEmit` 通過
- 制限: **ブラウザで動かしていない**（補足の行と本文が近づきすぎないかは未確認）

## v216: 「リカバリーフレーズ」を「ニーモニックフレーズ」に統一、RaccoonWallet由来の文言をKASANE向けに変更
- 日本語の表記を「ニーモニックフレーズ」に統一した（`リカバリーフレーズ` を全て置き換え。「ニーモニックフレーズ（リカバリーフレーズ）」のような併記は「ニーモニックフレーズ」だけに）
- プロファイル作成の最初の画面の見出し: 「ようこそ、お客人」→「ウォレットの作成」（「ようこそ、KASANE Walletへ。」は本文に残っている）
- インポート画面の説明: 「開けゴマ！」の行を削除。「あなたのアカウントをKASANE Walletにリンクします！」→「入力したニーモニックフレーズから、KASANE Walletにアカウントを復元します。」（秘密鍵のみの場合は「入力した秘密鍵のアカウントを、KASANE Walletに追加します。」）
- 変更: `src/i18n/messages.json`（日本語のみ）、コメント数か所、`docs/*.md`
- 変えていないもの: 英・韓・露・中の翻訳
- 確認: `tsc -p tsconfig.app.json --noEmit` 通過
- 制限: **ブラウザで動かしていない**

## v215: 初回起動時の使い方ガイド（ポップアップ）を廃止
- はじめてウォレットを開いたときに出ていた「使い方」のポップアップ（4ステップ）をなくした。`/top?guide=1` で開く経路も同じく無くなった
- 残したもの: 「バックアップ注意」のモーダル（ニーモニックフレーズを未バックアップのアカウントでホームを開いたときに出る）は、これまでどおり
- 変更: `src/components/HomeGuides.tsx`（ウィザード部分を削除）、`src/lib/onboarding.ts`（`kasane.guideWizardSeen` の読み書きを削除）、`src/i18n/*.json`（`guide.skip` / `next` / `finish` / `step1〜4`）、`docs/FEATURES.md`
- 端末に残っている `kasane.guideWizardSeen` は、読まれなくなるだけで害はない
- 確認: `tsc -p tsconfig.app.json --noEmit` 通過
- 制限: **ブラウザで動かしていない**

## v214: サイドメニューの縮小⇔展開の切り替えで、変な動きが出るのを修正
- 原因: 切り替えのたびに中身が作り直されていた。(1) 「KASANE」の文字とネットワーク名が、展開の瞬間にいきなり現れ、縮小の瞬間にいきなり消えた (2) ネットワーク名が、幅が狭い間は1文字ずつ折り返されて縦に伸び、下のメニューが一瞬ずれた (3) 丸いロゴが、縮小用と展開用の別の部品に差し替わり、横に約4px・縦に約4pxずれた (4) メニューの項目名が `display: none` の切り替えで、その場で出たり消えたりした
- 直し方: 縮小でも展開でも**同じ部品**のままにして、幅が変わるのに合わせて、メニューの枠で切り取る（ワイプ）ようにした。項目名・ロゴの文字・ネットワーク名は、いつも表示しておき、縮小のときは枠の外に出て見えなくなる（透明度も0.25秒に合わせて変える）。ネットワーク名は、展開したときの幅で最初から並べるので、途中で折り返しが変わらない。丸いロゴは、縮小でも展開でも同じ位置（左から36px）
- 変更: `src/components/NavigationDrawer.tsx` だけ
- 確認: `tsc -b` 通過、oxlint 警告0。縮小のとき、丸いロゴを押すとネットワーク選択が開き、ツールチップが出るのは、これまでどおり
- 変わった見た目: 縮小のとき、丸いロゴの位置が約4px下がった（展開のときと同じ高さにそろえたため）。縮小のときは、ロゴにマウスを載せても背景は付かない
- 変えていないもの: 右側のページの余白のアニメーション（0.25秒）
- 制限: **ブラウザで動かしていない**（動きは未確認）

## v213: 「このアプリについて」の内部の名前も「リンク集」に
- 画面のアドレスを `/about` → `/links` に、ページを `pages/about/About.tsx` → `pages/links/Links.tsx` に、翻訳の見出しを `about.title` → `links.title`（日・英・韓・露・中）に、カスタムテーマの画像の名前を `navAbout` → `navLinks`、CSSの変数を `--kasane-image-nav-about` → `--kasane-image-nav-links` に変えた
- **古い名前もそのまま読める**: v212 までに保存したテーマ（`navAbout`）と、書き出したCSS（`--kasane-image-nav-about`）は、読み込むときに新しい名前として扱う（両方あるときは新しい名前が優先）。書き出すCSSは新しい名前だけ。古いブックマーク（`#/about`）は `/links` に飛ぶ
- 変更: `src/router.tsx`、`src/pages/links/Links.tsx`、`src/components/NavigationDrawer.tsx`、`src/theme/customTheme.ts`、`src/i18n/*.json`、`dev-tests/custom-theme.test.ts`（古い名前を読むテスト4件を追加）、コメント2か所
- 確認: `tsc -b` 通過。`custom-theme`・`custom-theme-image`・`custom-theme-one-theme`・`custom-theme-store` の各テスト通過
- 注意: `dev-tests/links.test.ts` の「NEM testnet: links unchanged」が失敗する（テストは6件を期待、実際は5件でエクスプローラーなし）。今回の変更とは関係なく、そのまま
- 制限: **ブラウザで動かしていない**

## v212: カスタムテーマの「このアプリについて」を「リンク集」に
- サイドメニューの項目は、もともと「リンク集」（公式リンクのタイル）だったので、カスタムテーマの画像の一覧の名前を合わせた。「サイドバーのアイコン：このアプリについて」→「サイドバーのアイコン：リンク集」（英語は About → Links）。docs/FEATURES.md の説明も同じように直した
- 変更: `src/theme/customTheme.ts`（表示名のみ）、`src/components/NavigationDrawer.tsx`（コメントのみ）、`docs/FEATURES.md`
- 変えていないもの: 保存済みのテーマとCSSが使えなくならないよう、内部の名前（`navAbout`・`--kasane-image-nav-about`）はそのまま
- 制限: **ブラウザで動かしていない**。型チェックとテストも、この環境では実行していない（表示名の文字列を変えただけ）

## v209: カスタムテーマに、保存するときに名前を付けられるように
- アップロードしたCSSを保存するとき、「新しいテーマの名前」の欄が出る（はじめはファイル名が入っていて、40文字まで書き換えられる）。空にすると「カスタム N」になる。「新しいテーマとして保存して使う」で、この名前で保存される
- 保存したあとの名前の変更は、これまでどおり、一覧の鉛筆ボタン（名前を変える）でいつでもできる。「選んでいるテーマを置き換える」では、名前は変わらない
- 変更: `src/components/CustomThemeDialog.tsx`、`src/i18n/messages.json`（`custom_theme_new_name_label`・`custom_theme_new_name_hint`。日・英）、`docs/FEATURES.md`
- 確認: `tsc -b` 通過、既存のテスト通過
- 制限: **ブラウザで動かしていない**（入力欄の見た目は未確認）

## v208: カスタムテーマを10個まで保存できるように。ひな形はダークだけに
- **カスタムテーマを10個まで保存**できるようにした（これまでは1つ）。「カスタムテーマの設定…」の上に、保存したテーマの一覧が出る。1つごとに、使う（使用中の印つき）・名前を変える・CSSをダウンロード・削除（確認あり）。アップロードは「新しいテーマとして保存して使う」（10個あるときは不可）か「選んでいるテーマを置き換える」。保存したテーマは、設定のテーマ一覧・スタート画面・プロファイル選択の切り替えに、名前で並ぶ（選ぶだけで切り替わる）
- **ひな形は、ダークだけ**にした（「ひな形のもとにするテーマ」の選択を無くした）。ひな形のダウンロードは、「ひな形（ダーク）をダウンロード」の1つ
- 保存したテーマの書き出し（`buildThemeCss`）は、**設定してある値だけ**を書く。標準の色（チェーンごとに違う）を、別のチェーンの色として固定してしまわないため。画像と、チェーンごとの上書きのブロックも書き、読み直すと同じテーマに戻る
- 画像は、いま選んでいるテーマに付く。保存したテーマがないときは、1つ目の画像で新しいテーマが作られる。画像の上限は、1つのテーマで合計160万文字のまま、10個の合計で320万文字を足した（localStorage に収めるため）
- 保存の形: `customTheme`（1つ）→ `customThemes`（一覧。id・名前つき）と `customThemeId`（選んでいるテーマ）。**前の版の1つのテーマは、一覧の1つ目として引き継ぐ**。開くときに、壊れた項目・10個を超える分・id の重なり・画像の合計を超える分は、検証して捨てる（`sanitizeSavedThemes`）
- 変更: `src/theme/customTheme.ts`（`SavedCustomTheme`・`MAX_CUSTOM_THEMES`・`sanitizeSavedThemes`・`buildThemeCss`）、`src/store/appStore.ts`（`customThemes`・`customThemeId`・`saveCustomTheme`・`selectCustomTheme`・`renameCustomTheme`・`removeCustomTheme`・`selectActiveCustomTheme`）、`src/theme/useKasaneTheme.ts`、`src/theme/useThemeChoices.ts`（新規：テーマの選び方を共通に）、`src/components/CustomThemeDialog.tsx`（作り直し）、`src/components/LanguageThemeControls.tsx`、`src/pages/settings/SettingsTop.tsx`、`src/i18n/messages.json`（日・英）、`dev-tests/custom-theme.test.ts`（161項目）、`dev-tests/custom-theme-store.test.ts`（新規、19項目）、`docs/FEATURES.md`
- 確認: `tsc -b`・`vite build` 通過。上のテストと、画像・アカウント・ネームスペースの既存テストも通過
- 制限: **ブラウザで動かしていない**。ダイアログの見た目（一覧・名前変更・削除の確認）と、画像の実際の描き直しは未確認。1つのテーマの「置き換え」は、チェーンごとの上書きも含めてアップロードしたCSSの内容に置き換わる（画像だけは、CSSに書いていないものが残る）

## v207: カスタムテーマで、ロゴ・サイドメニューのアイコン・背景・残高カードの画像を差し替えられるように
- 「カスタムテーマの設定…」に「画像（ロゴ・アイコン・背景・残高カード）」の欄を追加。15か所（ロゴの六角形、ロゴの「KASANE」の文字、背景、残高カード、サイドメニューのアイコン11個）を、ファイルを選んで差し替えられる。1つ目の画像で、カスタムテーマが作られ、「カスタム」に切り替わる。位置ごとに、変更・削除、全部消す、使用量の表示
- 背景は背景色を `--kasane-background-dim`、残高カードは黒を `--kasane-hero-dim` の濃さで重ねる（新しい変数。ひな形に追加）
- CSS にも `--kasane-image-*: url("data:image/png;base64,...")` で書ける。ひな形には、画像の名前と大きさの説明をコメントで入れ、設定済みの画像は変数として書き出す。アップロードしたCSSが触れない画像は、いまの画像のまま（`none` で消す）。CSSの上限は100KB→3MB
- **画像は、描き直してから保存する**（`src/theme/imageProcessing.ts`）。選んだファイル、または CSS に書かれた data: を、ブラウザで読み、位置ごとの大きさ（アイコン96px・ロゴ640×560・文字1200×300・背景1600px・残高カード1200×900）に収めて canvas に描き、PNG（透過）または JPEG（背景・残高カード）で出し直す。大きければ、品質を下げ、縮めて、文字数の上限（アイコン6万・ロゴ30万・背景70万・残高カード50万、合計160万）に収める。SVG のスクリプトや外部の読み込み、画像のふりをしたファイル、EXIF は残らない。選べるのは PNG・JPEG・WebP・GIF・SVG（12MBまで）。CSS に書けるのは png / jpeg / webp の data: だけ（外のサイトの画像・SVG・gif は不可）で、保存データも、開くときに形式と長さを再検証する
- 画像は、ロゴ（`KasaneMark` / `KasaneWordmark`）とサイドメニュー（`NavigationDrawer`）に、同じ大きさの枠に縦横比を保って入る。背景は `stageBg`、残高カードは `hero` に入る（残高カードの文字の色・影は、そのまま）
- 変更: `src/theme/customTheme.ts`（画像の位置の定義・検証・ひな形・`;` を含む data: の分割）、`src/theme/imageProcessing.ts`（新規）、`src/theme/kasaneTheme.ts`（`kasane.images`・背景・残高カード）、`src/components/kasane/KasaneLogo.tsx`、`src/components/NavigationDrawer.tsx`、`src/components/CustomThemeDialog.tsx`、`src/i18n/messages.json`（日・英）、`dev-tests/custom-theme.test.ts`（画像の検査を追加、149項目）、`dev-tests/custom-theme-image.test.ts`（新規、11項目）、`docs/FEATURES.md`
- 確認: `tsc -b`・`vite build` 通過。`custom-theme.test.ts`・`custom-theme-image.test.ts` 通過（描き直しの流れは、`Image` と canvas を偽物に替えて確認）
- 制限: **ブラウザで動かしていない**。実際の画像の読み込み・canvas への描画・縮小の結果、SVG や GIF の読み込み、ダイアログの見た目、ロゴ・アイコンが枠にどう収まるか、背景・残高カードの見え方は未確認。画像の位置・大きさ（ロゴとアイコンの枠、背景は cover 固定）は変えられない。サイドメニューのアイコンは、選ばれている項目でも色が変わらない（画像のまま）

## v206: カスタムテーマのひな形CSSの文字化けを修正
- 原因: ダウンロードするひな形が BOM なしの UTF-8 だった。Windows のメモ帳など、文字コードを推測するエディタが、これを Shift_JIS として開き、日本語のコメントが文字化けしていた
- 修正: ひな形を **BOM つき UTF-8**（`text/css;charset=utf-8`）で保存するようにした（`saveTextFile` に `bom` を追加。ほかのダウンロードは変えていない）。ひな形の先頭に「UTF-8 です。保存するときも UTF-8 に」の説明も追加
- アップロード側も、文字コードに強くした: UTF-8（BOM の有無は問わない）を基本に、読めなければ Shift_JIS として読む（編集したエディタが Shift_JIS で保存し直しても、値もコメントも壊れない）
- 変更: `src/lib/saveTextFile.ts`、`src/theme/customTheme.ts`（`decodeCssBytes` を追加、先頭の BOM を無視）、`src/components/CustomThemeDialog.tsx`、`dev-tests/custom-theme.test.ts`（文字コードの検査を6項目追加）
- 確認: `tsc -b` 通過、`custom-theme.test.ts` 通過、ダウンロードされる先頭バイトが `EF BB BF`（BOM）であることを確認
- 制限: ひな形はすでにダウンロードした古いファイルでも、そのままアップロードできる（読み込みは変わらない）。ブラウザでの実際のダウンロードは未確認

## v205: カスタムテーマ（ひな形のCSSをダウンロード → 編集 → アップロード）
- 設定 > テーマ に「カスタムテーマの設定…」を追加。ダーク／ホワイト／ビジネス／さくらのいずれかの「いまの値」を書き出したひな形CSS（各項目にコメント付き）をダウンロードし、書き換えてアップロードすると、テーマ「カスタム」として保存・適用される。保存後は、設定のテーマ一覧とスタート画面のテーマ切り替えにも「カスタム」が出る。保存済みのものは、書き出し・削除ができる
- 変えられるのは `--kasane-*` の28項目（ベースの明るさ・背景・文字・アクセント・ボタンのグラデーション・残高カード・サイドメニュー・線・エラーなどの色・角の丸み・フォント）。`:root[data-chain='nem']` のように、チェーン（symbol / nem / mijin / base）ごとの上書きもできる
- **安全のため、アップロードしたCSSはそのままページに入れない**。`--kasane-*` の変数だけを読み、セレクタ・`@import`・`url()`・ほかのプロパティは読み飛ばして、理由と行番号を画面に出す。値は検証して決まった形に直してから保存し、アプリを開くときにも再検証する（`src/theme/customTheme.ts`）
- 変更: `src/theme/customTheme.ts`（新規：項目の定義・読み込み・検証・ひな形の生成）、`src/theme/useKasaneTheme.ts`（新規）、`src/theme/kasaneTheme.ts`（`createKasaneTheme` が `custom` を受け取る。`kasane.look` に、いまの値を持たせた）、`src/store/appStore.ts`（`ThemeMode` に `custom`、`customTheme`・`setCustomTheme`、起動時の再検証）、`src/main.tsx`・`src/components/kasane/KasaneStage.tsx`（カスタムを反映。index.css の色も追従）、`src/components/CustomThemeDialog.tsx`（新規）、`src/pages/settings/SettingsTop.tsx`、`src/components/LanguageThemeControls.tsx`、`src/i18n/messages.json`（日・英）、`dev-tests/custom-theme.test.ts`（新規）、`docs/FEATURES.md`
- 確認: `tsc -b`・`vite build` 通過。`custom-theme.test.ts`（4つのテーマ×4つのチェーンのひな形が、そのまま読み込めて元の見た目に戻ること、危ないCSSが値として入らないこと、チェーンごとの上書き、保存データの再検証、テーマへの反映）通過
- 制限: 画面は**ブラウザで動かしていない**（ダイアログの見た目、ファイル選択、実際の配色は未確認）。さくらの花びらの模様・背景の飾りは、カスタムでは出ない。韓国語・中国語・ロシア語は英語で表示される

## v191: アカウント画面で、アカウントの非表示と、インポートしたアカウントの削除ができない不具合を修正
- 原因: 一覧でアカウントを選ぶと、そのアカウントが「使用中」になる（`selectAccount`）。一方、「アカウントを非表示」「アカウントを削除」のボタンは「使用中のアカウントには出さない」条件（`selected.id !== activeId`）で、保存側の `removeImportedAccount` も使用中のアカウントを拒否していた。そのため、選んだアカウントには必ずボタンが出ず、実際には非表示も削除もできなかった
- 修正: 使用中のアカウントでも、非表示・削除ができるようにした。使用中のアカウントを隠す・消すときは、同じプロファイル・同じチェーンの次のアカウント（デフォルト → 表示中の先頭 → それ以外）に自動で切り替える（`Wallets.leaveActive`）。切り替え先がなければ、隠さない・消さない
- 変わらないこと: デフォルトのアカウントは、これまでどおり隠せず、削除もできない（別のアカウントをデフォルトにすれば可能）。インデックス0のアカウントは隠せない。ニーモニックから導出したアカウントは削除ではなく非表示だけ（いつでも戻せる）
- 変更: `src/lib/storage.ts`、`src/pages/account/AccountPage.tsx`、`src/i18n/messages.json`（`account.delete_failed`の文言。日・英）、`dev-tests/account-hide-delete.test.ts`（新規、12項目、通信なし、通過）
- 確認: `tsc -b` 通過。`account-purge`・`watch-profile` のテストも通過
- 制限: 画面は**ブラウザで動かしていない**

## v190: Symbol オプトインで作ったアカウントを、画面を閉じるときにポップアップで知らせる
- オプトインの体験で、オプトイン先のアカウントを新しく作って Symbol 側に加えた（`addImportedKeyToProfile` の結果が `added`）あと、画面の右上の「閉じる」を押すと、「アカウントを作成しました」のポップアップを出す。内容は、Symbol 側のアカウントとして追加したこと・そのアドレス・Symbol に切り替えるとアカウント画面で見られること・ペーパーウォレットを保管すること。OK で閉じて、サービス画面（`/service`）へ戻る
- すでに同じ鍵のアカウントがあった場合（`shown`）、別のプロファイルにあった場合、追加に失敗した場合は、ポップアップを出さず、これまでどおりすぐ閉じる（画面の中の説明は従来どおり）
- 変更: `src/pages/optin/OptinPage.tsx`、`src/i18n/messages.json`（`optin.account_created_title`・`account_created_message`、日・英。ほかの言語は英語）
- 確認: `tsc -b` 通過
- 制限: 画面は**ブラウザで動かしていない**。「Symbolで開く」ボタンで直接アカウント画面へ移るときは、ポップアップは出さない（画面の中に同じ説明が出ているため）

## v189: ネームスペースの更新を NEM でも Symbol と同じ画面に。Symbol のタブ名と並びを変更
- **NEM**: 「ネームスペースの更新」を、Symbol の更新タブと同じ並びに変更。1列で、説明 → 更新するネームスペース（残り約○日）→ 現在の有効期限 → 延長する期間 → 延長後の有効期限（目安）→ 費用の枠 → 下の「確認画面へ」。確認画面でパスワードを入力して送る（これまでは画面の中の「更新」ボタンですぐパスワードを聞いていた）
  - NEM は1回の更新で必ず1年（365日）延びるので、「延長する期間」は「1年（365日）」の読み取り専用。延長後の有効期限は今の期限 + 365日。対象の判定（期限まで1か月以内か期限切れのルート）、送信、マルチシグ（ノーマル / マルチシグの切り替え）は変えていない
  - 右側にあった説明（手数料・ルート・更新期間）は、上の説明の枠にまとめた
- **Symbol**: タブ名を「更新」から「ネームスペースの更新」に変更（英語は「Renew Namespace」）。並びを「…｜サブネームスペース作成｜ネームスペースの更新｜エイリアス」に入れ替え（これまでは「エイリアス」が先）
- 変更: `src/pages/nem/NemNamespaceRenew.tsx`（作り直し）、`src/lib/nem/namespaceRenew.ts`（`NEM_RENEW_DAYS`・`nemRemainingDays`・`nemExtendedExpiryMs` を追加）、`src/pages/namespace/NamespaceList.tsx`、`src/i18n/messages.json`（`nemns.renew_intro` ほか、`namespace.tab_renew`。日・英）、`dev-tests/nem-namespace-renew.test.ts`（新規）、`docs/FEATURES.md`
- 確認: `tsc -b` 通過
- 制限: 画面は**ブラウザで動かしていない**（見た目は未確認）。NEM の実ノードでの送信も未確認。確認画面の文言は、登録の確認画面（`nemns.confirm_*`）に合わせて新しく作ったもの

## v188: Symbol にネームスペースの更新（期間の延長）のタブを追加
- ネームスペース画面（Symbol）の、いちばん右に「更新」タブを追加。NEM の「ネームスペースの更新」に近い形で、自分のルートネームスペースを選び、延長する日数を入れて送る。Symbol には更新専用のトランザクションがなく、同じ名前でルートをもう一度登録すると今の期限に期間が足される仕組みなので、中身はその登録（`registerNamespace`）。詳細は FEATURES.md「ネームスペースの更新 (Symbol)」
  - 現在の期限・残り日数・延長後の期限（目安）・費用を表示。日数は30〜1,825日で、残りと合わせて最長1,825日（約5年）。上限を超える入力と、上限に近くて延ばせない場合は、画面で止める
  - 「保有ネームスペース」の各ルート行に更新ボタン（期限が1か月以内は黄色）。期限が1か月以内のルートがあると、NEM と同じように警告のトーストを出す（「更新する」でこのタブへ）
  - `/namespace/renew` は、これまで Symbol では一覧へ戻っていたのを、このタブを開くように変更
- 変更: `src/pages/namespace/NamespaceRenew.tsx`（新規）、`src/pages/namespace/NamespaceList.tsx`、`src/components/SymbolNamespaceExpiryNotice.tsx`（新規）、`src/components/MenuShell.tsx`、`src/router.tsx`、`src/lib/symbol/namespaceRenew.ts`（新規）、`src/i18n/messages.json`（`namespace.tab_renew`・`renew_*`・`error_duration_*`・`error_taken_*`、日・英。ほかの言語は英語で表示）、`dev-tests/namespace-renew.test.ts`（新規、28項目、通信なし、通過）、`docs/FEATURES.md`
- 確認: `tsc -b`・`vite build` 通過。ほかのテストのうち `design-scope`・`mijin-network`・`mnemonic-qr` は失敗するが、元の v186 でも同じ失敗（今回の変更とは無関係）
- 制限: 画面は**ブラウザで動かしていない**。実際の Symbol ノードでの動作（同じ名前での再登録で期間が足されること、上限1,825日の判定、期限切れ後の猶予期間の扱い）も**未確認**。延長後の期限は、ブロック時間30秒からの目安。上限は「残り日数＋1日の余裕」で厳しめに見ている。マルチシグ口座のネームスペースの更新は未対応

## v187: NEM のモザイク作成・供給量変更を Symbol の画面の並びに揃える
- NEM の「モザイク」画面の「作成」「供給量の変更」を、NanoWallet 風（左にラベル・右に入力欄の2列）から、Symbol のモザイク画面と同じ並びに変更。1列、枠線つきの入力欄（ラベルは欄の中）、設定はスイッチと説明文、費用は枠で囲む、下の「確認へ」ボタン（アイコンなし）
  - **作成**: ネームスペース → 名前（下に「フルネーム: ○○:○○」）→ 説明 → 初期供給量 → 可分性（下に総供給量）→ 設定（供給量の変更を許可／他のアカウントへの送信を許可／徴収を要求。スイッチ）→ 徴収（オンのときだけ。モザイク・受取アドレス・金額・固定／パーセンタイルのトグル）→ 費用の枠（レンタル料・手数料・合計・受信側アドレス）。入力・確認・送信の中身は変えていない
  - **供給量の変更**: モザイクの選択 → 現在の供給量・保有量・可分性 → 「作成／削除」のトグル → 変更する供給量 → 変更後の供給量の枠 → 手数料の枠。確認画面の戻るボタンも Symbol と同じ `BackButton`
- ネームスペースの作成（ルート／サブ）は、もともと Symbol と同じ並びだったので変更なし
- 変更: `src/pages/nem/NemMosaicCreate.tsx`、`src/pages/nem/NemMosaicSupply.tsx`、`src/pages/nem/NemLevyForm.tsx`（`stacked` を追加。Symbol 風の縦並びで徴収の欄を出す。「モザイクの編集」は従来の2列のまま）。文言は既存のキーだけで足りたので翻訳は追加なし
- 確認: `tsc -b`・`vite build` 通過。送信の処理は触っていない
- 制限: 画面は**ブラウザで動かしていない**（見た目は未確認）。「モザイクの編集」（`NemMosaicEdit`）は NanoWallet 風のまま

## v171: ネットワークに mijin v2（Catapult）を追加
- 設定 > ネットワークを「Symbol メインネット / Symbol テストネット / NEM メインネット / NEM テストネット / mijin v2」の1つの一覧にし、選ぶとチェーンとネットワークが一緒に切り替わる（mijin v2 は Symbol チェーンのみ。NEM には mijin v2 がないので、mijin を選ぶと Symbol に切り替わり、チェーン選択の NEM は隠れる）
- mijin v2 は導入ごとに世代ハッシュ・エポック・通貨モザイクIDが違うため、固定値は持たない。設定 > ノード（mijin 選択時）でノードの URL を入れると、`/node/info`（世代ハッシュ・ネットワークID）と `/network/properties`（エポック・通貨モザイクID）を読んで保存する（`lib/symbol/mijin.ts`）。Symbol のメインネット／テストネットのノードは「mijin v2 のものではない」として拒否
- ネットワークバイトは mijin が 0x60（アドレスは `M…`）、mijin-test が 0x90（`S…`）。ノードが返した値をそのまま使う。署名用のファサードはノードから読んだ世代ハッシュ・エポックで作り、別のチェーンの世代ハッシュでは署名しない（`facadeFor`）
- 鍵はメインネットと同じ（導出パス 4343）。アドレスのバイトだけが変わる
- ロゴ: mijin のロゴ（`logo_mijin.png` / `icon_chain_mijin.png`）をサイドメニュー・通貨アイコン・空画面に表示
- 公開ノード一覧・蛇口・エクスプローラは mijin にはない。ノードは登録したものだけを使い（自動選択なし）、「エクスプローラで開く」はエクスプローラURL（任意）か、未設定なら接続中ノードの REST（JSON）を開く
- アドレス帳・閲覧用アドレス・QR 読み取りは mijin のアドレスを判別。Symbol Wallet 向けの書き出しは mijin では不可
- 保存データ: app store を v3 にし、`customNodes` / `symbolNodeLists` に mijin を追加、`mijinParams` を保存（既存データは自動で移行）
- テスト: `dev-tests/mijin-network.test.ts`（`npx tsx dev-tests/mijin-network.test.ts`）
- 未対応/注意: Ledger は mijin 非対応。通貨の表示は XYM のまま

## v165: 公式Symbolウォレットとの互換（書き出しの導線＋テストネットの導出）
- 「公式ウォレット用に書き出す」を、プロファイル設定のメニューと、作成・インポート直後の「安全な保管の知識」画面にも追加
- テストネットの導出を公式ウォレットと同じ `m/44'/1'/n'/0'/0'`（コイン種別1）に対応。新しく作る・インポートするプロファイルは、Symbol の各アカウントに公式互換のテストネット鍵も持ち、テストネットでは自動でそれを使う（メインネットは従来どおり 4343）
- 既存のプロファイルは変換しない（従来の鍵のまま。アドレスも変わらない）。公式互換のテストネット鍵を持つのは、新しく作る・インポートするプロファイルだけ
- 鍵の持ち方: `testnetPublicKey` / `encryptedTestnetSecret` を Wallet に追加。ロード時にテストネットだけ差し替え、保存時に戻す（`Storage.loadWallets` / `saveWallets`）。パスワード変更は両方の鍵を再暗号化
- 公式ウォレットの書き出し: テストネットで公式互換の鍵を使っているアカウントは、ニーモニック＋コイン種別1の導出パスで書き出す（それ以外は秘密鍵のアカウント）。公式のテストネットのプロファイルの取り込みも、コイン種別1の導出なら「導出済み」として認識
- ペーパーウォレット（ニーモニック）も、テストネットで公式互換の鍵を使うときはコイン種別1の導出で作る
- 書き出しダイアログの文言を整理: ファイルは「バックアップ用（KASANEへの再取り込み用）」、公式ウォレットへはコンソールスクリプト、と分かるようにした
- 「公式ウォレット」の表記を「Symbol Wallet」に変更（書き出し・読み込み・見つかったときの案内。日本語・英語）。説明文に「Symbolの公式ウォレットアプリ」と添えた
- Ledger はこれまでどおり（テストネット対応は未対応）

## v157: アグリゲートを V3 に変更
- モザイク作成で `Failure_Aggregate_V2_Prohibited` になる不具合の対応。ネットワークが V2 のアグリゲートを受け付けなくなったため、Symbol 側のアグリゲートを全て `aggregate_complete_transaction_v3` / `aggregate_bonded_transaction_v3` に変更（`lib/symbol/tx.ts` と `lib/symbol/aggregate.ts` の7か所）
- 対象: モザイク作成、ネームスペース登録（メタデータ付き）、メタデータ付与、ハーベスト/投票キーのリンク、マルチシグ、アグリゲート（まとめて送信）

## 機能
- アカウント: BIP39 24単語（12単語のインポートも可）／秘密鍵インポート。導出パスは Symbol 標準の `m/44'/4343'/n'/0'/0'`
- ネットワーク: Mainnet / Testnet を設定画面で切替（アドレスは `N…` / `T…`、ネットワークごとに導出）
- ノード: 公開ノード一覧（symbol.services）から自動選択し、世代ハッシュで正しいネットワークか検証。手入力ノードも可
- 残高: XYM と保有する全モザイクを自動取得（カスタムトークン追加は不要）
- 送金: 任意のモザイク、平文メッセージ、手数料の自動見積り、送信後に承認/失敗を確認
- 履歴: 受信/送信トランザクション（未承認含む、アグリゲート内の転送も表示）
- QR: Symbol 標準のアドレスQR(v3)を生成。アドレス / アドレスQR / コンタクトQR / トランザクションリクエストQR / `web+symbol://request` を読み取り

## ロゴと見た目
- Portaldot / マスコットのロゴを、Symbolの公式ロゴ（シールド型）に置き換え（ようこそ画面・サイドメニュー・ダイアログ・ファビコン）
- アドレス帳・送金画面などの丸いアイコンは、ロゴを丸型に収めた `icon_chain_symbol.png`
- 配色はロゴから抽出: 紫 `#8D33E4` → `#6F00DF`（ボタン・上部バー・残高カード）、濃紫 `#521B8B`、アクセントにオレンジ `#F4A900`・ティール `#1FB5AC`・水色 `#78B6E3`
- 上部バーはSymbolの紫グラデーション＋白文字。ライト／ダークどちらも紫基調（配色は `src/theme/raccoonTheme.ts`）

## 削除したもの（EVM 専用機能）
ethers、SS58/H160 変換、ERC-20 トークン追加、NFT 画面、スワップ、カスタムEVMチェーン、売上管理など。

## ブラウザ向けの注意（vite.config.ts）
- `symbol-crypto-wasm-node`（Node専用WASM）→ スタブ。SDK は純JS の Ed25519 にフォールバック（`SYMBOL_SDK_NO_WASM`）
- `bitcore-mnemonic`（SDK の Bip32 用）→ スタブ。HD導出は `src/lib/symbol/hd.ts`（@scure/bip39 + SLIP-0010）で実装
  （SDK の Bip32 と出力が一致することを検証済み）

## データ保存
保存先を新しくしました（DB名 `VintageSymbolWallet` / ストア `vintage-symbol-wallet-app-store`）。
旧 Portaldot 版のウォレットは引き継がれません（鍵の種類が異なるため）。旧版のデータは消えず、旧版で開けます。

## 未対応
暗号化メッセージ、アグリゲート送信（マルチシグ以外）、ネームスペースの延長専用画面・エイリアス設定、モザイクの供給量変更、ハーベストのノード変更（停止→再開始。委任リクエストの再送は「ハーベスト」画面で可能 → FEATURES.md「委任リクエストの再送」）、WebSocket による即時更新。

## Home 画面への統合（受け取る / 送る / 取引履歴）
- Home を3つのリボン（**受け取る** / **送る** / **取引履歴**）を横並びにした構成に変更。リボンを押すとその内容が下に展開され、他は閉じる
  - 受け取る → アドレスQR・コピー（`pages/top/ReceivePanel.tsx`）
  - 送る → 送金入力画面（`pages/top/SendForm.tsx`）。**送るモザイクもこの画面のセレクトで選ぶ**。送信先・金額・メッセージ・手数料を入力して「確認画面へ」→ `/send/confirmation`
  - 取引履歴 → 直近の履歴（初期表示）。「すべての取引履歴を見る」で `/transaction/list`
- 展開中のセクションは `appStore.homePanel` に保持（アドレス帳・確認画面から戻っても同じセクションが開く）
- サイドメニューから「受け取る」「送る」「取引履歴」を削除
- アドレス帳の「このアドレスに送る」→ Home の送るセクションを開き、送信先を入力済みにする
- 旧画面（`Receive.tsx` / `Send.tsx` / `SendAddress.tsx`、モザイク選択画面、`/send/address` ルート）は廃止

## 手数料の3段階設定
- 送る画面の手数料を **遅い / 標準 / 速い** から選択（各段階の金額を表示、初期値は標準）
  - 倍率はノードの `/network/fees/transaction` から計算: 遅い＝最小倍率、標準＝中央値、速い＝標準の2倍〜（直近の最高値、ただし標準の4倍まで）
  - ノードから取得できないときも、既定の倍率で3段階を計算する
- 確認画面は選んだ段階の手数料を表示し、送信時もその倍率（`maxFee`）で署名

## 手数料の見積もり（入力なしで計算）
- 手数料見積もり用のトランザクションサイズを、SDKでダミーのトランザクションを組み立てる方式から、レイアウトに基づく計算（160 + 16×モザイク数 + メッセージ）に変更。アドレス・金額・メッセージが空でも常に見積もれる（1モザイク・メッセージなしで176バイト）

## サイドメニューの並び順 / モザイク作成
- サイドメニューを **Home → ウォレット切替 → モザイク → アドレス帳** の順に変更（モザイクはウォレット切替の直下）
- 「モザイク」（`/mosaic`、`pages/mosaic/MosaicList.tsx`）: 選択中のウォレットが作成したモザイクの一覧（モザイクID・供給量・分割可能数・有効期限・設定）と「モザイクを作成」ボタン。各カードはエクスプローラで開く
- 「モザイクの作成」（`/mosaic/create`、`pages/mosaic/MosaicCreate.tsx`）: 入力 → 確認（パスワード）→ 送信
  - 入力: 初期供給量、分割可能数（0〜6）、設定4種（供給量の変更可／他人へ送信可／制限可／回収可）、有効期限（無期限、または日数。1日＝2,880ブロック、最大3,650日）
  - 費用: モザイクのレンタル料（ノードの `/network/fees/rental`。取得できないときは500 XYM）＋トランザクション手数料（標準）を表示。XYM残高が足りなそうなときは警告
  - 送信: `AggregateCompleteTransactionV2` に MosaicDefinition と MosaicSupplyChange（INCREASE）を入れて署名（`lib/symbol/tx.ts` の `signMosaicCreation`）。モザイクIDはSDKの `generateMosaicId`（アドレス＋ランダムなnonce）で生成
  - 送信後は SendTransfer と同じくステータスを確認し、失敗時（XYM不足・時計のずれなど）は理由を表示
- 送信処理の「アナウンス→状態確認」を `announceSigned()` にまとめ、送金とモザイク作成で共用

## ネームスペース登録
- サイドメニューを **Home → ウォレット切替 → モザイク → ネームスペース → アドレス帳** の順に変更（ネームスペースはモザイクの直下）
- 「ネームスペース」（`/namespace`、`pages/namespace/NamespaceList.tsx`）: モザイク画面と同じ構成。タブ「保有ネームスペース / ネームスペース作成 / サブネームスペース作成」（作成タブは画面遷移せず下の部分だけ入れ替え）。保有タブは表（Id・名前・有効期限・期限切れ・エイリアスタイプ・エイリアス。スマホはカード）、右上に「メタデータ追加」・「期限切れネームスペースを表示」・再読み込み
- ネームスペース作成（`/namespace/register` は作成タブを開いた `/namespace` と同じ画面、`pages/namespace/NamespaceRegister.tsx` を埋め込み）: 入力 → 確認（パスワード）→ 送信
  - 種類: **ルート**（名前＋レンタル期間 30〜1,825日。1日＝2,880ブロック）／**サブ**（自分が持つ期限内のネームスペースを親に選び、その下に作る。深さは最大3階層）
  - 名前: 半角小文字・数字・`_`・`-`（最大64文字、先頭は英数字）。入力時に小文字へ自動変換
  - 費用: レンタル料（ノードの `/network/fees/rental` から。ルート＝1ブロックあたりの料金×ブロック数、サブ＝固定）＋トランザクション手数料（標準）。取得できないときは「取得できませんでした」と表示。XYM残高が足りなそうなときは警告
  - 送信: `NamespaceRegistrationTransactionV1` を署名して送信（`lib/symbol/tx.ts` の `signNamespaceRegistration`。IDはSDKの `generateNamespaceId`）。名前の重複・予約、XYM不足、時計のずれは理由を表示
  - 自分が持つルートを同じ名前で登録し直すと、期間が延長される（ネットワークの仕様）

## ハーベスト設定（委任ハーベスト）
- サイドメニューの **アドレス帳の下**（About / 設定の区切り線の上）に「ハーベスト」を追加
- 「ハーベスト」（`/harvest`、`pages/harvest/HarvestSettings.tsx`）: 選択中のウォレットの状態（設定済み / 未設定 / 設定が不完全）、XYM残高と必要残高（ノードの `/network/properties` の `minHarvesterBalance`、取得できないときは10,000 XYM）、リンク中のノード・リモートアカウントを表示
- 開始: ノードを選ぶ（接続中のノード／統計サービスのピアノード一覧／公開鍵の手入力）→ 確認 → パスワード → 送信
  - 使い捨てのリモートアカウントとVRFアカウントを新しく作り、`AggregateCompleteTransactionV2` に AccountKeyLink / VrfKeyLink / NodeKeyLink を入れて署名（`lib/symbol/tx.ts` の `signHarvestLinks`）
  - 続けて、ノードのアドレス宛てに「ハーベスト委任リクエスト」（2つの秘密鍵をノードの公開鍵で暗号化したメッセージ。SDKの `encodePersistentHarvestingDelegation`）の転送を送信（`signHarvestDelegation`）。リンクが失敗したときは、鍵をノードに送らない
  - 秘密鍵はアプリに保存しない（解除に必要なのはチェーン上の公開鍵だけ）
- 停止: チェーン上に残っているリンク（リモート / VRF / ノード）を、署名直前に読み直して、すべてアンリンク
- 費用: リンクと依頼の手数料（標準）を表示。XYM残高が必要残高に足りないときは警告（開始は止めない）
- 反映には、ネットワークの承認後、最大48時間ほどかかることを画面に表示

## メタデータ
- サイドメニューに **メタデータ**（`/metadata`、`pages/metadata/MetadataPage.tsx`）を追加（ネームスペースの下、アドレス帳の上）→ v57で廃止（メニュー項目と `/metadata` を削除。メタデータはアカウント・モザイク・ネームスペースの各画面で設定。`MetadataPage.tsx` は一覧の編集部品 `MetadataEditor` のために残す）
  - 付ける対象を **アドレス / モザイク / ネームスペース** から選ぶ。モザイクは自分が作成したもの、ネームスペースは自分が登録した期限内のものだけが選べる（所有者本人の署名だけで送れる範囲）
  - 対象に設定済みのメタデータを一覧表示。タップするとキーと値が入力欄に入り、そのまま上書きできる（文字列の値のみ）
  - 入力: キー（文字列、または16桁の16進数）と値（UTF-8、最大1,024バイト）。文字列のキーはSDKと同じ規則（SHA3-256の先頭8バイト、最上位ビットON）で64bitキーにする
  - 入力 → 確認（パスワード）→ 送信。費用はトランザクション手数料のみ（レンタル料なし）
  - 既存のキーに付け直すと、現在の値を取得して「旧値 XOR 新値」＋サイズ差でトランザクションを組む（`lib/symbol/metadata.ts` の `xorValue`）
- モザイク作成・ネームスペース登録のフォームに **メタデータ（任意）** 欄を追加（最大5行、`components/MetadataEntriesEditor.tsx`）
  - 入力した行は、作成/登録と **同じアグリゲート** で送る（どれかが失敗したら全部取り消される）。手数料の見積もりも行数・値の大きさに合わせて更新
  - ネームスペースは、メタデータなしなら従来どおり単独のトランザクション、ありのときだけアグリゲートにする
  - 完了画面に「メタデータ画面へ」ボタン（承認されるまで1〜2分かかるため、あとから付けたい場合用）
- モザイク一覧・ネームスペース一覧の「メタデータ追加」は、メタデータ画面へ移動せず、その場のダイアログ（`MetadataEditor` を埋め込み）で開く
- トランザクションの組み立て: `lib/symbol/tx.ts` の `signMetadata`（Account/Mosaic/NamespaceMetadataTransactionV1 をアグリゲートの内側に入れて署名）。通信は `lib/symbol/api.ts` の `fetchMetadataEntries` / `quoteMetadataFee` / `setMetadata`

### 未対応（メタデータ）
他人のアドレス・他人のモザイク/ネームスペースへの付与（マルチシグ/連署が必要）、メタデータの削除、他人が付けたメタデータの表示。


## マルチシグ
- サイドメニューに **マルチシグ**（`/multisig`）を追加（メタデータの下、アドレス帳の上）
- 「マルチシグ」（`pages/multisig/MultisigTop.tsx`）: このウォレットの状態（通常 / マルチシグ、連署者と署名数）、連署しているマルチシグアカウントの一覧（「送金を作成」「設定を変更」）、署名待ちトランザクションの一覧と **連署する** ボタン（パスワード確認 → 連署を送信）
- 「マルチシグにする」（`/multisig/convert`、`MultisigConvert.tsx`）: 連署者のアドレス（最大25人）、承認に必要な署名数、連署者の削除に必要な署名数を入力 → 確認 → 送信。`?account=<アドレス>` を付けると、連署しているマルチシグアカウントの連署者の追加/削除と署名数の変更になる
- 「マルチシグから送金」（`/multisig/send`、`MultisigSend.tsx`）: 連署しているマルチシグアカウントから、モザイク・数量・メッセージを指定して送金
- 送信方式: 承認に必要な署名数が1の送金は `AggregateCompleteTransactionV2` で即送信。それ以外（設定変更は常に）は `AggregateBondedTransactionV2`。先にハッシュロック（既定10 XYM、`/network/properties` から取得。承認完了後に戻る）を払い、承認されるのを待ってから署名待ち（partial）として送信する。ロックは約41時間、署名待ちの期限は40時間
- 手数料は連署分（1人あたり104バイト）を見込んだ上限を表示。残高が足りなそうなときは警告
- 実装: `lib/symbol/tx.ts`（`signMultisigAggregate` / `signHashLock` / `cosignAggregateHash`）、`lib/symbol/multisigApi.ts`（`/account/{address}/multisig`、`/transactions/partial`、`/transactions/cosignature`）

### 未対応（マルチシグ）
入れ子のマルチシグ（連署者がさらにマルチシグ）、署名待ちの取り消し、連署者側へのプッシュ通知（画面を開いて確認する方式）、アグリゲート内の送金以外の操作（モザイク作成など）をマルチシグ名義で行うこと。

### 注意
- マルチシグにしたアカウントは単独で送金できません。連署者のウォレットをこのアプリに別ウォレットとして登録し、切り替えて操作します。
- ノードとの通信を伴う部分（ロックの承認待ち・連署）は、テストネットで少額で試してから使うことをおすすめします。

## Home: ハーベスト履歴リボン
- Home のリボン列で **取引履歴の右** に「ハーベスト履歴」を追加（`pages/top/Home.tsx`）。押すと直近10件のハーベスト報酬（受取額・日付・ブロック高）が展開され、下の「ハーベスト設定を開く」から `/harvest` へ移動できる
- 取得: `lib/symbol/api.ts` の `fetchHarvestRewards`。ノードのブロック明細（`/statements/transaction?targetAddress=…&receiptType=8515`、ハーベスト報酬のレシート）を読む。開いたときに読み込み、報酬がなければ「ハーベスト報酬はまだありません」を表示
- 日付はノードが明細に時刻を返したときだけ表示（返さないときはブロック高のみ）

## アドレス帳の廃止
- サイドメニューの「アドレス帳」、`/addressbook` 系のルートと画面（`pages/addressbook/`）、関連ライブラリ（`addressBookChains.ts` / `fileToDataUrl.ts`）、`AddressBookHelper` と型、翻訳文言を削除
- 送る画面の「アドレス帳から選ぶ」ボタンを削除（送信先はアドレス入力 / QR読み取りのみ）
- Home・取引履歴の相手先表示は、連絡先名ではなく常にアドレスを表示
- 端末に保存済みのアドレス帳データ（localForage の `ADDRESS_BOOK`）は読み書きしなくなるだけで、削除はしていない
- 「アドレス帳の『このアドレスに送る』」の記述（上の Home 統合の項）は無効

## 費用・手数料の表示を左寄せの「ラベル: 値」に統一
- モザイク作成・ネームスペース登録・メタデータ・マルチシグ・ハーベストの画面で、手数料やレンタル料・必要な残高が右端に離れて表示されていたのを、「手数料: 0.xx XYM」「必要な残高: 10 XYM」のように1行で左寄せに変更
- ハーベストの状態表示（残高・必要残高・リンク中のノードなど）も同じ形式に統一

## 上部バーの廃止（メニュー直下の5画面）
- サイドメニューから開く **モザイク / ネームスペース / メタデータ / マルチシグ / ハーベスト** の画面から、画面名を出していた上部バーを削除（メニューに項目名が常時出ているため二重表示だった）
- 下位画面の上部バーも削除（下の項を参照）

## 下位画面の上部バーの廃止と「戻る」ボタン
- モザイク作成・ネームスペース登録・メタデータ・マルチシグ（設定変更・送金・確認）の各画面と確認画面から上部バーを削除し、代わりに画面の左上に「戻る」ボタン（`components/BackButton.tsx`）を設置
- 入力画面 → 確認画面の流れでは、確認画面の「戻る」で入力画面へ戻る（入力内容はそのまま）。入力画面の「戻る」は一覧画面（またはひとつ前の画面）へ戻る。iOSのホーム画面アプリでは、従来の戻る矢印と同じく指定の画面へ移動する
- 完了画面は上部バーを削除（戻るボタンは付けず、「一覧へ」「エクスプローラで見る」などのボタンで移動）

## ウォレット名とネットワーク名の表示
- Home の残高カードで、アドレスの上に **ウォレット名** を表示
- サイドメニューのロゴ（アバター）の右は、ウォレット名の代わりに **ネットワーク名**（Symbol Mainnet / Symbol Testnet）を表示。メニューが閉じているときのツールチップも同様

## モザイク画面: 保有モザイクの表示
- 「モザイク」画面を **保有 / 作成** の2タブに変更（初期表示は保有）。「モザイクを作成」ボタンは上部にそのまま残る
- 「保有」: このウォレットが持っているモザイク（XYM含む、残高0は除く）をカードで一覧。名前（ネームスペース名）・モザイクID・保有量・分割可能数を表示し、カードを押すとエクスプローラで開く。自分が作成したものには「自分が作成」、他人へ送信できないものには「他人へ送信不可」のバッジ
- 「作成」: 従来どおり（供給量・有効期限・設定、メタデータボタン）
- 2つの一覧は同時に読み込み、片方が失敗してももう片方は表示できる

## プロファイル／ウォレット切替の整理
- **プロファイル = 生成された（またはインポートした）1つのニーモニック**。新規プロファイルは必ず新しいニーモニックを生成する
- プロファイル作成時に、そのニーモニックからインデックス 0〜9 のアカウントを導出して保存（`PROFILE_ACCOUNT_COUNT`、`lib/symbol/hd.ts`）
- GET STARTED → **プロファイル選択**（`/wallet/select`）：「新規プロファイル」＋作成済みプロファイルの一覧。新規はプロファイル名＋パスワードを同じ画面で設定 → ニーモニック表示 → 完了画面
- メニューの **ウォレット切替**（`/wallet/switch`）：今のプロファイルの別インデックスのアカウントを選ぶだけ。新規プロファイル作成・パスワード設定／入力は無し
- プロファイル名の変更・削除は、そのプロファイルの全アカウントに適用
- 旧バージョンで作ったウォレット（`profileId` なし）は、1つ1つが別プロファイルとして表示される
- **インデックス名**：ウォレット切替画面の「名前を変更」で自由に設定（空欄で「インデックス N」に戻る）。ホームの表示にも反映
- **インデックスの表示**：プロファイル作成直後に表示されるのはインデックス 0 だけ。残りは「インデックスを表示する」から手動で表示（導出済みの 0〜9 の中から選ぶ）
- **プロファイル削除**：歯車マーク →「プロファイルの設定」→「ウォレットを削除」から（プロファイル選択画面のゴミ箱ボタンは廃止）。パスワード確認 → そのプロファイルの全アカウントを削除
- 旧バージョンで作成済みのプロファイル（全インデックスが表示されていたもの）も、インデックス 0 以外は非表示に移行（`loadWallets`）
- プロファイル名・パスワード設定画面に「インデックス0のウォレット名（任意）」を追加（プロファイル名の下）

## ウォレット切替・プロファイル設定の変更
- **ウォレット切替**：インデックス 0 以外は「非表示にする」で一覧から隠せる（「インデックスを表示する」で戻せる）。インデックス 0 と、いま使っているアカウントは隠せない
- **ウォレット切替 → 秘密鍵でインポート**：秘密鍵（64桁hex）を入力 → パスワード確認 → 現在のプロファイルにアカウントとして追加（インデックスなし、表示名は「インポートした鍵」。名前変更・非表示も可）。すでに同じプロファイルにある鍵は再表示、別プロファイルにある鍵はエラー
- **プロファイル選択画面**：ゴミ箱（プロファイル消去）ボタンを削除
- **歯車マーク**の画面名を「プロファイルの設定」に変更。「ウォレットの詳細」「ウォレットのアドレス」を削除（`WalletDetail` / `WalletAddress` とそのルートも削除）
- 「ウォレットのバックアップ」→「**プロファイルのバックアップ**」：ニーモニック（ニーモニックフレーズ）を表示してバックアップ。秘密鍵だけでインポートしたプロファイル（ニーモニックなし）は、従来どおり秘密鍵を表示
- ニーモニックのバックアップは、開いているアカウントが秘密鍵インポート分でも、同じプロファイルのニーモニックから取り出す

## プロファイル選択・ログアウトの変更
- **プロファイル選択画面**：アドレスと保有XYMの表示をやめ、プロファイル名のみ表示（残高取得も廃止）。ナビゲーションメニューも表示しない（`MenuShell`）
- **設定のログアウト**：データは削除せず、プロファイル選択画面（`/wallet/select`）へ移動するだけ（確認ダイアログも廃止）。ニーモニックフレーズ・秘密鍵・パスワードは端末に残る
- **ウォレット切替**：「プロファイルを切り替える」ボタンを廃止

## プロファイル削除
- 削除すると、そのプロファイルのニーモニックフレーズ・各インデックスの秘密鍵・プロファイルにインポートした秘密鍵をすべて端末から削除（メモリ上のホームのキャッシュも破棄）
- 設定の項目名と確認文言を「プロファイルを削除」に変更し、削除される内容を明記
- 最後のプロファイルを削除したときは、パスワード（確認用ハッシュ・失敗回数）も削除し、ウェルカム画面へ戻る。次のプロファイル作成時にパスワードを新しく設定する

## インポート・バックアップ・ログアウトの変更
- **インポート画面**（`/wallet/login/import`）：ニーモニックフレーズ（ニーモニック）のみ。秘密鍵の入力・切り替えを廃止。QR読み取りはニーモニックQR（パスワード暗号化・公式互換）の読み込みとして復活（FEATURES.md「ペーパーウォレット」参照）。秘密鍵は「ウォレット切替」から現在のプロファイルへ追加する
- **設定のバックアップ**：「秘密鍵のバックアップ」に改名し、選択中（アクティブ）のウォレットの秘密鍵を表示（注意画面 → パスワード確認 → 表示）。プロファイル設定の「プロファイルのバックアップ」（ニーモニック）は従来どおり
- **ログアウト**：「ログアウトしますか？」の確認ダイアログを表示。OK でプロファイル選択画面へ（データは削除しない）

## 用語・パスワードの変更
- 画面の文言の「ニーモニックフレーズ」を「ニーモニックフレーズ」に変更（英語は "mnemonic phrase"）
- **パスワードはプロファイルごとに設定**：
  - 新規プロファイルの作成、ニーモニックフレーズのインポートのたびに、そのプロファイル専用の新しいパスワードを設定（2回入力）。ほかのプロファイルのパスワードとは別
  - 署名（送金・モザイク・ネームスペース・ハーベスト・マルチシグ・メタデータ）・秘密鍵の追加インポートは、使用中のプロファイルのパスワードで確認
  - バックアップ・プロファイル削除は、そのプロファイルのパスワードで確認
  - 確認用ハッシュと失敗回数（ロックアウト）もプロファイルごとに保存（`PROFILE_PINS` / `PROFILE_PIN_ATTEMPTS`）
  - プロファイルを削除すると、そのプロファイルのパスワードも削除。最後のプロファイルを削除したときは、旧バージョンの共通パスワードも含めすべて削除
  - 旧バージョンの共通パスワードで作ったプロファイルは、そのパスワードで最初に確認に成功した時点で、プロファイル専用のパスワードとして保存し直す
- プロファイル名・パスワード設定画面（`/wallet/creation/name`）の案内文（ウェルカムの3行、パスワードの注意書き）を削除

## NEM（NIS1）対応
- サイドメニューの**ロゴを押す → NEM / Symbol を選択**。選んだチェーンは保存され、テーマ色もチェーンごとに変わる（Symbol＝紫、NEM＝グリーン）
- NEMもSymbol SDK v3（`symbol-sdk/nem` の `NemFacade` / `KeyPair`）で、鍵・アドレス・送金の組み立て・署名を行う。ノードへは NIS1 の `POST /transaction/announce`
- **プロファイル（1つのニーモニック）に Symbol と NEM のアカウントが同居**する
  - 新規作成・ニーモニックのインポートでは、同じ24単語から Symbol（`m/44'/4343'/n'/0'/0'`）と NEM（`m/44'/43'/n'/0'/0'`）の両方を作成
  - NEM対応前に作ったプロファイルは、NEMに切り替えたときの案内（パスワード1回）でNEMアカウントを導出
  - 秘密鍵でインポートしたアカウントは、メニューの「ウォレット切替」から（選択中のチェーンの秘密鍵として）追加
- NEMでできること：残高（XEM）・受け取り（NEMウォレット形式のQR）・XEM送金（メッセージ可）・取引履歴・エクスプローラー表示・ノード指定（設定）
  - 手数料はNEMの規定式（送る額に応じて0.05〜1.25 XEM＋メッセージ分）。3段階の選択はSymbol専用
  - モザイク・ネームスペース・メタデータ・マルチシグ・ハーベストはSymbol専用（NEMではメニューから非表示）
- NEMノード：**HTTPSノードのみ**対応。メインネットは内蔵のsupernode（HTTPS）と公式リスト（supernodes.nem.io）から自動選択。テストネットは公開HTTPSノードが無いため、設定画面でHTTPSのノードURLを指定
- 主な追加ファイル：`src/lib/chain.ts`、`src/lib/chainApi.ts`、`src/lib/accounts.ts`、`src/lib/nem/*`、`src/pages/top/NemSetup.tsx`
- NEMのノード設定に「ノードの接続テスト」を追加（候補ノードそれぞれの結果を ✓/✗ と理由で表示。✓ を押すとURL欄に入り、保存するとそのノードに固定）

## アグリゲート（まとめて送信）

公式 Symbol Desktop Wallet 1.2.0 の「アグリゲート」画面を、KASANE Wallet（Symbol モード）に移植。

- `/aggregate`（サイドメニュー「アグリゲート」）。送金・モザイク定義・供給量変更・ネームスペース登録（ルート/サブ）を積み、1つの AggregateCompleteTransactionV2 として送信する。
- 新規: `src/lib/symbol/aggregate.ts`（組み立て・署名・サイズ計算）、`aggregateApi.ts`（見積もり・送信）、`src/store/aggregateStore.ts`（下書き、永続化なし）、`src/pages/aggregate/`。
- このアグリゲートで作るモザイク／ネームスペースは、後続の項目（供給量変更・送金・サブネームスペース）から使える。削除すると依存する項目も一緒に消える。
- 手数料はビルドした実トランザクションのサイズから算出（遅い/標準/速い）。レンタル料は別掲。
- 送金は「送信元」を選べる: このウォレット / 連署しているマルチシグ口座 / 公開鍵で指定した別アカウント。
  - 自分の署名だけで足りるもの（このウォレットが連署者のminApproval 1のマルチシグ）は、そのまま complete 型。
  - 他のアカウントの署名が要るものを含むと、自動で bonded 型になる。ハッシュロック（10 XYM。承認後に返却）を送り、承認を待ってから、パーシャルとして送信する（既存のマルチシグ送信と同じ流れ）。
  - 手数料は連署の署名ぶんの余裕を含めて見積もる（アカウントごとに1回数える）。ロックの預け入れ額と手数料は費用欄に別掲。
  - 連署は既存の「マルチシグ」画面（承認待ち一覧）から行う。
  - 送信元を選べるのは送金のみ（モザイク定義・供給量変更・ネームスペースは常にこのウォレット）。
- 変更: `tx.ts` の `encodeMessage` と `multisigApi.ts` の `waitConfirmed` / `announcePartial` を export、`router.tsx`、`NavigationDrawer.tsx`、`messages.json`（ja/en `aggregate`）。

## NEM: スーパーノードプログラム
公式 NEM Nano Wallet（`superNodeProgram` モジュール）の機能を、KASANE Wallet の NEM モードに移植。

- チェーンが **NEM** のときだけ、サイドメニュー（ハーベストと同じ位置）に「スーパーノードプログラム」（`/supernode`）が出る。Symbol では表示せず、直接開いても Home に戻る（`router.tsx` の `NemOnly`）
- 画面は公式と同じ3タブ（`pages/supernode/SupernodePage.tsx`）
  - **ステータス**: 登録状態（稼働中 / 停止中 / 未登録）、ノード名、ホスト、公開鍵、リモート公開鍵、最後に支払われたラウンド、報酬の合計。上にアカウントとXEM残高
  - **参加登録**: 参加登録用アドレスとノードのホストを入力 → 確認 → パスワード → 送信。手数料は入力なしで表示
  - **報酬履歴**: ラウンド範囲・金額・トランザクション（NEMエクスプローラへのリンク）・日時を1ページ10件で表示
- 参加登録は、公式と同じく **0 XEM の送金** を参加登録用アドレスへ送り、メッセージは `enroll <ノードのホスト> <コードワードのハッシュ(64桁)>`。署名したアカウントの公開鍵が登録される
  - 送信前に、プログラムの API で ①参加登録用アドレスが現在の受付先か ②すでに同じホストで登録済みでないか ③コードワードを取得できるか を確認（公式と同じ。問題があれば送らずに理由を表示）
  - ホストは「ドメイン名またはIP」のみ（`https://`・ポート番号・`/` は不可）
  - 署名・送信は既存の `sendNemTransfer`（Symbol SDK v3 の `symbol-sdk/nem`）を使用。手数料は NEM の規定式（0 XEM なら最小手数料 + メッセージ分）
- API: `https://nem.io/supernode/api`（`/node/{公開鍵}`、`/codeword/{公開鍵}`、`/enrollment/check/address/{アドレス}`、`/enrollment/successes/{公開鍵}`、`/node/{id}/payouts`）。「未登録」（404）と「取得できない」（通信失敗など）は区別して表示
- **テストネットでは使えない**（プログラムはメインネットのもの）。画面に案内を出し、登録は無効
- 新規: `src/lib/nem/supernode.ts`、`src/pages/supernode/SupernodePage.tsx`。変更: `router.tsx`、`components/NavigationDrawer.tsx`、`i18n/messages.json`（ja/en の `supernode`、`home.nav_supernode`）

### 未対応（スーパーノードプログラム）
マルチシグアカウントからの参加登録（この NEM モード自体がマルチシグ未対応）、ハードウェアウォレット。

### 公式ウォレットとの違い
- 報酬履歴の最終ページ数は、公式は 15 件で割っていたが（1ページ10件で取得しているため、ずれる）、ここでは 10 件で割る

## NEM: ハーベスト（委任ハーベスト）
公式 NEM Nano Wallet の「リモートアカウントの管理」（`importanceTransfer` モジュール）の流れを、KASANE Wallet の NEM モードに移植。

- サイドメニューの「ハーベスト」（`/harvest`）が NEM でも出る。Symbol は従来の `HarvestSettings`、NEM は `pages/nem/NemHarvest.tsx`（`router.tsx` の `ByChain`）。スーパーノードプログラムはその下に続く
- 流れは公式と同じ2段階
  1. **リモートアカウントの有効化 / 無効化**: 重要性転送を署名して送信（SDK では Symbol の用語に合わせて `AccountKeyLinkTransactionV1`、ACTIVATE = `LinkAction.LINK` / DEACTIVATE = `LinkAction.UNLINK`）。手数料 0.15 XEM。ネットワーク承認から約6時間で有効になる（ACTIVATING → ACTIVE。無効化は DEACTIVATING → INACTIVE）
  2. **ノードでハーベスト開始 / 停止**: 選んだ HTTPS ノードへ、リモートアカウントの秘密鍵を `POST /account/unlock`（停止は `/account/lock`）。ノードの空き枠は `GET /account/unlocked/info`、リモートの稼働状態は `/account/get` の `meta.status`（UNLOCKED / LOCKED）
- 画面: ハーベストの状態（アカウント、XEM残高、有効残高と必要な有効残高 10,000 XEM、作成したブロック数、リモートの状態、リモートのアドレス、ノードでの稼働状態）、手順1（有効化 / 無効化）、手順2（ノードの選択 → 開始 / 停止）。操作はどれも「確認ダイアログ → パスワード」で実行
- **リモートアカウント**は、メインアカウントの秘密鍵から決まった方法で導出する（`lib/nem/harvest.ts` の `deriveNemRemoteAccount`: SHA3-256(固定の文字列 || 秘密鍵)）。保存は不要で、パスワードを入力するたびに作り直す。リモートの**公開鍵だけ**を `Wallet.nemRemotePublicKey` に保存し、パスワードなしでアドレスを表示できるようにした
  - 公式 NEM ウォレットが同じ鍵から作るリモートアカウントとは**別のアカウント**。公式ウォレットで有効化済みのアカウントは、先に公式ウォレットで無効化してからこちらで有効化すること
- ノード候補: 設定で指定したノード + 内蔵の HTTPS ノード。URL の手入力も可（HTTPS のみ）。最後に使ったノードは端末に覚える（localStorage、ウォレットごと）
- 主な追加・変更: `lib/nem/harvest.ts`（新規）、`pages/nem/NemHarvest.tsx`（新規）、`lib/nem/tx.ts`（`signNemImportanceTransfer`）、`lib/nem/constants.ts`、`lib/storage.ts`（`nemRemotePublicKey`）、`router.tsx`、`components/NavigationDrawer.tsx`、`i18n/messages.json`（ja/en の `nemharvest`）
- 上の「NEM（NIS1）対応」の項にある「ハーベストは Symbol 専用」は、この項で無効

### 未対応（NEM ハーベスト）
マルチシグアカウントの委任ハーベスト、ハードウェアウォレット、ハーベスト報酬の履歴表示、リモートアカウントを自分で指定すること（公式ウォレットの「リモート公開鍵を使用」）。

## NEM: NEMonster
公式 NEM Nano Wallet の「NEMonster」（NEMのブロックチェーンで遊ぶ小さな収集ゲーム）を、NEM のメニューに追加した（`/nemonster`、NEM 専用。Symbol では Home へ戻る）。
- 仕組み（公式ウォレットと同じ。同じアカウントなら両方で同じコレクションが見える）:
  - アカウントごとに専用の宛先（シンク）アドレスがある。秘密鍵は Keccak-256(`"NEMonster-" + アドレス`)（`lib/nem/nemonster.ts` の `nemonsterSinkAddress`）。誰も鍵を持たない、宛先としてだけ使うアドレス
  - 「モンスターを捕まえる」＝その宛先へ **0 XEM** を送る（メッセージなし。かかるのは手数料 0.05 XEM だけ）。送る前に確認ダイアログ → パスワード
  - 1つの送信（トランザクションのハッシュ）が1匹のモンスター。ハッシュから色・体・髪・目・口・歯・グラデーション・名前が決まる（`lib/nem/monster.ts`。公式の djb2 ハッシュ処理をそのまま移植し、5,000件のハッシュで元のコードと全項目が一致することを確認済み）
  - コレクション ＝ 宛先への受信トランザクション（`/account/transfers/incoming`）のうち、自分が署名したもの（マルチシグの包みも判定）＋ 最初の仲間（Jeff The Monster Slayer）
- 画面: 説明、捕まえる（宛先アドレス・手数料・ボタン）、コレクション（6匹ずつのページ送り、各モンスターのハッシュからエクスプローラへのリンク）。送信後、ブロックに取り込まれるまで（約1分）は「捕獲中」と表示し、15秒ごとに自動で再読み込みする
- 絵は公式の `css/NEMonster.css` をそのまま使い、全ルールを `.nemonster-scope` の下に限定して他の画面に影響しないようにした（`pages/nem/nemonster.css`）
- 主な追加・変更: `lib/nem/monster.ts`（新規）、`lib/nem/nemonster.ts`（新規）、`pages/nem/NemMonster.tsx`（新規）、`pages/nem/nemonster.css`（新規）、`router.tsx`、`components/NavigationDrawer.tsx`、`i18n/messages.json`（ja/en の `nemonster`、`home.nav_nemonster`）

### 未対応（NEMonster）
マルチシグアカウントからの捕獲、2,000匹を超えるコレクション（読み込みの上限）、モンスターの画像保存・共有。

## 追加ステップ 1: プロファイルのパスワード変更
公式 Symbol Desktop Wallet 1.2.0 の「Profile password」に相当。
- 「プロファイルの設定」に **パスワードを変更** を追加（`pages/wallet/WalletSettings.tsx`、`components/ChangePasswordDialog.tsx`）。いまのパスワード＋新しいパスワード（2回）を入力。
- `WalletsHelper.changeProfilePassword`（`lib/storage.ts`）:
  1. いまのパスワードを `PinCodeHelper.check` で確認（失敗回数のロックアウトも従来どおり）。
  2. そのプロファイルの全アカウント（Symbol / NEM / インポートした秘密鍵）の秘密鍵とニーモニックを新しいパスワードで暗号化し直す。ひとつでも復号できなければ何も保存せず中止。
  3. 確認用ハッシュを差し替える。失敗したときは暗号化を元のパスワードへ戻す。
- 新しいパスワードの条件は作成時と同じ（8文字以上、72バイト以内）。ニーモニック・秘密鍵そのものは変わらない。
- 他のプロファイルのパスワードには影響しない。

## 追加ステップ 2: 取引履歴の強化（Symbol）
公式 Symbol Desktop Wallet 1.2.0 の「Transactions」一覧・詳細に相当。**Symbol のみ**。NEM の履歴は従来のまま。
- `/transaction/list`（Symbol）: **承認済み / 未承認 / 署名待ち（Partial）の3タブ**、**種類フィルター**（送金・アグリゲート・モザイク・ネームスペース/エイリアス・メタデータ・マルチシグ・制限・ロック・キーのリンク）、**方向フィルター**（受信・関与 / 送信＝自分が署名）、25件ずつの「もっと見る」、再読み込み、**CSV書き出し**（表示中のタブ＋フィルター結果）。
- 表示する種類は全25種（送金、アグリゲート、モザイク定義/供給量変更/回収、ネームスペース登録、エイリアス、メタデータ3種、マルチシグ設定、制限5種、ハッシュロック/シークレットロック/プルーフ、キーのリンク4種）。未知の種類は「不明な種類」。
- `/transaction/view?hash=…&status=confirmed|unconfirmed|partial`（新規、Symbol のみ）: ハッシュで取得する詳細画面。署名者・公開鍵・手数料・日時（未承認/署名待ちは有効期限）・ブロック高・エクスプローラのリンク。送金は宛先・モザイク・メッセージ（暗号化は「暗号化されています」）。アグリゲートは **内部のトランザクション一覧と連署者**。その他の種類は REST が返す項目を翻訳付きで一覧表示（翻訳が無い項目は項目名のまま）。
- CSV は UTF-8（BOM付き）。`= + - @` で始まるセル（メッセージや名前は他人が決められる）は先頭に `'` を付けて、表計算ソフトで数式として実行されないようにしている。
- 新規: `lib/symbol/history.ts`（取得・整形・フィルター・CSV）、`pages/transaction/SymbolTransactionList.tsx`、`SymbolTransactionDetail.tsx`。変更: `router.tsx`（`ByChain`）、`i18n/messages.json`（ja/en の `history`）。
- Home の「最近の取引」（送金のみ）と従来の `/transaction/detail` はそのまま。
- 従来の一覧にあった「アグリゲートの中の送金」は、新しい一覧ではアグリゲート1行として表示され、詳細で内訳を見る形になった（一覧の取得を種類を問わない形に変えたため）。

### 未対応（取引履歴）
通知（WebSocket による即時更新）は後のステップ。ブラックリスト取引の非表示はアドレス帳のステップ。メッセージの復号は暗号化メッセージのステップ。

## 追加ステップ 2（仕上げ）: 期限切れ表示・WebSocket即時更新・通知・通知音
ステップ2の取りこぼしを実装。**Symbol のみ**。
- **期限切れ表示**: 未承認・署名待ちの取引で有効期限を過ぎたものに「期限切れ」を表示（一覧のチップ、詳細のチップと説明）。署名待ちは「署名を集めても承認されません」と案内。`isExpired`（`lib/symbol/history.ts`）。
- **WebSocket による即時更新**（`lib/symbol/live.ts`）: ノードの `wss://<ノード>/ws` に接続し、自分のアドレスの `confirmedAdded` / `unconfirmedAdded` / `unconfirmedRemoved` / `partialAdded` / `partialRemoved` / `cosignature` / `status` を購読。切断されたら 1→2→4…最大30秒の間隔で再接続（再接続時は別ノードも探す）。
- イベントを受けると、開いている画面が自動で再読み込みされる（`appStore.liveTick`、イベントが続けて来たときは1.5秒まとめて1回）: Home（残高・最近の取引）、取引履歴（表示中のタブは行を消さずに更新、他のタブは開いたとき）、取引詳細（承認されて別のグループへ移った取引も追いかける）。
- **新着通知**（`components/LiveUpdates.tsx`）: 承認 / 未承認 / 署名待ち / 連署追加 / 拒否（理由コード付き）を画面下に表示。押すとその取引の詳細へ。メニューのある画面（ウォレット使用中）でのみ動作。
- **通知音**: 公式 Symbol Desktop Wallet 1.2.0 の `ding.ogg`（Apache-2.0）を同梱（`assets/ding.ogg`）。ブラウザは画面を一度操作するまで音を出せないため、その前は鳴らない。
- **設定**: 「新着の通知」「通知音」をオン/オフ（Symbol のとき表示。既定はどちらもオン。端末に保存）。
- `fetchHistoryDetailAny`: 詳細を探すとき、指定のグループに無ければ他のグループも探す（404 のときだけ）。

### トランザクションURIについて（訂正）
公式デスクトップウォレットでは、トランザクションURIは **取引履歴の詳細ではなく送金フォームの中** にある（作成中の取引を `web+symbol://transaction?data=…` として表示する機能と、URIを読み込んで送金フォームに反映する機能）。履歴の詳細の項目としては存在しないため、ステップ2には含めず、**表示と読み込みを送金フォームに実装した（下の「トランザクションURI」の項）**。請求書QRなど他のQRはステップ6で続ける。

## トランザクションURI（送金フォーム）
公式デスクトップウォレットと同じく、**送金フォームの中**に実装。**Symbol のみ**（NEM では出ない）。
- **表示**: 送る画面で、入力が完全で手数料が出ているとき、手数料の下に折りたたみの「トランザクションURI」が出る（`pages/top/TransactionUriCard.tsx`）。開くと `web+symbol://transaction?data=<未署名トランザクション(hex)>&type=16724&generationHash=…&nodeUrl=…` をテキスト・コピー・QRで表示。入力を変えると作り直す（0.3秒まとめ）。
  - `data` は**署名なし**（署名欄はゼロ）。開いた人が内容を確認して自分で署名する。有効期限は作成から2時間（このウォレットの送金と同じ）。手数料は選んでいる段階（遅い/標準/速い）。
  - `nodeUrl` は接続中のノード（解決できなければ省く）。URIが2,000文字を超えるときはQRにせずテキストだけ。
- **読み込み**: 送る画面の送信先欄の下の「URIから読み込む」に貼り付け。`web+symbol://transaction?…`（送金のみ）・`web+symbol://request?…`・アドレスに対応。カメラの読み取り（`Scan.tsx`）も同じ処理で、`web+symbol://transaction` のQRを読める。
  - 送信先・モザイク・金額（分割可能数に合わせて換算）・メッセージが送金フォームに入る。**署名・送信はしない**（確認画面とパスワードは従来どおり）。URIの有効期限・手数料は使わず、送るときに作り直す。
  - 次のものは**読み込まずにエラーを表示**: 送金以外の種類、モザイクが複数ある送金（送る画面は1種類だけ。1つに切り詰めない）、暗号化メッセージ付き、別ネットワークのURI（`generationHash` が違う／アドレスのネットワークが違う）。
  - 取引リクエストQR（Symbol QR v3 の type 3）にも同じ検査を適用（以前は複数モザイクの2つ目以降と暗号化メッセージを黙って落としていた）。
- 新規: `lib/symbol/txUri.ts`（URIの組み立て・解析）、`lib/applyScanned.ts`（読み取り結果をフォームへ反映。`Scan.tsx` と「URIから読み込む」で共用）、`pages/top/TransactionUriCard.tsx`、`dev-tests/transaction-uri.test.ts`（`npx tsx dev-tests/transaction-uri.test.ts`）。変更: `lib/symbol/tx.ts`（`serializeUnsignedTransfer`）、`lib/symbol/qr.ts`、`pages/top/Scan.tsx`、`pages/top/SendForm.tsx`、`i18n/messages.json`（ja/en の `txuri`）。
- 履歴の**詳細画面には出さない**: ノードのREST APIは取引のシリアライズ済みデータを返さず、SDKもJSONから組み立て直せないため。

### 不具合の修正: メッセージなしの送金
SDK 3.3.3 は `message: undefined` を渡すと「descriptor does not have attribute message」で失敗する（キーごと省けば成功）。メッセージなしの送金を組み立てる3か所（通常の送金 `buildTransfer`、アグリゲート内の送金 `buildEmbedded`、マルチシグの内側の送金）が `message: encodeMessage(...)` と書いていたため、**メッセージを付けない送金**で失敗していた。`messageField()`（`lib/symbol/tx.ts`）でキーを省く形に統一。回帰テストは `dev-tests/transaction-uri.test.ts`。

## 取引履歴への入口
- サイドメニューに **取引履歴**（Home の下）を追加。3タブ・フィルター・CSVの一覧（`/transaction/list`）を直接開ける。この画面を開いている間は Home ではなくこの項目が選択表示になる。
- Home の取引履歴リボンの「すべての取引履歴を見る」を、送金が1件もないときも表示（未承認・署名待ち・送金以外の種類は、この一覧にしか出ない）。


## 取引履歴を Home の「取引履歴」に統合
- サイドメニューの「取引履歴」と専用ページ（`/transaction/list`）をなくし、履歴の本体を Home の「取引履歴」セクションに移した。Home の直近5件表示と「すべての取引履歴を見る」リンクも廃止（二重だったため）。
- Symbol: `pages/top/SymbolHistoryPanel.tsx`（3タブ・種類/方向フィルター・再読み込み・CSV・もっと見る・エクスプローラー）。NEM: `pages/top/NemHistoryPanel.tsx`（従来の一覧）。どちらも、セクションを開いたときに読み込む。
- `/transaction/list` は Home（取引履歴を開いた状態）へ転送する（古いリンク用）。取引の詳細画面の戻る先は Home。取引の詳細を開いている間も、サイドメニューでは Home が選択状態になる。
- Home の起動時に直近の取引を取得する処理（と `homeCache` の `recentTransactions`）は不要になったので削除。

## 請求書QRをPDFで保存
- 請求書QR（`InvoiceCard`）に **「PDFで保存」** ボタンを追加。バックアップのペーパーウォレットと同じ KASANE デザインの A4・1枚の PDF を端末の中で作ってダウンロードする（iOS は共有シート）。アップロードも保存もしない。
- 載る内容: 請求書QR、支払先アドレス、モザイクと金額（最大5件）、メッセージ、有効期限（UTC）、ネットワーク、注意書き。
- メッセージは、ASCII のときだけ文字で印刷（長いときは4行まで）。日本語などは「QRに含まれています」と表示（QR 自体には全文が入っている）。PDF の標準フォントで描くため、ペーパーウォレットと同じ方針。
- ボタンを押した時点で QR を作り直す（請求の有効期限＝作成から2時間 が、PDF を作った時点から始まる）。印刷した紙は、期限を過ぎたら使えない。
- 追加: `lib/invoicePdf.ts`（レイアウト）、`lib/invoicePdfExport.ts`（QR の画像化とダウンロード）、`dev-tests/invoice-pdf.test.ts`（`npx tsx dev-tests/invoice-pdf.test.ts`）。変更: `lib/paperWallet.ts`（ヘッダー・フッター・部品の共有化）、`lib/paperWalletExport.ts`（`qrToPng` などを共有）、`i18n/messages.json`（`invoice.download_pdf` など）。


## 署名・連署QR（署名済みトランザクション / 連署の依頼 / 連署済み / テンプレート）
Symbol のみ。プロファイル選択画面の右上「オフライントランザクション」（`/signqr`）で、4種類のQR（またはその文字列）を読み込む。生成は送る画面・マルチシグの画面にある。

**形式**: KASANE 独自のJSON（Symbol QR v3 の type 0〜3 とは別。他のウォレットは読めない）。`{"kasane":1,"kind":…,"network_id":…,"chain_id":<generation hash>,"data":{…}}`。`data` の中身は標準のSymbolのデータ（シリアライズ済みトランザクションのhex、アグリゲートのハッシュ、連署の署名）なので、取り出して他のツールで使える。別ネットワークのQR（`network_id` / `chain_id` が違う、または無い）は読み込まずエラー。2,000文字を超えるときはQRにせず文字列のコピーだけ。

| 種類 | 作る場所 | 読み込むとき |
| --- | --- | --- |
| 署名済みトランザクション（`signed`） | 送る画面の確認画面「署名してQRにする（送信しない）」。パスワードで署名し、**送信はしない**。有効期限は署名から2時間 | 種類・署名者・手数料・期限・送金の中身を表示 →「ノードに送信」 |
| 連署の依頼（`cosign_request`） | マルチシグ画面の承認待ちの各カード、およびマルチシグ送金・変更の完了画面の「連署QRを表示」 | 内容を表示 →「連署する」（パスワード）→ 連署済みQRを表示 / ノードへ送信 |
| 連署済み（`cosignature`） | 連署の依頼を読み込んで連署した後の「連署済みQRを表示」 | 署名を検証し、対象の取引（ノードにあれば）を表示 →「連署をノードに送信」 |
| テンプレート（`template`） | マルチシグ送金の画面（入力が揃ったら）「テンプレートQRを作る」 | 送金元・送信先・金額を表示 →「マルチシグ送金の画面で開く」（入力済みで開く。署名・送信はそこで） |

- **読み込み側は、QRの申告ではなくデータから判断する**: ハッシュはバイト列から計算し直し、QRの `hash` と違えば拒否。署名なし・別ネットワーク・期限切れ・連署が必要な（ボンデッド）トランザクションを署名済みQRとして送ることは拒否（期限切れは送信・連署のボタンを無効にする）。連署は、依頼にデータが入っていればそのハッシュ（計算し直した値）に、ハッシュだけならノードが返した取引のハッシュに署名する。
- **連署の依頼QR**: 完了画面のQRは署名済みアグリゲートのデータを含む（収まらなければハッシュだけ）。承認待ちの一覧から作るQRはハッシュだけ（ノードのRESTは取引のシリアライズ済みデータを返さないため）で、読み込む側のノードに取引が見えている必要がある。
- **署名済みQRは送金（Transfer）のみ**。アグリゲートやマルチシグの署名済みデータをQRにする入口は無い（読み込みは、ボンデッド以外のトランザクションならどの種類でも送信できる）。
- **テンプレートの意味**: マルチシグの送金（1種類のモザイク）。1アカウントの送金のテンプレートは、これまでの請求書QR（Symbol QR v3 の type 3）がそのまま使える。
- 変更: `lib/symbol/kasaneQr.ts`（形式・検証。SDKなし）、`lib/symbol/payloadSummary.ts`（トランザクションの内容の読み取り）、`pages/signqr/SignQrPage.tsx`、`components/QrTextDialog.tsx`、`lib/symbol/api.ts`（`signTransferForExport`。`sendTransfer` は同じ組み立てを共有）、`lib/symbol/multisigApi.ts`（`announceCosignature` / `fetchPartialByHash`。`submitMultisig` が署名済みデータも返す）、`pages/send/SendConfirmation.tsx`、`pages/multisig/*`（`ItemView` を `parts.tsx` へ移動）、`lib/applyScanned.ts`（送る画面のスキャナーはこのQRを読まず、読み込む場所を案内）、`router.tsx`、`NavigationDrawer.tsx`、`i18n/messages.json`（`signqr`）。
- テスト: `dev-tests/kasane-qr.test.ts`（形式。SDKなしで動く）、`dev-tests/sign-qr-flow.test.ts`（実際のSDKで署名→QR→ハッシュの再計算、連署の検証）。


## マルチシグ画面のUI
- マルチシグの各画面（`/multisig`・`/multisig/convert`・`/multisig/send`）を「ラベル（左）・入力（中央）・ヒント（右）」の行レイアウトに統一（`pages/multisig/parts.tsx` の `SectionCard` / `FormRow` / `Field` / `ValueBox`）。スマホでは縦積み
- 変換・設定変更画面: 操作タイプ、変換されるアカウント、連署者（なしの表示＋「連署者を追加」）、新しい最小承認者数 / 最小削除承認者数（ヒント付き）、手数料の順。送信の流れ（確認→パスワード）は従来どおり

## ハーベスト画面のUI
- 上部に「ハーベスト状況（再読み込み＋有効/無効）・XYM残高」、その下にタブ付きのカード（「デリゲートハーベスティング」「キーリンク」（後で追加するため無効化）「ハーベスト履歴」）。1カラム
- 「ハーベスト履歴」タブ: ブロックをハーベストして受け取った報酬（日時・ブロック・報酬額、直近100件、10件ずつ）。Homeの「ハーベスト履歴」と同じ `fetchHarvestRewards`（ブロックのレシート）を使う。タブを開いたときだけ読み込む。以前の「ハーベストされたブロック」の表と「生成ブロック」の数は削除
- ハーベストのノード指定に「URLを入力」を追加: 入力したURLの `/node/info` から公開鍵（とノード名）を自動取得し、ネットワークが違うノードは弾く（`fetchHarvestNodeByUrl`）

## サイドメニューのUI
- 行は全幅・大きめの線画アイコン（`components/NavIcons.tsx`）。開いているページは従来どおりメニューの色のグラデーションで塗る。項目名は「ホーム」「ハーベスティング」に

## オフライン署名（`/offline-sign`、Symbolのみ）
- ネット接続のないPCで送金に署名し、QRコード・JSON（テキスト／`.json`ファイル）で持ち出す画面。サイドメニューの「オフライン署名」。**この画面はノードに一切問い合わせない**（署名は `signTransfer`、手数料は `transferSize` で計算）
- ネットワークに聞けないものは手入力: 手数料の倍率（既定100）、有効期限（1・2・3・6時間。署名時刻はこの端末の時計）、非XYMモザイクの可分性。複数モザイク（最大10）に対応。メッセージは平文のみ（暗号化は相手の公開鍵をチェーンから取る必要があるため不可）
- 出力は「署名済みQR」（`kasaneQr.ts` の `signed`）と同じ形式。ネットに接続したPCの「署名・連署QR」で、読み取り・貼り付け・画像・**JSONファイルの読み込み（追加）**のどれでも送信できる
- オフラインPCに必要なもの: アプリ自体（ビルド済みの静的ファイル／インストール済みPWA）と、署名に使うウォレット（ニーモニックや秘密鍵でインポート済み）。署名の前に、端末の日付と時刻を確かめること
- 変更: `pages/offline/OfflineSignPage.tsx`、`pages/signqr/SignQrPage.tsx`（JSONファイル読み込み）、`router.tsx`、`components/NavigationDrawer.tsx`、`i18n/messages.json`（`offline`、`home.nav_offline`、`signqr.json_file_button`）

- ハーベストの開始ボタンは、残高が「必要な残高（10,000 XYM）＋開始の手数料」に足りないとき灰色で押せない（手数料が取得できない間は必要な残高だけで判定）。足りない理由を警告で表示（`start_balance_short`）

## 署名・連署QRの入口（プロファイル選択画面の右上）
- 「署名・連署QR」は、Symbolのサイドメニューから外し、プロファイル選択画面（`/wallet/select`）の右上のボタン「オフライントランザクション」から開く（`/signqr`。メニューなし、最初の画面と同じ固定のKASANEデザイン。開くときにSymbolへ切り替える。戻るボタンはプロファイル選択へ）
- 「オフライン署名」（`/offline-sign`）は従来どおりSymbolのサイドメニューにある（プロファイルを選んでから、ウォレットの中で署名するため）
- `KasaneStage` に右上のスロット（`topRight`）を追加

## オフライン連署（`/offline/cosign`、Symbolのみ）
- ネット接続のないPCで、連署の依頼（ボンデッドのアグリゲート）に連署し、連署済みのQR・JSON（テキスト／`.json`ファイル）で持ち出す画面。「オフライントランザクション」（`/offline`）の3つ目のカード。**この画面はノードに一切問い合わせない**
- 読み込めるのは、**トランザクション本体を含む**連署の依頼（読み取り・画像・JSONファイル・貼り付け）。ハッシュだけの依頼は、内容を確認できないので拒否（開始した人の「連署QRを表示」は、QRに収まらないときハッシュだけになる。そのため、このダイアログに **JSONファイルを保存** を追加。本体入りのJSONを持ち出せる）
- 内容はすべてバイト列から読み直す: ハッシュの再計算（QRの申告と違えば拒否）、ネットワーク、署名の有無、ボンデッドであること、**内部トランザクションがハッシュ（`transactionsHash`）と一致すること**。アグリゲートのハッシュは内部の中身を含まないので、中身をすり替えるとハッシュはそのままで表示だけ変わる。一致しなければ連署しない（この確認は、オンラインの「署名・連署QR」の連署にも追加）
- モザイクは、ネットワーク通貨と、この端末が覚えているもの（`mosaicCache`）だけ名前・桁数を表示。それ以外はIDと最小単位の数量で表示
- 有効期限は端末の時計で判定（期限切れは連署ボタンを無効にする）。連署するアカウントは、キーのあるSymbolのアカウントから選ぶ。開始した人（アグリゲートの署名者）のアカウントでは連署できない。オフラインでは、そのアカウントが本当に連署者かは確認できない（連署者でなければ連署は無視される）
- 出力は「連署済み」QR（`kasaneQr.ts` の `cosignature`）。ネットに接続したPCの「署名・連署QR」で、読み取り・貼り付け・画像・JSONファイルのどれでも送信できる
- 変更: `pages/offline/OfflineCosignPage.tsx`（新規）、`pages/offline/signingAccounts.ts`（新規。署名アカウントの選択を `OfflineSignPage` と共有）、`lib/saveTextFile.ts`（新規）、`lib/symbol/payloadSummary.ts`（`offline` / `knownMosaics` オプション、`contentsMatchHash`）、`components/QrTextDialog.tsx`（`file`）、`pages/multisig/parts.tsx`（連署QRにJSON保存）、`pages/signqr/SignQrPage.tsx`（内容とハッシュの一致確認）、`pages/offline/OfflineHub.tsx`、`router.tsx`、`i18n/messages.json`（`offline_cosign`、`signqr.problem_contents_mismatch`）
- テスト: `dev-tests/offline-cosign.test.ts`（実際のSDKで、ネットワーク呼び出しなしの読み取り、ハッシュ再計算、モザイク表示、連署の検証、内容のすり替え検出）

## 他のツール（symbol-cli・SDK・REST）のペイロードの読み込み
- 「署名・連署QR」（`/signqr`）と「オフライン連署」（`/offline/cosign`）で、KASANE のQR/JSONに加えて、次の形式をそのまま読み込める（貼り付け・JSONファイル・QR・画像）: 
  - 署名済みトランザクションのペイロード（16進文字列。`0x`・改行・空白・大文字小文字は不問。ターミナルの `Payload: …` の行ごと貼り付けも可）
  - ペイロードを含むJSON（`{"payload":"…"}`、`{"signedTransaction":{"payload":"…"}}`、`{"transactionPayload":"…"}`、それらの配列の先頭）
  - 連署の本文（`{"parentHash","signature","signerPublicKey","version"}`。RESTの連署のアナウンス本文）
  - 64桁のハッシュだけ（ハッシュのみの連署の依頼。内容はノードから取るので、オンラインの画面のみ）
- **種類はバイト列から判断する**: トランザクションの種類がボンデッドのアグリゲートなら連署の依頼（本体入り）、それ以外は署名済みトランザクション。ハッシュはバイト列から計算し直し、JSON内の `hash` は無視。ネットワークはネットワークバイトで判断（ペイロードにはチェーンIDが無いので、ネットワークバイトが一致すれば今のネットワークのものとみなす）。別ネットワークは拒否
- 署名のないペイロード（未署名）は、これまでどおり「署名が入っていません」で拒否。このウォレットは他ツールの未署名トランザクションに署名しない
- 対象外: ボンデッドを送るためのハッシュロックの送信（開始した人が済ませている前提）、`web+symbol://transaction?data=…`（送金フォームで読む既存の機能）
- 変更: `lib/symbol/externalPayload.ts`（新規）、`pages/signqr/SignQrPage.tsx` / `pages/offline/OfflineCosignPage.tsx`（読み込みを `parseAnyInput` に）、`i18n/messages.json`（説明文）
- テスト: `dev-tests/external-payload.test.ts`

## オフライントランザクションの画面構成（公式ウォレットのオフライン画面に合わせた）
- `/offline` は `/offline/sign` へ移動（カード3枚のハブは廃止）。プロファイル選択画面の**右上**のボタン「オフライントランザクション」から開く（プロファイルと同じタイルには並べない。枠線つきで目立たせ、スマホでは短い表示「オフライン」にしてロゴと重ならないようにした）
- 共通の枠（`pages/offline/OfflineShell.tsx`）: 上に **タブ**「転送トランザクション | トランザクションに連署」、その下に **ステップ表示**（今のステップはグラデーション、済みは ✓、これからは薄い表示）、一番下に「署名したデータを送信するには → 署名・連署QRを開く」
  - 転送トランザクション: ① トランザクションを準備 → ② QRをダウンロード
  - トランザクションに連署: ① トランザクションをインポート（QRコード / QR画像 / JSONファイル / ペイロードの貼り付け。symbol-cli のペイロードも可）→ ② 内容を確認して連署 → ③ QRをダウンロード
- 結果の画面は、ダイアログではなく画面内にQR・テキストのコピー・QR画像の保存・JSONファイルの保存を表示（`components/QrTextPanel.tsx`。`QrTextDialog` も同じ部品を使う）
- 削除: `pages/offline/OfflineHub.tsx`。変更: `OfflineSignPage.tsx` / `OfflineCosignPage.tsx` / `router.tsx` / `i18n/messages.json`（`offline_ui`）

## ホームの「QRコードのインポート」「トランザクションURIをインポート」（マルチシグ画面の「署名・連署QRを読み込む」ボタンの廃止）
- マルチシグ管理画面（`/multisig`）の「署名・連署QRを読み込む」ボタンを**廃止**。
- ホーム画面の履歴リボンの右に、リボンを2つ追加（押すと、他のリボンと同じように下に展開。Symbolのみ。閲覧用プロファイルには出さない＝署名できないため）:
  - **QRコードのインポート** — 署名・連署QR（署名済み／連署の依頼／連署済み／テンプレート）を、カメラ・QR画像・JSONファイル・貼り付けで読み込む（中身は「署名・連署QR」画面と同じ。`SignQrReader` として取り出して共通化）。署名・連署QRではないものは、アドレス／請求書のQRとして試し、読めたら「送る」を開いて入力済みにする。
  - **トランザクションURIをインポート** — `web+symbol://transaction?data=…`（送金）、`web+symbol://request?…`、アドレスを貼り付けて読み込み、「送る」を開いて送信先・モザイク・金額・メッセージを入力済みにする（送金フォームの「URIから読み込む」と同じ処理）。署名・送信は、「送る」でパスワードを入れるまで行わない。
- プロファイル選択画面右上の「オフライントランザクション」から開く「署名・連署QR」画面（`/signqr`）は、そのまま残す。
- 変更: `src/pages/top/Home.tsx`、`src/pages/top/ImportQrPanel.tsx`・`ImportUriPanel.tsx`（新規）、`src/pages/signqr/SignQrPage.tsx`（`SignQrReader`）、`src/pages/multisig/MultisigTop.tsx`、`src/store/appStore.ts`（`HomePanel`）、`src/i18n/messages.json`（`home.import_*`。`signqr.open_button` を削除、`signqr.use_signqr_screen` の案内を更新）。
- 制限: トランザクションURIは、これまでどおり**単純な送金（1種類のモザイク・暗号化なし）だけ**読み込める。それ以外のトランザクション（アグリゲートなど）のURIは「読み込めません」と出る。ビルドと実機での表示は未確認。

## 履歴：受け取りの表示と「完全」→「コンプリート」
- 原因1: 送金の受け取りかどうかを「宛先が自分のアドレスと同じ」で判定していたため、**宛先がネームスペース（エイリアス）で書かれた受け取り**が「送金」（↑、`-`）として出ていた。署名が自分以外の送金は受け取りとして扱うよう修正（履歴の一覧 `history.ts`、旧来の取引取得 `api.ts` の両方）。
- 原因2: **アグリゲート（コンプリート）で届いた受け取り**は、一覧では「アグリゲート」としか出ず、金額も向きも分からなかった。自分が署名していないアグリゲートは中のトランザクションを読み、自分宛ての送金を**モザイクごとに合計して「+金額」と↓で表示**する（CSVのモザイク欄にも入る）。読めないときは、これまでどおりの表示。
- 表示名「アグリゲート（完全）」を「アグリゲート（コンプリート）」に変更（履歴の種別・署名QR・アカウント制限の操作名）。
- 変更: `src/lib/symbol/history.ts`、`src/lib/symbol/api.ts`、`src/pages/top/SymbolHistoryPanel.tsx`、`src/i18n/messages.json`、`dev-tests/history-reception.test.ts`（`npx tsx dev-tests/history-reception.test.ts`。通信なし）。
- 制限: アグリゲート内の宛先がエイリアスの場合は、自分宛てとして数えない（解決していないため）。ビルド・テスト・実ネットワークは未確認。

## マルチレベルマルチシグ（連署者がさらにマルチシグ）
- Symbolでは、署名できるのは**普通のアカウントだけ**。連署者がマルチシグのアカウントのときは、そのアカウントの連署者たちが（そのアカウントの承認数に達するまで）署名することで承認される。アグリゲートに実際に付く連署は、階層のいちばん下の（普通の）アカウントのもの
- 階層の計算（通信なし）: `lib/symbol/multisigTree.ts`（新規）
  - `missingSignatures` … 承認に足りない署名の数。マルチシグは「承認数ぶんの、いちばん少なく済む連署者」を選んで足し、普通のアカウントは署名済みで0・未署名で1。ループや承認数が連署者数を超える設定は `Infinity`
  - `planApproval` … このウォレットが署名できるか（`eligible`。どの深さの連署者でもよい）、**ウォレットの署名だけで承認できるか（`selfSufficient`＝コンプリートで送れる）**、ほかに集める署名の数（`others`）
  - `modificationCosignatures` … 設定変更の連署の数。現在の連署者（承認に必要な分）**と**追加する連署者（全員が署名する。マルチシグを追加するときは、その連署者たちが署名する）の合計
  - `levelsBelow` / `depthAfterChange` … 階層の深さ（ネットワークの上限 `maxMultisigDepth`、通常3）。`treeRows` … 表示用の行
- 取得: `lib/symbol/multisigApi.ts`
  - `fetchCosignerGraph` … 連署者の木を下へたどって取得（同じアカウントは1回だけ）。`fetchCosignedAccounts` … このウォレットが連署しているアカウントを、**別のマルチシグ経由のものも含めて**上へたどって取得（`level` と `via`）。`fetchMaxMultisigDepth` … `/network/properties` から階層の上限（取れなければ3）
  - 署名待ち（`PartialTransaction`）に `signers`（作成者と連署者のアドレス）を追加
- 画面
  - マルチシグ管理（`/multisig`）: 自分のアカウントの連署者を**階層で表示**、「連署しているアカウント」に別のマルチシグ経由のアカウントも表示（「N階層上、◯◯を経由」）、署名待ちに**アカウントごとの承認の進み具合**（「あと◯人の署名が必要」）
  - マルチシグから送金: 経由のアカウントも選べる。コンプリートにするかボンデッドにするかと連署の数を、階層から計算（連署者が1人承認のマルチシグだけなら、ウォレットの署名1つでコンプリートになる）
  - マルチシグの設定変更: 連署者にマルチシグのアドレスを追加できる（入力欄に「マルチシグアカウントです（承認 m / n）。あと◯人の署名が必要」と表示）。**ループ**（自分が連署しているアカウントを連署者にする）と**階層の深さ超過**は、送信前にエラーにする。このウォレットが、対象アカウントの連署者かどうかも、階層をたどって判定
  - アグリゲート／メタデータ（他のアカウント）／アカウント制限: 送信元にできるアカウントと、コンプリートかボンデッドか、手数料の連署の数を、同じ階層の計算に切り替え（`resolveSigner`）
- 変更の影響: **設定変更の手数料の見積り**は、これまで「追加する連署者の数」と「現在の連署者の必要数」の大きいほうだったが、両方が署名する必要があるため**合計**に直した（手数料の上限が足りなくなる誤りを避ける）。単純な（入れ子でない）マルチシグの送金・連署・制限の動作は従来どおり
- 変更: `lib/symbol/multisigTree.ts`（新規）、`lib/symbol/multisigApi.ts`、`lib/symbol/aggregateApi.ts`、`pages/multisig/{MultisigTop,MultisigSend,MultisigConvert,parts}.tsx`、`pages/aggregate/AggregatePage.tsx`、`pages/restriction/RestrictionPage.tsx`、`i18n/messages.json`（`multisig.nested_*` ほか）
- テスト: `dev-tests/multilevel-multisig.test.ts`（`npx tsx dev-tests/multilevel-multisig.test.ts`。階層の計算、ループ、深さ、手数料の連署の数、通信をモックした階層のたどり方、署名待ちの署名者。52項目）
- 制限: 型チェック・ビルド・既存テストは通過。**実ネットワークでの動作は未確認**（入れ子の変換・連署の受理はノード側の検証による）。アカウントの階層は上下とも `maxMultisigDepth` まで。ハッシュだけの連署の依頼を読み込む画面（署名・連署QR）は、従来どおり連署者かどうかを事前には確認しない。連署者の削除だけの変更は、ネットワークでは削除の最小署名数（`minRemoval`）が適用されるが、見積りは承認数で計算している（従来どおり）

## マルチシグツリー（`/multisig/tree`、Symbolのみ）
- 名称は「マルチレベルマルチシグ」に統一（旧称「入れ子マルチシグ」）。i18nのキーは `multisig.multilevel_*`
- マルチレベルマルチシグの階層を、いちばん上のアカウント（誰にも連署されていないもの）から、実際に署名する普通のアカウントまで、折りたたみできるツリーで表示。マルチシグのアカウントには承認数・削除数・連署者数、「表示中」「このウォレット」の印、アドレスのコピー、階層数・アカウント数、このウォレットが署名できる場合は「ウォレットの署名だけで承認できる／あとN人必要」を出す
- アドレスを入れると、ほかのアカウントのツリーも見られる（見るだけ。閲覧用プロファイルでも開ける）。空にするとこのウォレットのアカウント。ループや重複は「上に出ているアカウント」と表示して、それ以上は展開しない
- 入口: マルチシグ管理画面の「マルチシグツリーを見る」と、「連署しているアカウント」の各カードの「ツリー」
- 変更: `pages/multisig/MultisigTreePage.tsx`（新規）、`router.tsx`、`pages/multisig/MultisigTop.tsx`、`i18n/messages.json`（`multisig.tree_*`）。ブラウザでの見た目は未確認（型チェックとビルドは通過）


## マルチシグツリーをトーナメント表の見た目に（`/multisig/tree`）
- 折りたたみの縦リストをやめ、**トーナメント表**にした。**左＝実際に署名する通常のアカウント**、右へ進むほど上のアカウントで、**いちばん右が最終的に承認されるアカウント**。マルチシグのアカウントは、左の連署者のうち承認数の人が署名すると承認されて右へ進む（線でつなぐ）
- 各アカウントは四角いカード: マルチシグは大きく「承認数 / 連署者数」と「N人中M人の署名で承認」「連署者の削除はK人」、通常のアカウントは「署名する人」。短縮アドレス（全体は長押し／ホバーとコピーボタン）、「表示中」「このウォレット」（緑枠）、「上に出ているアカウント」（ループ・重複は展開しない）
- このウォレットが署名できるときは、マルチシグの各カードに「✓ 承認OK」または「あとN人」を表示（ウォレットの署名を数えた `missingSignatures`）
- 各マルチシグのカードの「−」「＋」で、左の連署者を閉じる／開く（従来の折りたたみ相当。深さ4より下は最初から閉じる）
- 表が画面より広いときは、表だけが横スクロール。いちばん上のアカウントが複数あるときは、縦に並べる
- 変更: `pages/multisig/MultisigTreePage.tsx`（`TreeNode` を `Bracket` / `AccountBox` に置き換え。取得と計算は変更なし）、`i18n/messages.json`（`multisig.tree_intro` / `tree_legend` を更新、`tree_flow` / `tree_card_rule` / `tree_card_removal` / `tree_card_signer` / `tree_step_ok` / `tree_step_need` / `tree_folded` を追加。`tree_threshold` は未使用になったが残してある）
- 制限: **ビルド・型チェック・ブラウザでの見た目は未確認**（この環境では依存パッケージを入れられず、構文だけ確認）。線は枠線（border）で描いているので、実機で線のつながりとスマホでの横スクロールを確認してほしい

## 設定画面：「マルチシグ口座の取引を表示」と「未知のアドレスからの署名依頼」（Symbolのみ）
- 設定（`/settings`）のタイルに2つ追加。ライブ通知・通知音と同じく、押すたびに切り替わる（NEMでは出さない）。説明文はタイルの下に表示。保存はアプリ設定（`appStore`、端末に保存）
  - **マルチシグ口座の取引を表示**（`showMultisigHistory`、**初期値オフ**）: オンにすると、ホームの履歴（承認済み／未承認／署名待ち）に、このウォレットが連署しているマルチシグ口座（別のマルチシグ経由のものも含む。`fetchCosignedAccounts`）の取引も混ぜて新しい順に表示。その行には「マルチシグ口座 NABC…XYZ」の印。同じ取引が両方に出るときは1回だけ（ウォレット自身のものとして）。読めない口座があっても、ほかの履歴は出す
  - **未知のアドレスからの署名依頼**（`allowUnknownSigners`、**初期値「許可する」＝これまでどおり**）: 「許可しない」にすると、アドレス帳に無い送信者の署名依頼には署名できない（連署ボタンを押すとエラー表示）。署名依頼の注意書きは赤になり、「追加」でアドレス帳に入れれば署名できる。連絡先・ホワイトリスト・自分のアカウントは常に署名できる。ブラックリストは、これまでどおり確認ダイアログから続行できる
- 「署名できない」判定は、マルチシグ管理（`/multisig`）の署名待ちの連署ボタンと、署名・連署QR画面の連署ボタンの2か所（`isUnknownSignerDenied`）。オフラインで連署する画面（`/offline`）には、これまでも送信者の確認が無く、今回も付けていない
- 変更: `src/store/appStore.ts`、`src/pages/settings/SettingsTop.tsx`、`src/lib/symbol/history.ts`（`fetchHistoryPageWithMultisig`、`HistoryItem.viaAccount`）、`src/pages/top/SymbolHistoryPanel.tsx`、`src/lib/signerTrust.ts`、`src/components/SignerTrustNotice.tsx`、`src/pages/multisig/MultisigTop.tsx`、`src/pages/signqr/SignQrPage.tsx`、`src/i18n/messages.json`（`settings.multisig_history` ほか、`history.multisig_account`、`addressbook.signer_unknown_denied`）
- 制限: **ビルド・テスト・実ネットワークは未確認**（この環境では依存パッケージを入れられず、構文だけ確認）。マルチシグ口座の履歴は、その口座から見た向きで出す（口座が受け取った送金は「受け取り」。口座が送った送金は、アグリゲートの中にあるため「アグリゲート」の行になり、金額は出ない）。ページ送りは口座ごとに同じページ番号を取って混ぜるので、口座が多いと並びが多少前後することがある

## 署名依頼の危険警告（依頼の中身の判定）
- これまでの警告は、依頼を送ってきた**作成者**だけだった（アドレス帳に無い送信者の警告、要注意＝ブラックリストの送信者の警告と確認ダイアログ）。それに加えて、依頼の**中身**を調べて、署名の前に警告を出すようにした。作成者の警告は今までどおり（`SignerTrustNotice`）
- 判定（`lib/signRisk.ts`、通信なし・画面なしの純粋な関数。アドレス帳の扱いは `Trust` で受け取る）。重い順に並べ、同じ警告は1回だけ:
  - **危険（赤）**: 送金先が要注意の連絡先／連署者に追加されるアドレスが要注意の連絡先
  - **注意（黄）**: 送金先・連署者に追加されるアドレスがアドレス帳にない／送金先がネームスペース（エイリアス）で実際の宛先を確認できない／マルチシグの設定変更（連署者・承認数）／承認数・削除数を減らす変更／アカウント制限の変更／内容を読み取れないトランザクション
  - **情報（青）**: 暗号化メッセージ付きの送金（内容を確認できない）
  - 自分のアカウント、依頼の対象の口座そのもの、連絡先・ホワイトリストのアドレスは何も出さない
- 画面: 署名依頼の作成者の警告の下に、警告を並べて表示（`components/SignRiskNotice.tsx`）。**危険**があるときは、「署名に進む」を押したあと、パスワード入力の前に、警告を並べた最後の確認ダイアログ（`SignRiskDialog`）を出す。要注意の送信者のダイアログで「署名に進む」を選んだあとも、中身に危険があればもう一度出す
- 組み込み先: マルチシグ管理の署名待ち（`pages/multisig/MultisigTop.tsx`）、署名・連署QR画面の連署（`pages/signqr/SignQrPage.tsx`）。ボタンを押した瞬間の最新のアドレス帳で判定（`signerTrust.ts` の `checkSignRisks`。`checkSignerTrust` と同じ読み込みに共通化）
- 変更: `src/lib/signRisk.ts`・`src/components/SignRiskNotice.tsx`・`dev-tests/sign-risk.test.ts`（新規）、`src/lib/signerTrust.ts`、`src/pages/multisig/MultisigTop.tsx`、`src/pages/signqr/SignQrPage.tsx`、`src/i18n/messages.json`（`signrisk.*`）
- テスト: `dev-tests/sign-risk.test.ts`（`npx tsx dev-tests/sign-risk.test.ts`。24項目、通信なし。通過）。アドレス帳のテストも通過
- 制限: 画面・ビルド・実ネットワークは**未確認**（この環境では依存パッケージを入れられず、構文だけ確認）。「金額が大きい」「宛先が初めて」などの判定は入れていない（残高や過去の送金先を調べる必要があるため）。オフラインで連署する画面（`/offline`）は、これまでも作成者の警告が無く、今回も付けていない。メタデータの変更・モザイクの発行量の変更などは、種類によっては内容を読み取れず「読み取れないトランザクション」の注意になる

## ハーベスト：キーリンクの個別管理（リモート／VRF／ノード）
- ハーベスト画面（Symbol）の、押せなかった「キーリンク」タブを実装。リモート（アカウントキーリンク）・VRF・ノードの3つのキーを、**公開鍵を指定して1つずつ**リンク・解除・付け替えできる。これまでは「開始（自動生成）」と「全解除」だけだった（どちらも「デリゲートハーベスティング」タブにそのまま残してある）
- キーごとに、いまチェーンにリンクされている公開鍵（なければ「リンクなし」）と、公開鍵（64文字の16進数）の入力欄を表示:
  - **リンクなし** → 「リンク」（入力した公開鍵をリンク）。3つのうち足りないものだけを足すこともできる（途中までの設定の補完）
  - **リンク済み** → 「解除」（チェーン上のリンク中の公開鍵を解除。解除は、いまリンクされているキーを正確に指定する必要があるため、入力ではなくチェーンから読んだ値を使う）と、「付け替え」（新しい公開鍵を入力。**解除と新しいリンクを、1つのアグリゲートで**送る。リンクしたまま上書きはできないため）
  - 入力のチェック: 64文字の16進数／このアカウント自身の公開鍵は不可／いまのキーと同じは不可／ほかの種類のキーとしてリンク済みの公開鍵は不可。手数料（1つ／付け替え）を表示し、残高が足りないときはボタンを押せない
- 送信までの流れは「開始」「停止」と同じ（確認ダイアログに、リンク／解除する内容を一覧→パスワード→送信→完了）。署名の直前にチェーンのリンクを読み直し、解除の対象が変わっていたら送らずに状態を更新して知らせる
- 注意書きを画面に表示: この画面は公開鍵のリンク・解除だけで、秘密鍵は扱わない。リモート・VRFは、その秘密鍵をノードに渡さないとハーベストは始まらない（自分のノードで設定するか、「開始」で自動生成して渡す）。3つが揃っていない間はハーベストされない
- 変更: `src/lib/symbol/harvestKeys.ts`（新規。どのリンク／解除を送るかの判定。通信なし）、`src/lib/symbol/api.ts`（`changeHarvestKeys` を追加。`signHarvestLinks` を使う）、`src/pages/harvest/KeyLinkPanel.tsx`（新規）、`src/pages/harvest/HarvestSettings.tsx`（タブを有効にし、確認・パスワード・完了・エラーの流れを共通化）、`src/i18n/messages.json`（`harvest.keys_*`）
- テスト: `dev-tests/harvest-keys.test.ts`（`npx tsx dev-tests/harvest-keys.test.ts`。20項目、通信なし。通過）
- 制限: 画面・ビルド・実ネットワークは**未確認**（この環境では依存パッケージを入れられず、構文だけ確認）。**「付け替え」＝同じアグリゲートの中で解除→リンクの順に送る処理は、実際のネットワークでの受理を確認していない**（うまくいかなければ、解除してからリンクの2回に分けて送ればよい）。リンクが通っても、ノード側にその鍵の秘密鍵が無ければ実際のハーベストは始まらない。NEMのハーベストは対象外

## マルチシグアカウントの委任ハーベスト（NEM）
- NEM のハーベストに、マルチシグアカウントの委任ハーベスト（重要性転送）を追加。公式 NEM Nano Wallet の「マルチシグアカウントの委任アカウントを管理」と同じ機能。`/multisig/harvest`（マルチシグ画面の各アカウントの「委任ハーベスト」ボタン、ハーベスト画面の案内から）。リモートアカウントの有効化／無効化（マルチシグ名義の重要性転送）→ ノードを選んでハーベストの開始／停止。詳細は FEATURES.md「マルチシグアカウントの委任ハーベスト (NEM)」
- リモートアカウントの導出は NanoWallet と同じ（連署者の鍵でマルチシグのアドレスに署名した結果の後ろ32バイト）。NanoWallet で有効化したものをそのまま扱える。秘密鍵は保存せず、リモートの公開鍵だけを端末に覚える
- 署名待ちで重要性転送を「委任ハーベストの設定」と表示（連署者が中身を知って署名できる）。取引履歴でも「重要性転送」
- 変更: `src/lib/nem/multisigHarvest.ts`・`src/pages/nem/NemMultisigHarvest.tsx`・`dev-tests/nem-multisig-harvest.test.ts`（新規）、`src/lib/nem/tx.ts`（`NemMultisigInner` に `importance`）、`multisigApi.ts`、`history.ts`、`NemMultisigTop.tsx`、`NemHarvest.tsx`、`router.tsx`、`i18n/messages.json`（日・英）
- テスト: `dev-tests/nem-multisig-harvest.test.ts`（`npx tsx dev-tests/nem-multisig-harvest.test.ts`。68項目、通信なし。通過）。期待値は公式の nem-sdk で作った値: リモート鍵の導出12組（メインネット／テストネット、連署者3人、マルチシグ2つ）、マルチシグ名義の重要性転送のバイト列（有効化／無効化 × メインネット／テストネット）が一致。導出の取り違え・有効化と無効化の取り違えをわざと入れて、確実に失敗することも確認。`tsc -b`・`vite build`・既存の NEM テストも通過
- 制限: 画面は**ブラウザで動かしていない**。実際の NEM ノードでの動作（重要性転送の受理、`/account/get/forwarded` の返り方、`/account/unlock`）も**未確認**。`/account/get/forwarded` は、リモートでないアカウントを渡すと「そのアカウント自身」を返す前提（返ってきたアドレスがマルチシグ自身かどうかだけを見ている）。公式の「委任鍵の表示」は入れていない。韓国語・中国語・ロシア語は英語で表示

## マルチシグの委任ハーベスト：委任鍵の表示（NEM）
- 「マルチシグアカウントの委任ハーベスト」（`/multisig/harvest`）に、公式 NEM Nano Wallet の「委任鍵を表示」と同じ「委任鍵」タブを追加。リモートアカウントのアドレス・公開鍵と、パスワードを確認したときだけ秘密鍵を出す
- 秘密鍵は画面の状態にしか持たず、保存しない。「隠す」／約1分／別のタブへ移る／アカウントの切り替え／アプリが背面に回る／画面を離れる、のどれかで隠れる。注意書きを表示（この鍵ではXEMは送れないが、知っている人はハーベストをノードに任せられる）。詳細は FEATURES.md「委任鍵の表示」
- 変更: `src/pages/nem/NemMultisigHarvest.tsx`、`src/i18n/messages.json`（`nemmsharvest.tab_keys` など9キー、日・英）、`dev-tests/nem-multisig-harvest.test.ts`、`docs/FEATURES.md`
- テスト: `dev-tests/nem-multisig-harvest.test.ts` に、リモートの**秘密鍵**が公式 nem-sdk と一致する確認を12組分追加（80項目、通信なし、通過）。秘密鍵だけを壊した変更を入れると失敗することも確認。`tsc -b`・`vite build`・既存の NEM テストも通過
- 制限: 画面は**ブラウザで動かしていない**（隠れる条件の動作も、型とコードの確認まで）。公式の「カスタムのリモートアカウント」（有効化のとき公開鍵を自分で指定する）は未対応

## マルチシグの委任ハーベスト：リモートアカウントの公開鍵を指定する（NEM）
- 「リモートアカウントの有効化」タブに、公式 NEM Nano Wallet の「カスタムされた公開鍵を使用」と同じ機能を追加。このウォレットが作るリモートアカウントの代わりに、公開鍵（64文字の16進数）を入力して、重要性転送（有効化・無効化）を送れる。用途は、自分で用意したリモートアカウントの有効化と、**別の連署者が有効化したリモートアカウントの引き継ぎ**（その連署者の「委任鍵」タブの公開鍵を入れて無効化 → 状態が「未設定」に戻ったら自分で有効化）。詳細は FEATURES.md「リモートアカウントの公開鍵を指定する」
- 無効化は、入力した公開鍵が有効なリモートアカウントかを NIS に確認でき（送る直前にも確認）、確認できたときだけ押せる。公開鍵だけなので、KASANE からそのアカウントでのハーベストの開始・停止はできない（ダイアログと説明に明記）。「別の連署者が有効化したもの」の案内文も、公開鍵の指定を案内する内容に更新
- 変更: `src/lib/nem/multisigHarvest.ts`（`checkNemCustomRemoteKey`、`planNemCustomRemote`）、`src/pages/nem/NemMultisigHarvest.tsx`、`src/i18n/messages.json`（`nemmsharvest.custom_*` など13キーと、`not_activator_note` の更新。日・英）、`dev-tests/nem-multisig-harvest.test.ts`、`docs/FEATURES.md`
- テスト: `dev-tests/nem-multisig-harvest.test.ts` に、公開鍵を指定した重要性転送のバイト列が公式 nem-sdk と一致する確認（有効化／無効化 × メインネット／テストネット、公式の入力例の公開鍵）、入力の検査、送れるものの判定を追加（109項目、通信なし、通過）。判定をわざと壊すと失敗することも確認。`tsc -b`・`vite build`・既存の NEM テストも通過
- 制限: 画面は**ブラウザで動かしていない**。実際の NEM ノードでの動作も未確認（公開鍵を指定した重要性転送の受理、無効化前の `/account/get/forwarded` の確認）。有効化のときの「その公開鍵のアカウントを使ってよいか」は KASANE では調べず、ネットワークの判断に任せる

## 「QRコードのインポート」をホームから設定へ移動／リンク集の修正
- **QRコードのインポート**: ホーム画面（Symbol）のリボンを**やめて**、**設定 > QRコードのインポート**（`/settings/import-qr`）に移した。中身は同じ（署名・連署QR＝署名済み／連署の依頼／連署済み／テンプレートを、カメラ・QR画像・JSONファイル・貼り付けで読み込む。アドレス・請求書のQRも読める）。Symbol のみ。閲覧用プロファイルと Ledger プロファイルでは、設定にも出ない（署名できないため。これまでのホームのリボンと同じ条件）。
  - アドレス・請求書のQRを読み込んだときは、これまでは同じ画面の「送る」が開いたが、今は**ホーム（`/top`）へ移って「送る」を開く**（入力済み）。
  - 「署名・連署用のQRです。…から読み込んでください」の案内文を、「設定の『QRコードのインポート』」に直した（5言語）。
  - 変更: `src/pages/top/Home.tsx`（リボンと展開部分を削除）、`src/store/appStore.ts`（`HomePanel` から `'import_qr'` を削除）、`src/pages/top/ImportQrPanel.tsx` → `src/pages/settings/ImportQrPanel.tsx`（移動。読み込んだ後に `/top` へ）、`src/pages/settings/ImportQrPage.tsx`（新規）、`src/pages/settings/SettingsTop.tsx`（タイルを追加）、`src/router.tsx`、`src/i18n/*`（`settings.import_qr_caption` / `settings.import_qr_hint`、`signqr.use_signqr_screen`）。
- **NEM テストネットの XEM のファウセット**を `https://testnet.nem.tools` に変更（これまでは公式フォーラムの記事）。ラベルも「公式フォーラム」をやめて「NEM テストネット ファウセット」に（5言語）。
- **Symbol のリンクから「Everyday Symbol」を削除**（リンクと、翻訳 `guide.link_everyday`）。マイリンクで自分で追加したものは、そのまま。
- 変更: `src/lib/links.ts`、`dev-tests/links.test.ts`（新規。`npx tsx dev-tests/links.test.ts`。通信なし、10項目、通過）。
- 制限: 画面は**ブラウザで動かしていない**。ビルド（`npm run build`）も未確認（この環境では依存パッケージを入れられないため、構文と翻訳キーの確認まで）。

## 履歴の「署名待ち」: Symbol も連署先のマルチシグ口座の分を常に含める
- ホームの履歴の「署名待ち」タブは、NEM と同じく、設定「マルチシグ口座の取引を表示」がオフでも、このウォレットが連署しているマルチシグ口座（別のマルチシグ経由のものを含む）の署名待ちを出す。これまでの Symbol は、設定をオンにしたときだけ出していた（オフでは自分のアドレスの署名待ちだけ）
- 「承認済み」「未承認」のタブは変えない（設定オンのときだけ口座の分を混ぜる）。設定の説明文も、この違いが分かる文に直した（日本語・英語。ほかの言語は元のまま）
- 変更: `src/pages/top/SymbolHistoryPanel.tsx`（`status === 'partial'` でも連署先の口座を調べる）、`src/i18n/messages.json`（`settings.multisig_history_hint`）
- 制限: ビルド・実ネットワークは未確認。連署先の口座は最初の読み込みで1回だけ調べて使い回す（読めなかったときは自分の分だけを出す）

## NEM の効果音：承認されたときに「ブロードキャスト時の音」が鳴り直す不具合を修正
- 症状: NEM で取引を出すと、出したときに `ding`（ブロードキャスト時）が1回鳴る。承認されると、`ding` がもう一度鳴ってから `ding2`（承認時）が鳴っていた。承認後は `ding2` だけが鳴るのが正しい
- 原因: 「承認前」を見逃した取引に `ding` を先に出す処理（v136）で、取引が同じかどうかをハッシュ1つで見ていた。承認前の一覧と承認済みの一覧では、同じ取引でもハッシュの入る場所が違う（`meta.data` / `meta.hash.data`）ため、出した取引が承認されたときに「承認前を見ていない新しい取引」と間違えられていた
- 修正: 取引の署名（どの一覧でも同じ）と、`meta` のハッシュ（`meta.hash.data` / `meta.data` / `meta.innerHash.data`）のどれかが一致すれば同じ取引として扱う（`liveIds`）。承認前を知らせた取引は、承認のときに `ding` が鳴らず `ding2` だけ。承認前を一度も見ていない取引（別の画面で受け取った着金など）は、これまでどおり `ding` → `ding2` の2回
- テスト: `dev-tests/nem-live-socket.test.ts` に、別のハッシュの形で承認された場合・マルチシグの場合を追加
- 変更: `src/lib/nem/liveReporter.ts`、`src/lib/nem/live.ts`、`docs/FEATURES.md`
- 制限: ビルド・実ネットワークは未確認。ハッシュの入り方は実際のノードの答えで確かめていないので、署名とハッシュのどれかで照合する形にしてある

## マイリンク：「置き場所」を「追加する場所」に変更／選択肢の並びを変更
- 追加・編集ダイアログの項目名を「置き場所」から「追加する場所」に変更（説明文も「追加する場所を、両方、Symbolのみ、NEMのみから選べます」に）。選択肢の並びは「両方」「Symbolのみ」「NEMのみ」。初期値はこれまでどおり、いま選んでいるチェーン
- 英語の項目名も「Add to」に変更。韓国語・中国語・ロシア語は元のまま
- 変更: `src/lib/customLinks.ts`（`LINK_SCOPES` の並び）、`src/i18n/messages.json`、`docs/FEATURES.md`
- 制限: 画面は**ブラウザで動かしていない**。ビルドも未確認

## Home のリボンの並びを変更（NEM・Symbol 共通）
- 左から「保有モザイク」「履歴」「送る」「インボイス」「ネットワーク統計」の順に変更（これまでは保有モザイク、インボイス、送る、履歴の順）。NEM と Symbol で同じ並び
- NEM には「ネットワーク統計」がないため、最後の位置には従来どおり「アポスティーユ」が入る。閲覧用プロファイルでは「送る」が出ないのは変わらない
- 変更: `src/pages/top/Home.tsx`
- 制限: 画面は**ブラウザで動かしていない**。ビルドも未確認

## 送金の数量 0 を拒否しない（NEM・Symbol 共通）／NEMonster の「invalid quantity for nem:xem」を修正
- 症状: NEMonster で「捕まえる」を押すと「処理に失敗しました。invalid quantity for nem:xem」と出て、捕まえられなかった。捕まえる処理は「自分専用の受け口アドレスへの 0 XEM の送金」なのに、送金処理が数量 0 を弾いていた
- 修正: 通常の送金・モザイク送金でも数量 0 を拒否しないようにした（NEM も Symbol も）。マイナスと、空欄・形式の誤りは、これまでどおり拒否
  - NEM: `normalizeNemTransferMosaics` の検査を「0 以下」から「マイナス」だけに（`src/lib/nem/tx.ts`）。NEMonster 専用に入れていた `allowZeroAmount` は不要になったので削除
  - 送る画面（NEM・Symbol）: 「次へ」を押せる条件と、送信時の検査から「数量が 0 より大きい」を外した（`src/pages/top/SendForm.tsx`、`src/pages/send/SendConfirmation.tsx`）。手数料の見積りは、数量が 0 のときも 0 のまま計算（空欄のときだけ 1 として見積る）
  - アグリゲート・QR の読み込みなど、送る画面以外の検査は変えていない
- テスト: `dev-tests/nem-mosaic-transfer.test.ts` の「数量 0 は拒否」を「数量 0 は許可（モザイク・0 XEM とも）、マイナスは拒否」に変更
- 変更: `src/lib/nem/tx.ts`、`src/lib/nem/api.ts`、`src/lib/nem/nemonster.ts`、`src/pages/top/SendForm.tsx`、`src/pages/send/SendConfirmation.tsx`、`dev-tests/nem-mosaic-transfer.test.ts`
- 制限: 画面は**ブラウザで動かしていない**。ビルドも未確認。数量 0 の送金を実際のノードが受理するかは未確認（NEM は 0 XEM を受理する前提。Symbol のモザイク 0 の転送はネットワーク側の判断に任せる）
