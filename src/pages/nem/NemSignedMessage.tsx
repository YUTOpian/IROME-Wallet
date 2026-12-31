import { useState } from 'react';
import ButtonTabs from '../../components/ButtonTabs';
import type { ReactNode } from 'react';
import { Alert, Box, Button, Collapse, MenuItem, Typography } from '@mui/material';
import OptionSelect, { OptionItem } from '../../components/OptionSelect';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { useTranslation } from 'react-i18next';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import PasswordDialog from '../../components/PasswordDialog';
import QrTextPanel from '../../components/QrTextPanel';
import { WalletsHelper } from '../../lib/storage';
import { isValidNemAddress, nemAddressFromPublicKey, normalizeNemAddress, prettyNemAddress, signNemData, verifyNemSignature, verifyNemText } from '../../lib/nem/crypto';
import { getNemNetworkConfig } from '../../lib/nem/network';
import {
  NEM_SIGNED_MESSAGE_MAX_BYTES, buildNanoWalletSignedMessage, buildNemSignedMessage, isNemPublicKeyHex, isNemSignatureHex, nemMessageBytes, parseNemSignedMessage,
} from '../../lib/nem/signedMessage';
import DesktopPage, { EmptyPanel, FormStack, TwoColumns } from '../../components/DesktopPage';
import { Field, SectionCard, ValueBox } from '../multisig/parts';
import { accountLabel, useSigningAccounts } from '../offline/signingAccounts';
import TextField from '../../components/TextField';
import { clampToBytes } from '../../lib/textBytes';

// 「署名付きメッセージ」(NEM): a text is signed with an account's key, and anyone with the text, the public key and the
// signature can check it. Nothing is sent to the network: it is not a transaction. The text is signed as typed, byte for
// byte (UTF-8), so a different space or line break gives a different result. NanoWallet's signed messages are read and
// written too (see lib/nem/signedMessage.ts).
//
// Laid out like NanoWallet's two screens: the inputs on the left, the outcome on the right (a signed message to copy /
// the account, public key, message and signature that were checked).

type TabKey = 'sign' | 'verify';
type ShareFormat = 'kasane' | 'nanowallet';

const hexToBytes = (hex: string) => Uint8Array.from((hex.trim().match(/.{2}/g) ?? []).map((h) => parseInt(h, 16)));

// Two columns on a wide screen (inputs | outcome), one column on a phone: TwoColumns. Labels sit above their fields (FormStack).

/** A labelled, grey, read-only value (empty until there is something to show). */
function Result({ label, children, pre = false }: { label: string; children?: ReactNode; pre?: boolean }) {
  return (
    <Box sx={{ py: 0.75 }}>
      <Typography sx={{ fontWeight: 'bold', fontSize: '0.92rem', mb: 0.5 }}>{label}</Typography>
      <ValueBox>
        <Box component="span" sx={{ display: 'block', minHeight: '1.4em', whiteSpace: pre ? 'pre-wrap' : 'normal', wordBreak: 'break-all' }}>{children}</Box>
      </ValueBox>
    </Box>
  );
}

// --- 作成 ----------------------------------------------------------------------------------------------
function SignPanel() {
  const { t } = useTranslation();
  const { accounts, signerId, setSignerId, signer } = useSigningAccounts('nem');
  const [message, setMessage] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [format, setFormat] = useState<ShareFormat>('kasane');
  const [result, setResult] = useState<{ message: string; signature: string; publicKey: string; address: string; share: string; nanoShare: string } | null>(null);

  const bytes = nemMessageBytes(message).length;
  const tooLong = bytes > NEM_SIGNED_MESSAGE_MAX_BYTES;
  const canSign = signer !== null && message !== '' && !tooLong && !busy;

  const onPassed = async (password: string) => {
    if (signer === null) return;
    setBusy(true);
    try {
      const privateKey = await WalletsHelper.decryptKey(signer.id, password);
      if (privateKey == null) {
        setErrorMessage(t('wallet.invalid_key'));
        return;
      }
      const signature = signNemData(privateKey, nemMessageBytes(message));
      const publicKey = signer.publicKey.toUpperCase();
      // Checked before it is shown: a signature that does not verify is never handed out.
      if (!verifyNemSignature(publicKey, nemMessageBytes(message), hexToBytes(signature))) throw new Error('the signature did not verify');
      setResult({
        message, signature, publicKey, address: signer.address,
        share: buildNemSignedMessage({ message, publicKey, signature }),
        nanoShare: buildNanoWalletSignedMessage({ publicKey, signature }, nemMessageBytes(message)),
      });
    } catch (e) {
      console.error('Failed to sign the message', e);
      setErrorMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const shared = result === null ? '' : format === 'kasane' ? result.share : result.nanoShare;
  const fileName = result === null ? '' : format === 'kasane'
    ? `irome-nem-signed-message-${result.signature.slice(0, 8).toLowerCase()}.json`
    : `nanowallet-signed-message-${result.signature.slice(0, 8).toLowerCase()}.json`;

  return (
    <TwoColumns columns>
      {/* 左: 入力 */}
      <Box>
        <SectionCard>
          <Alert severity="warning" sx={{ mb: 1.5 }}>{t('signmsg.warning')}</Alert>
          <FormStack label={t('signmsg.signer')}>
            {signer ? (
              <>
                <TextField select fullWidth value={signerId} disabled={busy} onChange={(e) => { setSignerId(e.target.value); setResult(null); }} sx={{ mb: 1 }} slotProps={{ htmlInput: { 'aria-label': t('signmsg.signer') } }}>
                  {accounts.map((w) => <MenuItem key={w.id} value={w.id}>{accountLabel(w, t('wallet.account_imported'))}</MenuItem>)}
                </TextField>
                <ValueBox>{signer.address}</ValueBox>
              </>
            ) : <Alert severity="error">{t('offline.nem_sender_none')}</Alert>}
          </FormStack>
          <FormStack label={t('signmsg.message')} hint={t('signmsg.message_hint')}>
            <Field
              ariaLabel={t('signmsg.message')}
              multiline
              minRows={6}
              value={message}
              onChange={(e) => { setMessage(clampToBytes(e.target.value, NEM_SIGNED_MESSAGE_MAX_BYTES)); setResult(null); }}
              error={tooLong}
              helperText={tooLong ? t('signmsg.message_too_long', { max: NEM_SIGNED_MESSAGE_MAX_BYTES }) : ''}
            />
          </FormStack>
          <Button variant="contained" color="primary" disabled={!canSign} onClick={() => setShowPassword(true)} startIcon={<LockOutlinedIcon />} sx={{ mt: 1.5 }}>
            {busy ? t('signmsg.signing') : t('signmsg.sign_button')}
          </Button>
        </SectionCard>
      </Box>

      {/* 右: 署名付きメッセージ */}
      <Box>
        <SectionCard title={t('signmsg.signed_title')}>
          {result === null ? (
            <EmptyPanel>{t('signmsg.signed_empty')}</EmptyPanel>
          ) : (
            <>
              <Alert severity="success" sx={{ mb: 2 }}>{t('signmsg.signed_note')}</Alert>
              <OptionSelect
                exclusive
                size="small"
                color="primary"
                value={format}
                onChange={(_, v: ShareFormat | null) => { if (v !== null) setFormat(v); }}
                aria-label={t('signmsg.signed_title')}
                sx={{ mb: 1 }}
              >
                <OptionItem value="kasane" sx={{ textTransform: 'none', px: 2 }}>Symne</OptionItem>
                <OptionItem value="nanowallet" sx={{ textTransform: 'none', px: 2 }}>NanoWallet</OptionItem>
              </OptionSelect>
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>{format === 'kasane' ? t('signmsg.share_hint') : t('signmsg.share_nano_hint')}</Typography>
              <QrTextPanel text={shared} file={{ text: shared, name: fileName }} />
            </>
          )}
        </SectionCard>
        {result !== null && (
          <SectionCard title={t('signmsg.result_title')}>
            <Result label={t('signmsg.signer_address')}>{prettyNemAddress(result.address)}</Result>
            <Result label={t('signmsg.public_key')}>{result.publicKey}</Result>
            <Result label={t('signmsg.message')} pre>{result.message}</Result>
            <Result label={t('signmsg.signature')}>{result.signature}</Result>
            <Button onClick={() => { setResult(null); setMessage(''); }} sx={{ mt: 1 }}>{t('signmsg.another')}</Button>
          </SectionCard>
        )}
      </Box>
      <PasswordDialog open={showPassword} mode="check" profileKey={signer?.profileKey} popup onClose={() => setShowPassword(false)} onPass={(password) => { setShowPassword(false); void onPassed(password); }} />
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
    </TwoColumns>
  );
}

// --- 検証 ----------------------------------------------------------------------------------------------
type Verdict = { kind: 'valid'; nanoEncoding: boolean } | { kind: 'invalid' } | { kind: 'address_mismatch'; address: string };
interface Checked { address: string; publicKey: string; message: string; signature: string }

function VerifyPanel() {
  const { t } = useTranslation();
  const cfg = getNemNetworkConfig();
  const [pasted, setPasted] = useState('');
  const [pasteError, setPasteError] = useState(false);
  const [manual, setManual] = useState(false);
  const [message, setMessage] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [signature, setSignature] = useState('');
  const [address, setAddress] = useState('');
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);

  const pkOk = isNemPublicKeyHex(publicKey);
  const sigOk = isNemSignatureHex(signature);
  const addressGiven = address.trim() !== '';
  const addressOk = !addressGiven || isValidNemAddress(normalizeNemAddress(address));
  const manualReady = message !== '' && pkOk && sigOk && addressOk;
  // The pasted text wins when there is one; otherwise the three fields below.
  const canVerify = pasted.trim() !== '' ? addressOk : manualReady;

  // Any change of the inputs withdraws an earlier answer.
  const edit = (apply: () => void) => { apply(); setVerdict(null); setChecked(null); };

  const check = (msg: string, pk: string, sig: string) => {
    // Text as Symne signs it (UTF-8), or as NanoWallet encodes it (emoji and other characters outside the BMP differ).
    let matched: 'utf8' | 'nanowallet' | null = null;
    try { matched = verifyNemText(pk, msg, sig); } catch { matched = null; }
    const derived = nemAddressFromPublicKey(pk, cfg.networkByte);
    setChecked({ address: derived, publicKey: pk.toUpperCase(), message: msg, signature: sig.toUpperCase() });
    if (matched === null) { setVerdict({ kind: 'invalid' }); return; }
    // An address that was typed in must be this key's address on the network in use (N… on mainnet, T… on testnet).
    if (addressGiven && normalizeNemAddress(address) !== derived) { setVerdict({ kind: 'address_mismatch', address: derived }); return; }
    setVerdict({ kind: 'valid', nanoEncoding: matched === 'nanowallet' });
  };

  const onVerify = () => {
    if (pasted.trim() !== '') {
      const parsed = parseNemSignedMessage(pasted);
      if (parsed === null) { setPasteError(true); setVerdict(null); setChecked(null); return; }
      setPasteError(false);
      // Shown in the three fields too, so they can be looked at or corrected.
      setMessage(parsed.message);
      setPublicKey(parsed.publicKey);
      setSignature(parsed.signature);
      check(parsed.message, parsed.publicKey, parsed.signature);
      return;
    }
    check(message, publicKey.trim(), signature.trim());
  };

  return (
    <TwoColumns columns>
      {/* 左: 入力 */}
      <Box>
        <SectionCard title={t('signmsg.signed_title')}>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5, lineHeight: 1.8 }}>{t('signmsg.verify_intro')}</Typography>
          <Field
            ariaLabel={t('signmsg.paste_label')}
            multiline
            minRows={6}
            placeholder={t('signmsg.paste_label')}
            value={pasted}
            onChange={(e) => { setPasted(e.target.value); setPasteError(false); setVerdict(null); setChecked(null); }}
            error={pasteError}
            helperText={pasteError ? t('signmsg.paste_invalid') : t('signmsg.paste_hint')}
          />
          <Button size="small" onClick={() => setManual((v) => !v)} sx={{ mt: 1 }}>{t('signmsg.manual_toggle')}</Button>
          <Collapse in={manual} unmountOnExit>
            <Box sx={{ pt: 1 }}>
              <FormStack label={t('signmsg.message')}>
                <Field ariaLabel={t('signmsg.message')} multiline minRows={3} value={message} onChange={(e) => edit(() => { setMessage(e.target.value); setPasted(''); })} />
              </FormStack>
              <FormStack label={t('signmsg.public_key')}>
                <Field
                  ariaLabel={t('signmsg.public_key')}
                  value={publicKey}
                  onChange={(e) => edit(() => { setPublicKey(e.target.value.trim()); setPasted(''); })}
                  error={publicKey !== '' && !pkOk}
                  helperText={publicKey !== '' && !pkOk ? t('signmsg.public_key_invalid') : ''}
                  htmlInput={{ autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false }}
                />
              </FormStack>
              <FormStack label={t('signmsg.signature')}>
                <Field
                  ariaLabel={t('signmsg.signature')}
                  value={signature}
                  onChange={(e) => edit(() => { setSignature(e.target.value.trim()); setPasted(''); })}
                  error={signature !== '' && !sigOk}
                  helperText={signature !== '' && !sigOk ? t('signmsg.signature_invalid') : ''}
                  htmlInput={{ autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false }}
                />
              </FormStack>
              <FormStack label={t('signmsg.address_optional')} hint={t('signmsg.address_hint')}>
                <Field
                  ariaLabel={t('signmsg.address_optional')}
                  value={address}
                  onChange={(e) => edit(() => setAddress(e.target.value))}
                  error={addressGiven && !addressOk}
                  helperText={addressGiven && !addressOk ? t('offline.recipient_invalid') : ''}
                  htmlInput={{ autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false }}
                />
              </FormStack>
            </Box>
          </Collapse>
          <Button variant="contained" color="primary" disabled={!canVerify} onClick={onVerify} sx={{ mt: 1.5 }}>{t('signmsg.verify_button')}</Button>
        </SectionCard>
      </Box>

      {/* 右: 結果 */}
      <Box>
        <SectionCard title={t('signmsg.result_title')}>
          {verdict === null && <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1, lineHeight: 1.8 }}>{t('signmsg.result_empty')}</Typography>}
          {verdict?.kind === 'valid' && (
            <Alert severity="success" sx={{ mb: 1.5 }}>
              <Typography sx={{ fontWeight: 'bold' }}>{t('signmsg.valid_title')}</Typography>
              <Typography variant="body2" sx={{ mt: 0.5, wordBreak: 'break-all' }}>{t('signmsg.valid_note', { address: prettyNemAddress(checked?.address ?? '') })}</Typography>
              {verdict.nanoEncoding && <Typography variant="body2" sx={{ mt: 0.5 }}>{t('signmsg.valid_nano_encoding')}</Typography>}
            </Alert>
          )}
          {verdict?.kind === 'address_mismatch' && (
            <Alert severity="error" sx={{ mb: 1.5 }}>
              <Typography sx={{ fontWeight: 'bold' }}>{t('signmsg.mismatch_title')}</Typography>
              <Typography variant="body2" sx={{ mt: 0.5, wordBreak: 'break-all' }}>{t('signmsg.mismatch_note', { address: prettyNemAddress(verdict.address) })}</Typography>
            </Alert>
          )}
          {verdict?.kind === 'invalid' && (
            <Alert severity="error" sx={{ mb: 1.5 }}>
              <Typography sx={{ fontWeight: 'bold' }}>{t('signmsg.invalid_title')}</Typography>
              <Typography variant="body2" sx={{ mt: 0.5 }}>{t('signmsg.invalid_note')}</Typography>
            </Alert>
          )}
          <Result label={t('signmsg.signer_address')}>{checked ? prettyNemAddress(checked.address) : ''}</Result>
          <Result label={t('signmsg.public_key')}>{checked?.publicKey ?? ''}</Result>
          <Result label={t('signmsg.message')} pre>{checked?.message ?? ''}</Result>
          <Result label={t('signmsg.signature')}>{checked?.signature ?? ''}</Result>
        </SectionCard>
      </Box>
    </TwoColumns>
  );
}

export default function NemSignedMessage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabKey>('sign');
  return (
    <DesktopPage
      title={tab === 'sign' ? t('signmsg.create_title') : t('signmsg.verify_title')}
      about={t('signmsg.about')}
      tabs={(
        <ButtonTabs<TabKey> value={tab} onChange={setTab} items={[{ value: 'sign', label: t('signmsg.tab_sign') }, { value: 'verify', label: t('signmsg.tab_verify') }]} />
      )}
    >
      {tab === 'sign' ? <SignPanel /> : <VerifyPanel />}
    </DesktopPage>
  );
}
