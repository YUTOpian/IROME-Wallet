import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import HintIcon from '../../components/HintIcon';
import { Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Typography } from '@mui/material';
import HelpOutlineIcon from '@mui/icons-material/HelpOutlineOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useTranslation } from 'react-i18next';
import { saveTextFile } from '../../lib/saveTextFile';
import { MAX_AGGREGATE_INNER } from '../../lib/symbol/aggregate';
import type { AggregateItem } from '../../lib/symbol/aggregate';
import { resolveCsvRows } from '../../lib/symbol/aggregateCsv';
import type { CsvPreview, CsvProblem } from '../../lib/symbol/aggregateCsv';
import {
  MAX_CSV_BYTES, buildSampleCsv, decodeCsvBytes, detectDelimiter, parseCsv, readCsvRows,
} from '../../lib/symbol/aggregateCsvText';
import type { CsvRow } from '../../lib/symbol/aggregateCsvText';
import { fetchAccountRestrictions, fetchExistingMosaicInfo, resolveRecipientInput } from '../../lib/symbol/api';
import { formatAtomic } from '../../lib/symbol/amount';
import { prettyAddress } from '../../lib/symbol/crypto';
import { getNetworkConfig } from '../../lib/symbol/network';
import { FormRow } from '../multisig/parts';
import type { AggregateContext } from './AggregateItemForm';
import { cardRadius } from '../../theme/cardRadius';
import { newLocalId } from '../../lib/random';

const mono = { fontFamily: 'monospace', wordBreak: 'break-all' } as const;
const uid = newLocalId;

type Column = [no: string, name: string, text: string];
interface Guide {
  transferTitle: string; columns: Column[]; notes: string[];
  otherTitle: string; lead: string; order: string[];
  types: { type: string; title: string; columns: Column[] }[];
}

// 列番号・列名・書く内容を1行ずつそろえて表示する。
function ColumnList({ columns }: { columns: Column[] }) {
  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: cardRadius, bgcolor: 'background.paper' }}>
      {columns.map(([no, name, text], i) => (
        <Box key={no} sx={{ display: 'grid', gridTemplateColumns: { xs: '2rem 1fr', sm: '2rem 8rem 1fr' }, columnGap: 1, px: 1.25, py: 1, borderTop: i > 0 ? 1 : 0, borderColor: 'divider' }}>
          <Typography variant="body2" sx={{ fontWeight: 'bold', color: 'primary.main', textAlign: 'right' }}>{no}</Typography>
          <Typography variant="body2" sx={{ ...mono, fontWeight: 'bold' }}>{name}</Typography>
          <Typography variant="body2" sx={{ gridColumn: { xs: 2, sm: 3 }, overflowWrap: 'anywhere' }}>{text}</Typography>
        </Box>
      ))}
    </Box>
  );
}

function Notes({ lines }: { lines: string[] }) {
  return (
    <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5, color: 'text.secondary' }}>
      {lines.map((line) => <Typography component="li" variant="body2" key={line}>{line}</Typography>)}
    </Box>
  );
}

function CsvGuide({ guide }: { guide: Guide }) {
  const heading = { fontWeight: 'bold', fontSize: '0.9rem', mt: 1.5, mb: 0.75 } as const;
  return (
    <>
      <Typography sx={heading}>{guide.transferTitle}</Typography>
      <ColumnList columns={guide.columns} />
      <Notes lines={guide.notes} />
      <Typography sx={{ ...heading, mt: 3 }}>{guide.otherTitle}</Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>{guide.lead}</Typography>
      {guide.types.map((k) => (
        <Box key={k.type}>
          <Typography sx={heading}>{k.title} <Box component="span" sx={{ ...mono, fontWeight: 'normal', color: 'text.secondary' }}>type = {k.type}</Box></Typography>
          <ColumnList columns={k.columns} />
        </Box>
      ))}
      <Notes lines={guide.order} />
    </>
  );
}

interface Props {
  ctx: AggregateContext;
  /** The draft is full: nothing more can be added. */
  full: boolean;
  onAdd: (items: AggregateItem[]) => void;
}

// CSVでまとめて送信: 見本CSVをダウンロード → 編集 → アップロード。読み込んだ各行を確認し、すべて問題なければ
// 「まとめる内容」へ送金として追加する(1行でもエラーがあれば何も追加しない: アグリゲートは全部成功か全部失敗のため)。
// Ventus Wallet のCSV一括送信(1列目 メモ / 2列目 アドレス・ネームスペース / 3列目 数量 / 4列目 モザイクID / 5列目 メッセージ)に倣った形式。
export default function AggregateCsvImport({ ctx, full, onAdd }: Props) {
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const run = useRef(0); // a check that was overtaken by a newer file / setting is dropped
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<CsvRow[] | null>(null);
  const [checkRestrictions, setCheckRestrictions] = useState(true);
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [notice, setNotice] = useState('');
  const [added, setAdded] = useState(0);
  const [guideDialog, setGuideDialog] = useState(false); // CSVの書き方を見せるポップアップ(「② 見本を編集」の？から開く)
  const [errorDialog, setErrorDialog] = useState(false); // 間違いのある行を一覧で見せるポップアップ
  const network = getNetworkConfig();
  const noBalances = ctx.balances.length === 0;

  const check = async (list: CsvRow[], withRestrictions: boolean) => {
    run.current += 1;
    const mine = run.current;
    setChecking(true);
    setNotice('');
    try {
      const result = await resolveCsvRows(list, {
        networkByte: network.networkByte,
        ownAddress: ctx.address,
        currencyMosaicId: network.currencyMosaicId,
        held: ctx.balances,
        existingItems: ctx.items,
        resolveRecipient: (input) => resolveRecipientInput(input, network.networkByte),
        lookupMosaic: async (id) => {
          const info = await fetchExistingMosaicInfo(id);
          return info ? { id: info.id, symbol: info.symbol, divisibility: info.divisibility, transferable: info.transferable } : null;
        },
        getRestrictions: withRestrictions ? fetchAccountRestrictions : undefined,
        ownedMosaics: ctx.ownedMosaics,
        ownedNamespaces: ctx.ownedNamespaces,
        newUid: uid,
      });
      if (run.current === mine) { setPreview(result); setErrorDialog(result.errorCount > 0); }
    } catch (e) {
      console.error('Failed to check the CSV file', e);
      if (run.current === mine) { setPreview(null); setNotice(t('aggregate.csv_check_failed')); }
    } finally {
      if (run.current === mine) setChecking(false);
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so that the same file can be chosen again after it has been edited
    if (!file) return;
    run.current += 1;
    setFileName(file.name);
    setPreview(null);
    setRows(null);
    setNotice('');
    setErrorDialog(false);
    setAdded(0);
    setChecking(false);
    if (file.size > MAX_CSV_BYTES) { setNotice(t('aggregate.csv_too_large')); return; }
    let parsed: CsvRow[];
    try {
      const text = decodeCsvBytes(new Uint8Array(await file.arrayBuffer()));
      parsed = readCsvRows(parseCsv(text, detectDelimiter(text)));
    } catch (error) {
      console.error('Failed to read the CSV file', error);
      setNotice(t('aggregate.csv_read_failed'));
      return;
    }
    setRows(parsed);
    await check(parsed, checkRestrictions);
  };

  const downloadSample = () => {
    // The BOM makes Excel (and Windows Notepad) read the file as UTF-8.
    saveTextFile(buildSampleCsv(ctx.address, network.currencyMosaicId), 'irome-aggregate-sample.csv', 'text/csv;charset=utf-8', true);
  };

  const problemText = (p: CsvProblem) => t(p.key, p.params);
  const canAdd = preview !== null && !checking && preview.errorCount === 0 && preview.items.length > 0 && !full;

  const onAddClick = () => {
    if (!preview || !canAdd) return;
    const count = preview.items.length;
    onAdd(preview.items);
    setAdded(count);
    setPreview(null);
    setRows(null);
    setFileName('');
  };

  // What the file sends in total, per mosaic ("1.5 XYM, 2 company.token").
  const totalText = (() => {
    if (!preview || preview.items.length === 0) return '';
    const sums = new Map<string, { symbol: string; divisibility: number; amount: bigint }>();
    for (const item of preview.items) {
      if (item.kind !== 'transfer' || item.amount <= 0n) continue;
      const sum = sums.get(item.mosaicId) ?? { symbol: item.mosaicSymbol, divisibility: item.divisibility, amount: 0n };
      sum.amount += item.amount;
      sums.set(item.mosaicId, sum);
    }
    return [...sums.values()].map((s) => `${formatAtomic(s.amount, s.divisibility)} ${s.symbol}`).join(', ');
  })();

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 1, mb: 2 }}>
        <Typography sx={{ fontWeight: 'bold', fontSize: '1.15rem', color: 'primary.main' }}>{t('aggregate.csv_heading')}</Typography>
        <HintIcon text={t('aggregate.csv_intro')} />
      </Box>

      <FormRow labelWidth={176} label={t('aggregate.csv_step1')} hint={t('aggregate.csv_step1_hint')}>
        <Button variant="outlined" startIcon={<FileDownloadOutlinedIcon />} onClick={downloadSample} disabled={ctx.address === ''}>{t('aggregate.csv_download')}</Button>
      </FormRow>
      <FormRow
        labelWidth={176}
        label={(
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
            {t('aggregate.csv_step2')}
            <IconButton size="small" color="primary" aria-label={t('aggregate.csv_format_title')} sx={{ p: 0.25 }} onClick={() => setGuideDialog(true)}>
              <HelpOutlineIcon fontSize="small" />
            </IconButton>
          </Box>
        )}
      >
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>{t('aggregate.csv_step2_text')}</Typography>
      </FormRow>
      <FormRow labelWidth={176} label={t('aggregate.csv_step3')} hint={t('aggregate.csv_capacity', { count: Math.max(0, MAX_AGGREGATE_INNER - ctx.items.length) })}>
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
          <Button variant="contained" startIcon={<UploadFileOutlinedIcon />} onClick={() => fileInput.current?.click()} disabled={full || noBalances || checking}>{t('aggregate.csv_upload')}</Button>
          <input ref={fileInput} type="file" accept=".csv,.txt,text/csv,text/plain,application/vnd.ms-excel" hidden onChange={(e) => { void onFile(e); }} />
          <Typography variant="body2" sx={{ color: 'text.secondary', wordBreak: 'break-all' }}>{fileName !== '' ? fileName : t('aggregate.csv_no_file')}</Typography>
        </Box>
        <FormControlLabel
          sx={{ mt: 0.5 }}
          label={<Typography variant="body2">{t('aggregate.csv_check_restrictions')}</Typography>}
          control={<Checkbox size="small" checked={checkRestrictions} onChange={(e) => { setCheckRestrictions(e.target.checked); if (rows) void check(rows, e.target.checked); }} />}
        />
      </FormRow>

      {full && <Alert severity="warning" sx={{ mt: 1 }}>{t('aggregate.full_notice')}</Alert>}
      {noBalances && <Alert severity="warning" sx={{ mt: 1 }}>{t('aggregate.csv_no_balances')}</Alert>}
      {notice !== '' && <Alert severity="error" sx={{ mt: 1 }}>{notice}</Alert>}
      {added > 0 && <Alert severity="success" sx={{ mt: 1 }}>{t('aggregate.csv_added', { count: added })}</Alert>}

      {checking && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 2 }}>
          <CircularProgress size={20} />
          <Typography variant="body2">{t('aggregate.csv_checking')}</Typography>
        </Box>
      )}

      {preview && !checking && (
        <Box sx={{ mt: 2 }}>
          {preview.errorCount > 0
            ? <Alert severity="error" action={<Button color="inherit" size="small" sx={{ whiteSpace: 'nowrap' }} onClick={() => setErrorDialog(true)}>{t('aggregate.csv_error_show')}</Button>}>{t('aggregate.csv_loaded_error', { count: preview.errorCount })}</Alert>
            : <Alert severity={preview.warningCount > 0 ? 'warning' : 'success'}>
              {t('aggregate.csv_loaded_ok', { count: preview.items.length })}
              {preview.warningCount > 0 ? ` ${t('aggregate.csv_loaded_warn', { count: preview.warningCount })}` : ''}
            </Alert>}
          {preview.warnings.map((p, i) => <Alert key={`w${i}`} severity="warning" sx={{ mt: 1 }}>{problemText(p)}</Alert>)}

          {preview.rows.length > 0 && (
            <Box sx={{ mt: 1.5, border: 1, borderColor: 'divider', borderRadius: cardRadius, maxHeight: 440, overflowY: 'auto' }}>
              {preview.rows.map((p, i) => {
                // A transfer shows its recipient and amount; the other kinds show what they do (the summary), or, with an error, what was typed.
                const isTransfer = p.kind === 'transfer';
                const recipient = !isTransfer ? '' : p.toAddress !== '' ? (p.alias ? `${p.alias} (${prettyAddress(p.toAddress)})` : prettyAddress(p.toAddress)) : p.row.recipient;
                const amount = p.item?.kind === 'transfer'
                  ? (p.item.amount > 0n ? `${formatAtomic(p.item.amount, p.item.divisibility)} ${p.item.mosaicSymbol}` : '')
                  : p.item ? '' : isTransfer ? [p.row.amount, p.row.mosaic].filter((x) => x !== '').join(' ')
                    : [p.row.type, p.row.name, p.row.mosaic, p.row.amount].filter((x) => x !== '').join(' ');
                return (
                  <Box key={p.row.line} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25, px: 2, py: 1.25, borderTop: i > 0 ? 1 : 0, borderColor: 'divider' }}>
                    {p.errors.length > 0 ? <ErrorOutlineOutlinedIcon color="error" fontSize="small" sx={{ mt: 0.25 }} />
                      : p.warnings.length > 0 ? <WarningAmberIcon color="warning" fontSize="small" sx={{ mt: 0.25 }} />
                        : <CheckCircleOutlinedIcon color="success" fontSize="small" sx={{ mt: 0.25 }} />}
                    <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: '0.87rem', color: 'text.secondary' }}>
                        {t('aggregate.csv_row_title', { line: p.row.line })}{p.row.label !== '' ? ` · ${p.row.label}` : ''}
                      </Typography>
                      {recipient !== '' && <Typography variant="body2" sx={mono}>{recipient}</Typography>}
                      {p.summary && <Typography variant="body2" sx={mono}>{problemText(p.summary)}</Typography>}
                      {amount !== '' && <Typography variant="body2" sx={mono}>{amount}</Typography>}
                      {isTransfer && p.row.message !== '' && <Typography variant="body2" sx={{ ...mono, whiteSpace: 'pre-wrap', color: 'text.secondary' }}>{t('common.message')}: {p.row.message}</Typography>}
                      {p.warnings.map((w, j) => <Typography key={`w${j}`} variant="body2" sx={{ color: 'warning.main', mt: 0.25 }}>{problemText(w)}</Typography>)}
                    </Box>
                  </Box>
                );
              })}
            </Box>
          )}

          {preview.errorCount === 0 && totalText !== '' && (
            <Typography sx={{ mt: 1.5, fontWeight: 'bold', wordBreak: 'break-all' }}>{t('aggregate.csv_total', { text: totalText })}</Typography>
          )}
          <Button variant="contained" size="large" fullWidth disabled={!canAdd} onClick={onAddClick} sx={{ mt: 2, py: 1.25, width: { md: 'auto' }, px: { md: 6 } }}>
            {t('aggregate.csv_add_button', { count: preview.items.length })}
          </Button>
        </Box>
      )}

      <Dialog open={guideDialog} onClose={() => setGuideDialog(false)} fullWidth maxWidth="sm" scroll="paper">
        <DialogTitle>{t('aggregate.csv_format_title')}</DialogTitle>
        <DialogContent dividers>
          <CsvGuide guide={t('aggregate.csv_guide', { returnObjects: true }) as Guide} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setGuideDialog(false)}>{t('common.close')}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={errorDialog && preview !== null && preview.errorCount > 0} onClose={() => setErrorDialog(false)} fullWidth maxWidth="sm" scroll="paper">
        <DialogTitle>{t('aggregate.csv_error_title', { count: preview?.errorCount ?? 0 })}</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" sx={{ mb: 1.5 }}>{t('aggregate.csv_error_lead')}</Typography>
          {preview?.errors.map((p, i) => (
            <Box key={`fe${i}`} sx={{ mb: 1.5 }}>
              <Alert severity="error">{problemText(p)}</Alert>
              {preview.rows.filter((r) => p.lines?.includes(r.row.line)).map((r) => (
                <Typography key={r.row.line} variant="body2" sx={{ mt: 0.75, wordBreak: 'break-all' }}>
                  <b>{t('aggregate.csv_row_title', { line: r.row.line })}{r.row.label !== '' ? ` · ${r.row.label}` : ''}</b>
                  {r.item?.kind === 'transfer' ? `　${formatAtomic(r.item.amount, r.item.divisibility)} ${r.item.mosaicSymbol}` : ''}
                </Typography>
              ))}
            </Box>
          ))}
          {preview?.rows.filter((p) => p.errors.length > 0).map((p) => (
            <Box key={p.row.line} sx={{ mb: 1.5 }}>
              <Typography sx={{ fontWeight: 'bold', fontSize: '0.9rem' }}>
                {t('aggregate.csv_row_title', { line: p.row.line })}{p.row.label !== '' ? ` · ${p.row.label}` : ''}
              </Typography>
              {p.errors.map((e, j) => <Typography key={j} variant="body2" sx={{ color: 'error.main' }}>・{problemText(e)}</Typography>)}
            </Box>
          ))}
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setErrorDialog(false)}>{t('aggregate.csv_error_close')}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
