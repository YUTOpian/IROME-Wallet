import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Card, Checkbox, CircularProgress, FormControlLabel, MenuItem, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import { Navigate } from 'react-router-dom';
import TextField from '../../components/TextField';
import { Storage, WalletsHelper } from '../../lib/storage';
import { useAppStore } from '../../store/appStore';
import { taxAvailable } from '../../lib/tax/availability';
import { collectNem, collectSymbol } from '../../lib/tax/collect';
import type { TaxSourceEvent } from '../../lib/tax/collect';
import { PRICE_SOURCE, fetchPricesForYears, priceLookup, yearSourceName } from '../../lib/tax/priceApi';
import { TAX_KIND_LABEL, computeTax, rowIncome, jstDateKey, jstYear, taxRowsToCsv } from '../../lib/tax/taxCalc';
import type { TaxAsset, TaxEvent, TaxKind, TaxMethod, TaxRow } from '../../lib/tax/taxCalc';
import { cardRadius } from '../../theme/cardRadius';

// 「確定申告（税計算）」: NEM メインネットの XEM と、Symbol メインネットの XYM の、1 年分の雑所得の計算の目安。
// 日本語で使っているときだけ出す（日本国内の確定申告向けのため）。サービスの一覧（/service）から開く。
// 価格は、NEM は Zaif、Symbol は Bitbank の日足の終値（lib/tax/priceApi.ts）。数字の計算は lib/tax/taxCalc.ts。
// 区分は、一覧の表で 1 件ずつ直せる。単価は API（Zaif / Bitbank、取れなければ CoinGecko）の価格だけを使い、手では直せない。

const YEN = (n: number) => `${n < 0 ? '-' : ''}${Math.abs(Math.round(n)).toLocaleString('ja-JP')}`;
const AMOUNT = (n: number) => n.toLocaleString('ja-JP', { maximumFractionDigits: 6 });
const UNIT = (n: number) => n.toLocaleString('ja-JP', { maximumFractionDigits: 4 });

const SOURCE_LABEL: Record<TaxSourceEvent['source'], string> = { harvest: 'ハーベスト報酬', in: '受取', out: '送信', fee: '手数料' };

/** 1 件の区分として選べるもの（手数料は固定）。 */
type PriceMeta = { priceDate?: string | null; priceSource?: string | null };

function kindChoices(source: TaxSourceEvent['source']): TaxKind[] {
  if (source === 'harvest') return ['income', 'self'];
  if (source === 'in') return ['buy', 'income', 'self'];
  if (source === 'out') return ['sell', 'self'];
  return ['fee'];
}

/** 表示の切り替え。all: 合算（すべて） / harvest: ハーベストの報酬だけ / in: 受け取った分だけ。 */
type TaxView = 'all' | 'harvest' | 'in';

const shorten = (s: string) => (s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s);

export default function TaxPage() {
  const language = useAppStore((s) => s.language);
  const network = useAppStore((s) => s.network);
  const chain = useAppStore((s) => s.chain);
  const asset: TaxAsset = chain === 'nem' ? 'xem' : 'xym';
  const symbol = asset === 'xem' ? 'XEM' : 'XYM';
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear - 1);
  const [method, setMethod] = useState<TaxMethod>('total');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<{ asset: TaxAsset; events: TaxSourceEvent[]; notes: string[]; accounts: number; failedYears: number[]; fallbackYears: number[] } | null>(null);
  // 同じプロファイルの、ほかのアカウントも合算するか（初期設定は、開いているアカウントだけ。ほかのプロファイルとは合算しない）
  const [siblings, setSiblings] = useState(0);
  const [mergeAll, setMergeAll] = useState(false);
  const [sort, setSort] = useState<{ key: 'date' | 'qty'; dir: 'asc' | 'desc' }>({ key: 'date', dir: 'asc' });
  const [view, setView] = useState<TaxView>('all');
  const [kindOv, setKindOv] = useState<Record<string, TaxKind>>({});

  useEffect(() => {
    let alive = true;
    void (async () => {
      const active = await WalletsHelper.getActive(chain);
      const all = (await Storage.loadWallets()).gets(chain);
      const addrs = new Set(all.filter((w) => active && w.profileKey === active.profileKey && w.address !== active.address).map((w) => w.address));
      if (!alive) return;
      setSiblings(addrs.size);
      setMergeAll(false);
      setLoaded(null);
    })();
    return () => { alive = false; };
  }, [chain]);

  const run = useCallback(async () => {
    setBusy(true);
    setError('');
    setLoaded(null);
    setKindOv({});
    try {
      const active = await WalletsHelper.getActive(chain);
      if (!active) throw new Error('no account');
      // 初期設定は開いているアカウントだけ。合算を選んだときは、同じプロファイルの、このチェーンのアカウントすべて（アカウント同士の移動を、損益の対象外にするため）。ほかのプロファイルは含めない。
      const accounts = mergeAll
        ? (await Storage.loadWallets()).gets(chain).filter((w) => w.profileKey === active.profileKey)
        : [active];
      const addresses = [...new Set(accounts.map((w) => w.address))];
      const found = asset === 'xem' ? await collectNem(addresses, setProgress) : await collectSymbol(addresses, setProgress);
      setProgress(`${PRICE_SOURCE[asset].name} から価格を読み込み中…`);
      const first = found.events.reduce((min, e) => Math.min(min, jstYear(e.timeMs)), year);
      const years: number[] = [];
      for (let y = first; y <= year; y += 1) years.push(y);
      const { prices, failedYears, fallbackYears } = await fetchPricesForYears(asset, years);
      const events = found.events.map((e) => {
        const hit = priceLookup(prices, jstDateKey(e.timeMs));
        return { ...e, unitPrice: hit?.price ?? null, priceDate: hit?.date ?? null, priceSource: hit ? yearSourceName(asset, Number(hit.date.slice(0, 4))) : null };
      });
      setLoaded({ asset, events, notes: found.notes, accounts: addresses.length, failedYears, fallbackYears });
    } catch (e) {
      console.error('Tax collection failed', e);
      setError('取引を読み込めませんでした。通信の状態を確かめて、もう一度お試しください。');
    } finally {
      setBusy(false);
      setProgress('');
    }
  }, [asset, chain, year, mergeAll]);

  // 区分の直しを反映した、計算に使う一覧。
  const effective = useMemo<Array<TaxEvent & PriceMeta & { source: TaxSourceEvent['source']; counterparty: string }>>(() => (loaded?.events ?? []).map((e) => ({
    ...e,
    kind: kindOv[e.id] ?? e.kind,
  })), [loaded, kindOv]);

  const result = useMemo(() => (loaded && loaded.asset === asset ? computeTax(effective, method, year) : null), [loaded, effective, method, year, asset]);
  const rowById = useMemo(() => new Map((result?.rows ?? []).map((r) => [r.event.id, r] as const)), [result]);
  // 表に出すのは、対象年の取引すべて（対象外にしたものも、戻せるよう残す）。
  const tableEvents = useMemo(() => effective.filter((e) => jstYear(e.timeMs) === year && (view === 'all' || e.source === view)).sort((a, b) => {
    const d = sort.dir === 'asc' ? 1 : -1;
    if (sort.key === 'qty') { const q = a.qty === b.qty ? 0 : a.qty < b.qty ? -1 : 1; return q !== 0 ? q * d : a.timeMs - b.timeMs; }
    return (a.timeMs - b.timeMs) * d;
  }), [effective, year, sort, view]);

  // ハーベスト / 受取だけの表示では、その取引のうち「収入として取得した分」の時価・数量・件数を数える（損益は全体の平均取得単価で決まるので、合算の表示でだけ出す）。
  const partial = useMemo(() => {
    if (view === 'all') return null;
    let total = 0, qty = 0, count = 0, missing = 0, other = 0;
    for (const e of effective) {
      if (jstYear(e.timeMs) !== year || e.source !== view) continue;
      if (e.kind !== 'income') { if (e.kind !== 'self') other += 1; continue; }
      const r = rowById.get(e.id);
      count += 1;
      qty += Number(e.qty) / 1_000_000;
      if (r?.value == null) missing += 1; else total += r.value;
    }
    return { total, qty, count, missing, other };
  }, [effective, year, view, rowById]);

  // 見出しの下の黒い三角をクリックして、昇順（▲）と降順（▼）を切り替える。
  const sortHead = (key: 'date' | 'qty', label: string) => {
    const on = sort.key === key;
    const dir = on ? sort.dir : 'asc';
    return (
      <Box component="span" sx={{ display: 'inline-flex', flexDirection: 'row', alignItems: 'center', gap: 0.5 }}>
        <span>{label}</span>
        <Box
          component="button"
          type="button"
          onClick={() => setSort(on ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' })}
          aria-label={`${label}を${dir === 'asc' ? '降順' : '昇順'}にする（今は${dir === 'asc' ? '昇順' : '降順'}）`}
          title={dir === 'asc' ? '昇順（クリックで降順）' : '降順（クリックで昇順）'}
          sx={{ border: 0, bgcolor: 'transparent', p: 0, lineHeight: 1, cursor: 'pointer', fontSize: '0.9rem', color: on ? 'text.primary' : 'text.disabled' }}
        >
          {dir === 'asc' ? '▲' : '▼'}
        </Box>
      </Box>
    );
  };

  const downloadCsv = () => {
    if (!result) return;
    const ids = new Set(tableEvents.map((e) => e.id));
    const csv = taxRowsToCsv(view === 'all' ? result.rows : result.rows.filter((r) => ids.has(r.event.id)), symbol);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `tax-${symbol.toLowerCase()}-${year}${view === 'all' ? '' : `-${view === 'harvest' ? 'harvest' : 'received'}`}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!taxAvailable(language, network)) return <Navigate to="/service" replace />;

  const s = result?.summary;
  const years: number[] = [];
  for (let y = thisYear; y >= (asset === 'xem' ? 2016 : 2021); y -= 1) years.push(y);
  const card = { border: 1, borderColor: 'divider', borderRadius: cardRadius, bgcolor: (t: { irome: { cardBg: string } }) => t.irome.cardBg, p: 2 } as const;
  const cell = { py: 0.75, whiteSpace: 'nowrap' } as const;

  return (
    <Box sx={{ minHeight: '100vh', pb: 4 }}>
      <Box sx={{ width: '100%', px: { xs: 2, md: 4 }, py: 2, boxSizing: 'border-box', textAlign: 'left' }}>
        <Typography component="h1" sx={{ fontSize: '1.4rem', fontWeight: 400 }}>税計算</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5, mb: 2, lineHeight: 1.8 }}>
          {asset === 'xem' ? 'NEM メインネットの XEM' : 'Symbol メインネットの XYM'}の、1年分の雑所得の計算の目安です。ハーベストの報酬や受け取った分を「収入」、売った分・支払いに使った分・手数料を「譲渡」として、
          {PRICE_SOURCE[asset].name}の{PRICE_SOURCE[asset].pair}の日足の終値（日本時間）で円に直します。
          もう一方（{asset === 'xem' ? 'Symbol の XYM' : 'NEM の XEM'}）は、そのチェーンに切り替えて計算してください。
        </Typography>

        <Alert severity="warning" sx={{ mb: 2 }}>
          この画面は計算の目安で、申告の内容を保証するものではありません。取引所で買って送ってきた分、自分のアカウント同士の移動、仕事の対価としての受け取りなどは、
          一覧の「区分」を実際の取引に合わせて直してください（単価は取引所などの価格から自動で入り、手では直せません）。最終的な申告は、国税庁の案内や税理士にご確認ください。
        </Alert>

        <Box sx={{ ...card, mb: 2 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '180px 200px max-content' }, justifyContent: { md: 'start' }, gap: 2, alignItems: 'end' }}>
            <TextField select label="対象の年" value={year} onChange={(e) => setYear(Number(e.target.value))} fullWidth>
              {years.map((y) => <MenuItem key={y} value={y}>{y} 年</MenuItem>)}
            </TextField>
            <TextField select label="取得価額の計算方法" value={method} onChange={(e) => setMethod(e.target.value as TaxMethod)} fullWidth>
              <MenuItem value="total">総平均法</MenuItem>
              <MenuItem value="moving">移動平均法</MenuItem>
            </TextField>
            <Button variant="contained" onClick={() => { void run(); }} disabled={busy} startIcon={busy ? <CircularProgress size={18} color="inherit" /> : <CalculateOutlinedIcon />} sx={{ height: 56, px: 4, whiteSpace: 'nowrap' }}>
              {busy ? '読み込み中…' : loaded ? '読み込み直す' : '取引を読み込んで計算'}
            </Button>
          </Box>
          <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1.5, lineHeight: 1.7 }}>
            年は1月〜12月（日本時間）です。総平均法は1年の合計から平均を出し、移動平均法は買うたびに平均を出し直します。
            開いている{asset === 'xem' ? 'NEM' : 'Symbol'}のアカウントの履歴を、最初から読み込みます（取引が多いと時間がかかります）。年や計算方法を変えるだけなら、読み込み直しは要りません。
            閲覧用のプロファイルでも使えます。
          </Typography>
          {siblings > 0 && (
            <Box sx={{ mt: 1.5 }}>
              <FormControlLabel
                control={<Checkbox checked={mergeAll} onChange={(e) => { setMergeAll(e.target.checked); setLoaded(null); }} />}
                label={`このプロファイルの他のアカウント（${siblings}個）も合算する`}
              />
              <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', lineHeight: 1.7 }}>
                初期設定は、開いているアカウントだけです。チェックすると、同じプロファイルの他のアカウントもまとめて計算し、アカウント同士の移動は初期設定で対象外になります。ほかのプロファイルとは合算しません。
              </Typography>
            </Box>
          )}
          {busy && progress !== '' && <Typography variant="body2" sx={{ mt: 1.5, color: 'primary.main' }}>{progress}</Typography>}
          {error !== '' && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
        </Box>

        {loaded && s && result && (
          <>
            {loaded.accounts > 1 && <Alert severity="info" sx={{ mb: 1.5 }}>このプロファイルの{loaded.accounts}個のアカウントをまとめて計算しています（アカウント同士の移動は、初期設定で対象外です）。</Alert>}
            {loaded.fallbackYears.length > 0 && (
              <Alert severity="info" sx={{ mb: 1.5 }}>
                {PRICE_SOURCE[asset].name}の価格を取れなかったため、{loaded.fallbackYears.join('、')}年は CoinGecko の価格（1日1回の円建て価格）で代わりにしています。取引所の終値とは少し違うことがあります。
              </Alert>
            )}
            {loaded.failedYears.length > 0 && (
              <Alert severity="warning" sx={{ mb: 1.5 }}>
                {PRICE_SOURCE[asset].name}と CoinGecko のどちらからも価格を読み込めなかった年があります（{loaded.failedYears.join('、')}年）。その年の取引は単価が空欄になっています。通信の状態を確かめて、読み込み直してください。
              </Alert>
            )}
            {loaded.notes.map((n) => <Alert key={n} severity="warning" sx={{ mb: 1.5 }}>{n}</Alert>)}
            {s.missingPrice > 0 && (
              <Alert severity="warning" sx={{ mb: 1.5 }}>単価が分からない取引が {s.missingPrice} 件あります（その日の前後に価格が無い日です）。単価は空欄のまま、0 円として数えているため、損益が正しくありません。通信の状態を確かめて、読み込み直してください。</Alert>
            )}
            {s.shortage && <Alert severity="warning" sx={{ mb: 1.5 }}>持っている数量より多く使った取引があります。読み込めていない古い取引や、取引所から送ってきた分があるかもしれません。その分は、一覧の区分を「購入などで取得」に直してください。</Alert>}

            <Box sx={{ mb: 2, maxWidth: 320 }}>
              <TextField select label="表示" value={view} onChange={(e) => setView(e.target.value as TaxView)} fullWidth>
                <MenuItem value="all">合算（すべて）</MenuItem>
                <MenuItem value="harvest">ハーベストの収入</MenuItem>
                <MenuItem value="in">受け取った{symbol}の収入</MenuItem>
              </TextField>
            </Box>

            {partial && (
              <>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.5, mb: 2 }}>
                  {([
                    [view === 'harvest' ? 'ハーベストの収入' : `受け取った${symbol}の収入`, `${YEN(partial.total)} 円`, '取得した日の時価の合計（雑所得の収入）'],
                    ['数量', `${AMOUNT(partial.qty)} ${symbol}`, `${partial.count} 件`],
                  ] as const).map(([title, value, note]) => (
                    <Card key={title} variant="outlined" sx={{ p: 2 }}>
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>{title}</Typography>
                      <Typography sx={{ fontSize: '1.6rem', fontWeight: 700, color: 'primary.main' }}>{value}</Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', lineHeight: 1.5 }}>{note}</Typography>
                    </Card>
                  ))}
                </Box>
                {view === 'in' && partial.other > 0 && (
                  <Alert severity="info" sx={{ mb: 1.5 }}>受け取った分のうち {partial.other} 件は「購入などで取得」のため、収入には入れていません（一覧の区分で変えられます）。</Alert>
                )}
                {partial.missing > 0 && <Alert severity="warning" sx={{ mb: 1.5 }}>単価が分からない取引が {partial.missing} 件あります。その分は 0 円として数えています。</Alert>}
                <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mb: 2, lineHeight: 1.7 }}>
                  この表示は、収入として取得した分だけの集計です。売却・支払いの損益は、全体の平均取得単価で決まるため、「合算（すべて）」で確かめてください。
                </Typography>
              </>
            )}

            {!partial && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }, gap: 1.5, mb: 2 }}>
              {([
                ['雑所得の合計', s.miscIncome, '収入として取得した分 + 譲渡損益'],
                ['収入として取得した分', s.incomeTotal, 'ハーベスト報酬・受取（時価）'],
                ['譲渡損益', s.gainTotal, `売却・支払い ${YEN(s.proceeds)} 円 + 手数料 ${YEN(s.feeProceeds)} 円 − 取得価額 ${YEN(s.costTotal)} 円`],
                [`年末の保有（${AMOUNT(s.endQty)} ${symbol}）`, s.endCost, `取得価額の合計。平均 ${UNIT(s.endAvg)} 円`],
              ] as const).map(([title, value, note]) => (
                <Card key={title} variant="outlined" sx={{ p: 2 }}>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>{title}</Typography>
                  <Typography sx={{ fontSize: '1.6rem', fontWeight: 700, color: value < 0 ? 'error.main' : 'primary.main' }}>{YEN(value)} <Typography component="span" sx={{ fontSize: '0.9rem' }}>円</Typography></Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', lineHeight: 1.5 }}>{note}</Typography>
                </Card>
              ))}
            </Box>}
            {!partial && <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mb: 2, lineHeight: 1.7 }}>
              {year}年より前の取引も、取得価額の繰り越しとして計算に入れています（前の年の区分を直したいときは、その年を選んで直してください）。
              所得金額は、収入として取得した分は取得した時点の時価、売却・支払い・手数料は「時価 − 取得価額」で、この列の合計が雑所得です。雑所得は、ほかの所得と合わせて申告します。1円未満は四捨五入です。
            </Typography>}

            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 1 }}>
              <Typography sx={{ fontWeight: 700 }}>{year}年の{view === 'all' ? '' : view === 'harvest' ? 'ハーベストの' : '受取の'}取引（{tableEvents.length}件）</Typography>
              <Button variant="outlined" size="small" startIcon={<FileDownloadOutlinedIcon />} onClick={downloadCsv} disabled={tableEvents.length === 0}>CSVでダウンロード</Button>
            </Box>
            {tableEvents.length === 0 ? (
              <Typography sx={{ color: 'text.secondary', py: 3, textAlign: 'center' }}>{year}年の取引はありません。</Typography>
            ) : (
              <TableContainer sx={{ border: 1, borderColor: 'divider', borderRadius: cardRadius, bgcolor: (t) => t.irome.cardBg, maxHeight: '70vh' }}>
                <Table size="small" stickyHeader sx={{ '& th': { fontWeight: 'bold', color: 'text.secondary', whiteSpace: 'nowrap' } }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>{sortHead('date', '日付')}</TableCell><TableCell>種類</TableCell><TableCell>区分</TableCell>
                      <TableCell align="right">{sortHead('qty', `数量（${symbol}）`)}</TableCell><TableCell align="right">{symbol}の単価</TableCell><TableCell align="right">金額（円）</TableCell>
                      <TableCell align="right">取得価額（円）</TableCell><TableCell align="right">損益（円）</TableCell><TableCell align="right">所得金額（円）</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {tableEvents.map((e) => (
                      <EventRow key={e.id} e={e} row={rowById.get(e.id)} cell={cell}
                        onKind={(k) => setKindOv((m) => ({ ...m, [e.id]: k }))} />
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </>
        )}
      </Box>
    </Box>
  );
}

function EventRow({ e, row, cell, onKind }: {
  e: TaxEvent & PriceMeta & { source: TaxSourceEvent['source']; counterparty: string };
  row: TaxRow | undefined;
  cell: { py: number; whiteSpace: 'nowrap' };
  onKind: (k: TaxKind) => void;
}) {
  const choices = kindChoices(e.source);
  const off = e.kind === 'self';
  return (
    <TableRow hover sx={{ opacity: off ? 0.55 : 1 }}>
      <TableCell sx={cell}>{jstDateKey(e.timeMs)}</TableCell>
      <TableCell sx={cell}>
        {SOURCE_LABEL[e.source]}
        {e.counterparty !== '' && <Typography component="span" variant="caption" sx={{ color: 'text.secondary', ml: 0.75, fontFamily: 'monospace' }}>{shorten(e.counterparty)}</Typography>}
      </TableCell>
      <TableCell sx={cell}>
        {choices.length === 1 ? TAX_KIND_LABEL[e.kind] : (
          <TextField select size="small" value={e.kind} onChange={(ev) => onKind(ev.target.value as TaxKind)} sx={{ minWidth: 170 }} slotProps={{ htmlInput: { 'aria-label': '区分' } }}>
            {choices.map((k) => <MenuItem key={k} value={k}>{TAX_KIND_LABEL[k]}</MenuItem>)}
          </TextField>
        )}
      </TableCell>
      <TableCell align="right" sx={cell}>{AMOUNT(Number(e.qty) / 1_000_000)}</TableCell>
      <TableCell align="right" sx={cell}>
        {off ? '–' : e.unitPrice == null || !e.priceDate ? <Typography component="span" variant="body2" sx={{ color: 'warning.main' }}>未取得</Typography> : (
          <>
            {e.unitPrice} 円 ({e.priceSource})
            {e.priceDate !== jstDateKey(e.timeMs) && (
              <Typography component="span" variant="caption" sx={{ display: 'block', color: 'warning.main', lineHeight: 1.4 }}>{e.priceDate}の価格で代用</Typography>
            )}
          </>
        )}
      </TableCell>
      <TableCell align="right" sx={cell}>{row?.value != null ? YEN(row.value) : '–'}</TableCell>
      <TableCell align="right" sx={cell}>{row?.cost != null ? YEN(row.cost) : '–'}</TableCell>
      <TableCell align="right" sx={{ ...cell, color: row?.gain != null && row.gain < 0 ? 'error.main' : undefined }}>{row?.gain != null ? YEN(row.gain) : '–'}</TableCell>
      <TableCell align="right" sx={{ ...cell, fontWeight: 600, color: row && rowIncome(row) != null && (rowIncome(row) as number) < 0 ? 'error.main' : undefined }}>{row && rowIncome(row) != null ? YEN(rowIncome(row) as number) : '–'}</TableCell>
    </TableRow>
  );
}
